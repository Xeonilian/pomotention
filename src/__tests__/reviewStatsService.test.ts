// reviewStatsService.test.ts — 时段回顾聚合：窗口/状态/叶子/同源收集器/规则应到实到缺勤
import { describe, it, expect } from "vitest";
import type { Activity } from "@/core/types/Activity";
import type { Todo } from "@/core/types/Todo";
import type { Task, InterruptionRecord } from "@/core/types/Task";
import type { Project } from "@/core/types/Project";
import type { DateRange } from "@/core/types/ChartConfig";
import { computeReview, computeMonthCheckin, computeProjectYearDots, computeProjectLongDots } from "@/services/chart/reviewStatsService";
import { localIsoToTs } from "@/services/project/repeatRule";

// 固定窗口：2026-11-23(周一) ~ 2026-11-30(周日=今天)，end 含整日
const DAY_MS = 86400000;
const TODAY = "2026-11-30";
const RANGE: DateRange = {
  type: "custom",
  startDate: localIsoToTs("2026-11-23"),
  endDate: localIsoToTs(TODAY) + DAY_MS - 1,
};
const ts = (iso: string) => localIsoToTs(iso);

let seq = 1000;
function act(overrides: Partial<Activity>): Activity {
  return { id: seq++, title: "A", class: "T", parentId: null, deleted: false, synced: false, lastModified: 0, ...overrides };
}
function proj(overrides: Partial<Project>): Project {
  return { id: seq++, title: "P", parentId: null, deleted: false, synced: false, lastModified: 0, ...overrides };
}
function todo(overrides: Partial<Todo>): Todo {
  return {
    id: seq++,
    activityId: 1,
    activityTitle: "A",
    priority: 1,
    deleted: false,
    synced: false,
    lastModified: 0,
    ...overrides,
  };
}
function ir(overrides: Partial<InterruptionRecord>): InterruptionRecord {
  return { id: seq++, interruptionType: "E", description: "", activityType: "T", ...overrides };
}
function task(overrides: Partial<Task>): Task {
  return {
    id: seq++,
    activityTitle: "A",
    sourceId: 1,
    energyRecords: [],
    rewardRecords: [],
    interruptionRecords: [],
    starred: false,
    deleted: false,
    synced: false,
    lastModified: 0,
    ...overrides,
  };
}

function run(input: Partial<Parameters<typeof computeReview>[0]>) {
  return computeReview({ activities: [], todos: [], tasks: [], projects: [], range: RANGE, todayIso: TODAY, ...input });
}

describe("总览：完成口径", () => {
  it("主到期入窗才计；deleted 不计；cancelled 不进分母", () => {
    const activities = [
      act({ dueDate: ts("2026-11-24"), status: "done" }), // 计入 done
      act({ dueDate: ts("2026-11-24"), status: "cancelled" }), // 不进分母
      act({ dueDate: ts("2026-11-22"), status: "done" }), // 窗外
      act({ class: "S", dueRange: [ts("2026-11-25"), "30"], status: "ongoing" }), // S 按 dueRange[0] 入窗
      act({ dueDate: ts("2026-11-24"), status: "done", deleted: true }), // 已删
      act({ dueDate: null, status: "done" }), // 无到期
    ];
    const { overview } = run({ activities });
    expect(overview.doneCount).toBe(1);
    expect(overview.totalCount).toBe(2);
  });
});

describe("总览：步数=叶子", () => {
  it("容器不数不双计；done 叶子单独计", () => {
    const container = act({ dueDate: ts("2026-11-24"), status: "ongoing" });
    const activities = [
      container,
      act({ parentId: container.id, dueDate: ts("2026-11-24"), status: "done" }),
      act({ parentId: container.id, dueDate: ts("2026-11-24"), status: "ongoing" }),
      act({ dueDate: ts("2026-11-25"), status: "done" }), // 平铺根也是叶子
    ];
    const { overview } = run({ activities });
    expect(overview.totalLeafSteps).toBe(3);
    expect(overview.doneLeafSteps).toBe(2);
  });
});

describe("总览：投入/打扰（chart 同源）", () => {
  it("番茄按 doneTime 入窗且只算 🍅 完成数；打扰每条 1 次按 recordedAt 入窗", () => {
    // realPomo 扁平长度须等于 sum(estPomo)，否则 ensureFlatRealPomo 判无效归零
    const todos = [
      todo({ pomoType: "🍅", estPomo: [2], realPomo: [1, 1], doneTime: ts("2026-11-24") + 3600000 }), // +2
      todo({ pomoType: "🍅", estPomo: [1], realPomo: [1], doneTime: ts("2026-11-22") }), // 窗外
      todo({ pomoType: "🍇", estPomo: [1], realPomo: [1], doneTime: ts("2026-11-24") }), // 非 🍅
      todo({ pomoType: "🍅", estPomo: [1], realPomo: [1], doneTime: ts("2026-11-24"), deleted: true }), // 已删
      todo({ pomoType: "🍅", estPomo: [2], realPomo: [1, -1], doneTime: ts("2026-11-24") }), // 作废不计 → +1
    ];
    const tasks = [
      task({
        interruptionRecords: [
          ir({ interruptionType: "E", recordedAt: ts("2026-11-25") + 1000 }), // 计入
          ir({ interruptionType: "I", id: ts("2026-11-26") + 1000 }), // recordedAt 缺省回退 id
          ir({ interruptionType: "E", recordedAt: ts("2026-11-22") }), // 窗外
        ],
      }),
    ];
    const { overview } = run({ todos, tasks });
    expect(overview.pomoCount).toBe(3);
    expect(overview.interruptionCount).toBe(2);
  });
});

describe("规则 P：应到/实到/缺勤", () => {
  const ruleP = (id: number, description: string) => proj({ id, title: "健身", description });

  it("daily：done 根 T 算实到；auto 补条未 done 的日记缺勤", () => {
    const p = ruleP(1, '{"start":"2026-11-20","freq":"daily"}');
    const activities = [
      act({ projectId: 1, dueDate: ts("2026-11-23"), status: "done" }),
      act({ projectId: 1, dueDate: ts("2026-11-25"), status: "done" }),
      act({ projectId: 1, dueDate: ts("2026-11-24"), status: "ongoing" }), // 补条未做 → 缺勤
    ];
    const { projects } = run({ activities, projects: [p] });
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({ projectId: 1, title: "健身", freq: "daily", actual: 2, expected: 8 });
    expect(projects[0].absentDays).toEqual([
      "2026-11-24",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
      "2026-11-30",
    ]);
  });

  it("窗尾超过今天时不数未来应到/缺勤", () => {
    const p = ruleP(1, '{"start":"2026-11-28","freq":"daily"}');
    const range: DateRange = { type: "custom", startDate: ts("2026-11-23"), endDate: ts("2026-12-03") + DAY_MS - 1 };
    const { projects } = run({ projects: [p], range });
    expect(projects[0].expected).toBe(3); // 28/29/30，12 月不算
    expect(projects[0].absentDays).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
  });

  it("实到认 根+(T|S)+done：子项 / cancelled 不算；S done 计入", () => {
    // 窗口 8 天，周一(11-23)会中两天；改用周二(11-24)只中一天
    const p = ruleP(1, '{"start":"2026-11-23","freq":"weekly","weekdays":[2]}');
    const root = act({ projectId: 1, dueDate: ts("2026-11-24"), status: "done" });
    const activities = [
      root,
      act({ projectId: 1, parentId: root.id, dueDate: ts("2026-11-24"), status: "done" }), // 子项不算
      act({ projectId: 1, class: "S", dueRange: [ts("2026-11-24"), "30"], status: "done" }), // S 算实到
      act({ projectId: 1, dueDate: ts("2026-11-24"), status: "cancelled" }), // cancelled 不算
    ];
    const { projects } = run({ activities, projects: [p] });
    expect(projects[0].actual).toBe(2); // 根 T + 根 S
    expect(projects[0].expected).toBe(1);
    expect(projects[0].absentDays).toEqual([]);
  });

  it("auto:false 仍上卡（回顾基线）；until 截断应到；无规则 P 不上卡；rule.name 覆盖标题", () => {
    const paused = ruleP(1, '{"start":"2026-11-23","freq":"daily","auto":false}');
    const untilP = ruleP(2, '{"start":"2026-11-23","freq":"daily","until":"2026-11-25"}');
    const named = ruleP(3, '{"start":"2026-11-30","freq":"daily","name":"晨跑"}');
    const noRule = proj({ id: 4, title: "普通项目" });
    const { projects } = run({ projects: [paused, untilP, named, noRule] });
    expect(projects.map((p) => p.projectId)).toEqual([1, 2, 3]);
    expect(projects[0].expected).toBe(8); // auto:false 不影响应到
    expect(projects[1].expected).toBe(3); // 23/24/25
    expect(projects[2].title).toBe("晨跑");
  });

  it("Project.status=done 不上回顾卡（规则可保留）", () => {
    const doneP = proj({
      id: 1,
      title: "已结课",
      status: "done",
      description: '{"start":"2026-11-23","freq":"daily"}',
    });
    const { projects } = run({ projects: [doneP] });
    expect(projects).toEqual([]);
  });
});

describe("月本打卡 computeMonthCheckin", () => {
  it("有周期：T 按 Todo.id 日、S 按 dueRange；结案也上榜；不用 Activity.dueDate", () => {
    const p = proj({
      id: 1,
      title: "健身",
      status: "done",
      description: '{"start":"2026-11-20","freq":"daily"}',
    });
    // dueDate 故意错开到 20，落日应跟 Todo.id=23
    const a23 = act({ id: 10, projectId: 1, dueDate: ts("2026-11-20"), status: "done" });
    const a25 = act({
      id: 11,
      projectId: 1,
      class: "S",
      dueRange: [ts("2026-11-25"), "30"],
      status: "done",
    });
    const todos = [todo({ id: ts("2026-11-23"), activityId: 10, status: "done" })];
    const result = computeMonthCheckin({
      activities: [a23, a25],
      todos,
      projects: [p],
      range: RANGE,
      todayIso: TODAY,
    });
    expect(result.dayIsos[0]).toBe("2026-11-23");
    expect(result.rows).toHaveLength(1);
    const row = result.rows[0];
    expect(row.kind).toBe("cyclic");
    expect(row.cells[0]).toBe("done"); // 23 T via todo.id
    expect(row.cells[1]).toBe("miss"); // 24
    expect(row.cells[2]).toBe("done"); // 25 S
    expect(row.doneCount).toBe(2);
    expect(row.expectedCount).toBe(8);
    expect(row.completionRate).toBeCloseTo(2 / 8);
  });

  it("有周期：起始前的月份没做不上榜；无 until 也不回溯", () => {
    const p = proj({
      id: 4,
      title: "健身",
      description: '{"start":"2026-11-15","freq":"daily"}',
    });
    const oct: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-10-01"),
      endDate: localIsoToTs("2026-10-31") + DAY_MS - 1,
    };
    const octResult = computeMonthCheckin({
      activities: [],
      todos: [],
      projects: [p],
      range: oct,
      todayIso: TODAY,
    });
    expect(octResult.rows).toHaveLength(0);

    const nov: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-11-01"),
      endDate: localIsoToTs("2026-11-30") + DAY_MS - 1,
    };
    const novResult = computeMonthCheckin({
      activities: [],
      todos: [],
      projects: [p],
      range: nov,
      todayIso: TODAY,
    });
    expect(novResult.rows).toHaveLength(1);
    expect(novResult.rows[0].projectId).toBe(4);
    // 11-01 ~ 11-14 未开始：淡圈占位；11-15 起每天计划
    expect(novResult.rows[0].cells[0]).toBe("blank");
    expect(novResult.rows[0].cells[14]).toBe("miss");
  });

  it("有周期：起始前做了仍涂上，该月也上榜；次数不进应到", () => {
    const p = proj({
      id: 5,
      title: "健身",
      description: '{"start":"2026-11-15","freq":"daily"}',
    });
    const activities = [act({ id: 40, projectId: 5, status: "done" })];
    const todos = [todo({ id: ts("2026-11-10"), activityId: 40, status: "done" })];
    const nov: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-11-01"),
      endDate: localIsoToTs("2026-11-30") + DAY_MS - 1,
    };
    const result = computeMonthCheckin({
      activities,
      todos,
      projects: [p],
      range: nov,
      todayIso: TODAY,
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].cells[9]).toBe("done"); // 11-10 在 start 前
    expect(result.rows[0].doneCount).toBe(0);
    expect(result.rows[0].expectedCount).toBe(16); // 11-15..11-30

    const oct: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-10-01"),
      endDate: localIsoToTs("2026-10-31") + DAY_MS - 1,
    };
    const octActs = [act({ id: 41, projectId: 5, status: "done" })];
    const octTodos = [todo({ id: ts("2026-10-20"), activityId: 41, status: "done" })];
    const octResult = computeMonthCheckin({
      activities: octActs,
      todos: octTodos,
      projects: [p],
      range: oct,
      todayIso: TODAY,
    });
    expect(octResult.rows).toHaveLength(1);
    expect(octResult.rows[0].cells[19]).toBe("done"); // 10-20
  });

  it("无周期：本月有 done 才上榜；空文件夹不上", () => {
    const plain = proj({ id: 2, title: "写书" });
    const empty = proj({ id: 3, title: "空项目" });
    const activities = [
      act({ id: 20, projectId: 2, dueDate: ts("2026-11-20"), status: "done" }),
      act({ id: 21, projectId: 2, dueDate: ts("2026-11-20"), status: "done" }),
      act({ id: 22, projectId: 3, dueDate: ts("2026-11-24"), status: "ongoing" }),
    ];
    const todos = [
      todo({ id: ts("2026-11-24"), activityId: 20, status: "done" }),
      todo({ id: ts("2026-11-26"), activityId: 21, status: "done" }),
    ];
    const result = computeMonthCheckin({
      activities,
      todos,
      projects: [plain, empty],
      range: RANGE,
      todayIso: TODAY,
    });
    expect(result.rows.map((r) => r.projectId)).toEqual([2]);
    expect(result.rows[0].kind).toBe("plain");
    expect(result.rows[0].cells[1]).toBe("done"); // 24
    expect(result.rows[0].cells[0]).toBe("blank");
    expect(result.rows[0].doneCount).toBe(2);
    expect(result.rows[0].completionRate).toBeNull();
  });

  it("无周期：手填当月 progress 显示为百分比；有进度则 0 次也上榜", () => {
    const tracked = proj({ id: 21, title: "写书", description: '{"progress":{"2026-11":40}}' });
    const result = computeMonthCheckin({
      activities: [],
      todos: [],
      projects: [tracked],
      range: RANGE,
      todayIso: TODAY,
    });
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].doneCount).toBe(0);
    expect(result.rows[0].completionRate).toBeCloseTo(0.4);
  });

  it("月重复：同月非安排日完成也进次数", () => {
    const p = proj({
      id: 11,
      title: "房租",
      description: '{"start":"2026-11-15","freq":"monthly"}',
    });
    const activities = [act({ id: 110, projectId: 11, status: "done" })];
    const todos = [todo({ id: ts("2026-11-20"), activityId: 110, status: "done" })];
    const nov: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-11-01"),
      endDate: localIsoToTs("2026-11-30") + DAY_MS - 1,
    };
    const result = computeMonthCheckin({
      activities,
      todos,
      projects: [p],
      range: nov,
      todayIso: TODAY,
    });
    expect(result.rows[0].cells[19]).toBe("done"); // 11-20 涂上
    expect(result.rows[0].cells[14]).toBe("miss"); // 11-15 安排日未做
    expect(result.rows[0].doneCount).toBe(1);
    expect(result.rows[0].expectedCount).toBe(1);
  });

  it("周重复：同一 ISO 周完成即可；跨月也算", () => {
    const p = proj({
      id: 12,
      title: "周会",
      description: '{"start":"2026-10-01","freq":"weekly","weekdays":[5]}',
    });
    // 2026-10-30 周五安排；2026-11-01 周日仍属该 ISO 周
    const activities = [act({ id: 120, projectId: 12, status: "done" })];
    const todos = [todo({ id: ts("2026-11-01"), activityId: 120, status: "done" })];
    const oct: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-10-01"),
      endDate: localIsoToTs("2026-10-31") + DAY_MS - 1,
    };
    const result = computeMonthCheckin({
      activities,
      todos,
      projects: [p],
      range: oct,
      todayIso: TODAY,
    });
    const row = result.rows[0];
    expect(row.expectedCount).toBeGreaterThan(0);
    expect(row.doneCount).toBe(1);
    expect(row.cells[29]).toBe("miss"); // 10-30 安排日未做，但该周已完成
  });

  it("年重复：安排月可计入同年其它月的完成", () => {
    const p = proj({
      id: 13,
      title: "年检",
      description: '{"start":"2026-04-15","freq":"yearly"}',
    });
    const activities = [act({ id: 130, projectId: 13, status: "done" })];
    const todos = [todo({ id: ts("2026-03-20"), activityId: 130, status: "done" })];
    const apr: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-04-01"),
      endDate: localIsoToTs("2026-04-30") + DAY_MS - 1,
    };
    const result = computeMonthCheckin({
      activities,
      todos,
      projects: [p],
      range: apr,
      todayIso: TODAY,
    });
    expect(result.rows[0].expectedCount).toBe(1);
    expect(result.rows[0].doneCount).toBe(1);
    expect(result.rows[0].cells[14]).toBe("miss"); // 4-15 安排日未做
  });

  it("年重复：当月无安排且无相关 Activity 不上榜", () => {
    const p = proj({
      id: 14,
      title: "年检",
      description: '{"start":"2026-04-15","freq":"yearly"}',
    });
    const dec: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-12-01"),
      endDate: localIsoToTs("2026-12-31") + DAY_MS - 1,
    };
    const empty = computeMonthCheckin({
      activities: [],
      todos: [],
      projects: [p],
      range: dec,
      todayIso: "2026-12-25",
    });
    expect(empty.rows).toHaveLength(0);

    const activities = [act({ id: 140, projectId: 14, status: "ongoing", dueDate: ts("2026-12-10") })];
    const withAct = computeMonthCheckin({
      activities,
      todos: [],
      projects: [p],
      range: dec,
      todayIso: "2026-12-25",
    });
    expect(withAct.rows).toHaveLength(1);

    const apr: DateRange = {
      type: "custom",
      startDate: localIsoToTs("2026-04-01"),
      endDate: localIsoToTs("2026-04-30") + DAY_MS - 1,
    };
    const dueMonth = computeMonthCheckin({
      activities: [],
      todos: [],
      projects: [p],
      range: apr,
      todayIso: "2026-12-25",
    });
    expect(dueMonth.rows).toHaveLength(1);
  });
});

describe("长线 computeProjectYearDots", () => {
  it("T 按 Todo.id、S 按 dueRange；ongoing 无点", () => {
    const p = proj({ id: 1, title: "健身", description: '{"start":"2026-01-01","freq":"weekly","weekdays":[1]}' });
    const activities = [
      act({ id: 30, projectId: 1, dueDate: ts("2026-11-20"), status: "done" }),
      act({
        id: 31,
        projectId: 1,
        class: "S",
        dueRange: [ts("2026-11-25"), "60"],
        status: "done",
      }),
      act({ id: 32, projectId: 1, dueDate: ts("2026-11-24"), status: "ongoing" }),
    ];
    const todos = [
      todo({ id: ts("2026-11-23"), activityId: 30, status: "done" }),
      todo({ id: ts("2026-11-24"), activityId: 32, status: "ongoing" }),
    ];
    const dots = computeProjectYearDots({
      activities,
      todos,
      project: p,
      todayIso: TODAY,
    });
    expect(dots[0]?.iso).toBe("2026-01-01");
    expect(dots[dots.length - 1]?.iso).toBe(TODAY);
    expect(dots.find((d) => d.iso === "2026-11-23")?.done).toBe(true);
    expect(dots.find((d) => d.iso === "2026-11-24")?.done).toBe(false);
    expect(dots.find((d) => d.iso === "2026-11-25")?.done).toBe(true);
  });

  it("起始前的完成日也画进长线", () => {
    const p = proj({ id: 6, title: "健身", description: '{"start":"2026-11-15","freq":"daily"}' });
    const activities = [act({ id: 50, projectId: 6, status: "done" })];
    const todos = [todo({ id: ts("2026-11-10"), activityId: 50, status: "done" })];
    const dots = computeProjectYearDots({
      activities,
      todos,
      project: p,
      todayIso: TODAY,
    });
    expect(dots[0]?.iso).toBe("2026-11-10");
    expect(dots[0]?.done).toBe(true);
    expect(dots.find((d) => d.iso === "2026-11-14")?.done).toBe(false);
    expect(dots[dots.length - 1]?.iso).toBe(TODAY);
  });
});

describe("长线 computeProjectLongDots", () => {
  it("月重复：一个月一颗；完成按日历月", () => {
    const p = proj({ id: 7, title: "房租", description: '{"start":"2026-01-15","freq":"monthly"}' });
    const activities = [act({ id: 70, projectId: 7, status: "done" })];
    const todos = [todo({ id: ts("2026-03-20"), activityId: 70, status: "done" })];
    const dots = computeProjectLongDots({
      activities,
      todos,
      project: p,
      todayIso: TODAY,
    });
    expect(dots).toHaveLength(11);
    expect(dots[0]?.jumpIso).toBe("2026-01-15");
    expect(dots[0]?.scheduled).toBe(true);
    expect(dots.find((d) => d.jumpIso.startsWith("2026-03"))?.done).toBe(true);
    expect(dots.find((d) => d.jumpIso.startsWith("2026-02"))?.done).toBe(false);
  });

  it("年重复：一年一颗；完成月漂了则跳到实际完成月", () => {
    const p = proj({ id: 8, title: "年检", description: '{"start":"2024-04-15","freq":"yearly"}' });
    const activities = [
      act({ id: 80, projectId: 8, status: "done" }),
      act({ id: 81, projectId: 8, status: "done" }),
    ];
    const todos = [
      todo({ id: ts("2025-03-20"), activityId: 80, status: "done" }),
      todo({ id: ts("2025-05-02"), activityId: 81, status: "done" }),
    ];
    const dots = computeProjectLongDots({
      activities,
      todos,
      project: p,
      todayIso: TODAY,
    });
    expect(dots.map((d) => d.iso)).toEqual(["2024", "2025", "2026"]);
    const y2025 = dots.find((d) => d.iso === "2025");
    expect(y2025?.done).toBe(true);
    // 两次完成里取离 4/15 更近的 5/2
    expect(y2025?.jumpIso).toBe("2025-05-02");
    const y2026 = dots.find((d) => d.iso === "2026");
    expect(y2026?.done).toBe(false);
    expect(y2026?.jumpIso).toBe("2026-04-15");
  });
});
