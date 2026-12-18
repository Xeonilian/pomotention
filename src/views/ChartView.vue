<template>
  <!--
    有 P：顶 H|L（无明细），底 P|T — L 不跟 T 抢右列
    无 P：顶 H（或月导航），底 L|T 1:1（L 含明细）
    有 P 无 H：L 临时叠在 T 上（无明细）
  -->
  <div
    class="chart-container"
    :class="{
      'is-mobile': isMobile,
      'top-with-ledger': topWithLedger,
      'split-pt': splitPt,
      'split-lt': splitLt,
    }"
  >
    <div class="chart-rail">
      <div v-if="showH" class="chart-top">
        <div class="heatmap-block">
          <HeatmapChart
            :config="heatmapConfig"
            :selected-year="heatmapYear"
            :selected-month="heatmapMonth"
            @select-month="onHeatmapSelectMonth"
          />
        </div>
        <section v-if="topWithLedger" class="ledger-slot">
          <ChartLedgerBlock :date-range="monthRange" />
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
        <div v-if="showP" class="col col-projects" v-memo="[checkin, selectedProjectId]">
          <ProjectMonthCheckinGrid
            :day-isos="checkin?.dayIsos ?? emptyDayIsos"
            :rows="checkin?.rows ?? emptyCheckinRows"
            :selected-id="selectedProjectId"
            @select="onSelectProject"
          />
          <ProjectLongView
            v-if="selectedProjectId != null && selectedLong"
            :title="selectedLong.title"
            :color="selectedLong.color"
            :dots="selectedLong.dots"
            @close="selectedProjectId = null"
          />
        </div>

        <!-- 无 P：L 左列 + 明细 -->
        <section v-if="!showP && showL" class="col col-ledger">
          <ChartLedgerBlock :date-range="monthRange" show-entries />
        </section>

        <div v-if="showChartsCol" class="col col-charts">
          <!-- 有 P 无 H：L 无处旁挂，叠在趋势上（仍无明细） -->
          <section v-if="showP && showL && !showH" class="chart-section">
            <ChartLedgerBlock :date-range="monthRange" />
          </section>
          <section
            v-if="showFocus"
            class="chart-section chart-section--dense"
            :class="{ 'is-detail': detailKind != null && isFocusDetail }"
          >
            <ChartMetricRow
              v-if="showMetric('pomodoro')"
              metric="pomodoro"
              kind="pomo"
              icon="🍅"
              :date-range="monthRange"
              :icon-active="detailKind === 'pomodoro'"
              @icon-click="toggleDetail('pomodoro')"
            />
            <ChartMetricRow
              v-if="showMetric('interrupt')"
              icon="💭"
              :date-range="monthRange"
              :custom-primary="interruptPrimary"
              :custom-series="interruptSeries"
              stacked
              dual-y
              :icon-active="detailKind === 'interrupt'"
              @icon-click="toggleDetail('interrupt')"
            />
            <ChartMetricRow
              v-if="showMetric('reward')"
              metric="reward"
              kind="avg-month"
              icon="😀"
              :date-range="monthRange"
              :icon-active="detailKind === 'reward'"
              @icon-click="toggleDetail('reward')"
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
              v-if="showMetric('energy')"
              metric="energy"
              kind="avg-month"
              icon="⚡"
              :date-range="monthRange"
              :icon-active="detailKind === 'energy'"
              @icon-click="toggleDetail('energy')"
            />
            <ChartMetricRow
              v-if="showMetric('drink')"
              icon="💧"
              :date-range="monthRange"
              :custom-primary="drinkPrimary"
              :custom-series="drinkSeries"
              dual-y
              :icon-active="detailKind === 'drink'"
              @icon-click="toggleDetail('drink')"
            />
            <ChartMetricRow
              v-if="showMetric('eat')"
              icon="🍚"
              :date-range="monthRange"
              :custom-primary="eatPrimary"
              :custom-series="eatSeries"
              stacked
              :icon-active="detailKind === 'eat'"
              @icon-click="toggleDetail('eat')"
            />
            <ChartMetricRow
              v-if="showMetric('sleep')"
              icon="😴"
              :date-range="monthRange"
              :custom-primary="sleepPrimary"
              :custom-series="sleepSeries"
              dual-y
              :icon-active="detailKind === 'sleep'"
              @icon-click="toggleDetail('sleep')"
            />
            <ChartMetricRow
              v-if="showMetric('activity')"
              icon="🚪"
              :date-range="monthRange"
              :custom-primary="activityPrimary"
              :custom-series="activitySeries"
              dual-y
              :icon-active="detailKind === 'activity'"
              @icon-click="toggleDetail('activity')"
            />
            <ChartMetricDetailTable v-if="detailTable && isLifeDetail" :table="detailTable" />
          </section>
        </div>
    </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent, toValue, watch } from "vue";
import { NButton, NIcon } from "naive-ui";
import { ArrowLeft24Filled, ArrowRight24Filled } from "@vicons/fluent";
import type { Activity } from "@/core/types/Activity";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useSyncStore } from "@/stores/useSyncStore";
import { useTagStore } from "@/stores/useTagStore";
import { computeMonthCheckin, computeProjectYearDots, type MonthCheckinResult } from "@/services/chart/reviewStatsService";
import { useDevice } from "@/composables/platform/useDevice";
import { buildMonthLifeChartSeries } from "@/services/chart/monthLifeChartSeries";
import { buildMonthInterruptChartSeries } from "@/services/chart/monthInterruptChartSeries";
import {
  buildMonthMetricDetailTable,
  type ChartMetricDetailKind,
} from "@/services/chart/monthMetricDetailRows";
import { METRICS, METRIC_DEFINITIONS } from "@/core/types/Metrics";
import ChartMetricRow from "@/components/chart/ChartMetricRow.vue";
import type { CustomMetricSeries } from "@/components/chart/ChartMetricRow.vue";
import ChartMetricDetailTable from "@/components/chart/ChartMetricDetailTable.vue";
import ChartLedgerBlock from "@/components/chart/ChartLedgerBlock.vue";
import ProjectMonthCheckinGrid from "@/components/chart/ProjectMonthCheckinGrid.vue";
import ProjectLongView from "@/components/chart/ProjectLongView.vue";
import { useChartLayoutBlocks } from "@/composables/chart/useChartLayoutBlocks";

const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const dataStore = useDataStore();
const syncStore = useSyncStore();
const settingStore = useSettingStore();
const projectStore = useProjectStore();
const tagStore = useTagStore();
const { isMobile } = useDevice();
const monthBtnSize = computed(() => (isMobile.value ? "tiny" : "small"));

const { blocks, showTrends } = useChartLayoutBlocks();
const showH = computed(() => blocks.H);
const showP = computed(() => blocks.P);
const showL = computed(() => blocks.L);
const showFocus = computed(() => blocks.focus);
const showLife = computed(() => blocks.life);

/** 有 P+H+L：L 旁挂顶栏，不占底右 */
const topWithLedger = computed(() => showH.value && showL.value && showP.value);
/** 有 P：底栏 P | 趋势列 */
const splitPt = computed(() => showP.value && showTrends.value);
/** 无 P：底栏 L | 趋势 1:1 */
const splitLt = computed(() => !showP.value && showL.value && showTrends.value);
/** 右列：趋势，或（有 P 无 H 时的 L） */
const showChartsCol = computed(
  () => showTrends.value || (showP.value && showL.value && !showH.value),
);

const isDataReady = computed(() => {
  if (settingStore.settings.localOnlyMode) {
    return dataStore.isDataLoaded;
  }
  return dataStore.isDataLoaded && !syncStore.isSyncing && !syncStore.syncError;
});

/** 0 = 本月；负数为历史月 */
const monthOffset = ref(0);
const selectedProjectId = ref<number | null>(null);
/** 展开某指标本月明细；再点同一 icon 收起 */
const detailKind = ref<ChartMetricDetailKind | null>(null);

const FOCUS_KINDS = new Set<ChartMetricDetailKind>(["pomodoro", "interrupt", "reward"]);
const LIFE_KINDS = new Set<ChartMetricDetailKind>(["energy", "drink", "eat", "sleep", "activity"]);
const isFocusDetail = computed(() => detailKind.value != null && FOCUS_KINDS.has(detailKind.value));
const isLifeDetail = computed(() => detailKind.value != null && LIFE_KINDS.has(detailKind.value));

function toggleDetail(kind: ChartMetricDetailKind) {
  detailKind.value = detailKind.value === kind ? null : kind;
}

function showMetric(kind: ChartMetricDetailKind): boolean {
  return detailKind.value == null || detailKind.value === kind;
}

watch(monthOffset, () => {
  detailKind.value = null;
  selectedProjectId.value = null;
});

watch(
  () => blocks.P,
  (on) => {
    if (!on) selectedProjectId.value = null;
  },
);

watch(showTrends, (on) => {
  if (!on) detailKind.value = null;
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

const heatmapConfig = ref({
  title: "",
  metricName: "pomodoro",
});

/** 稳定空引用，避免每次 render 新建 [] 打穿子组件 */
const emptyDayIsos: string[] = [];
const emptyCheckinRows: MonthCheckinResult["rows"] = [];

const lifeSeries = computed(() => {
  const activityById = toValue(dataStore.activityById) as Map<number, Activity>;
  return buildMonthLifeChartSeries({
    tasks: dataStore.taskList,
    activityById,
    range: monthRange.value,
    drinkCupMl: settingStore.settings.drinkCupMl ?? 200,
  });
});

const interruptSeriesData = computed(() => buildMonthInterruptChartSeries(dataStore.taskList, monthRange.value));

const detailTable = computed(() => {
  const kind = detailKind.value;
  if (kind == null) return null;
  const activityById = toValue(dataStore.activityById) as Map<number, Activity>;
  return buildMonthMetricDetailTable({
    kind,
    range: monthRange.value,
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

const checkin = computed<MonthCheckinResult | null>(() => {
  if (!isDataReady.value || !showP.value) return null;
  return computeMonthCheckin({
    activities: dataStore.activityList,
    todos: dataStore.todoList,
    projects: projectStore.allProjects,
    range: monthRange.value,
  });
});

function onSelectProject(projectId: number) {
  selectedProjectId.value = selectedProjectId.value === projectId ? null : projectId;
}

const selectedLong = computed(() => {
  const id = selectedProjectId.value;
  if (id == null || !showP.value) return null;
  const project = projectStore.allProjects.find((p) => p.id === id);
  if (!project) return null;
  const row = checkin.value?.rows.find((r) => r.projectId === id);
  const tag = project.tagId != null ? tagStore.getTag(project.tagId) : undefined;
  const color = tag?.backgroundColor || tag?.color || "rgba(100, 140, 200, 0.85)";
  return {
    title: row?.title ?? project.title,
    color,
    dots: computeProjectYearDots({
      activities: dataStore.activityList,
      todos: dataStore.todoList,
      project,
    }),
  };
});
</script>

<style scoped>
.chart-container {
  --chart-right-w: 400px; /* 有 P 时顶栏 L */
  --chart-board-right-w: 400px; /* 有 P 时底栏 T */
  --chart-rail-max: 1200px;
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

/* 有 P：H|L 同行，底留给 P|T */
.chart-container.top-with-ledger .chart-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--chart-right-w);
  gap: 10px var(--chart-col-gap);
  align-items: center;
}

.heatmap-block {
  min-width: 0;
  width: 100%;
  display: flex;
  justify-content: center;
  overflow: hidden;
}

.ledger-slot {
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
  margin-top: 28px;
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
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.5px;
  min-width: 5.5em;
  text-align: center;
  color: #24292f;
}

.month-nav.is-mobile .month-label {
  font-size: 12px;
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

/* 有 P：P | 右列 */
.chart-container.split-pt .month-board {
  grid-template-columns: minmax(0, 1fr) var(--chart-board-right-w);
}

/* 无 P：L | T 1:1 */
.chart-container.split-lt .month-board {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.chart-container.split-lt .col-ledger,
.chart-container.split-lt .col-charts {
  min-width: 0;
  overflow: hidden;
}

.col {
  min-width: 0;
  min-height: 0;
  margin-top: 12px;
}

.col-projects {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
  overflow: visible;
  align-self: start;
}

.col-ledger {
  display: flex;
  flex-direction: column;
  align-self: stretch;
  min-width: 0;
  width: 100%;
  margin-top: 28px;
  margin-bottom: 20px;
  box-sizing: border-box;
}

.col-charts {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
  align-self: stretch;
  min-height: 0;
  width: 100%;
  margin-top: 28px;
  margin-bottom: 20px;
  box-sizing: border-box;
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

.chart-section--dense {
  flex: 1 1 auto;
  min-height: 0;
  gap: 4px;
}

.chart-section--dense :deep(.metric-row) {
  flex: 1 1 0;
  min-height: 0;
  align-items: stretch;
}

.chart-section--dense.is-detail :deep(.metric-row) {
  flex: 0 0 auto;
}

.chart-section--dense :deep(.metric-chart) {
  height: 100%;
  min-height: 36px;
}

.chart-section--dense.is-detail :deep(.metric-chart) {
  height: 48px;
  min-height: 48px;
}

.chart-section--dense :deep(.chart-el) {
  height: 100%;
  min-height: 0;
}

@media (max-width: 900px) {
  .chart-container {
    margin: 6px 2px 0px 4px;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .chart-top {
    flex-direction: column;
    align-items: stretch;
  }

  .ledger-slot {
    flex: 0 0 auto;
    width: 100%;
    min-width: 0;
    max-width: none;
  }

  .chart-container.split-pt .month-board,
  .chart-container.split-lt .month-board,
  .month-board {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    overflow: visible;
    gap: 10px;
    align-items: stretch;
    width: 100%;
    max-width: 100%;
  }

  .col {
    overflow: visible;
    width: 100%;
    max-height: none;
    align-self: auto;
  }

  .col-projects {
    order: 1;
  }

  .col-ledger {
    order: 2;
  }

  .col-charts {
    order: 3;
    overflow: visible;
    padding-bottom: 8px;
    height: auto;
    min-height: 0;
  }

  .chart-section--dense {
    flex: 0 0 auto;
  }

  .chart-section--dense :deep(.metric-row) {
    flex: 0 0 auto;
  }

  .chart-section--dense :deep(.metric-chart) {
    height: 44px;
    min-height: 44px;
  }

  .chart-section--dense :deep(.chart-el) {
    min-height: 44px;
  }
}
</style>
