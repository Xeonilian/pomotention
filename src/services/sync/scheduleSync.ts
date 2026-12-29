// src/services/sync/scheduleSync.ts

import { supabase } from "@/core/services/supabase";
import { getCurrentUser } from "@/core/services/authService";
import { BaseSyncService } from "./baseSyncService";
import type { Schedule } from "@/core/types/Schedule";
import type { Database } from "@/core/types/Database";
import {
  CLEARED_STATUS,
  CLEARED_TIME,
  logDownloadMergeSkip,
  cloudNewerThanLocal,
  mergePlannerFields,
  plannerSkipDetail,
  type SyncSkip,
} from "./plannerFieldMerge";

type CloudScheduleInsert = Database["public"]["Tables"]["schedules"]["Insert"];

/**
 * RPC 返回的完整格式（带冗余字段）
 */
interface FullScheduleFromCloud {
  id: number;
  activityId: number;
  activityTitle: string;
  activityDueRange: [number | null, string];
  taskId: number;
  status: string;
  location: string;
  doneTime: number;
  isUntaetigkeit: boolean;
  interruption: string;
  projectName: string | null;
  deleted: boolean;
  last_modified: string;
}

export class ScheduleSyncService extends BaseSyncService<Schedule, CloudScheduleInsert> {
  private getActivityMap: () => Map<number, { deleted?: boolean }>;

  constructor(
    getList: () => Schedule[],
    getMap: () => Map<number, Schedule>,
    getActivityMap: () => Map<number, { deleted?: boolean }>,
  ) {
    super("schedules", "todaySchedule", getList, getMap);
    this.getActivityMap = getActivityMap;
  }

  /**
   * 父 activity 本机不存在 → 一律不进上传批次（云端 FK 必拒，删除态也不能撞）；
   * 父行还在（含软删墓碑）时删除态照传：uploadAll 先传 activity 再传 schedule，FK 安全
   */
  protected isUploadable(item: Schedule): boolean {
    const activity = this.getActivityMap().get(item.activityId);
    if (!activity) {
      console.warn(`[ScheduleSync] skip orphaned schedule id=${item.id}, activityId=${item.activityId} not found`);
      return false;
    }
    if (item.deleted) return true;
    if (activity.deleted) {
      console.warn(`[ScheduleSync] skip orphaned schedule id=${item.id}, activityId=${item.activityId} is deleted`);
      return false;
    }
    return true;
  }

  /**
   * 本地 → 云端（仅非冗余字段）
   */
  protected mapLocalToCloud(local: Schedule, userId: string): CloudScheduleInsert {
    return {
      user_id: userId,
      timestamp_id: local.id,
      activity_id: local.activityId,
      status: local.statusCleared ? CLEARED_STATUS : (local.status ?? null),
      done_time: local.doneTimeCleared ? CLEARED_TIME : (local.doneTime ?? null),
      deleted: local.deleted ?? false,
    };
  }

  /**
   * 云端 RPC → 本地（带冗余字段 + 生成同步元数据）
   */
  protected mapCloudToLocal(cloud: FullScheduleFromCloud): Schedule {
    return {
      id: cloud.id,
      activityId: cloud.activityId,
      activityTitle: cloud.activityTitle,
      activityDueRange: cloud.activityDueRange,
      taskId: cloud.taskId,
      status: (cloud.status === CLEARED_STATUS ? "" : cloud.status) as Schedule["status"],
      location: cloud.location,
      doneTime: cloud.doneTime === CLEARED_TIME ? undefined : cloud.doneTime,
      isUntaetigkeit: cloud.isUntaetigkeit,
      interruption: cloud.interruption as "I" | "E",
      projectName: cloud.projectName ?? undefined,

      // 同步元数据（本地生成）
      lastModified: Date.now(),
      synced: true,
      deleted: cloud.deleted,
    };
  }

  /**
   * 覆盖 download 方法：使用 RPC 获取增量 Schedule 数据
   * 完全匹配 BaseSyncService 的响应式设计
   */
  async download(
    lastSyncTimestamp: number,
    opts?: { reconcile?: boolean },
  ): Promise<{
    success: boolean;
    error?: string;
    downloaded: number;
    fetched?: number;
    cloudDeleted?: number;
    skipped?: SyncSkip[];
  }> {
    try {
      if (!supabase) {
        // console.warn("[schedules] Supabase 未启用，跳过下载");
        return { success: false, error: "云同步未启用", downloaded: 0 };
      }

      const user = await getCurrentUser();
      if (!user) {
        return { success: false, error: "用户未登录", downloaded: 0 };
      }

      // 1. 准备时间参数：将 lastSyncTimestamp 转换为 ISO 格式
      // 如果是 0 (新机器/重置)，则为 1970，拉取全量数据
      // lastSyncTimestamp 过新时回退 24h；增量再减 5 秒，避免边界/对端写入与游标打点之间漏行
      const FALLBACK_WINDOW_MS = 24 * 60 * 60 * 1000;
      const SAFETY_MARGIN_MS = 5000;
      const nowMs = Date.now();
      const fallbackFromMs = nowMs - FALLBACK_WINDOW_MS;
      const effectiveFromMs = lastSyncTimestamp > 0 ? (lastSyncTimestamp > nowMs ? fallbackFromMs : lastSyncTimestamp) : 0;
      const queryFromMs = lastSyncTimestamp > 0 ? Math.max(0, effectiveFromMs - SAFETY_MARGIN_MS) : 0;
      const lastSyncISO = new Date(queryFromMs).toISOString();
      if (lastSyncTimestamp > 0 && effectiveFromMs !== lastSyncTimestamp) {
        console.debug(
          `[Sync][schedules] lastSyncTimestamp too new, fallback to 24h window: lastSync=${new Date(lastSyncTimestamp).toISOString()} effectiveFrom=${new Date(
            effectiveFromMs,
          ).toISOString()}`,
        );
      }

      // 2. 调用 RPC（分页拉取以绕过 1000 行上限；若 RPC 未支持 p_limit/p_offset 则单次调用）
      const PAGE = 1000;
      let data: any[] = [];
      let offset = 0;
      let usePagination = true;
      while (true) {
        const params: Record<string, unknown> = {
          p_user_id: user.id,
          p_last_modified: lastSyncISO,
        };
        if (usePagination) {
          params.p_limit = PAGE;
          params.p_offset = offset;
        }
        const { data: page, error } = await supabase.rpc("get_full_schedules", params);
        if (error) {
          if (offset === 0 && usePagination) {
            usePagination = false;
            continue;
          }
          throw error;
        }
        if (!page?.length) break;
        data = data.concat(page);
        if (page.length < PAGE || !usePagination) break;
        offset += PAGE;
      }

      const fetched = data.length;
      const cloudDeleted = data.filter((i: any) => i.deleted).length;
      if (data.length === 0) {
        return { success: true, downloaded: 0, fetched, cloudDeleted, skipped: [] };
      }

      // 3. 直接操作 BaseSyncService 的响应式列表（解包 ref 得到数组）
      const localItems = this.getListArray();
      const localMap = this.getMap();
      let downloadedCount = 0;
      const skipped: SyncSkip[] = [];

      for (const cloudItem of data) {
        // RPC 返回的 id 是 bigint (number)
        const cloudId = cloudItem.id;
        const localItem = localMap.get(cloudId);

        // 解析云端时间戳
        const cloudTimestamp = new Date(cloudItem.last_modified).getTime();

        // --- A. 云端标记为删除 ---
        if (cloudItem.deleted) {
          if (localItem && !localItem.deleted) {
            // 冲突检测：本地有未同步修改，跳过云端删除
            if (!localItem.synced) {
              logDownloadMergeSkip("schedules", cloudId, "未同步跳过删除", cloudTimestamp, localItem.cloudModified, "本地未同步");
              continue;
            }

            // 执行软删除
            localItem.deleted = true;
            localItem.lastModified = Date.now();
            localItem.cloudModified = cloudTimestamp;
            localItem.synced = true;

            downloadedCount++;
            // console.log(`🗑️ [schedules] 标记删除 ID=${cloudId}`);
          }
          continue;
        }

        // --- B. 本地不存在：新增 ---
        if (!localItem) {
          const newItem = this.mapCloudToLocal(cloudItem);
          newItem.cloudModified = cloudTimestamp;
          localItems.push(newItem);
          localMap.set(newItem.id, newItem);

          downloadedCount++;
          // console.log(`➕ [schedules] 新增 ID=${cloudId}`);
          continue;
        }

        // --- C. 本地存在：更新 ---
        const cloudFields = {
          status: cloudItem.status as string | null,
          doneTime: cloudItem.doneTime as number | null,
        };
        const detail = plannerSkipDetail(localItem, cloudFields);
        const cloudWins = cloudNewerThanLocal(localItem, cloudTimestamp);
        // 未同步且云端并不更新：不整行套云端，只 fill 空勾选/时间；云端更新则走下方 cloud-wins
        if (!localItem.synced && !cloudWins) {
          const merged = mergePlannerFields(localItem, cloudFields, "fill-only");
          if (merged.changed) {
            Object.assign(localItem, {
              status: merged.status,
              doneTime: merged.doneTime,
              statusCleared: merged.statusCleared,
              doneTimeCleared: merged.doneTimeCleared,
            });
            downloadedCount++;
          } else {
            skipped.push({ id: cloudId, reason: "unsynced", detail });
            logDownloadMergeSkip("schedules", cloudId, "未同步", cloudTimestamp, localItem.cloudModified, detail);
          }
          continue;
        }
        if (!cloudWins && !opts?.reconcile) {
          skipped.push({ id: cloudId, reason: "not-newer", detail });
          logDownloadMergeSkip("schedules", cloudId, "云端不更新", cloudTimestamp, localItem.cloudModified, detail);
          continue;
        }

        if (!cloudWins) {
          const merged = mergePlannerFields(localItem, cloudFields, "fill-only");
          if (!merged.changed && !merged.reupload) {
            skipped.push({ id: cloudId, reason: "not-newer", detail });
            logDownloadMergeSkip("schedules", cloudId, "云端不更新", cloudTimestamp, localItem.cloudModified, detail);
            continue;
          }
          Object.assign(localItem, {
            status: merged.status,
            doneTime: merged.doneTime,
            statusCleared: merged.statusCleared,
            doneTimeCleared: merged.doneTimeCleared,
            synced: merged.reupload ? false : localItem.synced,
            lastModified: merged.reupload ? Date.now() : localItem.lastModified,
          });
          downloadedCount++;
          continue;
        }

        const updatedItem = this.mapCloudToLocal(cloudItem);
        const merged = mergePlannerFields(localItem, cloudFields, "cloud-wins");
        Object.assign(localItem, updatedItem, {
          status: merged.status,
          doneTime: merged.doneTime,
          statusCleared: merged.statusCleared,
          doneTimeCleared: merged.doneTimeCleared,
          cloudModified: cloudTimestamp,
          synced: merged.reupload ? false : true,
          lastModified: merged.reupload ? Date.now() : updatedItem.lastModified,
        });
        downloadedCount++;
      }

      return { success: true, downloaded: downloadedCount, fetched, cloudDeleted, skipped };
    } catch (error: any) {
      console.error("下载 schedules 失败:", error);
      return { success: false, error: error.message, downloaded: 0, fetched: 0, cloudDeleted: 0 };
    }
  }
}
