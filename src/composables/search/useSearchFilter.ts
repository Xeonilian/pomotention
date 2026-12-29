// src/composables/useSearchFilter.ts

import { computed } from "vue";
import { storeToRefs } from "pinia";
import { useDataStore } from "@/stores/useDataStore";
import { useViewStateStore } from "@/stores/useViewStateStore";
import type { TabType } from "@/stores/useViewStateStore";
import { matchesActivityFilter } from "@/composables/filter/useActivityFilter";
import { isLedgerDayStubActivity } from "@/core/ledger/ledgerDayStub";
import { isLifeRecordActivity } from "@/core/lifeRecord";
import { isDailyPlaceholderTitle } from "@/core/dailyPlaceholder";
import { isMonthReviewActivity } from "@/core/monthReview";

// 定义这个 composable 返回的行类型，这与 Search.vue 中的类型一致
export type ActivityRow = {
  activityId: number;
  title: string;
  class: "S" | "T";
  currentId?: number;
  primaryTime?: number;
  hasStarred: boolean;
  tagIds?: number[];
  openKey: string;
};

export function useSearchFilter() {
  // 1. 实例化 stores
  const dataStore = useDataStore();
  const viewState = useViewStateStore();

  // 2. 解构，保持不变
  const { activeActivities, todoByActivityId, scheduleByActivityId, taskByActivityId } = storeToRefs(dataStore);
  const { searchQuery, filterStarredOnly, filterTagIds, filterActivityClass } = storeToRefs(viewState);

  const norm = (s?: string) => (s ?? "").toLowerCase();

  // 3. 核心计算属性
  const filteredActivities = computed<ActivityRow[]>(() => {
    const rows: ActivityRow[] = [];
    const q = norm(searchQuery.value);

    // 遍历所有原始活动
    for (const act of activeActivities.value) {
      // 隐藏系统占位：ledger 日桶、生活记录、daily_* 标题
      if (isLedgerDayStubActivity(act)) continue;
      if (isLifeRecordActivity(act)) continue;
      if (isDailyPlaceholderTitle(act.title)) continue;
      if (isMonthReviewActivity(act)) continue;

      // --- 筛选条件 1: 关键字搜索 (保持你原来的深入搜索逻辑) ---
      // ... 这部分逻辑完全不变 ...
      const title = act.title || "......";
      const relatedTask = taskByActivityId.value.get(act.id);

      let passedQuery = !q;
      if (q) {
        const searchableTexts = [title];
        if (relatedTask) {
          searchableTexts.push(relatedTask.activityTitle, relatedTask.projectName ?? "", relatedTask.description ?? "");
        }
        passedQuery = searchableTexts.some((text) => norm(text).includes(q));
      }
      if (!passedQuery) continue;

      // --- 筛选条件 2 & 3: 加星 + 标签 (AND，可单独或叠加) ---
      const hasStarred = dataStore.hasStarredTaskForActivity(act.id);
      const passedActivityFilter = matchesActivityFilter({
        filterTagIds: filterTagIds.value,
        filterStarredOnly: filterStarredOnly.value,
        activityId: act.id,
        activityTagIds: act.tagIds,
        hasStarredTaskForActivity: dataStore.hasStarredTaskForActivity,
      });
      if (!passedActivityFilter) {
        continue;
      }

      // --- 类型筛：仅 todo / 仅 schedule ---
      if (filterActivityClass.value && act.class !== filterActivityClass.value) {
        continue;
      }

      // --- 行数据构造和排序  ---
      const isTodo = act.class === "T";
      const isSch = act.class === "S";
      const td = isTodo ? todoByActivityId.value.get(act.id) : undefined;
      const sch = isSch ? scheduleByActivityId.value.get(act.id) : undefined;

      const getPrimaryTime = () => {
        if (isTodo && td) return td.startTime ?? td.id;
        if (isSch && sch) return sch.activityDueRange?.[0] ?? sch.id;
        return act.id;
      };

      // 有 T/S 实体才开 todo/sch tab；裸 activity（如导出预览）走 activity-*
      const type: TabType =
        isTodo && td != null ? "todo" : isSch && sch != null ? "sch" : "activity";
      const entityId = type === "todo" ? td!.id : type === "sch" ? sch!.id : act.id;

      rows.push({
        activityId: act.id,
        title,
        class: act.class,
        currentId: entityId,
        primaryTime: getPrimaryTime(),
        hasStarred,
        tagIds: act.tagIds,
        openKey: viewState._makeKey(type, entityId),
      });
    }

    rows.sort((a, b) => (b.primaryTime ?? 0) - (a.primaryTime ?? 0));

    return rows;
  });

  return {
    filteredActivities,
  };
}
