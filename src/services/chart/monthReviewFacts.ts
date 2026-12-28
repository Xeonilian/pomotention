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
import { buildProjectMonthActivityDetail, type ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";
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

function scoreText(n: number): string {
  return Number.isInteger(n) ? String(n) : round1(n);
}

function pickTaskByScore(
  rows: ProjectMonthDetailRow[],
  key: "energy" | "reward",
  dir: "high" | "low",
): ProjectMonthDetailRow | null {
  const scored = rows.filter((r) => r[key] > 0);
  if (!scored.length) return null;
  scored.sort((a, b) => {
    const d = dir === "high" ? b[key] - a[key] : a[key] - b[key];
    return d || a.title.localeCompare(b.title);
  });
  return scored[0] ?? null;
}

function interruptLabel(description: string | undefined): string {
  const text = description?.trim();
  return text ? `「${text}」` : "";
}

/** 上榜项目一行：任务/番茄/进展 + 有数据才写的精力奖赏打扰 */
function projectReviewLine(row: MonthCheckinRow, input: MonthReviewBuildInput): string {
  const details = buildProjectMonthActivityDetail({
    projectId: row.projectId,
    activities: input.activities,
    todos: input.todos,
    tasks: input.tasks,
    range: input.range,
  });
  const pomo = details.reduce((s, r) => s + r.pomo, 0);
  const head = [`任务 ${details.length} 条`, `番茄 ${pomo}`];
  if (row.completionRate != null) head.push(`完成 ${Math.round(row.completionRate * 100)}%`);

  const extras: string[] = [];
  const energyHigh = pickTaskByScore(details, "energy", "high");
  const energyLow = pickTaskByScore(details, "energy", "low");
  const rewardHigh = pickTaskByScore(details, "reward", "high");
  const rewardLow = pickTaskByScore(details, "reward", "low");
  if (energyHigh) extras.push(`最高精力「${energyHigh.title}」${scoreText(energyHigh.energy)}`);
  if (energyLow) extras.push(`最低精力「${energyLow.title}」${scoreText(energyLow.energy)}`);
  if (rewardHigh) extras.push(`最高奖赏「${rewardHigh.title}」${scoreText(rewardHigh.reward)}`);
  if (rewardLow) extras.push(`最低奖赏「${rewardLow.title}」${scoreText(rewardLow.reward)}`);

  const activityIds = new Set(details.map((d) => d.activityId));
  const taskIds = new Set(details.map((d) => d.taskId).filter((id): id is number => id != null));
  let interruptCount = 0;
  let longestI: { description: string; minutes: number } | null = null;
  let longestE: { description: string; minutes: number } | null = null;
  for (const task of input.tasks) {
    if (task.deleted) continue;
    const linked = taskIds.has(task.id) || (task.sourceId != null && activityIds.has(task.sourceId));
    if (!linked) continue;
    for (const rec of task.interruptionRecords ?? []) {
      interruptCount += 1;
      const minutes = rec.durationMinutes;
      if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) continue;
      const slot = rec.interruptionType === "E" ? longestE : longestI;
      if (!slot || minutes > slot.minutes) {
        const next = { description: rec.description, minutes };
        if (rec.interruptionType === "E") longestE = next;
        else longestI = next;
      }
    }
  }
  extras.push(`打扰 ${interruptCount} 次`);
  if (longestI) extras.push(`最长内部打扰${interruptLabel(longestI.description)} ${longestI.minutes} 分钟`);
  if (longestE) extras.push(`最长外部打扰${interruptLabel(longestE.description)} ${longestE.minutes} 分钟`);

  const tail = extras.length ? extras.join("，") + "。" : "";
  return `- **${row.title}**：${head.join("，")}。${tail}`;
}

const NEXT_MONTH_PLAN_ITEM = "- **==下月优化计划==**：";

export function buildMonthReviewMarkdown(input: MonthReviewBuildInput): string {
  const { start, end } = getDateRangeBounds(input.range);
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

  const lines: string[] = ["## 项目执行", ""];
  if (input.checkinRows.length) {
    input.checkinRows.forEach((row) => {
      lines.push(projectReviewLine(row, input));
    });
  }
  lines.push(NEXT_MONTH_PLAN_ITEM);

  if (ledger.stats.entryCount > 0) {
    const bits = [
      `收入 ${formatLedgerMoney(ledger.stats.totalIncome)}`,
      `支出 ${formatLedgerMoney(ledger.stats.totalExpense)}`,
      `结余 ${formatLedgerMoney(ledger.stats.net)}`,
      `共 ${ledger.stats.entryCount} 笔`,
    ];
    lines.push("", "## 收支", "", `- **概况**：${bits.join("，")}。`);
    const top = ledger.tableRows.filter((r) => r.direction === "expense").slice(0, 3);
    if (top.length) {
      const tops = top.map((r, i) => {
        const label = r.memo?.trim() || r.categoryLabels[0] || r.sortTagLabel;
        return `（${i + 1}）${label} ${formatLedgerMoney(r.amount)}`;
      });
      lines.push(`- **最大 3 笔**：${tops.join("；")}。`);
    }
    lines.push(NEXT_MONTH_PLAN_ITEM);
  }

  const drinkDays = recordedDayCount(life.drinkMl);
  const sleepDays = recordedDayCount(life.sleepHours);
  const actDays = recordedDayCount(life.activityMinutes);
  const lifeLines: string[] = [];
  if (drinkDays) {
    lifeLines.push(
      `- **喝水**：平均总量 ${fmtMeanSd(meanSd(positiveDays(life.drinkMl)), " ml")}；平均次数 ${fmtMeanSd(meanSd(positiveDays(life.drinkCount)))}；记录 ${drinkDays} 天`,
    );
  }
  if (sleepDays) {
    const hours = meanSd(positiveDays(life.sleepHours));
    const beds = meanSd(positiveDays(life.sleepBedHour));
    lifeLines.push(
      `- **睡觉**：平均时长 ${fmtMeanSd(hours, " h")}；平均入睡 ${hourToHm(beds.mean)} ± ${round1(beds.sd)} h；记录 ${sleepDays} 天`,
    );
  }
  if (eat.any) {
    lifeLines.push(`- **吃饭**：饱足超过 8 的 ${eat.satietyDays} 天；甜食 ${eat.dessertDays} 天；补剂 ${eat.supplementDays} 天`);
  }
  if (actDays) {
    const totalMin = life.activityMinutes.reduce((s, v) => s + v, 0);
    const totalCount = life.activityCount.reduce((s, v) => s + v, 0);
    lifeLines.push(`- **活动**：总时长 ${totalMin} 分钟；总次数 ${totalCount}；记录 ${actDays} 天`);
  }
  if (lifeLines.length) {
    lines.push("", "## 生活", "", ...lifeLines, NEXT_MONTH_PLAN_ITEM);
  }

  return lines.join("\n");
}

type CsvCell = string | number | null | undefined;

function csvEscape(cell: CsvCell): string {
  const s = cell == null ? "" : String(cell);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function csvTable(headers: Array<string | number>, rows: CsvCell[][]): string {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) lines.push(row.map(csvEscape).join(","));
  return lines.join("\n");
}

function csvSection(name: string, body: string): string {
  return `## ${name}\n${body}`;
}

/** YYYY-MM-DD → 当月日号，月份已在文件头 */
function dayOfMonth(iso: string): number {
  return Number(iso.slice(8, 10));
}

export function buildMonthReviewCsv(input: MonthReviewBuildInput, markdown: string): string {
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
  const days = life.dates.map(dayOfMonth);
  const pomoByDay = new Map<number, number>();
  for (const p of collectPomodoroData(input.todos)) {
    if (!inRange(p.timestamp, start, end)) continue;
    const day = dayOfMonth(getDateKey(p.timestamp));
    pomoByDay.set(day, (pomoByDay.get(day) ?? 0) + p.value);
  }

  const parts: string[] = [
    "# month-review",
    csvTable(
      ["app", "kind", "month", "exportedAt"],
      [["pomotention", "month-review", monthKey, new Date().toISOString()]],
    ),
    csvSection(
      "overview",
      csvTable(
        [
          "doneCount",
          "totalCount",
          "doneLeafSteps",
          "totalLeafSteps",
          "pomoCount",
          "interruptionCount",
          "energyMean",
          "energySd",
          "energyN",
          "rewardMean",
          "rewardSd",
          "rewardN",
          "drinkMlTotal",
          "eatTotalCount",
          "sleepHoursTotal",
          "activityMinutesTotal",
          "drinkMlAvg",
          "eatAvg",
          "sleepHoursAvg",
          "activityMinutesAvg",
          "eatSatietyDays",
          "eatDessertDays",
          "eatSupplementDays",
        ],
        [
          [
            review.overview.doneCount,
            review.overview.totalCount,
            review.overview.doneLeafSteps,
            review.overview.totalLeafSteps,
            review.overview.pomoCount,
            review.overview.interruptionCount,
            energy.mean,
            energy.sd,
            energy.n,
            reward.mean,
            reward.sd,
            reward.n,
            life.totals.drinkMl,
            life.totals.eatTotalCount,
            life.totals.sleepHours,
            life.totals.activityMinutes,
            life.dayAverages.drinkMl,
            life.dayAverages.eatTotalCount,
            life.dayAverages.sleepHours,
            life.dayAverages.activityMinutes,
            eat.satietyDays,
            eat.dessertDays,
            eat.supplementDays,
          ],
        ],
      ),
    ),
    csvSection(
      "projects",
      csvTable(
        ["projectId", "title", "freq", "actual", "expected", "absentDays"],
        review.projects.map((p) => [
          p.projectId,
          p.title,
          p.freq,
          p.actual,
          p.expected,
          p.absentDays.map(dayOfMonth).join(" "),
        ]),
      ),
    ),
    csvSection(
      "checkin",
      csvTable(
        ["projectId", "title", "kind", "doneCount", "expectedCount", "completionRate", ...days],
        input.checkinRows.map((r) => [
          r.projectId,
          r.title,
          r.kind,
          r.doneCount,
          r.expectedCount,
          r.completionRate,
          ...days.map((_, i) => r.cells[i] ?? ""),
        ]),
      ),
    ),
    csvSection(
      "life",
      csvTable(
        ["day", "drinkMl", "drinkCount", "eat", "sleepHours", "sleepBedHour", "activityCount", "activityMinutes"],
        days.map((day, i) => [
          day,
          life.drinkMl[i] ?? 0,
          life.drinkCount[i] ?? 0,
          life.eatTotalCount[i] ?? 0,
          life.sleepHours[i] ?? 0,
          life.sleepBedHour[i] ?? 0,
          life.activityCount[i] ?? 0,
          life.activityMinutes[i] ?? 0,
        ]),
      ),
    ),
    csvSection(
      "pomodoro",
      csvTable(
        ["day", "count"],
        days.map((day) => [day, pomoByDay.get(day) ?? 0]),
      ),
    ),
    csvSection(
      "ledger",
      csvTable(
        ["totalIncome", "totalExpense", "net", "entryCount"],
        [[ledger.stats.totalIncome, ledger.stats.totalExpense, ledger.stats.net, ledger.stats.entryCount]],
      ),
    ),
    csvSection(
      "ledgerTop",
      csvTable(
        ["rank", "amount", "memo", "category"],
        ledger.tableRows
          .filter((r) => r.direction === "expense")
          .slice(0, 3)
          .map((r, i) => [i + 1, r.amount, r.memo ?? "", r.categoryLabels.join(";")]),
      ),
    ),
    csvSection("review", markdown.trimEnd()),
  ];

  return `${parts.join("\n\n")}\n`;
}

export function monthReviewCsvFilename(monthKey: string): string {
  return `pomotention-month-review-${monthKey}.txt`;
}
