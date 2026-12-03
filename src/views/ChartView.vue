<template>
  <!-- 桌面：左指标 | 右热力+月+回顾；手机竖排：热力→月→指标→回顾 -->
  <div class="chart-container">
    <div class="heatmap-block">
      <HeatmapChart :config="heatmapConfig" />
    </div>

    <div class="month-nav" :class="{ 'is-mobile': isMobile }">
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

    <div class="metrics-pane">
      <div class="metric-rows">
        <ChartMetricRow metric="pomodoro" kind="pomo" icon="🍅" :date-range="monthRange" />
        <ChartMetricRow metric="energy" kind="avg-month" icon="⚡" :date-range="monthRange" />
        <ChartMetricRow metric="reward" kind="avg-month" icon="😀" :date-range="monthRange" />

        <ChartMetricRow
          icon="💧"
          :date-range="monthRange"
          :custom-primary="drinkPrimary"
          :custom-series="drinkSeries"
          dual-y
        />
        <ChartMetricRow
          icon="🍚"
          :date-range="monthRange"
          :custom-primary="eatPrimary"
          :custom-series="eatSeries"
        />
        <ChartMetricRow
          icon="😴"
          :date-range="monthRange"
          :custom-primary="sleepPrimary"
          :custom-series="sleepSeries"
          dual-y
        />
        <ChartMetricRow
          icon="🚪"
          :date-range="monthRange"
          :custom-primary="activityPrimary"
          :custom-series="activitySeries"
          dual-y
        />

        <ChartLedgerBlock :date-range="monthRange" />
      </div>
    </div>

    <div class="review-section">
      <div class="review-header">
        <span class="review-title">项目回顾</span>
      </div>
      <div v-if="review?.projects.length" class="review-projects">
        <div v-for="p in review.projects" :key="p.projectId" class="review-project">
          <span class="review-project-name">{{ p.title }}</span>
          <span class="review-project-freq">{{ freqLabel(p.freq) }}</span>
          <span class="review-project-ratio" :class="{ 'is-short': p.actual < p.expected }">
            实到 {{ p.actual }} / 应到 {{ p.expected }}
          </span>
          <span v-if="p.absentDays.length" class="review-absent">
            缺勤
            <button v-for="d in p.absentDays" :key="d" class="absent-chip" type="button" @click="jumpToDay(d)">
              {{ formatAbsentDay(d) }}
            </button>
          </span>
          <span v-else class="review-absent review-absent--none">全勤</span>
        </div>
      </div>
      <div v-else-if="review" class="review-empty">本月无周期项目</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent, toValue } from "vue";
import { useRouter } from "vue-router";
import { NButton, NIcon } from "naive-ui";
import { ArrowLeft24Filled, ArrowRight24Filled } from "@vicons/fluent";
import type { Activity } from "@/core/types/Activity";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useSyncStore } from "@/stores/useSyncStore";
import { computeReview, type ReviewResult } from "@/services/chart/reviewStatsService";
import { localIsoToTs, type RepeatFreq } from "@/services/project/repeatRule";
import { useDevice } from "@/composables/platform/useDevice";
import { buildMonthLifeChartSeries } from "@/services/chart/monthLifeChartSeries";
import type { CustomMetricSeries } from "@/components/chart/ChartMetricRow.vue";

const ChartMetricRow = defineAsyncComponent(() => import("@/components/chart/ChartMetricRow.vue"));
const ChartLedgerBlock = defineAsyncComponent(() => import("@/components/chart/ChartLedgerBlock.vue"));
const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const dataStore = useDataStore();
const syncStore = useSyncStore();
const settingStore = useSettingStore();
const projectStore = useProjectStore();
const router = useRouter();
const { isMobile } = useDevice();
const monthBtnSize = computed(() => (isMobile.value ? "tiny" : "small"));

const isDataReady = computed(() => {
  if (settingStore.settings.localOnlyMode) {
    return dataStore.isDataLoaded;
  }
  return dataStore.isDataLoaded && !syncStore.isSyncing && !syncStore.syncError;
});

/** 0 = 本月；负数为历史月 */
const monthOffset = ref(0);

const monthRange = computed<DateRange>(() =>
  monthOffset.value === 0
    ? { type: "current", unit: "month" }
    : { type: "offset", unit: "month", value: monthOffset.value },
);

const monthLabel = computed(() => {
  const { start } = getDateRangeBounds(monthRange.value);
  const d = new Date(start);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
});

function shiftMonth(delta: number) {
  const next = monthOffset.value + delta;
  if (next > 0) return;
  monthOffset.value = next;
}

const heatmapConfig = ref({
  title: "",
  metricName: "pomodoro",
});

const lifeSeries = computed(() => {
  const activityById = toValue(dataStore.activityById) as Map<number, Activity>;
  return buildMonthLifeChartSeries({
    tasks: dataStore.taskList,
    activityById,
    range: monthRange.value,
    drinkCupMl: settingStore.settings.drinkCupMl ?? 200,
  });
});

const drinkPrimary = computed(() => `${(lifeSeries.value.totals.drinkMl / 1000).toFixed(1)}L`);
const eatPrimary = computed(() => String(lifeSeries.value.totals.eatMealDessertCount));
const sleepPrimary = computed(() => `${lifeSeries.value.totals.sleepHours.toFixed(1)}h`);
const activityPrimary = computed(() => `${lifeSeries.value.totals.activityMinutes}min`);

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
  {
    key: "life_eat_meal_dessert",
    label: "正餐+甜食",
    type: "bar",
    color: "#d07050",
    data: lifeSeries.value.eatMealDessertCount,
  },
]);

const sleepSeries = computed<CustomMetricSeries[]>(() => [
  { key: "life_sleep_bed", label: "入睡时", type: "line", color: "#8e44ad", data: lifeSeries.value.sleepBedHour },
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

const review = computed<ReviewResult | null>(() => {
  if (!isDataReady.value) return null;
  return computeReview({
    activities: dataStore.activityList,
    todos: dataStore.todoList,
    tasks: dataStore.taskList,
    projects: projectStore.allProjects,
    range: monthRange.value,
  });
});

const FREQ_LABEL: Record<RepeatFreq, string> = { daily: "每天", weekly: "每周", monthly: "每月", yearly: "每年" };
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const freqLabel = (f: RepeatFreq) => FREQ_LABEL[f];
const formatAbsentDay = (iso: string) => `${iso.slice(5)} 周${WEEKDAYS[new Date(localIsoToTs(iso)).getDay()]}`;

function jumpToDay(iso: string) {
  dataStore.dateService.navigateTo(localIsoToTs(iso));
  router.push({ name: "Home" });
}
</script>

<style scoped>
/* 桌面双栏：左指标 | 右热力/月/回顾 */
.chart-container {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.35fr);
  grid-template-rows: auto auto minmax(0, 1fr);
  height: 100%;
  width: auto;
  max-width: 100%;
  margin: 10px;
  gap: 10px 12px;
  min-height: 0;
  box-sizing: border-box;
}

.metrics-pane {
  grid-column: 1;
  grid-row: 1 / -1;
  min-width: 0;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding-right: 4px;
}

.heatmap-block {
  grid-column: 2;
  grid-row: 1;
  max-width: 100%;
  overflow-x: auto;
}

.month-nav {
  grid-column: 2;
  grid-row: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 2px 0;
}

.review-section {
  grid-column: 2;
  grid-row: 3;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.metric-rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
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

.review-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.review-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.review-empty {
  font-size: 13px;
  color: var(--color-text-secondary);
}

.review-projects {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.review-project {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 13px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--color-background-light-light);
  color: var(--color-text-primary);
}

.review-project-name {
  font-weight: 600;
}

.review-project-freq {
  font-size: 12px;
  color: var(--color-text-secondary);
}

.review-project-ratio.is-short {
  color: var(--color-red);
  font-weight: 600;
}

.review-absent {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  color: var(--color-text-secondary);
}

.absent-chip {
  border: 1px solid var(--color-background-dark);
  border-radius: 10px;
  padding: 0 8px;
  font-size: 12px;
  line-height: 18px;
  background: transparent;
  color: var(--color-text-primary);
  cursor: pointer;
}

.absent-chip:hover {
  background: var(--color-background-dark);
}

.review-absent--none {
  color: var(--color-text-secondary);
}

@media (max-width: 900px) {
  .chart-container {
    display: flex;
    flex-direction: column;
    height: 100%;
    width: auto;
    max-width: 100%;
    margin: 8px;
    gap: 10px;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .heatmap-block,
  .month-nav,
  .metrics-pane,
  .review-section {
    grid-column: auto;
    grid-row: auto;
    width: 100%;
    max-width: 100%;
    min-height: 0;
    overflow: visible;
    overflow-x: hidden;
  }

  .heatmap-block {
    order: 1;
    flex: 0 0 auto;
  }

  .month-nav {
    order: 2;
    flex: 0 0 auto;
  }

  .metrics-pane {
    order: 3;
    flex: 0 0 auto;
    overflow: visible;
    padding-right: 0;
  }

  .review-section {
    order: 4;
    flex: 0 0 auto;
    overflow: visible;
    padding-bottom: 16px;
  }

  .metric-rows {
    gap: 4px;
  }
}
</style>
