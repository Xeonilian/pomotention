// 点开项目：本月相关 Activity 明细
import type { Activity } from "@/core/types/Activity";
import type { Todo } from "@/core/types/Todo";
import type { Task } from "@/core/types/Task";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { getActivityPrimaryDueMs } from "@/core/activityQuadrant";
import { countCompletedPomos } from "@/services/timer/realPomoState";
import { getDateKey } from "@/core/utils";

export type ProjectMonthDetailRow = {
  id: string;
  activityId: number;
  /** 关联 Task；无则 null */
  taskId: number | null;
  sortAt: number;
  date: string;
  class: "T" | "S";
  title: string;
  pomo: number;
  energy: number;
  reward: number;
  interrupt: number;
};

function fmtDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function indexTodosByActivity(todos: readonly Todo[]): Map<number, Todo[]> {
  const map = new Map<number, Todo[]>();
  for (const t of todos) {
    if (t.deleted || t.activityId == null) continue;
    const list = map.get(t.activityId);
    if (list) list.push(t);
    else map.set(t.activityId, [t]);
  }
  return map;
}

function indexTasksByActivity(tasks: readonly Task[]): Map<number, Task[]> {
  const map = new Map<number, Task[]>();
  for (const t of tasks) {
    if (t.deleted || t.sourceId == null) continue;
    const list = map.get(t.sourceId);
    if (list) list.push(t);
    else map.set(t.sourceId, [t]);
  }
  return map;
}

function activityDayTs(a: Activity, todosByActivity: Map<number, Todo[]>): number | null {
  if (a.class === "S") return getActivityPrimaryDueMs(a);
  if (a.class !== "T") return getActivityPrimaryDueMs(a);
  const linked = todosByActivity.get(a.id);
  if (linked?.length) return linked[0]!.doneTime || linked[0]!.id;
  return getActivityPrimaryDueMs(a);
}

/** 本月该项目下的事情明细（日期 | T/S | 🍅⚡😀💭 | 标题） */
export function buildProjectMonthActivityDetail(input: {
  projectId: number;
  activities: readonly Activity[];
  todos: readonly Todo[];
  tasks: readonly Task[];
  range: DateRange;
}): ProjectMonthDetailRow[] {
  const { start, end } = getDateRangeBounds(input.range);
  const startIso = getDateKey(start);
  const endIso = getDateKey(end);

  const rows: ProjectMonthDetailRow[] = [];
  const todosByActivity = indexTodosByActivity(input.todos);
  const tasksByActivity = indexTasksByActivity(input.tasks);
  for (const a of input.activities) {
    if (a.deleted || a.projectId !== input.projectId) continue;
    const ts = activityDayTs(a, todosByActivity);
    if (ts == null) continue;
    const iso = getDateKey(ts);
    if (iso < startIso || iso > endIso) continue;

    let pomo = 0;
    for (const t of todosByActivity.get(a.id) ?? []) {
      if (t.pomoType !== "🍅") continue;
      pomo += countCompletedPomos(t);
    }

    const linked = tasksByActivity.get(a.id) ?? [];
    let energySum = 0;
    let energyN = 0;
    let rewardSum = 0;
    let rewardN = 0;
    let interrupt = 0;
    for (const task of linked) {
      for (const r of task.energyRecords ?? []) {
        energySum += r.value;
        energyN += 1;
      }
      for (const r of task.rewardRecords ?? []) {
        rewardSum += r.value;
        rewardN += 1;
      }
      // 内外打扰合计次数
      interrupt += task.interruptionRecords?.length ?? 0;
    }
    const energy = energyN > 0 ? energySum / energyN : 0;
    const reward = rewardN > 0 ? rewardSum / rewardN : 0;

    const taskId =
      (typeof a.taskId === "number" ? a.taskId : null) ??
      linked[0]?.id ??
      null;

    rows.push({
      id: `act-${a.id}`,
      activityId: a.id,
      taskId,
      sortAt: ts,
      date: fmtDate(ts),
      class: a.class === "S" ? "S" : "T",
      title: a.title?.trim() || "—",
      pomo,
      energy,
      reward,
      interrupt,
    });
  }

  rows.sort((a, b) => b.sortAt - a.sortAt);
  return rows;
}
