// projectColor.ts — Project.description 是结构 JSON：周期规则可带 color；无周期时也可只写 color/colorLock
// 手选后 colorLock，标签改色不覆盖

import type { Project } from "@/core/types/Project";
import { parseRepeatRule, buildRepeatRuleJson, type RepeatRule } from "@/services/project/repeatRule";
import { mergeProgressIntoDescription, readProjectProgress, type ProjectProgressMap } from "@/services/project/projectProgress";

export type ProjectPaint = {
  color?: string;
  /** 用户在弹窗手选过 */
  colorLock?: boolean;
};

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

function readPaintFromObject(o: Record<string, unknown>): ProjectPaint {
  const paint: ProjectPaint = {};
  if (typeof o.color === "string" && o.color.trim()) paint.color = o.color.trim();
  if (o.colorLock === true) paint.colorLock = true;
  return paint;
}

/** 从规则 JSON 或仅含 color 的 JSON 读取项目色 */
export function readProjectPaint(description?: string | null): ProjectPaint {
  const o = asObject(description);
  if (!o) return {};
  return readPaintFromObject(o);
}

/** 仅有 color/colorLock、不是周期规则的 JSON（无周期但有项目色） */
export function isProjectColorOnlyDescription(description?: string | null): boolean {
  if (parseRepeatRule(description)) return false;
  const paint = readProjectPaint(description);
  return paint.color != null || paint.colorLock === true;
}

function colorOnlyJson(paint: ProjectPaint, progress: ProjectProgressMap = {}): string {
  const out: Record<string, unknown> = {};
  if (paint.color) out.color = paint.color;
  if (paint.colorLock) out.colorLock = true;
  const json = Object.keys(out).length ? JSON.stringify(out) : "";
  if (Object.keys(progress).length === 0) return json;
  return mergeProgressIntoDescription(json || "{}", progress);
}

/** 写入项目色；有规则则并进规则 JSON，否则写成仅含 color 的 JSON */
export function writeProjectPaint(description: string | null | undefined, paint: ProjectPaint): string {
  const rule = parseRepeatRule(description);
  if (rule) {
    const next: RepeatRule = { ...rule };
    if (paint.color) next.color = paint.color;
    else delete next.color;
    if (paint.colorLock) next.colorLock = true;
    else delete next.colorLock;
    return buildRepeatRuleJson(next);
  }
  // 无周期：写成 color + 已有 progress；都空则回到空 description
  return colorOnlyJson(paint, readProjectProgress(description));
}

/** 删周期规则时留下颜色和手填进度 */
export function stripRepeatRuleKeepPaint(description?: string | null): string {
  return colorOnlyJson(readProjectPaint(description), readProjectProgress(description));
}

/** 把已有 description 上的色并进即将写出的规则 */
function mergePaintIntoRule(rule: RepeatRule, description?: string | null): RepeatRule {
  const paint = readProjectPaint(description);
  const next: RepeatRule = { ...rule };
  if (paint.color) next.color = paint.color;
  if (paint.colorLock) next.colorLock = true;
  return next;
}

/** 写规则 JSON 时带上已有项目色和手填进度，避免改规则冲掉 */
export function buildRepeatRuleJsonKeepPaint(rule: RepeatRule, description?: string | null): string {
  const json = buildRepeatRuleJson(mergePaintIntoRule(rule, description));
  const progress = readProjectProgress(description);
  if (Object.keys(progress).length === 0) return json;
  return mergeProgressIntoDescription(json, progress);
}

/** 标签默认色：与旧打卡圈同一口径，先底色再字色 */
export function tagDefaultProjectColor(tag?: { color?: string; backgroundColor?: string } | null): string | null {
  if (!tag) return null;
  const bg = tag.backgroundColor?.trim();
  if (bg) return bg;
  const fg = tag.color?.trim();
  if (fg) return fg;
  return null;
}

/**
 * 未锁定时，用标签色覆盖项目色。
 * 返回新 description；无需改则 null。
 */
export function descriptionAfterTagColor(
  description: string | null | undefined,
  tag: { color?: string; backgroundColor?: string } | null | undefined,
): string | null {
  const paint = readProjectPaint(description);
  if (paint.colorLock) return null;
  const nextColor = tagDefaultProjectColor(tag);
  if (!nextColor) return null;
  if (paint.color === nextColor && !paint.colorLock) return null;
  return writeProjectPaint(description, { color: nextColor });
}

/** 展示用：先项目色；没有则空（图表画空圈） */
export function projectDotColor(description?: string | null): string | null {
  return readProjectPaint(description).color ?? null;
}

export function applyTagColorToUnlockedProjects(
  projects: Project[],
  tagId: number,
  tag: { color?: string; backgroundColor?: string } | null | undefined,
  update: (id: number, description: string) => void,
): void {
  for (const p of projects) {
    if (p.deleted || p.tagId !== tagId) continue;
    const next = descriptionAfterTagColor(p.description, tag);
    if (next != null) update(p.id, next);
  }
}

type TagPaint = { color?: string; backgroundColor?: string };

/** 已绑标签且未手选：按标签色补写项目色 */
export function backfillUnlockedProjectColors(
  projects: Project[],
  getTag: (tagId: number) => TagPaint | null | undefined,
  update: (id: number, description: string) => void,
): void {
  for (const p of projects) {
    if (p.deleted || p.tagId == null) continue;
    const next = descriptionAfterTagColor(p.description, getTag(p.tagId));
    if (next != null) update(p.id, next);
  }
}
