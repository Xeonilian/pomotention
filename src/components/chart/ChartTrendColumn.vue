<template>
  <div
    ref="rootRef"
    class="trend-column"
    :class="{ 'is-mobile': isMobile }"
    :style="detailChartH != null ? { '--detail-metric-chart-h': `${detailChartH}px` } : undefined"
  >
    <section
      v-if="showFocus"
      class="chart-section chart-section--dense"
      :class="{ 'is-detail': detailKind != null && isFocusDetail }"
    >
      <ChartMetricRow
        v-show="showMetric('pomodoro')"
        metric="pomodoro"
        kind="pomo"
        icon="🍅"
        :date-range="dateRange"
        :icon-active="detailKind === 'pomodoro'"
        @icon-click="toggleDetail('pomodoro')"
      />
      <ChartMetricRow
        v-show="showMetric('interrupt')"
        icon="💭"
        :date-range="dateRange"
        :custom-primary="interruptPrimary"
        :custom-series="interruptSeries"
        stacked
        dual-y
        :icon-active="detailKind === 'interrupt'"
        @icon-click="toggleDetail('interrupt')"
      />
      <ChartMetricRow
        v-show="showMetric('reward')"
        metric="reward"
        kind="avg-month"
        icon="😀"
        :date-range="dateRange"
        :icon-active="detailKind === 'reward'"
        @icon-click="toggleDetail('reward')"
      />
      <ChartMetricRow
        v-show="showMetric('energy')"
        metric="energy"
        kind="avg-month"
        icon="⚡"
        :date-range="dateRange"
        :icon-active="detailKind === 'energy'"
        @icon-click="toggleDetail('energy')"
      />
      <!-- 预约趋势待接 -->
      <ChartMetricDetailTable v-if="detailTable && isFocusDetail" :table="detailTable" />
    </section>
    <section
      v-if="showLife"
      class="chart-section chart-section--dense"
      :class="{ 'is-detail': detailKind != null && isLifeDetail }"
    >
      <ChartMetricRow
        v-show="showMetric('drink')"
        icon="💧"
        :date-range="dateRange"
        :custom-primary="drinkPrimary"
        :custom-series="drinkSeries"
        dual-y
        :icon-active="detailKind === 'drink'"
        @icon-click="toggleDetail('drink')"
      />
      <ChartMetricRow
        v-show="showMetric('eat')"
        icon="🍚"
        :date-range="dateRange"
        :custom-primary="eatPrimary"
        :custom-series="eatSeries"
        stacked
        :icon-active="detailKind === 'eat'"
        @icon-click="toggleDetail('eat')"
      />
      <ChartMetricRow
        v-show="showMetric('sleep')"
        icon="😴"
        :date-range="dateRange"
        :custom-primary="sleepPrimary"
        :custom-series="sleepSeries"
        dual-y
        :icon-active="detailKind === 'sleep'"
        @icon-click="toggleDetail('sleep')"
      />
      <ChartMetricRow
        v-show="showMetric('activity')"
        icon="🚪"
        :date-range="dateRange"
        :custom-primary="activityPrimary"
        :custom-series="activitySeries"
        dual-y
        :icon-active="detailKind === 'activity'"
        @icon-click="toggleDetail('activity')"
      />
      <ChartMetricDetailTable v-if="detailTable && isLifeDetail" :table="detailTable" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toValue, watch } from "vue";
import type { Activity } from "@/core/types/Activity";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useViewStateStore } from "@/stores/useViewStateStore";
import { useDevice } from "@/composables/platform/useDevice";
import { buildMonthLifeChartSeries } from "@/services/chart/monthLifeChartSeries";
import { buildMonthInterruptChartSeries } from "@/services/chart/monthInterruptChartSeries";
import { buildMonthMetricDetailTable, type ChartMetricDetailKind } from "@/services/chart/monthMetricDetailRows";
import { METRICS, METRIC_DEFINITIONS } from "@/core/types/Metrics";
import ChartMetricRow from "@/components/chart/ChartMetricRow.vue";
import type { CustomMetricSeries } from "@/components/chart/ChartMetricRow.vue";
import ChartMetricDetailTable from "@/components/chart/ChartMetricDetailTable.vue";

const props = defineProps<{
  dateRange: DateRange;
  showFocus: boolean;
  showLife: boolean;
}>();

const dataStore = useDataStore();
const settingStore = useSettingStore();
const viewState = useViewStateStore();
const { isMobile } = useDevice();

const rootRef = ref<HTMLElement | null>(null);
const detailKind = ref<ChartMetricDetailKind | null>((viewState.chartDetailKind as ChartMetricDetailKind | null) ?? null);
/** 进明细前 canvas 高度；其它行藏起后不能让剩下那张图重新分高 */
const detailChartH = ref<number | null>(null);

const FOCUS_KINDS = new Set<ChartMetricDetailKind>(["pomodoro", "interrupt", "reward", "energy"]);
const LIFE_KINDS = new Set<ChartMetricDetailKind>(["drink", "eat", "sleep", "activity"]);
const isFocusDetail = computed(() => detailKind.value != null && FOCUS_KINDS.has(detailKind.value));
const isLifeDetail = computed(() => detailKind.value != null && LIFE_KINDS.has(detailKind.value));

function clearDetail() {
  detailKind.value = null;
  detailChartH.value = null;
}

function toggleDetail(kind: ChartMetricDetailKind) {
  if (detailKind.value === kind) {
    clearDetail();
    return;
  }
  // 量的是图本身，不是整行：手机上行可能比 canvas 高
  const chartEl = rootRef.value?.querySelector<HTMLElement>(".chart-el");
  detailChartH.value = chartEl && chartEl.offsetHeight > 0 ? chartEl.offsetHeight : null;
  detailKind.value = kind;
}

/** 展开明细：只显示当前行；其余行隐藏但保持挂载，避免回来时重建图 */
function showMetric(kind: ChartMetricDetailKind): boolean {
  return detailKind.value == null || detailKind.value === kind;
}

watch(
  () => getDateRangeBounds(props.dateRange).start,
  () => clearDetail(),
);

watch(detailKind, (kind) => {
  viewState.chartDetailKind = kind;
});

const lifeSeries = computed(() => {
  const activityById = toValue(dataStore.activityById) as Map<number, Activity>;
  return buildMonthLifeChartSeries({
    tasks: dataStore.taskList,
    activityById,
    range: props.dateRange,
    drinkCupMl: settingStore.settings.drinkCupMl ?? 200,
  });
});

const interruptSeriesData = computed(() => buildMonthInterruptChartSeries(dataStore.taskList, props.dateRange));

const detailTable = computed(() => {
  const kind = detailKind.value;
  if (kind == null) return null;
  const activityById = toValue(dataStore.activityById) as Map<number, Activity>;
  return buildMonthMetricDetailTable({
    kind,
    range: props.dateRange,
    todos: dataStore.todoList,
    tasks: dataStore.taskList,
    activityById,
  });
});

/** 主数字：有数据日均值（非月合计） */
const interruptPrimary = computed(() => interruptSeriesData.value.dayAverageCount.toFixed(1));
const drinkPrimary = computed(() => `${(lifeSeries.value.dayAverages.drinkMl / 1000).toFixed(1)}L`);
const eatPrimary = computed(() => lifeSeries.value.dayAverages.eatTotalCount.toFixed(1));
const sleepPrimary = computed(() => `${lifeSeries.value.dayAverages.sleepHours.toFixed(1)}h`);
const activityPrimary = computed(() => `${Math.round(lifeSeries.value.dayAverages.activityMinutes)}min`);

const interruptSeries = computed<CustomMetricSeries[]>(() => [
  {
    key: "interrupt_internal",
    label: METRIC_DEFINITIONS[METRICS.INTERRUPTION_INTERNAL].label,
    type: "bar",
    color: METRIC_DEFINITIONS[METRICS.INTERRUPTION_INTERNAL].defaultColor,
    data: interruptSeriesData.value.internalCount,
  },
  {
    key: "interrupt_external",
    label: METRIC_DEFINITIONS[METRICS.INTERRUPTION_EXTERNAL].label,
    type: "bar",
    color: METRIC_DEFINITIONS[METRICS.INTERRUPTION_EXTERNAL].defaultColor,
    data: interruptSeriesData.value.externalCount,
  },
  {
    key: "interrupt_minutes",
    label: "分钟",
    type: "line",
    color: "#909399",
    data: interruptSeriesData.value.durationMinutes,
    yAxisIndex: 1,
  },
]);

const drinkSeries = computed<CustomMetricSeries[]>(() => [
  { key: "life_drink_count", label: "次数", type: "bar", color: "#2080f0", data: lifeSeries.value.drinkCount },
  {
    key: "life_drink_ml",
    label: "水量",
    type: "line",
    color: "#66b1ff",
    data: lifeSeries.value.drinkMl,
    yAxisIndex: 1,
  },
]);

const eatSeries = computed<CustomMetricSeries[]>(() => [
  { key: "life_eat_meal", label: "正餐", type: "bar", color: "#d07050", data: lifeSeries.value.eatMealCount },
  { key: "life_eat_dessert", label: "甜点", type: "bar", color: "#e08ab0", data: lifeSeries.value.eatDessertCount },
  { key: "life_eat_apple", label: "水果", type: "bar", color: "#5aad5a", data: lifeSeries.value.eatAppleCount },
  { key: "life_eat_supplement", label: "补剂", type: "bar", color: "#7a9cc6", data: lifeSeries.value.eatSupplementCount },
]);

const sleepSeries = computed<CustomMetricSeries[]>(() => [
  {
    key: "life_sleep_bed",
    label: "入睡时",
    type: "line",
    color: "#8e44ad",
    data: lifeSeries.value.sleepBedHour,
    tooltipFormat: "hhmm",
  },
  {
    key: "life_sleep_hours",
    label: "时长h",
    type: "bar",
    color: "#c39bd3",
    data: lifeSeries.value.sleepHours,
    yAxisIndex: 1,
  },
]);

const activitySeries = computed<CustomMetricSeries[]>(() => [
  { key: "life_act_count", label: "次数", type: "bar", color: "#8040f0", data: lifeSeries.value.activityCount },
  {
    key: "life_act_min",
    label: "分钟",
    type: "line",
    color: "#b388ff",
    data: lifeSeries.value.activityMinutes,
    yAxisIndex: 1,
  },
]);
</script>

<style scoped>
.trend-column {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.chart-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
  padding: 0;
  background: transparent;
  box-sizing: border-box;
}

/* 工作执行 / 生活习惯：行直接参与列均分，跨组等高 */
.chart-section--dense {
  display: contents;
}

.trend-column :deep(.metric-row) {
  flex: 1 1 0;
  min-height: var(--chart-metric-row-min-h);
  /* 略高于 8 行均分：8 张仍能铺满，关掉一块时单图不再被拉高 */
  max-height: calc(100% / 8 + 8px);
  align-items: stretch;
}

.trend-column :deep(.metric-chart) {
  height: 100%;
  min-height: 0;
}

.trend-column :deep(.chart-el) {
  height: 100%;
  min-height: 0;
}

/* 展开明细：行不再均分拔高；canvas 保持进明细前的高度 */
.chart-section--dense.is-detail :deep(.metric-row) {
  flex: 0 0 auto;
  max-height: none;
  min-height: 0;
}

.chart-section--dense.is-detail :deep(.metric-chart),
.chart-section--dense.is-detail :deep(.chart-el) {
  height: var(--detail-metric-chart-h, 100%);
  min-height: var(--detail-metric-chart-h, 0);
}

.trend-column :deep(.detail-table-wrap) {
  flex: 1 1 auto;
  min-height: 120px;
  max-height: none;
  overflow: auto;
}

@media (max-width: 900px) {
  .trend-column {
    overflow: visible;
    height: auto;
  }

  .chart-section--dense {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    gap: 4px;
  }

  .trend-column :deep(.metric-row) {
    flex: 0 0 auto;
    max-height: none;
    min-height: 44px;
  }

  .trend-column :deep(.metric-chart) {
    height: 44px;
    min-height: 44px;
  }

  .trend-column :deep(.chart-el) {
    min-height: 44px;
  }

  .chart-section--dense.is-detail :deep(.metric-chart),
  .chart-section--dense.is-detail :deep(.chart-el) {
    height: var(--detail-metric-chart-h, 44px);
    min-height: var(--detail-metric-chart-h, 44px);
  }
}

.trend-column.is-mobile {
  overflow: hidden;
  max-width: 100%;
  min-width: 0;
}

.trend-column.is-mobile :deep(.detail-table-wrap),
.trend-column.is-mobile :deep(.n-data-table) {
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.trend-column.is-mobile :deep(.detail-table-wrap) {
  margin-left: 12px;
  margin-right: 8px;
  width: auto;
  max-width: none;
  overflow: auto;
  scrollbar-width: none;
}

.trend-column.is-mobile :deep(.detail-table-wrap)::-webkit-scrollbar {
  display: none;
}
</style>
