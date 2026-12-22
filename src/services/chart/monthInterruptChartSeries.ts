// 按月生成内外打扰日序列（Chart 指标行用；时长只计已有 durationMinutes）
import type { Task } from "@/core/types/Task";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { getDateKey } from "@/core/utils";

export interface MonthInterruptChartSeries {
  dates: string[];
  internalCount: number[];
  externalCount: number[];
  /** 当日已填时长合计（分钟）；缺字段不补 */
  durationMinutes: number[];
  /** 有打扰日的 (内+外) 次数均值 */
  dayAverageCount: number;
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

function recordDayKey(recordedAt: number | undefined, id: number): string {
  const ts = typeof recordedAt === "number" && Number.isFinite(recordedAt) ? recordedAt : id;
  return getDateKey(ts);
}

export function buildMonthInterruptChartSeries(tasks: readonly Task[], range: DateRange): MonthInterruptChartSeries {
  const days = dayStartsInRange(range);
  const dates = days.map((t) => getDateKey(t));
  const startKey = dates[0] ?? "";
  const endKey = dates[dates.length - 1] ?? "";

  const byDay = new Map<string, { internal: number; external: number; minutes: number }>();
  for (const d of dates) byDay.set(d, { internal: 0, external: 0, minutes: 0 });

  for (const task of tasks) {
    for (const record of task.interruptionRecords ?? []) {
      const key = recordDayKey(record.recordedAt, record.id);
      if (key < startKey || key > endKey) continue;
      const bucket = byDay.get(key);
      if (!bucket) continue;
      if (record.interruptionType === "E") bucket.external += 1;
      else bucket.internal += 1;
      // 缺 durationMinutes 不作图补写
      if (typeof record.durationMinutes === "number" && record.durationMinutes > 0) {
        bucket.minutes += record.durationMinutes;
      }
    }
  }

  const internalCount: number[] = [];
  const externalCount: number[] = [];
  const durationMinutes: number[] = [];
  let countSum = 0;
  let daysWithInterrupt = 0;

  for (const d of dates) {
    const b = byDay.get(d)!;
    internalCount.push(b.internal);
    externalCount.push(b.external);
    durationMinutes.push(b.minutes);
    const total = b.internal + b.external;
    if (total > 0) {
      countSum += total;
      daysWithInterrupt += 1;
    }
  }

  return {
    dates,
    internalCount,
    externalCount,
    durationMinutes,
    dayAverageCount: daysWithInterrupt ? countSum / daysWithInterrupt : 0,
  };
}
