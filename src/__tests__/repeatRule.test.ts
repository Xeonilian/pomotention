import { describe, it, expect } from "vitest";
import {
  parseRepeatRule,
  buildRepeatRuleJson,
  isRepeatOpen,
  parseSelectorQuery,
  isRepeatDueOn,
  nextRepeatDueOn,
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
    expect(parseRepeatRule("随便写的散文")).toBeNull();
    expect(parseRepeatRule("[1,2]")).toBeNull();
    expect(parseRepeatRule("{}")).toBeNull();
  });

  it("缺 start 或 freq 非法 → null", () => {
    expect(parseRepeatRule('{"freq":"daily"}')).toBeNull();
    expect(parseRepeatRule('{"start":"2026-11-01"}')).toBeNull();
    expect(parseRepeatRule('{"start":"2026-11-01","freq":"hourly"}')).toBeNull();
    expect(parseRepeatRule('{"start":"2026/11/01","freq":"daily"}')).toBeNull();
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

  it("weekdays 排序输出", () => {
    const json = buildRepeatRuleJson({ start: "2026-11-01", freq: "weekly", weekdays: [5, 1, 3], until: null, name: "课" });
    expect(json).toBe('{"start":"2026-11-01","freq":"weekly","weekdays":[1,3,5],"until":null,"name":"课"}');
  });

  it("auto 只写 false，且与 parse 往返", () => {
    expect(buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", auto: true })).toBe('{"start":"2026-11-01","freq":"daily"}');
    const json = buildRepeatRuleJson({ start: "2026-11-01", freq: "daily", auto: false });
    expect(json).toBe('{"start":"2026-11-01","freq":"daily","auto":false}');
    expect(parseRepeatRule(json)?.auto).toBe(false);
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

describe("parseSelectorQuery", () => {
  it("纯文本", () => {
    expect(parseSelectorQuery("心理咨询")).toEqual({ text: "心理咨询", freq: null, openOnly: false });
  });

  it("freq 关键词 + open: 组合", () => {
    expect(parseSelectorQuery("daily: open:")).toEqual({ text: "", freq: "daily", openOnly: true });
    expect(parseSelectorQuery("weekly: 英语 open:")).toEqual({ text: "英语", freq: "weekly", openOnly: true });
  });

  it("大小写不敏感；非关键词保留为文本", () => {
    expect(parseSelectorQuery("DAILY: Open:")).toEqual({ text: "", freq: "daily", openOnly: true });
    expect(parseSelectorQuery("day: 跑步")).toEqual({ text: "day: 跑步", freq: null, openOnly: false });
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

  it("weekly：weekdays 缺省 = start 的星期", () => {
    const rule = { start: "2026-11-30", freq: "weekly" } as const;
    expect(isRepeatDueOn(rule, "2026-12-07")).toBe(true); // 下周一
    expect(isRepeatDueOn(rule, "2026-12-02")).toBe(false); // 周三不是周一
  });

  it("weekly + weekdays：同周多一天；interval 2 按周隔", () => {
    const wed: RepeatRule = { start: "2026-11-30", freq: "weekly", weekdays: [3] };
    expect(isRepeatDueOn(wed, "2026-12-02")).toBe(true); // 本周三
    expect(isRepeatDueOn(wed, "2026-12-09")).toBe(true); // 下周三
    expect(isRepeatDueOn(wed, "2026-12-07")).toBe(false); // 周一不在名单

    const biweekly = { start: "2026-11-30", freq: "weekly", interval: 2 } as const;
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

  function mkProject(id: number, description?: string, deleted = false): Project {
    return { id, title: `P${id}`, description, parentId: null, synced: false, lastModified: id, deleted };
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

  it("子级 / S 类 / 已删实例都不算，仍收集", () => {
    const projects = [mkProject(1, dailyJson)];
    const child = mkActivity({ id: 100, projectId: 1, dueDate: todayTs, parentId: 999 });
    expect(collectDueRepeatInstances(projects, [child], TODAY)).toHaveLength(1);

    const sClass = mkActivity({ id: 101, projectId: 1, class: "S", dueRange: [todayTs, "30"] });
    expect(collectDueRepeatInstances(projects, [sClass], TODAY)).toHaveLength(1);

    const deleted = mkActivity({ id: 102, projectId: 1, dueDate: todayTs, deleted: true });
    expect(collectDueRepeatInstances(projects, [deleted], TODAY)).toHaveLength(1);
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
      mkProject(3, "散文描述"), // 非 JSON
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
