import { describe, it, expect } from "vitest";
import {
  parseRepeatRule,
  buildRepeatRuleJson,
  isRepeatOpen,
  compareProjectsBySelectorOrder,
  attachRuleIconColor,
  projectAttachIconColor,
  attachHoverTitle,
  isRepeatDueOn,
  nextRepeatDueOn,
  nextRepeatDueForDisplay,
  collectDueRepeatInstances,
  localIsoToTs,
} from "@/services/project/repeatRule";
import type { Activity } from "@/core/types/Activity";
import type { Project } from "@/core/types/Project";
import type { RepeatRule } from "@/services/project/repeatRule";

describe("parseRepeatRule 鸭子类型", () => {
  it("空/非 JSON/数组 → null（普通文件夹）", () => {
    expect(parseRepeatRule(undefined)).toBeNull();
    expect(parseRepeatRule("")).toBeNull();
    expect(parseRepeatRule("not-json")).toBeNull();
    expect(parseRepeatRule("[1,2]")).toBeNull();
    expect(parseRepeatRule("{}")).toBeNull();
  });

  it("缺 start 或 freq 非法 → null", () => {
    expect(parseRepeatRule('{"freq":"daily"}')).toBeNull();
    expect(parseRepeatRule('{"start":"2026-11-01"}')).toBeNull();
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"hourly"}')).toBeNull();
    expect(parseRepeatRule('{"start":"2026/11/01","freq":"daily"}')).toBeNull();
  });

  it("kind / estPomoI / Schedule 字段；非法 estPomo 丢弃；缺省 kind=T", () => {
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily","estPomoI":"3"}')).toEqual({
      start: "2026-11-01",
      freq: "daily",
      estPomoI: "3",
    });
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily","estPomoI":"9"}')).toEqual({
      start: "2026-11-01",
      freq: "daily",
    });
    expect(
      parseRepeatRule('{"start":"2026-11-01","freq":"weekly","kind":"S","time":"14:30","durationMin":"50","location":"诊所"}'),
    ).toEqual({
      start: "2026-11-01",
      freq: "weekly",
      kind: "S",
      time: "14:30",
      durationMin: "50",
      location: "诊所",
    });
  });

  it("build：S 写出 kind 等；T 只写合法 estPomoI", () => {
    expect(buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", estPomoI: "2" })).toBe(
      '{"start":"2026-11-01","freq":"daily","estPomoI":"2"}',
    );
    expect(
      buildRepeatRuleJson({
        start: "2026-11-01",
        freq: "weekly",
        kind: "S",
        time: "9:00",
        durationMin: "45",
        location: "A",
        estPomoI: "3", // S 不写番茄
      }),
    ).toBe('{"start":"2026-11-01","freq":"weekly","kind":"S","durationMin":"45","time":"9:00","location":"A"}');
  });


  it("最小合法规则", () => {
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily"}')).toEqual({ start: "2026-11-01", freq: "daily" });
  });

  it("全字段 + 非法值过滤", () => {
    const raw = JSON.stringify({
      start: "2026-11-01",
      freq: "weekly",
      interval: 2,
      weekdays: [1, 3, 3, 9, -1, 5],
      until: "2027-01-01",
      name: "  晨间拉伸  ",
    });
    expect(parseRepeatRule(raw)).toEqual({
      start: "2026-11-01",
      freq: "weekly",
      interval: 2,
      weekdays: [1, 3, 5],
      until: "2027-01-01",
      name: "晨间拉伸",
    });
  });

  it("interval 缺省/非法不进规则", () => {
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily","interval":0}')).toEqual({ start: "2026-11-01", freq: "daily" });
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily","interval":1.5}')).toEqual({ start: "2026-11-01", freq: "daily" });
  });

  it("auto：布尔才进规则", () => {
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily"}')).toEqual({ start: "2026-11-01", freq: "daily" });
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily","auto":false}')).toEqual({
      start: "2026-11-01",
      freq: "daily",
      auto: false,
    });
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily","auto":"no"}')).toEqual({ start: "2026-11-01", freq: "daily" });
  });
});

describe("buildRepeatRuleJson", () => {
  it("与 parse 往返一致，且省略缺省值", () => {
    const json = buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", interval: 1 });
    expect(json).toBe('{"start":"2026-11-01","freq":"daily"}');
    expect(parseRepeatRule(json)).toEqual({ start: "2026-11-01", freq: "daily" });
  });

  it("weekdays 排序输出；空数组也写出", () => {
    const json = buildRepeatRuleJson({ start: "2026-11-01", freq: "weekly", weekdays: [5, 1, 3], until: null, name: "课" });
    expect(json).toBe('{"start":"2026-11-01","freq":"weekly","weekdays":[1,3,5],"until":null,"name":"课"}');
    expect(buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", weekdays: [] })).toBe(
      '{"start":"2026-11-01","freq":"daily","weekdays":[]}',
    );
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"daily","weekdays":[]}')).toEqual({
      start: "2026-11-01",
      freq: "daily",
      weekdays: [],
    });
  });

  it("auto 只写 false，且与 parse 往返", () => {
    expect(buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", auto: true })).toBe('{"start":"2026-11-01","freq":"daily"}');
    const json = buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", auto: false });
    expect(json).toBe('{"start":"2026-11-01","freq":"daily","auto":false}');
    expect(parseRepeatRule(json)?.auto).toBe(false);
  });

  it("color / colorLock 往返保留", () => {
    const json = buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", color: "#112233", colorLock: true });
    expect(json).toBe('{"start":"2026-11-01","freq":"daily","color":"#112233","colorLock":true}');
    expect(parseRepeatRule(json)).toEqual({ start: "2026-11-01", freq: "daily", color: "#112233", colorLock: true });
  });
});

describe("isRepeatOpen", () => {
  it("无规则 / 无 until / until 未到期 → open", () => {
    expect(isRepeatOpen(null, "2026-11-30")).toBe(true);
    expect(isRepeatOpen({ start: "2026-11-01", freq: "daily" }, "2026-11-30")).toBe(true);
    expect(isRepeatOpen({ start: "2026-11-01", freq: "daily", until: null }, "2026-11-30")).toBe(true);
    expect(isRepeatOpen({ start: "2026-11-01", freq: "daily", until: "2026-11-30" }, "2026-11-30")).toBe(true);
  });

  it("until 已过 → 不 open", () => {
    expect(isRepeatOpen({ start: "2026-11-01", freq: "daily", until: "2026-11-29" }, "2026-11-30")).toBe(false);
  });
});

describe("attachHoverTitle", () => {
  it("拼出已有的项目名、标签、频次；都没有才用 fallback", () => {
    expect(
      attachHoverTitle({
        projectTitle: "读书",
        tagName: "学习",
        description: '{"start":"2026-11-01","freq":"weekly"}',
        fallback: "归属项目 / 周期规则",
      }),
    ).toBe("读书 · 学习 · weekly");
    expect(attachHoverTitle({ projectTitle: "读书", fallback: "归属项目 / 周期规则" })).toBe("读书");
    expect(attachHoverTitle({ fallback: "归属项目 / 周期规则" })).toBe("归属项目 / 周期规则");
  });
});

describe("attachRuleIconColor", () => {
  it("无规则黑；auto 关橙；缺省或开着蓝", () => {
    expect(attachRuleIconColor(undefined)).toBe("var(--color-text-primary)");
    expect(attachRuleIconColor('{"start":"2026-11-01","freq":"daily","auto":false}')).toBe("var(--color-orange)");
    expect(attachRuleIconColor('{"start":"2026-11-01","freq":"daily"}')).toBe("var(--color-blue)");
  });
});

describe("projectAttachIconColor", () => {
  it("无智能标签浅灰；有标签再套规则色", () => {
    expect(projectAttachIconColor('{"start":"2026-11-01","freq":"daily"}', null)).toBe("var(--color-text-secondary)");
    expect(projectAttachIconColor(undefined, 12)).toBe("var(--color-text-primary)");
    expect(projectAttachIconColor('{"start":"2026-11-01","freq":"daily","auto":false}', 12)).toBe("var(--color-orange)");
    expect(projectAttachIconColor('{"start":"2026-11-01","freq":"daily"}', 12)).toBe("var(--color-blue)");
  });
});

describe("compareProjectsBySelectorOrder", () => {
  const today = "2026-11-30";
  const closed = { id: 1, description: '{"start":"2026-11-01","freq":"daily","until":"2026-11-29"}' };
  const openLate = { id: 20, description: '{"start":"2026-11-01","freq":"daily"}' };
  const openEarly = { id: 5, description: undefined };

  it("open 在前；同为 open 时 id 小的在前（无规则也算 open）", () => {
    expect(compareProjectsBySelectorOrder(closed, openLate, today)).toBeGreaterThan(0);
    expect(compareProjectsBySelectorOrder(openLate, openEarly, today)).toBeGreaterThan(0);
    expect(compareProjectsBySelectorOrder(openEarly, openLate, today)).toBeLessThan(0);
  });
});

// 日期锚点：2026-11-30 周一；2026-11-29 周日；2026-12-07/14 周一；2026-12-02/09 周三
describe("isRepeatDueOn", () => {
  it("daily：start 前不命中，start 当日命中，interval 2 隔天命中", () => {
    const every = { start: "2026-11-30", freq: "daily" } as const;
    expect(isRepeatDueOn(every, "2026-11-29")).toBe(false);
    expect(isRepeatDueOn(every, "2026-11-30")).toBe(true);
    expect(isRepeatDueOn(every, "2026-12-01")).toBe(true);

    const every2 = { start: "2026-11-30", freq: "daily", interval: 2 } as const;
    expect(isRepeatDueOn(every2, "2026-12-01")).toBe(false);
    expect(isRepeatDueOn(every2, "2026-12-02")).toBe(true);
  });

  it("daily + weekdays：只命中指定星期", () => {
    const monWed: RepeatRule = { start: "2026-11-30", freq: "daily", weekdays: [1, 3] };
    expect(isRepeatDueOn(monWed, "2026-11-30")).toBe(true); // 周一
    expect(isRepeatDueOn(monWed, "2026-12-01")).toBe(false); // 周二
    expect(isRepeatDueOn(monWed, "2026-12-02")).toBe(true); // 周三
  });

  it("weekly：未选 weekdays → 永不命中（不再默认跟 start 星期）", () => {
    const rule = { start: "2026-11-30", freq: "weekly" } as const;
    expect(isRepeatDueOn(rule, "2026-11-30")).toBe(false);
    expect(isRepeatDueOn(rule, "2026-12-07")).toBe(false);
    expect(nextRepeatDueOn(rule, "2026-11-30")).toBeNull();
  });

  it("weekly + weekdays：同周多一天；interval 2 按周隔", () => {
    const wed: RepeatRule = { start: "2026-11-30", freq: "weekly", weekdays: [3] };
    expect(isRepeatDueOn(wed, "2026-12-02")).toBe(true); // 本周三
    expect(isRepeatDueOn(wed, "2026-12-09")).toBe(true); // 下周三
    expect(isRepeatDueOn(wed, "2026-12-07")).toBe(false); // 周一不在名单

    const biweekly: RepeatRule = { start: "2026-11-30", freq: "weekly", interval: 2, weekdays: [1] };
    expect(isRepeatDueOn(biweekly, "2026-12-07")).toBe(false); // +1 周
    expect(isRepeatDueOn(biweekly, "2026-12-14")).toBe(true); // +2 周
  });

  it("monthly：按号对齐；31 号平月凑月末（每期只中一天）；interval 3 隔三月", () => {
    const mid = { start: "2026-01-15", freq: "monthly" } as const;
    expect(isRepeatDueOn(mid, "2026-02-15")).toBe(true);
    expect(isRepeatDueOn(mid, "2026-02-14")).toBe(false);

    const d31 = { start: "2026-01-31", freq: "monthly" } as const;
    expect(isRepeatDueOn(d31, "2026-02-28")).toBe(true); // 2 月无 31 → 凑月末
    expect(isRepeatDueOn(d31, "2026-02-27")).toBe(false); // 凑也只中一天
    expect(isRepeatDueOn(d31, "2026-03-31")).toBe(true); // 有 31 的月正常中 31
    expect(isRepeatDueOn(d31, "2026-03-30")).toBe(false);

    const q = { start: "2026-01-15", freq: "monthly", interval: 3 } as const;
    expect(isRepeatDueOn(q, "2026-02-15")).toBe(false);
    expect(isRepeatDueOn(q, "2026-04-15")).toBe(true);
  });

  it("yearly：同月日；interval 2 隔年；2/29 平年凑 2/28、闰年只中 2/29", () => {
    const y = { start: "2026-03-05", freq: "yearly" } as const;
    expect(isRepeatDueOn(y, "2027-03-05")).toBe(true);
    expect(isRepeatDueOn(y, "2027-03-06")).toBe(false);

    const y2 = { start: "2026-03-05", freq: "yearly", interval: 2 } as const;
    expect(isRepeatDueOn(y2, "2027-03-05")).toBe(false);
    expect(isRepeatDueOn(y2, "2028-03-05")).toBe(true);

    const leap = { start: "2024-02-29", freq: "yearly" } as const;
    expect(isRepeatDueOn(leap, "2025-02-28")).toBe(true); // 平年凑 2/28
    expect(isRepeatDueOn(leap, "2028-02-29")).toBe(true); // 闰年中 2/29
    expect(isRepeatDueOn(leap, "2028-02-28")).toBe(false); // 闰年不中 2/28
  });

  it("until 边界：含当日，过期不命中", () => {
    const rule = { start: "2026-11-30", freq: "daily", until: "2026-12-01" } as const;
    expect(isRepeatDueOn(rule, "2026-12-01")).toBe(true);
    expect(isRepeatDueOn(rule, "2026-12-02")).toBe(false);
  });
});

describe("collectDueRepeatInstances", () => {
  const TODAY = "2026-11-30"; // 周一
  const todayTs = localIsoToTs(TODAY);

  function mkProject(id: number, description?: string, deleted = false, status: Project["status"] = ""): Project {
    return { id, title: `P${id}`, description, status, parentId: null, synced: false, lastModified: id, deleted };
  }

  function mkActivity(over: Partial<Activity> & { id: number }): Activity {
    return {
      title: `A${over.id}`,
      class: "T",
      parentId: null,
      synced: false,
      deleted: false,
      lastModified: over.id,
      ...over,
    };
  }

  const dailyJson = '{"start":"2026-11-30","freq":"daily"}';

  it("命中且无实例 → 收集；name 优先，缺省用文件夹名", () => {
    const projects = [
      mkProject(1, dailyJson),
      mkProject(2, '{"start":"2026-11-30","freq":"daily","name":"晨间拉伸"}'),
    ];
    expect(collectDueRepeatInstances(projects, [], TODAY)).toEqual([
      { projectId: 1, title: "P1" },
      { projectId: 2, title: "晨间拉伸" },
    ]);
  });

  it("幂等：已有未删根 T 当日实例 → 跳过", () => {
    const projects = [mkProject(1, dailyJson)];
    const acts = [mkActivity({ id: 100, projectId: 1, dueDate: todayTs })];
    expect(collectDueRepeatInstances(projects, acts, TODAY)).toEqual([]);
  });

  it("子级 / 错 class 不算；已删当日根仍占位，勿再补", () => {
    const projects = [mkProject(1, dailyJson)];
    const child = mkActivity({ id: 100, projectId: 1, dueDate: todayTs, parentId: 999 });
    expect(collectDueRepeatInstances(projects, [child], TODAY)).toHaveLength(1);

    // 规则缺省 T：已有 S 不算幂等
    const sClass = mkActivity({ id: 101, projectId: 1, class: "S", dueRange: [todayTs, "30"] });
    expect(collectDueRepeatInstances(projects, [sClass], TODAY)).toHaveLength(1);

    // 用户删掉今天那条 = 今天不做；已删仍算当日已有
    const deleted = mkActivity({ id: 102, projectId: 1, dueDate: todayTs, deleted: true });
    expect(collectDueRepeatInstances(projects, [deleted], TODAY)).toEqual([]);
  });

  it("kind S：已有当日根 S 则跳过；仅有 T 仍收集", () => {
    const projects = [mkProject(1, '{"start":"2026-11-30","freq":"daily","kind":"S","time":"10:00","durationMin":"50"}')];
    const sDone = mkActivity({ id: 101, projectId: 1, class: "S", dueRange: [todayTs, "50"] });
    expect(collectDueRepeatInstances(projects, [sDone], TODAY)).toEqual([]);
    const tOnly = mkActivity({ id: 102, projectId: 1, dueDate: todayTs });
    expect(collectDueRepeatInstances(projects, [tOnly], TODAY)).toHaveLength(1);
  });


  it("实例主到期在昨天 → 不算当日，仍收集（漏日不补，各管各天）", () => {
    const projects = [mkProject(1, dailyJson)];
    const yesterday = mkActivity({ id: 100, projectId: 1, dueDate: localIsoToTs("2026-11-29") });
    expect(collectDueRepeatInstances(projects, [yesterday], TODAY)).toHaveLength(1);
  });

  it("P 已删 / 无规则 / 当日不命中 → 跳过", () => {
    const projects = [
      mkProject(1, dailyJson, true), // 已删
      mkProject(2, undefined), // 无 description
      mkProject(3, '{"color":"#eeeeee"}'), // 仅项目色，无周期
      mkProject(4, '{"start":"2026-12-01","freq":"daily"}'), // 明天才开始
      mkProject(5, '{"start":"2026-11-30","freq":"daily","until":"2026-11-29"}'), // until 早于 start，永不命中
    ];
    expect(collectDueRepeatInstances(projects, [], TODAY)).toEqual([]);
  });

  it("auto:false 暂停补条（规则仍有效）", () => {
    const paused = [mkProject(1, '{"start":"2026-11-30","freq":"daily","auto":false}')];
    expect(collectDueRepeatInstances(paused, [], TODAY)).toEqual([]);
    // 显式 auto:true 与缺省行为一致
    const on = [mkProject(2, '{"start":"2026-11-30","freq":"daily","auto":true}')];
    expect(collectDueRepeatInstances(on, [], TODAY)).toHaveLength(1);
  });

  it("status=done 跳过补条（规则可保留）", () => {
    const done = [mkProject(1, dailyJson, false, "done")];
    expect(collectDueRepeatInstances(done, [], TODAY)).toEqual([]);
  });
});

describe("nextRepeatDueForDisplay", () => {
  const daily: RepeatRule = { start: "2026-12-01", freq: "daily" };

  it("今天已补过则从明天起；还没补则仍是今天", () => {
    expect(nextRepeatDueForDisplay(daily, "2026-12-15", true)).toBe("2026-12-16");
    expect(nextRepeatDueForDisplay(daily, "2026-12-15", false)).toBe("2026-12-15");
  });

  it("今天不是命中日：已补标记不改起点", () => {
    const everyOther: RepeatRule = { start: "2026-12-14", freq: "daily", interval: 2 };
    expect(nextRepeatDueForDisplay(everyOther, "2026-12-15", true)).toBe("2026-12-16");
  });
});

describe("nextRepeatDueOn", () => {
  it("daily：from 命中即 from；from < start 抬到 start；interval 对齐", () => {
    expect(nextRepeatDueOn({ start: "2026-11-30", freq: "daily" }, "2026-11-30")).toBe("2026-11-30");
    expect(nextRepeatDueOn({ start: "2026-11-30", freq: "daily" }, "2026-01-01")).toBe("2026-11-30");
    expect(nextRepeatDueOn({ start: "2026-11-30", freq: "daily", interval: 2 }, "2026-12-01")).toBe("2026-12-02");
  });

  it("weekly + weekdays：命中周内的下一个指定星期", () => {
    const wed: RepeatRule = { start: "2026-11-30", freq: "weekly", weekdays: [3] };
    expect(nextRepeatDueOn(wed, "2026-12-02")).toBe("2026-12-02"); // 周三当天
    expect(nextRepeatDueOn(wed, "2026-12-03")).toBe("2026-12-09"); // 下周三
  });

  it("monthly：凑月末的候选也按 clamp 出", () => {
    const d31: RepeatRule = { start: "2026-01-31", freq: "monthly" };
    expect(nextRepeatDueOn(d31, "2026-02-01")).toBe("2026-02-28");
    expect(nextRepeatDueOn(d31, "2026-02-28")).toBe("2026-02-28");
    expect(nextRepeatDueOn(d31, "2026-03-01")).toBe("2026-03-31");
    // 当月号已过 → 下一期
    const d15: RepeatRule = { start: "2026-01-15", freq: "monthly" };
    expect(nextRepeatDueOn(d15, "2026-01-16")).toBe("2026-02-15");
  });

  it("yearly：闰年/平年各自凑", () => {
    const leap: RepeatRule = { start: "2024-02-29", freq: "yearly" };
    expect(nextRepeatDueOn(leap, "2025-01-01")).toBe("2025-02-28");
    expect(nextRepeatDueOn(leap, "2028-01-01")).toBe("2028-02-29");
  });

  it("until 与「永不命中」：返回 null", () => {
    expect(nextRepeatDueOn({ start: "2026-11-30", freq: "daily", until: "2026-12-01" }, "2026-12-01")).toBe("2026-12-01");
    expect(nextRepeatDueOn({ start: "2026-11-30", freq: "daily", until: "2026-12-01" }, "2026-12-02")).toBeNull();
    // start 周一、每 7 天但只周二：永远不会命中
    const never: RepeatRule = { start: "2026-11-30", freq: "daily", interval: 7, weekdays: [2] };
    expect(nextRepeatDueOn(never, "2026-11-30")).toBeNull();
  });
});
