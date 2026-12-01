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
