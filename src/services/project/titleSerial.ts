// titleSerial.ts — 同项目标题序号：只认从左到右第一个命中；带序号的最近 5 条取最大号 +1

import type { Activity } from "@/core/types/Activity";

type SerialHit = {
  value: number;
  digitStart: number;
  digitEnd: number;
  matchIndex: number;
};

/** 同项目带序号根活动：按创建 id 只看最近这些条 */
const RECENT_SERIAL_PEER_LIMIT = 5;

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
  /^(\d+)-/,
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

/** 同项目未删根活动里，标题带序号的；创建 id 新→旧 */
function numberedProjectRoots(
  activities: readonly Activity[],
  projectId: number,
): { id: number; value: number }[] {
  const out: { id: number; value: number }[] = [];
  for (const a of activities) {
    if (a.deleted || a.parentId != null || a.projectId !== projectId) continue;
    const hit = findTitleSerial(a.title);
    if (!hit) continue;
    out.push({ id: a.id, value: hit.value });
  }
  out.sort((a, b) => b.id - a.id);
  return out;
}

/**
 * 源标题有序号、且同项目已有带序号根活动时：最近 5 条（含源自身序号）最大号 +1，只换数字。
 * 项目里还没有带序号根：保持原标题（周期首条）；无序号也原样返回。
 */
export function nextCountedTitle(
  title: string,
  numberedPeers: readonly { id: number; value: number }[],
): string {
  const hit = findTitleSerial(title);
  if (!hit) return title;
  if (numberedPeers.length === 0) return title;
  let max = hit.value; // 复制时自身必算
  const recent = numberedPeers.slice(0, RECENT_SERIAL_PEER_LIMIT);
  for (const peer of recent) {
    max = Math.max(max, peer.value);
  }
  return `${title.slice(0, hit.digitStart)}${max + 1}${title.slice(hit.digitEnd)}`;
}

/** 有项目才计数；无项目保持原标题。不看项目是否有周期。 */
export function countedTitleForProject(
  title: string,
  projectId: number | undefined,
  activities: readonly Activity[],
): string {
  if (projectId == null) return title;
  return nextCountedTitle(title, numberedProjectRoots(activities, projectId));
}
