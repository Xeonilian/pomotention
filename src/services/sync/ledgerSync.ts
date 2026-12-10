import { BaseSyncService } from "./baseSyncService";
import type { LedgerEntry, LedgerDirection } from "@/core/types/LedgerEntry";
import type { Database } from "@/core/types/Database";
import { convertISOToTimestamp } from "@/core/utils/convertTimestampToISO";

type CloudLedgerInsert = Database["public"]["Tables"]["ledger_entries"]["Insert"];
type CloudLedgerRow = Database["public"]["Tables"]["ledger_entries"]["Row"];

export class LedgerSyncService extends BaseSyncService<LedgerEntry, CloudLedgerInsert> {
  private getActivityMap: () => Map<number, { deleted?: boolean }>;

  constructor(
    getList: () => LedgerEntry[],
    getMap: () => Map<number, LedgerEntry>,
    getActivityMap: () => Map<number, { deleted?: boolean }>,
  ) {
    super("ledger_entries", "ledgerEntries", getList, getMap);
    this.getActivityMap = getActivityMap;
  }

  /**
   * legacy sourceActivityId=0（无 FK）不上传；ledger-stub 日桶行照常上传；
   * 父 activity 本机不存在 → 不进上传批次（云端 FK 必拒）；
   * 已删且父缺失：本地标 synced，避免永久占 unsynced；
   * 父行还在（含软删墓碑）时删除态照传：uploadAll 先传 activity 再传 ledger，FK 安全
   */
  protected isUploadable(local: LedgerEntry): boolean {
    if (local.sourceActivityId === 0) return false;
    const activity = this.getActivityMap().get(local.sourceActivityId);
    if (!activity) {
      // 墓碑已无父可挂：认完结，别反复占「未同步」
      if (local.deleted) {
        local.synced = true;
        return false;
      }
      console.warn(
        `[LedgerSync] skip orphaned ledger id=${local.id}, sourceActivityId=${local.sourceActivityId} not found`,
      );
      return false;
    }
    if (local.deleted) return true;
    if (activity.deleted) {
      console.warn(
        `[LedgerSync] skip orphaned ledger id=${local.id}, sourceActivityId=${local.sourceActivityId} is deleted`,
      );
      return false;
    }
    return true;
  }

  /** 本地 → 云端（仅非冗余字段；与 todoSync / taskSync 一致只存 activity_id） */
  protected mapLocalToCloud(local: LedgerEntry, userId: string): CloudLedgerInsert {
    return {
      user_id: userId,
      timestamp_id: local.id,
      amount: local.amount,
      direction: local.direction,
      currency: local.currency,
      memo: local.memo ?? null,
      category_tag_ids: (local.categoryTagIds ?? []) as CloudLedgerInsert["category_tag_ids"],
      raw_segment: local.rawSegment ?? "",
      segment_index: local.segmentIndex,
      activity_id: local.sourceActivityId,
      deleted: local.deleted ?? false,
    };
  }

  protected mapCloudToLocal(cloud: CloudLedgerRow): LedgerEntry {
    const cloudTimestamp = convertISOToTimestamp(cloud.last_modified);
    const tagIds = cloud.category_tag_ids;
    const categoryTagIds = Array.isArray(tagIds) ? (tagIds as number[]) : [];
    return {
      id: cloud.timestamp_id,
      amount: Number(cloud.amount),
      direction: cloud.direction as LedgerDirection,
      currency: cloud.currency,
      memo: cloud.memo ?? undefined,
      categoryTagIds,
      rawSegment: cloud.raw_segment,
      segmentIndex: cloud.segment_index,
      sourceActivityId: cloud.activity_id,
      // 云表不存 todo_id / schedule_id；与 activity 1:1，聚合时经 todoByActivityId / scheduleByActivityId 解析
      sourceTodoId: 0,
      sourceScheduleId: 0,
      lastModified: Date.now(),
      cloudModified: cloudTimestamp,
      synced: true,
      deleted: cloud.deleted,
    };
  }
}
