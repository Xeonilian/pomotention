// titleSerial.ts — 同项目标题序号：只认从左到右第一个命中，取最大号 +1 写回新标题

import type { Activity } from "@/core/types/Activity";

type SerialHit = {
  value: number;
  digitStart: number;
  digitEnd: number;
  matchIndex: number;
};

/** 常见序号外壳；只取第一个捕获组里的数字 */
const SERIAL_RES: readonly RegExp[] = [
  /第(\d+)(?:次|讲|回|节|课)/,
  /(\d+)次/,
  /[Nn][Oo]\.?\s*(\d+)/,
  /#(\d+)/,
  /【(\d+)】/,
  /\[(\d+)\]/,
  /\((\d+)\)/,
  /（(\d+)）/,
  /^(\d+)[\.、]/,
  /-(\d+)$/,
];

/** 从左到右第一个序号；没有则 null */
export function findTitleSerial(title: string): SerialHit | null {
  let best: SerialHit | null = null;
  for (const re of SERIAL_RES) {
    const m = re.exec(title);
    if (!m || m[1] == null) continue;
    const digits = m[1];
    const digitStart = m.index + m[0].lastIndexOf(digits);
    const hit: SerialHit = {
      value: Number(digits),
      digitStart,
      digitEnd: digitStart + digits.length,
      matchIndex: m.index,
    };
    if (!Number.isFinite(hit.value)) continue;
    if (!best || hit.matchIndex < best.matchIndex) best = hit;
  }
  return best;
}

/** 同项目未删根活动标题，供取最大号 */
export function projectRootTitles(activities: readonly Activity[], projectId: number): string[] {
  const out: string[] = [];
  for (const a of activities) {
    if (a.deleted || a.parentId != null || a.projectId !== projectId) continue;
    out.push(a.title);
  }
  return out;
}

/**
 * 源标题有序号、且 peers 里已有序号时：最大号 +1，只换数字。
 * 第一条没有历史序号则保持原标题；无序号也原样返回。
 */
export function nextCountedTitle(title: string, peerTitles: readonly string[]): string {
  const hit = findTitleSerial(title);
  if (!hit) return title;
  let max: number | null = null;
  for (const peer of peerTitles) {
    const p = findTitleSerial(peer);
    if (!p) continue;
    max = max == null ? p.value : Math.max(max, p.value);
  }
  if (max == null) return title;
  return `${title.slice(0, hit.digitStart)}${max + 1}${title.slice(hit.digitEnd)}`;
}

/** 有项目才计数；无项目保持原标题 */
export function countedTitleForProject(
  title: string,
  projectId: number | undefined,
  activities: readonly Activity[],
): string {
  if (projectId == null) return title;
  return nextCountedTitle(title, projectRootTitles(activities, projectId));
}
