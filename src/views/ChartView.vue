<template>
  <!-- 年热图 → 项目 | 收支在上、其它图在下 -->
  <div
    class="chart-container"
    :class="{
      'is-mobile': isMobile,
      'has-projects': showProjects,
      'trends-off': showProjects && !showTrendsCol,
      'charts-only': !showProjects && showTrendsCol,
    }"
  >
    <!-- 有热图：用热图月份点选；无热图：月导航。二者互斥 -->
    <div v-if="showYear" class="heatmap-block">
      <HeatmapChart
        :config="heatmapConfig"
        :selected-year="heatmapYear"
        :selected-month="heatmapMonth"
        @select-month="onHeatmapSelectMonth"
      />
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

    <div class="month-board">
      <div v-if="showProjects" class="col col-projects">
        <ProjectMonthCheckinGrid
          :day-isos="checkin?.dayIsos ?? []"
          :rows="checkin?.rows ?? []"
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

      <!-- 右列：收支在上，专注+生活图在下 -->
      <div v-if="showTrendsCol" class="col col-charts">
        <section v-if="showLedger" class="chart-section">
          <ChartLedgerBlock :date-range="monthRange" />
        </section>
        <section v-if="showFocus || showLife" class="chart-section chart-section--dense">
          <template v-if="showFocus">
            <ChartMetricRow metric="pomodoro" kind="pomo" icon="🍅" :date-range="monthRange" />
            <ChartMetricRow metric="energy" kind="avg-month" icon="⚡" :date-range="monthRange" />
            <ChartMetricRow metric="reward" kind="avg-month" icon="😀" :date-range="monthRange" />
          </template>
          <template v-if="showLife">
            <ChartMetricRow icon="💧" :date-range="monthRange" :custom-primary="drinkPrimary" :custom-series="drinkSeries" dual-y />
            <ChartMetricRow icon="🍚" :date-range="monthRange" :custom-primary="eatPrimary" :custom-series="eatSeries" stacked />
            <ChartMetricRow icon="😴" :date-range="monthRange" :custom-primary="sleepPrimary" :custom-series="sleepSeries" dual-y />
            <ChartMetricRow icon="🚪" :date-range="monthRange" :custom-primary="activityPrimary" :custom-series="activitySeries" dual-y />
          </template>
        </section>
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
import ChartMetricRow from "@/components/chart/ChartMetricRow.vue";
import type { CustomMetricSeries } from "@/components/chart/ChartMetricRow.vue";
import ChartLedgerBlock from "@/components/chart/ChartLedgerBlock.vue";
import ProjectMonthCheckinGrid from "@/components/chart/ProjectMonthCheckinGrid.vue";
import ProjectLongView from "@/components/chart/ProjectLongView.vue";

const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const dataStore = useDataStore();
const syncStore = useSyncStore();
const settingStore = useSettingStore();
const projectStore = useProjectStore();
const tagStore = useTagStore();
const { isMobile } = useDevice();
const monthBtnSize = computed(() => (isMobile.value ? "tiny" : "small"));

const showYear = computed(() => settingStore.settings.chartShowYearHeatmap !== false);
const showFocus = computed(() => settingStore.settings.chartShowFocus !== false);
const showLife = computed(() => settingStore.settings.chartShowLife !== false);
const showLedger = computed(() => settingStore.settings.chartShowLedger !== false);
const showProjects = computed(() => settingStore.settings.chartShowProjects !== false);
const showTrendsCol = computed(() => showFocus.value || showLife.value || showLedger.value);

const isDataReady = computed(() => {
  if (settingStore.settings.localOnlyMode) {
    return dataStore.isDataLoaded;
  }
  return dataStore.isDataLoaded && !syncStore.isSyncing && !syncStore.syncError;
});

/** 0 = 本月；负数为历史月 */
const monthOffset = ref(0);
const selectedProjectId = ref<number | null>(null);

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

watch(monthOffset, () => {
  selectedProjectId.value = null;
});

watch(showProjects, (on) => {
  if (!on) selectedProjectId.value = null;
});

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

/** 主数字：有数据日均值（非月合计） */
const drinkPrimary = computed(() => `${(lifeSeries.value.dayAverages.drinkMl / 1000).toFixed(1)}L`);
const eatPrimary = computed(() => lifeSeries.value.dayAverages.eatTotalCount.toFixed(1));
const sleepPrimary = computed(() => `${lifeSeries.value.dayAverages.sleepHours.toFixed(1)}h`);
const activityPrimary = computed(() => `${Math.round(lifeSeries.value.dayAverages.activityMinutes)}min`);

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
  if (!isDataReady.value || !showProjects.value) return null;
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
  if (id == null || !showProjects.value) return null;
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
  display: flex;
  flex-direction: column;
  height: 100%;
  width: auto;
  max-width: 100%;
  margin: 10px;
  gap: 10px;
  min-height: 0;
  box-sizing: border-box;
  overflow: hidden;
}

.heatmap-block {
  flex: 0 0 auto;
  max-width: 100%;
  overflow-x: auto;
}

.month-nav {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 2px 0;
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
  gap: 10px 8px;
  align-items: start;
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  /* 宽屏不再拉满，超出后居中 */
  max-width: 1100px;
  margin-inline: auto;
}

/* 两列：项目 700 | 图表 350 */
.chart-container.has-projects:not(.trends-off) .month-board {
  grid-template-columns: 700px 350px;
  max-width: 100%;
  width: max-content;
}

.chart-container.charts-only .month-board {
  grid-template-columns: minmax(0, 1fr);
}

.chart-container.has-projects.trends-off .month-board {
  grid-template-columns: minmax(0, 1fr);
}

.col {
  min-width: 0;
  min-height: 0;
}

.col-charts {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-x: hidden;
  overflow-y: auto;
  max-height: 100%;
  align-self: stretch;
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

/* 7 行挤进一列：更紧 */
.chart-section--dense {
  gap: 2px;
}

.col-projects {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-self: start;
  max-height: 100%;
  overflow: auto;
}

@media (max-width: 900px) {
  .chart-container {
    margin: 6px 2px 0px 4px;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .chart-container.has-projects:not(.trends-off) .month-board,
  .chart-container.has-projects.trends-off .month-board,
  .chart-container.charts-only .month-board,
  .month-board {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    overflow: visible;
    gap: 10px;
    align-items: stretch;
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

  .col-charts {
    order: 2;
    overflow: visible;
    padding-bottom: 8px;
  }
}
</style>
