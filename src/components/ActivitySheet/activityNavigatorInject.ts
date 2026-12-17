import type { ComputedRef, InjectionKey } from "vue";

export interface ActivityNavigatorInject {
  isActive: ComputedRef<boolean>;
  numberById: ComputedRef<Record<number, number>>;
  currentRowId: ComputedRef<number | null>;
  currentFieldKey: ComputedRef<"title" | "dueDate" | "place" | "duration" | "scheduleTime" | "pomoEstimate" | null>;
  /** ae 内 Shift 区间多选；空 Set 表示无多选 */
  multiSelectedIds: ComputedRef<ReadonlySet<number>>;
}

export const activityNavigatorInjectKey: InjectionKey<ActivityNavigatorInject> = Symbol("activityNavigatorInject");
