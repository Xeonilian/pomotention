<template>
  <!--
    栏数只跟宽度：≤900 一栏；901–1279 两栏；≥1280 三栏。
    3 栏：左 P1 列表 + 选中后同栏出 P3 细节，中 月度复盘，右 H + L + T
    2 栏：左 月度复盘（P3 也在左），右 L + H + 列表 + T
    1 栏：L → T → H → 列表/P3 → 月度复盘
    关一块只从原栏拿掉；月度复盘在三栏中列、两栏左列（单列时在最底）。
  -->
  <div ref="chartRoot" class="chart-container" :class="[`is-cols-${colCount}`, `is-visible-${visibleCols}`, { 'is-mobile': isMobile }]">
    <div class="chart-rail">
      <div class="chart-board">
        <section
          v-if="showLeftCol"
          class="chart-col"
          :class="{
            'chart-col-review': colCount === 2,
            'chart-col-list': colCount === 3,
            'has-detail': (colCount === 2 || colCount === 3) && selectedProjectId != null,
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
          <!-- 两列：复盘在左列；点开项目后细节仍在左列，列表先收起 -->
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
            v-if="colCount === 2 && showP && selectedProjectId != null"
            :month-offset="monthOffset"
            :date-range="monthRange"
            :selected-project-id="selectedProjectId"
            :preview-activity-id="previewActivityId"
            @select="onSelectProject"
            @close="onCloseProject"
            @select-row="onSelectActivityRow"
            @select-dot="onLongDotSelect"
          />
          <!-- 三列：列表在左列，选中后细节也在左列下方 -->
          <ChartProjectColumn
            v-if="colCount === 3 && showP"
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
          <ChartProjectColumn
            v-if="colCount === 3 && showP && selectedProjectId != null"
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

        <section v-if="showMidCol" class="chart-col chart-col-mid chart-col-review">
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
        </section>

        <section v-if="showRightCol" class="chart-col" :class="{ 'chart-col-ledger': colCount === 3, 'ledger-open': ledgerEntriesOpen }">
          <div v-if="colCount === 3 && showH" class="heatmap-block">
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
          <template v-if="colCount === 2">
            <div v-if="showH" class="heatmap-block">
              <HeatmapChart
                :config="heatmapConfig"
                :selected-year="heatmapYear"
                :selected-month="heatmapMonth"
                @select-month="onHeatmapSelectMonth"
              />
            </div>
            <ChartProjectColumn
              v-if="showP && selectedProjectId == null"
              :month-offset="monthOffset"
              :date-range="monthRange"
              :selected-project-id="null"
              :preview-activity-id="null"
              @select="onSelectProject"
              @close="onCloseProject"
              @select-row="onSelectActivityRow"
              @select-dot="onLongDotSelect"
            />
          </template>
          <ChartTrendColumn
            v-if="showTrends && colCount !== 1"
            v-show="!ledgerEntriesOpen"
            :date-range="monthRange"
            :show-focus="showFocus"
            :show-life="showLife"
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

/** 单列整页；两列左列放复盘；三列左列放项目列表，选中后也不收列 */
const showLeftCol = computed(() => {
  if (colCount.value !== 3) return true;
  return showP.value;
});
const showMidCol = computed(() => colCount.value === 3);
const showRightCol = computed(() => {
  if (colCount.value === 1) return false;
  if (colCount.value === 2) return showL.value || showTrends.value || showH.value || showP.value;
  return showH.value || showL.value || showTrends.value;
});
const visibleCols = computed(() => {
  let n = 0;
  if (showLeftCol.value) n += 1;
  if (showMidCol.value) n += 1;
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
  --chart-col-gap: 8px;
  --chart-col-max: 800px;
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
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.35fr);
}

.chart-container.is-visible-3 .chart-board {
  /* 第一列比均分宽 50px，其余两列平分剩下的 */
  grid-template-columns: minmax(0, calc((100% - 2 * var(--chart-col-gap)) / 3 + 50px)) minmax(0, 1fr) minmax(0, 1fr);
}

.chart-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  width: 100%;
  max-width: var(--chart-col-max);
  /* 封顶后贴左，多出来的宽度留在右侧 */
  justify-self: start;
  overflow: hidden;
}

/* 左栏复盘、中栏项目：按内容收住，不拉满窗口；超出再在栏内滚 */
.chart-col-review,
.chart-col-mid,
.chart-col-list {
  align-self: start;
  height: auto;
  max-height: 100%;
  overflow: auto;
}

/* 三列左栏项目列表：上方 20px，左右留空，不贴边 */
.chart-col-list {
  padding: 20px 10px 0;
  box-sizing: border-box;
}

/* 选中后左栏拉满，细节吃掉列表下面剩下的高度 */
.chart-col-list.has-detail {
  align-self: stretch;
  height: 100%;
  max-height: 100%;
  overflow: hidden;
}

.chart-col-list.has-detail :deep(.col-projects.is-detail) {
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

/* 三列中列：细节按内容排，超出在栏内滚 */
.chart-col-mid :deep(.col-projects.is-detail) {
  flex: 0 1 auto;
  min-height: 160px;
  max-height: 100%;
}

.chart-col-mid :deep(.col-projects.is-uncapped) {
  flex: 0 0 auto;
}

.chart-col-mid {
  overflow: auto;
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

.chart-col-review.has-detail:not(.has-project-list) :deep(.month-review) {
  flex: 0 1 auto;
  min-height: 160px;
  height: auto;
  max-height: 100%;
}

.chart-col-review.has-project-list {
  overflow: auto;
}

/* 复盘在上、列表在下：写作区按内容排，列表跟在下面 */
.chart-col-review.has-project-list :deep(.month-review) {
  flex: 0 1 auto;
  min-height: 180px;
  height: auto;
  max-height: 100%;
}

.chart-col-review.has-detail :deep(.month-review) {
  flex: 0 1 auto;
  min-height: 160px;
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
  }

  .chart-col :deep(.col-projects) {
    margin-left: 12px;
    margin-right: 8px;
    width: auto;
  }

  .chart-col :deep(.month-review) {
    flex: 0 0 280px;
    height: 280px;
    max-height: 280px;
    min-height: 280px;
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
