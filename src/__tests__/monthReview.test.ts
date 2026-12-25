import { describe, expect, it } from "vitest";
import { isMonthReviewActivity, monthReviewTitle, parseMonthReviewTitle } from "@/core/monthReview";
import { isGatherableActivity } from "@/services/project/smartGather";
import type { Activity } from "@/core/types/Activity";

function act(overrides: Partial<Activity>): Activity {
  return { id: 1, title: "A", class: "T", parentId: null, deleted: false, synced: false, lastModified: 0, ...overrides };
}

describe("monthReview identity", () => {
  it("标题绑定年月，普通活动不误判", () => {
    expect(monthReviewTitle("2026-11")).toBe("month-review:2026-11");
    expect(parseMonthReviewTitle("month-review:2026-11")).toBe("2026-11");
    expect(isMonthReviewActivity({ title: "month-review:2026-11" })).toBe(true);
    expect(isMonthReviewActivity({ title: "买菜" })).toBe(false);
  });

  it("智能归堆跳过月回顾", () => {
    expect(isGatherableActivity(act({ title: "month-review:2026-11" }))).toBe(false);
    expect(isGatherableActivity(act({ title: "买菜" }))).toBe(true);
  });
});
