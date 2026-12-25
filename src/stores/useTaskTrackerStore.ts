// src/stores/useTaskTrackerStore.ts

import { defineStore, storeToRefs } from "pinia";
import { computed, toValue } from "vue";
import { useDataStore } from "./useDataStore";
import { taskService } from "@/services/task/taskService";
import { convertToSchedule } from "@/services/activity/activityService";
import { isDayEnergyTask } from "@/core/dayEnergy";
import { isLifeRecordActivity } from "@/core/lifeRecord";
import { isLedgerDayStubActivity } from "@/core/ledger/ledgerDayStub";
import { isMonthReviewActivity } from "@/core/monthReview";

export const useTaskTrackerStore = defineStore("taskTracker", () => {
  const dataStore = useDataStore();
  const { activityList, scheduleList, taskList } = storeToRefs(dataStore);

  // --- 数据 (State & Getters) ---
  // Tracker 展示与操作均基于 displayedTaskId（当前显示的 task），与 Planner 选中的 selectedTaskId 区分

  const selectedTaskId = computed(() => dataStore.displayedTaskId);
  const selectedTask = computed(() => {
    const id = dataStore.displayedTaskId;
    if (id == null) return null;
    return dataStore.taskById.get(id) ?? null;
  });
  const selectedTagIds = computed(() => {
    const t = selectedTask.value;
    if (!t?.sourceId) return null;
    return dataStore.activityById.get(t.sourceId)?.tagIds ?? null;
  });

  // 2. 派生状态 (原组件中的 computed)
  const isStarred = computed(() => selectedTask.value?.starred ?? false);

  // --- 操作 (Actions) ---
  function updateTaskDescription(description: string) {
    if (selectedTaskId.value) {
      taskService.updateTask(selectedTaskId.value, { description: description, synced: false, lastModified: Date.now() });
    }
  }

  /** 描述第一行 `#` 标题改了：写回 activity.title，并标未同步（云端标题只认 activity） */
  function updateActivityTitleFromHeading(title: string) {
    const task = selectedTask.value;
    if (!task?.sourceId || isDayEnergyTask(task)) return;
    const activity = dataStore.activityById.get(task.sourceId);
    if (!activity || activity.deleted) return;
    if (isLifeRecordActivity(activity) || isLedgerDayStubActivity(activity) || isMonthReviewActivity(activity)) return;
    const next = title.trim();
    if (!next || next === activity.title) return;
    dataStore.updateActivityById(activity.id, {
      title: next,
      synced: false,
      lastModified: Date.now(),
    });
  }

  function handleEnergyRecord(val: { value: number; description?: string; recordedAt: number }) {
    if (selectedTaskId.value) {
      taskService.addEnergyRecord(selectedTaskId.value, val.value, val.description, val.recordedAt);
      return;
    }
    // 无选中：挂到当前显示日的 day_energy；时刻对齐该日（与生活记录同规则）
    const dayStart = toValue(dataStore.dateService.appDateTimestamp as Parameters<typeof toValue>[0]);
    if (typeof dayStart !== "number" || Number.isNaN(dayStart)) return;
    const at = dataStore.dateService.combineDateAndTime(dayStart, val.recordedAt);
    const host = dataStore.ensureDayEnergyTask(dayStart);
    taskService.addEnergyRecord(host.id, val.value, val.description, at);
  }

  function handleRewardRecord(payload: { value: number; description?: string; recordedAt: number }) {
    if (selectedTaskId.value) {
      taskService.addRewardRecord(selectedTaskId.value, payload.value, payload.description, payload.recordedAt);
    }
  }

  function handleInterruptionRecord(data: {
    interruptionType: "E" | "I";
    description: string;
    asActivity: boolean;
    activityType?: "T" | "S";
    dueDate?: number | null;
    recordedAt: number;
    durationMinutes?: number;
  }) {
    if (selectedTaskId.value) {
      const record = taskService.addInterruptionRecord(
        selectedTaskId.value,
        data.interruptionType,
        data.description,
        data.activityType,
        data.recordedAt,
        data.durationMinutes,
      );
      if (data.asActivity && record && data.activityType) {
        const newActivity = taskService.createActivityFromInterruption(selectedTaskId.value, record?.id, data.activityType, data.dueDate);
        if (newActivity) {
          activityList.value.push(newActivity);
          if (data.activityType === "S") {
            scheduleList.value.push(convertToSchedule(newActivity));
          }
          // 由 activity 产生对应的 task 并回写 activity.taskId
          const task = taskService.createTaskFromActivity(newActivity.id, newActivity.title);
          taskList.value = [...taskList.value, task];
          newActivity.taskId = task.id;
          newActivity.synced = false;
          newActivity.lastModified = Date.now();
        }
      }
    }
  }

  function handleStar() {
    if (selectedTaskId.value) {
      // 直接取反当前状态并更新
      taskService.updateTask(selectedTaskId.value, { starred: !isStarred.value, synced: false, lastModified: Date.now() });
    }
  }

  /** 双击时间轴删除单条记录；打扰衍生的 activity 不联动 */
  function handleRemoveTaskRecord(type: "energy" | "reward" | "interruption", recordId: number) {
    if (!selectedTaskId.value) return;
    if (type === "energy") taskService.removeEnergyRecord(selectedTaskId.value, recordId);
    else if (type === "reward") taskService.removeRewardRecord(selectedTaskId.value, recordId);
    else taskService.removeInterruptionRecord(selectedTaskId.value, recordId);
  }

  return {
    // 暴露给组件的数据
    selectedTaskId,
    selectedTask,
    selectedTagIds,
    isStarred,
    // 暴露给组件的操作
    updateTaskDescription,
    updateActivityTitleFromHeading,
    handleEnergyRecord,
    handleRewardRecord,
    handleInterruptionRecord,
    handleRemoveTaskRecord,
    handleStar,
  };
});
