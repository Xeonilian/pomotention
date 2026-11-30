<template>
  <div class="chart-container">
    <div class="heatmap-section">
      <HeatmapChart :config="heatmapConfig" />
    </div>
    <div class="scroll-content">
      <!-- 统计卡片 -->
      <div class="stats-cards">
        <div class="stat-card">
          <div class="stat-icon">🍅</div>
          <div class="stat-content">
            <div class="stat-value">{{ stats.totalPomodoros }}</div>
            <div class="stat-label">总番茄数</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon">⚡</div>
          <div class="stat-content">
            <div class="stat-value">{{ stats.avgEnergy }}</div>
            <div class="stat-label">平均精力值</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon">😀</div>
          <div class="stat-content">
            <div class="stat-value">{{ stats.avgReward }}</div>
            <div class="stat-label">平均奖赏值</div>
          </div>
        </div>
      </div>

      <!-- 时段回顾 -->
      <div class="review-section">
        <div class="review-header">
          <span class="review-title">时段回顾</span>
          <n-date-picker
            v-model:value="reviewDates"
            type="daterange"
            size="small"
            clearable
            :is-date-disabled="isFutureDate"
            class="review-picker"
          />
        </div>
        <template v-if="review">
          <div class="review-overview">
            <span>完成 {{ review.overview.doneCount }}/{{ review.overview.totalCount }}</span>
            <span>步数 {{ review.overview.doneLeafSteps }}/{{ review.overview.totalLeafSteps }}</span>
            <span>投入 {{ review.overview.pomoCount }}🍅</span>
            <span>打扰 {{ review.overview.interruptionCount }}</span>
          </div>
          <div v-if="review.projects.length" class="review-projects">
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
        </template>
        <div v-else class="review-empty">选个时间段再回顾</div>
      </div>

      <!-- 图表区域 -->
      <div class="charts-container">
        <ChartWidget
          v-for="(config, index) in chartConfigs"
          :key="index"
          :config="config"
          @update:config="handleConfigUpdate(index, $event)"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watchEffect, defineAsyncComponent } from "vue";
import { useRouter } from "vue-router";
import { NDatePicker } from "naive-ui";
import { useChartStats } from "@/composables/chart/useChartStats";
import { getPresetConfig } from "@/services/chart/chartConfigService";
import type { ChartConfig, DateRange } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useSyncStore } from "@/stores/useSyncStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { computeReview, type ReviewResult } from "@/services/chart/reviewStatsService";
import { localIsoToTs, type RepeatFreq } from "@/services/project/repeatRule";
import { getDateKey } from "@/core/utils";

const ChartWidget = defineAsyncComponent(() => import("@/components/chart/ChartWidget.vue"));
const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const dataStore = useDataStore();
const syncStore = useSyncStore();
const settingStore = useSettingStore();
const projectStore = useProjectStore();
const router = useRouter();

/**
 * 统计数据
 */
const stats = useChartStats();

/**
 * 判断数据是否就绪
 * 本地模式：数据已加载即可
 * 在线模式：数据已加载且同步已完成（或无错误）
 */
const isDataReady = computed(() => {
  // 本地模式：检查数据是否已加载
  if (settingStore.settings.localOnlyMode) {
    return dataStore.isDataLoaded;
  }
  // 在线模式：数据已加载且（同步完成或未启用同步）
  return dataStore.isDataLoaded && !syncStore.isSyncing && !syncStore.syncError;
});

/**
 * 数据就绪时自动触发计算
 * 通过访问 stats 属性来确保 computed 被计算
 */
watchEffect(() => {
  if (isDataReady.value) {
    // 数据已就绪，访问 stats 属性触发 computed 计算
    // 这确保了统计数据在数据加载/同步完成后立即计算
    void stats.totalPomodoros;
    void stats.avgEnergy;
    void stats.avgReward;
  }
});

/**
 * 时段回顾：默认最近 7 天；清空 = 不回顾（绝不无窗扫全库）
 */
const DAY_MS = 86400000;
const todayStart = localIsoToTs(getDateKey(Date.now()));
const reviewDates = ref<[number, number] | null>([todayStart - 6 * DAY_MS, todayStart]);

const reviewRange = computed<DateRange | null>(() => {
  if (!reviewDates.value) return null;
  const [s, e] = reviewDates.value;
  // custom 边界是裸时间戳，尾日补到 23:59:59.999 含全天
  return { type: "custom", startDate: s, endDate: e + DAY_MS - 1 };
});

const review = computed<ReviewResult | null>(() => {
  if (!reviewRange.value || !isDataReady.value) return null;
  return computeReview({
    activities: dataStore.activityList,
    todos: dataStore.todoList,
    tasks: dataStore.taskList,
    projects: projectStore.allProjects,
    range: reviewRange.value,
  });
});

const FREQ_LABEL: Record<RepeatFreq, string> = { daily: "每天", weekly: "每周", monthly: "每月", yearly: "每年" };
const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const freqLabel = (f: RepeatFreq) => FREQ_LABEL[f];
const isFutureDate = (ts: number) => ts > Date.now();
const formatAbsentDay = (iso: string) => `${iso.slice(5)} 周${WEEKDAYS[new Date(localIsoToTs(iso)).getDay()]}`;

/** 缺勤日跳回首页当天 */
function jumpToDay(iso: string) {
  dataStore.dateService.navigateTo(localIsoToTs(iso));
  router.push({ name: "Home" });
}

/**
 * 图表配置列表
 * 使用预设配置简化代码
 */
const chartConfigs = ref([
  getPresetConfig("pomodoro_trend"),
  getPresetConfig("energy_reward_compare"),
  getPresetConfig("interruption_stats"),
]);

const heatmapConfig = ref({
  title: "",
  metricName: "pomodoro",
});

function handleConfigUpdate(index: number, newConfig: ChartConfig) {
  chartConfigs.value[index] = newConfig;
}
</script>

<style scoped>
.chart-container {
  display: flex;
  flex-direction: column;
  height: 100%;
  width: 100%;
  margin: 10px;
}
.heatmap-section {
  padding-right: 24px;
  z-index: 2;
}
/* 滚动区域 */
.scroll-content {
  flex: 1;
  overflow-y: auto;
  padding-right: 18px;
  display: flex;
  flex-direction: column;
}

/* 统计卡片 */
.stats-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 24px;
  margin-bottom: 10px;
}

.stat-card {
  border-radius: 12px;
  padding: 20px;
  display: flex;
  align-items: center;
  gap: 16px;
  color: var(--color-red);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  transition: transform 0.2s;
  margin-top: 10px;
}

.stat-card:nth-child(2) {
  color: var(--color-blue);
}

.stat-card:nth-child(3) {
  color: var(--color-text-primary);
}

.stat-icon {
  font-size: 40px;
  line-height: 1;
}

.stat-content {
  flex: 1;
}

.stat-value {
  font-size: 32px;
  font-weight: bold;
  line-height: 1;
  margin-bottom: 4px;
}

.stat-label {
  font-size: 13px;
  opacity: 0.9;
}

/* 时段回顾 */
.review-section {
  margin-bottom: 24px;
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

.review-picker {
  max-width: 250px;
}

.review-overview {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  font-size: 14px;
  color: var(--color-text-primary);
  margin-bottom: 8px;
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

.review-empty {
  font-size: 13px;
  color: var(--color-text-secondary);
}

/* 图表容器 */
.charts-container {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
  gap: 24px;
}

/* 响应式 */
@media (max-width: 768px) {
  .chart-view {
    padding: 16px;
  }

  .charts-container {
    grid-template-columns: 1fr;
  }

  .review-picker {
    max-width: none;
    flex: 1;
  }

  .stat-value {
    font-size: 24px;
  }
}
</style>
