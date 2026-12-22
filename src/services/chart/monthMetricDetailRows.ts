// 按月拉取指标明细行（Chart 展开复盘表用；尽量还原当时信息）
import type { Activity } from "@/core/types/Activity";
import type { Todo } from "@/core/types/Todo";
import type { Task } from "@/core/types/Task";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { countCompletedPomos } from "@/services/timer/realPomoState";
import {
  drinkKindLabel,
  drinkKindOf,
  eatCourseLabel,
  getLifeRecordKind,
  parseLifeRecordPlaceholder,
} from "@/core/lifeRecord";
export type ChartMetricDetailKind =
  | "pomodoro"
  | "interrupt"
  | "energy"
  | "reward"
  | "drink"
  | "eat"
  | "sleep"
  | "activity";

export type MetricDetailColumn = { key: string; label: string };

export type MetricDetailRow = {
  id: string;
  /** 排序用 */
  sortAt: number;
  cells: Record<string, string>;
};

export type MetricDetailTable = {
  kind: ChartMetricDetailKind;
  columns: MetricDetailColumn[];
  rows: MetricDetailRow[];
};

function recordTs(recordedAt: number | undefined, id: number): number {
  return typeof recordedAt === "number" && Number.isFinite(recordedAt) ? recordedAt : id;
}

function inRange(ts: number, start: number, end: number): boolean {
  return ts >= start && ts <= end;
}

function fmtDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmtHm(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function dash(v: string | number | null | undefined): string {
  if (v == null || v === "") return "—";
  return String(v);
}

function taskContext(task: Task): { activity: string; project: string } {
  return {
    activity: task.activityTitle?.trim() || "—",
    project: task.projectName?.trim() || "—",
  };
}

export function buildMonthMetricDetailTable(input: {
  kind: ChartMetricDetailKind;
  range: DateRange;
  todos: readonly Todo[];
  tasks: readonly Task[];
  activityById: Map<number, Activity>;
}): MetricDetailTable {
  const { start, end } = getDateRangeBounds(input.range);
  const kind = input.kind;

  if (kind === "pomodoro") {
    const columns: MetricDetailColumn[] = [
      { key: "date", label: "日期" },
      { key: "time", label: "时间" },
      { key: "title", label: "任务" },
      { key: "project", label: "项目" },
      { key: "count", label: "🍅" },
      { key: "est", label: "估计" },
    ];
    const rows: MetricDetailRow[] = [];
    for (const todo of input.todos) {
      if (todo.deleted || todo.pomoType !== "🍅") continue;
      const completed = countCompletedPomos(todo);
      if (completed <= 0) continue;
      const when = todo.doneTime || todo.id;
      if (!inRange(when, start, end)) continue;
      const est = (todo.estPomo ?? []).reduce((a, b) => a + (Number(b) || 0), 0);
      rows.push({
        id: `pomo-${todo.id}`,
        sortAt: when,
        cells: {
          date: fmtDate(when),
          time: fmtHm(when),
          title: dash(todo.activityTitle),
          project: dash(todo.projectName),
          count: String(completed),
          est: est > 0 ? String(est) : "—",
        },
      });
    }
    rows.sort((a, b) => b.sortAt - a.sortAt);
    return { kind, columns, rows };
  }

  if (kind === "interrupt") {
    const columns: MetricDetailColumn[] = [
      { key: "date", label: "日期" },
      { key: "time", label: "时间" },
      { key: "type", label: "类型" },
      { key: "mins", label: "分钟" },
      { key: "what", label: "内容" },
      { key: "activity", label: "当时任务" },
      { key: "project", label: "项目" },
      { key: "src", label: "来源" },
    ];
    const rows: MetricDetailRow[] = [];
    for (const task of input.tasks) {
      const ctx = taskContext(task);
      for (const r of task.interruptionRecords ?? []) {
        const ts = recordTs(r.recordedAt, r.id);
        if (!inRange(ts, start, end)) continue;
        rows.push({
          id: `ir-${task.id}-${r.id}`,
          sortAt: ts,
          cells: {
            date: fmtDate(ts),
            time: fmtHm(ts),
            type: r.interruptionType === "E" ? "外部" : "内部",
            mins: typeof r.durationMinutes === "number" && r.durationMinutes > 0 ? String(r.durationMinutes) : "—",
            what: dash(r.description),
            activity: ctx.activity,
            project: ctx.project,
            src: r.activityType === "T" ? "Todo" : r.activityType === "S" ? "日程" : "—",
          },
        });
      }
    }
    rows.sort((a, b) => b.sortAt - a.sortAt);
    return { kind, columns, rows };
  }

  if (kind === "energy" || kind === "reward") {
    const label = kind === "energy" ? "精力" : "愉悦";
    const columns: MetricDetailColumn[] = [
      { key: "date", label: "日期" },
      { key: "time", label: "时间" },
      { key: "value", label: label },
      { key: "note", label: "备注" },
      { key: "activity", label: "当时任务" },
      { key: "project", label: "项目" },
    ];
    const rows: MetricDetailRow[] = [];
    for (const task of input.tasks) {
      const ctx = taskContext(task);
      const list = kind === "energy" ? task.energyRecords : task.rewardRecords;
      for (const r of list ?? []) {
        const ts = recordTs(r.recordedAt, r.id);
        if (!inRange(ts, start, end)) continue;
        rows.push({
          id: `${kind}-${task.id}-${r.id}`,
          sortAt: ts,
          cells: {
            date: fmtDate(ts),
            time: fmtHm(ts),
            value: String(r.value),
            note: dash(r.description),
            activity: ctx.activity,
            project: ctx.project,
          },
        });
      }
    }
    rows.sort((a, b) => b.sortAt - a.sortAt);
    return { kind, columns, rows };
  }

  // 生活四类：不加当时任务/项目
  const lifeKind = kind === "activity" ? "toilet" : kind;
  const columnsByLife: Record<string, MetricDetailColumn[]> = {
    drink: [
      { key: "date", label: "日期" },
      { key: "time", label: "时间" },
      { key: "kind", label: "种类" },
      { key: "ml", label: "ml" },
      { key: "note", label: "备注" },
    ],
    eat: [
      { key: "date", label: "日期" },
      { key: "time", label: "时间" },
      { key: "course", label: "餐型" },
      { key: "hunger", label: "饿" },
      { key: "satiety", label: "饱" },
      { key: "note", label: "备注" },
    ],
    sleep: [
      { key: "date", label: "日期" },
      { key: "startTime", label: "入睡" },
      { key: "endTime", label: "醒来" },
      { key: "hours", label: "时长h" },
      { key: "energy", label: "醒来精力" },
      { key: "note", label: "备注" },
    ],
    toilet: [
      { key: "date", label: "日期" },
      { key: "startTime", label: "开始" },
      { key: "endTime", label: "结束" },
      { key: "mins", label: "分钟" },
      { key: "energy", label: "精力" },
      { key: "note", label: "备注" },
    ],
  };

  const columns = columnsByLife[lifeKind] ?? [];
  const rows: MetricDetailRow[] = [];

  for (const task of input.tasks) {
    const activity = input.activityById.get(task.sourceId);
    const kindFromAct = getLifeRecordKind(activity) ?? parseLifeRecordPlaceholder(task.activityTitle)?.kind ?? null;
    if (kindFromAct !== lifeKind) continue;

    for (const r of task.lifeRecords ?? []) {
      const ts = r.recordedAt;
      if (!Number.isFinite(ts) || !inRange(ts, start, end)) continue;

      if (lifeKind === "drink") {
        rows.push({
          id: `drink-${task.id}-${r.id}`,
          sortAt: ts,
          cells: {
            date: fmtDate(ts),
            time: fmtHm(ts),
            kind: drinkKindLabel(drinkKindOf(r)),
            ml: typeof r.amountMl === "number" ? String(r.amountMl) : "—",
            note: dash(r.description),
          },
        });
      } else if (lifeKind === "eat") {
        rows.push({
          id: `eat-${task.id}-${r.id}`,
          sortAt: ts,
          cells: {
            date: fmtDate(ts),
            time: fmtHm(ts),
            course: eatCourseLabel(r.eatCourse),
            hunger: r.hunger != null ? String(r.hunger) : "—",
            satiety: r.satiety != null ? String(r.satiety) : "—",
            note: dash(r.description),
          },
        });
      } else if (lifeKind === "sleep") {
        const endAt = typeof r.endAt === "number" ? r.endAt : null;
        const hours = endAt != null && endAt > ts ? ((endAt - ts) / 3_600_000).toFixed(1) : "—";
        rows.push({
          id: `sleep-${task.id}-${r.id}`,
          sortAt: ts,
          cells: {
            date: fmtDate(ts),
            startTime: fmtHm(ts),
            endTime: endAt != null ? fmtHm(endAt) : "—",
            hours,
            energy: r.energy != null ? String(r.energy) : "—",
            note: dash(r.description),
          },
        });
      } else {
        const endAt = typeof r.endAt === "number" ? r.endAt : null;
        const mins = endAt != null && endAt > ts ? String(Math.max(1, Math.round((endAt - ts) / 60_000))) : "—";
        rows.push({
          id: `act-${task.id}-${r.id}`,
          sortAt: ts,
          cells: {
            date: fmtDate(ts),
            startTime: fmtHm(ts),
            endTime: endAt != null ? fmtHm(endAt) : "—",
            mins,
            energy: r.energy != null ? String(r.energy) : "—",
            note: dash(r.description),
          },
        });
      }
    }
  }

  rows.sort((a, b) => b.sortAt - a.sortAt);
  return { kind, columns, rows };
}
