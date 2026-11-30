// ensureRepeatActivities.ts — 打开 App / 跨天时：给命中规则的 P 补一条当日根 Activity
// 幂等键 = projectId + 主到期日（collectDueRepeatInstances 判定）；不补历史漏日；不写 urgent tag
// （象限 urgent 由 ActivitySheet 的 syncQuadrantTagsFromPrimaryDue 渲染时统一补）

import type { Activity } from "@/core/types/Activity";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { getDayStartTimestamp, getDateKey } from "@/core/utils";
import { collectDueRepeatInstances } from "./repeatRule";

/** 返回补建条数；0 = 今日全部已到或无命中规则 */
export function ensureRepeatActivities(now: number = Date.now()): number {
  const dataStore = useDataStore();
  const projectStore = useProjectStore();
  const due = collectDueRepeatInstances(projectStore.allProjects, dataStore.activityList, getDateKey(now));
  if (!due.length) return 0;

  const dayStart = getDayStartTimestamp(now);
  const used = new Set(dataStore.activityList.map((a) => a.id));
  let nextId = now;
  const allocId = (): number => {
    while (used.has(nextId)) nextId++;
    const id = nextId;
    used.add(id);
    nextId++;
    return id;
  };

  const created: Activity[] = due.map((d) => ({
    id: allocId(),
    title: d.title,
    class: "T",
    parentId: null,
    projectId: d.projectId,
    status: "",
    pomoType: "🍅",
    dueDate: dayStart,
    synced: false,
    deleted: false,
    lastModified: now,
  }));

  // addActivity 自带 save + 调度上传；命中 P 数量小，逐条即可
  for (const a of created) dataStore.addActivity(a);
  return created.length;
}
