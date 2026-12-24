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
import { projectDotColor } from "@/services/project/projectColor";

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

/** 月本打卡格：空心占位 / 空心非计划日 / 彩色空心计划日 / 彩色已做 */
export type CheckinCell = "blank" | "off" | "miss" | "done";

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
  /** 周期命中日：未做时用项目色空心边框 */
  scheduled: boolean;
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

/** 一次扫描：projectId → 已完成根 Activity */
function indexRootDoneByProject(activities: Activity[]): Map<number, Activity[]> {
  const map = new Map<number, Activity[]>();
  for (const a of activities) {
    if (a.deleted || a.projectId == null || a.parentId != null || a.status !== "done") continue;
    const list = map.get(a.projectId);
    if (list) list.push(a);
    else map.set(a.projectId, [a]);
  }
  return map;
}

/**
 * 实到日：根 T/S 且 Activity done。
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
  const dayIsos = listDayIsosInRange(start, end);
  const startIso = dayIsos[0]!;
  const endIso = dayIsos[dayIsos.length - 1]!;

  const rows: MonthCheckinRow[] = [];
  const todosByActivity = indexTodosByActivity(input.todos);
  const rootDoneByProject = indexRootDoneByProject(input.activities);

  for (const p of input.projects) {
    if (p.deleted) continue;
    const rule = parseRepeatRule(p.description);
    const doneDays = doneActivityDaySet(rootDoneByProject.get(p.id) ?? [], todosByActivity, startIso, endIso);

    if (rule) {
      // 窗内月份始终上榜；窗外月份只有本月做过才上，避免完成日被裁掉
      const inWindow = !(endIso < rule.start) && !(rule.until != null && startIso > rule.until);
      if (!inWindow && doneDays.size === 0) continue;
      const cells: CheckinCell[] = [];
      let expectedCount = 0;
      let doneCount = 0;

      for (const iso of dayIsos) {
        const scheduled = isRepeatDueOn(rule, iso);
        // 做了就涂上，起止日之外也一样；只有安排日才进次数
        if (doneDays.has(iso)) {
          cells.push("done");
          if (iso <= todayIso && scheduled) {
            expectedCount++;
            doneCount++;
          }
          continue;
        }
        // 未开始 / 已过 until：空心占位
        if (iso < rule.start || (rule.until != null && iso > rule.until)) {
          cells.push("blank");
          continue;
        }
        if (!scheduled) {
          cells.push("off");
          continue;
        }
        // 计划日未做：彩色空心；未来日不进应到
        if (iso <= todayIso) expectedCount++;
        cells.push("miss");
      }

      rows.push({
        projectId: p.id,
        title: rule.name ?? p.title,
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

    // 无周期：本月 0 次不上榜（未结束的空文件夹不占位；有周期的仍始终上）
    if (doneDays.size === 0) continue;

    const cells: CheckinCell[] = dayIsos.map((iso) => (doneDays.has(iso) ? "done" : "blank"));
    const doneCount = dayIsos.filter((iso) => doneDays.has(iso) && iso <= todayIso).length;

    rows.push({
      projectId: p.id,
      title: p.title,
      kind: "plain",
      tagId: p.tagId,
      color: projectDotColor(p.description) ?? undefined,
      cells,
      doneCount,
      expectedCount: 0,
      completionRate: null,
    });
  }

  return { dayIsos, rows };
}

/**
 * 单 Project 长线：根 Activity done；T 按 Todo.id 日，S 按 dueRange[0]。
 * 起点取规则开始与最早完成日的更早者；终点取 until / 今天与最晚完成日的更晚者。
 */
export function computeProjectYearDots(input: {
  activities: Activity[];
  todos: Todo[];
  project: Project;
  todayIso?: string;
}): ProjectYearDot[] {
  const todayIso = input.todayIso ?? getDateKey(Date.now());
  const rule = parseRepeatRule(input.project.description);
  const todosByActivity = indexTodosByActivity(input.todos);
  const rootDone = indexRootDoneByProject(input.activities).get(input.project.id) ?? [];
  const doneDays = doneActivityDaySet(rootDone, todosByActivity);
  const doneIsos = [...doneDays].sort();
  const firstDone = doneIsos[0];
  const lastDone = doneIsos[doneIsos.length - 1];

  let startIso = rule?.start ?? firstDone;
  if (firstDone && startIso && firstDone < startIso) startIso = firstDone;
  if (!startIso) return [];

  // 有 until 跟到结束日（可含未来）；没有则到今天；更晚的完成日也要画上
  let endIso = rule?.until != null ? rule.until : todayIso;
  if (lastDone && lastDone > endIso) endIso = lastDone;
  if (endIso < startIso) return [];

  const dots: ProjectYearDot[] = [];
  for (let iso = startIso; iso <= endIso; iso = addDaysIso(iso, 1)) {
    dots.push({
      iso,
      done: doneDays.has(iso),
      scheduled: rule != null && isRepeatDueOn(rule, iso),
    });
  }
  return dots;
}
