// src/stores/useDataStore.ts
import { defineStore } from "pinia";
import { ref, computed, watch, nextTick } from "vue";

import type { Activity } from "@/core/types/Activity";
import type { Todo, TodoWithTags, TodoWithTaskRecords } from "@/core/types/Todo";
import type { Schedule, ScheduleWithTaskRecords } from "@/core/types/Schedule";
import type { Task } from "@/core/types/Task";
import type { Tag } from "@/core/types/Tag";
import type { Template } from "@/core/types/Template";
import type { LedgerEntry } from "@/core/types/LedgerEntry";
import type { DataPoint, MetricName, AggregationType, TimeGranularity } from "@/core/types/Chart";

import { addDays, debounce, getDayStartTimestamp, scheduleDebouncedCloudUpload } from "@/core/utils";
import { matchesActivityFilter } from "@/composables/filter/useActivityFilter";

import {
  loadActivities,
  loadTodos,
  loadSchedules,
  loadTasks,
  loadLedgerEntries,
  saveActivities,
  saveTodos,
  saveSchedules,
  saveTasks,
  saveLedgerEntries,
} from "@/services/data/localStorageService";

import { unifiedDateService } from "@/services/data/unifiedDateService";
import { collectPomodoroData, collectTaskRecordData, aggregateByTime } from "@/services/chart/chartDataService";
import { getLifeRecordDef, isLifeRecordActivity, lifeRecordPlaceholderTitle, pickFirstNonLifeRecordTagId, LIFE_RECORD_DEFS, type LifeRecordKind } from "@/core/lifeRecord";
import { isDayEnergyTask } from "@/core/dayEnergy";
import { isLedgerDayStubActivity } from "@/core/ledger/ledgerDayStub";
import { isMonthReviewActivity } from "@/core/monthReview";
import { replaceTaskHeadingFromActivity } from "@/services/task/taskHeadingTitle";
import {
  buildLifeRecordEntities,
  findLifeRecordTaskForDay,
  removeLifeRecord,
} from "@/services/lifeRecord/lifeRecordService";
import { buildDayEnergyTask, findDayEnergyTask, reconcileDayEnergyTasks } from "@/services/task/dayEnergyService";
import { handleDeleteActivity } from "@/services/activity/activityService";
import { isActivityDone } from "@/services/activity/isActivityDone";
import { useTagStore } from "./useTagStore";
import { useProjectStore } from "./useProjectStore";
import { useTemplateStore } from "./useTemplateStore";
import { useDisplayedTaskStore } from "./useDisplayedTaskStore";
import { useSettingStore } from "./useSettingStore";
import { isGatherableActivity, pickSmartProjectId } from "@/services/project/smartGather";

export const useDataStore = defineStore(
  "data",
  () => {
    const tagStore = useTagStore();
    const projectStore = useProjectStore();
    const templateStore = useTemplateStore();

    // ======================== 1. 核心状态 (State) ========================
    const activityList = ref<Activity[]>([]);
    const todoList = ref<Todo[]>([]);
    const scheduleList = ref<Schedule[]>([]);
    const taskList = ref<Task[]>([]);
    const ledgerList = ref<LedgerEntry[]>([]);

    // ======================== 2. UI 状态 (State) ========================

    const dateService: any = unifiedDateService({
      activityList,
      scheduleList,
      todoList,
    });

    const displayStore = useDisplayedTaskStore();

    const activeId = ref<number | null | undefined>(null); // ActivitySheet 选中的 activity.id
    const selectedTaskId = ref<number | null>(null); // Planner 选中的 .taskId
    // 当前展示的 task 由 useDisplayedTaskStore 管理，此处只做只读引用供 Tracker 等使用
    const displayedTaskId = computed<number | null>(() => displayStore.displayedTaskId);
    const selectedActivityId = ref<number | null>(null); // Planner 选中的 .activityId
    const selectedRowId = ref<number | null>(null); // todo.id 或 schedule.id
    const selectedDate = ref<number | null>(null); // todo.id 或 schedule.id
    const filterTagIds = ref<number[]>([]); // day/week/month tag filter (AND)
    const filterStarredOnly = ref(false); // day/week/month 加星筛选（可与 tag 叠加）
    const stateLogTagSlotIds = ref<Array<number | null>>([]); // 状态快记的标签槽位（最多两个）
    const stateLogTagSlotChecks = ref<Record<number, boolean>>({}); // 状态快记标签槽位勾选：1/2 -> true/false

    // ======================== 3. 初始化/加载逻辑 (Actions) ========================
    const isDataLoaded = ref(false);

    function clearData() {
      activityList.value.length = 0;
      todoList.value.length = 0;
      scheduleList.value.length = 0;
      taskList.value.length = 0;
      ledgerList.value.length = 0;

      tagStore.clearData();
      projectStore.clearData();
      templateStore.clearData();
      isDataLoaded.value = false;
    }

    // 在数据加载后重新计算标签计数
    async function loadAllData() {
      if (isDataLoaded.value) {
        console.log("[DataStore] Data already loaded. Skipping.");
        return;
      }

      activityList.value = loadActivities();
      todoList.value = loadTodos();
      scheduleList.value = loadSchedules();
      taskList.value = loadTasks();
      ledgerList.value = loadLedgerEntries();
      // 旧桶 sourceId 是日键、没有活动，上传会被外键丢掉；补上活动后下次同步能把未同步标记清掉
      const healed = reconcileDayEnergyTasks(taskList.value, activityList.value);
      if (healed.created.length) activityList.value.push(...healed.created);
      if (healed.changed) {
        saveActivities(activityList.value);
        saveTasks(taskList.value);
        scheduleDebouncedCloudUpload();
      }

      isDataLoaded.value = true;
    }
    const activeActivities = computed(() => activityList.value.filter((a) => !a.deleted));
    const activeTodos = computed(() => todoList.value.filter((t) => !t.deleted));
    const activeSchedules = computed(() => scheduleList.value.filter((s) => !s.deleted));
    const activeTasks = computed(() => taskList.value.filter((t) => !t.deleted));

    // ======================== 未同步数据汇总 (Computed) ========================
    const hasUnsyncedData = computed(() => {
      return (
        activityList.value.some((item) => !item.synced) ||
        todoList.value.some((item) => !item.synced) ||
        scheduleList.value.some((item) => !item.synced) ||
        taskList.value.some((item) => !item.synced) ||
        ledgerList.value.some((item) => !item.synced) ||
        tagStore.rawTags?.some((item: Tag) => !item.synced) ||
        projectStore.rawProjects?.some((item) => !item.synced) ||
        templateStore.rawTemplates?.some((item: Template) => !item.synced)
      );
    });

    const unsyncedDataSummary = computed(() => {
      return {
        activities: activityList.value.filter((item) => !item.synced).length,
        todos: todoList.value.filter((item) => !item.synced).length,
        schedules: scheduleList.value.filter((item) => !item.synced).length,
        tasks: taskList.value.filter((item) => !item.synced).length,
        ledger: ledgerList.value.filter((item) => !item.synced).length,
        tags: tagStore.rawTags?.filter((item: Tag) => !item.synced).length ?? 0,
        projects: projectStore.rawProjects?.filter((item) => !item.synced).length ?? 0,
        templates: templateStore.rawTemplates?.filter((item: Template) => !item.synced).length ?? 0,
      };
    });

    // ======================== 4. 数据索引 (Getters / Computed) ========================
    const _activityById = new Map<number, Activity>();
    const _todoById = new Map<number, Todo>();
    const _scheduleById = new Map<number, Schedule>();
    const _taskById = new Map<number, Task>();
    const _ledgerById = new Map<number, LedgerEntry>();

    watch(
      activityList,
      (list) => {
        _activityById.clear();
        for (const a of list) {
          _activityById.set(a.id, a);
        }
      },
      { deep: true },
    );

    watch(
      todoList,
      (list) => {
        _todoById.clear();
        for (const t of list) {
          _todoById.set(t.id, t);
        }
      },
      { deep: true },
    );

    watch(
      scheduleList,
      (list) => {
        _scheduleById.clear();
        for (const s of list) {
          _scheduleById.set(s.id, s);
        }
      },
      { deep: true },
    );

    watch(
      taskList,
      (list) => {
        _taskById.clear();
        for (const t of list) {
          _taskById.set(t.id, t);
        }
      },
      { deep: true },
    );

    watch(
      ledgerList,
      (list) => {
        _ledgerById.clear();
        for (const e of list) {
          _ledgerById.set(e.id, e);
        }
      },
      { deep: true },
    );
    const activityById = computed(() => new Map(activityList.value.map((a) => [a.id, a])));
    const todoById = computed(() => new Map(todoList.value.map((t) => [t.id, t])));
    const scheduleById = computed(() => new Map(scheduleList.value.map((s) => [s.id, s])));
    const taskById = computed(() => new Map(taskList.value.map((t) => [t.id, t])));

    const todoByActivityId = computed(() => {
      const map = new Map<number, Todo>();
      for (const todo of todoList.value) {
        if (todo.activityId != null) map.set(todo.activityId, todo);
      }
      return map;
    });

    const scheduleByActivityId = computed(() => {
      const map = new Map<number, Schedule>();
      for (const schedule of scheduleList.value) {
        if (schedule.activityId != null) map.set(schedule.activityId, schedule);
      }
      return map;
    });

    const taskByActivityId = computed(() => {
      const map = new Map<number, Task>();
      for (const task of taskList.value) {
        if (task.sourceId != null) map.set(task.sourceId, task);
      }
      return map;
    });

    const childrenOfActivity = computed(() => {
      const map = new Map<number, Activity[]>();
      for (const activity of activityList.value) {
        if (activity.parentId == null) continue;
        if (!map.has(activity.parentId)) {
          map.set(activity.parentId, []);
        }
        map.get(activity.parentId)!.push(activity);
      }
      return map;
    });

    const tasksBySource = computed(() => {
      const bucket = {
        activity: new Map<number, Task[]>(),
        todo: new Map<number, Task[]>(),
        schedule: new Map<number, Task[]>(),
      };
      for (const task of taskList.value) {
        const targetMap = bucket[task.source ?? "activity"];
        if (targetMap) {
          if (!targetMap.has(task.sourceId)) {
            targetMap.set(task.sourceId, []);
          }
          targetMap.get(task.sourceId)!.push(task);
        }
      }
      return bucket;
    });

    /**
     * 有任意星标任务的 activityId 集合（含 activityId 被误传为 todo/schedule id 的防御路径），
     * 供搜索列表 O(1) 判断，避免对每条活动重复扫 tasks。
     */
    const starredActivityIds = computed(() => {
      const out = new Set<number>();
      const src = tasksBySource.value;
      const tbid = todoById.value;
      const sbid = scheduleById.value;

      for (const [actId, tasks] of src.activity) {
        if (tasks.some((t) => t.starred)) out.add(actId);
      }

      for (const [todoId, tasks] of src.todo) {
        if (!tasks.some((t) => t.starred)) continue;
        const todo = tbid.get(todoId);
        if (todo?.activityId != null) out.add(todo.activityId);
        out.add(todoId);
      }

      for (const [schId, tasks] of src.schedule) {
        if (!tasks.some((t) => t.starred)) continue;
        const sch = sbid.get(schId);
        if (sch?.activityId != null) out.add(sch.activityId);
        out.add(schId);
      }

      return out;
    });

    // ======================== 5. 派生UI状态 (Computed) ========================
    const selectedActivity = computed(() => {
      // Tracker 同步会把看板 activeId 清掉只留 selectedActivityId，两者应都能解析当前选中活动
      const a = activeId.value;
      const id = a != null && a !== undefined ? a : selectedActivityId.value;
      if (id == null || id === undefined) return null;
      return activityById.value.get(id) ?? null;
    });

    const selectedTask = computed(() => {
      const id = selectedTaskId.value;
      if (id == null) return null;
      return taskById.value.get(id) ?? null;
    });

    const isSelectedRowDone = computed(() => {
      const rowId = selectedRowId.value;
      if (rowId == null) return false;
      const todo = todoById.value.get(rowId);
      if (todo) {
        return todo.status === "done" ? true : false;
      } else {
        const schedule = scheduleById.value.get(rowId);
        if (schedule == null) return false;
        return schedule.status === "done" ? true : false;
      }
      return false;
    });

    const selectedRowHasParent = computed(() => {
      const rowId = selectedRowId.value;
      if (rowId == null) return null;
      const todo = todoById.value.get(rowId);
      if (todo) {
        const activity = activityById.value.get(todo.activityId);
        if (activity == null) return null;
        return activity.parentId;
      }
    });

    const selectedTagIds = computed(() => {
      if (activeId.value != null) {
        return activityById.value.get(activeId.value)?.tagIds ?? null;
      }
      const rowId = selectedRowId.value;
      if (rowId == null) return null;

      const todo = todoById.value.get(rowId);
      if (todo?.activityId != null) {
        return activityById.value.get(todo.activityId)?.tagIds ?? null;
      }

      const schedule = scheduleById.value.get(rowId);
      if (schedule?.activityId != null) {
        return activityById.value.get(schedule.activityId)?.tagIds ?? null;
      }
      return null;
    });

    const matchesPlannerFilter = (activityId?: number | null, activityTagIds?: number[] | null): boolean => {
      return matchesActivityFilter({
        filterTagIds: filterTagIds.value,
        filterStarredOnly: filterStarredOnly.value,
        activityId,
        activityTagIds,
        hasStarredTaskForActivity: (id) => starredActivityIds.value.has(id),
      });
    };

    const todosForCurrentViewWithTaskRecords = computed<TodoWithTaskRecords[]>(() => {
      const { start, end } = dateService.visibleRange.value;
      if (!todoList.value) return [];
      const out: TodoWithTaskRecords[] = [];
      for (const todo of todoList.value) {
        if (todo.deleted) continue;
        if (todo.id < start || todo.id >= end) continue;
        const activity = todo.activityId != null ? activityById.value.get(todo.activityId) : undefined;
        // 生活记录不进 planner 常规行（day/week/month 共用此列表）
        if (isLifeRecordActivity(activity)) continue;
        if (!matchesPlannerFilter(todo.activityId, activity?.tagIds)) continue;
        const relatedTask = todo.taskId != null ? taskById.value.get(todo.taskId) : undefined;
        out.push({
          ...todo,
          energyRecords: relatedTask?.energyRecords ?? [],
          rewardRecords: relatedTask?.rewardRecords ?? [],
          interruptionRecords: relatedTask?.interruptionRecords ?? [],
        });
      }
      return out;
    });

    const todosForCurrentViewWithTags = computed<TodoWithTags[]>(() => {
      const { start, end } = dateService.visibleRange.value;
      if (!todoList.value) return [];
      const out: TodoWithTags[] = [];
      for (const todo of todoList.value) {
        if (todo.deleted) continue;
        if (todo.id < start || todo.id >= end) continue;
        const activity = todo.activityId != null ? activityById.value.get(todo.activityId) : undefined;
        // 生活记录不进 planner 常规行（day/week/month 共用此列表）
        if (isLifeRecordActivity(activity)) continue;
        if (!matchesPlannerFilter(todo.activityId, activity?.tagIds)) continue;
        out.push({
          ...todo,
          tagIds: activity?.tagIds ?? [],
        });
      }
      return out;
    });

    const schedulesForCurrentView = computed<ScheduleWithTaskRecords[]>(() => {
      const { start, end } = dateService.visibleRange.value;
      if (!scheduleList.value) return [];
      const out: ScheduleWithTaskRecords[] = [];
      for (const schedule of activeSchedules.value) {
        const date = schedule.activityDueRange?.[0];
        if (date == null) continue;
        if (date < start || date >= end) continue;
        const activity = schedule.activityId != null ? activityById.value.get(schedule.activityId) : undefined;
        if (!matchesPlannerFilter(schedule.activityId, activity?.tagIds)) continue;
        const relatedTask = schedule.taskId != null ? taskById.value.get(schedule.taskId) : undefined;
        out.push({
          ...schedule,
          energyRecords: relatedTask?.energyRecords ?? [],
          rewardRecords: relatedTask?.rewardRecords ?? [],
          interruptionRecords: relatedTask?.interruptionRecords ?? [],
        });
      }
      return out;
    });

    type ScheduleWithTags = Schedule & { tagIds?: number[] };
    const schedulesForCurrentViewWithTags = computed<ScheduleWithTags[]>(() => {
      const { start, end } = dateService.visibleRange.value;
      if (!scheduleList.value) return [];
      return activeSchedules.value
        .filter((schedule) => {
          const date = schedule.activityDueRange?.[0];
          if (date == null || date < start || date >= end) return false;
          const activity = schedule.activityId != null ? activityById.value.get(schedule.activityId) : undefined;
          return matchesPlannerFilter(schedule.activityId, activity?.tagIds);
        })
        .map((schedule) => {
          const activity = schedule.activityId != null ? activityById.value.get(schedule.activityId) : undefined;
          return {
            ...schedule,
            tagIds: activity?.tagIds ?? [],
          };
        });
    });

    const todosForAppDate = computed(() => {
      const startOfDay = dateService.appDateTimestamp.value;
      const endOfDay = addDays(startOfDay, 1);
      if (!todoList.value) return [];
      return activeTodos.value.filter((todo) => {
        if (todo.id < startOfDay || todo.id >= endOfDay) return false;
        const activity = todo.activityId != null ? activityById.value.get(todo.activityId) : undefined;
        // 生活记录不进时间轴番茄分配（无 pomoType；overlay 另走 lifeRecordOverlays）
        if (isLifeRecordActivity(activity)) return false;
        return matchesPlannerFilter(todo.activityId, activity?.tagIds);
      });
    });

    const schedulesForAppDate = computed(() => {
      const startOfDay = dateService.appDateTimestamp.value;
      const endOfDay = addDays(startOfDay, 1);
      if (!scheduleList.value) return [];
      return activeSchedules.value.filter((schedule) => {
        const date = schedule.activityDueRange?.[0];
        if (date == null || date < startOfDay || date >= endOfDay) return false;
        const activity = schedule.activityId != null ? activityById.value.get(schedule.activityId) : undefined;
        return matchesPlannerFilter(schedule.activityId, activity?.tagIds);
      });
    });

    // 选出当日用于 Year 视图联动选中的 taskId：
    // - 有 tag 筛选时：仅在匹配筛选标签的候选里，按时间最早优先
    // - 无 tag 筛选时：按“优先级优先 + 时间最早”
    const firstTaggedTaskIdForAppDate = computed<number | null>(() => {
      const startOfDay = dateService.appDateTimestamp.value;
      const endOfDay = addDays(startOfDay, 1);
      const hasPlannerFilter =
        !!(filterTagIds.value && filterTagIds.value.length > 0) || filterStarredOnly.value;

      const candidates: Array<{ ts: number; priority: number; activityTagIds: number[]; taskId: number | null }> = [];

      for (const t of activeTodos.value) {
        const ts = pickTodoTsForDay(t);
        if (ts == null || ts < startOfDay || ts >= endOfDay) continue;
        const activity = t.activityId != null ? activityById.value.get(t.activityId) : undefined;
        const activityTagIds = activity?.tagIds ?? [];
        if (!hasPlannerFilter && !activityTagIds.length) continue;
        if (hasPlannerFilter && !matchesPlannerFilter(t.activityId, activityTagIds)) continue;
        candidates.push({
          ts,
          priority: t.priority ?? 0,
          activityTagIds,
          taskId: t.taskId ?? activity?.taskId ?? null,
        });
      }

      for (const s of activeSchedules.value) {
        const ts = pickScheduleTsForDay(s);
        if (ts == null || ts < startOfDay || ts >= endOfDay) continue;
        const activity = s.activityId != null ? activityById.value.get(s.activityId) : undefined;
        const activityTagIds = activity?.tagIds ?? [];
        if (!hasPlannerFilter && !activityTagIds.length) continue;
        if (hasPlannerFilter && !matchesPlannerFilter(s.activityId, activityTagIds)) continue;
        candidates.push({
          ts,
          priority: 0,
          activityTagIds,
          taskId: s.taskId ?? activity?.taskId ?? null,
        });
      }

      if (candidates.length === 0) return null;

      candidates.sort((a, b) => {
        if (hasPlannerFilter) {
          return a.ts - b.ts;
        }
        const pa = a.priority ?? 0;
        const pb = b.priority ?? 0;
        const hasPa = pa > 0;
        const hasPb = pb > 0;
        if (hasPa !== hasPb) {
          return hasPa ? -1 : 1;
        }
        if (pa !== pb) {
          return pa - pb;
        }
        return a.ts - b.ts;
      });

      const first = candidates[0];
      return first.taskId ?? null;
    });

    // 年视图：每天一个点，颜色为当日 Priority1 Todo 的 tag 色（用于 YearPlanner）
    const DAY_MS = 24 * 60 * 60 * 1000;
    const pickTodoTsForDay = (t: Todo): number | null => t.id ?? t.dueDate ?? t.startTime ?? null;
    const pickScheduleTsForDay = (s: Schedule): number | null => s.activityDueRange?.[0] ?? s.id ?? null;

    const yearDayDots = computed<{ dayStartTs: number; tagColor: string | null; textColor: string | null }[]>(() => {
      const start = dateService.yearStartTs.value;
      const y = new Date(start).getFullYear();
      const end = new Date(y + 1, 0, 1).getTime();
      const numDays = Math.round((end - start) / DAY_MS);
      const out: { dayStartTs: number; tagColor: string | null; textColor: string | null }[] = [];
      for (let i = 0; i < numDays; i++) {
        const dayStartTs = start + i * DAY_MS;
        const dayEnd = dayStartTs + DAY_MS;
        // 有标签/加星筛选时：把匹配到的日期 dot 统一渲染为筛选标签色
        if ((filterTagIds.value && filterTagIds.value.length > 0) || filterStarredOnly.value) {
          // 找到“这一天里，真正包含筛选标签”的任意一个 activity（todo/schedule 都算）
          // 取第一个命中的 tag 来着色（同一天多个命中时按时间最早者优先）
          const candidates: Array<{ ts: number; activityTagIds: number[] }> = [];

          for (const t of activeTodos.value) {
            const ts = pickTodoTsForDay(t);
            if (ts == null || ts < dayStartTs || ts >= dayEnd) continue;
            const activity = t.activityId != null ? activityById.value.get(t.activityId) : undefined;
            // 生活记录不参与年点取色
            if (isLifeRecordActivity(activity)) continue;
            if (!matchesPlannerFilter(t.activityId, activity?.tagIds)) continue;
            candidates.push({ ts, activityTagIds: activity?.tagIds ?? [] });
          }

          for (const s of activeSchedules.value) {
            const ts = pickScheduleTsForDay(s);
            if (ts == null || ts < dayStartTs || ts >= dayEnd) continue;
            const activity = s.activityId != null ? activityById.value.get(s.activityId) : undefined;
            if (isLifeRecordActivity(activity)) continue;
            if (!matchesPlannerFilter(s.activityId, activity?.tagIds)) continue;
            candidates.push({ ts, activityTagIds: activity?.tagIds ?? [] });
          }

          if (candidates.length === 0) {
            out.push({ dayStartTs, tagColor: null, textColor: null });
            continue;
          }

          candidates.sort((a, b) => a.ts - b.ts);
          const activityTagIds = candidates[0].activityTagIds ?? [];
          const displayTagId =
            filterTagIds.value.length > 0
              ? (pickFirstNonLifeRecordTagId(activityTagIds.filter((id) => filterTagIds.value.includes(id))) ??
                  pickFirstNonLifeRecordTagId(filterTagIds.value))
              : pickFirstNonLifeRecordTagId(activityTagIds);
          const tag = displayTagId != null ? tagStore.getTag(displayTagId) : undefined;

          out.push({ dayStartTs, tagColor: tag?.backgroundColor ?? tag?.color ?? null, textColor: tag?.color ?? null });
          continue;
        }

        // 无标签筛选时：选择当日的第一条事项（优先级优先，其次时间最早）作为 dot 的 tag 颜色
        const candidates: Array<{ ts: number; priority: number; activityTagIds: number[] }> = [];

        for (const t of activeTodos.value) {
          const ts = pickTodoTsForDay(t);
          if (ts == null || ts < dayStartTs || ts >= dayEnd) continue;
          const activity = t.activityId != null ? activityById.value.get(t.activityId) : undefined;
          if (isLifeRecordActivity(activity)) continue;
          const activityTagIds = activity?.tagIds ?? [];
          if (pickFirstNonLifeRecordTagId(activityTagIds) == null) continue;
          candidates.push({
            ts,
            priority: t.priority ?? 0,
            activityTagIds,
          });
        }

        for (const s of activeSchedules.value) {
          const ts = pickScheduleTsForDay(s);
          if (ts == null || ts < dayStartTs || ts >= dayEnd) continue;
          const activity = s.activityId != null ? activityById.value.get(s.activityId) : undefined;
          if (isLifeRecordActivity(activity)) continue;
          const activityTagIds = activity?.tagIds ?? [];
          if (pickFirstNonLifeRecordTagId(activityTagIds) == null) continue;
          // 日程本身没有优先级，视为 0，排在有优先级的 todo 后面、无优先级 todo 之前或之后可按需要调整
          candidates.push({
            ts,
            priority: 0,
            activityTagIds,
          });
        }

        if (candidates.length === 0) {
          out.push({ dayStartTs, tagColor: null, textColor: null });
          continue;
        }

        candidates.sort((a, b) => {
          const pa = a.priority ?? 0;
          const pb = b.priority ?? 0;
          const hasPa = pa > 0;
          const hasPb = pb > 0;
          if (hasPa !== hasPb) {
            return hasPa ? -1 : 1;
          }
          if (pa !== pb) {
            return pa - pb;
          }
          return a.ts - b.ts;
        });

        const first = candidates[0];
        const displayTagId = pickFirstNonLifeRecordTagId(first.activityTagIds);
        const tag = displayTagId != null ? tagStore.getTag(displayTagId) : undefined;
        out.push({
          dayStartTs,
          tagColor: tag?.backgroundColor ?? tag?.color ?? null,
          textColor: tag?.color ?? null,
        });
      }
      return out;
    });

    // ======================== 6. 方法 (Actions) ========================
    function toggleFilterTagId(tagId: number) {
      const index = filterTagIds.value.indexOf(tagId);
      if (index >= 0) {
        filterTagIds.value.splice(index, 1);
      } else {
        filterTagIds.value.push(tagId);
      }
    }

    function removeFilterTagId(tagId: number) {
      const index = filterTagIds.value.indexOf(tagId);
      if (index >= 0) filterTagIds.value.splice(index, 1);
    }

    function clearFilterTags() {
      filterTagIds.value = [];
    }

    function toggleFilterStarred() {
      filterStarredOnly.value = !filterStarredOnly.value;
    }

    function clearActivityFilters() {
      filterTagIds.value = [];
      filterStarredOnly.value = false;
    }

    function hasStarredTaskForActivity(activityId: number): boolean {
      return starredActivityIds.value.has(activityId);
    }

    function cleanSelection() {
      selectedRowId.value = null;
      selectedActivityId.value = null;
    }

    const saveAllNow = () => {
      try {
        saveActivities(activityList.value);
        saveTodos(todoList.value);
        saveSchedules(scheduleList.value);
        saveTasks(taskList.value);
        saveLedgerEntries(ledgerList.value);
        scheduleDebouncedCloudUpload();
      } catch (e) {
        console.error("save failed", e);
      }
    };

    const saveAllDebounced = debounce(saveAllNow, 800);

    const saveAllAfterSync = () => {
      try {
        saveActivities(activityList.value);
        saveTodos(todoList.value);
        saveSchedules(scheduleList.value);
        saveTasks(taskList.value);
        saveLedgerEntries(ledgerList.value);
        tagStore.saveTags(tagStore.rawTags);
        projectStore.saveProjects(projectStore.rawProjects);
        templateStore.saveTemplates(templateStore.rawTemplates);

        // console.log("💾 [DataStore] saveAllNow 完成");
      } catch (e) {
        console.error("save failed", e);
      }
    };

    function addActivity(newActivity: Activity) {
      activityList.value.push(newActivity);
      saveActivities(activityList.value);
      scheduleDebouncedCloudUpload();
    }

    /**
     * 查或建当日精力桶。task 挂到隐藏 activity 上，未同步标记才能被上传清掉。
     */
    function ensureDayEnergyTask(dayStartTs: number): Task {
      if (!findDayEnergyTask(dayStartTs, taskList.value)) {
        taskList.value = [...taskList.value, buildDayEnergyTask(dayStartTs)];
      }
      const healed = reconcileDayEnergyTasks(taskList.value, activityList.value);
      if (healed.created.length) activityList.value.push(...healed.created);
      if (healed.changed) {
        saveActivities(activityList.value);
        saveTasks(taskList.value);
        scheduleDebouncedCloudUpload();
      }
      return findDayEnergyTask(dayStartTs, taskList.value)!;
    }

    /** Pinia 可能把 appDateTimestamp 拆成 number，不能无脑 .value */
    function resolveLifeRecordDayStart(dayStart?: number): number {
      if (Number.isFinite(dayStart)) return getDayStartTimestamp(dayStart as number);
      const raw = dateService.appDateTimestamp as number | { value?: number };
      const n = typeof raw === "number" ? raw : raw?.value;
      return Number.isFinite(n) ? (n as number) : getDayStartTimestamp(Date.now());
    }
    function occupiedLifeRecordIds(): number[] {
      return [
        ...activityList.value.map((a) => a.id),
        ...todoList.value.map((t) => t.id),
        ...taskList.value.map((t) => t.id),
      ].filter((id) => Number.isFinite(id));
    }
    function lifeRecordStampForDay(dayStart: number): number {
      const at = dateService.combineDateAndTime(dayStart, Date.now());
      return Number.isFinite(at) ? at : dayStart;
    }

    /**
     * 打开生活记录日桶：无行则懒建 activity+task（不 +1）；drink 写入/补齐日目标快照。
     * 仅日视图生效；周月年由块 3 切 Planner 皮肤，此处先 no-op 避免误记。
     */
    function openLifeRecord(kind: LifeRecordKind): void {
      const settingStore = useSettingStore();
      if (settingStore.settings.viewSet !== "day") return;
      const dayStart = resolveLifeRecordDayStart();
      const at = lifeRecordStampForDay(dayStart);
      const task = ensureLifeRecordTaskForDay(kind, dayStart, { at });
      displayStore.pushTaskId(task);
      scheduleDebouncedCloudUpload();
    }

    /**
     * 确保某天某类有日桶 task，返回其 taskId；不存在则建（不碰选中/display）。
     * 供集中生活 sheet 4 类同框使用——区别于 openLifeRecord 会 pushTaskId 带偏选中。
     */
    function persistLifeRecordLists(): void {
      saveActivities(activityList.value);
      saveTasks(taskList.value);
      scheduleDebouncedCloudUpload();
    }

    function ensureLifeRecordTaskForDay(
      kind: LifeRecordKind,
      dayStart: number,
      options?: { occupied?: Set<number>; persist?: boolean; at?: number },
    ): number {
      const settingStore = useSettingStore();
      const def = getLifeRecordDef(kind);
      tagStore.ensureSystemTag({
        id: def.tagId,
        name: def.title,
        color: def.tagColor,
        backgroundColor: def.tagBackgroundColor,
        deleted: false,
        synced: false,
        lastModified: Date.now(),
      });

      const safeDay = resolveLifeRecordDayStart(dayStart);
      // 四类连建必须共用 at，否则 Date.now 跨毫秒会让 +0…+3 错位成缺口
      const at = Number.isFinite(options?.at) ? (options?.at as number) : lifeRecordStampForDay(safeDay);
      const drinkGoalMl = kind === "drink" ? settingStore.settings.drinkDailyGoalMl : undefined;
      const taken = options?.occupied ?? new Set(occupiedLifeRecordIds());
      const persist = options?.persist !== false;
      const placeholder = lifeRecordPlaceholderTitle(kind, safeDay);

      const existing = findLifeRecordTaskForDay(taskList.value, kind, safeDay, activityById.value);
      if (existing) {
        const patch: Partial<Task> = {};
        if (!existing.activityTitle) patch.activityTitle = placeholder;
        if (kind === "drink" && existing.drinkGoalMl == null && drinkGoalMl != null) patch.drinkGoalMl = drinkGoalMl;
        if (Object.keys(patch).length) updateTaskById(existing.id, patch);
        const host = activityById.value.get(existing.sourceId);
        if (host && !host.title) {
          updateActivityById(host.id, { title: placeholder });
        }
        taken.add(existing.id);
        taken.add(existing.sourceId);
        return existing.id;
      }

      const entities = buildLifeRecordEntities(kind, at, { drinkGoalMl, occupiedIds: taken });
      taken.add(entities.activity.id);
      activityList.value.push(entities.activity);
      taskList.value = [...taskList.value, entities.task];
      if (persist) persistLifeRecordLists();
      return entities.task.id;
    }

    /** 一日 4 类一次建完、各落盘一次（避免开 sheet 连写 12 次） */
    function ensureAllLifeRecordTasksForDay(dayStart: number): Record<LifeRecordKind, number> {
      const occupied = new Set(occupiedLifeRecordIds());
      const at = lifeRecordStampForDay(resolveLifeRecordDayStart(dayStart));
      const ids = {} as Record<LifeRecordKind, number>;
      for (const def of LIFE_RECORD_DEFS) {
        ids[def.kind] = ensureLifeRecordTaskForDay(def.kind, dayStart, { occupied, persist: false, at });
      }
      persistLifeRecordLists();
      return ids;
    }

    function softDeleteLifeRecordRow(task: Task): void {
      handleDeleteActivity(
        activityList.value,
        todoList.value,
        scheduleList.value,
        taskList.value,
        task.sourceId,
        { activityById: activityById.value, childrenByParentId: childrenOfActivity.value },
        ledgerList.value,
      );
      cleanSelection();
      displayStore.snapToEmptySlot();
      saveAllNow();
    }

    /**
     * 删除生活记录单条；删空时整行级联软删（activity/todo/task），并清掉选中与展示态
     */
    function removeLifeRecordAt(
      taskId: number,
      recordId: number,
      options?: { keepEmptyBucket?: boolean },
    ): void {
      const task = taskList.value.find((t) => t.id === taskId);
      if (!task) return;
      const next = removeLifeRecord(task.lifeRecords, recordId);
      if (!next) return;
      if (next.length > 0) {
        updateTaskById(taskId, { lifeRecords: next });
        return;
      }
      updateTaskById(taskId, { lifeRecords: [] });
      if (options?.keepEmptyBucket) return;
      softDeleteLifeRecordRow(task);
    }

    /** 丢弃日桶（空表单删除；有记录时也可整行丢掉） */
    function discardLifeRecordTask(taskId: number): void {
      const task = taskList.value.find((t) => t.id === taskId);
      if (!task || task.deleted) return;
      softDeleteLifeRecordRow(task);
    }

    function setActiveId(id: number | null) {
      activeId.value = id;
    }

    function setSelectedDate(id: number | null) {
      selectedDate.value = id;
    }

    /**
     * 显式设置某个 Task 的 starred 值（布尔）
     * - 不写 undefined，保持“外部明确设为布尔”时的行为可控
     */
    function setTaskStar(taskId: number, next: boolean): void {
      const idx = taskList.value.findIndex((t) => t.id === taskId);
      if (idx === -1) return;
      // 只在值变化时写入，避免无谓的触发
      if (taskList.value[idx].starred !== next) {
        taskList.value[idx] = { ...taskList.value[idx], starred: next };
        saveTasks(taskList.value);
        scheduleDebouncedCloudUpload();
      }
    }

    /**
     * 切换某个 Task 的 starred 值，序列：undefined → true → false → true ...
     * - 说明：第一次点击如果是 undefined，则转为 true；
     *        再次点击 true → false；再次点击 false → true
     */
    function toggleTaskStar(taskId: number): void {
      const idx = taskList.value.findIndex((t) => t.id === taskId);
      if (idx === -1) return;

      const current = taskList.value[idx].starred; // boolean | undefined
      const next = current === true ? false : true; // undefined 或 false → true；true → false

      taskList.value[idx] = { ...taskList.value[idx], starred: next };
      saveTasks(taskList.value);
      scheduleDebouncedCloudUpload();
    }

    /**
     * 基于Id更新Activity数据的指定字段
     */
    function updateActivityById(id: number, updates: Partial<Activity>) {
      const activityIndex = activityList.value.findIndex((a) => a.id === id);
      if (activityIndex !== -1) {
        activityList.value[activityIndex] = { ...activityList.value[activityIndex], ...updates };
        saveActivities(activityList.value);
        scheduleDebouncedCloudUpload();
      } else {
        console.error("Activity not found:", id);
      }
    }

    /** 批量写 projectId：只 save / 调度上传一次（智能收纳用） */
    function batchAssignActivityProjects(assigns: Array<{ activityId: number; projectId: number }>) {
      if (!assigns.length) return;
      const indexById = new Map<number, number>();
      for (let i = 0; i < activityList.value.length; i++) {
        indexById.set(activityList.value[i]!.id, i);
      }
      const now = Date.now();
      let changed = false;
      for (const { activityId, projectId } of assigns) {
        const idx = indexById.get(activityId);
        if (idx == null) continue;
        const cur = activityList.value[idx]!;
        activityList.value[idx] = {
          ...cur,
          projectId,
          lastModified: now,
          synced: false,
        };
        changed = true;
      }
      if (!changed) return;
      saveActivities(activityList.value);
      scheduleDebouncedCloudUpload();
    }

    /**
     * 基于Id更新Schedule数据的指定字段
     */
    function updateScheduleById(id: number, updates: Partial<Schedule>) {
      const scheduleIndex = scheduleList.value.findIndex((s) => s.id === id);
      if (scheduleIndex !== -1) {
        scheduleList.value[scheduleIndex] = { ...scheduleList.value[scheduleIndex], ...updates };
        saveSchedules(scheduleList.value);
        scheduleDebouncedCloudUpload();
      } else {
        console.error("Schedule not found:", id);
      }
    }

    /**
     * 基于Id更新Task数据的指定字段
     * 业务写入默认标 unsynced（与 taskService 精力/奖赏一致）；调用方可显式传 synced
     */
    function updateTaskById(id: number, updates: Partial<Task>) {
      const taskIndex = taskList.value.findIndex((t) => t.id === id);
      if (taskIndex !== -1) {
        taskList.value[taskIndex] = {
          ...taskList.value[taskIndex],
          ...updates,
          synced: updates.synced ?? false,
          lastModified: updates.lastModified ?? Date.now(),
        };
        saveTasks(taskList.value);
        scheduleDebouncedCloudUpload();
      } else {
        console.error("Task not found:", id);
      }
    }

    /**
     * 基于Id更新Todo数据的指定字段
     */
    function updateTodoById(id: number, updates: Partial<Todo>) {
      const todoIndex = todoList.value.findIndex((t) => t.id === id);
      if (todoIndex !== -1) {
        todoList.value[todoIndex] = { ...todoList.value[todoIndex], ...updates };
        saveTodos(todoList.value);
        scheduleDebouncedCloudUpload();
      } else {
        console.error("Todo not found:", id);
      }
    }

    // ======================== Tag 关联操作 ========================
    /**
     * 为 Activity 添加标签
     */
    function addTagToActivity(activityId: number, tagId: number): boolean {
      const activity = activityById.value.get(activityId);
      if (!activity) return false;
      const oldTagIds = activity.tagIds ?? [];
      if (oldTagIds.includes(tagId)) return false;
      return setActivityTags(activityId, [...oldTagIds, tagId]);
    }

    function removeTagFromActivity(activityId: number, tagId: number): boolean {
      const activity = activityById.value.get(activityId);
      if (!activity?.tagIds) return false;
      if (!activity.tagIds.includes(tagId)) return false;
      return setActivityTags(
        activityId,
        activity.tagIds.filter((id) => id !== tagId),
      );
    }

    function applyActivityCloudDirty(activity: Activity): void {
      activity.lastModified = Date.now();
      activity.synced = false;
    }

    function persistActivityListForCloud(): void {
      saveActivities(activityList.value);
      scheduleDebouncedCloudUpload();
    }

    function setActivityTags(activityId: number, newTagIds: number[]) {
      const activity = activityById.value.get(activityId);
      if (!activity) return false;

      activity.tagIds = newTagIds.length > 0 ? newTagIds : undefined;
      applyActivityCloudDirty(activity);
      persistActivityListForCloud();

      // 标签被实际应用到 Activity 时，更新本地 tag 的 lastUsed（不单独 saveTags；activity 已标记 unsynced 并由上方防抖上传覆盖）
      tagStore.touchTagsLastUsed(newTagIds);

      // 无归属时：加/改 tag 触发一次智能归堆（已有 projectId 不动）
      trySmartAssignActivity(activityId);

      return true;
    }

    function projectDepth(projectId: number): number {
      const byId = projectStore.projectById;
      let d = 0;
      let cur = byId.get(projectId);
      const guard = new Set<number>();
      while (cur?.parentId != null && !guard.has(cur.parentId)) {
        guard.add(cur.parentId);
        d++;
        cur = byId.get(cur.parentId);
      }
      return d;
    }

    /** 仅当尚无 projectId：按绑了 tag 的 Project 更深优先写入 */
    function trySmartAssignActivity(activityId: number) {
      const activity = activityById.value.get(activityId);
      if (!activity || activity.projectId != null) return;
      if (!isGatherableActivity(activity)) return;
      const smartProjects = projectStore.allProjects.filter((p) => p.tagId != null);
      if (!smartProjects.length) return;
      const pid = pickSmartProjectId(activity.tagIds, smartProjects, projectDepth);
      if (pid == null) return;
      // 必须整项替换，否则仅改字段时搜索列表可能不刷新
      updateActivityById(activityId, {
        projectId: pid,
        lastModified: Date.now(),
        synced: false,
      });
    }

    /**
     * Project 软删后：清掉 Activity.projectId（不删 Activity），
     * 再对这批条目跑智能归堆——若仍满足父 P（或其它存活智能 P）的 tag，会写回里面。
     */
    function stripProjectIdFromReferences(projectIds: number[]): void {
      if (!projectIds.length) return;
      const idSet = new Set(projectIds);
      const now = Date.now();
      const clearedIds: number[] = [];
      for (const activity of activityList.value) {
        if (activity.projectId == null || !idSet.has(activity.projectId)) continue;
        activity.projectId = undefined;
        activity.lastModified = now;
        activity.synced = false;
        clearedIds.push(activity.id);
      }
      if (!clearedIds.length) return;
      saveActivities(activityList.value);
      scheduleDebouncedCloudUpload();
      // 已删的 P 不在 allProjects 里；更深优先会落到仍存活的父/兄弟智能堆
      for (const id of clearedIds) {
        trySmartAssignActivity(id);
      }
    }

    /** 软删 tag 时：从所有 activity / ledger 引用中移除该 id */
    function stripTagIdFromReferences(tagId: number): void {
      const now = Date.now();
      let activitiesChanged = false;
      let ledgerChanged = false;

      for (const activity of activityList.value) {
        if (!activity.tagIds?.includes(tagId)) continue;
        const next = activity.tagIds.filter((id) => id !== tagId);
        activity.tagIds = next.length > 0 ? next : undefined;
        activity.lastModified = now;
        activity.synced = false;
        activitiesChanged = true;
      }

      for (const entry of ledgerList.value) {
        if (!entry.categoryTagIds?.includes(tagId)) continue;
        const next = entry.categoryTagIds.filter((id) => id !== tagId);
        entry.categoryTagIds = next.length > 0 ? next : undefined;
        entry.lastModified = now;
        entry.synced = false;
        ledgerChanged = true;
      }

      if (activitiesChanged) {
        saveActivities(activityList.value);
      }
      if (ledgerChanged) {
        saveLedgerEntries(ledgerList.value);
      }
      if (activitiesChanged || ledgerChanged) {
        scheduleDebouncedCloudUpload();
      }
    }

    /**
     * 切换 Activity 的标签
     */
    function toggleActivityTag(activityId: number, tagId: number): boolean {
      const activity = activityById.value.get(activityId);
      if (!activity) return false;

      const hasTag = activity.tagIds?.includes(tagId);

      if (hasTag) {
        removeTagFromActivity(activityId, tagId);
        return false;
      } else {
        addTagToActivity(activityId, tagId);
        return true;
      }
    }

    /**
     * 创建标签并添加到 Activity
     */

    function createAndAddTagToActivity(activityId: number, tagName: string, color?: string, backgroundColor?: string): Tag | null {
      const safeColor = color ?? "#000000";
      const safeBg = backgroundColor ?? "#eee";

      const tag = tagStore.addTag(tagName, safeColor, safeBg);
      if (!tag) return null;

      const ok = addTagToActivity(activityId, tag.id);
      if (!ok) {
        // 可选回滚：避免产生“孤儿标签”
        // tagStore.removeTag(tag.id);
        return null;
      }
      return tag;
    }

    /**
     * 获取 Activity 的所有标签
     */
    function getActivityTags(activityId: number): Tag[] {
      const activity = activityById.value.get(activityId);
      if (!activity?.tagIds) return [];
      return tagStore.getTagsByIds(activity.tagIds);
    }

    // ============ 7. 时间序列数据提取 ============
    const allDataPoints = computed((): DataPoint[] => {
      return [...collectPomodoroData(todoList.value), ...collectTaskRecordData(taskList.value)];
    });

    const dataByMetric = computed((): Map<MetricName, DataPoint[]> => {
      const grouped = new Map<MetricName, DataPoint[]>();

      allDataPoints.value.forEach((point) => {
        if (!grouped.has(point.metric)) {
          grouped.set(point.metric, []);
        }
        grouped.get(point.metric)!.push(point);
      });

      return grouped;
    });

    /**
     * 获取指定指标的聚合数据
     * @param metric 指标名称
     * @param timeGranularity 时间粒度（day/week/month）
     * @param aggregationType 聚合方式（sum/avg/count）
     */
    function getAggregatedData(
      metric: MetricName,
      timeGranularity: TimeGranularity = "day",
      aggregationType: AggregationType = "sum",
    ): Map<string, number> {
      const dataPoints = dataByMetric.value.get(metric) || [];
      return aggregateByTime(dataPoints, timeGranularity, aggregationType);
    }

    /**
     * 获取指定日期范围的数据
     */
    function getDataInRange(metric: MetricName, startTime: number, endTime: number): DataPoint[] {
      const dataPoints = dataByMetric.value.get(metric) || [];
      return dataPoints.filter((point) => point.timestamp >= startTime && point.timestamp <= endTime);
    }
    // ======================== 8. 监控 (Watches) ========================

    // 由 displayedTask 切到选择时不要再次 push，避免重复
    let selectionSyncedFromDisplayStore = false;
    watch(
      () => displayStore.displayedTaskId,
      (taskId: number | null, prevTaskId: number | null | undefined) => {
        selectionSyncedFromDisplayStore = true;
        if (taskId == null) {
          // 仅从「当前有展示 task」离开到空位时同步 planner；避免持久化恢复时空位盖掉已有 selectedTaskId
          if (prevTaskId != null && prevTaskId !== undefined) {
            selectedTaskId.value = null;
          }
          nextTick(() => {
            selectionSyncedFromDisplayStore = false;
          });
          return;
        }
        selectedTaskId.value = taskId;
        // 切换展示 task 时先清看板 activeId，否则旧行仍靠 activeId 高亮、新行靠 selectedActivityId，会双行选中
        activeId.value = null;
        const activityId = taskById.value.get(taskId)?.sourceId;
        if (activityId != null) {
          selectedActivityId.value = activityId;
          const todoId = todoByActivityId.value.get(activityId)?.id;
          if (todoId != null) {
            selectedRowId.value = todoId;
          } else {
            const scheduleId = scheduleByActivityId.value.get(activityId)?.id;
            if (scheduleId != null) selectedRowId.value = scheduleId;
            else selectedRowId.value = null;
          }
        } else {
          selectedActivityId.value = null;
          selectedRowId.value = null;
        }
        nextTick(() => {
          selectionSyncedFromDisplayStore = false;
        });
      },
    );
    // 点击 Planner 行时把该 task 推入展示历史；immediate 保证初始/恢复持久化后 displayStore 也能接到当前选中
    watch(
      selectedTaskId,
      (id, prevId) => {
        if (selectionSyncedFromDisplayStore) return;
        if (id == null) {
          // 首次 immediate 且 persist 里本就无 planner 选中时不强行改 Tracker 空位；有 task → 清空 时才落到空位
          if (prevId != null && prevId !== undefined) {
            displayStore.snapToEmptySlot();
          }
          return;
        }
        // day_energy 不进 Tracker 历史，避免露出隐藏桶
        if (isDayEnergyTask(taskById.value.get(id))) return;
        displayStore.pushTaskId(id);
      },
      { immediate: true },
    );

    watch(
      activityList,
      (newVal) => {
        // title / location / due*：以 activity 为准下推副本；status 不抄（勾选真相在 todo/schedule）
        // estPomo：todo 数组为源，这里只把 estPomoI（首槽）投影进去，不能反客为主
        let taskHeadingDirty = false;
        newVal.forEach((activity) => {
          const relatedSchedule = scheduleByActivityId.value.get(activity.id);
          if (relatedSchedule) {
            relatedSchedule.activityTitle = activity.title;
            relatedSchedule.activityDueRange = activity.dueRange ? [activity.dueRange[0], activity.dueRange[1]] : [null, "0"];
            relatedSchedule.location = activity.location || "";
            relatedSchedule.taskId = activity.taskId;
          }
          const relatedTodo = todoByActivityId.value.get(activity.id);
          if (relatedTodo) {
            relatedTodo.activityTitle = activity.title;
            if (activity.pomoType === "🍒") {
              relatedTodo.estPomo = [4];
            } else {
              if (!relatedTodo.estPomo || relatedTodo.estPomo.length === 0) {
                relatedTodo.estPomo = activity.estPomoI ? [parseInt(activity.estPomoI)] : [];
              }
              if (!activity.estPomoI) relatedTodo.estPomo = undefined;
              if (activity.estPomoI && relatedTodo.estPomo) {
                relatedTodo.estPomo[0] = parseInt(activity.estPomoI);
              }
            }
            relatedTodo.pomoType = activity.pomoType;
            if (activity.dueDate) relatedTodo.dueDate = activity.dueDate;
          }
          const relatedTask = taskByActivityId.value.get(activity.id);
          if (relatedTask && relatedTask.activityTitle !== activity.title) {
            const nextTitle = activity.title;
            // 副本还停在旧标题，说明这次是 activity.title 变了：# 行跟着改。描述里改过的标题不会走这里。
            if (
              !isDayEnergyTask(relatedTask) &&
              !isLifeRecordActivity(activity) &&
              !isLedgerDayStubActivity(activity) &&
              !isMonthReviewActivity(activity)
            ) {
              const prev = relatedTask.description ?? "";
              const nextDesc = replaceTaskHeadingFromActivity(prev, nextTitle);
              if (nextDesc !== prev) {
                relatedTask.description = nextDesc;
                taskHeadingDirty = true;
              }
            }
            relatedTask.activityTitle = nextTitle;
            relatedTask.synced = false;
            relatedTask.lastModified = Date.now();
          }
        });
        if (taskHeadingDirty) {
          saveActivities(activityList.value);
          saveTasks(taskList.value);
          scheduleDebouncedCloudUpload();
        }
      },
      { deep: true },
    );

    watch(
      () => activityList.value.map((a) => a.dueRange && a.dueRange[0]),
      () => {
        const now = Date.now();
        const today = new Date();
        const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
        const endOfDay = startOfDay + 24 * 60 * 60 * 1000 - 1;

        activityList.value.forEach((activity) => {
          if (!activity.dueRange || !activity.dueRange[0]) return;
          // 已取消或已完成：完成认下游 todo/schedule，避免复写 activity 被自动机冲掉后又脏数据
          if (activity.status === "cancelled") return;
          if (
            isActivityDone(activity, {
              getTodoByActivityId: (id) => todoByActivityId.value.get(id),
              getScheduleByActivityId: (id) => scheduleByActivityId.value.get(id),
            })
          ) {
            return;
          }
          const dueMs = typeof activity.dueRange[0] === "string" ? Date.parse(activity.dueRange[0]) : Number(activity.dueRange[0]);

          if (dueMs >= startOfDay && dueMs <= endOfDay) {
            activity.status = "ongoing";
          } else if (dueMs < now) {
            activity.status = "delayed";
          } else {
            activity.status = "";
          }
        });
      },
    );

    // ======================== 8. 暴露接口 ========================
    return {
      // 核心状态
      activityList,
      todoList,
      scheduleList,
      taskList,
      ledgerList,
      activeActivities,
      activeTodos,
      activeSchedules,
      activeTasks,

      // 索引
      activityById,
      todoById,
      scheduleById,
      taskById,
      _activityById,
      _todoById,
      _scheduleById,
      _taskById,
      _ledgerById,
      todoByActivityId,
      scheduleByActivityId,
      taskByActivityId, // 字段是sourceId 但是以后都只有 activityId
      childrenOfActivity,
      tasksBySource,

      tagList: tagStore.rawTags,
      tagById: tagStore.tagById,
      _tagById: tagStore._tagById,
      projectList: projectStore.rawProjects,
      projectById: projectStore.projectById,
      _projectById: projectStore._projectById,
      templateList: templateStore.rawTemplates,
      templateById: templateStore.templateById,
      _templateById: templateStore._templateById,

      // UI 状态
      activeId,
      selectedTaskId,
      displayedTaskId,
      selectedActivityId,
      selectedRowId,
      isSelectedRowDone,
      selectedRowHasParent,
      selectedDate,
      filterTagIds,
      filterStarredOnly,
      stateLogTagSlotIds,
      stateLogTagSlotChecks,

      // 派生UI状态
      selectedActivity,
      selectedTask,
      selectedTagIds,
      todosForCurrentViewWithTags,
      schedulesForCurrentViewWithTags,
      schedulesForAppDate,
      firstTaggedTaskIdForAppDate,
      todosForAppDate,
      schedulesForCurrentView,
      todosForCurrentViewWithTaskRecords,
      yearDayDots,

      dateService,

      // 方法
      saveAllDebounced,
      saveAllAfterSync,
      clearData,
      loadAllData,
      hasStarredTaskForActivity,
      cleanSelection,
      addActivity,
      ensureDayEnergyTask,
      openLifeRecord,
      ensureLifeRecordTaskForDay,
      ensureAllLifeRecordTasksForDay,
      removeLifeRecordAt,
      discardLifeRecordTask,
      setActiveId,
      setSelectedDate,
      setTaskStar,
      toggleTaskStar,
      updateActivityById,
      batchAssignActivityProjects,
      updateTodoById,
      updateTaskById,
      updateScheduleById,

      // Tag 相关操作
      addTagToActivity,
      removeTagFromActivity,
      setActivityTags,
      toggleActivityTag,
      createAndAddTagToActivity,
      getActivityTags,
      stripTagIdFromReferences,
      stripProjectIdFromReferences,

      // Tag filter (day/week/month)
      toggleFilterTagId,
      removeFilterTagId,
      clearFilterTags,
      toggleFilterStarred,
      clearActivityFilters,

      // Chart 相关
      allDataPoints,
      dataByMetric,
      getAggregatedData,
      getDataInRange,

      // 数据加载状态
      isDataLoaded,

      // 未同步数据汇总
      hasUnsyncedData,
      unsyncedDataSummary,
    };
  },
  {
    // ======================== 9. 精细化持久化配置（v3 语法） ========================
    persist: {
      key: "data-store-ui-state",
      pick: [
        "activeId",
        "selectedTaskId",
        "selectedActivityId",
        "selectedRowId",
        "selectedDate",
        "filterTagIds",
        "filterStarredOnly",
        "stateLogTagSlotIds",
        "stateLogTagSlotChecks",
      ],
    },
  },
);
