<template>
  <div
    class="col col-projects"
    :class="{
      'has-month-review': selectedProjectId == null,
      'is-detail': selectedProjectId != null,
      'is-split': selectedProjectId != null && previewActivityId != null,
      'is-mobile': isMobile,
    }"
  >
    <template v-if="selectedProjectId == null">
      <div class="col-projects-main" v-memo="[checkin, selectedProjectId, monthOffset]">
        <ProjectMonthCheckinGrid
          :day-isos="checkin?.dayIsos ?? emptyDayIsos"
          :rows="checkinRows"
          :selected-id="selectedProjectId"
          @select="emit('select', $event)"
          @done="onProjectDone"
          @until="onProjectUntil"
          @progress="onProjectProgress"
        />
      </div>
      <ChartMonthReview :date-range="dateRange" :checkin-rows="checkinRows" />
    </template>
    <template v-else-if="selectedLong">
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
import ChartMonthReview from "@/components/chart/ChartMonthReview.vue";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";

const props = defineProps<{
  monthOffset: number;
  dateRange: DateRange;
  selectedProjectId: number | null;
  previewActivityId: number | null;
}>();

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
  margin-bottom: 20px;
}

.col-projects-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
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

/* 列表态：项目最多 1/3，少则收拢；回顾填满下方剩余 */
.col-projects.has-month-review {
  justify-content: flex-start;
}

.col-projects.has-month-review .col-projects-main {
  flex: 0 1 auto;
  max-height: 33.333%;
}

.col-projects.has-month-review :deep(.checkin-grid) {
  flex: 0 1 auto;
  max-height: 100%;
  min-height: 0;
  overflow: hidden;
}

.col-projects.has-month-review :deep(.month-review) {
  flex: 1 1 auto;
  min-height: 0;
  max-height: none;
}

.col-projects.is-mobile {
  margin-left: 12px;
  margin-right: 8px;
  margin-bottom: 12px;
  width: auto;
  max-width: 100%;
  overflow: visible;
}

/* 手机：项目表固定高度，超出在表内滚 */
.col-projects.is-mobile.has-month-review .col-projects-main {
  flex: 0 0 230px;
  height: 230px;
  max-height: 230px;
  min-height: 230px;
  overflow: hidden;
}

.col-projects.is-mobile.has-month-review :deep(.checkin-grid) {
  flex: 1 1 auto;
  height: 100%;
  max-height: 280px;
  min-height: 0;
  overflow: hidden;
}

.col-projects.is-mobile.has-month-review :deep(.checkin-scroll) {
  overflow-x: hidden;
  overflow-y: auto;
  min-height: 0;
  flex: 1 1 auto;
  scrollbar-width: thin;
}

.col-projects.is-mobile.has-month-review :deep(.checkin-scroll)::-webkit-scrollbar {
  display: block;
  width: 4px;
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
}
</style>
