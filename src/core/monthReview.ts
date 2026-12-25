import type { Activity } from "@/core/types/Activity";

/** 隐藏月回顾标题：month-review:YYYY-MM */
export const MONTH_REVIEW_TITLE_PREFIX = "month-review:" as const;

const MONTH_KEY_RE = /^\d{4}-\d{2}$/;

export function monthReviewTitle(monthKey: string): string {
  return `${MONTH_REVIEW_TITLE_PREFIX}${monthKey}`;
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
