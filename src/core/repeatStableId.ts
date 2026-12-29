// repeatStableId.ts — 周期补条稳定 id：项目 id 散列到当天 4 毫秒一组
// 0 点留给账本日桶；开关不改组号。撞组时较小项目 id 先占座。

import { addDays } from "@/core/utils";

/** Activity / Task / Schedule / 备用，各占 1ms */
export const REPEAT_ID_GROUP_SIZE = 4;

const MIX_SALT_STEP = 0x9e3779b97f4a7c15n;

export type RepeatStableIds = {
  activityId: number;
  taskId: number;
  scheduleId: number;
};

/** SplitMix64：打散相近的项目毫秒 id */
function mixRepeatKey(projectId: number, salt: number): bigint {
  let z = BigInt(projectId) + BigInt(salt) * MIX_SALT_STEP;
  z = (z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n;
  z = (z ^ (z >> 27n)) * 0x94d049bb133111ebn;
  z = z ^ (z >> 31n);
  return z < 0n ? -z : z;
}

/** 当天可用组数；DST 日按真实日长 */
export function repeatGroupCount(dayStart: number): number {
  const span = addDays(dayStart, 1) - dayStart;
  return Math.max(1, Math.floor((span - 1) / REPEAT_ID_GROUP_SIZE));
}

export function repeatIdsForGroup(dayStart: number, group: number): RepeatStableIds {
  const activityId = dayStart + 1 + group * REPEAT_ID_GROUP_SIZE;
  return {
    activityId,
    taskId: activityId + 1,
    scheduleId: activityId + 2,
  };
}

function groupFromMix(projectId: number, salt: number, groupCount: number): number {
  return Number(mixRepeatKey(projectId, salt) % BigInt(groupCount));
}

/**
 * 全量项目（含完成/已删）分配组号。
 * 按 id 升序；撞组则加盐再散列。
 */
export function assignRepeatGroups(projectIds: readonly number[], dayStart: number): Map<number, number> {
  const groupCount = repeatGroupCount(dayStart);
  const taken = new Set<number>();
  const out = new Map<number, number>();
  const sorted = [...new Set(projectIds)].sort((a, b) => a - b);

  for (const projectId of sorted) {
    let salt = 0;
    let group = groupFromMix(projectId, salt, groupCount);
    while (taken.has(group) && salt < groupCount) {
      salt += 1;
      group = groupFromMix(projectId, salt, groupCount);
    }
    // 加盐仍撞：顺延到下一空组，保证全表组号唯一
    while (taken.has(group)) {
      group = (group + 1) % groupCount;
    }
    taken.add(group);
    out.set(projectId, group);
  }
  return out;
}

function idsFree(ids: RepeatStableIds, used: ReadonlySet<number>): boolean {
  return !used.has(ids.activityId) && !used.has(ids.taskId) && !used.has(ids.scheduleId);
}

/**
 * 取该项目当天稳定号。
 * 先用分配组；若被无关行占用，再避开其它项目已占组去探备用组。
 */
export function pickRepeatStableIds(
  dayStart: number,
  projectId: number,
  projectIds: readonly number[],
  used: ReadonlySet<number>,
): RepeatStableIds | null {
  const groupCount = repeatGroupCount(dayStart);
  const groups = assignRepeatGroups(projectIds, dayStart);
  const reserved = new Set(groups.values());
  const assigned = groups.get(projectId);
  if (assigned == null) return null;

  const primary = repeatIdsForGroup(dayStart, assigned);
  if (idsFree(primary, used)) return primary;

  let salt = 1;
  for (let i = 0; i < groupCount; i++) {
    const group = groupFromMix(projectId, salt, groupCount);
    salt += 1;
    if (reserved.has(group) && group !== assigned) continue;
    const ids = repeatIdsForGroup(dayStart, group);
    if (idsFree(ids, used)) return ids;
  }
  return null;
}
