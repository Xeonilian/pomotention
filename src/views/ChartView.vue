<template>
  <!--
    有趋势：有 P → 顶 H|L（无明细）+ 底 P|T；无 P → 顶 H + 底 L|T（L 含明细）
    无趋势：顶 H 独占；L 沉底右列并显示明细（有 P 则 P|L）
    有趋势且有 P 无 H：L 叠在趋势上（无明细）
    趋势和收支都藏：宽屏 P | Review，项目表不限高
    点项目：左列改项目细节、藏表，Review 去趋势侧；再点 todo 左列上下 1:1
    点账本笔数：整块账本去趋势侧
  -->
  <div
    ref="chartRoot"
    class="chart-container"
    :class="{
      'is-mobile': isMobile,
      'top-with-ledger': topWithLedger,
      'split-pt': splitPt,
      'split-pl': splitPl,
      'split-pr': splitPr,
      'split-lt': splitLt,
      'split-l-right': splitLRight,
    }"
  >
    <div class="chart-rail">
      <div v-if="showH" class="chart-top">
        <div class="heatmap-block">
          <HeatmapChart
            :config="heatmapConfig"
            :selected-year="heatmapYear"
            :selected-month="heatmapMonth"
            :solo-shorter="!topWithLedger"
            @select-month="onHeatmapSelectMonth"
          />
        </div>
        <section v-if="topWithLedger" class="ledger-slot">
          <ChartLedgerBlock
            :date-range="monthRange"
            dockable
            :docked="ledgerDocked"
            :show-entries="stacked && ledgerDocked"
            @toggle-entries="toggleLedgerDock"
          />
        </section>
      </div>
      <div v-else class="month-nav" :class="{ 'is-mobile': isMobile }">
        <n-button class="nav-button" text :size="monthBtnSize" @click="shiftMonth(-1)">
          <template #icon>
            <n-icon><ArrowLeft24Filled /></n-icon>
          </template>
        </n-button>
        <span class="month-label">{{ monthLabel }}</span>
        <n-button class="nav-button" text :size="monthBtnSize" :disabled="monthOffset >= 0" @click="shiftMonth(1)">
          <template #icon>
            <n-icon><ArrowRight24Filled /></n-icon>
          </template>
        </n-button>
      </div>

      <div v-if="showP || showL || showTrends" class="month-board">
        <ChartProjectColumn
          v-if="showP"
          ref="projectColumnRef"
          :month-offset="monthOffset"
          :date-range="monthRange"
          :selected-project-id="selectedProjectId"
          :preview-activity-id="previewActivityId"
          @select="onSelectProject"
          @close="onCloseProject"
          @select-row="onSelectActivityRow"
          :inline-review="!reviewBesideList"
          @select-dot="onLongDotSelect"
        />

        <!-- 无趋势，或无 P：L 在底（右列 / 左列）并带明细 -->
        <section v-if="ledgerAtBottom" class="col col-ledger">
          <ChartLedgerBlock
            :date-range="monthRange"
            show-entries
            :dockable="showTrends"
            :docked="ledgerDocked"
            @toggle-entries="toggleLedgerDock"
          />
        </section>

        <div
          v-if="showChartsCol"
          class="col col-charts"
          :class="{ 'is-review': hasProjectDetail || reviewBesideList, 'is-detail': ledgerDockedWide }"
        >
          <ChartMonthReview v-if="hasProjectDetail || reviewBesideList" :date-range="monthRange" :checkin-rows="reviewCheckinRows" />
          <ChartLedgerBlock
            v-else-if="ledgerDockedWide"
            :date-range="monthRange"
            show-entries
            dockable
            :docked="ledgerDocked"
            @toggle-entries="toggleLedgerDock"
          />
          <template v-else>
            <!-- 有趋势 + 有 P 无 H：L 叠趋势上（无明细） -->
            <section v-if="showP && showL && !showH && showTrends" class="chart-section">
              <ChartLedgerBlock
                :date-range="monthRange"
                dockable
                :docked="ledgerDocked"
                :show-entries="stacked && ledgerDocked"
                @toggle-entries="toggleLedgerDock"
              />
            </section>
            <ChartTrendColumn :date-range="monthRange" :show-focus="showFocus" :show-life="showLife" />
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent, watch, onMounted, onBeforeUnmount } from "vue";
import { NButton, NIcon } from "naive-ui";
import { ArrowLeft24Filled, ArrowRight24Filled } from "@vicons/fluent";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDevice } from "@/composables/platform/useDevice";
import ChartLedgerBlock from "@/components/chart/ChartLedgerBlock.vue";
import ChartProjectColumn from "@/components/chart/ChartProjectColumn.vue";
import ChartTrendColumn from "@/components/chart/ChartTrendColumn.vue";
import ChartMonthReview from "@/components/chart/ChartMonthReview.vue";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";
import type { MonthCheckinRow } from "@/services/chart/reviewStatsService";
import { useChartLayoutBlocks } from "@/composables/chart/useChartLayoutBlocks";
import { useViewStateStore } from "@/stores/useViewStateStore";
import { readScroll, restoreScroll } from "@/composables/useViewScroll";

const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const { isMobile } = useDevice();
const monthBtnSize = computed(() => (isMobile.value ? "tiny" : "small"));
/** 与底栏堆叠同一断点：单列时账本明细不挪走顶栏 */
const STACK_MQ = "(max-width: 900px)";
const stacked = ref(typeof window !== "undefined" && window.matchMedia(STACK_MQ).matches);
let stackMq: MediaQueryList | null = null;

function onStackMqChange() {
  stacked.value = stackMq?.matches ?? false;
}

const { blocks, showTrends } = useChartLayoutBlocks();
const showH = computed(() => blocks.H);
const showP = computed(() => blocks.P);
const showL = computed(() => blocks.L);
const showFocus = computed(() => blocks.focus);
const showLife = computed(() => blocks.life);

const viewState = useViewStateStore();
const chartRoot = ref<HTMLElement | null>(null);
const CHART_SCROLL = [".chart-container", ".checkin-scroll", ".col-charts", ".detail-table-wrap"];
const previewActivityId = ref<number | null>(viewState.chartPreviewId);
const hasActivityPreview = computed(() => previewActivityId.value != null);
/** 点账本笔数：整块账本挪到趋势位 */
const ledgerDocked = ref(false);
const projectColumnRef = ref<{
  checkinRows: MonthCheckinRow[];
} | null>(null);
const reviewCheckinRows = computed(() => projectColumnRef.value?.checkinRows ?? []);

/** 0 = 本月；负数为历史月 */
const monthOffset = ref(viewState.chartMonthOffset);
const selectedProjectId = ref<number | null>(viewState.chartProjectId);
const hasProjectDetail = computed(() => selectedProjectId.value != null);
/** 宽屏才把展开账本挪到趋势位；单列留在原位，表在圈下面 */
const ledgerDockedWide = computed(() => ledgerDocked.value && !stacked.value);
/** 右侧被预览 / 项目细节 / 展开账本占用 */
const rightShowsDetail = computed(() => hasActivityPreview.value || hasProjectDetail.value || ledgerDockedWide.value);

/** 有趋势时才旁挂：有 P+H+L → 顶 H|L（无明细）；宽屏账本展开后让出顶栏 */
const topWithLedger = computed(
  () => showTrends.value && showH.value && showL.value && showP.value && (!ledgerDocked.value || stacked.value),
);
/** 两趋势都关：L 沉底并显示明细；右侧被细节占用时先藏起 */
const ledgerAtBottom = computed(() => showL.value && (!showP.value || !showTrends.value) && !ledgerDocked.value && !rightShowsDetail.value);

/** 宽屏且趋势、收支都关：Review 直接占右列 */
const reviewBesideList = computed(() => showP.value && !showTrends.value && !showL.value && !stacked.value);
/** 有 P：底栏 P | 趋势（或右侧细节 / 单独 Review） */
const splitPt = computed(() => showP.value && (showTrends.value || rightShowsDetail.value));
/** 有 P 无趋势：底栏 P | L（明细）；右侧有细节时让位 */
const splitPl = computed(() => showP.value && showL.value && !showTrends.value && !rightShowsDetail.value);
/** 有 P 且趋势收支都关：P | Review */
const splitPr = computed(() => reviewBesideList.value);
/** 无 P 有趋势：底栏 L | 趋势 */
const splitLt = computed(() => !showP.value && showL.value && showTrends.value && !rightShowsDetail.value);
/** 无 P 无趋势仅 L：L 占右轨 */
const splitLRight = computed(() => !showP.value && showL.value && !showTrends.value && !rightShowsDetail.value);
/** 趋势列，或右侧细节 / 单独 Review 出现 */
const showChartsCol = computed(() => showTrends.value || rightShowsDetail.value || reviewBesideList.value);

function clearDetail() {
  viewState.chartDetailKind = null;
}

function clearActivityPreview() {
  previewActivityId.value = null;
}

function onCloseProject() {
  selectedProjectId.value = null;
  clearActivityPreview();
}

function onSelectActivityRow(row: ProjectMonthDetailRow) {
  if (previewActivityId.value === row.activityId) {
    clearActivityPreview();
    return;
  }
  previewActivityId.value = row.activityId;
  clearDetail();
}

function toggleLedgerDock() {
  ledgerDocked.value = !ledgerDocked.value;
  if (!ledgerDocked.value) return;
  // 单列只在圈下出表，不挤掉项目细节
  if (stacked.value) return;
  // 账本展开与项目细节互斥
  selectedProjectId.value = null;
  clearActivityPreview();
  clearDetail();
}

watch(monthOffset, () => {
  clearDetail();
  // 切月保留项目选中，只收起活动预览（按当月重算明细）
  clearActivityPreview();
});

watch(
  () => blocks.P,
  (on) => {
    if (!on) {
      selectedProjectId.value = null;
      clearActivityPreview();
    }
  },
);

watch(
  () => blocks.L,
  (on) => {
    if (!on) ledgerDocked.value = false;
  },
);

watch(showTrends, (on) => {
  if (!on) clearDetail();
});

const monthRange = computed<DateRange>(() =>
  monthOffset.value === 0 ? { type: "current", unit: "month" } : { type: "offset", unit: "month", value: monthOffset.value },
);

const monthLabel = computed(() => {
  const { start } = getDateRangeBounds(monthRange.value);
  const d = new Date(start);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
});

const heatmapYear = computed(() => {
  const { start } = getDateRangeBounds(monthRange.value);
  return new Date(start).getFullYear();
});

const heatmapMonth = computed(() => {
  const { start } = getDateRangeBounds(monthRange.value);
  return new Date(start).getMonth();
});

function shiftMonth(delta: number) {
  const next = monthOffset.value + delta;
  if (next > 0) return;
  monthOffset.value = next;
}

function onHeatmapSelectMonth(payload: { year: number; month: number }) {
  const now = new Date();
  const offset = (payload.year - now.getFullYear()) * 12 + (payload.month - now.getMonth());
  if (offset > 0) return;
  monthOffset.value = offset;
}

/** 长线点：切到该点对应月，项目保持选中 */
function onLongDotSelect(jumpIso: string) {
  const [year, month] = jumpIso.split("-").map(Number);
  if (!year || !month) return;
  onHeatmapSelectMonth({ year, month: month - 1 });
}

const heatmapConfig = ref({
  title: "",
  metricName: "pomodoro",
});

function onSelectProject(projectId: number) {
  const next = selectedProjectId.value === projectId ? null : projectId;
  selectedProjectId.value = next;
  ledgerDocked.value = false;
  clearActivityPreview();
}

function saveChartPage() {
  viewState.chartMonthOffset = monthOffset.value;
  viewState.chartProjectId = selectedProjectId.value;
  viewState.chartPreviewId = previewActivityId.value;
  viewState.chartScroll = readScroll(chartRoot.value, CHART_SCROLL);
}

onMounted(() => {
  stackMq = window.matchMedia(STACK_MQ);
  stacked.value = stackMq.matches;
  stackMq.addEventListener("change", onStackMqChange);
  void restoreScroll(chartRoot.value, viewState.chartScroll);
});

onBeforeUnmount(() => {
  stackMq?.removeEventListener("change", onStackMqChange);
  stackMq = null;
  saveChartPage();
});
</script>

<style scoped>
.chart-container {
  --chart-board-right-w: 510px; /* 底栏趋势 / 底栏 L 列宽 */
  --chart-projects-max: 562px; /* 项目列上限：1080 − 510 − 8 */
  --chart-metric-row-min-h: 40px;
  --chart-rail-max: 1080px;
  --chart-col-gap: 8px;
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  max-width: 100%;
  margin: 0;
  gap: 2px;
  min-height: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  overflow-y: auto;
  position: relative;
}

/* H 与底栏同宽 */
.chart-rail {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: min(var(--chart-rail-max), 100%);
  max-width: 100%;
  margin-inline: auto;
  box-sizing: border-box;
}

.chart-top {
  flex: 0 0 auto;
  display: flex;
  justify-content: center;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
}

/* 有 P：H|L 同行；L 按内容收窄，把宽让给 H */
.chart-container.top-with-ledger .chart-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  gap: 10px var(--chart-col-gap);
  align-items: center;
}

.heatmap-block {
  min-width: 0;
  width: 100%;
  display: flex;
  justify-content: flex-start;
  overflow: hidden;
}

/* 单独热图格子变小后，整块在顶栏居中；H|L 仍靠左给收支让位 */
.chart-container:not(.top-with-ledger) .heatmap-block {
  justify-content: center;
}

.ledger-slot {
  min-width: 0;
  width: max-content;
  max-width: 100%;
  box-sizing: border-box;
  margin-top: 8px;
}

.month-nav {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 2px 0;
  margin-top: 12px;
}

.month-nav.is-mobile {
  gap: 2px;
}

.month-label {
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.5px;
  min-width: 5.5em;
  text-align: center;
  color: #24292f;
}

.month-nav.is-mobile .month-label {
  font-size: 16px;
}

.month-board {
  flex: 1;
  min-height: 0;
  display: grid;
  gap: 10px var(--chart-col-gap);
  align-items: stretch;
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

/* 有 P：P | 趋势 或 P | L；项目列封顶 */
.chart-container.split-pt .month-board,
.chart-container.split-pl .month-board,
.chart-container.split-pr .month-board {
  grid-template-columns: minmax(0, var(--chart-projects-max)) minmax(0, var(--chart-board-right-w));
}

/* 无 P：L | 趋势；趋势列有上限 */
.chart-container.split-lt .month-board {
  grid-template-columns: minmax(0, 1fr) minmax(0, var(--chart-board-right-w));
}

/* 无 P 无趋势：仅 L 占右轨 */
.chart-container.split-l-right .month-board {
  grid-template-columns: minmax(0, 1fr) var(--chart-board-right-w);
}

.chart-container.split-l-right .col-ledger {
  grid-column: 2;
}

.chart-container.split-lt .col-ledger,
.chart-container.split-lt .col-charts,
.chart-container.split-pl .col-ledger,
.chart-container.split-l-right .col-ledger {
  min-width: 0;
  overflow: hidden;
}

.col {
  min-width: 0;
  min-height: 0;
  margin-top: 12px;
}

.col-ledger {
  display: flex;
  flex-direction: column;
  align-self: stretch;
  min-width: 0;
  width: 100%;
  margin-top: 12px;
  margin-bottom: 0px;
  box-sizing: border-box;
}

.col-charts {
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow: hidden;
  align-self: stretch;
  min-height: 0;
  width: 100%;
  max-width: var(--chart-board-right-w);
  margin-top: 10px;
  margin-bottom: 0px;
  box-sizing: border-box;
}

.col-charts.is-detail :deep(.ledger-block),
.col-charts.is-review :deep(.month-review) {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  max-width: 100%;
  overflow: auto;
}

/* 叠在趋势上的 L 保持普通流 */
.chart-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
  padding: 0;
  background: transparent;
  box-sizing: border-box;
}

@media (max-width: 900px) {
  .chart-container {
    /* 左右 margin 后 width 仍 100% 会向右溢出，表右边贴边 */
    width: auto;
    margin: 6px 2px 0px 4px;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .chart-top {
    flex-direction: column;
    align-items: stretch;
  }

  /* top-with-ledger 是 grid，只改 flex-direction 仍会挤在同一行 */
  .chart-container.top-with-ledger .chart-top {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }

  /* 单列时热图独占一行，整块居中 */
  .heatmap-block {
    justify-content: center;
  }

  .ledger-slot {
    flex: 0 0 auto;
    width: 100%;
    min-width: 0;
    max-width: none;
  }

  .chart-container.split-pt .month-board,
  .chart-container.split-pl .month-board,
  .chart-container.split-pr .month-board,
  .chart-container.split-lt .month-board,
  .chart-container.split-l-right .month-board,
  .month-board {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    overflow: visible;
    gap: 2px;
    align-items: stretch;
    width: 100%;
    max-width: 100%;
    min-height: auto;
    height: auto;
  }

  .col {
    overflow: visible;
    width: 100%;
    max-height: none;
    align-self: auto;
    /* 一列跟页滚：列高随内容，避免被压矮后和下一块重叠 */
    flex: 0 0 auto;
    min-height: auto;
  }

  :deep(.col-projects) {
    order: 1;
    /* 窄屏一列：与手机同样左右留边 */
    margin-left: 12px;
    margin-right: 8px;
    width: auto;
  }

  .col-ledger {
    order: 2;
  }

  .col-charts {
    order: 3;
    overflow: visible;
    padding-bottom: 0px;
    height: auto;
    min-height: 0;
    max-width: none;
  }

  /* 窄屏一列：项目细节旁的 Review / todo 与项目列同样留边 */
  .col-charts.is-preview,
  .col-charts.is-review {
    margin-left: 12px;
    margin-right: 8px;
    width: auto;
  }

  /* 项目细节旁的 Review 在单列时同样给默认高度 */
  .col-charts.is-review :deep(.month-review) {
    flex: 0 0 280px;
    height: 280px;
    max-height: 280px;
    min-height: 280px;
  }
}

/* 手机：热图与收支上下叠；项目/趋势锁屏宽，明细表内部横滑 */
.chart-container.is-mobile {
  width: auto;
  max-width: 100%;
  /* 明细展开会改变高度；预留滚动条槽，避免内容宽度跟着跳 */
  scrollbar-gutter: stable;
}

.chart-container.is-mobile.top-with-ledger .chart-top {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0;
}

/* 手机 H|L 上下叠，热图不再给右侧收支让位 */
.chart-container.is-mobile .heatmap-block {
  justify-content: center;
}

.chart-container.is-mobile .ledger-slot {
  display: flex;
  justify-content: stretch;
  width: 100%;
  max-width: 100%;
  margin-top: 12px; /* 与下方项目列同样拉开 */
}

.chart-container.is-mobile .col-ledger {
  align-items: stretch;
  margin-top: 12px;
  margin-bottom: 6px;
}

.chart-container.is-mobile .col-charts {
  overflow: visible;
  max-width: 100%;
  min-width: 0;
  margin-bottom: 12px; /* 与下边缘留空，避免贴底 */
}

/* 手机看 task 细节或项目细节旁的 Review：与项目列同样留边 */
.chart-container.is-mobile .col-charts.is-preview,
.chart-container.is-mobile .col-charts.is-review {
  margin-left: 12px;
  margin-right: 8px;
  width: auto;
}
</style>
