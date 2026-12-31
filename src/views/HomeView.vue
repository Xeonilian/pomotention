<!-- 
  Component: HomeView.vue 
  Description: 界面控制，数据管理
  Parent: App.vue
-->

<template>
  <div ref="homeRoot" class="home-root" :class="{ 'home-root--activity-only-mobile': activityOnlyMobile }" :style="rootCssVars">
    <div class="home-content">
      <!-- 左侧面板 (日程表) -->
      <div v-if="timetableLayoutVisible" class="left" :style="{ width: leftWidth + 'px' }">
        <TimeTable @timetable-edit="onTimetableEdit" />
      </div>

      <!-- 左侧面板调整大小手柄 -->
      <div
        v-if="timetableLayoutVisible"
        class="resize-handle-horizontal"
        style="touch-action: none"
        @pointerdown="startLeftResize"
      ></div>

      <!-- 中间内容区域 -->
      <div
        ref="middleColumnEl"
        class="middle"
        :class="{
          'middle-alone': !timetableLayoutVisible && !settingStore.settings.showActivity && !showCaptureUi,
          'middle--landscape-fallback': isMobile && isLandscapeViewport,
          'middle--mobile-planner-height-anim': isMobile && settingStore.settings.showPlanner && !mobileLifeRecordOpen,
          'middle--suppress-planner-motion': suppressMobilePlannerMotion,
        }"
      >
        <!-- 今日视图 -->
        <div
          v-if="settingStore.settings.showPlanner && !mobileLifeRecordOpen && !daySheetHidesPlanner"
          class="middle-top"
          :style="middleTopPlannerStyle"
        >
          <HomeHeader
            :selected-row-id="selectedRowId"
            @clean-selection="cleanSelection"
            @year-jump="onYearJump"
            @day-jump="onDayJump"
            @week-jump="onWeekJump"
            @month-jump="onMonthJump"
            @date-set="onDateSet"
            @view-set="onViewSet"
            @repeat-activity="onRepeatActivity(false)"
            @ics-export="onIcsExport"
            @toggle-month-stats="toggleMonthShowStatsOnly"
          />
          <!-- 今日视图容器 -->
          <div class="planner-view-container">
            <DayPlanner
              v-if="settingStore.settings.showPlanner && settingStore.settings.viewSet === 'day'"
              ref="dayPlannerRef"
              :navigator-active="plannerNavigatorActive"
              :style="plannerNavigatorActive ? { '--planner-selected-row-bg': 'var(--color-purple-light-transparent)' } : undefined"
              @update-schedule-status="onUpdateScheduleStatus"
              @cancel-schedule="onCancelSchedule"
              @uncancel-schedule="onUncancelSchedule"
              @edit-schedule-done="handleEditScheduleDone"
              @edit-schedule-title="handleEditScheduleTitle"
              @edit-schedule-start="handleEditScheduleStart"
              @edit-schedule-duration="handleEditScheduleDuration"
              @edit-schedule-location="handleEditScheduleLocation"
              @update-todo-status="onUpdateTodoStatus"
              @suspend-todo="onSuspendTodo"
              @cancel-todo="onCancelTodo"
              @uncancel-todo="onUncancelTodo"
              @update-todo-est="onUpdateTodoEst"
              @update-todo-pomo="onUpdateTodoPomo"
              @batch-update-priorities="onUpdateTodoPriority"
              @edit-todo-title="handleEditTodoTitle"
              @edit-todo-from-title="handleEditTodoFromTitle"
              @edit-todo-start="handleEditTodoStart"
              @edit-todo-done="handleEditTodoDone"
              @quick-add-todo="onQuickAddTodo"
              @quick-add-schedule="onQuickAddSchedule"
              @toggle-pomo-type="handleTogglePomoTypeTodoId"
              @mobile-inline-edit-active="mobileDayTodoInlineEditing = $event"
            />
            <WeekPlanner
              v-if="settingStore.settings.showPlanner && settingStore.settings.viewSet === 'week'"
              :hide-schedule-blocks="lifePlannerLifeView"
              :drink-layer="lifePlannerLifeView"
              :life-view="lifePlannerLifeView"
              @item-change="onItemChange"
              @date-select="onDateSelect"
              @date-select-day-view="onDateSelectDayView"
              @open-day-sheet="onOpenDaySheetFromCell"
              @week-drag-navigate="(ts) => onDateSet('query', ts)"
            />
            <MonthPlanner
              v-if="settingStore.settings.showPlanner && settingStore.settings.viewSet === 'month'"
              :show-stats-only="monthShowStatsOnly"
              :life-view="lifePlannerLifeView"
              @item-change="onItemChange"
              @date-select="onDateSelect"
              @date-select-day-view="onDateSelectDayView"
              @open-day-sheet="onOpenDaySheetFromCell"
            />
            <!-- KeepAlive：日↔年切换不销毁，避免 iPhone 重挂后空白、重复算月格 -->
            <KeepAlive>
              <YearPlanner
                v-if="settingStore.settings.showPlanner && settingStore.settings.viewSet === 'year'"
                :key="`year-${dateService.displayYearInfo}`"
                :life-view="lifePlannerLifeView"
                @date-select-day-view="onDateSelectDayView"
                @navigate-to-month="onYearNavigateToMonth"
                @navigate-to-week="onYearNavigateToWeek"
                @open-day-sheet="onOpenDaySheetFromCell"
              />
            </KeepAlive>
          </div>
        </div>
        <!-- 任务视图调整大小手柄 -->
        <div
          v-if="taskPanelLayoutVisible && settingStore.settings.showPlanner && !mobileLifeRecordOpen && !daySheetHidesPlanner && !sheetInputActive"
          class="resize-handle"
          style="touch-action: none"
          @pointerdown="startVerticalResize"
        ></div>
        <!-- 任务视图：showTask 时常驻 DOM，移动端待办编辑时折叠过渡，避免 v-if 瞬时插入导致布局抖 -->
        <div
          v-if="taskAreaVisible"
          class="middle-bottom"
          :class="{
            'middle-bottom--collapsed': isMobile && mobileDayTodoInlineEditing,
            'middle-bottom--motion': isMobile,
          }"
        >
          <div class="task-container">
            <LifeRecordDaySheet
              v-if="daySheetActive"
              :task-ids="daySheetTaskIds"
              :day-start="appDateTimestamp"
              :initial-view="daySheetInitialView"
              @close="lifePlannerLayerStore.closeDaySheet"
              @create="lifePlannerLayerStore.openDaySheet"
              @input-active="onSheetInputActive"
            />
            <TaskTracker v-else ref="taskTrackerRef" @task-record-editing="setTaskRecordEditing" />
          </div>
        </div>
      </div>

      <!-- 右侧面板调整大小手柄 -->
      <div
        v-if="settingStore.settings.showActivity || showCaptureUi"
        class="resize-handle-horizontal"
        style="touch-action: none"
        @pointerdown="startRightResize"
      ></div>

      <!-- 右侧面板 (活动清单) -->
      <div v-if="settingStore.settings.showActivity" class="right" :style="{ width: rightWidth + 'px' }">
        <ActivitySheet
          @pick-activity="onPickActivity"
          @add-activity="onAddActivity"
          @delete-activity="onDeleteActivity"
          @update-active-id="onUpdateActiveId"
          @toggle-pomo-type="onTogglePomoType"
          @create-child-activity="onCreateChildActivity"
          @increase-child-activity="onIncreaseChildActivity"
          @repeat-activity="onRepeatActivity"
        />
      </div>
      <div v-if="showCaptureUi" class="right" :style="{ width: rightWidth + 'px' }">
        <CapturePanel />
      </div>
    </div>
    <MobileHomeFab
      v-if="isMobile && !lifePlannerLifeView"
      :task-record-editing="taskRecordEditing"
      @notify="showErrorPopover"
      @update-active-id="onUpdateActiveId"
      @pick-activity="onPickActivity"
      @delete-activity="onDeleteActivity"
      @create-child-activity="onCreateChildActivity"
      @increase-child-activity="onIncreaseChildActivity"
      @quick-add-todo="onQuickAddTodo"
      @quick-add-schedule="onQuickAddSchedule"
      @add-activity="onAddActivity"
      @reset-to-present="onMobileFabResetToPresent"
      @cancel-planner-row="onMobileFabCancelPlannerRow"
      @suspend-planner-row="onMobileFabSuspendPlannerRow"
      @repeat-activity="onRepeatActivity"
      @open-state-log="showStateLogModal = true"
      @finish-task-record-editing="onFinishTaskRecordEditing"
    />
    <!-- 错误提示弹窗 -->
    <n-popover v-model:show="showPopover" trigger="manual" placement="top-end" style="width: 200px">
      <template #trigger>
        <div style="position: fixed; bottom: 20px; right: 20px; width: 1px; height: 1px"></div>
      </template>
      {{ popoverMessage }}
    </n-popover>
    <IcsExportModal v-if="icsModalVisible" :visible="icsModalVisible" :qrText="icsQRText" @close="icsModalVisible = false" />
    <StateLogModal v-model:show="showStateLogModal" @confirm="onStateLogConfirm" />
  </div>
</template>

<script setup lang="ts">
// ------------------------ 导入依赖 ------------------------
import { ref, onMounted, onUnmounted, computed, defineAsyncComponent, provide, watch, nextTick } from "vue";
import { storeToRefs } from "pinia";
import { onBeforeRouteLeave, useRoute } from "vue-router";
import { useViewStateStore } from "@/stores/useViewStateStore";
import { readScroll, restoreScroll } from "@/composables/useViewScroll";

import type { Activity } from "@/core/types/Activity";
import { ViewType } from "@/core/constants";
import { useResize } from "@/composables/layout/useResize";
import { useVisualViewportKeyboard } from "@/composables/layout/useVisualViewportKeyboard";
import IcsExportModal from "@/components/DayPlanner/IcsExportModal.vue";
import HomeHeader from "@/components/home/HomeHeader.vue";
import MobileHomeFab from "@/components/platform/MobileHomeFab.vue";
import { useTagStore } from "@/stores/useTagStore";
import {
  canDeleteActivity,
  handleAddActivity,
  handleDeleteActivity,
  handleRestoreActivity,
  passPickedActivity,
  togglePomoType,
} from "@/services/activity/activityService";
import { repeatActivityToDay } from "@/services/activity/repeatActivityToDay";
import { findLiveTodoForActivity } from "@/services/activity/collapseDuplicateTodos";
import { updateScheduleStatus, updateTodoStatus, handleSuspendTodo } from "@/services/planner/plannerService";
import { handleExportOrQR, type DataRow } from "@/services/planner/icsService";
import { taskService } from "@/services/task/taskService";

import { useSettingStore } from "@/stores/useSettingStore";
import { useDataStore } from "@/stores/useDataStore";
import { useLifePlannerLayerStore } from "@/stores/useLifePlannerLayerStore";
import { autoSyncDebounced, uploadAllDebounced } from "@/core/utils/autoSync";
import { useDevice } from "@/composables/platform/useDevice";
import { CAPTURE_UI_ENABLED } from "@/core/capture";
import { getLifeRecordKind, LIFE_RECORD_DEFS, lifeRecordDayOf } from "@/core/lifeRecord";
import { findLifeRecordTaskForDay } from "@/services/lifeRecord/lifeRecordService";
import { usePublicHolidays, plannerHolidayMapKey, plannerHolidayRangeKey } from "@/composables/planner/usePublicHolidays";
import {
  markPlannerCalendarCycleApply,
  nextPlannerViewFromCalendarClick,
  syncPlannerCalendarCycleOnViewChange,
} from "@/composables/planner/plannerCalendarCycle";
import { registerPlannerKeyboardCommandApi } from "@/composables/keyboard/usePlannerKeyboardCommands";
import { registerPlannerDayEnterEditTitle, registerPlannerDaySpaceToggleCheck } from "@/composables/keyboard/usePlannerKeyboardNavigator";
import {
  useHomePlannerNavigator,
  type HomeDayPlannerKeyboardExpose,
  type UseHomePlannerNavigatorOptions,
} from "@/composables/home/useHomePlannerNavigator";
import { useHomePlannerKeyboard } from "@/composables/home/useHomePlannerKeyboard";
import { useHomePlannerRowEdits } from "@/composables/home/useHomePlannerRowEdits";
import { syncLedgerFromTodoTitle } from "@/services/ledger/ledgerService";

// ======================== 响应式状态与初始化 ========================
// 不直接import Naive和以下组建加速启动
const { isMobile } = useDevice();
const {
  viewportInnerH,
  viewportInnerW,
  isKeyboardOverlapApprox,
  rootCssVars,
  attachListeners: attachVisualViewportListeners,
  detachListeners: detachVisualViewportListeners,
} = useVisualViewportKeyboard();
const TimeTable = defineAsyncComponent(() => import("@/components/TimeTable/TimeTable.vue"));
const DayPlanner = defineAsyncComponent(() => import("@/components/DayPlanner/DayPlanner.vue"));
const WeekPlanner = defineAsyncComponent(() => import("@/components/WeekPlanner/WeekPlanner.vue"));
const MonthPlanner = defineAsyncComponent(() => import("@/components/MonthPlanner/MonthPlanner.vue"));
const YearPlanner = defineAsyncComponent(() => import("@/components/YearPlanner/YearPlanner.vue"));
const TaskTracker = defineAsyncComponent(() => import("@/components/TaskTracker/TaskTracker.vue"));
const LifeRecordDaySheet = defineAsyncComponent(() => import("@/components/LifeRecord/LifeRecordDaySheet.vue"));
const ActivitySheet = defineAsyncComponent(() => import("@/components/ActivitySheet/ActivitySheet.vue"));
const CapturePanel = defineAsyncComponent(() => import("@/components/Capture/CapturePanel.vue"));
const StateLogModal = defineAsyncComponent(() => import("@/components/TaskTracker/StateLogModal.vue"));

// -- 基础UI状态
const settingStore = useSettingStore();
const dataStore = useDataStore();
const tagStore = useTagStore();
const viewState = useViewStateStore();
const homeRoot = ref<HTMLElement | null>(null);
const HOME_SCROLL = [".right", ".planner-view-container", ".task-container", ".section-content-container"];

/** 记一句右栏是否实际展示（入口关闭时忽略残留 showAi） */
const showCaptureUi = computed(() => CAPTURE_UI_ENABLED && settingStore.settings.showAi);

/** 窄屏仅活动：隐藏空 middle，避免与右栏双纵向滚、iOS 焦点滚冲突 */
const activityOnlyMobile = computed(
  () => isMobile.value && settingStore.settings.showActivity && !settingStore.settings.showPlanner && !showCaptureUi.value,
);

const showPopover = ref(false);
const popoverMessage = ref("");
const taskRecordEditing = ref(false);
/** 日待办行内编辑（移动）：临时收起下方 Task 区，不改变 showTask 设置 */
const mobileDayTodoInlineEditing = ref(false);
/** 生活 sheet 里输入聚焦：临时收起 middle-top，失焦恢复；不改 showPlanner */
const sheetInputActive = ref(false);
function onSheetInputActive(active: boolean) {
  sheetInputActive.value = active;
}
/** 手机日视图打开生活记录（喝/吃/厕/睡）：临时藏 planner，关闭选中后恢复；不改 showPlanner 设置 */
const mobileLifeRecordOpen = computed(() => {
  if (!isMobile.value) return false;
  if (settingStore.settings.viewSet !== "day") return false;
  const task = dataStore.selectedTask;
  if (!task || task.deleted) return false;
  return getLifeRecordKind(dataStore.activityById.get(task.sourceId)) != null;
});
/** 系统键盘与 vv 连续变化时关掉 height/max-height 过渡，避免目标高度每帧变化导致跳动 */
const suppressMobilePlannerMotion = computed(
  () =>
    isMobile.value &&
    (mobileDayTodoInlineEditing.value || mobileLifeRecordOpen.value || isKeyboardOverlapApprox.value || sheetInputActive.value),
);
const showStateLogModal = ref(false);
let unregisterPlannerCommandApi: (() => void) | null = null;
let unregisterPlannerDaySpaceToggleCheck: (() => void) | null = null;
let unregisterPlannerDayEnterEditTitle: (() => void) | null = null;
function setTaskRecordEditing(v: boolean) {
  taskRecordEditing.value = v;
}

const route = useRoute();

const taskTrackerRef = ref<{ endTaskRecordEditing: () => void } | null>(null);
const dayPlannerRef = ref<HomeDayPlannerKeyboardExpose | null>(null);

function onFinishTaskRecordEditing() {
  taskTrackerRef.value?.endTaskRecordEditing();
}

// 使用 storeToRefs 获取状态和计算属性
const {
  activityList,
  todoList,
  scheduleList,
  taskList,
  ledgerList,
  activeId,
  selectedTaskId,
  selectedActivityId,
  selectedRowId,
  activityById,
  todoById,
  scheduleById,
  todoByActivityId,
  scheduleByActivityId,
  taskByActivityId,
  childrenOfActivity,
  todosForCurrentViewWithTags,
  schedulesForCurrentView,
  todosForCurrentViewWithTaskRecords,
} = storeToRefs(dataStore);

/** 选中子活动时展开祖先，避免新建或点中子项后仍被收起挡住 */
function expandAncestorsOf(activityId: number | null | undefined) {
  if (activityId == null) return;
  const collapsed = settingStore.settings.collapsedActivityIds;
  const seen = new Set<number>();
  let parentId = activityById.value.get(activityId)?.parentId ?? null;
  while (parentId != null && !seen.has(parentId)) {
    seen.add(parentId);
    if (collapsed[parentId]) delete collapsed[parentId];
    parentId = activityById.value.get(parentId)?.parentId ?? null;
  }
}

watch(
  [selectedActivityId, activeId],
  ([selected, active]) => {
    expandAncestorsOf(selected);
    if (active != null && active !== selected) expandAncestorsOf(active);
  },
  { immediate: true },
);

const { plannerNavigatorActive } = useHomePlannerNavigator({
  settingStore,
  dayPlannerRef,
  todosForCurrentViewWithTaskRecords,
  schedulesForCurrentView,
  todoById,
  scheduleById,
  selectedRowId,
  selectedActivityId,
  selectedTaskId,
  activeId,
} as UseHomePlannerNavigatorOptions);

const dateService = dataStore.dateService;

const { holidayByDateKey, holidayLoadedRange } = usePublicHolidays();
provide(plannerHolidayMapKey, holidayByDateKey);
provide(plannerHolidayRangeKey, holidayLoadedRange);

const { saveAllDebounced, cleanSelection } = dataStore;
// ======================== 0. UI 更新相关 ========================

/** 月视图：header 🍅 单击切换统计模式（会话级） */
const monthShowStatsOnly = ref(viewState.homeMonthStatsOnly);
const lifePlannerLayerStore = useLifePlannerLayerStore();
const { lifeView: lifePlannerLifeView, daySheetOpen, daySheetTaskIds, mobilePreviewSolo } =
  storeToRefs(lifePlannerLayerStore);

const isViewDateToday = computed(() => dateService.isViewDateToday);

/** 选中的是普通 planner 行（非生活记录），task 区应切任务预览 */
const hasPlannerRowSelected = computed(() => {
  const id = selectedRowId.value;
  if (id == null) return false;
  const todo = todoById.value.get(id);
  if (todo && !todo.deleted) {
    if (getLifeRecordKind(activityById.value.get(todo.activityId)) == null) return true;
  }
  const schedule = scheduleById.value.get(id);
  if (schedule && !schedule.deleted) {
    if (getLifeRecordKind(activityById.value.get(schedule.activityId)) == null) return true;
  }
  return false;
});

/** 生活整合 sheet 激活：有普通待办/日程选中时让位给 TaskTracker */
const daySheetActive = computed(() => daySheetOpen.value && !hasPlannerRowSelected.value);
/** 日视图 sheet 只占 task 区（今日图 / 过往表），不藏 planner；周月点进仍占满 middle */
const daySheetHidesPlanner = computed(() => {
  if (!daySheetActive.value) return false;
  if (settingStore.settings.viewSet === "day") return false;
  return true;
});
/** 换天只定一次：当天图，其余表。不跟生活图层来回切 */
const daySheetInitialView = computed(() => (isViewDateToday.value ? "chart" : "table"));

const timetableLayoutVisible = computed(() => settingStore.settings.showTimetable && !mobilePreviewSolo.value);
const taskAreaVisible = computed(() => daySheetActive.value || (settingStore.settings.showTask && !mobilePreviewSolo.value));

watch(daySheetActive, (active) => {
  if (!active) sheetInputActive.value = false;
});

watch(
  () => settingStore.settings.viewSet,
  (view, prev) => {
    syncPlannerCalendarCycleOnViewChange();
    lifePlannerLayerStore.onViewSetChange(view);
    // 日视图的录入区只占下方任务区；离开日视图先关掉，避免切到周/月后铺满中间
    if (prev === "day" && view !== "day") lifePlannerLayerStore.closeDaySheet();
    // 手机进入日视图默认打开录入
    if (isMobile.value && view === "day") lifePlannerLayerStore.enterDaySheet();
  },
);

watch(
  () => dataStore.isDataLoaded && isMobile.value && settingStore.settings.viewSet === "day",
  (ready) => {
    if (ready) lifePlannerLayerStore.enterDaySheet();
  },
  { immediate: true },
);
function toggleMonthShowStatsOnly() {
  monthShowStatsOnly.value = !monthShowStatsOnly.value;
}

const appDateTimestamp = computed(() => dateService.appDateTimestamp);

// 进入年视图（点击头部年份）
const onYearJump = () => {
  settingStore.settings.viewSet = "year";
  settingStore.settings.topHeight = isMobile.value ? 440 : 450;
};

const onDayJump = () => {
  settingStore.settings.viewSet = "day";
  settingStore.settings.topHeight = isMobile.value ? 305 : 300;
};

// 年视图中点击月份标题 → 进入月视图并定位到该月
const onYearNavigateToMonth = (monthStartTs: number) => {
  settingStore.settings.viewSet = "month";
  settingStore.settings.topHeight = isMobile.value ? 435 : 610;
  dateService.navigateTo(monthStartTs);
};

// 年视图中点击周编号 → 进入周视图并定位到该周
const onYearNavigateToWeek = (weekStartTs: number) => {
  settingStore.settings.viewSet = "week";
  settingStore.settings.topHeight = isMobile.value ? 435 : 610;
  dateService.navigateTo(weekStartTs);
};

// weekplanner month 引起变化日期
const onMonthJump = () => {
  settingStore.settings.viewSet = "month";
  settingStore.settings.topHeight = isMobile.value ? 435 : 610;
};

const onWeekJump = () => {
  settingStore.settings.viewSet = "week";
  settingStore.settings.topHeight = isMobile.value ? 435 : 610;
};

// 选择进入日视图的具体日期
const onDateSelectDayView = (day: number) => {
  settingStore.settings.viewSet = "day";
  settingStore.settings.topHeight = 300;
  dateService.setAppDate(day);
  dataStore.setSelectedDate(day);
  // 进入具体日期后，清除选中状态
  selectedActivityId.value = null; // ActivitySheet 选中的 activity.id
  selectedTaskId.value = null; // Planner 选中的 .taskId
  selectedRowId.value = null; // Planner todo.id 或 schedule.id 用于重复
};

// 选择周月视图的这一天timetable会加载这天信息
const onDateSelect = (day: number) => {
  dateService.setAppDate(day);
  dataStore.setSelectedDate(day);
  selectedActivityId.value = null;
  selectedTaskId.value = null;
  // 不清除selectedRowId.value，因为周月视图里需要选中todo.id 或 schedule.id 用于重复
};

// 非day 生活可视化：点日期 badge → 进整合 sheet
// 前提：当天已有生活数据；无数据不建桶、不开 sheet（date-select 已选中这天）
const onOpenDaySheetFromCell = (dayStart: number) => {
  if (!hasLifeRecordDataForDay(dayStart)) return;
  dateService.setAppDate(dayStart);
  lifePlannerLayerStore.openDaySheet();
};

/** 当天 4 类任一有生活记录 → true */
function hasLifeRecordDataForDay(dayStart: number): boolean {
  for (const def of LIFE_RECORD_DEFS) {
    const task = findLifeRecordTaskForDay(taskList.value, def.kind, dayStart, activityById.value);
    if (task && (task.lifeRecords?.length ?? 0) > 0) return true;
  }
  return false;
}

// week和month planner 引起选中的任务行
const onItemChange = (id: number, activityId?: number, taskId?: number) => {
  // 生活记录：进入整合 sheet。日键看标题，不从待办 id 反推
  const task = taskId != null ? taskList.value.find((t) => t.id === taskId) : undefined;
  const actId = activityId ?? task?.sourceId ?? todoById.value.get(id)?.activityId;
  if (actId != null) {
    const kind = getLifeRecordKind(dataStore.activityById.get(actId));
    if (kind) {
      dateService.setAppDate(task ? (lifeRecordDayOf(task) ?? id) : id);
      lifePlannerLayerStore.openDaySheet();
      return;
    }
  }
  selectedRowId.value = null;
  activeId.value = undefined;
  selectedActivityId.value = null;
  if (activityId) {
    selectedActivityId.value = activityId;
    selectedRowId.value = id;
    const todo = todoById.value.get(id);
    const schedule = scheduleById.value.get(id);

    if (todo?.status !== "done" && todo?.status !== "cancelled" && schedule?.status !== "done" && schedule?.status !== "cancelled") {
      activeId.value = activityId;
    }
  } else {
    selectedActivityId.value = null;
    activeId.value = undefined;
  }
  if (taskId) {
    selectedTaskId.value = taskId;
    selectedRowId.value = id;
  } else {
    selectedTaskId.value = null;
  }
};

// 离开页面兜底（Tauri 桌面端同样可用）
window.addEventListener("beforeunload", () => {
  try {
    saveAllDebounced.flush();
  } catch {}
});

/**  显示错误提示弹窗 */
function showErrorPopover(message: string) {
  popoverMessage.value = message;
  showPopover.value = true;
  // 3秒后自动隐藏
  setTimeout(() => {
    showPopover.value = false;
  }, 3000);
}

// ======================== 2. Activity 相关 ========================

/** 新增活动 */
function onAddActivity(newActivity: Activity) {
  activeId.value = null;
  activityList.value.push(newActivity);

  if (newActivity.class === "S") {
    handleAddActivity(scheduleList.value, newActivity, {
      activityById: activityById.value,
    });
  }

  // 自动转换为任务
  const task = taskService.createTaskFromActivity(newActivity.id, newActivity.title);
  taskList.value = [...taskList.value, task];

  // 回写 activity.taskId
  newActivity.taskId = task.id;
  newActivity.synced = false;
  newActivity.lastModified = Date.now();

  // 更新相关的 todo 和 schedule 的 taskId（如果有的话）
  const todo = todoByActivityId.value.get(newActivity.id);
  if (todo) todo.taskId = task.id;
  const schedule = scheduleByActivityId.value.get(newActivity.id);
  if (schedule) schedule.taskId = task.id;

  // 同步 UI 选中
  activeId.value = newActivity.id;
  selectedActivityId.value = newActivity.id;
  selectedTaskId.value = task.id;

  saveAllDebounced();
}

// 快速新增待办（activity + task 走 onAddActivity，与 Activity 表新增一致）
function onQuickAddTodo() {
  const newActivity: Activity = {
    id: Date.now(),
    class: "T",
    title: "",
    estPomoI: "",
    pomoType: "🍅",
    status: "ongoing",
    dueDate: appDateTimestamp.value,
    parentId: null,
    synced: false,
    deleted: false,
    lastModified: Date.now(),
  };

  onAddActivity(newActivity);

  const { newTodo } = passPickedActivity(newActivity, appDateTimestamp.value, isViewDateToday.value);
  if (newActivity.taskId != null) {
    newTodo.taskId = newActivity.taskId;
  }
  todoList.value = [...todoList.value, newTodo];
  selectedRowId.value = newTodo.id;
  saveAllDebounced();
}

type StateLogConfirmPayload = {
  energyValue: number;
  rewardValue: number;
  title?: string;
  recordedAt: number;
};

function onStateLogConfirm(payload: StateLogConfirmPayload) {
  const titleSuffix = payload.title?.trim();
  const fullTitle = titleSuffix
    ? `E${payload.energyValue} R${payload.rewardValue}: ${titleSuffix}`
    : `E${payload.energyValue} R${payload.rewardValue}`;

  const newActivity: Activity = {
    id: Date.now(),
    class: "T",
    title: fullTitle,
    estPomoI: "",
    pomoType: "🍅",
    status: "ongoing",
    dueDate: appDateTimestamp.value,
    parentId: null,
    synced: false,
    deleted: false,
    lastModified: Date.now(),
  };

  const dedupTagIds: number[] = [];
  for (const [index, slotTagId] of (dataStore.stateLogTagSlotIds ?? []).entries()) {
    const slotKey = index + 1;
    if (dataStore.stateLogTagSlotChecks?.[slotKey] !== true) continue;
    if (typeof slotTagId !== "number") continue;
    if (dedupTagIds.includes(slotTagId)) continue;
    dedupTagIds.push(slotTagId);
  }
  if (dedupTagIds.length > 0) {
    newActivity.tagIds = dedupTagIds;
    tagStore.touchTagsLastUsed(dedupTagIds);
  }

  activityList.value.push(newActivity);

  const task = taskService.createTaskFromActivity(newActivity.id, newActivity.title);
  taskList.value = [...taskList.value, task];
  newActivity.taskId = task.id;
  newActivity.synced = false;
  newActivity.lastModified = Date.now();

  const { newTodo } = passPickedActivity(newActivity, appDateTimestamp.value, isViewDateToday.value);
  newTodo.taskId = task.id;
  newTodo.startTime = payload.recordedAt;
  newTodo.synced = false;
  newTodo.lastModified = Date.now();
  todoList.value = [...todoList.value, newTodo];

  const recordDescription = titleSuffix || undefined;
  taskService.addRewardRecord(task.id, payload.rewardValue, recordDescription, payload.recordedAt);
  taskService.addEnergyRecord(task.id, payload.energyValue, recordDescription, payload.recordedAt);

  activeId.value = newActivity.id;
  selectedActivityId.value = newActivity.id;
  selectedTaskId.value = task.id;
  selectedRowId.value = newTodo.id;
  saveAllDebounced();
}

// 快速新增日程
function onQuickAddSchedule(isUntaetigkeit: boolean) {
  const newActivity: Activity = {
    id: Date.now(),
    class: "S",
    title: "",
    estPomoI: "",
    pomoType: "🍅",
    status: "",
    dueRange: [isViewDateToday.value ? Date.now() : dateService.combineDateAndTime(appDateTimestamp.value, Date.now()), "30"], // 使用当前视图日期
    parentId: null,
    isUntaetigkeit: isUntaetigkeit,
    synced: false,
    deleted: false,
    lastModified: Date.now(),
  };
  activityList.value.push(newActivity);

  // 创建关联的 task
  const task = taskService.createTaskFromActivity(newActivity.id, newActivity.title);
  taskList.value = [...taskList.value, task];

  // 回写 activity.taskId
  newActivity.taskId = task.id;
  newActivity.synced = false;
  newActivity.lastModified = Date.now();

  // 创建新的 schedule，使用 appDateTimestamp（选中的日期）
  if (newActivity.class === "S") {
    const newSchedule = handleAddActivity(scheduleList.value, newActivity, { activityById: activityById.value });
    if (newSchedule) {
      selectedRowId.value = newSchedule.id;
    }
  }

  selectedActivityId.value = newActivity.id;
  activeId.value = newActivity.id;
  selectedTaskId.value = task.id;
  saveAllDebounced();
}

function collectVisibleActivityRowIdsFromDom(): number[] {
  const ids: number[] = [];
  for (const el of document.querySelectorAll<HTMLElement>(".activity-row[data-row-id]")) {
    const n = Number(el.dataset.rowId);
    if (Number.isFinite(n)) ids.push(n);
  }
  return ids;
}

function focusActivityAfterDelete(deletedIndex: number) {
  selectedRowId.value = null;
  void nextTick(() => {
    const afterIds = collectVisibleActivityRowIdsFromDom();
    const focusId =
      afterIds.length === 0
        ? null
        : deletedIndex >= 0 && deletedIndex < afterIds.length
          ? afterIds[deletedIndex]!
          : afterIds[afterIds.length - 1]!;
    if (focusId != null) {
      activeId.value = focusId;
      selectedActivityId.value = focusId;
      selectedTaskId.value = activityById.value.get(focusId)?.taskId ?? null;
    } else {
      activeId.value = null;
      selectedActivityId.value = null;
      selectedTaskId.value = null;
    }
  });
}

/** 多选时去掉「祖先也在选中集」的子项，避免父删级联后再对子 id 误恢复 */
function filterTopmostActivityIds(ids: number[]): number[] {
  const set = new Set(ids);
  return ids.filter((id) => {
    let parentId = activityById.value.get(id)?.parentId ?? null;
    while (parentId != null) {
      if (set.has(parentId)) return false;
      parentId = activityById.value.get(parentId)?.parentId ?? null;
    }
    return true;
  });
}

function applySoftDeleteSideEffects(id: number) {
  delete settingStore.settings.collapsedActivityIds[id];
  delete settingStore.settings.activityRank[id];
  const deletedActivity = activityList.value.find((a: Activity) => a.id === id);
  if (deletedActivity) {
    deletedActivity.synced = false;
    deletedActivity.lastModified = Date.now();
  }
}

/** 批量删/恢复：同视图同质，整批只判一次（已删→全恢复，未删→全删除） */
function onDeleteActivitiesBatch(rawIds: number[]) {
  const ids = filterTopmostActivityIds(rawIds);
  if (!ids.length) return;

  const first = ids.map((id) => activityById.value.get(id)).find((a) => a != null);
  if (!first) return;

  const deps = {
    activityById: activityById.value,
    childrenByParentId: childrenOfActivity.value,
  };

  const beforeIds = collectVisibleActivityRowIdsFromDom();
  const indices = ids.map((id) => beforeIds.indexOf(id)).filter((i) => i >= 0);
  const focusIndex = indices.length ? Math.min(...indices) : -1;

  if (first.deleted) {
    for (const id of ids) {
      handleRestoreActivity(
        activityList.value,
        todoList.value,
        scheduleList.value,
        taskList.value,
        id,
        deps,
        ledgerList.value,
      );
    }
    focusActivityAfterDelete(focusIndex);
    saveAllDebounced();
    return;
  }

  for (const id of ids) {
    if (!canDeleteActivity(id, deps, activityList.value)) {
      showErrorPopover("请先清空子项目再删除！");
      return;
    }
  }
  for (const id of ids) {
    const ok = handleDeleteActivity(
      activityList.value,
      todoList.value,
      scheduleList.value,
      taskList.value,
      id,
      deps,
      ledgerList.value,
    );
    if (!ok) {
      showErrorPopover("请先清空子项目再删除！");
      break;
    }
    applySoftDeleteSideEffects(id);
  }

  focusActivityAfterDelete(focusIndex);
  saveAllDebounced();
}

/** 删除或恢复活动及其关联的 todo/schedule */
function onDeleteActivity(id: number | number[] | null | undefined) {
  if (id == null) return;
  if (Array.isArray(id)) {
    onDeleteActivitiesBatch(id);
    return;
  }

  // 获取活动信息
  const activity = activityById.value.get(id);
  if (!activity) return;

  // 根据 deleted 状态决定删除还是恢复
  if (activity.deleted) {
    // 恢复活动
    const result = handleRestoreActivity(
      activityList.value,
      todoList.value,
      scheduleList.value,
      taskList.value,
      id,
      {
        activityById: activityById.value,
        childrenByParentId: childrenOfActivity.value,
      },
      ledgerList.value,
    );

    if (result) {
      activeId.value = null;
      selectedTaskId.value = null;
      saveAllDebounced();
    }
  } else {
    // 删除活动
    const result = handleDeleteActivity(
      activityList.value,
      todoList.value,
      scheduleList.value,
      taskList.value,
      id,
      {
        activityById: activityById.value,
        childrenByParentId: childrenOfActivity.value,
      },
      ledgerList.value,
    );
    if (!result) {
      showErrorPopover("请先清空子项目再删除！");
      return;
    }

    applySoftDeleteSideEffects(id);

    // 删后焦点：同下标（原下一行）；若删的是末行则落到新末行（原 -2）
    const beforeIds = collectVisibleActivityRowIdsFromDom();
    const deletedIndex = beforeIds.indexOf(id);
    focusActivityAfterDelete(deletedIndex);
    saveAllDebounced();
  }
}

/** Convert：T → Todo；S → Schedule（类型守恒，避免 S 缺 Schedule 时误建无 pomoType 的 Todo） */
function onPickActivity(activity: Activity) {
  activity.status = "ongoing";
  activity.synced = false;
  activity.lastModified = Date.now();

  if (activity.class === "S") {
    let sch = scheduleByActivityId.value.get(activity.id);
    if (!sch || sch.deleted) {
      const created = handleAddActivity(scheduleList.value, activity, { activityById: activityById.value });
      if (created) {
        if (activity.taskId != null) created.taskId = activity.taskId;
        sch = created;
      }
    }
    selectedActivityId.value = activity.id;
    selectedRowId.value = sch?.id ?? null;
    selectedTaskId.value = activity.taskId ?? sch?.taskId ?? null;
    saveAllDebounced();
    return;
  }

  // 已有未删 Todo 则复用，避免双机 Convert 后再各建一条
  const existingTodo = findLiveTodoForActivity(activity.id);
  if (existingTodo) {
    selectedActivityId.value = activity.id;
    selectedRowId.value = existingTodo.id;
    selectedTaskId.value = existingTodo.taskId ?? activity.taskId ?? null;
    saveAllDebounced();
    return;
  }

  const { newTodo } = passPickedActivity(activity, appDateTimestamp.value, isViewDateToday.value);
  if (activity.taskId != null) newTodo.taskId = activity.taskId;
  todoList.value = [...todoList.value, newTodo];
  selectedActivityId.value = activity.id;
  selectedRowId.value = newTodo.id;
  selectedTaskId.value = newTodo.taskId ?? activity.taskId ?? null;
  saveAllDebounced();
}

/** 激活红色高亮可以编辑文字 */
function onUpdateActiveId(id: number | null | undefined) {
  activeId.value = id;
  selectedActivityId.value = null; // 避免多重高亮

  const activity = id != null ? activityById.value.get(id) : undefined;
  const todo = id != null ? todoByActivityId.value.get(id) : undefined;
  const schedule = id != null ? scheduleByActivityId.value.get(id) : undefined;

  // 与活动关联的 todo/schedule 行，与看板选中一致（无关联则为 null）
  selectedRowId.value = todo?.id ?? schedule?.id ?? null;
  // 如果存在 taskId，就赋给 selectedTaskId，否则置空
  selectedTaskId.value = activity?.taskId || todo?.taskId || schedule?.taskId || null;
  // console.log("selectedTaskId.value", selectedTaskId.value);

  saveAllDebounced();
}

/** 修改番茄类型时的提示处理（不清 globalIndex，切换类型后位置不变） */
function onTogglePomoType(id: number | null | undefined) {
  if (id == null) return;
  const result = togglePomoType(id, { activityById: activityById.value });
  if (result) {
    showErrorPopover("活动的类型已切换！");
  }
  activeId.value = id;
  saveAllDebounced();
}

function handleTogglePomoTypeTodoId(id: number | null | undefined) {
  if (id == null) return;
  const todo = todoById.value.get(id);
  if (todo) {
    const result = togglePomoType(todo.activityId, { activityById: activityById.value });
    if (result) {
      showErrorPopover("活动的类型已切换！");
    }
    saveAllDebounced();
  }
}

/** 重复当前的活动（按钮/快捷键/周拖共用 repeatActivityToDay） */
function onRepeatActivity(noTodoRepeat: boolean) {
  if (selectedRowId.value == null && activeId.value == null) return;
  if (selectedRowId.value != null) {
    const todo = todoById.value.get(selectedRowId.value);
    const schedule = scheduleById.value.get(selectedRowId.value);
    const sourceActivityId = todo?.activityId || schedule?.activityId;
    if (!sourceActivityId) return;
    const sourceActivity = activityById.value.get(sourceActivityId);
    if (!sourceActivity) return;

    const result = repeatActivityToDay({
      sourceActivity,
      sourceTodo: todo ?? null,
      sourceSchedule: schedule ?? null,
      targetDayStart: appDateTimestamp.value,
      isTargetDayToday: isViewDateToday.value,
      activityOnly: noTodoRepeat && sourceActivity.class === "T",
      combineDateAndTime: dateService.combineDateAndTime,
      activities: activityList.value,
    });

    activityList.value.push(result.activity);
    taskList.value = [...taskList.value, result.task];
    if (result.todo) {
      todoList.value = [...todoList.value, result.todo];
      selectedRowId.value = result.todo.id;
    } else if (result.schedule) {
      scheduleList.value.push(result.schedule);
      selectedRowId.value = result.schedule.id;
    }
    activeId.value = result.activity.id;
    selectedActivityId.value = result.activity.id;
    selectedTaskId.value = result.task.id;
  } else if (activeId.value != null) {
    const activity = activityById.value.get(activeId.value);
    if (!activity) return;
    const result = repeatActivityToDay({
      sourceActivity: activity,
      targetDayStart: appDateTimestamp.value,
      isTargetDayToday: isViewDateToday.value,
      activityOnly: true,
      combineDateAndTime: dateService.combineDateAndTime,
      activities: activityList.value,
    });
    activityList.value.push(result.activity);
    taskList.value = [...taskList.value, result.task];
    activeId.value = result.activity.id;
    selectedActivityId.value = result.activity.id;
    selectedTaskId.value = result.task.id;
  }
  saveAllDebounced();
}

/** 创建子活动 */
function onCreateChildActivity(id: number | null | undefined) {
  if (id == null) return;
  // 找到Activity
  const selectActivity = activityById.value.get(id);

  if (selectActivity && !selectActivity.parentId) {
    const newActivity = {
      ...selectActivity, // 使用展开运算符复制 activity 的所有属性
      id: Date.now(), // 设置新的 id
      status: "" as "" | "delayed" | "ongoing" | "cancelled" | "done" | "suspended" | undefined, // 如果需要清空状态，可以在这里设置
      parentId: id,
      synced: false,
      deleted: false,
      lastModified: Date.now(),
    };
    activityList.value.push(newActivity);

    const task = taskService.createTaskFromActivity(newActivity.id, newActivity.title);
    taskList.value = [...taskList.value, task];

    // 回写 activity.taskId
    newActivity.taskId = task.id;
    newActivity.synced = false;
    newActivity.lastModified = Date.now();
    activeId.value = newActivity.id;
    selectedActivityId.value = newActivity.id;
  }
  saveAllDebounced();
}

function onIncreaseChildActivity(id: number | null | undefined) {
  if (id == null) return;
  // 找到Activity
  const selectActivity = activityById.value.get(id);
  if (selectActivity) {
    selectActivity.parentId = null;
    selectActivity.synced = false;
    selectActivity.lastModified = Date.now();
  }
  saveAllDebounced();
}

// ======================== 3. Planner/任务相关操作 ========================
const icsModalVisible = ref(false);
const icsQRText = ref("");

// 视图数据汇总
// 将你现有视图数据，映射为 DataRow[]
const viewSet = computed(() => settingStore.settings.viewSet as "day" | "week" | "month" | "year");

const datasetsForCurrentView = computed<DataRow[]>(() => {
  if (viewSet.value === "day") {
    return [
      ...(schedulesForCurrentView.value ?? []).map((s: any) => ({
        type: "S" as const,
        item: s,
      })),
      ...(todosForCurrentViewWithTaskRecords.value ?? []).map((t: any) => ({
        type: "T" as const,
        item: t,
      })),
    ];
  } else if (viewSet.value === "week") {
    return [
      ...(schedulesForCurrentView.value ?? []).map((s: any) => ({
        type: "S" as const,
        item: s,
      })),
      ...(todosForCurrentViewWithTags.value ?? []).map((t: any) => ({
        type: "T" as const,
        item: t,
      })),
    ];
  } else {
    return [
      ...(schedulesForCurrentView.value ?? []).map((s: any) => ({
        type: "S" as const,
        item: s,
      })),
      ...(todosForCurrentViewWithTags.value ?? []).map((t: any) => ({
        type: "T" as const,
        item: t,
      })),
    ];
  }
});

async function onIcsExport() {
  const res = await handleExportOrQR(datasetsForCurrentView.value as DataRow[], selectedRowId.value, {
    idGetter: (item: any) => String(item?.id ?? item?._id ?? item?.uuid ?? ""),
  });

  if (res.ok) {
    if (res.mode === "qr") {
      icsQRText.value = res.qrText;
      icsModalVisible.value = true;
    } else {
      // 文件保存成功
      showErrorPopover(`已保存到 ${res.path}`);
    }
  } else {
    switch (res.reason) {
      case "cancelled":
        showErrorPopover("已取消保存");
        break;
      case "empty":
        showErrorPopover("当前无可导出的数据");
        break;
      case "not_found":
        showErrorPopover("未找到所选条目");
        break;
      default:
        showErrorPopover(`导出失败：${res.detail ?? "未知错误"}`);
        break;
    }
  }
}

/** Todo 更新状态（勾选） */
function onUpdateTodoStatus(id: number, isChecked: boolean) {
  const todo = todoById.value.get(id);
  if (!todo) {
    console.error(`[onUpdateTodoStatus] 错误：无法在 todoList 中找到 id 为 ${id} 的项目。`);
    return;
  }

  // 根据 isChecked 状态，决定新的 status 和 doneTime
  const newStatus = isChecked ? "done" : "";
  let doneTime: number | undefined;

  if (isViewDateToday.value && isChecked) {
    // 只有在任务之前没有完成时间的情况下，才设置新的完成时间
    if (todo.doneTime == undefined) {
      const now = new Date();
      doneTime = now.getTime();
    }
  }
  updateTodoStatus(id, doneTime, newStatus);
  saveAllDebounced();
}

/** 更新待办事项的番茄钟估计 */
function onUpdateTodoEst(id: number, estPomo: number[]) {
  // 更新 todoList 中的数据
  const todo = todoById.value.get(id);
  if (todo) {
    todo.estPomo = estPomo;
    todo.synced = false;
    todo.lastModified = Date.now();
  }
  const activity = todo?.activityId != null ? activityById.value.get(todo.activityId) : undefined;
  if (activity && estPomo) {
    const newEstPomoI = estPomo[0] ? estPomo[0].toString() : undefined;
    if (activity.estPomoI !== newEstPomoI) {
      activity.estPomoI = newEstPomoI;
      activity.synced = false;
      activity.lastModified = Date.now();
    }
  }
  saveAllDebounced();
}

/** 更新待办事项的实际番茄钟完成情况 */
function onUpdateTodoPomo(id: number, realPomo: number[]) {
  const todo = todoById.value.get(id);
  if (todo) {
    todo.realPomo = realPomo;
    todo.synced = false;
    todo.lastModified = Date.now();
  }
  saveAllDebounced();
}

function onUpdateTodoPriority(updates: Array<{ id: number; priority: number }>) {
  if (!Array.isArray(updates) || updates.length === 0) return;

  // 逐个更新 todo.priority
  for (const { id, priority } of updates) {
    const todo = todoById.value.get(id);
    if (todo) {
      todo.priority = priority;
      todo.synced = false;
      todo.lastModified = Date.now();
    }
  }
  saveAllDebounced();
}

/** Todo 推迟处理 */
function onSuspendTodo(id: number) {
  handleSuspendTodo(id);
  saveAllDebounced();
}

/** Todo 取消 */
function onCancelTodo(id: number) {
  // 更新 todoList 中的数据
  const todo = todoById.value.get(id);
  if (todo) {
    todo.synced = false;
    todo.lastModified = Date.now();
    todo.status = "cancelled";
    const activity = activityById.value.get(todo.activityId);
    if (!activity) {
      console.warn(`未找到 activityId 为 ${todo.activityId} 的 activity`);
      return;
    }
    activity.status = "cancelled";
    activity.synced = false;
    activity.lastModified = Date.now();
    const childActivities = childrenOfActivity.value.get(activity.id) ?? [];
    for (const child of childActivities) {
      child.status = "cancelled";
      child.synced = false;
      child.lastModified = Date.now();
    }
  }
  saveAllDebounced();
}

/** Todo 撤销取消（同时联动 Activity） */
function onUncancelTodo(id: number) {
  const todo = todoById.value.get(id);
  if (!todo) return;

  // 只对 cancelled 状态生效，避免误触影响其它状态
  if (todo.status !== "cancelled") return;

  todo.status = "";
  todo.statusCleared = true;
  todo.synced = false;
  todo.lastModified = Date.now();

  const activity = activityById.value.get(todo.activityId);
  if (!activity) {
    console.warn(`未找到 activityId 为 ${todo.activityId} 的 activity`);
    saveAllDebounced();
    return;
  }

  // 撤销取消：恢复为默认状态（与新增/普通活动一致）
  activity.status = "" as any;
  activity.synced = false;
  activity.lastModified = Date.now();

  // 子活动同步撤销取消
  const childActivities = childrenOfActivity.value.get(activity.id) ?? [];
  for (const child of childActivities) {
    if (child.status === "cancelled") {
      child.status = "" as any;
      child.synced = false;
      child.lastModified = Date.now();
    }
  }

  saveAllDebounced();
}

/** 移动端 FAB：回到当下（日期/日视图 + 清筛选；onDateSet('today') 已清选中） */
function onMobileFabResetToPresent() {
  dataStore.clearActivityFilters();
  settingStore.settings.viewSet = "day";
  onDateSet("today");
  settingStore.settings.topHeight = isMobile.value ? 305 : 300;
  selectedTaskId.value = null;
}

/** 移动端 FAB：与 Day 表头 cancel 一致 */
function onMobileFabCancelPlannerRow() {
  const id = selectedRowId.value;
  if (id == null) return;
  if (todoById.value.has(id)) onCancelTodo(id);
  else if (scheduleById.value.has(id)) onCancelSchedule(id);
}

/** 移动端 FAB：与 Day 表头 suspend 一致（仅 todo 行） */
function onMobileFabSuspendPlannerRow() {
  const id = selectedRowId.value;
  if (id == null) return;
  const todo = todoById.value.get(id);
  if (todo) {
    onSuspendTodo(todo.id);
    activeId.value = todo?.activityId;
    selectedActivityId.value = todo?.activityId;
  }
}

/** Schedule 取消 */
function onCancelSchedule(id: number) {
  // 更新 ScheduleList 中的数据
  const schedule = scheduleById.value.get(id);
  if (schedule) {
    schedule.status = "cancelled";
    schedule.synced = false;
    schedule.lastModified = Date.now();
    const activity = activityById.value.get(schedule.activityId);
    if (!activity) {
      console.warn(`未找到 activityId 为 ${schedule.activityId} 的 activity`);
      return;
    }
    activity.status = "cancelled";
    activity.synced = false;
    activity.lastModified = Date.now();
  }
  saveAllDebounced();
}

/** Schedule 撤销取消（同时联动 Activity） */
function onUncancelSchedule(id: number) {
  const schedule = scheduleById.value.get(id);
  if (!schedule) return;
  if (schedule.status !== "cancelled") return;

  schedule.status = "";
  schedule.statusCleared = true;
  schedule.synced = false;
  schedule.lastModified = Date.now();

  const activity = activityById.value.get(schedule.activityId);
  if (!activity) {
    console.warn(`未找到 activityId 为 ${schedule.activityId} 的 activity`);
    saveAllDebounced();
    return;
  }

  activity.status = "" as any;
  activity.synced = false;
  activity.lastModified = Date.now();

  saveAllDebounced();
}

/** Schedule 勾选完成 */
function onUpdateScheduleStatus(id: number, isChecked: boolean) {
  const schedule = scheduleById.value.get(id);
  if (!schedule) {
    console.error(`[onUpdateScheduleStatus] 错误：无法在 scheduleList 中找到 id 为 ${id} 的项目。`);
    return;
  }

  // 2. 根据 isChecked 状态，决定新的 status 和 doneTime
  const newStatus = isChecked ? "done" : "";
  let doneTime: number | undefined;

  if (isViewDateToday.value && isChecked) {
    // 只有在任务之前没有完成时间的情况下，才设置新的完成时间
    if (schedule.doneTime == undefined) {
      const now = new Date();
      doneTime = now.getTime();
    }
  }
  updateScheduleStatus(id, doneTime, newStatus);
  saveAllDebounced();
}

/** 修改日期切换按钮的处理函数 */
function onDateSet(direction: "prev" | "next" | "today" | "query", queryTs?: number | null) {
  let day: number;
  switch (direction) {
    case "prev":
      day = dateService.navigateByView("prev");
      dataStore.setSelectedDate(day);
      break;
    case "next":
      day = dateService.navigateByView("next");
      dataStore.setSelectedDate(day);
      break;
    case "today":
      day = dateService.navigateByView("today");
      dataStore.setSelectedDate(day);
      dateService.setAppDate(day);
      selectedActivityId.value = null;
      selectedTaskId.value = null;
      activeId.value = undefined;
      selectedRowId.value = null;
      break;
    case "query":
      if (queryTs) {
        day = dateService.navigateTo(new Date(queryTs));
        dataStore.setSelectedDate(day);
        dateService.setAppDate(day);
      }
      break;
  }
  selectedTaskId.value = null;
}

// 切换视图：非日先回日；从日连点则日→周→月→年
function onViewSet() {
  const cur = settingStore.settings.viewSet as ViewType;
  const next = nextPlannerViewFromCalendarClick(cur);
  markPlannerCalendarCycleApply();
  settingStore.settings.viewSet = next;
  if (next === "week" || next === "month") {
    settingStore.settings.topHeight = 610;
  } else if (next === "year") {
    settingStore.settings.topHeight = 450;
  } else {
    settingStore.settings.topHeight = 300;
  }
}

const plannerKeyboard = useHomePlannerKeyboard({
  onDateSet,
  onQuickAddTodo,
  onStateLogConfirm: () => {
    showStateLogModal.value = true;
  },
  onQuickAddSchedule,
  onRepeatActivity,
  onIcsExport,
  onEditField: plannerKeyboardEditField,
  settingStore,
  dateService,
  appDateTimestamp,
  activeId,
  selectedRowId,
  selectedActivityId,
  selectedTaskId,
  activityList,
  taskList,
  activityById,
  todoById,
  scheduleById,
  saveAllDebounced,
  createTaskFromActivity: taskService.createTaskFromActivity,
});

const {
  handleEditScheduleTitle,
  handleEditTodoTitle,
  handleEditTodoFromTitle,
  handleEditScheduleStart,
  handleEditTodoStart,
  handleEditTodoDone,
  handleEditScheduleDone,
  handleEditScheduleDuration,
  handleEditScheduleLocation,
} = useHomePlannerRowEdits({
  todoById,
  scheduleById,
  activityById,
  taskByActivityId,
  appDateTimestamp,
  dateService,
  saveAllDebounced,
  onTodoTitleSaved(todoId, rawTitle) {
    const todo = todoById.value.get(todoId);
    if (!todo) return rawTitle;
    const activity = activityById.value.get(todo.activityId);
    if (!activity) return rawTitle;
    const { normalizedTitle } = syncLedgerFromTodoTitle(
      ledgerList.value,
      {
        activityId: todo.activityId,
        todoId: todo.id,
        rawTitle,
        defaultCurrency: settingStore.settings.defaultCurrency,
      },
      {
        resolveOrCreateTagByName: (name) => tagStore.addTag(name, "#2080f0", "rgba(206, 227, 252, 0.5)").id,
      },
    );
    return normalizedTitle;
  },
  onScheduleTitleSaved(scheduleId, rawTitle) {
    const schedule = scheduleById.value.get(scheduleId);
    if (!schedule) return rawTitle;
    const activity = activityById.value.get(schedule.activityId);
    if (!activity) return rawTitle;
    const { normalizedTitle } = syncLedgerFromTodoTitle(
      ledgerList.value,
      {
        activityId: schedule.activityId,
        scheduleId: schedule.id,
        rawTitle,
        defaultCurrency: settingStore.settings.defaultCurrency,
      },
      {
        resolveOrCreateTagByName: (name) => tagStore.addTag(name, "#2080f0", "rgba(206, 227, 252, 0.5)").id,
      },
    );
    return normalizedTitle;
  },
});

function plannerKeyboardEditField(field: "title" | "start" | "done" | "duration" | "location"): boolean {
  const rowId = selectedRowId.value;
  if (rowId == null) return false;

  const todo = todoById.value.get(rowId);
  if (todo) {
    if (field === "duration" || field === "location") return false;
    if (settingStore.settings.viewSet !== "day") return false;
    return dayPlannerRef.value?.startTodoKeyboardEdit(field) ?? false;
  }

  const schedule = scheduleById.value.get(rowId);
  if (schedule) {
    if (settingStore.settings.viewSet !== "day") return false;
    return dayPlannerRef.value?.startScheduleKeyboardEdit(field) ?? false;
  }

  return false;
}

// ======================== 8. 生命周期 Hook ========================
onMounted(() => {
  // console.log("HomeView mounted");
  // 仅首次进首页对齐今天；切走再回来保留当前日期
  if (!viewState.homeDateReady) {
    dateService.navigateByView("today");
    viewState.homeDateReady = true;
  }
  attachVisualViewportListeners();
  void restoreScroll(homeRoot.value, viewState.homeScroll);
  unregisterPlannerCommandApi = registerPlannerKeyboardCommandApi(plannerKeyboard.plannerCommandApi);
  unregisterPlannerDaySpaceToggleCheck = registerPlannerDaySpaceToggleCheck(() => {
    if (route.name !== "Home") return false;
    if (settingStore.settings.viewSet !== "day") return false;
    if (!settingStore.settings.showPlanner) return false;
    if (selectedRowId.value == null) return false;
    return dayPlannerRef.value?.toggleSelectedRowCheckKeyboard() ?? false;
  });
  unregisterPlannerDayEnterEditTitle = registerPlannerDayEnterEditTitle(() => {
    if (route.name !== "Home") return false;
    if (settingStore.settings.viewSet !== "day") return false;
    if (!settingStore.settings.showPlanner) return false;
    if (selectedRowId.value == null) return false;
    return plannerKeyboardEditField("title");
  });
});

onUnmounted(() => {
  viewState.homeMonthStatsOnly = monthShowStatsOnly.value;
  viewState.homeScroll = readScroll(homeRoot.value, HOME_SCROLL);
  disconnectMiddleResizeObserver();
  if (unregisterPlannerCommandApi) {
    unregisterPlannerCommandApi();
    unregisterPlannerCommandApi = null;
  }
  if (unregisterPlannerDaySpaceToggleCheck) {
    unregisterPlannerDaySpaceToggleCheck();
    unregisterPlannerDaySpaceToggleCheck = null;
  }
  if (unregisterPlannerDayEnterEditTitle) {
    unregisterPlannerDayEnterEditTitle();
    unregisterPlannerDayEnterEditTitle = null;
  }
  autoSyncDebounced.flush(); //立即执行
  detachVisualViewportListeners();
});

//  路由切换前保存（Vue Router）
onBeforeRouteLeave(() => {
  console.log("路由切换前保存");
  uploadAllDebounced.flush();
});
// ======================== 9. 页面尺寸调整  ========================

const leftWidth = computed({
  get: () => {
    const w = settingStore.settings.leftWidth;
    // 手机不能拖宽；旧默认 80 提到 84，多出来的 4px 给记录 emoji 跨过原边界
    return isMobile.value ? Math.max(w, 84) : w;
  },
  set: (v) => (settingStore.settings.leftWidth = v),
});

const TIMETABLE_LEFT_MIN_WIDTH_DESKTOP = 120;
const TIMETABLE_LEFT_NORMAL_WIDTH_DESKTOP = 160;
const TIMETABLE_LEFT_EDIT_WIDTH_DESKTOP = 265;
const timetableLeftWidthBeforeEdit = ref<number | null>(null);

// 日程表进入/退出编辑时左栏目标宽度（与 TimeTable 约定）
function onTimetableEdit(editing: boolean) {
  if (isMobile.value) return;
  if (editing) {
    timetableLeftWidthBeforeEdit.value = leftWidth.value;
    if (leftWidth.value < TIMETABLE_LEFT_EDIT_WIDTH_DESKTOP) {
      leftWidth.value = TIMETABLE_LEFT_EDIT_WIDTH_DESKTOP;
    }
    return;
  }

  const previousWidth = timetableLeftWidthBeforeEdit.value;
  timetableLeftWidthBeforeEdit.value = null;
  if (typeof previousWidth === "number" && Number.isFinite(previousWidth)) {
    leftWidth.value = Math.max(TIMETABLE_LEFT_MIN_WIDTH_DESKTOP, Math.min(320, previousWidth));
    return;
  }
  leftWidth.value = TIMETABLE_LEFT_NORMAL_WIDTH_DESKTOP;
}

// 桌面端：通过按钮/快捷键关闭日程栏时，重置到常规宽度，避免下次打开仍保持编辑态宽度
watch(
  () => settingStore.settings.showTimetable,
  (showTimetable) => {
    if (isMobile.value || showTimetable) return;
    timetableLeftWidthBeforeEdit.value = null;
    leftWidth.value = TIMETABLE_LEFT_NORMAL_WIDTH_DESKTOP;
  },
);
const rightWidth = computed({
  get: () => settingStore.settings.rightWidth,
  set: (v) => (settingStore.settings.rightWidth = v),
});
const topHeight = computed({
  get: () => settingStore.settings.topHeight,
  set: (v) => (settingStore.settings.topHeight = v),
});

/** 中间栏 DOM，用于 ResizeObserver 得到与 flex 布局一致的真实可用高度 */
const middleColumnEl = ref<HTMLElement | null>(null);
const middleColumnHeightPx = ref(0);
let middleResizeObserver: ResizeObserver | null = null;
let middleColumnHeightRaf = 0;
let pendingMiddleColumnHPx: number | null = null;

function disconnectMiddleResizeObserver() {
  if (middleColumnHeightRaf) {
    cancelAnimationFrame(middleColumnHeightRaf);
    middleColumnHeightRaf = 0;
  }
  pendingMiddleColumnHPx = null;
  middleResizeObserver?.disconnect();
  middleResizeObserver = null;
}

watch(
  middleColumnEl,
  (el) => {
    disconnectMiddleResizeObserver();
    if (!el || typeof ResizeObserver === "undefined") return;
    middleResizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const h = entry.contentRect.height;
      if (h <= 0) return;
      const rounded = Math.round(h);
      if (!isMobile.value) {
        middleColumnHeightPx.value = rounded;
        return;
      }
      // 移动端键盘动画时 RO 可能在同一帧内多次触发，合并到下一帧只应用最后一次，减轻 middle-top 高度来回拉扯
      pendingMiddleColumnHPx = rounded;
      if (middleColumnHeightRaf) return;
      middleColumnHeightRaf = requestAnimationFrame(() => {
        middleColumnHeightRaf = 0;
        if (pendingMiddleColumnHPx != null) {
          middleColumnHeightPx.value = pendingMiddleColumnHPx;
          pendingMiddleColumnHPx = null;
        }
      });
    });
    middleResizeObserver.observe(el);
  },
  { flush: "post", immediate: true },
);

/** 计划表+任务分屏时用于换算的「中间栏总高」：实测优先，避免视口启发式与列真实高度不一致导致过渡末尾闪一下 */
const plannerMiddleAvailPx = computed(() => {
  const m = middleColumnHeightPx.value;
  if (m > 0) return Math.max(180, m);
  return Math.max(180, viewportInnerH.value - 24);
});

const isLandscapeViewport = computed(() => viewportInnerW.value > viewportInnerH.value);

/** 任务区是否与计划表分栏显示（尊重设置；移动端待办编辑时临时不占位） */
const taskPanelLayoutVisible = computed(
  () => settingStore.settings.showTask && !mobileDayTodoInlineEditing.value && !mobilePreviewSolo.value,
);

/** 移动端横屏或总高度不足时限制 middle-top，避免任务区被挤没；桌面端仅在极端矮窗时收缩 */
const effectiveMiddleTopHeightPx = computed(() => {
  if (!settingStore.settings.showPlanner || !settingStore.settings.showTask || mobileDayTodoInlineEditing.value || mobilePreviewSolo.value) return topHeight.value;
  const avail = plannerMiddleAvailPx.value;
  const minTask = 100;
  const maxTop = Math.max(120, avail - minTask);
  if (!isMobile.value) {
    return topHeight.value + minTask > avail ? Math.min(topHeight.value, maxTop) : topHeight.value;
  }
  const needCap = isLandscapeViewport.value || topHeight.value + minTask > avail;
  return needCap ? Math.min(topHeight.value, maxTop) : topHeight.value;
});

/** 计划表顶区行内样式：分屏与「收起任务」两端尽量共用 plannerMiddleAvailPx，便于 height transition 对齐 */
const middleTopPlannerStyle = computed(() => {
  if (!settingStore.settings.showPlanner) return {};
  if (sheetInputActive.value) {
    return { height: "0px", minHeight: "0px", overflow: "hidden", padding: "0px" };
  }
  if (taskPanelLayoutVisible.value) {
    return { height: `${effectiveMiddleTopHeightPx.value}px` };
  }
  if (isMobile.value && settingStore.settings.showTask && mobileDayTodoInlineEditing.value) {
    return { height: `${plannerMiddleAvailPx.value}px` };
  }
  return { height: "calc(100% - env(safe-area-inset-bottom) * 1.35)" };
});

const { startResize: startVerticalResize } = useResize(topHeight, "vertical", 0, 670);
const { startResize: startLeftResize } = useResize(
  leftWidth,
  "horizontal",
  isMobile.value ? 75 : TIMETABLE_LEFT_MIN_WIDTH_DESKTOP,
  320,
  false, // 左侧面板（桌面端 max 需 ≥ 日程表编辑宽度）
);
const { startResize: startRightResize } = useResize(
  rightWidth,
  "horizontal",
  50,
  1600,
  true, // 右侧面板
);
</script>

<style scoped>
.home-root {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.home-content {
  display: flex;
  flex: 1 1 auto;
  flex-direction: row;
  min-height: 0;
  overflow: hidden;
  background: var(--color-background-light-light);
  justify-content: center;
}

.left {
  padding: 5px 10px 0px 10px;
  box-sizing: border-box;
  overflow: hidden;
  margin-right: 0;
  background: var(--color-background);
  /* flex 子项默认会 shrink，不写则 store 里 leftWidth=200 也会被压成很窄 */
  flex-shrink: 0;
  min-width: 0px;
}

.right {
  padding: 8px 8px 0px 8px;
  box-sizing: border-box;
  overflow-x: hidden;
  overflow-y: auto;
  margin-left: 0;
  background: var(--color-background);
  min-width: 90px;
  min-height: 0;
}

/* 仅活动：隐藏 middle、右栏单滚动链 */
.home-root--activity-only-mobile .middle {
  display: none !important;
}
.home-root--activity-only-mobile .right {
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}

.middle {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 0px;
  box-sizing: border-box;
  overflow: hidden;
  min-width: 0px;
  margin: 0;
}

/* 移动端横屏兜底：中间栏可滚，避免 planner+task 仍偶发裁切时无法到达任务区 */
.middle.middle--landscape-fallback {
  overflow-y: auto;
}

.middle-alone {
  margin: 0 auto;
}

.middle-top {
  background: var(--color-background);
  padding: 4px;
  box-sizing: border-box;
  flex-direction: column;
  display: flex;
  flex-shrink: 0;
}

@media (max-width: 768px) {
  .middle.middle--mobile-planner-height-anim .middle-top {
    transition: height 0.3s cubic-bezier(0.32, 0.72, 0, 1);
  }
}

@media (max-width: 768px) {
  /* 系统键盘与行内编辑联动时高度目标连续变化，关掉过渡避免「追着跑」 */
  .middle.middle--suppress-planner-motion.middle--mobile-planner-height-anim .middle-top,
  .middle.middle--suppress-planner-motion .middle-bottom.middle-bottom--motion {
    transition: none !important;
  }
}

@media (prefers-reduced-motion: reduce) {
  .middle.middle--mobile-planner-height-anim .middle-top,
  .middle-bottom--motion {
    transition: none !important;
  }
}

.middle-bottom {
  flex: 1;
  min-height: 0;
  background: var(--color-background);
  padding: 4px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}

@media (max-width: 768px) {
  .middle-bottom.middle-bottom--motion {
    transition:
      max-height 0.32s cubic-bezier(0.32, 0.72, 0, 1),
      opacity 0.24s ease,
      padding-block 0.22s ease;
    max-height: min(120vh, 4000px);
  }
}
@media (min-width: 769px) {
  .middle-bottom.middle-bottom--motion {
    max-height: none;
  }
}

.middle-bottom--collapsed {
  max-height: 0 !important;
  opacity: 0;
  flex: 0 0 0 !important;
  min-height: 0 !important;
  padding-top: 0;
  padding-bottom: 0;
  overflow: hidden;
  pointer-events: none;
}

.task-container {
  background: var(--color-background);
  flex: 1;
  overflow: auto;
  min-height: 0; /* 重要：允许 flex 子项收缩 */
  display: flex;
  flex-direction: column;
  height: 100%;
}

.planner-view-container {
  flex: 1;
  overflow: auto;
  min-height: 0; /* 重要：允许 flex 子项收缩 */
  display: flex;
  flex-direction: column;
  height: 100%;
}

.resize-handle {
  height: 1px;
  background: var(--color-background-dark);
  cursor: ns-resize;
  position: relative;
  margin: 0;
}

.resize-handle:hover {
  background: var(--color-blue);
  height: 4px;
}

/* .resize-handle::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 30px;
  height: 4px;
  background: #ccc;
  border-radius: 2px;
} */

.resize-handle-horizontal {
  width: 1px;
  background: var(--color-background-dark);
  cursor: ew-resize;
  position: relative;
  margin: 0;
}

.resize-handle-horizontal:hover {
  background: var(--color-blue);
  width: 4px;
}

/* .resize-handle-horizontal::after {
  content: "";
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 4px;
  height: 30px;
  background: #ccc;
  border-radius: 2px;
} */

@media (max-width: 650px) {
  .middle-top {
    padding-right: 0;
  }

  .left {
    padding: 5px 2px 0px 8px !important;
  }

  .middle-top,
  .middle-bottom {
    padding-left: 0;
  }

  .right {
    padding: 5px 6px 0px 6px !important;
    width: 100% !important;
    /* 窄屏禁 .right 纵滚，减轻 iOS 整块上移与灰带 */
    overflow-y: hidden;
  }

  .home-root--activity-only-mobile .right {
    width: auto !important;
  }

  .resize-handle-horizontal,
  .resize-handle {
    display: none;
  }
  .planner-view-container {
    scrollbar-gutter: stable;
    padding-left: 4px;
  }
  /* 显示左侧时刻表时，间距由 .left 右 padding 承担，避免双重间距 */
  .left ~ .middle .planner-view-container {
    padding-left: 0;
  }
}

@media (max-height: 500px) {
  .resize-handle-horizontal,
  .resize-handle {
    display: none;
  }
}
</style>
