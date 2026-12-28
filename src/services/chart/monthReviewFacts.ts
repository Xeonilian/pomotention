import type { Activity } from "@/core/types/Activity";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import type { Project } from "@/core/types/Project";
import type { Task } from "@/core/types/Task";
import type { Todo } from "@/core/types/Todo";
import { getDateKey } from "@/core/utils";
import { getLifeRecordKind, normalizeEatCourse } from "@/core/lifeRecord";
import { METRICS } from "@/core/types/Metrics";
import { monthKeyFromTs } from "@/services/project/projectProgress";
import { collectPomodoroData, collectTaskRecordData } from "@/services/chart/chartDataService";
import { buildMonthLifeChartSeries } from "@/services/chart/monthLifeChartSeries";
import { computeReview, type MonthCheckinRow } from "@/services/chart/reviewStatsService";
import {
  aggregateLedger,
  formatLedgerMoney,
  type LedgerQueryParams,
} from "@/services/ledger/ledgerQueryService";

export type MonthReviewLedgerQuery = Omit<LedgerQueryParams, "rangeStart" | "rangeEnd" | "viewScale">;

export type MonthReviewBuildInput = {
  range: DateRange;
  activities: Activity[];
  todos: Todo[];
  tasks: Task[];
  projects: Project[];
  checkinRows: MonthCheckinRow[];
  activityById: Map<number, Activity>;
  drinkCupMl: number;
  ledger: MonthReviewLedgerQuery;
};

type MeanSd = { mean: number; sd: number; n: number };

function round1(n: number): string {
  return (Math.round(n * 10) / 10).toFixed(1);
}

function meanSd(values: number[]): MeanSd {
  const n = values.length;
  if (!n) return { mean: 0, sd: 0, n: 0 };
  const mean = values.reduce((s, v) => s + v, 0) / n;
  if (n === 1) return { mean, sd: 0, n };
  const varSum = values.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  return { mean, sd: Math.sqrt(varSum), n };
}

function fmtMeanSd(stat: MeanSd, unit = ""): string {
  return `${round1(stat.mean)}${unit} ± ${round1(stat.sd)}`;
}

function hourToHm(hour: number): string {
  const total = Math.round(hour * 60);
  const h = Math.floor(total / 60) % 24;
  const m = ((total % 60) + 60) % 60;
  return `${h < 10 ? `0${h}` : h}:${m < 10 ? `0${m}` : m}`;
}

function inRange(ts: number, start: number, end: number): boolean {
  return ts >= start && ts <= end;
}

function metricValues(tasks: Task[], metric: string, start: number, end: number): number[] {
  return collectTaskRecordData(tasks)
    .filter((p) => p.metric === metric && inRange(p.timestamp, start, end))
    .map((p) => p.value);
}

function positiveDays(values: number[]): number[] {
  return values.filter((v) => v > 0);
}

function recordedDayCount(values: number[]): number {
  return values.filter((v) => v > 0).length;
}

/** 吃饭：饱足>8 / 甜食 / 补剂 的天数 */
function eatDayStats(tasks: Task[], activityById: Map<number, Activity>, start: number, end: number) {
  const satietyDays = new Set<string>();
  const dessertDays = new Set<string>();
  const supplementDays = new Set<string>();
  let any = false;
  for (const task of tasks) {
    if (task.deleted) continue;
    const act = task.sourceId != null ? activityById.get(task.sourceId) : undefined;
    if (getLifeRecordKind(act) !== "eat") continue;
    for (const r of task.lifeRecords ?? []) {
      if (!inRange(r.recordedAt, start, end)) continue;
      any = true;
      const day = getDateKey(r.recordedAt);
      if ((r.satiety ?? 0) > 8) satietyDays.add(day);
      const course = normalizeEatCourse(r.eatCourse);
      if (course === "dessert") dessertDays.add(day);
      if (course === "supplement") supplementDays.add(day);
    }
  }
  return { any, satietyDays: satietyDays.size, dessertDays: dessertDays.size, supplementDays: supplementDays.size };
}

function gapTop(rows: MonthCheckinRow[], n = 3): MonthCheckinRow[] {
  return rows
    .filter((r) => r.kind === "cyclic" && r.expectedCount > r.doneCount)
    .sort((a, b) => b.expectedCount - b.doneCount - (a.expectedCount - a.doneCount) || a.title.localeCompare(b.title))
    .slice(0, n);
}

export function buildMonthReviewMarkdown(input: MonthReviewBuildInput): string {
  const { start, end } = getDateRangeBounds(input.range);
  const monthKey = monthKeyFromTs(start);
  const review = computeReview({
    activities: input.activities,
    todos: input.todos,
    tasks: input.tasks,
    projects: input.projects,
    range: input.range,
  });
  const energy = meanSd(metricValues(input.tasks, METRICS.ENERGY, start, end));
  const reward = meanSd(metricValues(input.tasks, METRICS.REWARD, start, end));
  const life = buildMonthLifeChartSeries({
    tasks: input.tasks,
    activityById: input.activityById,
    range: input.range,
    drinkCupMl: input.drinkCupMl,
  });
  const eat = eatDayStats(input.tasks, input.activityById, start, end);
  const ledger = aggregateLedger(
    { ...input.ledger, rangeStart: start, rangeEnd: end, viewScale: "month" },
    "amount",
  );

  const lines: string[] = [`## ${monthKey} 回顾`, "", "### 工作", ""];
  lines.push(`- 完成 ${review.overview.doneCount} / ${review.overview.totalCount}`);
  lines.push(`- 番茄 ${review.overview.pomoCount}`);
  if (energy.n) lines.push(`- 精力均 ${fmtMeanSd(energy)}`);
  if (reward.n) lines.push(`- 奖赏均 ${fmtMeanSd(reward)}`);
  lines.push(`- 打扰 ${review.overview.interruptionCount} 次`);

  const gaps = gapTop(input.checkinRows);
  if (gaps.length) {
    lines.push("", "### 项目缺口", "");
    for (const row of gaps) {
      lines.push(`- ${row.title} 实到 ${row.doneCount} / 应到 ${row.expectedCount}`);
    }
  }

  if (ledger.stats.entryCount > 0) {
    lines.push("", "### 账本", "");
    lines.push(`- 收入 ${formatLedgerMoney(ledger.stats.totalIncome)}`);
    lines.push(`- 支出 ${formatLedgerMoney(ledger.stats.totalExpense)}`);
    lines.push(`- 结余 ${formatLedgerMoney(ledger.stats.net)}`);
    lines.push(`- 笔数 ${ledger.stats.entryCount}`);
    const top = ledger.tableRows.filter((r) => r.direction === "expense").slice(0, 3);
    if (top.length) {
      lines.push("- 最大开支：");
      top.forEach((r, i) => {
        const label = r.memo?.trim() || r.categoryLabels[0] || r.sortTagLabel;
        lines.push(`  ${i + 1}. ${label} ${formatLedgerMoney(r.amount)}`);
      });
    }
  }

  const drinkDays = recordedDayCount(life.drinkMl);
  const sleepDays = recordedDayCount(life.sleepHours);
  const actDays = recordedDayCount(life.activityMinutes);
  const lifeLines: string[] = [];
  if (drinkDays) {
    lifeLines.push(
      `- 喝水：平均总量 ${fmtMeanSd(meanSd(positiveDays(life.drinkMl)), " ml")}；平均次数 ${fmtMeanSd(meanSd(positiveDays(life.drinkCount)))}；记录 ${drinkDays} 天`,
    );
  }
  if (sleepDays) {
    const hours = meanSd(positiveDays(life.sleepHours));
    const beds = meanSd(positiveDays(life.sleepBedHour));
    lifeLines.push(
      `- 睡觉：平均时长 ${fmtMeanSd(hours, " h")}；平均入睡 ${hourToHm(beds.mean)} ± ${round1(beds.sd)} h；记录 ${sleepDays} 天`,
    );
  }
  if (eat.any) {
    lifeLines.push(`- 吃饭：饱足超过 8 的 ${eat.satietyDays} 天；甜食 ${eat.dessertDays} 天；补剂 ${eat.supplementDays} 天`);
  }
  if (actDays) {
    const totalMin = life.activityMinutes.reduce((s, v) => s + v, 0);
    const totalCount = life.activityCount.reduce((s, v) => s + v, 0);
    lifeLines.push(`- 活动：总时长 ${totalMin} 分钟；总次数 ${totalCount}；记录 ${actDays} 天`);
  }
  if (lifeLines.length) {
    lines.push("", "### 生活", "", ...lifeLines);
  }

  lines.push("", "## 心得", "");
  return lines.join("\n");
}

export function buildMonthReviewJson(input: MonthReviewBuildInput, markdown: string): string {
  const { start, end } = getDateRangeBounds(input.range);
  const monthKey = monthKeyFromTs(start);
  const review = computeReview({
    activities: input.activities,
    todos: input.todos,
    tasks: input.tasks,
    projects: input.projects,
    range: input.range,
  });
  const life = buildMonthLifeChartSeries({
    tasks: input.tasks,
    activityById: input.activityById,
    range: input.range,
    drinkCupMl: input.drinkCupMl,
  });
  const ledger = aggregateLedger(
    { ...input.ledger, rangeStart: start, rangeEnd: end, viewScale: "month" },
    "amount",
  );
  const pomoDays = collectPomodoroData(input.todos).filter((p) => inRange(p.timestamp, start, end));

  return JSON.stringify(
    {
      meta: {
        app: "pomotention",
        kind: "month-review",
        month: monthKey,
        exportedAt: new Date().toISOString(),
      },
      overview: review.overview,
      projects: review.projects,
      checkin: input.checkinRows.map((r) => ({
        projectId: r.projectId,
        title: r.title,
        kind: r.kind,
        doneCount: r.doneCount,
        expectedCount: r.expectedCount,
        completionRate: r.completionRate,
      })),
      energy: meanSd(metricValues(input.tasks, METRICS.ENERGY, start, end)),
      reward: meanSd(metricValues(input.tasks, METRICS.REWARD, start, end)),
      pomodoroDays: pomoDays.map((p) => ({ at: p.timestamp, value: p.value })),
      life: {
        dates: life.dates,
        drinkMl: life.drinkMl,
        drinkCount: life.drinkCount,
        eatTotalCount: life.eatTotalCount,
        sleepHours: life.sleepHours,
        sleepBedHour: life.sleepBedHour,
        activityCount: life.activityCount,
        activityMinutes: life.activityMinutes,
        totals: life.totals,
        dayAverages: life.dayAverages,
        eatDays: eatDayStats(input.tasks, input.activityById, start, end),
      },
      ledger: {
        stats: ledger.stats,
        topExpenses: ledger.tableRows
          .filter((r) => r.direction === "expense")
          .slice(0, 3)
          .map((r) => ({ amount: r.amount, memo: r.memo ?? "", category: r.categoryLabels })),
      },
      markdown,
    },
    null,
    2,
  );
}

export function monthReviewJsonFilename(monthKey: string): string {
  return `pomotention-month-review-${monthKey}.json`;
}
