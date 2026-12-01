<template>
  <div
    v-if="!(taskRecordEditing && suppressFinishEditFab)"
    class="mobile-home-fab"
    :aria-label="taskRecordEditing ? '完成编辑' : '快捷操作'"
  >
    <div v-if="taskRecordEditing" class="mobile-home-fab__anchor">
      <n-button
        type="success"
        circle
        secondary
        size="large"
        class="mobile-home-fab__trigger"
        :focusable="false"
        title="完成编辑"
        @click="emit('finish-task-record-editing')"
      >
        <template #icon>
          <n-icon :component="Checkmark20Filled" />
        </template>
      </n-button>
    </div>
    <div v-else class="mobile-home-fab__anchor">
      <!-- 往左：横向 add -->
      <n-popover
        v-model:show="panelShow"
        trigger="manual"
        placement="left-end"
        :show-arrow="false"
        content-class="mobile-home-fab-popover"
        :z-index="110"
        style="background: var(--color-background); box-shadow: none; --n-padding: 0; border-radius: 20px"
      >
        <template #trigger>
          <span class="mobile-home-fab__ghost-trigger" aria-hidden="true" />
        </template>
        <div class="mobile-home-fab__left">
          <n-button
            v-if="!showActivityPanel && !isAppleMobile"
            size="large"
            secondary
            circle
            :title="isLandscapeNow ? '切回竖屏' : '锁定横屏'"
            @click.stop="toggleOrientationByDirection"
          >
            <template #icon>
              <n-icon :component="ArrowRotateCounterclockwise20Regular" />
            </template>
          </n-button>
          <n-button
            v-if="showActivityPanel"
            size="large"
            secondary
            circle
            title="选中上一行"
            :disabled="!canMoveRowSelection"
            @click.stop="moveFabRowSelection(-1)"
          >
            <template #icon>
              <n-icon :component="ArrowUp20Regular" />
            </template>
          </n-button>
          <n-button
            v-if="showActivityPanel"
            size="large"
            secondary
            circle
            title="选中下一行"
            :disabled="!canMoveRowSelection"
            @click.stop="moveFabRowSelection(1)"
          >
            <template #icon>
              <n-icon :component="ArrowDown20Regular" />
            </template>
          </n-button>
          <n-button size="large" secondary circle type="info" @click="emit('quick-add-schedule', true)">
            <template #icon>
              <n-icon :component="CloudAdd20Regular" />
            </template>
          </n-button>
          <n-button size="large" secondary circle type="info" @click="emit('quick-add-schedule', false)">
            <template #icon>
              <n-icon :component="CalendarAdd24Regular" />
            </template>
          </n-button>
          <n-button size="large" secondary circle type="info" @click="emit('quick-add-todo')">
            <template #icon>
              <n-icon :component="AddCircle24Regular" />
            </template>
          </n-button>
        </div>
      </n-popover>

      <!-- 往上：纵向（与 ActivityButtons 对齐的交互） -->
      <n-popover
        v-model:show="panelShow"
        trigger="manual"
        placement="top-end"
        :show-arrow="false"
        content-class="mobile-home-fab-popover"
        style="background: var(--color-background); box-shadow: none; --n-padding: 0; border-radius: 20px"
        :z-index="110"
      >
        <template #trigger>
          <span class="mobile-home-fab__ghost-trigger" aria-hidden="true" />
        </template>
        <div class="mobile-home-fab__up">
          <template v-if="showRowActions">
            <n-button
              v-if="!showActivityPanel"
              class="mobile-home-fab__cancel-button"
              size="large"
              secondary
              circle
              @click.stop="emit('cancel-planner-row')"
              :title="cancelPlannerRowTitle"
              :disabled="!canCancelPlannerRow"
            >
              <template #icon>
                <n-icon size="20">
                  <DismissCircle20Regular />
                </n-icon>
              </template>
            </n-button>
            <n-button
              v-if="!showActivityPanel"
              class="mobile-home-fab__suspend-button"
              size="large"
              secondary
              circle
              @click.stop="emit('suspend-planner-row')"
              title="撤销选中任务，退回活动清单"
              :disabled="isSelectedRowDone || selectedRowId === null || isSelectedClassS"
            >
              <template #icon>
                <n-icon size="20">
                  <ChevronCircleRight48Regular />
                </n-icon>
              </template>
            </n-button>
            <n-button
              v-if="showActivityPanel"
              @click="handlePickActivity"
              :disabled="effectiveActivityId == null || isDeleted || isSelectedRowDone"
              circle
              secondary
              type="default"
              size="large"
              :title="isSelectedClassS ? '预约：跳转日期' : '任务：跳转日期|选择'"
            >
              <template #icon>
                <n-icon><ChevronCircleLeft48Regular /></n-icon>
              </template>
            </n-button>
            <template v-if="showActivityPanel">
              <n-button
                v-if="!hasParent && !selectedRowHasParent"
                secondary
                circle
                type="default"
                size="large"
                title="生成子活动"
                :disabled="isSelectedRowDone || isSelectedClassS || isDeleted || noSelectedActivity"
                @click="emit('create-child-activity', effectiveActivityId ?? null)"
              >
                <template #icon>
                  <n-icon><TextGrammarArrowRight24Regular /></n-icon>
                </template>
              </n-button>
              <n-button
                v-else
                secondary
                type="success"
                circle
                size="large"
                title="升级为兄弟"
                :disabled="effectiveActivityId == null || isSelectedClassS"
                @click="emit('increase-child-activity', effectiveActivityId ?? null)"
              >
                <template #icon>
                  <n-icon><TextGrammarArrowLeft24Regular /></n-icon>
                </template>
              </n-button>
            </template>
            <n-button
              :title="isDeleted && effectiveActivityId != null ? '恢复活动' : '删除活动'"
              @click="emit('delete-activity', effectiveActivityId ?? null)"
              circle
              secondary
              :type="isDeleted ? 'error' : 'default'"
              size="large"
              :disabled="isSelectedRowDone || noSelectedActivity"
            >
              <template #icon>
                <n-icon>
                  <DeleteDismiss24Regular v-if="isDeleted && effectiveActivityId != null" />
                  <Delete24Regular v-else />
                </n-icon>
              </template>
            </n-button>
          </template>
          <n-button
            v-if="showRowActions"
            title="重复活动"
            @click="emit('repeat-activity', showActivityPanel)"
            circle
            secondary
            type="default"
            size="large"
          >
            <template #icon>
              <n-icon><ArrowRepeatAll24Regular /></n-icon>
            </template>
          </n-button>
        </div>
        <n-button v-if="showBackToToday" quaternary circle type="info" size="large" @click="emit('reset-to-present')">
          <template #icon><n-icon size="24" :component="AnimalTurtle24Regular" /></template>
        </n-button>
        <n-button v-else-if="showQuickStateLog" quaternary circle type="warning" size="large" @click="handleOpenStateLog">
          <template #icon>
            <n-icon size="24" :component="EmojiSmileSlight24Regular" />
          </template>
        </n-button>
      </n-popover>

      <n-button type="info" circle secondary size="large" class="mobile-home-fab__trigger" :focusable="false" @click="togglePanel">
        <template #icon>
          <n-icon :component="Add24Regular" />
        </template>
      </n-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onUnmounted, toRefs, nextTick } from "vue";
import { storeToRefs } from "pinia";
import { NButton, NIcon, NPopover } from "naive-ui";
import {
  Add24Regular,
  Checkmark20Filled,
  AddCircle24Regular,
  CalendarAdd24Regular,
  CloudAdd20Regular,
  EmojiSmileSlight24Regular,
  AnimalTurtle24Regular,
  ChevronCircleRight48Regular,
  ChevronCircleLeft48Regular,
  DeleteDismiss24Regular,
  Delete24Regular,
  TextGrammarArrowRight24Regular,
  TextGrammarArrowLeft24Regular,
  ArrowRepeatAll24Regular,
  DismissCircle20Regular,
  ArrowUp20Regular,
  ArrowDown20Regular,
  ArrowRotateCounterclockwise20Regular,
} from "@vicons/fluent";
import { hasActivityVisibleRows, moveActivityVisibleSelection } from "@/composables/keyboard/useActivityKeyboardNavigator";
import { hasPlannerNavigatorRows, movePlannerNavigator } from "@/composables/keyboard/usePlannerKeyboardNavigator";
import type { Activity } from "@/core/types/Activity";
import { timestampToDatetime } from "@/core/utils";
import { hasAnyProgress } from "@/services/timer/realPomoState";
import { useDataStore } from "@/stores/useDataStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useDevice } from "@/composables/platform/useDevice";

const emit = defineEmits<{
  (e: "notify", message: string): void;
  (e: "update-active-id", id: number | null | undefined): void;
  (e: "pick-activity", activity: Activity): void;
  (e: "delete-activity", id: number | null | undefined): void;
  (e: "create-child-activity", id: number | null | undefined): void;
  (e: "increase-child-activity", id: number | null | undefined): void;
  (e: "quick-add-todo"): void;
  (e: "open-state-log"): void;
  (e: "quick-add-schedule", isUntaetigkeit: boolean): void;
  (e: "reset-to-present"): void;
  (e: "suspend-planner-row"): void;
  (e: "cancel-planner-row"): void;
  (e: "repeat-activity", noTodoRepeat: boolean): void;
  (e: "finish-task-record-editing"): void;
}>();

const props = defineProps<{
  taskRecordEditing: boolean;
  /** 为 true 时不渲染整块 FAB（如 iPhone 任务编辑 + 系统完成条） */
  suppressFinishEditFab?: boolean;
}>();
const { taskRecordEditing, suppressFinishEditFab } = toRefs(props);
const settingStore = useSettingStore();
const { isLandscape, isIOS, isIOSDevice } = useDevice();
/** iPhone/iPad 无 orientation.lock，隐藏强制横屏钮 */
const isAppleMobile = computed(
  () => isIOS || isIOSDevice.value || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1),
);

const dataStore = useDataStore();
const {
  activeId,
  selectedActivityId,
  selectedRowId,
  isSelectedRowDone,
  selectedActivity,
  selectedRowHasParent,
  activityById,
  todoByActivityId,
  scheduleByActivityId,
  todoById,
  scheduleById,
} = storeToRefs(dataStore);
const dateService = dataStore.dateService;

const isDeleted = computed(() => selectedActivity.value?.deleted ?? false);
const isSelectedClassS = computed(() => selectedActivity.value?.class === "S");
const hasParent = computed(() => selectedActivity.value?.parentId ?? null);

/** 看板 activeId 与 Tracker 同步后的 selectedActivityId 择一有效（与 ActivityButtons 一致） */
const effectiveActivityId = computed(() => {
  const a = activeId.value;
  if (a != null && a !== undefined) return a;
  return selectedActivityId.value;
});

/** 与 ActivitySheet 一致：无选中且非今日 →「回到当下」 */
const showBackToToday = computed(() => !dateService.isViewDateToday);
const showRowActions = computed(() => selectedRowId.value != null || activeId.value != null || selectedActivityId.value != null);
const showActivityPanel = computed(() => settingStore.settings.showActivity);
/** 状态快记先藏起来，入口还不对；回到当下仍显示 */
const showQuickStateLog = false;
const showPlannerPanel = computed(() => settingStore.settings.showPlanner);

/** 活动清单走可见行循环，计划表走普通上下键循环；两边都没开则不可用 */
const canMoveRowSelection = computed(() => {
  if (showActivityPanel.value) return hasActivityVisibleRows();
  if (showPlannerPanel.value) return hasPlannerNavigatorRows();
  return false;
});

function moveFabRowSelection(delta: 1 | -1) {
  const moved = showActivityPanel.value ? moveActivityVisibleSelection(delta) : movePlannerNavigator(delta);
  if (!moved) return;
  nextTick(() => scrollSelectedRowIntoViewIfNeeded());
}

function findSelectedRowElement(): HTMLElement | null {
  if (showActivityPanel.value) {
    const id = activeId.value ?? selectedActivityId.value;
    if (id == null) return null;
    return document.querySelector<HTMLElement>(`.activity-row[data-row-id="${id}"]`);
  }
  return document.querySelector<HTMLElement>("tr.selected-row, .item--selected");
}

/** 行与视口、以及中间滚动容器都没有交集时，才滚进可见区域 */
function isRowOnScreen(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  if (rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth) {
    return false;
  }
  let node = el.parentElement;
  while (node && node !== document.body) {
    const { overflowY, overflowX } = getComputedStyle(node);
    const scrolls = overflowY === "auto" || overflowY === "scroll" || overflowX === "auto" || overflowX === "scroll";
    if (scrolls) {
      const bounds = node.getBoundingClientRect();
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom || rect.right <= bounds.left || rect.left >= bounds.right) {
        return false;
      }
    }
    node = node.parentElement;
  }
  return true;
}

function scrollSelectedRowIntoViewIfNeeded() {
  const el = findSelectedRowElement();
  if (!el || isRowOnScreen(el)) return;
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
}
const noSelectedActivity = computed(() => selectedRowId.value == null && selectedActivityId.value == null && activeId.value == null);

/** 与 DayTodo / DaySchedule 表头 cancel 一致 */
const canCancelPlannerRow = computed(() => {
  const id = selectedRowId.value;
  if (id == null) return false;

  const todo = todoById.value.get(id);
  if (todo) {
    return todo.status !== "done" && todo.status !== "cancelled" && !hasAnyProgress(todo);
  }

  const schedule = scheduleById.value.get(id);
  if (schedule) {
    return schedule.status !== "done" && schedule.status !== "cancelled";
  }

  return false;
});

const cancelPlannerRowTitle = computed(() => {
  const id = selectedRowId.value;
  if (id == null) return "取消";
  if (todoById.value.has(id)) return "取消选中任务，不退回活动清单";
  if (scheduleById.value.has(id)) return "取消选中日程";
  return "取消";
});

/** 与 ActivitySheet.pickActivity 一致 */
function handlePickActivity() {
  const aid = effectiveActivityId.value;
  if (aid == null || aid === undefined) {
    emit("notify", "请选择一个活动！");
    return;
  }

  const relatedTodo = todoByActivityId.value.get(aid);
  if (relatedTodo && !relatedTodo.deleted) {
    emit("notify", "【" + timestampToDatetime(relatedTodo.id) + "】启动待办");
    dateService.navigateTo(new Date(relatedTodo.id));
    emit("update-active-id", aid);
    return;
  }

  const relatedSchedule = scheduleByActivityId.value.get(aid);
  if (relatedSchedule) {
    if (relatedSchedule.activityDueRange[0]) {
      dateService.navigateTo(new Date(relatedSchedule.activityDueRange[0]));
      emit("update-active-id", aid);
    } else {
      emit("notify", "预约尚未设置时间！");
    }
    return;
  }

  const picked = activityById.value.get(aid);
  if (!picked) return;
  emit("pick-activity", picked);
}

const panelShow = ref(false);
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

const POPOVER_AUTO_DISMISS_MS = 50_000;

function clearDismissTimer() {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}

function scheduleDismiss() {
  clearDismissTimer();
  dismissTimer = setTimeout(() => {
    panelShow.value = false;
    dismissTimer = null;
  }, POPOVER_AUTO_DISMISS_MS);
}

function togglePanel() {
  panelShow.value = !panelShow.value;
}

function handleOpenStateLog() {
  panelShow.value = false;
  emit("open-state-log");
}

/** 以实际方向为准（不靠会话 flag；unlock alone 在安卓常停在横屏） */
const isLandscapeNow = computed(() => {
  const type = getScreenOrientation()?.type;
  if (type?.startsWith("landscape")) return true;
  if (type?.startsWith("portrait")) return false;
  return isLandscape.value;
});

function getScreenOrientation(): ScreenOrientation | null {
  if (typeof screen === "undefined") return null;
  return screen.orientation ?? null;
}

const FORCE_LANDSCAPE_CLASS = "fab-force-landscape";

function setForceLandscapeUi(on: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle(FORCE_LANDSCAPE_CLASS, on);
  // 横屏全屏用 innerHeight，避免 visualViewport 偏小在顶上留一条空
  if (on) {
    document.documentElement.style.setProperty("--app-vvh", `${window.innerHeight}px`);
  }
}

/** 回竖屏时退出全屏，让系统栏直接出来 */
async function exitFullscreenAlways() {
  if (typeof document === "undefined") return;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => void;
  };
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
  } catch {
    // ignore
  }
  try {
    if (doc.webkitFullscreenElement) doc.webkitExitFullscreen?.();
  } catch {
    // ignore
  }
}

async function ensureFullscreenForLock() {
  if (typeof document === "undefined" || document.fullscreenElement) return;
  const el = document.documentElement as HTMLElement & {
    requestFullscreen?: () => Promise<void>;
    webkitRequestFullscreen?: () => void;
  };
  if (typeof el.requestFullscreen === "function") {
    await el.requestFullscreen();
    return;
  }
  if (typeof el.webkitRequestFullscreen === "function") {
    el.webkitRequestFullscreen();
  }
}

async function lockOrientationWithFallback(o: ScreenOrientation, orientation: OrientationLockType) {
  try {
    await o.lock(orientation);
  } catch (firstErr) {
    try {
      await ensureFullscreenForLock();
      await o.lock(orientation);
    } catch {
      throw firstErr;
    }
  }
}

/** 竖→横：锁横并保持全屏，去掉顶留白；横→竖：锁竖并退出全屏 */
async function toggleOrientationByDirection() {
  const o = getScreenOrientation();
  if (!o || typeof o.lock !== "function") {
    panelShow.value = false;
    return;
  }
  const toPortrait = isLandscapeNow.value;
  try {
    if (toPortrait) {
      await lockOrientationWithFallback(o, "portrait");
      setForceLandscapeUi(false);
      await exitFullscreenAlways();
    } else {
      // 横屏要全屏本身，只去掉 #app safe-area 顶空，不要退出全屏
      await ensureFullscreenForLock();
      await lockOrientationWithFallback(o, "landscape");
      setForceLandscapeUi(true);
    }
  } catch {
    if (toPortrait) {
      setForceLandscapeUi(false);
      await exitFullscreenAlways();
    }
  }
  panelShow.value = false;
}

async function releaseOrientationLock() {
  const o = getScreenOrientation();
  try {
    o?.unlock?.();
  } catch {
    // ignore
  }
  setForceLandscapeUi(false);
  await exitFullscreenAlways();
}

watch(taskRecordEditing, (editing) => {
  if (editing) {
    panelShow.value = false;
    clearDismissTimer();
  }
});

watch(panelShow, (show) => {
  if (show) {
    scheduleDismiss();
  } else {
    clearDismissTimer();
  }
});

// Activity 打开时解开方向锁，避免 sticky
watch(showActivityPanel, (show) => {
  if (show) {
    void releaseOrientationLock();
  }
});

onUnmounted(() => {
  clearDismissTimer();
  // 不在卸载时 unlock/退全屏：进 mini 番茄钟会卸掉 Home/FAB，
  // 若此处释放，PWA 上点 expand 会退出全屏并丢掉横屏锁
});
</script>

<style scoped>
.mobile-home-fab {
  position: fixed;
  right: 15px;
  top: var(--vv-fab-top, calc(100dvh - 88px - max(30px, env(safe-area-inset-bottom, 0px))));
  bottom: auto;
  z-index: 90;
  pointer-events: auto;
}

.mobile-home-fab__anchor {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.mobile-home-fab__ghost-trigger {
  position: absolute;
  inset: 0;
  pointer-events: none;
  display: block;
}

.mobile-home-fab__trigger {
  position: relative;
  z-index: 1;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
}

.mobile-home-fab__up {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.mobile-home-fab__left {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}
</style>
