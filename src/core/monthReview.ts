import type { Activity } from "@/core/types/Activity";

/** 隐藏月回顾标题：month-review:YYYY-MM */
export const MONTH_REVIEW_TITLE_PREFIX = "month-review:" as const;

const MONTH_KEY_RE = /^\d{4}-\d{2}$/;

/**
 * 13 位稳定 id 底数。8e12 ≈ 2223 年，避开日常 Date.now() 与 ledger 日初。
 * Activity / Task 同号：BASE + YYYYMM，如 2026-12 → 8000000202612
 */
export const MONTH_REVIEW_ID_BASE = 8_000_000_000_000;

export function monthReviewTitle(monthKey: string): string {
  return `${MONTH_REVIEW_TITLE_PREFIX}${monthKey}`;
}

/** 该月回顾的稳定 Activity/Task id；非法 monthKey 返回 null */
export function monthReviewStableId(monthKey: string): number | null {
  if (!MONTH_KEY_RE.test(monthKey)) return null;
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return null;
  return MONTH_REVIEW_ID_BASE + year * 100 + month;
}

export function parseMonthReviewTitle(title?: string | null): string | null {
  if (!title?.startsWith(MONTH_REVIEW_TITLE_PREFIX)) return null;
  const key = title.slice(MONTH_REVIEW_TITLE_PREFIX.length);
  return MONTH_KEY_RE.test(key) ? key : null;
}

/** 月回顾隐藏收口：首页 / Search / 归堆都走这里 */
export function isMonthReviewActivity(activity: Pick<Activity, "title"> | null | undefined): boolean {
  return parseMonthReviewTitle(activity?.title) != null;
}
