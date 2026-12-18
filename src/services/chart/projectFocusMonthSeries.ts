// 点开项目：专注趋势按 projectId 过滤（不藏行，无数据则全 0）
import type { Activity } from "@/core/types/Activity";
import type { Todo } from "@/core/types/Todo";
import type { Task } from "@/core/types/Task";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { collectPomodoroData, collectTaskRecordData, aggregateByTime } from "@/services/chart/chartDataService";
import { buildMonthInterruptChartSeries } from "@/services/chart/monthInterruptChartSeries";
import { METRICS } from "@/core/types/Metrics";
import { getDateKey } from "@/core/utils";
import { monthAvgOfDays, monthSum } from "@/services/chart/monthMetricStats";

function dayKeysInRange(range: DateRange): string[] {
  const { start, end } = getDateRangeBounds(range);
  const out: string[] = [];
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);
  while (cur.getTime() <= endDay.getTime()) {
    out.push(getDateKey(cur.getTime()));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function activityIdsForProject(activities: readonly Activity[], projectId: number): Set<number> {
  const set = new Set<number>();
  for (const a of activities) {
    if (!a.deleted && a.projectId === projectId) set.add(a.id);
  }
  return set;
}

function mapToDayArray(dayMap: Map<string, number>, dates: string[]): number[] {
  return dates.map((d) => dayMap.get(d) ?? 0);
}

export type ProjectFocusMonthSeries = {
  pomoPrimary: string;
  pomoData: number[];
  rewardPrimary: string;
  rewardData: number[];
  energyPrimary: string;
  energyData: number[];
  interruptPrimary: string;
  interruptInternal: number[];
  interruptExternal: number[];
  interruptMinutes: number[];
};

/** 仅计入挂在该项目 Activity 下的 Todo / Task */
export function buildProjectFocusMonthSeries(input: {
  projectId: number;
  activities: readonly Activity[];
  todos: readonly Todo[];
  tasks: readonly Task[];
  range: DateRange;
}): ProjectFocusMonthSeries {
  const ids = activityIdsForProject(input.activities, input.projectId);
  const dates = dayKeysInRange(input.range);

  const todos = input.todos.filter((t) => !t.deleted && ids.has(t.activityId));
  const tasks = input.tasks.filter((t) => !t.deleted && ids.has(t.sourceId));

  const pomoPoints = collectPomodoroData(todos);
  const pomoDay = aggregateByTime(pomoPoints, "day", "sum");
  const pomoMonth = monthSum(pomoDay, input.range);
  const pomoLife = [...pomoDay.values()].reduce((s, v) => s + v, 0);

  const taskPoints = collectTaskRecordData(tasks);
  const rewardDay = aggregateByTime(
    taskPoints.filter((p) => p.metric === METRICS.REWARD),
    "day",
    "avg",
  );
  const energyDay = aggregateByTime(
    taskPoints.filter((p) => p.metric === METRICS.ENERGY),
    "day",
    "avg",
  );

  const interrupt = buildMonthInterruptChartSeries(tasks, input.range);

  return {
    pomoPrimary: `${pomoMonth}/${pomoLife}`,
    pomoData: mapToDayArray(pomoDay, dates),
    rewardPrimary: monthAvgOfDays(rewardDay, input.range).toFixed(1),
    rewardData: mapToDayArray(rewardDay, dates),
    energyPrimary: monthAvgOfDays(energyDay, input.range).toFixed(1),
    energyData: mapToDayArray(energyDay, dates),
    interruptPrimary: interrupt.dayAverageCount.toFixed(1),
    interruptInternal: interrupt.internalCount,
    interruptExternal: interrupt.externalCount,
    interruptMinutes: interrupt.durationMinutes,
  };
}
