import { describe, expect, it } from "vitest";
import type { Project } from "@/core/types/Project";
import { parseRepeatRule, buildRepeatRuleJson } from "@/services/project/repeatRule";
import {
  backfillUnlockedProjectColors,
  buildRepeatRuleJsonKeepPaint,
  descriptionAfterTagColor,
  isProjectColorOnlyDescription,
  projectDotColor,
  readProjectPaint,
  stripRepeatRuleKeepPaint,
  writeProjectPaint,
} from "@/services/project/projectColor";

describe("projectColor", () => {
  it("规则 JSON 往返保留 color / colorLock", () => {
    const json = buildRepeatRuleJson({
      start: "2026-11-01",
      freq: "daily",
      color: "#112233",
      colorLock: true,
    });
    expect(parseRepeatRule(json)).toMatchObject({ color: "#112233", colorLock: true });
  });

  it("无规则也可只写 color", () => {
    const json = writeProjectPaint("", { color: "#abcdef", colorLock: true });
    expect(isProjectColorOnlyDescription(json)).toBe(true);
    expect(parseRepeatRule(json)).toBeNull();
    expect(readProjectPaint(json)).toEqual({ color: "#abcdef", colorLock: true });
  });

  it("删规则留下颜色", () => {
    const desc = '{"start":"2026-11-01","freq":"daily","color":"#112233","colorLock":true}';
    expect(stripRepeatRuleKeepPaint(desc)).toBe('{"color":"#112233","colorLock":true}');
  });

  it("改色和删规则都保住 progress", () => {
    const desc = '{"color":"#112233","progress":{"2026-11":30}}';
    expect(writeProjectPaint(desc, { color: "#abcdef", colorLock: true })).toContain('"progress":{"2026-11":30}');
    const ruled = '{"start":"2026-11-01","freq":"daily","color":"#112233","progress":{"2026-11":30}}';
    expect(stripRepeatRuleKeepPaint(ruled)).toContain('"progress":{"2026-11":30}');
    expect(buildRepeatRuleJsonKeepPaint({ start: "2026-12-01", freq: "weekly" }, desc)).toContain('"progress":{"2026-11":30}');
  });

  it("写规则时带上已有项目色", () => {
    const json = buildRepeatRuleJsonKeepPaint({ start: "2026-12-01", freq: "weekly" }, '{"color":"#ff00aa"}');
    expect(json).toContain('"color":"#ff00aa"');
  });

  it("未锁定时跟标签底色；锁定后不改", () => {
    const tag = { color: "#111111", backgroundColor: "#eeeeee" };
    expect(descriptionAfterTagColor("", tag)).toBe('{"color":"#eeeeee"}');
    expect(descriptionAfterTagColor('{"color":"#eeeeee","colorLock":true}', tag)).toBeNull();
    expect(projectDotColor('{"color":"#eeeeee"}')).toBe("#eeeeee");
    expect(projectDotColor("")).toBeNull();
  });

  it("未锁定项目按所绑标签补色", () => {
    const writes: Array<{ id: number; description: string }> = [];
    const base = { title: "p", parentId: null, synced: true, lastModified: 0, deleted: false };
    backfillUnlockedProjectColors(
      [
        { ...base, id: 1, tagId: 9, description: "" },
        { ...base, id: 2, tagId: 9, description: '{"color":"#111111","colorLock":true}' },
      ] as Project[],
      () => ({ color: "#111111", backgroundColor: "#eeeeee" }),
      (id, description) => writes.push({ id, description }),
    );
    expect(writes).toEqual([{ id: 1, description: '{"color":"#eeeeee"}' }]);
  });
});
