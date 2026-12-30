<template>
  <div
    class="col col-projects"
    :class="{
      'has-month-review': showList,
      'is-list-capped': showList && !uncapped && checkinRows.length >= 8,
      'is-uncapped': showList && uncapped,
      'is-detail': showDetail,
      'is-split': showDetail && previewActivityId != null,
      'is-mobile': isMobile,
    }"
  >
    <template v-if="showList">
      <div class="col-projects-main" v-memo="[checkin, selectedProjectId, monthOffset, keepAllRows]">
        <ProjectMonthCheckinGrid
          :day-isos="checkin?.dayIsos ?? emptyDayIsos"
          :rows="checkinRows"
          :selected-id="selectedProjectId"
          :keep-all-rows="keepAllRows"
          :stacked="stacked"
          @select="emit('select', $event)"
          @done="onProjectDone"
          @until="onProjectUntil"
          @progress="onProjectProgress"
        />
      </div>
    </template>
    <template v-else-if="showDetail && selectedLong">
      <ProjectLongView
        :title="selectedLong.title"
        :color="selectedLong.color"
        :dots="selectedLong.dots"
        :show-year-dots="selectedLong.showYearDots && previewActivityId == null"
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
        @close="emit('close')"
        @select-row="emit('select-row', $event)"
        @select-dot="emit('select-dot', $event)"
        @progress="(pct) => selectedProjectId != null && onProjectProgress(selectedProjectId, pct)"
      />
      <ChartActivityPreview v-if="previewActivityId != null" :activity-id="previewActivityId" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, toRef, watch } from "vue";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useTagStore } from "@/stores/useTagStore";
import { computeProjectLongDots, type MonthCheckinResult } from "@/services/chart/reviewStatsService";
import { useMonthCheckinCache } from "@/composables/chart/useMonthCheckinCache";
import { useDevice } from "@/composables/platform/useDevice";
import { buildProjectMonthActivityDetail } from "@/services/chart/projectMonthActivityDetail";
import { localIsoToTs, parseRepeatRule, todayLocalIso } from "@/services/project/repeatRule";
import { backfillUnlockedProjectColors, buildRepeatRuleJsonKeepPaint, projectDotColor } from "@/services/project/projectColor";
import { monthKeyFromTs, readProjectProgress, writeMonthProgress } from "@/services/project/projectProgress";
import ProjectMonthCheckinGrid from "@/components/chart/ProjectMonthCheckinGrid.vue";
import ProjectLongView from "@/components/chart/ProjectLongView.vue";
import ChartActivityPreview from "@/components/chart/ChartActivityPreview.vue";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";

const props = withDefaults(
  defineProps<{
    monthOffset: number;
    dateRange: DateRange;
    selectedProjectId: number | null;
    previewActivityId: number | null;
    /** all：列表与细节互斥；list / detail：三列拆开摆 */
    pane?: "all" | "list" | "detail";
    /** 列表全部展开，不按 8 行封顶 */
    uncapped?: boolean;
    /** 窄列用上下两行 */
    stacked?: boolean;
  }>(),
  { pane: "all", uncapped: false, stacked: false },
);

const keepAllRows = computed(() => props.pane === "list");
const showList = computed(() => props.pane === "list" || (props.pane === "all" && props.selectedProjectId == null));
const showDetail = computed(() => props.pane === "detail" || (props.pane === "all" && props.selectedProjectId != null));

const emit = defineEmits<{
  select: [projectId: number];
  close: [];
  "select-row": [row: ProjectMonthDetailRow];
  "select-dot": [jumpIso: string];
}>();

const dataStore = useDataStore();
const projectStore = useProjectStore();
const tagStore = useTagStore();
const { isMobile } = useDevice();

const monthOffsetRef = toRef(props, "monthOffset");
const { checkin } = useMonthCheckinCache(monthOffsetRef);

/** 稳定空引用，避免每次 render 新建 [] 打穿子组件 */
const emptyDayIsos: string[] = [];
const emptyCheckinRows: MonthCheckinResult["rows"] = [];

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
  const id = props.selectedProjectId;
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
  const monthKey = monthKeyFromTs(getDateRangeBounds(props.dateRange).start);
  const next = writeMonthProgress(p.description, monthKey, pct);
  if (next === (p.description ?? "")) return;
  projectStore.updateProjectById(p.id, { description: next });
}

/** 长线点阵不随切月变，单独算，避免选中项目时切月重扫全程 */
const selectedYearDots = computed(() => {
  const id = props.selectedProjectId;
  if (id == null) return [];
  const project = projectStore.allProjects.find((p) => p.id === id);
  if (!project) return [];
  return computeProjectLongDots({
    activities: dataStore.activityList,
    todos: dataStore.todoList,
    project,
  });
});

const selectedLong = computed(() => {
  const id = props.selectedProjectId;
  if (id == null) return null;
  const project = projectStore.allProjects.find((p) => p.id === id);
  if (!project) return null;
  const row = checkin.value?.rows.find((r) => r.projectId === id);
  const color = projectDotColor(project.description) ?? "";
  const rule = parseRepeatRule(project.description);
  const freq = rule?.freq;
  const progress = rule ? undefined : readProjectProgress(project.description);
  const progressMonth = monthKeyFromTs(getDateRangeBounds(props.dateRange).start);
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
      range: props.dateRange,
    }),
  };
});

defineExpose({ selectedLong, checkinRows, onProjectProgress });
</script>

<style scoped>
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
  overflow: hidden;
  align-self: stretch;
}

.col-projects-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
}

/* Review 在右列：列表吃满左列，超出在表内滚 */
.col-projects:not(.has-month-review):not(.is-detail) :deep(.checkin-grid) {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}

/* 点开项目：左列只留细节；再点 todo 则上 1 下 2 */
.col-projects.is-detail :deep(.long-view) {
  flex: 1 1 0;
  min-height: 0;
  overflow: auto;
}

.col-projects.is-split :deep(.act-preview) {
  flex: 2 1 0;
  min-height: 0;
  overflow: auto;
}

/* 列表态：不足 8 条按内容收拢；满 8 条起固定 8 行高，其余滚动 */
.col-projects.has-month-review {
  --checkin-row-h: 16.25px; /* 与收紧后的统计行高一致，避免第 8 行被裁 */
  --checkin-8rows: calc(8 * var(--checkin-row-h));
  justify-content: flex-start;
}

.col-projects.has-month-review .col-projects-main {
  flex: 0 1 auto;
  max-height: none;
}

.col-projects.has-month-review.is-list-capped .col-projects-main {
  flex: 0 0 auto;
  height: var(--checkin-8rows);
  max-height: var(--checkin-8rows);
  overflow: hidden;
}

.col-projects.has-month-review :deep(.checkin-grid) {
  flex: 0 1 auto;
  max-height: 100%;
  min-height: 0;
  overflow: hidden;
}

.col-projects.has-month-review.is-list-capped :deep(.checkin-grid),
.col-projects.has-month-review.is-list-capped :deep(.checkin-scroll) {
  flex: 1 1 auto;
  height: 100%;
  max-height: 100%;
}

.col-projects.has-month-review :deep(.month-review) {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
}

/* 三列：全部行按内容长高，不封 8 行，也不把列撑满 */
.col-projects.is-uncapped,
.col-projects.is-uncapped .col-projects-main,
.col-projects.is-uncapped :deep(.checkin-grid),
.col-projects.is-uncapped :deep(.checkin-scroll) {
  flex: 0 0 auto;
  height: auto;
  max-height: none;
  overflow: visible;
}

.col-projects.is-mobile {
  margin-left: 12px;
  margin-right: 8px;
  margin-bottom: 12px;
  width: auto;
  max-width: 100%;
  overflow: visible;
}

/* 手机：项目表跟内容长高，整页滚 */
.col-projects.is-mobile.has-month-review .col-projects-main,
.col-projects.is-mobile.has-month-review.is-list-capped .col-projects-main,
.col-projects.is-mobile.has-month-review :deep(.checkin-grid) {
  flex: 0 0 auto;
  height: auto;
  max-height: none;
  min-height: 0;
  overflow: visible;
}

/* 与任务正文同一套：6px、浅灰条；盖过明细表 Naive 滚动条 */
.col-projects :deep(.checkin-scroll),
.col-projects :deep(.long-view),
.col-projects :deep(.long-dots),
.col-projects :deep(.act-preview),
.col-projects :deep(.act-preview__timeline),
.col-projects :deep(.month-review__body),
.col-projects :deep(.month-review__textarea) {
  scrollbar-width: auto;
}

.col-projects :deep(.checkin-scroll)::-webkit-scrollbar,
.col-projects :deep(.long-view)::-webkit-scrollbar,
.col-projects :deep(.long-dots)::-webkit-scrollbar,
.col-projects :deep(.act-preview)::-webkit-scrollbar,
.col-projects :deep(.act-preview__timeline)::-webkit-scrollbar,
.col-projects :deep(.month-review__body)::-webkit-scrollbar,
.col-projects :deep(.month-review__textarea)::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.col-projects :deep(.checkin-scroll)::-webkit-scrollbar-thumb,
.col-projects :deep(.long-view)::-webkit-scrollbar-thumb,
.col-projects :deep(.long-dots)::-webkit-scrollbar-thumb,
.col-projects :deep(.act-preview)::-webkit-scrollbar-thumb,
.col-projects :deep(.act-preview__timeline)::-webkit-scrollbar-thumb,
.col-projects :deep(.month-review__body)::-webkit-scrollbar-thumb,
.col-projects :deep(.month-review__textarea)::-webkit-scrollbar-thumb {
  background-color: var(--color-background-dark);
  border-radius: 3px;
}

.col-projects :deep(.checkin-scroll)::-webkit-scrollbar-track,
.col-projects :deep(.long-view)::-webkit-scrollbar-track,
.col-projects :deep(.long-dots)::-webkit-scrollbar-track,
.col-projects :deep(.act-preview)::-webkit-scrollbar-track,
.col-projects :deep(.act-preview__timeline)::-webkit-scrollbar-track,
.col-projects :deep(.month-review__body)::-webkit-scrollbar-track,
.col-projects :deep(.month-review__textarea)::-webkit-scrollbar-track {
  background: var(--color-background);
  border-radius: 3px;
}

/* 列表 / Review：能滚，条只在 hover 时出现 */
.col-projects :deep(.checkin-scroll),
.col-projects :deep(.month-review__body),
.col-projects :deep(.month-review__textarea) {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.col-projects :deep(.checkin-scroll:hover),
.col-projects :deep(.month-review__body:hover),
.col-projects :deep(.month-review__textarea:hover) {
  scrollbar-color: var(--color-background-dark) transparent;
}

.col-projects :deep(.checkin-scroll)::-webkit-scrollbar-thumb,
.col-projects :deep(.month-review__body)::-webkit-scrollbar-thumb,
.col-projects :deep(.month-review__textarea)::-webkit-scrollbar-thumb,
.col-projects :deep(.checkin-scroll)::-webkit-scrollbar-track,
.col-projects :deep(.month-review__body)::-webkit-scrollbar-track,
.col-projects :deep(.month-review__textarea)::-webkit-scrollbar-track {
  background: transparent;
}

.col-projects :deep(.checkin-scroll:hover)::-webkit-scrollbar-thumb,
.col-projects :deep(.month-review__body:hover)::-webkit-scrollbar-thumb,
.col-projects :deep(.month-review__textarea:hover)::-webkit-scrollbar-thumb {
  background-color: var(--color-background-dark);
}

.col-projects :deep(.checkin-scroll:hover)::-webkit-scrollbar-track,
.col-projects :deep(.month-review__body:hover)::-webkit-scrollbar-track,
.col-projects :deep(.month-review__textarea:hover)::-webkit-scrollbar-track {
  background: transparent;
}

.col-projects :deep(.n-scrollbar-rail--vertical) {
  width: 6px;
}

.col-projects :deep(.n-scrollbar-rail--horizontal) {
  height: 6px;
}

.col-projects :deep(.n-scrollbar-rail__scrollbar) {
  background-color: var(--color-background-dark);
  border-radius: 3px;
}

.col-projects.is-mobile :deep(.checkin-grid) {
  --checkin-name-min: 0;
  width: 100%;
  max-width: 100%;
}

.col-projects.is-mobile :deep(.checkin-row) {
  max-width: 100%;
}

/* 手机跟页滚，细节和 todo 上下叠，不锁 1:1 高度 */
.col-projects.is-mobile.is-detail :deep(.long-view),
.col-projects.is-mobile.is-split :deep(.act-preview) {
  flex: 0 0 auto;
  overflow: visible;
}

@media (max-width: 900px) {
  .col-projects {
    overflow: visible;
    width: auto;
    max-width: 100%;
    max-height: none;
    align-self: auto;
    flex: 0 0 auto;
    min-height: auto;
    height: auto;
    /* 窄屏一列：与手机同样左右留边 */
    margin-left: 12px;
    margin-right: 8px;
  }

  /* 窄屏一列跟页滚，细节和 todo 按内容长高，避免 flex 高度塌掉 */
  .col-projects.is-detail :deep(.long-view),
  .col-projects.is-split :deep(.act-preview) {
    flex: 0 0 auto;
    overflow: visible;
    height: auto;
  }

  /* 窄屏 checkin-grid 上下各 2px padding，8 行高度补上 */
  .col-projects.has-month-review {
    --checkin-8rows: calc(8 * var(--checkin-row-h) + 4px);
  }

  /* 盖过宽屏 flex:1 / min-height:0，单列时 Review 保持 280px */
  .col-projects.has-month-review :deep(.month-review) {
    flex: 0 0 280px;
    height: 280px;
    max-height: 280px;
    min-height: 280px;
  }
}
</style>
