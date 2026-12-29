// ensureRepeatActivities.ts — 打开 App / 跨天 / 规则写回：给命中规则的 P 补当日根 Activity
// 幂等键 = projectId + 主到期日（含已删，当天删了不再补）；不补历史漏日；不写 urgent tag
// ensureRepeatActivities 只看本机列表。已登录时跨天 / 写规则走 AfterPull：先下再补。
// 每条都挂 Task；S 再同步建 Schedule；T 的 Todo 仍靠 Convert
// Activity/Task/Schedule 用项目+到期日的稳定组号，双机同号才能合成一条

import type { Activity } from "@/core/types/Activity";
import type { Schedule } from "@/core/types/Schedule";
import type { Task } from "@/core/types/Task";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useTemplateStore } from "@/stores/useTemplateStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useSyncStore } from "@/stores/useSyncStore";
import { getDayStartTimestamp, getDateKey } from "@/core/utils";
import { pickRepeatStableIds } from "@/core/repeatStableId";
import { handleAddActivity } from "@/services/activity/activityService";
import { taskService } from "@/services/task/taskService";
import { countedTitleForProject } from "@/services/project/titleSerial";
import {
  collectDueRepeatInstances,
  localDayTimeToTs,
  parseRepeatRule,
  repeatKindOf,
} from "./repeatRule";

const PULL_WAIT_MS = 20_000;
const PULL_POLL_MS = 50;

function canPullCloudBeforeEnsure(): boolean {
  const settingStore = useSettingStore();
  const syncStore = useSyncStore();
  if (settingStore.settings.localOnlyMode) return false;
  if (!settingStore.settings.autoSupabaseSync) return false;
  if (!syncStore.isLoggedIn || !syncStore.syncInitialized) return false;
  return true;
}

async function waitUntilSyncIdle(timeoutMs: number): Promise<void> {
  const syncStore = useSyncStore();
  const started = Date.now();
  while (syncStore.isSyncing || syncStore.bootSyncPending) {
    if (Date.now() - started >= timeoutMs) return;
    await new Promise((r) => setTimeout(r, PULL_POLL_MS));
  }
}

/** 已登录则等当前同步结束再增量下载；失败/超时仍返回，由调用方本地补条 */
async function pullCloudBeforeEnsure(): Promise<void> {
  if (!canPullCloudBeforeEnsure()) return;
  try {
    await waitUntilSyncIdle(PULL_WAIT_MS);
    const syncStore = useSyncStore();
    const { downloadAllWithDiagnostics } = await import("@/services/sync");
    let result = await downloadAllWithDiagnostics(syncStore.lastSyncTimestamp);
    if (result.skipped) {
      await waitUntilSyncIdle(PULL_WAIT_MS);
      result = await downloadAllWithDiagnostics(syncStore.lastSyncTimestamp);
    }
  } catch (e) {
    console.warn("[ensureRepeat] 补条前拉取跳过:", e);
  }
}

/** 已登录先拉云端再补当日；离线 / 仅本地直接本地补 */
export async function ensureRepeatActivitiesAfterPull(now: number = Date.now()): Promise<number> {
  await pullCloudBeforeEnsure();
  return ensureRepeatActivities(now);
}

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
  // 含已删项目：开关/删除不改其它项目组号
  const projectIds = projectStore.rawProjects.map((p) => p.id);
  let nextId = now;
  const allocFallbackId = (): number => {
    while (used.has(nextId)) nextId++;
    const id = nextId;
    used.add(id);
    nextId++;
    return id;
  };
  const takeIds = (projectId: number): { activityId: number; taskId: number; scheduleId: number } => {
    const stable = pickRepeatStableIds(dayStart, projectId, projectIds, used);
    if (stable) {
      used.add(stable.activityId);
      used.add(stable.taskId);
      used.add(stable.scheduleId);
      return stable;
    }
    return {
      activityId: allocFallbackId(),
      taskId: allocFallbackId(),
      scheduleId: allocFallbackId(),
    };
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
    const ids = takeIds(d.projectId);
    const base = {
      id: ids.activityId,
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
    task.id = ids.taskId;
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
        sch.id = ids.scheduleId;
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
