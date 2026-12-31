// reviewStatsService.ts — 仪表盘时段回顾：只读聚合 + 规则纯函数反推应到/缺勤
// 窗口径：Activity 按主到期日入窗；番茄（doneTime||id）/打扰（recordedAt）按记录时间入窗（chart 同源）
// 实到 = done 才算（auto 每日补条，「有条算到」会让 实到≡应到，指标作废）；应到/缺勤不数未来日

import type { Activity } from "@/core/types/Activity";
import type { Todo } from "@/core/types/Todo";
import type { Task } from "@/core/types/Task";
import type { Project } from "@/core/types/Project";
import { getDateRangeBounds, type DateRange } from "@/core/types/ChartConfig";
import { METRICS } from "@/core/types/Metrics";
import { getDateKey } from "@/core/utils";
import { getActivityPrimaryDueMs } from "@/core/activityQuadrant";
import { collectPomodoroData, collectTaskRecordData } from "./chartDataService";
import { parseRepeatRule, isRepeatDueOn, addDaysIso, localIsoToTs, nextRepeatDueOn, type RepeatFreq, type RepeatRule } from "@/services/project/repeatRule";
import { projectDotColor } from "@/services/project/projectColor";
import { monthKeyFromTs, readProjectProgress } from "@/services/project/projectProgress";

export interface ReviewOverview {
  /** 完成数 / 分母（未删非 cancelled，主到期入窗） */
  doneCount: number;
  totalCount: number;
  /** 步数 = 叶子 Activity：done 叶子 / 全部叶子（容器不数不双计） */
  doneLeafSteps: number;
  totalLeafSteps: number;
  /** 投入番茄（countCompletedPomos 同源，🍒已折算） */
  pomoCount: number;
  /** 打扰次数（内+外，每条记录 1 次；时长第二刀） */
  interruptionCount: number;
}

export interface ProjectReview {
  projectId: number;
  /** P 标题 */
  title: string;
  freq: RepeatFreq;
  /** 实到：窗内 done 的根 T 条数（不封顶，同日多条如实呈现） */
  actual: number;
  /** 应到：窗内 ≤ 今天的命中日数 */
  expected: number;
  /** 缺勤日：应到但当日无 done 根条（iso 升序，不数未来） */
  absentDays: string[];
}

export interface ReviewResult {
  overview: ReviewOverview;
  projects: ProjectReview[];
}

/** 月本打卡格：空心占位 / 空心非计划日 / 彩色空心计划日 / 彩色已做 / 彩色空心取消 */
export type CheckinCell = "blank" | "off" | "miss" | "done" | "cancelled";

export interface MonthCheckinRow {
  projectId: number;
  title: string;
  kind: "cyclic" | "plain";
  freq?: RepeatFreq;
  tagId?: number;
  /** 项目色；没有则图表画空圈 */
  color?: string;
  /** 周期起始日；此前格子为占位 */
  startIso?: string;
  /** 周期结束日；此后格子为占位 */
  untilIso?: string | null;
  /** 与 dayIsos 等长 */
  cells: CheckinCell[];
  /** 已做次数：日按安排日；周/月/年按同一周期窗口。按日去重 */
  doneCount: number;
  /** 有周期：窗内≤今天的应到日数；无周期：0 */
  expectedCount: number;
  /** 有周期：doneCount/expected；无周期：当月手填 progress/100，未填则 null */
  completionRate: number | null;
}

export interface MonthCheckinResult {
  dayIsos: string[];
  rows: MonthCheckinRow[];
}

export interface ProjectYearDot {
  iso: string;
  done: boolean;
  /** 周期命中日：未做时用项目色空心边框 */
  scheduled: boolean;
  /** 点击后切到该日所在月 */
  jumpIso: string;
}

export function computeReview(input: {
  activities: Activity[];
  todos: Todo[];
  tasks: Task[];
  projects: Project[];
  range: DateRange;
  /** 测试注入；缺省今天 */
  todayIso?: string;
}): ReviewResult {
  const { start, end } = getDateRangeBounds(input.range);
  const todayIso = input.todayIso ?? getDateKey(Date.now());
  const inWindow = (ts: number) => ts >= start && ts <= end;

  // --- 主到期入窗的 Activity（未删） ---
  const windowActs = input.activities.filter((a) => {
    if (a.deleted) return false;
    const due = getActivityPrimaryDueMs(a);
    return due != null && inWindow(due);
  });

  // 完成口径：cancelled 不进分母（取消 ≠ 没做完）
  const countable = windowActs.filter((a) => a.status !== "cancelled");
  const doneCount = countable.filter((a) => a.status === "done").length;

  // 叶子：结构性判定（无未删子项），容器不数不双计
  const parentIds = new Set(input.activities.filter((a) => !a.deleted && a.parentId != null).map((a) => a.parentId as number));
  const leaves = windowActs.filter((a) => !parentIds.has(a.id) && a.status !== "cancelled");
  const doneLeafSteps = leaves.filter((a) => a.status === "done").length;

  // 投入/打扰：chart 同源收集器，按记录时间入窗
  const pomoCount = collectPomodoroData(input.todos)
    .filter((p) => inWindow(p.timestamp))
    .reduce((s, p) => s + p.value, 0);
  const interruptionCount = collectTaskRecordData(input.tasks).filter(
    (p) => (p.metric === METRICS.INTERRUPTION_EXTERNAL || p.metric === METRICS.INTERRUPTION_INTERNAL) && inWindow(p.timestamp),
  ).length;

  // --- 规则 P：应到/实到/缺勤 ---
  const startIso = getDateKey(start);
  const rawEndIso = getDateKey(end);
  const endIso = rawEndIso < todayIso ? rawEndIso : todayIso; // 窗尾截到今天，不数未来

  const projects: ProjectReview[] = [];
  for (const p of input.projects) {
    // done：彻底完成，不再进应到/缺勤
    if (p.deleted || p.status === "done") continue;
    const rule = parseRepeatRule(p.description);
    if (!rule) continue;

    // 实到：根 + done；T/S 都认（类型只表示有无他人约定时间）
    const doneRoots = windowActs.filter(
      (a) =>
        a.projectId === p.id &&
        a.parentId == null &&
        (a.class === "T" || a.class === "S") &&
        a.status === "done",
    );
    const doneDaySet = new Set(doneRoots.map((a) => getDateKey(getActivityPrimaryDueMs(a)!)));

    let expected = 0;
    const absentDays: string[] = [];
    for (let iso = startIso; iso <= endIso; iso = addDaysIso(iso, 1)) {
      if (!isRepeatDueOn(rule, iso)) continue;
      expected++;
      if (!doneDaySet.has(iso)) absentDays.push(iso);
    }

    projects.push({
      projectId: p.id,
      title: p.title,
      freq: rule.freq,
      actual: doneRoots.length,
      expected,
      absentDays,
    });
  }

  return {
    overview: {
      doneCount,
      totalCount: countable.length,
      doneLeafSteps,
      totalLeafSteps: leaves.length,
      pomoCount,
      interruptionCount,
    },
    projects,
  };
}

/** 月窗内每一天的 iso（含月末未来日，供 n×31） */
function listDayIsosInRange(start: number, end: number): string[] {
  const startIso = getDateKey(start);
  const endIso = getDateKey(end);
  const out: string[] = [];
  for (let iso = startIso; iso <= endIso; iso = addDaysIso(iso, 1)) {
    out.push(iso);
  }
  return out;
}

/** 一次扫描：activityId → 未删 Todo 列表 */
function indexTodosByActivity(todos: Todo[]): Map<number, Todo[]> {
  const map = new Map<number, Todo[]>();
  for (const t of todos) {
    if (t.deleted || t.activityId == null) continue;
    const list = map.get(t.activityId);
    if (list) list.push(t);
    else map.set(t.activityId, [t]);
  }
  return map;
}

/** 一次扫描：projectId → 指定状态的根 Activity */
function indexRootByProjectStatus(activities: Activity[], status: "done" | "cancelled"): Map<number, Activity[]> {
  const map = new Map<number, Activity[]>();
  for (const a of activities) {
    if (a.deleted || a.projectId == null || a.parentId != null || a.status !== status) continue;
    const list = map.get(a.projectId);
    if (list) list.push(a);
    else map.set(a.projectId, [a]);
  }
  return map;
}

/**
 * 根 T/S 落到哪一天（done 与 cancelled 共用）。
 * - S：dueRange[0]（与 schedulesForAppDate 同源）
 * - T：关联 Todo.id 所在日（与 todosForAppDate 同源；不用 Activity.dueDate）
 */
function doneActivityDaySet(
  rootDone: Activity[],
  todosByActivity: Map<number, Todo[]>,
  startIso?: string,
  endIso?: string,
): Set<string> {
  const set = new Set<string>();
  const addIso = (ts: number) => {
    const iso = getDateKey(ts);
    if (startIso != null && iso < startIso) return;
    if (endIso != null && iso > endIso) return;
    set.add(iso);
  };

  for (const a of rootDone) {
    if (a.class === "S") {
      const due = getActivityPrimaryDueMs(a);
      if (due != null) addIso(due);
      continue;
    }

    if (a.class !== "T") continue;
    const linked = todosByActivity.get(a.id);
    let hitTodo = false;
    if (linked) {
      for (const t of linked) {
        // 完成日落：优先 doneTime（历史导入常与创建日不同）
        addIso(t.doneTime || t.id);
        hitTodo = true;
      }
    }
    // 无 Todo 时回退 Activity 主到期日，避免有 done 却不上点
    if (!hitTodo) {
      const due = getActivityPrimaryDueMs(a);
      if (due != null) addIso(due);
    }
  }
  return set;
}

/** ISO 周周一（与周期规则同一套周一为一周开始） */
function isoWeekMondayIso(iso: string): string {
  const js = new Date(localIsoToTs(iso)).getDay();
  const weekday = js === 0 ? 7 : js;
  return addDaysIso(iso, 1 - weekday);
}

/** 本月是否有该项目的相关 Activity（不限 done） */
function projectHasActivityInRange(
  activities: Activity[],
  todosByActivity: Map<number, Todo[]>,
  projectId: number,
  startIso: string,
  endIso: string,
): boolean {
  for (const a of activities) {
    if (a.deleted || a.projectId !== projectId) continue;
    let ts: number | null = null;
    if (a.class === "S") {
      ts = getActivityPrimaryDueMs(a);
      if (ts == null) continue;
      const iso = getDateKey(ts);
      if (iso >= startIso && iso <= endIso) return true;
      continue;
    }
    const linked = todosByActivity.get(a.id);
    if (linked && linked.length > 0) {
      for (const t of linked) {
        const iso = getDateKey(t.doneTime || t.id);
        if (iso >= startIso && iso <= endIso) return true;
      }
      continue;
    }
    ts = getActivityPrimaryDueMs(a);
    if (ts == null) continue;
    const iso = getDateKey(ts);
    if (iso >= startIso && iso <= endIso) return true;
  }
  return false;
}

function isEligibleCompletion(iso: string, rule: RepeatRule, todayIso: string): boolean {
  if (iso > todayIso) return false;
  if (rule.until != null && iso > rule.until) return false;
  // 日重复仍须不早于开始日；周/月/年允许同一窗口内、开始日之前的提前完成
  if (rule.freq === "daily" && iso < rule.start) return false;
  return true;
}

/**
 * 次数：日必须落在安排日；周/月/年只要落在同一周期窗口即可。
 * 同一窗口内按完成日去重，且不超过该窗口应到数。
 */
function countCyclicDone(freq: RepeatFreq, pastDues: string[], completions: string[]): number {
  if (pastDues.length === 0) return 0;
  if (freq === "daily") {
    const done = new Set(completions);
    return pastDues.filter((iso) => done.has(iso)).length;
  }
  if (freq === "weekly") {
    const duesByWeek = new Map<string, number>();
    const doneByWeek = new Map<string, number>();
    for (const iso of pastDues) {
      const key = isoWeekMondayIso(iso);
      duesByWeek.set(key, (duesByWeek.get(key) ?? 0) + 1);
    }
    for (const iso of completions) {
      const key = isoWeekMondayIso(iso);
      doneByWeek.set(key, (doneByWeek.get(key) ?? 0) + 1);
    }
    let n = 0;
    for (const [week, dues] of duesByWeek) {
      n += Math.min(dues, doneByWeek.get(week) ?? 0);
    }
    return n;
  }
  if (freq === "monthly") {
    const month = pastDues[0]!.slice(0, 7);
    const n = completions.filter((iso) => iso.slice(0, 7) === month).length;
    return Math.min(pastDues.length, n);
  }
  const year = pastDues[0]!.slice(0, 4);
  const n = completions.filter((iso) => iso.startsWith(`${year}-`)).length;
  return Math.min(pastDues.length, n);
}

/**
 * 月本打卡：结案 Project 也上榜（历史月可回看）。
 * 「做了」= 根 Activity done；T 按 Todo.id 日，S 按 dueRange[0]。
 */
export function computeMonthCheckin(input: {
  activities: Activity[];
  todos: Todo[];
  projects: Project[];
  range: DateRange;
  todayIso?: string;
}): MonthCheckinResult {
  const { start, end } = getDateRangeBounds(input.range);
  const todayIso = input.todayIso ?? getDateKey(Date.now());
  const monthKey = monthKeyFromTs(start);
  const dayIsos = listDayIsosInRange(start, end);
  const startIso = dayIsos[0]!;
  const endIso = dayIsos[dayIsos.length - 1]!;

  const rows: MonthCheckinRow[] = [];
  const todosByActivity = indexTodosByActivity(input.todos);
  const rootDoneByProject = indexRootByProjectStatus(input.activities, "done");
  const rootCancelledByProject = indexRootByProjectStatus(input.activities, "cancelled");

  for (const p of input.projects) {
    if (p.deleted) continue;
    const rule = parseRepeatRule(p.description);
    const rootDone = rootDoneByProject.get(p.id) ?? [];
    const rootCancelled = rootCancelledByProject.get(p.id) ?? [];
    const doneDays = doneActivityDaySet(rootDone, todosByActivity, startIso, endIso);
    const cancelledDays = doneActivityDaySet(rootCancelled, todosByActivity, startIso, endIso);
    const doneDaysAll = doneActivityDaySet(rootDone, todosByActivity);

    if (rule) {
      // 窗内月份始终上榜；窗外月份只有本月做过才上，避免完成日被裁掉
      const inWindow = !(endIso < rule.start) && !(rule.until != null && startIso > rule.until);
      if (!inWindow && doneDays.size === 0 && cancelledDays.size === 0) continue;
      // 年重复：当月无安排且无相关 Activity 不上榜
      if (rule.freq === "yearly") {
        const hasDue = dayIsos.some((iso) => isRepeatDueOn(rule, iso));
        const hasRelated = projectHasActivityInRange(input.activities, todosByActivity, p.id, startIso, endIso);
        if (!hasDue && !hasRelated) continue;
      }
      const cells: CheckinCell[] = [];
      const pastDues: string[] = [];

      for (const iso of dayIsos) {
        const scheduled = isRepeatDueOn(rule, iso);
        // 做了就涂上，起止日之外也一样；取消优先于空心计划日
        if (doneDays.has(iso)) {
          cells.push("done");
        } else if (cancelledDays.has(iso)) {
          cells.push("cancelled");
        } else if (iso < rule.start || (rule.until != null && iso > rule.until)) {
          cells.push("blank");
        } else if (!scheduled) {
          cells.push("off");
        } else {
          cells.push("miss");
        }
        // 应到只数已经过去的安排日
        if (iso <= todayIso && scheduled) pastDues.push(iso);
      }

      const completions = [...doneDaysAll].filter((iso) => isEligibleCompletion(iso, rule, todayIso)).sort();
      const expectedCount = pastDues.length;
      const doneCount = countCyclicDone(rule.freq, pastDues, completions);

      rows.push({
        projectId: p.id,
        title: p.title,
        kind: "cyclic",
        freq: rule.freq,
        tagId: p.tagId,
        color: projectDotColor(p.description) ?? undefined,
        startIso: rule.start,
        untilIso: rule.until,
        cells,
        doneCount,
        expectedCount,
        completionRate: expectedCount > 0 ? doneCount / expectedCount : null,
      });
      continue;
    }

    // 无周期：本月 0 次且从未手填进度不上榜；填过进度的每月都上，方便 review
    const progress = readProjectProgress(p.description);
    if (doneDays.size === 0 && cancelledDays.size === 0 && Object.keys(progress).length === 0) continue;

    const cells: CheckinCell[] = dayIsos.map((iso) => {
      if (doneDays.has(iso)) return "done";
      if (cancelledDays.has(iso)) return "cancelled";
      return "blank";
    });
    const doneCount = dayIsos.filter((iso) => doneDays.has(iso) && iso <= todayIso).length;
    const manualPct = progress[monthKey];

    rows.push({
      projectId: p.id,
      title: p.title,
      kind: "plain",
      tagId: p.tagId,
      color: projectDotColor(p.description) ?? undefined,
      cells,
      doneCount,
      expectedCount: 0,
      completionRate: manualPct != null ? manualPct / 100 : null,
    });
  }

  return { dayIsos, rows };
}

type ProjectLongDotInput = {
  activities: Activity[];
  todos: Todo[];
  project: Project;
  todayIso?: string;
};

type ProjectLongDotRange = {
  rule: RepeatRule | null;
  doneDays: Set<string>;
  doneIsos: string[];
  startIso: string;
  endIso: string;
};

/** 长线起止：规则开始与最早完成的更早者 → until / 今天与最晚完成的更晚者 */
function resolveProjectLongDotRange(input: ProjectLongDotInput): ProjectLongDotRange | null {
  const todayIso = input.todayIso ?? getDateKey(Date.now());
  const rule = parseRepeatRule(input.project.description);
  const todosByActivity = indexTodosByActivity(input.todos);
  const rootDone = indexRootByProjectStatus(input.activities, "done").get(input.project.id) ?? [];
  const doneDays = doneActivityDaySet(rootDone, todosByActivity);
  const doneIsos = [...doneDays].sort();
  const firstDone = doneIsos[0];
  const lastDone = doneIsos[doneIsos.length - 1];

  let startIso = rule?.start ?? firstDone;
  if (firstDone && startIso && firstDone < startIso) startIso = firstDone;
  if (!startIso) return null;

  // 有 until 跟到结束日（可含未来）；没有则到今天；更晚的完成日也要画上
  let endIso = rule?.until != null ? rule.until : todayIso;
  if (lastDone && lastDone > endIso) endIso = lastDone;
  if (endIso < startIso) return null;
  return { rule, doneDays, doneIsos, startIso, endIso };
}

function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

function monthStartIso(iso: string): string {
  return `${monthKey(iso)}-01`;
}

function addMonthsToMonthStart(iso: string, n: number): string {
  const [y, m] = iso.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  const ny = Math.floor(t / 12);
  const nm = (t % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}-01`;
}

/** 该月规则命中日；interval 跳过的月份没有 */
function dueIsoInMonth(rule: RepeatRule, monthIso: string): string | null {
  const due = nextRepeatDueOn(rule, monthStartIso(monthIso));
  if (!due || monthKey(due) !== monthKey(monthIso)) return null;
  return due;
}

function dueIsoInYear(rule: RepeatRule, year: number): string | null {
  const from = `${year}-01-01` < rule.start ? rule.start : `${year}-01-01`;
  const due = nextRepeatDueOn(rule, from);
  if (!due || !due.startsWith(`${year}-`)) return null;
  return due;
}

function closestIso(candidates: string[], target: string): string {
  let best = candidates[0]!;
  let bestDiff = Math.abs(localIsoToTs(best) - localIsoToTs(target));
  for (let i = 1; i < candidates.length; i++) {
    const iso = candidates[i]!;
    const diff = Math.abs(localIsoToTs(iso) - localIsoToTs(target));
    if (diff < bestDiff) {
      best = iso;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * 单 Project 长线：根 Activity done；T 按 Todo.id 日，S 按 dueRange[0]。
 * 起点取规则开始与最早完成日的更早者；终点取 until / 今天与最晚完成日的更晚者。
 */
export function computeProjectYearDots(input: ProjectLongDotInput): ProjectYearDot[] {
  const range = resolveProjectLongDotRange(input);
  if (!range) return [];
  const { rule, doneDays, startIso, endIso } = range;

  const dots: ProjectYearDot[] = [];
  for (let iso = startIso; iso <= endIso; iso = addDaysIso(iso, 1)) {
    dots.push({
      iso,
      done: doneDays.has(iso),
      scheduled: rule != null && isRepeatDueOn(rule, iso),
      jumpIso: iso,
    });
  }
  return dots;
}

/** 月重复：一个月一颗；完成按日历月归入 */
function computeProjectMonthDots(input: ProjectLongDotInput): ProjectYearDot[] {
  const range = resolveProjectLongDotRange(input);
  if (!range?.rule) return [];
  const { rule, doneIsos, startIso, endIso } = range;
  const dots: ProjectYearDot[] = [];
  for (let monthIso = monthStartIso(startIso); monthIso <= monthStartIso(endIso); monthIso = addMonthsToMonthStart(monthIso, 1)) {
    const key = monthKey(monthIso);
    const dones = doneIsos.filter((iso) => monthKey(iso) === key);
    const due = dueIsoInMonth(rule, monthIso);
    const jumpIso = due ?? dones[0] ?? monthIso;
    dots.push({
      iso: jumpIso,
      done: dones.length > 0,
      scheduled: due != null,
      jumpIso,
    });
  }
  return dots;
}

/**
 * 年重复：一年一颗。
 * 做了则跳到离安排日最近的完成月；没做则跳到安排月。
 */
function computeProjectYearPeriodDots(input: ProjectLongDotInput): ProjectYearDot[] {
  const range = resolveProjectLongDotRange(input);
  if (!range?.rule) return [];
  const { rule, doneIsos, startIso, endIso } = range;
  const startYear = Number(startIso.slice(0, 4));
  const endYear = Number(endIso.slice(0, 4));
  const startMonth = rule.start.slice(5, 7);
  const dots: ProjectYearDot[] = [];
  for (let year = startYear; year <= endYear; year++) {
    const dones = doneIsos.filter((iso) => iso.startsWith(`${year}-`));
    const due = dueIsoInYear(rule, year);
    // 跳月只看年月；无安排年落到规则月即可
    const fallback = due ?? `${year}-${startMonth}-01`;
    const jumpIso = dones.length > 0 ? closestIso(dones, fallback) : fallback;
    dots.push({
      iso: `${year}`,
      done: dones.length > 0,
      scheduled: due != null,
      jumpIso,
    });
  }
  return dots;
}

/** 展开长线只留最近这些天；再长的仍截最近一段，栏内超出用滚动看 */
const LONG_DOT_MAX_DAYS = 365;

/** 展开长线：日/周/无周期按天；月按月；年按年 */
export function computeProjectLongDots(input: ProjectLongDotInput): ProjectYearDot[] {
  const rule = parseRepeatRule(input.project.description);
  if (rule?.freq === "monthly") return computeProjectMonthDots(input);
  if (rule?.freq === "yearly") return computeProjectYearPeriodDots(input);
  const dots = computeProjectYearDots(input);
  return dots.length > LONG_DOT_MAX_DAYS ? dots.slice(-LONG_DOT_MAX_DAYS) : dots;
}
