// ensureRepeatActivities.ts — 打开 App / 跨天 / 规则写回：给命中规则的 P 补当日根 Activity
// 幂等键 = projectId + 主到期日（含已删，当天删了不再补）；不补历史漏日；不写 urgent tag
// 纯本地补条（不在此拉/推云）。启动顺序由 App：先 syncAll 下完再调用本函数。
// 每条都挂 Task；S 再同步建 Schedule；T 的 Todo 仍靠 Convert

import type { Activity } from "@/core/types/Activity";
import type { Schedule } from "@/core/types/Schedule";
import type { Task } from "@/core/types/Task";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useTemplateStore } from "@/stores/useTemplateStore";
import { getDayStartTimestamp, getDateKey } from "@/core/utils";
import { handleAddActivity } from "@/services/activity/activityService";
import { taskService } from "@/services/task/taskService";
import { countedTitleForProject } from "@/services/project/titleSerial";
import {
  collectDueRepeatInstances,
  localDayTimeToTs,
  parseRepeatRule,
  repeatKindOf,
} from "./repeatRule";

/** 返回补建条数；0 = 今日全部已到或无命中规则 */
export function ensureRepeatActivities(now: number = Date.now()): number {
  const dataStore = useDataStore();
  const projectStore = useProjectStore();
  const templateStore = useTemplateStore();
  const todayIso = getDateKey(now);
  const due = collectDueRepeatInstances(projectStore.allProjects, dataStore.activityList, todayIso);
  if (!due.length) return 0;

  const dayStart = getDayStartTimestamp(now);
  const used = new Set<number>([
    ...dataStore.activityList.map((a) => a.id),
    ...dataStore.taskList.map((t) => t.id),
    ...dataStore.scheduleList.map((s) => s.id),
  ]);
  let nextId = now;
  const allocId = (): number => {
    while (used.has(nextId)) nextId++;
    const id = nextId;
    used.add(id);
    nextId++;
    return id;
  };

  const createdActs: Activity[] = [];
  const createdTasks: Task[] = [];
  const createdSchedules: Schedule[] = [];

  for (const d of due) {
    const p = projectStore.projectById.get(d.projectId);
    const rule = parseRepeatRule(p?.description);
    const kind = rule ? repeatKindOf(rule) : "T";
    // 同项目带序号最近 5 条则最大号 +1；本批已建条也算进去
    const title = countedTitleForProject(d.title, d.projectId, [...dataStore.activityList, ...createdActs]);
    const base = {
      id: allocId(),
      title,
      parentId: null as null,
      projectId: d.projectId,
      status: "" as const,
      synced: false,
      deleted: false,
      lastModified: now,
    };

    let activity: Activity;
    if (kind === "S") {
      // S 缺省：time=12:00、duration=30、location 可空；title = name 或缺 → P 标题
      activity = {
        ...base,
        class: "S",
        dueRange: [localDayTimeToTs(todayIso, rule?.time ?? "12:00"), rule?.durationMin?.trim() || "30"],
        location: rule?.location,
      };
    } else {
      activity = {
        ...base,
        class: "T",
        pomoType: "🍅",
        dueDate: dayStart,
        estPomoI: rule?.estPomoI,
      };
    }
    // Project 绑了智能 tag → 补条实例带上同 tag
    if (p?.tagId != null) activity.tagIds = [p.tagId];

    const task = taskService.createTaskFromActivity(activity.id, activity.title);
    task.id = allocId();
    // 绑了模板且还在：正文用模板；删了则保持默认 `# 标题`
    const tpl = rule?.templateId != null ? templateStore.findById(rule.templateId) : undefined;
    if (tpl?.content) task.description = tpl.content;
    activity.taskId = task.id;
    createdTasks.push(task);
    createdActs.push(activity);

    if (kind === "S") {
      const byId = new Map(dataStore.activityById);
      byId.set(activity.id, activity);
      const sch = handleAddActivity(createdSchedules, activity, { activityById: byId });
      if (sch) {
        sch.id = allocId();
        sch.taskId = task.id;
      }
    }
  }

  dataStore.activityList.push(...createdActs);
  dataStore.taskList.push(...createdTasks);
  if (createdSchedules.length) dataStore.scheduleList.push(...createdSchedules);
  // 立刻落盘；仅「规则自动补条」立刻上传（不拉云、不影响其它新建路径）
  dataStore.saveAllAfterSync();
  void import("@/services/sync")
    .then((m) => m.uploadAll())
    .catch((e) => console.warn("[ensureRepeat] 补条后上传跳过:", e));
  return createdActs.length;
}
