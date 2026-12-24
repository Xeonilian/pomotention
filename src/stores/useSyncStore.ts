// src/stores/useSyncStore.ts
import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { useSettingStore } from "./useSettingStore";
import { useRouter } from "vue-router";
import { signOut, getCurrentUser, hasSupabaseAuthStorage } from "@/core/services/authService";
import { isSupabaseEnabled, supabase } from "@/core/services/supabase";
import { destroyAppCloseHandler } from "@/services/platform/appCloseHandler";
import { performIntentionalSignOut } from "@/core/auth/signedInSessionLifecycle";

const shouldLogSyncDebug = ["1", "true"].includes(
  String(import.meta.env.VITE_SYNC_DEBUG_LOG ?? "")
    .trim()
    .toLowerCase(),
);
function syncDebugLog(...args: unknown[]) {
  if (!shouldLogSyncDebug) return;
  console.log(...args);
}

export const useSyncStore = defineStore("sync", () => {
  const settingStore = useSettingStore();
  const router = useRouter();

  // ✅ 同步状态
  const isSyncing = ref(false);
  /** 冷启动首轮同步尚未结束（含跳过启动屏等待后的后台同步）；只影响展示，不当同步锁 */
  const bootSyncPending = ref(false);
  const syncError = ref<string | null>(null);
  const currentSyncMessage = ref<string>("就绪");
  const syncStatus = ref<"idle" | "syncing" | "uploading" | "downloading" | "error">("idle");

  // 同步服务初始化状态
  const syncInitialized = ref(false);

  // 根据登录状态显示不同的消息
  const syncMessage = computed(() => (isLoggedIn.value ? currentSyncMessage.value : "未登录"));

  // 登录状态
  const isLoggedIn = ref(false);
  const loggingOut = ref(false);
  const syncGateReason = ref<string | null>(null);
  const hasRecentImport = ref(false);
  const isSyncGateActive = computed(() => !!syncGateReason.value);

  const downloadFailed = ref(false);

  // 同步需订购：试用到期且未付费时置位，UI 据此提示订购（非错误，不进 syncError）
  const syncNeedsSubscription = ref<string | null>(null);

  // 时间戳
  const lastSyncTimestamp = computed({
    get: () => {
      const v = settingStore.settings.supabaseSync[0] || 0;

      return v;
    },
    set: (val: number) => {
      settingStore.settings.supabaseSync[0] = val;
    },
  });

  const lastCleanupTimestamp = computed({
    get: () => settingStore.settings.supabaseSync[1] || 0,
    set: (val: number) => {
      settingStore.settings.supabaseSync[1] = val;
    },
  });

  // 开始同步
  function startSync(message: string = "正在同步...") {
    downloadFailed.value = false;
    isSyncing.value = true;
    syncStatus.value = "syncing";
    currentSyncMessage.value = message;
    syncError.value = null;
  }

  // ✅ 开始上传
  function startUpload() {
    downloadFailed.value = false;
    isSyncing.value = true;
    syncStatus.value = "uploading";
    currentSyncMessage.value = "正在上传...";
    syncError.value = null;
  }

  // 开始下载
  function startDownload() {
    downloadFailed.value = false;
    isSyncing.value = true;
    syncStatus.value = "downloading";
    currentSyncMessage.value = "正在下载...";
    syncError.value = null;
  }

  // 同步成功（只改 UI 状态，不推进下载游标。游标仅由 updateLastSyncTimestamp 在真正下载后更新）
  function syncSuccess(message: string = "同步完成") {
    downloadFailed.value = false;
    isSyncing.value = false;
    syncStatus.value = "idle";
    currentSyncMessage.value = message;
    syncError.value = null;
    syncNeedsSubscription.value = null;
  }

  // 同步失败
  function syncFailed(error: string) {
    isSyncing.value = false;
    syncStatus.value = "error";
    currentSyncMessage.value = "同步失败";
    syncError.value = error;
  }

  /** 用户关闭底部同步错误条，不清时间戳、不重试 */
  function dismissSyncError() {
    syncError.value = null;
    if (syncStatus.value === "error") {
      syncStatus.value = "idle";
      currentSyncMessage.value = "就绪";
    }
  }

  /** 仅完整同步 / 下载成功后调用；只上传不得推进，否则会漏掉窗口内未拉取的云端写入 */
  function updateLastSyncTimestamp(timestamp?: number) {
    lastSyncTimestamp.value = timestamp ?? Date.now();
  }

  function updateLastCleanupTimestamp(timestamp?: number) {
    lastCleanupTimestamp.value = timestamp ?? Date.now();
  }

  // 初始化同步服务（在 App.vue 的 onMounted 中调用）
  function initSyncService() {
    syncInitialized.value = true;
    syncDebugLog("✅ 同步服务已初始化");
  }

  // 销毁同步服务（登出时调用）
  function destroySyncService() {
    syncInitialized.value = false;
    syncDebugLog("❌ 同步服务已销毁");
  }

  function resetSync() {
    lastSyncTimestamp.value = 0;
    lastCleanupTimestamp.value = 0;
    downloadFailed.value = false;
    isSyncing.value = false;
    bootSyncPending.value = false;
    syncError.value = null;
    currentSyncMessage.value = "就绪";
    syncStatus.value = "idle";
    syncInitialized.value = false;
    syncGateReason.value = null;
    hasRecentImport.value = false;
    syncNeedsSubscription.value = null;
  }

  function resetSyncState() {
    downloadFailed.value = false;
    isSyncing.value = false;
    syncError.value = null;
    currentSyncMessage.value = "就绪";
    syncStatus.value = "idle";
    syncInitialized.value = false;
  }

  function setBootSyncPending(pending: boolean) {
    bootSyncPending.value = pending;
  }

  function pauseSyncForImport() {
    syncGateReason.value = "import-review";
    hasRecentImport.value = true;
  }

  function clearImportSyncGate() {
    syncGateReason.value = null;
    hasRecentImport.value = false;
  }

  // 同步前钩子：在真正执行上传/下载前执行，用于把未保存的编辑先落库（如 TaskRecord 正在编辑时先 commit）
  const beforeSyncCallbacks = new Set<() => void | Promise<void>>();

  function registerBeforeSync(cb: () => void | Promise<void>) {
    beforeSyncCallbacks.add(cb);
  }

  function unregisterBeforeSync(cb: () => void | Promise<void>) {
    beforeSyncCallbacks.delete(cb);
  }

  async function runBeforeSync() {
    await Promise.all(Array.from(beforeSyncCallbacks).map((fn) => Promise.resolve(fn())));
  }

  // 登录状态管理
  async function checkLoginStatus() {
    if (!isSupabaseEnabled()) {
      isLoggedIn.value = false;
      return;
    }
    const user = await getCurrentUser();
    if (user) {
      isLoggedIn.value = true;
      return;
    }
    // 一次查询失败但本地仍有会话：保持已登录，避免跳过 Syncing 后被打成未登录
    if (hasSupabaseAuthStorage()) {
      isLoggedIn.value = true;
      return;
    }
    isLoggedIn.value = false;
  }

  function handleLogin() {
    if (isSyncGateActive.value && hasRecentImport.value) {
      const confirmed = window.confirm(
        "检测到你刚刚执行了导入。\n继续登录并同步时，本地导入后的数据将上传并可能覆盖云端旧数据。\n建议先确认数据无误，再继续。",
      );
      if (!confirmed) return;
      clearImportSyncGate();
    }
    console.log("🔐 点击登录按钮，跳转到登录页");
    router.push({ name: "Login" }).catch((err) => {
      console.error("❌ 跳转到登录页失败:", err);
      // 如果名称路由失败，尝试使用路径
      router.push("/login").catch((pathErr) => {
        console.error("❌ 使用路径跳转也失败:", pathErr);
      });
    });
  }

  async function handleLogout() {
    // 防止重复调用
    if (loggingOut.value) {
      console.log("⚠️ 已在退出登录中，跳过重复调用");
      return;
    }

    loggingOut.value = true;

    try {
      await performIntentionalSignOut(async () => {
        destroySyncService();

        // 必须用 supabase 实例判断：isSupabaseEnabled() 在 localOnlyMode 时为 false，会跳过 signOut，导致会话仍留在 localStorage，刷新又自动登录
        if (!supabase) {
          console.log("👋 无 Supabase 客户端，跳过远端 signOut");
        } else {
          console.log("👋 退出登录，切断同步连接");
          await signOut();
        }

        destroyAppCloseHandler();
      });
      isLoggedIn.value = false;
    } catch (error) {
      console.error("退出登录时出错:", error);
    } finally {
      // 无论成功还是失败，都要重置 loading 状态
      loggingOut.value = false;
    }
  }

  return {
    // 同步状态
    isSyncing,
    bootSyncPending,
    syncError,
    syncMessage,
    syncStatus,
    lastSyncTimestamp,
    lastCleanupTimestamp,
    syncInitialized,
    syncGateReason,
    hasRecentImport,
    isSyncGateActive,
    downloadFailed,
    syncNeedsSubscription,

    // 登录状态
    isLoggedIn,
    loggingOut,

    // 方法
    startSync,
    startUpload,
    startDownload,
    syncSuccess,
    syncFailed,
    dismissSyncError,
    updateLastSyncTimestamp,
    updateLastCleanupTimestamp,
    resetSync,
    resetSyncState,
    setBootSyncPending,
    initSyncService,
    destroySyncService,
    pauseSyncForImport,
    clearImportSyncGate,

    registerBeforeSync,
    unregisterBeforeSync,
    runBeforeSync,

    // 登录方法
    checkLoginStatus,
    handleLogin,
    handleLogout,
  };
});

// 供外部（如 sync 服务）调用的同步前钩子入口，避免 Pinia Store 类型只暴露 state 导致 runBeforeSync 不可见
export async function runBeforeSyncHook() {
  const store = useSyncStore();
  await (store as { runBeforeSync: () => Promise<void> }).runBeforeSync();
}
