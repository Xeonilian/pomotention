<template>
  <!--
    栏数只跟宽度：≤900 一栏；更宽最多两栏，不再出三栏。
    2 栏：左 月度复盘在上、项目列表在下并贴底拉满；右 H + L + T
    选中项目：列表和 HTL 用 display:none 藏起，细节和 task 预览出现在右列
    1 栏：L → T → H → 列表/P3 → 月度复盘
  -->
  <div ref="chartRoot" class="chart-container" :class="[`is-cols-${colCount}`, `is-visible-${visibleCols}`, { 'is-mobile': isMobile }]">
    <div class="chart-rail">
      <div class="chart-board">
        <section
          v-if="showLeftCol"
          class="chart-col"
          :class="{
            'chart-col-review': colCount === 2,
            'has-project-list': colCount === 2 && showP && selectedProjectId == null,
            'has-detail': colCount === 2 && selectedProjectId != null,
          }"
        >
          <template v-if="colCount === 1">
            <ChartLedgerBlock
              v-if="showL"
              :date-range="monthRange"
              dockable
              :docked="ledgerEntriesOpen"
              :show-entries="ledgerEntriesOpen"
              @toggle-entries="toggleLedgerEntries"
            />
            <ChartTrendColumn
              v-if="showTrends"
              v-show="!ledgerEntriesOpen"
              :date-range="monthRange"
              :show-focus="showFocus"
              :show-life="showLife"
            />
            <div v-if="showH" class="heatmap-block">
              <HeatmapChart
                :config="heatmapConfig"
                :selected-year="heatmapYear"
                :selected-month="heatmapMonth"
                @select-month="onHeatmapSelectMonth"
              />
            </div>
            <ChartProjectColumn
              v-if="showP"
              :month-offset="monthOffset"
              :date-range="monthRange"
              :selected-project-id="selectedProjectId"
              :preview-activity-id="previewActivityId"
              @select="onSelectProject"
              @close="onCloseProject"
              @select-row="onSelectActivityRow"
              @select-dot="onLongDotSelect"
            />
            <ChartMonthReview
              :date-range="monthRange"
              :checkin-rows="reviewCheckinRows"
              :month-label="monthLabel"
              :can-next-month="monthOffset < 0"
              @prev-month="shiftMonth(-1)"
              @next-month="shiftMonth(1)"
              @open-layout="showLayoutDialog = true"
              @review-open="reviewPaneOpen = true"
              @review-close="reviewPaneOpen = false"
            />
          </template>
          <!-- 两列：复盘在上，列表在下；选中后列表 display:none，不卸载 -->
          <ChartMonthReview
            v-if="colCount === 2"
            :date-range="monthRange"
            :checkin-rows="reviewCheckinRows"
            :month-label="monthLabel"
            :can-next-month="monthOffset < 0"
            @prev-month="shiftMonth(-1)"
            @next-month="shiftMonth(1)"
            @open-layout="showLayoutDialog = true"
            @review-open="reviewPaneOpen = true"
            @review-close="reviewPaneOpen = false"
          />
          <ChartProjectColumn
            v-if="colCount === 2 && showP"
            v-show="selectedProjectId == null"
            pane="list"
            uncapped
            :month-offset="monthOffset"
            :date-range="monthRange"
            :selected-project-id="selectedProjectId"
            :preview-activity-id="previewActivityId"
            @select="onSelectProject"
            @close="onCloseProject"
            @select-row="onSelectActivityRow"
            @select-dot="onLongDotSelect"
          />
        </section>

        <section
          v-if="showRightCol"
          class="chart-col"
          :class="{
            'chart-col-ledger': colCount === 2 && selectedProjectId == null,
            'ledger-open': ledgerEntriesOpen,
            'has-detail': colCount === 2 && selectedProjectId != null,
          }"
        >
          <!-- 选中后 HTL 用 display:none 藏起，图不卸载 -->
          <div v-show="selectedProjectId == null" class="chart-hlt">
            <div v-if="colCount !== 1 && showH" class="heatmap-block">
              <HeatmapChart
                :config="heatmapConfig"
                :selected-year="heatmapYear"
                :selected-month="heatmapMonth"
                @select-month="onHeatmapSelectMonth"
              />
            </div>
            <ChartLedgerBlock
              v-if="showL"
              :date-range="monthRange"
              dockable
              :docked="ledgerEntriesOpen"
              :show-entries="ledgerEntriesOpen"
              @toggle-entries="toggleLedgerEntries"
            />
            <ChartTrendColumn
              v-if="showTrends && colCount !== 1"
              v-show="!ledgerEntriesOpen"
              :date-range="monthRange"
              :show-focus="showFocus"
              :show-life="showLife"
            />
          </div>
          <ChartProjectColumn
            v-if="colCount === 2 && showP"
            v-show="selectedProjectId != null"
            pane="detail"
            :month-offset="monthOffset"
            :date-range="monthRange"
            :selected-project-id="selectedProjectId"
            :preview-activity-id="previewActivityId"
            @select="onSelectProject"
            @close="onCloseProject"
            @select-row="onSelectActivityRow"
            @select-dot="onLongDotSelect"
          />
        </section>
      </div>
    </div>
    <ChartLayoutDialog v-model:show="showLayoutDialog" />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent, watch, onMounted, onBeforeUnmount } from "vue";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDevice } from "@/composables/platform/useDevice";
import ChartLedgerBlock from "@/components/chart/ChartLedgerBlock.vue";
import ChartProjectColumn from "@/components/chart/ChartProjectColumn.vue";
import ChartTrendColumn from "@/components/chart/ChartTrendColumn.vue";
import ChartMonthReview from "@/components/chart/ChartMonthReview.vue";
import ChartLayoutDialog from "@/components/chart/ChartLayoutDialog.vue";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";
import { useChartLayoutBlocks } from "@/composables/chart/useChartLayoutBlocks";
import { useChartBoardCols } from "@/composables/chart/useChartBoardCols";
import { useMonthCheckinCache } from "@/composables/chart/useMonthCheckinCache";
import { useViewStateStore } from "@/stores/useViewStateStore";
import { readScroll, restoreScroll } from "@/composables/useViewScroll";

const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const { isMobile } = useDevice();
const { colCount } = useChartBoardCols();
const { blocks, showTrends } = useChartLayoutBlocks();
const showH = computed(() => blocks.H);
const showP = computed(() => blocks.P);
const showL = computed(() => blocks.L);
const showFocus = computed(() => blocks.focus);
const showLife = computed(() => blocks.life);

const viewState = useViewStateStore();
const chartRoot = ref<HTMLElement | null>(null);
const CHART_SCROLL = [".chart-container", ".checkin-scroll", ".chart-col", ".detail-table-wrap"];
const previewActivityId = ref<number | null>(viewState.chartPreviewId);
const showLayoutDialog = ref(false);
/** 三列点开月度复盘：先藏项目列表，好让写作区露出来 */
const reviewPaneOpen = ref(false);
/** 点笔数：明细留在收支块内展开；默认收起。展开时用 display:none 藏趋势，不卸载以免回来重建图 */
const ledgerEntriesOpen = ref(false);

/** 0 = 本月；负数为历史月 */
const monthOffset = ref(viewState.chartMonthOffset);
const selectedProjectId = ref<number | null>(viewState.chartProjectId);
const { checkin } = useMonthCheckinCache(monthOffset);
const reviewCheckinRows = computed(() => checkin.value?.rows ?? []);

/** 单列整页；两列左列始终放复盘（列表可关） */
const showLeftCol = computed(() => true);
const showRightCol = computed(() => {
  if (colCount.value === 1) return false;
  return showH.value || showL.value || showTrends.value || selectedProjectId.value != null;
});
const visibleCols = computed(() => {
  let n = 0;
  if (showLeftCol.value) n += 1;
  if (showRightCol.value) n += 1;
  return Math.max(1, n);
});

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

function toggleLedgerEntries() {
  ledgerEntriesOpen.value = !ledgerEntriesOpen.value;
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
    if (!on) ledgerEntriesOpen.value = false;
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
  clearActivityPreview();
}

function saveChartPage() {
  viewState.chartMonthOffset = monthOffset.value;
  viewState.chartProjectId = selectedProjectId.value;
  viewState.chartPreviewId = previewActivityId.value;
  viewState.chartScroll = readScroll(chartRoot.value, CHART_SCROLL);
}

onMounted(() => {
  void restoreScroll(chartRoot.value, viewState.chartScroll);
});

onBeforeUnmount(() => {
  saveChartPage();
});
</script>

<style scoped>
.chart-container {
  --chart-metric-row-min-h: 40px;
  --chart-col-gap: 10px;
  --chart-col-max: 650px;
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  max-width: 100%;
  margin: 0;
  /* 宽屏四周留空，栏不贴窗口边 */
  padding: 8px 10px 10px;
  gap: 2px;
  min-height: 0;
  box-sizing: border-box;
  overflow-x: hidden;
  overflow-y: auto;
  position: relative;
}

.chart-rail {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

.chart-board {
  flex: 1;
  min-height: 0;
  display: grid;
  gap: 10px var(--chart-col-gap);
  align-items: stretch;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

.chart-container.is-visible-1 .chart-board {
  grid-template-columns: minmax(0, 1fr);
}

.chart-container.is-visible-2 .chart-board {
  /* 两栏各最多 850；多出来的宽度左右留白，两列一起居中 */
  grid-template-columns: minmax(0, var(--chart-col-max)) minmax(0, var(--chart-col-max));
  justify-content: center;
}

.chart-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  width: 100%;
  max-width: var(--chart-col-max);
  justify-self: stretch;
  overflow: hidden;
}

/* 只剩一栏时拉满可用宽度，右侧不再空一大块 */
.chart-container.is-cols-1 .chart-col,
.chart-container.is-visible-1 .chart-col {
  max-width: none;
}

/* 两列左栏：复盘吃掉列表上方剩余高度，列表按内容贴底 */
.chart-col-review.has-project-list {
  align-self: stretch;
  height: 100%;
  max-height: 100%;
  overflow: hidden;
  padding: 20px 10px 0;
  box-sizing: border-box;
}

.chart-col-review.has-project-list :deep(.month-review) {
  flex: 1 1 auto;
  min-height: 180px;
  height: auto;
  max-height: none;
  margin-bottom: 0;
}

.chart-col-review.has-project-list :deep(.month-review__body),
.chart-col-review.has-project-list :deep(.month-review__textarea),
.chart-col-review.has-project-list :deep(.month-review__placeholder) {
  flex: 1 1 auto;
  min-height: 0;
  height: auto;
  max-height: none;
}

.chart-col-review.has-project-list :deep(.col-projects),
.chart-col-review.has-project-list :deep(.col-projects.is-uncapped),
.chart-col-review.has-project-list :deep(.col-projects-main),
.chart-col-review.has-project-list :deep(.checkin-grid),
.chart-col-review.has-project-list :deep(.checkin-scroll) {
  flex: 0 0 auto;
  min-height: 0;
  height: auto;
  max-height: none;
}

/* 列表过高时仍可贴底滚动，不把复盘挤没 */
.chart-col-review.has-project-list :deep(.col-projects) {
  flex-shrink: 1;
  max-height: calc(100% - 180px);
  overflow: hidden;
}

.chart-col-review.has-project-list :deep(.checkin-scroll) {
  overflow: auto;
}

/* 选中后左栏只留复盘，复盘拉满高度 */
.chart-col-review.has-detail {
  align-self: stretch;
  height: 100%;
  max-height: 100%;
  overflow: hidden;
}

.chart-col-review.has-detail :deep(.month-review) {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  max-height: 100%;
}

.chart-col-review.has-detail :deep(.month-review__body),
.chart-col-review.has-detail :deep(.month-review__textarea),
.chart-col-review.has-detail :deep(.month-review__placeholder) {
  flex: 1 1 auto;
  min-height: 0;
  height: auto;
  max-height: none;
}

/* 编辑区跟细框一起拉满，不被内容高度卡住 */
.chart-col-review.has-detail :deep(.month-review__textarea) {
  field-sizing: fixed;
}

.chart-hlt {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.chart-col.has-detail :deep(.col-projects.is-detail) {
  flex: 1 1 auto;
  min-height: 160px;
  max-height: none;
  overflow: hidden;
}

.heatmap-block {
  min-width: 0;
  width: 100%;
  display: flex;
  justify-content: flex-start;
  overflow: hidden;
  flex: 0 0 auto;
}

.chart-col :deep(.ledger-block) {
  flex: 0 0 auto;
  min-width: 0;
}

.chart-col :deep(.col-projects) {
  flex: 0 1 auto;
  min-height: 0;
  max-width: none;
  margin-top: 0;
}

.chart-col :deep(.col-projects.is-detail) {
  flex: 0 1 auto;
  min-height: 160px;
  max-height: 100%;
}

.chart-col-ledger :deep(.ledger-block) {
  flex: 0 1 auto;
  min-height: 0;
  max-height: 50%;
}

.chart-col-ledger.ledger-open :deep(.ledger-block) {
  flex: 1 1 auto;
  max-height: none;
}

.chart-col-ledger :deep(.ledger-table-wrap) {
  flex: 1 1 auto;
  max-height: min(420px, 40vh);
  min-height: 0;
}

.chart-col-ledger.ledger-open :deep(.ledger-table-wrap) {
  max-height: none;
}

.chart-col :deep(.month-review) {
  flex: 0 1 auto;
  min-height: 180px;
  height: auto;
  max-height: 100%;
}

.chart-col-review:not(.has-detail):not(.has-project-list) :deep(.month-review) {
  flex: 0 1 auto;
  min-height: 180px;
  height: auto;
  max-height: 100%;
}


.chart-col :deep(.trend-column) {
  flex: 1 1 auto;
  min-height: 0;
}

@media (max-width: 900px) {
  .chart-container {
    width: auto;
    margin: 6px 2px 0px 4px;
    padding: 0;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .chart-board,
  .chart-container.is-cols-1 .chart-board {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    overflow: visible;
    gap: 8px;
    min-height: auto;
    height: auto;
  }

  .chart-col {
    overflow: visible;
    min-height: auto;
    height: auto;
    max-width: none;
  }

  .chart-col :deep(.col-projects) {
    margin-left: 12px;
    margin-right: 8px;
    width: auto;
  }

  .chart-col :deep(.month-review) {
    flex: 0 0 560px;
    height: 560px;
    max-height: 560px;
    min-height: 560px;
    margin-left: 12px;
    margin-right: 8px;
    width: auto;
  }

  .chart-col :deep(.trend-column) {
    overflow: visible;
    height: auto;
  }
}

.chart-container.is-mobile {
  width: auto;
  max-width: 100%;
  scrollbar-gutter: stable;
}

.chart-container.is-mobile .heatmap-block {
  justify-content: center;
}
</style>
