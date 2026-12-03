<template>
  <div class="chart-container">
    <!-- 左半：热力 + 月指标 -->
    <div class="chart-pane">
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

      <div class="metric-rows">
        <ChartMetricRow metric="pomodoro" kind="pomo" icon="🍅" :date-range="monthRange" />
        <ChartMetricRow metric="energy" kind="avg-month" icon="⚡" :date-range="monthRange" />
        <ChartMetricRow metric="reward" kind="avg-month" icon="😀" :date-range="monthRange" />
      </div>
    </div>

    <!-- 右半：项目回顾（与左侧共用月） -->
    <div class="review-pane">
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
  </div>
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent } from "vue";
import { useRouter } from "vue-router";
import { NButton, NIcon } from "naive-ui";
import { ArrowLeft24Filled, ArrowRight24Filled } from "@vicons/fluent";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useSyncStore } from "@/stores/useSyncStore";
import { computeReview, type ReviewResult } from "@/services/chart/reviewStatsService";
import { localIsoToTs, type RepeatFreq } from "@/services/project/repeatRule";
import { useDevice } from "@/composables/platform/useDevice";

const ChartMetricRow = defineAsyncComponent(() => import("@/components/chart/ChartMetricRow.vue"));
const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const dataStore = useDataStore();
const syncStore = useSyncStore();
const settingStore = useSettingStore();
const projectStore = useProjectStore();
const router = useRouter();
const { isMobile } = useDevice();
/** 与热力年切换一致：桌面 small，手机 tiny */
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

/** 项目回顾：与指标行共用 monthRange */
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
.chart-container {
  display: flex;
  flex-direction: row;
  height: 100%;
  width: 100%;
  margin: 10px;
  gap: 16px;
  min-height: 0;
  box-sizing: border-box;
}

.chart-pane,
.review-pane {
  flex: 1 1 50%;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  padding-right: 8px;
}

.chart-pane {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.heatmap-block {
  padding-right: 6px;
}

/* 对齐 HeatmapChart 横向年切换（.year-selector.is-horizontal / .year-text） */
.month-nav {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 4px 0;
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

.metric-rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.review-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.review-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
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
  /* 手机：整页滚动，避免半屏裁切导致只见番茄 */
  .chart-container {
    flex-direction: column;
    height: auto;
    max-height: 100%;
    overflow-y: auto;
  }

  .chart-pane,
  .review-pane {
    flex: 0 0 auto;
    max-height: none;
    overflow: visible;
  }

}
</style>
