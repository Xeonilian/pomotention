/**
 * 登录成功后的会话应用、同步初始化与 Auth 订阅（供 App.vue / LoginView 共用）
 */
import { supabase, isSupabaseEnabled } from "@/core/services/supabase";
import { hasSupabaseAuthStorage } from "@/core/services/authService";
import { useDataStore } from "@/stores/useDataStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useSyncStore } from "@/stores/useSyncStore";
import { STORAGE_KEYS } from "@/core/constants";
import { initSyncServices, syncAll, resetSyncServices } from "@/services/sync";
import { initAppCloseHandler, cancelPendingSyncTasks } from "@/services/platform/appCloseHandler";
import { recordAuthLifecycleEvent } from "@/core/auth/authLifecycleDiag";
import { bootPhase } from "@/bootTiming";

const shouldLogAppDebug = ["1", "true"].includes(
  String(import.meta.env.VITE_APP_DEBUG_LOG ?? "")
    .trim()
    .toLowerCase(),
);
function appDebugLog(...args: unknown[]) {
  if (!shouldLogAppDebug) return;
  console.log(...args);
}

let appCloseCleanup: (() => void) | null = null;
let authUnsubscribe: (() => void) | null = null;
let visibilityRefreshHandler: (() => void) | null = null;
let lifecycleBootInProgress = false;
/** 递增以使进行中的后台 initSyncLifecycle 在 await 间隙失效（登出/切账号与后台同步并发） */
let backgroundSyncLifecycleToken = 0;
/** 用户主动登出：SIGNED_OUT 回调跳过，待 signOut 完成后再 applySignedOut，避免清 storage 与 signOut 并发卡死 */
let intentionalSignOutInProgress = false;

export function cleanupSyncLifecycle(): void {
  const syncStore = useSyncStore();
  const hadWork = syncStore.syncInitialized || !!appCloseCleanup || lifecycleBootInProgress;
  backgroundSyncLifecycleToken++;
  lifecycleBootInProgress = false;
  if (!hadWork) return;

  cancelPendingSyncTasks();

  if (appCloseCleanup) {
    appCloseCleanup();
    appCloseCleanup = null;
  }

  resetSyncServices();
  syncStore.destroySyncService();
}

function clearAllUserState(keepLastUserId: boolean = false, clearAuthSession: boolean = false, clearUserData: boolean = false): void {
  const settingStore = useSettingStore();
  const dataStore = useDataStore();
  const syncStore = useSyncStore();

  cleanupSyncLifecycle();

  dataStore.clearData();

  Object.keys(localStorage).forEach((key) => {
    if (key === STORAGE_KEYS.GLOBAL_SETTINGS) return;

    if (key.startsWith("sb-")) {
      if (clearAuthSession) {
        localStorage.removeItem(key);
      }
      return;
    }

    if (clearUserData) {
      localStorage.removeItem(key);
    }
  });

  syncStore.resetSync();
  settingStore.settings.wasLocalModeBeforeLogin = false;

  if (!keepLastUserId) {
    settingStore.settings.lastLoggedInUserId = undefined;
  }
}

async function initSyncLifecycle(opts?: { background?: boolean }): Promise<void> {
  const dataStore = useDataStore();
  const syncStore = useSyncStore();

  if (!isSupabaseEnabled()) {
    console.warn("[Supabase] 未启用，跳过同步初始化");
    return;
  }

  if (syncStore.syncInitialized) {
    appDebugLog("⏭️ 同步已初始化，跳过");
    return;
  }

  if (opts?.background && lifecycleBootInProgress) {
    return;
  }

  try {
    bootPhase("sync-init", "加载同步模块");
    await initSyncServices(dataStore);
  } catch (error) {
    console.error("❌ 同步初始化失败:", error);
    syncStore.syncError = String(error);
    return;
  }

  if (opts?.background) {
    lifecycleBootInProgress = true;
    const bootGen = ++backgroundSyncLifecycleToken;
    void (async () => {
      try {
        await syncAll();
        if (bootGen !== backgroundSyncLifecycleToken) return;
        bootPhase("sync-handlers", "挂载焦点同步");
        const closeCleanup = await initAppCloseHandler();
        if (bootGen !== backgroundSyncLifecycleToken) {
          closeCleanup();
          return;
        }
        appCloseCleanup = closeCleanup;
        syncStore.initSyncService();
        appDebugLog("✅ 同步生命周期初始化完成");
      } catch (error) {
        if (bootGen !== backgroundSyncLifecycleToken) return;
        console.error("❌ 同步初始化失败:", error);
        syncStore.syncError = String(error);
      } finally {
        if (bootGen === backgroundSyncLifecycleToken) {
          lifecycleBootInProgress = false;
        }
      }
    })();
    return;
  }

  try {
    await syncAll();
    bootPhase("sync-handlers", "挂载焦点同步");
    appCloseCleanup = await initAppCloseHandler();
    syncStore.initSyncService();
    appDebugLog("✅ 同步生命周期初始化完成");
  } catch (error) {
    console.error("❌ 同步初始化失败:", error);
    syncStore.syncError = String(error);
  }
}

/** 串行化 apply，避免 INITIAL_SESSION 与 onMounted/getSession、SIGNED_IN 重叠导致重复清理/初始化 */
let applySignedInSessionChain: Promise<void> = Promise.resolve();

async function applySignedInSessionImpl(session: any, opts?: { backgroundSync?: boolean }): Promise<void> {
  const settingStore = useSettingStore();
  const syncStore = useSyncStore();

  const currentUserId = session?.user?.id as string | undefined;
  if (!currentUserId) return;

  if (opts?.backgroundSync && lifecycleBootInProgress) return;

  const lastUserId = settingStore.settings.lastLoggedInUserId;
  const userSwitched = !!lastUserId && lastUserId !== currentUserId;
  const isSameUser = lastUserId === currentUserId;

  settingStore.settings.localOnlyMode = false;
  settingStore.settings.wasLocalModeBeforeLogin = false;
  settingStore.settings.autoSupabaseSync = true;
  settingStore.settings.lastLoggedInUserId = currentUserId;
  syncStore.isLoggedIn = true;

  if (userSwitched) {
    appDebugLog("⚠️ 检测到用户切换，执行本地清理");
    recordAuthLifecycleEvent(
      "user_switch_clear_local",
      `from=${lastUserId?.slice(0, 8)}… to=${currentUserId.slice(0, 8)}…`,
    );
    clearAllUserState(false, false, true);
    // clearData 会把 isDataLoaded 置 false；Chart 项目打卡等这个标记，需立刻重新标成已加载
    await useDataStore().loadAllData();
    await initSyncLifecycle({ background: opts?.backgroundSync });
  } else if (isSameUser && syncStore.syncInitialized) {
    appDebugLog("✅ 同一用户已登录且同步已初始化，跳过重复初始化");
  } else if (syncStore.syncInitialized || appCloseCleanup) {
    appDebugLog("🔄 重置同步状态并重新初始化");
    cleanupSyncLifecycle();
    syncStore.resetSyncState();
    await initSyncLifecycle({ background: opts?.backgroundSync });
  } else {
    syncStore.resetSyncState();
    await initSyncLifecycle({ background: opts?.backgroundSync });
  }
}

/** 登录成功：关闭仅本地、更新 store、按需初始化同步 */
export async function applySignedInSession(session: any, opts?: { backgroundSync?: boolean }): Promise<void> {
  const next = applySignedInSessionChain.then(() => applySignedInSessionImpl(session, opts));
  applySignedInSessionChain = next.catch(() => {});
  return next;
}

/** 用户点击退出登录：先 signOut，再断会话；本机业务数据与同步游标保留 */
export async function performIntentionalSignOut(signOutFn: () => Promise<void>): Promise<void> {
  intentionalSignOutInProgress = true;
  recordAuthLifecycleEvent("intentional_sign_out");
  try {
    await signOutFn();
    await applySignedOut("intentional", { purgeAuthStorage: true });
  } finally {
    intentionalSignOutInProgress = false;
  }
}

type ApplySignedOutOptions = {
  /** 是否删除 localStorage 里 sb-*；仅主动退出应为 true */
  purgeAuthStorage?: boolean;
};

/** 登出：断同步生命周期；保留本机业务数据。清 sb-* 仅主动退出时做。 */
export async function applySignedOut(
  reason: string = "unknown",
  opts?: ApplySignedOutOptions,
): Promise<void> {
  const settingStore = useSettingStore();
  const syncStore = useSyncStore();
  const purgeAuthStorage = opts?.purgeAuthStorage !== false;

  recordAuthLifecycleEvent("apply_signed_out", `${reason};purge=${purgeAuthStorage ? "1" : "0"}`);
  appDebugLog("👋 用户已登出，保留本机数据", { reason, purgeAuthStorage });
  syncStore.isLoggedIn = false;

  cleanupSyncLifecycle();

  // 勿 clearData：tag/project/template 有落盘 watch，清空内存会把 [] 写回 localStorage
  // 非主动退出勿 purge：弱网刷新令牌失败时误清会导致登录态永久丢失
  if (purgeAuthStorage && typeof localStorage !== "undefined") {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("sb-")) {
        localStorage.removeItem(key);
      }
    }
  }

  syncStore.resetSyncState();
  settingStore.settings.wasLocalModeBeforeLogin = false;
}

async function recoverSessionFromStorage(event: string): Promise<import("@supabase/supabase-js").Session | null> {
  if (!supabase) return null;

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    appDebugLog(`⚠️ [${event}] getSession 失败`, error.message);
    return null;
  }

  const session = data.session ?? null;
  appDebugLog(`🔍 [${event}] session=${session ? "有" : "无"}, sb-keys=${hasSupabaseAuthStorage()}`);
  return session;
}

/** 意外 SIGNED_OUT：短等 + getSession + refresh，尽量找回；仍失败也不清 sb-* */
async function recoverAfterUnexpectedSignedOut(): Promise<import("@supabase/supabase-js").Session | null> {
  if (!supabase) return null;

  await new Promise<void>((resolve) => {
    window.setTimeout(() => resolve(), 400);
  });

  const fromGet = await recoverSessionFromStorage("SIGNED_OUT_retry");
  if (fromGet) return fromGet;

  try {
    const { data, error } = await supabase.auth.refreshSession();
    if (error) {
      appDebugLog("⚠️ SIGNED_OUT 后 refreshSession 失败", error.message);
      recordAuthLifecycleEvent("signed_out_refresh_fail", error.message);
      return null;
    }
    return data.session ?? null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appDebugLog("⚠️ SIGNED_OUT 后 refreshSession 异常", msg);
    recordAuthLifecycleEvent("signed_out_refresh_throw", msg);
    return null;
  }
}

/** 手机后台挂起后回前台：恢复自动刷新并主动 refresh，降低假登出 */
function bindVisibilitySessionRefresh(): void {
  if (visibilityRefreshHandler || typeof document === "undefined") return;

  visibilityRefreshHandler = () => {
    if (document.visibilityState !== "visible" || !supabase) return;
    void supabase.auth.startAutoRefresh();
    void supabase.auth.refreshSession().then(({ error }) => {
      if (error) {
        appDebugLog("⚠️ 回前台 refreshSession 失败", error.message);
        recordAuthLifecycleEvent("visibility_refresh_fail", error.message);
      }
    });
  };
  document.addEventListener("visibilitychange", visibilityRefreshHandler);
}

function unbindVisibilitySessionRefresh(): void {
  if (!visibilityRefreshHandler) return;
  document.removeEventListener("visibilitychange", visibilityRefreshHandler);
  visibilityRefreshHandler = null;
}

/** 挂载 Auth 监听；若启动时为仅本地则此处未订阅，登录成功后可再次调用以补挂 */
export function subscribeAuthStateChanges(): void {
  if (!isSupabaseEnabled() || !supabase) return;
  if (authUnsubscribe) return;

  bindVisibilitySessionRefresh();

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange(async (event, session) => {
    const syncStore = useSyncStore();
    appDebugLog(`🔔 Auth 事件: ${event}, syncInitialized=${syncStore.syncInitialized}`);

    if (event === "SIGNED_IN") {
      recordAuthLifecycleEvent("auth_SIGNED_IN");
      // 后台同步：勿阻塞登录页 / Auth 回调等到整轮 syncAll 结束
      await applySignedInSession(session, { backgroundSync: true });
    } else if (event === "SIGNED_OUT") {
      recordAuthLifecycleEvent("auth_SIGNED_OUT", intentionalSignOutInProgress ? "during_intentional" : "unexpected");
      if (intentionalSignOutInProgress) {
        appDebugLog("⏭️ 主动登出中，清理由 performIntentionalSignOut 串行执行");
        return;
      }
      const recovered = await recoverAfterUnexpectedSignedOut();
      if (recovered) {
        appDebugLog("♻️ SIGNED_OUT 后 session 已恢复，跳过登出清理");
        recordAuthLifecycleEvent("signed_out_recovered");
        await applySignedInSession(recovered, { backgroundSync: true });
        return;
      }
      // 弱网误报：本地 sb-* 仍在则保持已登录与进行中的同步，不清生命周期
      if (hasSupabaseAuthStorage()) {
        appDebugLog("⚠️ SIGNED_OUT 未恢复，但本地仍有会话，保持已登录");
        recordAuthLifecycleEvent("signed_out_keep_local_session");
        syncStore.isLoggedIn = true;
        return;
      }
      await applySignedOut("signed_out_no_session", { purgeAuthStorage: false });
    } else if (event === "INITIAL_SESSION") {
      const activeSession = session ?? (await recoverSessionFromStorage(event));
      if (activeSession) {
        recordAuthLifecycleEvent("auth_INITIAL_SESSION", "has_session");
        await applySignedInSession(activeSession, { backgroundSync: true });
      } else {
        appDebugLog("⏭️ INITIAL_SESSION 无 session，跳过");
        recordAuthLifecycleEvent("auth_INITIAL_SESSION", "no_session");
      }
    }
  });

  authUnsubscribe = () => {
    subscription.unsubscribe();
    authUnsubscribe = null;
    unbindVisibilitySessionRefresh();
  };
}

export function teardownAuthSubscription(): void {
  authUnsubscribe?.();
  unbindVisibilitySessionRefresh();
}
