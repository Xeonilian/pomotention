<template>
  <!--
    有趋势：有 P → 顶 H|L（无明细）+ 底 P|T；无 P → 顶 H + 底 L|T（L 含明细）
    无趋势：顶 H 独占；L 沉底右列并显示明细（有 P 则 P|L）
    有趋势且有 P 无 H：L 叠在趋势上（无明细）
  -->
  <div
    ref="chartRoot"
    class="chart-container"
    :class="{
      'is-mobile': isMobile,
      'top-with-ledger': topWithLedger,
      'split-pt': splitPt,
      'split-pl': splitPl,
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
        <div v-if="showP" class="col col-projects" v-memo="[checkin, selectedProjectId, previewActivityId]">
          <!-- 进入单项目细节后只留 LongView，按 X 再回到列表 -->
          <ProjectMonthCheckinGrid
            v-if="selectedProjectId == null"
            :day-isos="checkin?.dayIsos ?? emptyDayIsos"
            :rows="checkinRows"
            :selected-id="selectedProjectId"
            @select="onSelectProject"
            @done="onProjectDone"
            @until="onProjectUntil"
            @progress="onProjectProgress"
          />
          <ProjectLongView
            v-if="selectedProjectId != null && selectedLong"
            :title="selectedLong.title"
            :color="selectedLong.color"
            :dots="selectedLong.dots"
            :show-year-dots="selectedLong.showYearDots"
            :tag-id="selectedLong.tagId"
            :start-iso="selectedLong.startIso"
            :until-iso="selectedLong.untilIso"
            :freq="selectedLong.freq"
            :month-done-count="selectedLong.monthDoneCount"
            :expected-count="selectedLong.expectedCount"
            :completion-rate="selectedLong.completionRate"
            :progress="selectedLong.progress"
            :progress-month="selectedLong.progressMonth"
            :detail-rows="selectedLong.detailRows"
            :selected-activity-id="previewActivityId"
            @close="onCloseProject"
            @select-row="onSelectActivityRow"
            @select-dot="onLongDotSelect"
            @progress="(pct) => selectedProjectId != null && onProjectProgress(selectedProjectId, pct)"
          />
        </div>

        <!-- 无趋势，或无 P：L 在底（右列 / 左列）并带明细 -->
        <section v-if="ledgerAtBottom" class="col col-ledger">
          <ChartLedgerBlock :date-range="monthRange" show-entries />
        </section>

        <div
          v-if="showChartsCol"
          ref="chartsColRef"
          class="col col-charts"
          :class="{ 'is-preview': previewActivityId != null }"
          :style="detailChartH != null ? { '--detail-metric-chart-h': `${detailChartH}px` } : undefined"
        >
          <ChartActivityPreview v-if="previewActivityId != null" :activity-id="previewActivityId" />
          <template v-else>
            <!-- 有趋势 + 有 P 无 H：L 叠趋势上（无明细） -->
            <section v-if="showP && showL && !showH && showTrends" class="chart-section">
              <ChartLedgerBlock :date-range="monthRange" />
            </section>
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
                :date-range="monthRange"
                :icon-active="detailKind === 'pomodoro'"
                @icon-click="toggleDetail('pomodoro')"
              />
              <ChartMetricRow
                v-show="showMetric('interrupt')"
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
                v-show="showMetric('reward')"
                metric="reward"
                kind="avg-month"
                icon="😀"
                :date-range="monthRange"
                :icon-active="detailKind === 'reward'"
                @icon-click="toggleDetail('reward')"
              />
              <ChartMetricRow
                v-show="showMetric('energy')"
                metric="energy"
                kind="avg-month"
                icon="⚡"
                :date-range="monthRange"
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
                :date-range="monthRange"
                :custom-primary="drinkPrimary"
                :custom-series="drinkSeries"
                dual-y
                :icon-active="detailKind === 'drink'"
                @icon-click="toggleDetail('drink')"
              />
              <ChartMetricRow
                v-show="showMetric('eat')"
                icon="🍚"
                :date-range="monthRange"
                :custom-primary="eatPrimary"
                :custom-series="eatSeries"
                stacked
                :icon-active="detailKind === 'eat'"
                @icon-click="toggleDetail('eat')"
              />
              <ChartMetricRow
                v-show="showMetric('sleep')"
                icon="😴"
                :date-range="monthRange"
                :custom-primary="sleepPrimary"
                :custom-series="sleepSeries"
                dual-y
                :icon-active="detailKind === 'sleep'"
                @icon-click="toggleDetail('sleep')"
              />
              <ChartMetricRow
                v-show="showMetric('activity')"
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
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, defineAsyncComponent, toValue, watch, onMounted, onBeforeUnmount } from "vue";
import { NButton, NIcon } from "naive-ui";
import { ArrowLeft24Filled, ArrowRight24Filled } from "@vicons/fluent";
import type { Activity } from "@/core/types/Activity";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useTagStore } from "@/stores/useTagStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { computeProjectLongDots, type MonthCheckinResult } from "@/services/chart/reviewStatsService";
import { useMonthCheckinCache } from "@/composables/chart/useMonthCheckinCache";
import { useDevice } from "@/composables/platform/useDevice";
import { buildMonthLifeChartSeries } from "@/services/chart/monthLifeChartSeries";
import { buildMonthInterruptChartSeries } from "@/services/chart/monthInterruptChartSeries";
import { buildMonthMetricDetailTable, type ChartMetricDetailKind } from "@/services/chart/monthMetricDetailRows";
import { buildProjectMonthActivityDetail } from "@/services/chart/projectMonthActivityDetail";
import { localIsoToTs, parseRepeatRule, todayLocalIso } from "@/services/project/repeatRule";
import { backfillUnlockedProjectColors, buildRepeatRuleJsonKeepPaint, projectDotColor } from "@/services/project/projectColor";
import { monthKeyFromTs, readProjectProgress, writeMonthProgress } from "@/services/project/projectProgress";
import { METRICS, METRIC_DEFINITIONS } from "@/core/types/Metrics";
import ChartMetricRow from "@/components/chart/ChartMetricRow.vue";
import type { CustomMetricSeries } from "@/components/chart/ChartMetricRow.vue";
import ChartMetricDetailTable from "@/components/chart/ChartMetricDetailTable.vue";
import ChartLedgerBlock from "@/components/chart/ChartLedgerBlock.vue";
import ProjectMonthCheckinGrid from "@/components/chart/ProjectMonthCheckinGrid.vue";
import ProjectLongView from "@/components/chart/ProjectLongView.vue";
import ChartActivityPreview from "@/components/chart/ChartActivityPreview.vue";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";
import { useChartLayoutBlocks } from "@/composables/chart/useChartLayoutBlocks";
import { useViewStateStore } from "@/stores/useViewStateStore";
import { readScroll, restoreScroll } from "@/composables/useViewScroll";

const HeatmapChart = defineAsyncComponent(() => import("@/components/chart/HeatmapChart.vue"));

const dataStore = useDataStore();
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

/** 有趋势时才旁挂：有 P+H+L → 顶 H|L（无明细） */
const topWithLedger = computed(() => showTrends.value && showH.value && showL.value && showP.value);
/** 两趋势都关：L 沉底并显示明细（有 P→右列；无 P→左/右轨） */
const ledgerAtBottom = computed(() => showL.value && (!showP.value || !showTrends.value));
/** 点表明细行：右侧统计 + 数据页同款 tab */
const viewState = useViewStateStore();
const chartRoot = ref<HTMLElement | null>(null);
const CHART_SCROLL = [".chart-container", ".checkin-scroll", ".col-charts", ".detail-table-wrap"];
const previewActivityId = ref<number | null>(viewState.chartPreviewId);
const hasActivityPreview = computed(() => previewActivityId.value != null);

/** 有 P：底栏 P | 趋势（或活动预览） */
const splitPt = computed(() => showP.value && (showTrends.value || hasActivityPreview.value));
/** 有 P 无趋势：底栏 P | L（明细）；有预览时让位给右列 */
const splitPl = computed(() => showP.value && showL.value && !showTrends.value && !hasActivityPreview.value);
/** 无 P 有趋势：底栏 L | 趋势 */
const splitLt = computed(() => !showP.value && showL.value && showTrends.value && !hasActivityPreview.value);
/** 无 P 无趋势仅 L：L 占右轨 */
const splitLRight = computed(() => !showP.value && showL.value && !showTrends.value && !hasActivityPreview.value);
/** 趋势列，或点开活动预览时出现 */
const showChartsCol = computed(() => showTrends.value || hasActivityPreview.value);

/** 0 = 本月；负数为历史月 */
const monthOffset = ref(viewState.chartMonthOffset);
const selectedProjectId = ref<number | null>(viewState.chartProjectId);
/** 展开某指标本月明细；再点同一 icon 收起 */
const detailKind = ref<ChartMetricDetailKind | null>((viewState.chartDetailKind as ChartMetricDetailKind | null) ?? null);
const chartsColRef = ref<HTMLElement | null>(null);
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
  const chartEl = chartsColRef.value?.querySelector<HTMLElement>(".chart-el");
  detailChartH.value = chartEl && chartEl.offsetHeight > 0 ? chartEl.offsetHeight : null;
  detailKind.value = kind;
}

/** 展开明细：只显示当前行；其余行隐藏但保持挂载，避免回来时重建图 */
function showMetric(kind: ChartMetricDetailKind): boolean {
  return detailKind.value == null || detailKind.value === kind;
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

/**
 * 项目打卡：只等本机已加载，不因同步中/报错清空（否则会先有结果再闪「暂无」又重算）。
 * 显隐不依赖 showP。邻月空闲预计算，切月优先走缓存。
 */
const { checkin } = useMonthCheckinCache(monthOffset);

/** 已绑标签且未手选：补写项目色；打卡缓存只读结果 */
watch(
  () => [dataStore.isDataLoaded, projectStore.allProjects, tagStore.allTags] as const,
  () => {
    if (!dataStore.isDataLoaded) return;
    backfillUnlockedProjectColors(
      projectStore.allProjects,
      (tagId) => tagStore.getTag(tagId),
      (id, description) => projectStore.updateProjectById(id, { description }),
    );
  },
  { deep: true, immediate: true },
);

/** 切月后若选中项目当月未上榜（无周期 0 次），仍保留一行以便选中态 */
const checkinRows = computed(() => {
  const rows = checkin.value?.rows ?? emptyCheckinRows;
  const id = selectedProjectId.value;
  if (id == null) return rows;
  if (rows.some((r) => r.projectId === id)) return rows;
  const project = projectStore.allProjects.find((p) => p.id === id);
  if (!project) return rows;
  const dayIsos = checkin.value?.dayIsos ?? emptyDayIsos;
  const rule = parseRepeatRule(project.description);
  const monthStart = dayIsos[0];
  const monthEnd = dayIsos[dayIsos.length - 1];
  // 窗外且本月没做：不硬塞选中行；有完成日则上面已上榜
  if (rule && monthEnd && monthEnd < rule.start) return rows;
  if (rule?.until != null && monthStart && monthStart > rule.until) return rows;
  // 年重复当月未上榜：不硬塞选中行
  if (rule?.freq === "yearly") return rows;
  const stub: MonthCheckinResult["rows"][number] = {
    projectId: id,
    title: project.title,
    kind: rule ? "cyclic" : "plain",
    freq: rule?.freq,
    tagId: project.tagId,
    color: projectDotColor(project.description) ?? undefined,
    startIso: rule?.start,
    untilIso: rule?.until,
    cells: dayIsos.map(() => "blank" as const),
    doneCount: 0,
    expectedCount: 0,
    completionRate: null,
  };
  return [...rows, stub];
});

function onSelectProject(projectId: number) {
  const next = selectedProjectId.value === projectId ? null : projectId;
  selectedProjectId.value = next;
  clearActivityPreview();
}

/** 与 Project 菜单勾选同一套：有规则写 until=今天并停 auto；无规则写 dueDate=当天 */
function onProjectDone(projectId: number) {
  const p = projectStore.allProjects.find((x) => x.id === projectId);
  if (!p || p.status === "done") return;
  const today = todayLocalIso();
  const rule = parseRepeatRule(p.description);
  if (rule) {
    rule.until = today;
    rule.auto = false;
    projectStore.updateProjectById(p.id, { status: "done", description: buildRepeatRuleJsonKeepPaint(rule, p.description) });
    return;
  }
  projectStore.updateProjectById(p.id, { status: "done", dueDate: localIsoToTs(today) });
}

/** 有计划行：确认/改完成日（规则 until） */
function onProjectUntil(projectId: number, iso: string) {
  const p = projectStore.allProjects.find((x) => x.id === projectId);
  if (!p) return;
  const rule = parseRepeatRule(p.description);
  if (!rule) return;
  rule.until = iso;
  projectStore.updateProjectById(p.id, { description: buildRepeatRuleJsonKeepPaint(rule, p.description) });
}

/** 无周期：手填当月进度；空则清掉该月 */
function onProjectProgress(projectId: number, pct: number | null) {
  const p = projectStore.allProjects.find((x) => x.id === projectId);
  if (!p || parseRepeatRule(p.description)) return;
  const monthKey = monthKeyFromTs(getDateRangeBounds(monthRange.value).start);
  const next = writeMonthProgress(p.description, monthKey, pct);
  if (next === (p.description ?? "")) return;
  projectStore.updateProjectById(p.id, { description: next });
}

/** 长线点阵不随切月变，单独算，避免选中项目时切月重扫全程 */
const selectedYearDots = computed(() => {
  const id = selectedProjectId.value;
  if (id == null || !showP.value) return [];
  const project = projectStore.allProjects.find((p) => p.id === id);
  if (!project) return [];
  return computeProjectLongDots({
    activities: dataStore.activityList,
    todos: dataStore.todoList,
    project,
  });
});

const selectedLong = computed(() => {
  const id = selectedProjectId.value;
  if (id == null || !showP.value) return null;
  const project = projectStore.allProjects.find((p) => p.id === id);
  if (!project) return null;
  const row = checkin.value?.rows.find((r) => r.projectId === id);
  const color = projectDotColor(project.description) ?? "";
  const rule = parseRepeatRule(project.description);
  const freq = rule?.freq;
  const progress = rule ? undefined : readProjectProgress(project.description);
  const progressMonth = monthKeyFromTs(getDateRangeBounds(monthRange.value).start);
  const manualPct = progress?.[progressMonth];
  return {
    title: row?.title ?? project.title,
    color,
    dots: selectedYearDots.value,
    showYearDots: selectedYearDots.value.length > 0 || (!rule && progress != null),
    tagId: project.tagId,
    startIso: rule?.start,
    untilIso: rule?.until ?? undefined,
    freq,
    monthDoneCount: row?.doneCount ?? 0,
    expectedCount: row?.expectedCount ?? 0,
    completionRate: row?.completionRate ?? (manualPct != null ? manualPct / 100 : null),
    progress,
    progressMonth,
    detailRows: buildProjectMonthActivityDetail({
      projectId: id,
      activities: dataStore.activityList,
      todos: dataStore.todoList,
      tasks: dataStore.taskList,
      range: monthRange.value,
    }),
  };
});

function saveChartPage() {
  viewState.chartMonthOffset = monthOffset.value;
  viewState.chartProjectId = selectedProjectId.value;
  viewState.chartPreviewId = previewActivityId.value;
  viewState.chartDetailKind = detailKind.value;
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
.chart-container.split-pl .month-board {
  grid-template-columns: minmax(0, var(--chart-projects-max)) var(--chart-board-right-w);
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

.col-projects {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  max-width: var(--chart-projects-max);
  min-height: 0;
  /* 选中后 LongView 表格吃满剩余高度 */
  overflow: hidden;
  align-self: stretch;
  /* 与上方 H 左缘对齐（抵消行内 tag/点阵视觉缩进） */
  margin-left: -10px;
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
  margin-bottom: 20px;
  box-sizing: border-box;
}

/* 非趋势块（如叠在上面的 L）保持普通流 */
.chart-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
  padding: 0;
  background: transparent;
  box-sizing: border-box;
}

/* 工作执行 / 生活习惯：行直接参与 col-charts 均分，跨组等高 */
.chart-section--dense {
  display: contents;
}

.col-charts :deep(.metric-row) {
  flex: 1 1 0;
  min-height: var(--chart-metric-row-min-h);
  align-items: stretch;
}

.col-charts :deep(.metric-chart) {
  height: 100%;
  min-height: 0;
}

.col-charts :deep(.chart-el) {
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

.col-charts :deep(.detail-table-wrap) {
  flex: 1 1 auto;
  min-height: 120px;
  max-height: none;
  overflow: auto;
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
  .chart-container.split-pl .month-board,
  .chart-container.split-lt .month-board,
  .chart-container.split-l-right .month-board,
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
    max-width: none;
  }

  .chart-section--dense {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
    gap: 4px;
  }

  .col-charts :deep(.metric-row) {
    flex: 0 0 auto;
    max-height: none;
    min-height: 44px;
  }

  .col-charts :deep(.metric-chart) {
    height: 44px;
    min-height: 44px;
  }

  .col-charts :deep(.chart-el) {
    min-height: 44px;
  }

  .chart-section--dense.is-detail :deep(.metric-chart),
  .chart-section--dense.is-detail :deep(.chart-el) {
    height: var(--detail-metric-chart-h, 44px);
    min-height: var(--detail-metric-chart-h, 44px);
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
  margin-top: 2px;
}

.chart-container.is-mobile .col-ledger {
  align-items: stretch;
  margin-top: 4px;
  margin-bottom: 4px;
}

.chart-container.is-mobile .col-projects {
  /* 与热图/趋势一样留左右空隙；width 100% 时不能再叠加 margin */
  margin-left: 12px;
  margin-right: 8px;
  width: auto;
  max-width: 100%;
  /* 只写 overflow-x 会把 y 算成 auto，项目列会再出一条竖滚 */
  overflow: visible;
}

.chart-container.is-mobile :deep(.checkin-grid) {
  --checkin-name-min: 0;
  width: 100%;
  max-width: 100%;
}

.chart-container.is-mobile :deep(.checkin-row) {
  max-width: 100%;
}

.chart-container.is-mobile .col-charts {
  overflow: hidden;
  max-width: 100%;
  min-width: 0;
}

/* 手机看 task 细节：与项目列同样留左边 */
.chart-container.is-mobile .col-charts.is-preview {
  margin-left: 12px;
  margin-right: 8px;
  width: auto;
}

.chart-container.is-mobile .col-charts :deep(.detail-table-wrap),
.chart-container.is-mobile .col-charts :deep(.n-data-table) {
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

/* 手机趋势明细：与项目表、task 预览同一套左右边 */
.chart-container.is-mobile .col-charts :deep(.detail-table-wrap) {
  margin-left: 12px;
  margin-right: 8px;
  width: auto;
  max-width: none;
  overflow: auto;
  scrollbar-width: none;
}

.chart-container.is-mobile .col-charts :deep(.detail-table-wrap)::-webkit-scrollbar {
  display: none;
}
</style>
