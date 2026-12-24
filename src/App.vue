<template>
  <n-notification-provider>
    <n-dialog-provider>
      <router-view />
      <UpdateManager />
      <PwaUpdateNotifier />
      <PwaInstallBanner />
    </n-dialog-provider>
  </n-notification-provider>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, onErrorCaptured, watch } from "vue";
import { useRouter } from "vue-router";
import { supabase, isSupabaseEnabled } from "@/core/services/supabase";
import { useDataStore } from "@/stores/useDataStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useSyncStore } from "@/stores/useSyncStore";
import {
  applySignedInSession,
  cleanupSyncLifecycle,
  subscribeAuthStateChanges,
  teardownAuthSubscription,
} from "@/core/auth/signedInSessionLifecycle";

import UpdateManager from "./components/platform/UpdateManager.vue";
import PwaInstallBanner from "./components/platform/PwaInstallBanner.vue";
import PwaUpdateNotifier from "./components/platform/PwaUpdateNotifier.vue";
import { useTimerStore } from "@/stores/useTimerStore";
import { resumeSharedAudioAfterForegroundAsync } from "@/core/sounds";
import { bootMark, bootPhase, finishBootTimeline } from "@/bootTiming";
import { clearBootRecoveryFlags } from "@/composables/platform/chunkReloadGuard";
import { beginBootNonAudioPhase } from "@/core/platform/bootFetchQueue";
import { ensureRepeatActivities } from "@/services/project/ensureRepeatActivities";
import { persistPwaBootAssetFingerprint } from "@/composables/platform/requestPwaAppRefresh";

const BOOT_SKIP_SYNC_EVENT = "pwa-boot-skip-sync";

type BootSkipWindow = Window & { __POMO_BOOT_SKIP_SYNC__?: boolean };

function didSkipBootSyncWait(): boolean {
  return !!(window as BootSkipWindow).__POMO_BOOT_SKIP_SYNC__;
}

/** 启动屏 Syncing 被点过则立刻兑现；否则一直等到 skip 事件 */
function waitForBootSkipSync(): Promise<void> {
  return new Promise((resolve) => {
    if (didSkipBootSyncWait()) {
      resolve();
      return;
    }
    window.addEventListener(BOOT_SKIP_SYNC_EVENT, () => resolve(), { once: true });
  });
}

const shouldLogAppDebug = ["1", "true"].includes(
  String(import.meta.env.VITE_APP_DEBUG_LOG ?? "")
    .trim()
    .toLowerCase(),
);
function appDebugLog(...args: unknown[]) {
  if (!shouldLogAppDebug) return;
  console.log(...args);
}

// ========== 状态与依赖 ==========
const router = useRouter();
const settingStore = useSettingStore();
const dataStore = useDataStore();
const syncStore = useSyncStore();
const timerStore = useTimerStore();

/** 会话恢复写出已登录之前，不允许把 Syncing 跳过当成启动完成 */
function waitUntilBootLoginApplied(syncWait: Promise<void>): Promise<void> {
  if (syncStore.isLoggedIn) return Promise.resolve();
  return new Promise((resolve) => {
    const stop = watch(
      () => syncStore.isLoggedIn,
      (loggedIn) => {
        if (!loggedIn) return;
        stop();
        resolve();
      },
    );
    void syncWait.finally(() => {
      stop();
      resolve();
    });
  });
}

/** 首页实际渲染后再撤启动屏，并清更新/chunk 恢复标记 */
function signalShellReady() {
  bootPhase("shell-ready", "启动完成");
  finishBootTimeline();
  clearBootRecoveryFlags();
  beginBootNonAudioPhase();
  // 供晚挂载的 SW 注册逻辑得知首屏已完成（避免错过事件）
  window.__POMO_SHELL_READY__ = true;
  requestAnimationFrame(() => {
    window.dispatchEvent(new CustomEvent("pwa-shell-ready"));
  });
}

/** 首页日视图 + 任务区就绪后再撤启动屏，避免「正在启动」后长时间纯白 */
async function warmHomeCoreBeforeSplashHide(): Promise<void> {
  const pending = new Set(["日视图", "任务区", "Markdown/高亮"]);
  const paintWarm = () => {
    const left = [...pending];
    if (!left.length) return;
    bootPhase("warm-home", `预热首页：${left.join("、")}`);
  };
  paintWarm();
  await Promise.all([
    import("@/components/DayPlanner/DayPlanner.vue")
      .catch(() => undefined)
      .finally(() => {
        pending.delete("日视图");
        paintWarm();
      }),
    import("@/components/TaskTracker/TaskTracker.vue")
      .catch(() => undefined)
      .finally(() => {
        pending.delete("任务区");
        paintWarm();
      }),
    import("@/composables/task/useTaskRecordMarkdown")
      .then((m) => m.prefetchTaskMarkdownEngine())
      .catch(() => undefined)
      .finally(() => {
        pending.delete("Markdown/高亮");
        paintWarm();
      }),
  ]);
}

async function goHomeAndSignalReady() {
  bootPhase("nav-home", "进入首页");
  await router.push({ name: "Home" });
  try {
    await warmHomeCoreBeforeSplashHide();
  } catch {
    /* 预热失败仍放行，避免永久卡在启动屏 */
  }
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
  signalShellReady();
}

// ========== 生命周期钩子 ==========
onMounted(async () => {
  try {
    // 先让浏览器完成首帧绘制，再同步读取大量 localStorage，减轻白屏/长任务
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
    bootMark("app-after-paint");

    // PWA：小本本写入启动时入口指纹（仅本机；勿用懒加载后的整页 DOM）
    persistPwaBootAssetFingerprint();

    // 音频不在启动预取：先非音频壳 → shell-ready 后 SW；音效/白噪音用到再拉
    // 1. 初始化本地数据
    bootPhase("local-data", "加载本地数据");
    await dataStore.loadAllData();
    bootMark("app-data-loaded");

    // 3. 本地模式：进 Home 前先挂 Auth；补条只走本地
    if (settingStore.settings.localOnlyMode) {
      appDebugLog("✅ 本地模式，跳过登录检查，直接进入Home");
      ensureRepeatActivities();
      subscribeAuthStateChanges();
      await goHomeAndSignalReady();
      return;
    }

    // 4. Supabase：先恢复会话并等首轮 sync（含下载）完成，再本地补条
    if (isSupabaseEnabled() && supabase) {
      settingStore.settings.autoSupabaseSync = true;

      try {
        bootPhase("auth-session", "恢复登录");
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        const session = data?.session ?? null;
        if (session) {
          // 先恢复登录；默认再等本轮 sync。用户点 Syncing 只跳过等待，同步继续
          // 同步子阶段由 initSyncLifecycle / syncAll 内 bootPhase 拆开计时
          let syncSettled = false;
          syncStore.setBootSyncPending(true);
          const syncWait = applySignedInSession(session).finally(() => {
            syncSettled = true;
            syncStore.setBootSyncPending(false);
          });
          await waitUntilBootLoginApplied(syncWait);
          if (session.user?.id) {
            syncStore.isLoggedIn = true;
          }
          await Promise.race([syncWait, waitForBootSkipSync()]);
          if (!syncSettled && didSkipBootSyncWait()) {
            subscribeAuthStateChanges();
            if (window.location.hash) {
              window.history.replaceState(null, "", window.location.pathname);
            }
            await goHomeAndSignalReady();
            // 补条仍等后台同步结束，避免他端已有实例时本地空表误补
            void syncWait.finally(() => {
              try {
                ensureRepeatActivities();
              } catch {
                /* ignore */
              }
            });
            return;
          }
        } else {
          appDebugLog("ℹ️ 用户未登录，继续使用本地功能");
          syncStore.isLoggedIn = false;
        }
      } catch (error) {
        console.error("获取Session失败:", error);
      }
    } else {
      appDebugLog("ℹ️ Supabase未启用，使用本地模式");
    }

    // 周期补条：纯本地幂等（云数据已在上一轮 sync 并入）
    ensureRepeatActivities();

    subscribeAuthStateChanges();

    // 5. 清理URL并跳转Home（Auth 已就绪）
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    await goHomeAndSignalReady();
  } catch (error) {
    console.error("❌ 应用初始化失败:", error);
    // 初始化失败仍跳转Home，保证基础功能可用
    try {
      subscribeAuthStateChanges();
      await router.push({ name: "Home" });
    } catch {
      /* ignore */
    }
    signalShellReady();
  }
});

// 全局错误捕获
onErrorCaptured((error) => {
  console.error("❌ 应用运行时错误:", error);
  return false; // 不阻止错误向上传播
});

// 回到前台：先 await AudioContext.resume，再墙钟校准（避免休眠唤醒后 finalize 播提示音时 ctx 仍 suspended）
const handleVisibilityReconcileTimer = () => {
  if (document.visibilityState === "visible") {
    void (async () => {
      await resumeSharedAudioAfterForegroundAsync();
      timerStore.reconcilePhaseFromWallClock();
    })();
  }
};

const handlePageShow = (e: PageTransitionEvent) => {
  void (async () => {
    await resumeSharedAudioAfterForegroundAsync();
    if (e.persisted) timerStore.reconcilePhaseFromWallClock();
  })();
};

onMounted(() => {
  dataStore.dateService.setupSystemDateWatcher();
  document.addEventListener("visibilitychange", handleVisibilityReconcileTimer);
  window.addEventListener("pageshow", handlePageShow);
});

// 组件卸载清理
onUnmounted(() => {
  dataStore.dateService.cleanupSystemDateWatcher();
  document.removeEventListener("visibilitychange", handleVisibilityReconcileTimer);
  window.removeEventListener("pageshow", handlePageShow);
  cleanupSyncLifecycle();

  teardownAuthSubscription();
});
</script>
