// 点开项目：本月相关 Activity 明细（n-data-table 用）
import type { Activity } from "@/core/types/Activity";
import type { Todo } from "@/core/types/Todo";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { getActivityPrimaryDueMs } from "@/core/activityQuadrant";
import { countCompletedPomos } from "@/services/timer/realPomoState";
import { getDateKey } from "@/core/utils";
import type { MetricDetailColumn, MetricDetailRow, MetricDetailTable } from "@/services/chart/monthMetricDetailRows";

const STATUS_LABEL: Record<string, string> = {
  "": "未设",
  delayed: "延期",
  ongoing: "进行中",
  cancelled: "已取消",
  done: "完成",
  suspended: "暂停",
};

function fmtDate(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function activityDayTs(a: Activity, todos: readonly Todo[]): number | null {
  if (a.class === "S") return getActivityPrimaryDueMs(a);
  if (a.class !== "T") return getActivityPrimaryDueMs(a);
  for (const t of todos) {
    if (t.deleted || t.activityId !== a.id) continue;
    return t.doneTime || t.id;
  }
  return getActivityPrimaryDueMs(a);
}

/** 本月该项目下的事情明细 */
export function buildProjectMonthActivityDetail(input: {
  projectId: number;
  activities: readonly Activity[];
  todos: readonly Todo[];
  range: DateRange;
}): MetricDetailTable {
  const { start, end } = getDateRangeBounds(input.range);
  const startIso = getDateKey(start);
  const endIso = getDateKey(end);

  const columns: MetricDetailColumn[] = [
    { key: "date", label: "日期" },
    { key: "class", label: "类型" },
    { key: "title", label: "标题" },
    { key: "status", label: "状态" },
    { key: "pomo", label: "🍅" },
  ];

  const rows: MetricDetailRow[] = [];
  for (const a of input.activities) {
    if (a.deleted || a.projectId !== input.projectId) continue;
    const ts = activityDayTs(a, input.todos);
    if (ts == null) continue;
    const iso = getDateKey(ts);
    if (iso < startIso || iso > endIso) continue;

    let pomo = 0;
    for (const t of input.todos) {
      if (t.deleted || t.activityId !== a.id || t.pomoType !== "🍅") continue;
      pomo += countCompletedPomos(t);
    }

    rows.push({
      id: `act-${a.id}`,
      sortAt: ts,
      cells: {
        date: fmtDate(ts),
        class: a.class === "S" ? "日程" : "待办",
        title: a.title?.trim() || "—",
        status: STATUS_LABEL[a.status ?? ""] ?? "未设",
        pomo: pomo > 0 ? String(pomo) : "—",
      },
    });
  }

  rows.sort((a, b) => b.sortAt - a.sortAt);
  return { kind: "pomodoro", columns, rows };
}
