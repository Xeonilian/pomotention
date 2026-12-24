<template>
  <!-- 绑定 Ref 到 composable 返回的变量 -->
  <div class="pomodoro-mini-view-wrapper" ref="PomotentionTimerContainerRef">
    <n-config-provider :hljs="hljs">
      <n-layout class="app-layout" :class="{ 'app-layout--use-vv-height': isMobile }">
        <!-- Header -->
        <n-layout-header class="app-layout__header" :class="{ 'app-layout__header--hidden': isMiniMode }">
          <div class="app-layout__header-content">
            <!-- 桌面端显示完整菜单 -->
            <n-menu
              v-if="!isMobile"
              :options="menuOptions"
              mode="horizontal"
              :value="currentRoutePath"
              @update:value="handleMenuSelect"
              class="desktop-menu"
            />
            <!-- 移动端显示下拉菜单按钮 -->
            <n-dropdown
              v-else
              :options="dropdownMenuOptions"
              :value="currentRoutePath"
              @select="handleMenuSelect"
              trigger="click"
              placement="bottom-start"
            >
              <n-button size="tiny" text class="mobile-menu-button" title="菜单">
                <template #icon>
                  <n-icon size="18" :component="List24Filled" />
                </template>
              </n-button>
            </n-dropdown>
            <div class="app-layout__view-controls">
              <!-- 非首页仅保留番茄钟按钮，其余视图切换仍在首页与同组显示 -->
              <n-button
                v-for="control in headerToolbarControls"
                :key="control.key"
                :size="isMobile ? 'large' : 'medium'"
                tertiary
                type="default"
                :style="buttonStyle(control.show, control.key)"
                :title="control.title"
                @click="handleMainLayoutViewToggle(control.key)"
                class="header-button"
              >
                <template #icon>
                  <n-icon :component="control.icon" />
                </template>
              </n-button>

              <!-- Chart：布局选择（仅 chart 路由） -->
              <n-button
                v-if="isChartRoute"
                :size="isMobile ? 'large' : 'medium'"
                tertiary
                type="default"
                title="仪表盘布局"
                class="header-button"
                @click="showChartLayoutDialog = true"
              >
                <template #icon>
                  <n-icon :component="SquareMultiple20Regular" />
                </template>
              </n-button>

              <n-button
                v-if="!isMobile"
                :size="isMobile ? 'large' : 'medium'"
                tertiary
                type="default"
                title="数据库导入导出"
                class="header-button"
                @click="showDatabaseDialog = true"
              >
                <template #icon>
                  <n-icon>
                    <DatabasePerson20Regular />
                  </n-icon>
                </template>
              </n-button>
              <!-- 未登录时显示登录按钮 -->
              <n-button
                v-if="!isLoggedIn"
                :size="isMobile ? 'large' : 'medium'"
                type="error"
                title="登录/注册"
                tertiary
                class="header-button"
                @click="syncStore.handleLogin"
              >
                <template #icon>
                  <n-icon>
                    <Person20Filled />
                  </n-icon>
                </template>
              </n-button>

              <!-- 已登录：账号弹窗（同步 / 登出） -->
              <n-button
                v-if="isLoggedIn"
                :size="isMobile ? 'large' : 'medium'"
                :type="accountLogoutBtnType"
                tertiary
                :loading="syncStore.loggingOut"
                :title="accountLogoutBtnTitle"
                class="header-button"
                @click="handleLogoutButtonClick"
                @dblclick.prevent="handleLogoutButtonDoubleClick"
                @touchstart.stop.passive="onLogoutButtonTouchStart"
                @touchend.stop="onLogoutButtonTouchEnd"
                @touchcancel.stop.passive="onLogoutButtonTouchCancel"
              >
                <template #icon>
                  <n-icon>
                    <component :is="syncStore.isSyncing || syncStore.bootSyncPending ? CloudSync20Regular : Person20Regular" />
                  </n-icon>
                </template>
              </n-button>
              <n-button
                :size="isMobile ? 'large' : 'medium'"
                title="请我喝杯咖啡"
                text
                color="#ffcc5c"
                class="header-button"
                @click="showSupportDialog = true"
              >
                <template #icon>
                  <n-icon>
                    <DrinkCoffee24Filled />
                  </n-icon>
                </template>
              </n-button>
            </div>
          </div>
        </n-layout-header>

        <!-- Content -->
        <n-layout-content class="app-layout__content" :class="{ 'app-layout__content--full-height': isMiniMode }">
          <router-view v-if="!isMiniMode" class="app-layout__route" />

          <!-- 悬浮番茄钟容器 (正常模式) -->
          <div
            class="draggable-container"
            ref="draggableContainer"
            v-if="!isMiniMode && settingStore.settings.showPomodoro"
            style="touch-action: none"
            @pointerdown="handleDragStart"
          >
            <PomotentionTimer
              ref="pomotentionTimerRef"
              :showPomoSeq="showPomoSeq"
              :isMiniMode="isMiniMode"
              :isMobile="isMobile"
              @toggle-pomo-seq="showPomoSeq = !showPomoSeq"
              @report-size="handlePomotentionTimerSizeReport"
              @enter-mini="() => handleToggleOntopMode(reportedPomodoroWidth, reportedPomodoroHeight)"
            />
          </div>

          <!-- 独立番茄钟 (Mini模式) -->
          <PomotentionTimer
            ref="pomotentionTimerRef"
            v-if="isMiniMode"
            :showPomoSeq="showPomoSeq"
            :isMiniMode="isMiniMode"
            :isMobile="isMobile"
            @toggle-pomo-seq="showPomoSeq = !showPomoSeq"
            @report-size="handlePomotentionTimerSizeReport"
            @exit-mini-mode="handleToggleOntopMode(reportedPomodoroWidth, reportedPomodoroHeight, onExitMiniMode)"
            @exit-mini-mode-web="handleWebToggle(onExitMiniMode)"
          />
        </n-layout-content>

        <!-- Sync Footer：仅同步中或出错时显示 -->
        <n-layout-footer v-if="showSyncFooter" class="sync-footer" bordered>
          <div class="footer-content">
            <!-- 左侧：同步状态信息 -->
            <div class="sync-status">
              <div class="sync-status__icon" :class="`sync-status__icon--${syncStore.syncStatus}`">
                <n-icon>
                  <component :is="syncIcon" :size="14" color="var(--color-blue)" />
                </n-icon>
              </div>
              <div class="sync-status__info">
                <!-- <span class="sync-status__message">{{ syncStore.syncMessage }}</span>
                <span v-if="syncStore.lastSyncTimestamp" class="sync-status__time">{{ relativeTime }}</span> -->
                <n-tag
                  v-if="dataStore.hasUnsyncedData"
                  type="default"
                  size="tiny"
                  style="
                    font-size: 10px;
                    line-height: 16px;
                    display: flex;
                    align-items: center;
                    height: 16px;
                    justify-content: center;
                    margin-top: 1px;
                  "
                >
                  数据未同步
                </n-tag>
                <span v-if="syncStore.syncError && !isMobile" class="sync-status__error">{{ syncStore.syncError }}</span>
              </div>
            </div>

            <!-- 右侧：手动操作按钮（text 模式，不太明显） -->
            <div class="footer-actions">
              <n-button
                v-if="syncStore.isLoggedIn"
                text
                size="small"
                :loading="syncStore.isSyncing && syncStore.syncStatus === 'uploading'"
                :disabled="syncStore.isSyncing"
                @click="handleManualUpload"
                style="opacity: 0.6; font-size: 11px"
              >
                <template #icon>
                  <n-icon :size="12"><ArrowUp24Filled /></n-icon>
                </template>
                上传
              </n-button>
              <n-button
                v-if="syncStore.isLoggedIn"
                text
                size="small"
                :loading="syncStore.isSyncing && syncStore.syncStatus === 'downloading'"
                :disabled="syncStore.isSyncing"
                @click="handleManualDownload"
                style="opacity: 0.6; font-size: 11px"
              >
                <template #icon>
                  <n-icon :size="12"><ArrowDown24Filled /></n-icon>
                </template>
                下载
              </n-button>
              <n-button text size="small" style="opacity: 0.6; font-size: 11px" @click="() => syncStore.dismissSyncError()">关闭</n-button>
            </div>
          </div>
        </n-layout-footer>
      </n-layout>
      <DatabaseTransferDialog v-model:show="showDatabaseDialog" />
      <SupportDialog v-model:show="showSupportDialog" />
      <AccountDialog v-model:show="showAccountDialog" />
      <ChartLayoutDialog v-model:show="showChartLayoutDialog" />
    </n-config-provider>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from "vue";
import { useRouter, useRoute } from "vue-router";
import { NMenu, NButton, NIcon, NLayoutFooter, NTag, NDropdown, NConfigProvider } from "naive-ui";
import { storeToRefs } from "pinia";
import hljs from "highlight.js/lib/core";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import json from "highlight.js/lib/languages/json";
import sql from "highlight.js/lib/languages/sql";
import bash from "highlight.js/lib/languages/bash";
import markdown from "highlight.js/lib/languages/markdown";

// Stores
import { useSettingStore } from "@/stores/useSettingStore";
import { useDataStore } from "@/stores/useDataStore";
import { useSyncStore } from "@/stores/useSyncStore";

// Composables
import { useButtonStyle } from "@/composables/layout/useButtonStyle";
import { useDraggable } from "@/composables/layout/useDraggable";
import { useAppWindow } from "@/composables/layout/useAppWindow";
import { useSyncWidget } from "@/composables/sync/useSyncWidget";
import { useDevice } from "@/composables/platform/useDevice";
import { useGlobalKeyboardShortcuts } from "@/composables/keyboard/useGlobalKeyboardShortcuts";
import { useMainLayoutShortcutMode } from "@/composables/keyboard/useMainLayoutShortcutMode";
import { navigateToBuiltDocs } from "@/composables/platform/useDocsUrl";
import { syncAll } from "@/services/sync";
import { createTouchScheduledSingleAndDouble } from "@/composables/platform/useTouchScheduledSingleAndDouble";
import { createAppActionRegistry, dispatchAppAction, type AppActionId } from "@/actions/appActions";
import { enterActivityNavigator, isActivityNavigatorActive } from "@/composables/keyboard/useActivityKeyboardNavigator";
import { runActivityKeyboardCommand } from "@/composables/keyboard/useActivityKeyboardCommands";
import { runActivityEditFieldCommand } from "@/composables/keyboard/useActivityKeyboardCommands";
import { runTaskKeyboardCommand } from "@/composables/keyboard/useTaskKeyboardCommands";
import { runPlannerEditFieldCommand, runPlannerKeyboardCommand } from "@/composables/keyboard/usePlannerKeyboardCommands";
import { enterPlannerNavigator, isPlannerNavigatorActive } from "@/composables/keyboard/usePlannerKeyboardNavigator";
import { runTimetableKeyboardCommand } from "@/composables/keyboard/useTimetableKeyboardCommands";

// Icons & Components
import {
  Person20Filled,
  ArrowUp24Filled,
  ArrowDown24Filled,
  List24Filled,
  Person20Regular,
  CloudSync20Regular,
  DatabasePerson20Regular,
  DrinkCoffee24Filled,
  SquareMultiple20Regular,
} from "@vicons/fluent";
import PomotentionTimer from "@/components/PomotentionTimer/PomotentionTimer.vue";
import DatabaseTransferDialog from "@/components/data/DatabaseTransferDialog.vue";
import SupportDialog from "@/components/billing/SupportDialog.vue";
import AccountDialog from "@/components/sync/AccountDialog.vue";
import ChartLayoutDialog from "@/components/chart/ChartLayoutDialog.vue";
import { checkSupportPromptDue, advanceSupportPrompt } from "@/core/billing/supportPrompt";
import { getSyncEntitlement } from "@/core/billing/entitlement";

hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("bash", bash);
hljs.registerLanguage("markdown", markdown);

const router = useRouter();
const route = useRoute();
const settingStore = useSettingStore();
const dataStore = useDataStore();

// === 1. 初始化 Composables ===
const { buttonStyle, viewControls, toggleSettingPanel } = useButtonStyle();
const {
  draggableContainer,
  handleDragStart,
  ensureWithinBounds,
  repositionToCenter,
  updateDraggableContainerVisibility,
  onExitMiniMode,
} = useDraggable(5);

const {
  isMiniMode,
  showPomoSeq,
  PomotentionTimerContainerRef, // 绑定到外层 div
  reportedPomodoroWidth,
  reportedPomodoroHeight,
  handleToggleOntopMode,
  handleWebToggle,
  handlePomotentionTimerSizeReport,
} = useAppWindow();

// 通过模板绑定使用，避免脚本层未读取触发告警
void PomotentionTimerContainerRef;
void draggableContainer;

const syncStore = useSyncStore();
const { syncIcon, handleUpload, handleDownload } = useSyncWidget(); //relativeTime,
const { isLoggedIn } = storeToRefs(syncStore);
const { isMobile, isLandscape } = useDevice();
const pomotentionTimerRef = ref<{
  canStartWorkShortcut: () => boolean;
  triggerWorkStartShortcut: () => boolean;
  canStartBreakShortcut: () => boolean;
  triggerBreakStartShortcut: () => boolean;
  canStopShortcut: () => boolean;
  triggerStopShortcut: () => boolean;
} | null>(null);
void pomotentionTimerRef;

const accountLogoutBtnType = computed(() => {
  if (syncStore.isSyncing || syncStore.bootSyncPending) return "info" as const;
  if (syncStore.downloadFailed) return "warning" as const;
  if (dataStore.hasUnsyncedData) return "info" as const;
  return "default" as const;
});

const accountLogoutBtnTitle = computed(() => {
  if (syncStore.isSyncing || syncStore.bootSyncPending) return "正在同步";
  if (syncStore.downloadFailed) return "云端下载未成功";
  if (dataStore.hasUnsyncedData) return "本地有未上传数据";
  return "账号与同步";
});

const showDatabaseDialog = ref(false);
const showSupportDialog = ref(false);
const showAccountDialog = ref(false);
const showChartLayoutDialog = ref(false);
const isChartRoute = computed(() => route.name === "Chart");

watch(isChartRoute, (on) => {
  if (!on) showChartLayoutDialog.value = false;
});
let logoutClickTimer: ReturnType<typeof setTimeout> | null = null;

/** 与 YearPlanner 一致：移动端无 dblclick，用双触窗口识别 */
const LOGOUT_TOUCH_KEY = 0;
const logoutButtonTouch = createTouchScheduledSingleAndDouble(
  () => {
    showAccountDialog.value = true;
  },
  () => {
    void syncOnLogoutDoubleClick();
  },
);

function onLogoutButtonTouchStart(e: TouchEvent) {
  if (!isMobile.value) return;
  logoutButtonTouch.touchStart(e);
}

function onLogoutButtonTouchEnd(e: TouchEvent) {
  if (!isMobile.value) return;
  e.stopPropagation();
  logoutButtonTouch.touchEnd(LOGOUT_TOUCH_KEY);
}

function onLogoutButtonTouchCancel() {
  if (!isMobile.value) return;
  logoutButtonTouch.touchCancel();
}

// 移动端用 visualViewport 高度驱动外壳，减轻横竖屏与 Safari 工具栏导致的 100vh 误差
function syncAppVisualViewportHeight() {
  if (typeof window === "undefined" || !isMobile.value) return;
  const h = window.visualViewport?.height ?? window.innerHeight;
  if (h > 0) document.documentElement.style.setProperty("--app-vvh", `${h}px`);
}

function clearAppVisualViewportHeight() {
  if (typeof document === "undefined") return;
  document.documentElement.style.removeProperty("--app-vvh");
}

function onAppVisualViewportChange() {
  syncAppVisualViewportHeight();
}

watch(
  isMobile,
  (m) => {
    if (m) syncAppVisualViewportHeight();
    else clearAppVisualViewportHeight();
  },
  { immediate: true },
);

onUnmounted(() => {
  shortcuts.uninstall();
  if (typeof window !== "undefined") {
    window.removeEventListener("keydown", handleArrowPrefixKeydown, true);
    window.removeEventListener("keyup", handleArrowPrefixKeyup, true);
    window.removeEventListener("blur", resetArrowPrefixes);
    window.removeEventListener("resize", onAppVisualViewportChange);
    window.visualViewport?.removeEventListener("resize", onAppVisualViewportChange);
    window.visualViewport?.removeEventListener("scroll", onAppVisualViewportChange);
    window.removeEventListener("pomotention:force-landscape", onForceLandscapeEvent);
  }
  resetArrowPrefixes();
  clearAppVisualViewportHeight();
});

// 底部同步条：非 mini、非移动端，且正在同步或存在同步错误时显示
const showSyncFooter = computed(() => !isMiniMode.value && !isMobile.value && Boolean(syncStore.syncError));

// 桌面：短延迟区分单击 / 双击；移动端单击由 touch composable 延迟触发，此处忽略 click 避免与合成 click 重复
function handleLogoutButtonClick() {
  if (isMobile.value) return;
  if (logoutClickTimer) {
    clearTimeout(logoutClickTimer);
    logoutClickTimer = null;
  }
  // 通过短延迟区分单击与双击：若随后触发 dblclick，则该单击不会生效
  logoutClickTimer = setTimeout(() => {
    showAccountDialog.value = true;
    logoutClickTimer = null;
  }, 220);
}

// 双击账号按钮时，执行一次完整同步（不触发单击弹窗）；移动端对应 composable 双触
async function syncOnLogoutDoubleClick() {
  if (logoutClickTimer) {
    clearTimeout(logoutClickTimer);
    logoutClickTimer = null;
  }
  showAccountDialog.value = false;
  if (!syncStore.isLoggedIn) return;
  try {
    await syncAll();
  } catch (error) {
    console.warn("[MainLayout] syncAll on logout button double click failed:", error);
  }
}

function handleLogoutButtonDoubleClick() {
  void syncOnLogoutDoubleClick();
}

// === 2. 菜单与路由逻辑 ===
const currentRoutePath = ref(route.path);
// const isDev = !!import.meta.env.VITE_APP_DEV || import.meta.env.DEV;

const baseMenuItems = [
  { label: "首页", key: "/" },
  { label: "数据", key: "/search" },
  { label: "仪表盘", key: "/chart" },
  { label: "帮助", key: "/help" },
  { label: "设置", key: "/settings" },
];
const menuOptions = baseMenuItems;
const dropdownMenuOptions = baseMenuItems;

function handleMenuSelect(key: string) {
  if (key === "/help") {
    navigateToBuiltDocs();
    return;
  }
  if (key !== route.path) router.push(key);
}

const actionRegistry = createAppActionRegistry({
  toggleOntopMode: () => {
    void handleToggleOntopMode(reportedPomodoroWidth.value, reportedPomodoroHeight.value);
  },
  togglePanel: (panel) => toggleSettingPanel(panel as any),
  navigate: (path) => {
    if (path !== route.path) router.push(path);
  },
  openHelp: () => navigateToBuiltDocs(),
  canStartTimerWork: () => pomotentionTimerRef.value?.canStartWorkShortcut() ?? false,
  startTimerWork: () => pomotentionTimerRef.value?.triggerWorkStartShortcut() ?? false,
  canStartTimerBreak: () => pomotentionTimerRef.value?.canStartBreakShortcut() ?? false,
  startTimerBreak: () => pomotentionTimerRef.value?.triggerBreakStartShortcut() ?? false,
  canStopTimer: () => pomotentionTimerRef.value?.canStopShortcut() ?? false,
  stopTimer: () => pomotentionTimerRef.value?.triggerStopShortcut() ?? false,
  enterActivityNavigator: () => enterActivityNavigator(),
  runActivityCommand: (command) => runActivityKeyboardCommand(command),
  runActivityEditField: (field) => runActivityEditFieldCommand(field),
  runTaskCommand: (command) => runTaskKeyboardCommand(command),
  runPlannerCommand: (command) => runPlannerKeyboardCommand(command),
  enterPlannerNavigator: () => enterPlannerNavigator(),
  runPlannerEditField: (field) => runPlannerEditFieldCommand(field),
  runTimetableCommand: (command) => runTimetableKeyboardCommand(command),
});

function dispatchKeyboardAction(actionId: AppActionId, sequence: string): boolean {
  return dispatchAppAction(actionRegistry, actionId, { source: "keyboard", sequence });
}

const { onModeKey, handleArrowPrefixKeydown, handleArrowPrefixKeyup, resetArrowPrefixes } = useMainLayoutShortcutMode({
  settingStore,
  dispatchKeyboardAction,
});

const shortcuts = useGlobalKeyboardShortcuts({
  dispatchAction: dispatchKeyboardAction,
  isEnabled: () => !isMiniMode.value,
  isModeActive: () => isActivityNavigatorActive() || isPlannerNavigatorActive(),
  onModeKey,
});

watch(route, (newVal) => {
  currentRoutePath.value = newVal.path;
});

// 监听尺寸变化，只在超出边界时才重定位，否则保持当前位置
watch([() => reportedPomodoroWidth.value, () => reportedPomodoroHeight.value], async () => {
  if (!isMiniMode.value && settingStore.settings.showPomodoro) {
    await nextTick();
    requestAnimationFrame(() => {
      // 只在超出边界时才重定位，否则保持当前位置
      ensureWithinBounds(reportedPomodoroWidth.value, reportedPomodoroHeight.value);
    });
  }
});

function centerOpenFloatingTimer() {
  if (!settingStore.settings.showPomodoro) return;
  if (isMiniMode.value) return;
  repositionToCenter();
}

// 进入横屏：若悬浮时钟已打开，摆到中间；未打开不主动打开
watch(isLandscape, async (land) => {
  if (!land) return;
  await nextTick();
  // 等旋转/全屏后父容器尺寸稳定再摆，多拍一次避免无效
  requestAnimationFrame(() => centerOpenFloatingTimer());
  window.setTimeout(() => centerOpenFloatingTimer(), 120);
  window.setTimeout(() => centerOpenFloatingTimer(), 320);
});

function onForceLandscapeEvent() {
  void nextTick(() => {
    requestAnimationFrame(() => centerOpenFloatingTimer());
    window.setTimeout(() => centerOpenFloatingTimer(), 120);
    window.setTimeout(() => centerOpenFloatingTimer(), 320);
  });
}

// 只对 ontop 做隐藏：非 Tauri 不显示；Tauri 下始终显示。其余按钮始终显示，由 buttonStyle(control.show) 控制灰显
// 移动端不显示 planner/task
const filteredViewControls = computed(() => {
  const controls = viewControls.value.filter((c) => c.key !== "ontop" || c.show);
  if (!isMobile.value) return controls;

  // 移除 planner 和 task，并将 pomodoro 移到最后
  // const filtered = controls.filter((c) => c.key !== "planner" && c.key !== "task");
  const pomodoroIndex = controls.findIndex((c) => c.key === "pomodoro");
  if (pomodoroIndex !== -1) {
    const [pomodoroControl] = controls.splice(pomodoroIndex, 1);
    controls.push(pomodoroControl);
  }
  return controls;
});

// 首页：完整工具条；其它路由：只显示番茄钟，便于随时开关悬浮钟
const headerToolbarControls = computed(() => {
  const list = filteredViewControls.value;
  if (route.name === "Home") return list;
  return list.filter((c) => c.key === "pomodoro");
});

// === 3. 视图控制按钮 ===
function handleMainLayoutViewToggle(key: string) {
  if (key === "ontop") {
    // 进入 Mini 模式
    handleToggleOntopMode(reportedPomodoroWidth.value, reportedPomodoroHeight.value);
    return;
  }
  // 切换其他面板逻辑
  toggleSettingPanel(key as any);
}

// === 4. 初始化 ===
onMounted(async () => {
  shortcuts.install();
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", handleArrowPrefixKeydown, true);
    window.addEventListener("keyup", handleArrowPrefixKeyup, true);
    window.addEventListener("blur", resetArrowPrefixes);
    window.addEventListener("resize", onAppVisualViewportChange);
    window.visualViewport?.addEventListener("resize", onAppVisualViewportChange);
    window.visualViewport?.addEventListener("scroll", onAppVisualViewportChange);
    window.addEventListener("pomotention:force-landscape", onForceLandscapeEvent);
    syncAppVisualViewportHeight();
  }
  // 如果初始设置是开启的，需要手动触发一次显示逻辑，把 visibility 改为 visible
  if (settingStore.settings.showPomodoro) {
    // 必须等待 nextTick，确保 v-if 已经把 DOM 渲染出来了
    await nextTick();
    await updateDraggableContainerVisibility(true);
  }

  // 每月一次的订购/打赏提示：到期则推进下一次；已付费跳过展示（试用中仍弹）
  if (checkSupportPromptDue()) {
    const ent = await getSyncEntitlement();
    const paidActive =
      !!ent.paidUntil && new Date(ent.paidUntil).getTime() > Date.now();
    if (!paidActive) {
      showSupportDialog.value = true;
    }
    advanceSupportPrompt();
  }
});

// === 5. 手动同步操作 ===
async function handleManualUpload() {
  await handleUpload();
}

async function handleManualDownload() {
  await handleDownload();
}
</script>

<style scoped>
/*    height: 100dvh;*/
.app-layout {
  overflow: hidden;
  height: 100vh;
  height: 100dvh;
  user-select: none;
}
.app-layout.app-layout--use-vv-height {
  height: var(--app-vvh, 100dvh);
}
.app-layout__header {
  flex-shrink: 0;
  height: 30px;
  min-height: 30px;
  display: flex;
  align-items: center;
  padding: 0 16px;
  background: var(--color-background);
  border-bottom: 1px solid var(--color-background-light);
  font-weight: bold;
  transition: all 0.3s ease-in-out;
  overflow: hidden;
  box-sizing: border-box;
  position: relative;
  z-index: 150;
}
.app-layout__header--hidden {
  display: none !important;
  height: 0px !important;
  min-height: 0px !important;
  padding: 0 !important;
  border-bottom: none !important;
  opacity: 0;
  pointer-events: none;
}
.app-layout__header-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  gap: 8px;
}
.desktop-menu {
  flex: 1;
}
/* 移动端菜收起钮样式 */
.mobile-menu-button {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  --n-text-color-pressed: var(--color-blue) !important;
  --n-text-color-hover: var(--color-blue) !important;
}

.app-layout__view-controls {
  display: flex;
  gap: 2px;
  align-items: center;
}
.app-layout__content {
  position: relative;
  height: calc(100% - 30px);
  width: 100%;
  overflow: hidden;
}
.app-layout__route {
  height: 100%;
  min-height: 0;
}
.app-layout__content--full-height {
  display: flex;
  justify-content: center;
  align-items: center;
  user-select: none;
  /* 盖过默认 calc(100% - 30px)，全屏番茄钟不留顶栏空位 */
  height: 100% !important;
  width: 100%;
  position: absolute;
  inset: 0;
}
.pomodoro-mini-view-wrapper:deep(.n-layout .n-layout-scroll-container) {
  overflow: hidden !important;
  scrollbar-width: none;
}
.pomodoro-mini-view-wrapper:deep(.n-layout .n-layout-scroll-container::-webkit-scrollbar) {
  width: 0;
  height: 0;
}

.header-button {
  width: 30px;
  height: 25px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  font-size: 14px;
  background-color: transparent !important;
}

.header-button:hover {
  background-color: var(--color-blue-light) !important;
}

/* draggable-container 样式 */
.draggable-container {
  position: absolute;
  visibility: hidden;
  cursor: grab;
  z-index: 100;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  user-select: none;
  background-color: transparent;
  touch-action: none; /* ✅ 关键：防止滚动 */
}
.n-layout {
  background-color: white;
}
.sync-footer {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  height: auto;
  max-height: 140px;
  padding: 4px 10px;
  z-index: 1000;
  display: flex;
  align-items: flex-start;
  overflow: auto;
}

.footer-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

.sync-status {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  flex: 1;
  color: var(--color-text-secondary);
}
.sync-status__icon {
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  color: var(--color-text-secondary);
}
.sync-status__icon--syncing,
.sync-status__icon--uploading,
.sync-status__icon--downloading {
  animation: rotate 1s linear infinite;
}
.sync-status__icon--error {
  color: #d03050;
}
.sync-status__icon--idle {
  color: #18a058;
}
@keyframes rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
.sync-status__info {
  display: flex;
  flex-direction: row;
  gap: 6px;
  font-size: 11px;
}
.sync-status__message {
  font-weight: 300;
  font-size: 11px;
  color: var(--color-text-primary);
}
.sync-status__time {
  color: #999;
}
.sync-status__error {
  flex: 1;
  color: #d03050;
  font-size: 11px;
  white-space: pre-wrap;
  max-height: 120px;
  overflow: auto;
}
.footer-actions {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-shrink: 0;
  z-index: 1000;
}

@media (max-width: 767px) {
  .app-layout__header {
    padding: 0 8px;
  }

  .app-layout__view-controls {
    gap: 2px;
  }
  .header-button {
    width: 26px;
    min-width: 26px;
    margin: 0;
  }
  .header-button:hover {
    background-color: transparent !important;
  }
}
</style>
