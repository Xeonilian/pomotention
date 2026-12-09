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
import { parseRepeatRule, isRepeatDueOn, addDaysIso, type RepeatFreq } from "@/services/project/repeatRule";

function yearOfIso(iso: string): number {
  return Number(iso.slice(0, 4));
}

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
  /** rule.name ?? P 标题 */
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

/** 月本打卡格：空心未安排 / 浅灰缺勤 / 彩色已做 / 空白（无周期无活动或未来） */
export type CheckinCell = "off" | "miss" | "done" | "blank";

export interface MonthCheckinRow {
  projectId: number;
  title: string;
  kind: "cyclic" | "plain";
  freq?: RepeatFreq;
  tagId?: number;
  /** 与 dayIsos 等长 */
  cells: CheckinCell[];
  /** 已做天数（按日去重） */
  doneCount: number;
  /** 有周期：窗内≤今天的应到日数；无周期：0 */
  expectedCount: number;
  /** 有周期：doneCount/expected；无周期：null */
  completionRate: number | null;
}

export interface MonthCheckinResult {
  dayIsos: string[];
  rows: MonthCheckinRow[];
}

export interface ProjectYearDot {
  iso: string;
  done: boolean;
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
      title: rule.name ?? p.title,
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

/** Todo 落日：完成时间优先，否则到期日，再否则创建 id（真实「哪天做的」） */
function todoDayTs(t: Todo): number {
  if (t.doneTime != null && t.doneTime > 0) return t.doneTime;
  if (t.dueDate != null && t.dueDate > 0) return t.dueDate;
  return t.id;
}

function isTodoDone(t: Todo): boolean {
  if (t.deleted || t.status === "cancelled") return false;
  return t.status === "done" || (t.doneTime != null && t.doneTime > 0);
}

/** 某 Project 下未删 Activity id */
function activityIdsOfProject(activities: Activity[], projectId: number): Set<number> {
  const ids = new Set<number>();
  for (const a of activities) {
    if (a.deleted || a.projectId !== projectId) continue;
    ids.add(a.id);
  }
  return ids;
}

/** 完成 Todo 按落日聚合（可限 iso 窗） */
function doneTodoDaySet(
  todos: Todo[],
  activityIds: Set<number>,
  startIso?: string,
  endIso?: string,
): Set<string> {
  const set = new Set<string>();
  for (const t of todos) {
    if (!isTodoDone(t) || !activityIds.has(t.activityId)) continue;
    const iso = getDateKey(todoDayTs(t));
    if (startIso != null && iso < startIso) continue;
    if (endIso != null && iso > endIso) continue;
    set.add(iso);
  }
  return set;
}

/**
 * 月本打卡：结案 Project 也上榜（历史月可回看）。
 * 「做了」按挂在该 Project Activity 上的 Todo 落日，不用 Activity 到期日。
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
  const dayIsos = listDayIsosInRange(start, end);
  const startIso = dayIsos[0]!;
  const endIso = dayIsos[dayIsos.length - 1]!;

  const rows: MonthCheckinRow[] = [];

  for (const p of input.projects) {
    if (p.deleted) continue;
    const rule = parseRepeatRule(p.description);
    const actIds = activityIdsOfProject(input.activities, p.id);
    const doneDays = doneTodoDaySet(input.todos, actIds, startIso, endIso);

    if (rule) {
      const cells: CheckinCell[] = [];
      let expectedCount = 0;
      let doneCount = 0;

      for (const iso of dayIsos) {
        const scheduled = isRepeatDueOn(rule, iso);
        if (doneDays.has(iso)) {
          cells.push("done");
          if (iso <= todayIso && scheduled) {
            expectedCount++;
            doneCount++;
          } else if (iso <= todayIso && !scheduled) {
            // 未安排日做了：涂色，不进应到分母
          }
          continue;
        }
        if (!scheduled) {
          cells.push("off");
          continue;
        }
        if (iso > todayIso) {
          cells.push("blank");
          continue;
        }
        expectedCount++;
        cells.push("miss");
      }

      rows.push({
        projectId: p.id,
        title: rule.name ?? p.title,
        kind: "cyclic",
        freq: rule.freq,
        tagId: p.tagId,
        cells,
        doneCount,
        expectedCount,
        completionRate: expectedCount > 0 ? doneCount / expectedCount : null,
      });
      continue;
    }

    // 无周期：本月有完成 Todo 才上榜（含结案）
    if (doneDays.size === 0) continue;

    const cells: CheckinCell[] = dayIsos.map((iso) => (doneDays.has(iso) ? "done" : "blank"));
    const doneCount = dayIsos.filter((iso) => doneDays.has(iso) && iso <= todayIso).length;

    rows.push({
      projectId: p.id,
      title: p.title,
      kind: "plain",
      tagId: p.tagId,
      cells,
      doneCount,
      expectedCount: 0,
      completionRate: null,
    });
  }

  return { dayIsos, rows };
}

/**
 * 单 Project 长线：完成 Todo 落日有点。
 */
export function computeProjectYearDots(input: {
  activities: Activity[];
  todos: Todo[];
  project: Project;
  /** 含日开始；缺省当年 1-1 */
  yearStartIso?: string;
  todayIso?: string;
}): ProjectYearDot[] {
  const todayIso = input.todayIso ?? getDateKey(Date.now());
  const yearStartIso = input.yearStartIso ?? `${yearOfIso(todayIso)}-01-01`;
  const actIds = activityIdsOfProject(input.activities, input.project.id);
  const doneDays = doneTodoDaySet(input.todos, actIds, yearStartIso, todayIso);

  const dots: ProjectYearDot[] = [];
  for (let iso = yearStartIso; iso <= todayIso; iso = addDaysIso(iso, 1)) {
    dots.push({ iso, done: doneDays.has(iso) });
  }
  return dots;
}
