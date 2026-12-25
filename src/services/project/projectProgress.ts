// projectProgress.ts — 无周期项目手填进度：description.progress 为 { "YYYY-MM": 0–100 }
// 有周期时仍暂存，删规则后恢复显示

import { parseRepeatRule } from "@/services/project/repeatRule";

const MONTH_KEY_RE = /^\d{4}-\d{2}$/;

export type ProjectProgressMap = Record<string, number>;

function asObject(description?: string | null): Record<string, unknown> | null {
  if (!description) return null;
  try {
    const raw = JSON.parse(description) as unknown;
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
    return raw as Record<string, unknown>;
  } catch {
    return null;
  }
}

function clampPct(n: number): number | null {
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/** 读 progress 字典；非法键值丢掉 */
export function readProjectProgress(description?: string | null): ProjectProgressMap {
  const o = asObject(description);
  if (!o || typeof o.progress !== "object" || o.progress === null || Array.isArray(o.progress)) return {};
  const out: ProjectProgressMap = {};
  for (const [k, v] of Object.entries(o.progress as Record<string, unknown>)) {
    if (!MONTH_KEY_RE.test(k)) continue;
    const pct = typeof v === "number" ? clampPct(v) : typeof v === "string" ? clampPct(Number(v)) : null;
    if (pct == null) continue;
    out[k] = pct;
  }
  return out;
}

export function hasProjectProgress(description?: string | null): boolean {
  return Object.keys(readProjectProgress(description)).length > 0;
}

/** 把 progress 并进已有 JSON；空字典则去掉该键 */
export function mergeProgressIntoDescription(description: string, progress: ProjectProgressMap): string {
  const o = asObject(description) ?? {};
  const keys = Object.keys(progress).sort();
  if (keys.length === 0) delete o.progress;
  else {
    const next: ProjectProgressMap = {};
    for (const k of keys) next[k] = progress[k]!;
    o.progress = next;
  }
  return Object.keys(o).length ? JSON.stringify(o) : "";
}

/** 写某月进度；pct 为 null 则删该月 */
export function writeMonthProgress(description: string | null | undefined, monthKey: string, pct: number | null): string {
  if (!MONTH_KEY_RE.test(monthKey)) return description ?? "";
  const progress = { ...readProjectProgress(description) };
  if (pct == null) delete progress[monthKey];
  else {
    const v = clampPct(pct);
    if (v == null) return description ?? "";
    progress[monthKey] = v;
  }
  const base = description && asObject(description) ? description : "{}";
  const next = mergeProgressIntoDescription(base, progress);
  if (!parseRepeatRule(next)) {
    const o = asObject(next);
    if (!o || Object.keys(o).length === 0) return "";
  }
  return next;
}

/** 从日期范围起点得到 YYYY-MM */
export function monthKeyFromTs(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
