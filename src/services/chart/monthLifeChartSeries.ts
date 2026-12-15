// 按月生成生活记录日序列（Chart 指标行用）
import type { Activity } from "@/core/types/Activity";
import type { Task, LifeRecord } from "@/core/types/Task";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { getDateKey } from "@/core/utils";
import { getLifeRecordKind, normalizeEatCourse, parseLifeRecordPlaceholder, type LifeRecordKind } from "@/core/lifeRecord";
import { resolveActivityTitle } from "@/services/activity/resolveActivityTitle";
import {
  clipDaySpans,
  longestSleepStartOnDay,
  mergeLifeRecordsById,
  sleepSpansOnStartDay,
} from "@/services/lifeRecord/monthLifeBars";

const DAY_MS = 86_400_000;

export interface MonthLifeChartSeries {
  dates: string[];
  drinkCount: number[];
  drinkMl: number[];
  /** 吃饭四类日次数（正餐 / 甜点 / 水果 / 补剂） */
  eatMealCount: number[];
  eatDessertCount: number[];
  eatAppleCount: number[];
  eatSupplementCount: number[];
  /** 四类合计（主数字均值用） */
  eatTotalCount: number[];
  /** 入睡时刻（当日小时，含小数；无则 0，图上靠 tooltip） */
  sleepBedHour: number[];
  /** 睡眠时长（小时） */
  sleepHours: number[];
  activityCount: number[];
  activityMinutes: number[];
  totals: {
    drinkMl: number;
    eatTotalCount: number;
    sleepHours: number;
    activityMinutes: number;
  };
  /** 仅统计当日值 > 0 的日均值（Chart 主数字） */
  dayAverages: {
    drinkMl: number;
    eatTotalCount: number;
    sleepHours: number;
    activityMinutes: number;
  };
}

function dayStartsInRange(range: DateRange): number[] {
  const { start, end } = getDateRangeBounds(range);
  const out: number[] = [];
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);
  while (cur.getTime() <= endDay.getTime()) {
    out.push(cur.getTime());
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function hourOf(ts: number): number {
  const d = new Date(ts);
  return d.getHours() + d.getMinutes() / 60;
}

type LifeRef = { activityId: number; taskId: number };

/**
 * 扫 task 建「日 → kind → 桶」索引（与 MonthPlanner 同口径）
 */
function indexLifeByDay(
  tasks: readonly Task[],
  activityById: Map<number, Activity>,
  rangeStart: number,
  rangeEnd: number,
): Map<number, Partial<Record<LifeRecordKind, LifeRef>>> {
  const map = new Map<number, Partial<Record<LifeRecordKind, LifeRef>>>();
  for (const task of tasks) {
    if (task.deleted) continue;
    const activity = activityById.get(task.sourceId);
    const parsed = parseLifeRecordPlaceholder(resolveActivityTitle(activity, task.activityTitle));
    const kind = parsed?.kind ?? getLifeRecordKind(activity);
    if (!kind) continue;
    const dayStart = parsed?.dayStart ?? (() => {
      const d = new Date(task.sourceId);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    })();
    // 睡眠可跨邻日，索引多留一天
    if (dayStart < rangeStart - DAY_MS || dayStart > rangeEnd) continue;
    let byKind = map.get(dayStart);
    if (!byKind) {
      byKind = {};
      map.set(dayStart, byKind);
    }
    if (byKind[kind]) continue;
    byKind[kind] = { activityId: task.sourceId, taskId: task.id };
  }
  return map;
}

function recordsOf(
  index: Map<number, Partial<Record<LifeRecordKind, LifeRef>>>,
  taskById: Map<number, Task>,
  kind: LifeRecordKind,
  dayTs: number,
): LifeRecord[] {
  const ref = index.get(dayTs)?.[kind];
  if (!ref) return [];
  return taskById.get(ref.taskId)?.lifeRecords ?? [];
}

export function buildMonthLifeChartSeries(input: {
  tasks: readonly Task[];
  activityById: Map<number, Activity>;
  range: DateRange;
  drinkCupMl: number;
  now?: number;
}): MonthLifeChartSeries {
  const now = input.now ?? Date.now();
  const { start, end } = getDateRangeBounds(input.range);
  const days = dayStartsInRange(input.range);
  const taskById = new Map(input.tasks.filter((t) => !t.deleted).map((t) => [t.id, t]));
  const index = indexLifeByDay(input.tasks, input.activityById, start, end);
  const cup = Math.max(0, input.drinkCupMl || 0);

  const dates: string[] = [];
  const drinkCount: number[] = [];
  const drinkMl: number[] = [];
  const eatMealCount: number[] = [];
  const eatDessertCount: number[] = [];
  const eatAppleCount: number[] = [];
  const eatSupplementCount: number[] = [];
  const eatTotalCount: number[] = [];
  const sleepBedHour: number[] = [];
  const sleepHours: number[] = [];
  const activityCount: number[] = [];
  const activityMinutes: number[] = [];

  for (const dayTs of days) {
    dates.push(getDateKey(dayTs));
    const dayEnd = dayTs + DAY_MS;

    const drinks = recordsOf(index, taskById, "drink", dayTs);
    drinkCount.push(drinks.length);
    drinkMl.push(
      drinks.reduce((sum, r) => {
        const n = Number(r.amountMl);
        return sum + (n > 0 ? n : cup);
      }, 0),
    );

    const eats = recordsOf(index, taskById, "eat", dayTs);
    let meal = 0;
    let dessert = 0;
    let apple = 0;
    let supplement = 0;
    for (const r of eats) {
      switch (normalizeEatCourse(r.eatCourse)) {
        case "dessert":
          dessert++;
          break;
        case "apple":
          apple++;
          break;
        case "supplement":
          supplement++;
          break;
        default:
          meal++;
      }
    }
    eatMealCount.push(meal);
    eatDessertCount.push(dessert);
    eatAppleCount.push(apple);
    eatSupplementCount.push(supplement);
    eatTotalCount.push(meal + dessert + apple + supplement);

    const sleepNearby = mergeLifeRecordsById(
      recordsOf(index, taskById, "sleep", dayTs - DAY_MS),
      recordsOf(index, taskById, "sleep", dayTs),
      recordsOf(index, taskById, "sleep", dayTs + DAY_MS),
    );
    const spans = sleepSpansOnStartDay(sleepNearby, dayTs, dayEnd, now);
    const sleepMs = spans.reduce((s, x) => s + x.ms, 0);
    sleepHours.push(sleepMs > 0 ? sleepMs / 3_600_000 : 0);
    const bedAt = longestSleepStartOnDay(sleepNearby, dayTs, dayEnd, now);
    sleepBedHour.push(bedAt != null ? hourOf(bedAt) : 0);

    const actSpans = clipDaySpans(recordsOf(index, taskById, "toilet", dayTs), dayTs, dayEnd, now);
    activityCount.push(actSpans.length);
    const actMs = actSpans.reduce((s, x) => s + x.ms, 0);
    activityMinutes.push(actMs <= 0 ? 0 : Math.max(1, Math.round(actMs / 60_000)));
  }

  const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
  /** 有数据日均值：只对当日值 > 0 的日期求平均 */
  const avgPositive = (arr: number[]) => {
    let s = 0;
    let n = 0;
    for (const v of arr) {
      if (v > 0) {
        s += v;
        n++;
      }
    }
    return n ? s / n : 0;
  };

  return {
    dates,
    drinkCount,
    drinkMl,
    eatMealCount,
    eatDessertCount,
    eatAppleCount,
    eatSupplementCount,
    eatTotalCount,
    sleepBedHour,
    sleepHours,
    activityCount,
    activityMinutes,
    totals: {
      drinkMl: sum(drinkMl),
      eatTotalCount: sum(eatTotalCount),
      sleepHours: sum(sleepHours),
      activityMinutes: sum(activityMinutes),
    },
    dayAverages: {
      drinkMl: avgPositive(drinkMl),
      eatTotalCount: avgPositive(eatTotalCount),
      sleepHours: avgPositive(sleepHours),
      activityMinutes: avgPositive(activityMinutes),
    },
  };
}
