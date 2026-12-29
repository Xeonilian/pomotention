// src/services/sync/index.ts

// 动态导入各个 SyncService
let ActivitySyncService: any;
let TodoSyncService: any;
let ScheduleSyncService: any;
let TaskSyncService: any;
let TagSyncService: any;
let ProjectSyncService: any;
let TemplateSyncService: any;
let LedgerSyncService: any;
// let TimetableSyncService: any;

import { useSyncStore, runBeforeSyncHook } from "@/stores/useSyncStore";
import { useDataStore } from "@/stores/useDataStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { isSupabaseEnabled } from "@/core/services/supabase";
import { getSyncEntitlement } from "@/core/billing/entitlement";
import { bootPhase } from "@/bootTiming";
import { SettingsSyncService } from "./settingsSync";
import { BaseSyncService } from "./baseSyncService";
import { findActiveCountLeaks, shouldPullFirstByCursor, type ActiveCountRow } from "./completenessProbe";
import { formatDownloadDetails, isTimeoutMessage, type SyncSkip } from "./plannerFieldMerge";
import { orphanPurgeTotal, purgeOrphanPlannerRows } from "@/services/activity/purgeOrphanPlannerRows";

/** 下载/同步成功后：幂等补周期条，并收口同月多余回顾；动态 import 避免循环依赖 */
function ensureRepeatAfterSuccessfulPull(result: { success?: boolean; skipped?: boolean }): void {
  if (!result?.success || result.skipped) return;
  void import("@/services/project/ensureRepeatActivities")
    .then((m) => {
      m.ensureRepeatActivities();
    })
    .catch((e) => console.warn("[Sync] 下载后补周期条跳过:", e));
  void import("@/services/chart/monthReviewRecord")
    .then((m) => {
      m.collapseAllMonthReviews();
    })
    .catch((e) => console.warn("[Sync] 下载后收口月回顾跳过:", e));
  void import("@/services/activity/collapseDuplicateTodos")
    .then((m) => {
      m.collapseDuplicateActivityTodos();
    })
    .catch((e) => console.warn("[Sync] 下载后收口重复待办跳过:", e));
}

/** 用 todos/schedules 现有 last_modified 探云端是否新于本地游标（不改表结构） */
async function probePlannerCloudMaxModified(): Promise<number> {
  let cloudMax = 0;
  for (const name of ["Todos", "Schedules"] as const) {
    const entry = syncServices.find((s) => s.name === name);
    if (!entry?.service?.getCloudMaxModified) continue;
    const res = await entry.service.getCloudMaxModified();
    if (res.success && res.maxModified > cloudMax) cloudMax = res.maxModified;
  }
  return cloudMax;
}

const shouldLogSyncDebug = ["1", "true"].includes(String(import.meta.env.VITE_SYNC_DEBUG_LOG ?? "").trim().toLowerCase());
function syncDebugLog(...args: unknown[]) {
  if (!shouldLogSyncDebug) return;
  console.log(...args);
}

// 私有变量：存储所有 sync 服务实例
let syncServices: Array<{ name: string; service: any }> = [];
let settingsSync: SettingsSyncService | null = null;
let isInitialized = false;

// ===================================================================================
// 1. 初始化部分
// ===================================================================================

/**
 * 初始化所有同步服务（由 App.vue 调用）
 */
export async function initSyncServices(dataStore: ReturnType<typeof useDataStore>) {
  if (isInitialized) {
    console.warn("[Sync] 同步服务已初始化，跳过重复初始化");
    return;
  }

  // console.log("[Sync] 动态载入同步服务...");

  try {
    ActivitySyncService = (await import("./activitySync")).ActivitySyncService;
    TodoSyncService = (await import("./todoSync")).TodoSyncService;
    ScheduleSyncService = (await import("./scheduleSync")).ScheduleSyncService;
    TaskSyncService = (await import("./taskSync")).TaskSyncService;
    TagSyncService = (await import("./tagSync")).TagSyncService;
    ProjectSyncService = (await import("./projectSync")).ProjectSyncService;
    TemplateSyncService = (await import("./templateSync")).TemplateSyncService;
    LedgerSyncService = (await import("./ledgerSync")).LedgerSyncService;
  } catch (error) {
    console.error("[Sync] 动态载入服务失败:", error);
    return;
  }

  // ✅ 注意：每个 SyncService 都是 2个参数
  const activitySync = new ActivitySyncService(
    () => dataStore.activityList,
    () => dataStore._activityById,
  );

  const todoSync = new TodoSyncService(
    () => dataStore.todoList,
    () => dataStore._todoById,
    () => dataStore._activityById,
  );

  const scheduleSync = new ScheduleSyncService(
    () => dataStore.scheduleList,
    () => dataStore._scheduleById,
    () => dataStore._activityById,
  );

  const taskSync = new TaskSyncService(
    () => dataStore.taskList,
    () => dataStore._taskById,
    () => dataStore._activityById,
  );

  const tagSync = new TagSyncService(
    () => dataStore.tagList,
    () => dataStore._tagById,
  );

  const projectSync = new ProjectSyncService(
    () => dataStore.projectList,
    () => dataStore._projectById,
  );

  const templateSync = new TemplateSyncService(
    () => dataStore.templateList,
    () => dataStore._templateById,
  );

  const ledgerSync = new LedgerSyncService(
    () => dataStore.ledgerList,
    () => dataStore._ledgerById,
    () => dataStore._activityById,
  );

  settingsSync = new SettingsSyncService();

  syncServices = [
    { name: "Activities", service: activitySync },
    { name: "Todos", service: todoSync },
    { name: "Schedules", service: scheduleSync },
    { name: "Tasks", service: taskSync },
    { name: "Tags", service: tagSync },
    { name: "Projects", service: projectSync },
    { name: "Templates", service: templateSync },
    { name: "Ledger", service: ledgerSync },
  ];

  isInitialized = true;
  // console.log("✅ [Sync] 所有同步服务已初始化");
}
/**
 * 检查是否已初始化
 */
function ensureInitialized() {
  if (!isSupabaseEnabled()) {
    console.warn("[Sync] Supabase 未启用，跳过同步操作");
    return false;
  }

  if (!isInitialized) {
    throw new Error("[Sync] 同步服务未初始化，请先在 App.vue 的 onMounted 中调用 initSyncServices(dataStore)");
  }

  return true;
}

export function resetSyncServices() {
  syncServices = []; // 清空实例数组，断开引用，让 GC 回收旧实例
  settingsSync = null;
  isInitialized = false; // 重置标志位

  // 如果你有 cleanup 逻辑，也可以在这里调用
  // 例如：syncServices.forEach(s => s.service.cleanup && s.service.cleanup())

  syncDebugLog("♻️ [Sync] 同步服务实例已销毁，等待重新初始化");
}
// ===================================================================================
// 2. 核心原子逻辑 (Internal Logic) - 不操作 Store 状态，只返回结果
// ===================================================================================

interface SyncResult {
  errors: string[];
  count: number;
  /** 各实体：从 DB 拉取条数 / 实际写入条数 / 云端 deleted 条数（诊断用） */
  details?: { name: string; fetched: number; downloaded: number; cloudDeleted?: number; skipped?: SyncSkip[] }[];
}

const CHILD_SERVICES_WITH_ACTIVITY_FK = new Set(["Todos", "Schedules", "Tasks", "Ledger"]);

function isActivityFkErrorMessage(message: string): boolean {
  return /fk_(todos|schedules|tasks|ledger_entries)_activity/.test(message);
}

/** 从待上传子表条目收集引用的 activity timestamp_id */
function getActivityIdFromPendingChild(name: string, item: Record<string, unknown>): number | undefined {
  if (name === "Tasks") return item.sourceId as number | undefined;
  if (name === "Ledger") return item.sourceActivityId as number | undefined;
  return item.activityId as number | undefined;
}

function collectPendingChildActivityIds(): number[] {
  const ids = new Set<number>();
  for (const { name, service } of syncServices) {
    if (!CHILD_SERVICES_WITH_ACTIVITY_FK.has(name)) continue;
    for (const item of service.getPendingUploadItems()) {
      const activityId = getActivityIdFromPendingChild(name, item as Record<string, unknown>);
      if (activityId != null) ids.add(activityId);
    }
  }
  return [...ids];
}

/** 子表上传前：引用的 activity 若仍 unsynced，再传一次 */
async function ensureActivitiesForPendingChildren(activityService: { service: BaseSyncService<any, any> }): Promise<void> {
  const unsyncedRefIds = activityService.service.filterUnsyncedIds(collectPendingChildActivityIds());
  if (unsyncedRefIds.length === 0) return;
  await activityService.service.uploadItemsByIds(unsyncedRefIds);
}

function markActivitiesUnsynced(activityIds: number[]): void {
  const activityService = syncServices.find((s) => s.name === "Activities");
  activityService?.service.markUnsyncedByIds(activityIds);
}

/**
 * 内部上传逻辑
 */
async function _internalUpload(isRetry = false): Promise<SyncResult> {
  const uploadPromise = new Promise<SyncResult>(async (resolve) => {
    const errors: string[] = [];
    let uploaded = 0;

    // 1. 优先上传 Activities (作为依赖)
    const activityService = syncServices.find((s) => s.name === "Activities");
    if (activityService) {
      try {
        const res = await activityService.service.upload();
        if (!res.success) {
          errors.push(`Activities 上传失败: ${res.error}`);
          resolve({ errors, count: uploaded });
          return;
        }
        uploaded += res.uploaded;
      } catch (e: any) {
        errors.push(`Activities 上传异常: ${e.message}`);
        resolve({ errors, count: uploaded });
        return;
      }

      // 1b. 子表待上传项引用的 activity 若仍 unsynced，补传一次
      try {
        await ensureActivitiesForPendingChildren(activityService);
      } catch (e: any) {
        errors.push(`Activities 依赖补传异常: ${e.message}`);
        resolve({ errors, count: uploaded });
        return;
      }
    }

    // 2. 并行上传其他
    const otherServices = syncServices.filter((s) => s.name !== "Activities");
    const results = await Promise.allSettled(
      otherServices.map(({ name, service }) => service.upload().then((res: any) => ({ name, res }))),
    );

    results.forEach((outcome) => {
      if (outcome.status === "fulfilled") {
        const { name, res } = outcome.value;
        if (!res.success) errors.push(`${name} 上传失败: ${res.error}`);
        else uploaded += res.uploaded;
      } else {
        errors.push(`上传异常: ${outcome.reason}`);
      }
    });

    // 最后上传 setting（依赖数据表先完成，但不影响核心数据）
    if (settingsSync) {
      try {
        const res = await settingsSync.upload();
        if (!res.success) errors.push(`Settings 上传失败: ${res.error}`);
        else uploaded += res.uploaded;
      } catch (e: any) {
        errors.push(`Settings 上传异常: ${e.message}`);
      }
    }

    resolve({ errors, count: uploaded });
  });

  try {
    const result = await uploadPromise;
    if (!isRetry && result.errors.some(isActivityFkErrorMessage)) {
      markActivitiesUnsynced(collectPendingChildActivityIds());
      const activityService = syncServices.find((s) => s.name === "Activities");
      if (activityService) {
        await activityService.service.upload();
        await ensureActivitiesForPendingChildren(activityService);
      }
      return _internalUpload(true);
    }
    return result;
  } catch (e: any) {
    return { errors: [e.message], count: 0 };
  }
}

/**
 * 内部下载逻辑（返回各实体 fetched/downloaded 供诊断）
 */
async function _internalDownload(lastSyncTimestamp: number, opts?: { reconcilePlanner?: boolean }): Promise<SyncResult> {
  const downloadPromise = new Promise<SyncResult>(async (resolve) => {
    const errors: string[] = [];
    let downloaded = 0;
    const details: { name: string; fetched: number; downloaded: number; cloudDeleted?: number; skipped?: SyncSkip[] }[] = [];

    // 并行下载所有表
    const results = await Promise.allSettled(
      syncServices.map(({ name, service }) => {
        const reconcile = Boolean(opts?.reconcilePlanner && (name === "Todos" || name === "Schedules"));
        return service.download(reconcile ? 0 : lastSyncTimestamp, reconcile ? { reconcile: true } : undefined).then((res: any) => ({ name, res }));
      }),
    );

    results.forEach((outcome) => {
      if (outcome.status === "fulfilled") {
        const { name, res } = outcome.value;
        const fetched = res.fetched ?? 0;
        const applied = res.downloaded ?? 0;
        const cloudDeleted = res.cloudDeleted ?? 0;
        details.push({ name, fetched, downloaded: applied, cloudDeleted, skipped: res.skipped ?? [] });
        if (!res.success) errors.push(`${name} 下载失败: ${res.error}`);
        else downloaded += applied;
      } else {
        errors.push(`下载异常: ${outcome.reason}`);
      }
    });

    // 最后下载 setting
    if (settingsSync) {
      try {
        const res = await settingsSync.download();
        const applied = res.downloaded ?? 0;
        details.push({ name: "Settings", fetched: applied, downloaded: applied, cloudDeleted: 0 });
        if (!res.success) errors.push(`Settings 下载失败: ${res.error}`);
        else downloaded += applied;
      } catch (e: any) {
        errors.push(`Settings 下载异常: ${e.message}`);
      }
    }

    resolve({ errors, count: downloaded, details });
  });

  try {
    return await downloadPromise;
  } catch (e: any) {
    return { errors: [e.message], count: 0, details: [] };
  }
}

/**
 * 下载后：activity 已删/缺失时，提前软删本地 orphan 子表（不等待云端子表 delete）。
 * 标 synced=false，留给下次上传；本轮不重入同步。
 */
function purgeOrphansAfterDownload(dataStore: ReturnType<typeof useDataStore>): void {
  const counts = purgeOrphanPlannerRows({
    activityById: dataStore._activityById,
    todoList: dataStore.todoList,
    scheduleList: dataStore.scheduleList,
    taskList: dataStore.taskList,
    ledgerList: dataStore.ledgerList,
  });
  const total = orphanPurgeTotal(counts);
  if (total > 0) {
    syncDebugLog(
      `[Sync] orphan purge: todo=${counts.todos} schedule=${counts.schedules} task=${counts.tasks} ledger=${counts.ledger}`,
    );
  }
}

/**
 * 内部清理逻辑
 */
async function _internalCleanup(): Promise<boolean> {
  const syncStore = useSyncStore();
  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;

  // 只有超过 24 小时才尝试清理
  if (now - syncStore.lastCleanupTimestamp < oneDayMs) {
    return true; // 跳过，视为成功
  }

  syncDebugLog("🗑️ 执行过期数据清理...");
  const results = await Promise.allSettled(syncServices.map(({ service }) => service.cleanupDeleted()));
  const allSuccess = results.every((r) => r.status === "fulfilled" && r.value?.success);

  if (allSuccess) {
    syncStore.updateLastCleanupTimestamp();
  }
  return allSuccess;
}

// ===================================================================================
// 3. 公共接口 (Public Actions) - 负责状态管理、保存、更新时间
// ===================================================================================

/**
 * 辅助函数：执行同步任务的通用包装器
 */
async function runSyncTask(actionName: string, taskFn: () => Promise<{ success: boolean; errors: string[]; details?: any }>) {
  if (!ensureInitialized()) return { success: false, errors: ["未初始化"] };

  const syncStore = useSyncStore();
  if (syncStore.isSyncGateActive) return { success: false, errors: ["导入后正在人工核对，已暂停同步"] };
  // 进行中：跳过而非失败，避免自动同步误报红字
  if (syncStore.isSyncing) return { success: true, skipped: true, errors: [] };

  // 同步权益：试用到期且未付费则拦，不报红字、不删本机数据
  // bootPhase 仅冷启动未 finish 时生效，便于拆「同步云端数据」整块计时
  bootPhase("sync-entitlement", "检查同步权益");
  const ent = await getSyncEntitlement();
  if (!ent.allowed) {
    syncStore.syncNeedsSubscription =
      ent.denyReason === "no-session" ? "云同步需登录" : "云同步试用到期，订购后继续";
    return { success: false, errors: [], denied: true };
  }
  syncStore.syncNeedsSubscription = null;

  // 同步前先执行钩子（如 TaskRecord 正在编辑则先保存到本地再同步，避免被覆盖）
  await runBeforeSyncHook();

  syncStore.startSync(actionName); // 这里可以复用 startSync 或 startUpload/Download

  try {
    const result = await taskFn();

    // 只有在没有错误时，才调用成功的状态更新
    if (result.success) {
      // 成功完成，状态更新交给 taskFn 内部决定是否需要具体 message，这里只负责兜底
      // 如果 taskFn 没有更新 store 状态，finally 会处理
    } else {
      syncStore.syncFailed(result.errors.join("; "));
    }

    return result;
  } catch (e: any) {
    console.error(`[Sync] ${actionName} 异常:`, e);
    syncStore.syncFailed(e.message);
    return { success: false, errors: [e.message] };
  } finally {
    // 核心修复：无论如何都确保 isSyncing 被重置（防止锁死）
    if (syncStore.isSyncing) {
      if (syncStore.syncError) {
        // 有错误：保持错误状态，但重置 isSyncing
        syncStore.isSyncing = false;
      } else {
        // 无错误：标记为成功
        syncStore.syncSuccess(`${actionName}完成`);
      }
    }
  }
}

/**
 * 完整同步：上传 -> 下载 -> 清理 -> 保存 -> 更新时间
 */
export async function syncAll() {
  syncDebugLog("🚀 syncAll() 被调用，执行同步...");
  const result = await runSyncTask("同步", async () => {
    const syncStore = useSyncStore();
    const dataStore = useDataStore();
    const settingStore = useSettingStore();
    const errors: string[] = [];

    if (!settingStore.settings.autoSupabaseSync) {
      return { success: false, errors: ["自动同步已暂停"] };
    }

    const lastSync = syncStore.lastSyncTimestamp;
    bootPhase("sync-probe", "探测云端游标");
    const cloudMax = await probePlannerCloudMaxModified();
    const pullFirst = shouldPullFirstByCursor(lastSync, cloudMax);
    if (lastSync === 0) syncDebugLog("🔄 本地游标为 0，下载将走全量窗口");
    if (pullFirst) syncDebugLog("🔄 云端新于本地游标，先下载再上传");

    let upRes: SyncResult = { errors: [], count: 0 };
    let downRes: SyncResult = { errors: [], count: 0, details: [] };

    if (pullFirst) {
      // 1. 先下：未同步行只 fill 勾选/时间，不整行盖本地字
      bootPhase("sync-download", "下载云端数据");
      downRes = await _internalDownload(lastSync);
      errors.push(...downRes.errors);
      if (downRes.errors.length === 0) {
        purgeOrphansAfterDownload(dataStore);
      }
      if (downRes.errors.some(isTimeoutMessage)) {
        return { success: false, errors, details: { uploaded: 0, downloaded: downRes.count } };
      }

      // 2. 再上
      bootPhase("sync-upload", "上传本地改动");
      upRes = await _internalUpload();
      errors.push(...upRes.errors);
    } else {
      // 1. 上传
      bootPhase("sync-upload", "上传本地改动");
      upRes = await _internalUpload();
      errors.push(...upRes.errors);
      // 上传超时后这一轮不再下载，避免半截结果接着写内存
      if (upRes.errors.some(isTimeoutMessage)) {
        return { success: false, errors, details: { uploaded: upRes.count, downloaded: 0 } };
      }

      // 2. 下载
      bootPhase("sync-download", "下载云端数据");
      downRes = await _internalDownload(lastSync);
      errors.push(...downRes.errors);

      // 2b. activity 云端已删时，本地提前级联软删 orphan 子表
      if (downRes.errors.length === 0) {
        purgeOrphansAfterDownload(dataStore);
      }
    }

    // 3. 清理 (不阻塞主流程，失败也不报错给用户)
    bootPhase("sync-cleanup", "同步收尾");
    await _internalCleanup();

    // 4. 结算
    if (errors.length === 0) {
      // ✅ 只有全部成功才更新时间戳
      syncStore.updateLastSyncTimestamp();
      // ✅ 统一落库保存
      dataStore.saveAllAfterSync();
      syncDebugLog("💾 [Sync] 同步成功，数据已保存");
      return { success: true, errors: [], details: { uploaded: upRes.count, downloaded: downRes.count } };
    } else {
      syncStore.downloadFailed = downRes.errors.length > 0;
      const report = formatDownloadDetails(downRes.details ?? []);
      if (report) errors.push(report);
      return { success: false, errors, details: { uploaded: upRes.count, downloaded: downRes.count } };
    }
  });
  ensureRepeatAfterSuccessfulPull(result);
  return result;
}

/**
 * 设置页「同步数据库」：云端新于游标则先下后上；否则先上再按未删除条数探测（漏下则全量）。
 * 手动触发，不受自动同步开关限制。不改双击账号按钮。
 */
export async function syncDatabase() {
  const result = await runSyncTask("同步数据库", async () => {
    const syncStore = useSyncStore();
    const dataStore = useDataStore();
    const errors: string[] = [];

    const lastSyncCursor = syncStore.lastSyncTimestamp;
    const cloudMax = await probePlannerCloudMaxModified();
    const pullFirst = shouldPullFirstByCursor(lastSyncCursor, cloudMax);

    let upRes: SyncResult = { errors: [], count: 0 };
    if (!pullFirst) {
      upRes = await _internalUpload();
      errors.push(...upRes.errors);
      if (errors.length > 0) {
        return { success: false, errors, details: { uploaded: upRes.count, downloaded: 0 } };
      }
    }

    const countRows: ActiveCountRow[] = [];
    for (const { name, service } of syncServices) {
      const cloud = await service.countCloudActive();
      if (!cloud.success) {
        errors.push(`${name} 条数探测失败: ${cloud.error}`);
        continue;
      }
      countRows.push({ name, cloud: cloud.count, local: service.countLocalActive() });
    }
    if (errors.length > 0) {
      return { success: false, errors, details: { uploaded: upRes.count, downloaded: 0 } };
    }

    const leaks = findActiveCountLeaks(countRows);
    const lastSync = leaks.length > 0 ? 0 : syncStore.lastSyncTimestamp;
    if (leaks.length > 0) {
      console.log(
        "[Sync] 同步数据库：发现漏下，改全量下载",
        leaks.map((row) => `${row.name} cloud=${row.cloud} local=${row.local}`).join("; "),
      );
    }
    if (pullFirst) syncDebugLog("🔄 同步数据库：云端新于本地游标，先下载再上传");

    const downRes = await _internalDownload(lastSync, { reconcilePlanner: true });
    errors.push(...downRes.errors);

    if (downRes.errors.length === 0) {
      purgeOrphansAfterDownload(dataStore);
    }

    if (pullFirst) {
      upRes = await _internalUpload();
      errors.push(...upRes.errors);
    }

    await _internalCleanup();

    if (errors.length === 0) {
      syncStore.updateLastSyncTimestamp();
      dataStore.saveAllAfterSync();
      const message = leaks.length > 0 ? "已补全漏下数据" : "数据库已对齐";
      syncStore.syncSuccess(message);
      return { success: true, errors: [], details: { uploaded: upRes.count, downloaded: downRes.count, leaks } };
    }
    syncStore.downloadFailed = downRes.errors.length > 0;
    const report = formatDownloadDetails(downRes.details ?? []);
    if (report) errors.push(report);
    return { success: false, errors, details: { uploaded: upRes.count, downloaded: downRes.count, leaks } };
  });
  ensureRepeatAfterSuccessfulPull(result);
  return result;
}

/**
 * 只上传：上传 -> 保存 (不更新下载时间戳)
 */
export async function uploadAll() {
  console.log("🚀 uploadAll() 被调用，开始执行上传...");
  if (!ensureInitialized()) {
    console.log("❌ uploadAll() 初始化检查失败");
    return { success: false, errors: ["未初始化"] };
  }
  const syncStore = useSyncStore();
  if (syncStore.isSyncGateActive) {
    console.log("⛔ uploadAll() 同步闸门开启，跳过");
    return { success: false, errors: ["导入后正在人工核对，已暂停上传"] };
  }
  // 进行中：跳过而非失败（由 autoSync 排队补传）
  if (syncStore.isSyncing) {
    return { success: true, skipped: true, errors: [], uploaded: 0 };
  }

  // 同步权益：试用到期且未付费则拦，不报红字、不删本机数据
  const ent = await getSyncEntitlement();
  if (!ent.allowed) {
    syncStore.syncNeedsSubscription =
      ent.denyReason === "no-session" ? "云同步需登录" : "云同步试用到期，订购后继续";
    return { success: false, errors: [], denied: true, uploaded: 0 };
  }
  syncStore.syncNeedsSubscription = null;

  await runBeforeSyncHook();
  syncStore.startUpload();

  try {
    const { errors, count } = await _internalUpload();

    if (errors.length === 0) {
      const dataStore = useDataStore();
      dataStore.saveAllAfterSync();
      console.log("💾 [Sync] 上传成功，状态已保存");
      syncStore.syncSuccess("上传完成");
      return { success: true, errors: [], uploaded: count };
    } else {
      syncStore.syncFailed(errors.join("; "));
      return { success: false, errors, uploaded: count };
    }
  } catch (e: any) {
    syncStore.syncFailed(e.message);
    return { success: false, errors: [e.message], uploaded: 0 };
  } finally {
    // 核心修复：上传流程兜底，防止锁死
    if (syncStore.isSyncing) {
      syncStore.isSyncing = false;
      if (!syncStore.syncError) {
        syncStore.syncSuccess("上传完成");
      }
    }
  }
}

/**
 * 只下载：下载 -> 保存 -> 更新时间
 */
export async function downloadAll(lastSync: number) {
  const out = await downloadAllWithDiagnostics(lastSync, { updateTimestamp: true });
  return { success: out.success, errors: out.errors, downloaded: out.downloaded, denied: out.denied, skipped: out.skipped };
}

/**
 * 带诊断的下载：返回各实体 fetched/applied，并可选择是否更新时间戳（测试时可不更新）
 */
export async function downloadAllWithDiagnostics(
  lastSync: number,
  opts?: { updateTimestamp?: boolean },
): Promise<{
  success: boolean;
  errors: string[];
  downloaded: number;
  details: { name: string; fetched: number; downloaded: number; cloudDeleted?: number; skipped?: SyncSkip[] }[];
  skipped?: boolean;
  denied?: boolean;
}> {
  type DownloadOut = {
    success: boolean;
    errors: string[];
    downloaded: number;
    details: { name: string; fetched: number; downloaded: number; cloudDeleted?: number; skipped?: SyncSkip[] }[];
    skipped?: boolean;
    denied?: boolean;
  };
  let out: DownloadOut;
  if (!ensureInitialized()) {
    out = { success: false, errors: ["未初始化"], downloaded: 0, details: [] };
  } else {
    const syncStore = useSyncStore();
    if (syncStore.isSyncGateActive) {
      out = { success: false, errors: ["导入后正在人工核对，已暂停下载"], downloaded: 0, details: [] };
    } else if (syncStore.isSyncing) {
      out = { success: true, skipped: true, errors: [], downloaded: 0, details: [] };
    } else {
      // 同步权益：试用到期且未付费则拦，不报红字、不删本机数据
      const ent = await getSyncEntitlement();
      if (!ent.allowed) {
        syncStore.syncNeedsSubscription =
          ent.denyReason === "no-session" ? "云同步需登录" : "云同步试用到期，订购后继续";
        out = { success: false, errors: [], downloaded: 0, details: [], denied: true };
      } else {
        syncStore.syncNeedsSubscription = null;

        await runBeforeSyncHook();
        syncStore.startDownload();

        try {
          const { errors, count, details = [] } = await _internalDownload(lastSync);

          if (errors.length === 0) {
            if (opts?.updateTimestamp !== false) {
              syncStore.updateLastSyncTimestamp();
            }
            const dataStore = useDataStore();
            dataStore.saveAllAfterSync();
            console.log("💾 [Sync] 下载成功，数据已保存");
            syncStore.syncSuccess("下载完成");
            out = { success: true, errors: [], downloaded: count, details };
          } else {
            syncStore.downloadFailed = true;
            const report = formatDownloadDetails(details);
            syncStore.syncFailed([errors.join("; "), report].filter(Boolean).join("\n"));
            out = { success: false, errors, downloaded: count, details };
          }
        } catch (e: any) {
          syncStore.downloadFailed = true;
          syncStore.syncFailed(e.message);
          out = { success: false, errors: [e.message], downloaded: 0, details: [] };
        } finally {
          if (syncStore.isSyncing) {
            syncStore.isSyncing = false;
            if (!syncStore.syncError) {
              syncStore.syncSuccess("下载完成");
            }
          }
        }
      }
    }
  }
  // 须等 isSyncing 落下再补条，否则补条后的 uploadAll 会被同步锁跳过
  ensureRepeatAfterSuccessfulPull(out);
  return out;
}
