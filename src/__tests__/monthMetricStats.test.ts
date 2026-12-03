import { describe, expect, it } from "vitest";
import {
  calendarDaysInRange,
  lifetimeSum,
  monthAvgOfDays,
  monthDailyAvg,
  monthSum,
} from "@/services/chart/monthMetricStats";
import type { DateRange } from "@/core/types/ChartConfig";

describe("monthMetricStats", () => {
  const june: DateRange = {
    type: "custom",
    startDate: new Date(2024, 5, 1, 0, 0, 0).getTime(),
    endDate: new Date(2024, 5, 30, 23, 59, 59).getTime(),
  };

  const dayMap = new Map([
    ["2024-05-31", 9],
    ["2024-06-01", 2],
    ["2024-06-02", 4],
    ["2024-06-15", 6],
    ["2024-07-01", 8],
  ]);

  it("calendarDaysInRange counts full month days", () => {
    expect(calendarDaysInRange(june)).toBe(30);
  });

  it("monthSum only includes days inside range", () => {
    expect(monthSum(dayMap, june)).toBe(12);
  });

  it("monthAvgOfDays averages recorded days only", () => {
    expect(monthAvgOfDays(dayMap, june)).toBe(4);
  });

  it("monthDailyAvg divides by calendar days", () => {
    expect(monthDailyAvg(dayMap, june)).toBeCloseTo(12 / 30, 5);
  });

  it("lifetimeSum totals all keys", () => {
    expect(lifetimeSum(dayMap)).toBe(29);
  });
});
