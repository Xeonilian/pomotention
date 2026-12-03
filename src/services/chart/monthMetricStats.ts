import type { DateString } from "@/core/types/Chart";
import { getDateRangeBounds, type DateRange } from "@/core/types/ChartConfig";
import { getDateKey } from "@/core/utils";

/**
 * 当月日历天数（含月初到月末全部日）
 */
export function calendarDaysInRange(range: DateRange): number {
  const { start, end } = getDateRangeBounds(range);
  const startDay = new Date(start);
  startDay.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);
  return Math.round((endDay.getTime() - startDay.getTime()) / 86_400_000) + 1;
}

/**
 * 从日聚合 Map 中取出落在 dateRange 内的值（按日 key）
 */
export function valuesInMonth(data: Map<DateString, number>, range: DateRange): number[] {
  const { start, end } = getDateRangeBounds(range);
  const startKey = getDateKey(start);
  const endKey = getDateKey(end);
  const values: number[] = [];

  for (const [key, value] of data) {
    if (key >= startKey && key <= endKey) {
      values.push(value);
    }
  }
  return values;
}

/** 计数类：月总 */
export function monthSum(data: Map<DateString, number>, range: DateRange): number {
  return valuesInMonth(data, range).reduce((sum, v) => sum + v, 0);
}

/**
 * 均值类：当月有记录日的日值再平均；无记录返回 0
 */
export function monthAvgOfDays(data: Map<DateString, number>, range: DateRange): number {
  const values = valuesInMonth(data, range);
  if (values.length === 0) return 0;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

/**
 * 计数类日均：月总 / 当月日历天数
 */
export function monthDailyAvg(data: Map<DateString, number>, range: DateRange): number {
  const days = calendarDaysInRange(range);
  if (days <= 0) return 0;
  return monthSum(data, range) / days;
}

/** 全库日值求和（生涯总） */
export function lifetimeSum(data: Map<DateString, number>): number {
  return Array.from(data.values()).reduce((sum, v) => sum + v, 0);
}
