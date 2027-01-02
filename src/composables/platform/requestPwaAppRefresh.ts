import { markPwaUpdating } from "@/composables/platform/chunkReloadGuard";
import { useSettingStore } from "@/stores/useSettingStore";

/** 弱网慢慢下：等 SW 最终回执 */
const CLIENT_TIMEOUT_MS = 180_000;
/** 无 started ACK：旧 SW 不支持 → 改走页面 Cache API */
const ACK_TIMEOUT_MS = 4_000;
const REFRESH_FILE_TIMEOUT_MS = 90_000;
const REFRESH_STAGING = "pomotention-refresh-staging";
/** 与 public/sw.js CACHE_FIRST_NAV_FLAG 一致：仅手动更新成功后的下一次文档导航 */
const CACHE_FIRST_NAV_FLAG = "/__pomo_cache_first_nav";

const REQUIRED_SHELL = ["/", "/index.html"] as const;
/** 探测线上入口 HTML：带此参数时 SW 必须走网络，勿回 Cache 旧壳 */
const PWA_PROBE_PARAM = "pwa_probe";
/** 入口脚本执行前拍下的壳指纹；之后路由懒加载会往 DOM 塞更多 /assets/，不能再拿整页去比 */
let bootAssetFingerprint = "";
const OPTIONAL_SHELL = [
  "/manifest.webmanifest",
  "/icon-128.png",
  "/icon-192.png",
  "/icon-512.png",
  "/favicon.ico",
] as const;

export type PwaAppRefreshResult = { ok: true; upToDate?: boolean } | { ok: false; reason: string };

function extractAssetPaths(html: string, origin: string): string[] {
  const paths = new Set<string>();
  const re = /(?:src|href)=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    try {
      const abs = new URL(match[1], origin);
      if (abs.origin === origin && abs.pathname.startsWith("/assets/")) {
        paths.add(abs.pathname);
      }
    } catch {
      /* 忽略非法 URL */
    }
  }
  return Array.from(paths);
}

function resolveJsAssetPath(fromPath: string, spec: string): string | null {
  if (!/\.(?:js|css)$/i.test(spec)) return null;
  if (spec.startsWith("/assets/")) return spec.split("?")[0] ?? spec;
  if (spec.startsWith("assets/")) return `/${spec.split("?")[0]}`;
  if (spec.startsWith("./") || spec.startsWith("../")) {
    try {
      return new URL(spec, `https://local.invalid${fromPath}`).pathname;
    } catch {
      return null;
    }
  }
  return null;
}

/** 从已下载的 JS 里抽出同目录 hashed chunk（含动态 import / mapDeps） */
function extractJsAssetPaths(jsText: string, fromPath: string): string[] {
  const paths: string[] = [];
  const seen = new Set<string>();
  const re = /["']((?:\.\.?\/|\/)?(?:assets\/)?[^"']+\.(?:js|css))["']/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(jsText))) {
    const resolved = resolveJsAssetPath(fromPath, match[1] ?? "");
    if (!resolved || !resolved.startsWith("/assets/") || seen.has(resolved)) continue;
    seen.add(resolved);
    paths.push(resolved);
  }
  return paths;
}

function isHomeBootSeedPath(path: string): boolean {
  return /\/(?:MainLayout|HomeView)-[^/]+\.(?:js|css)$/i.test(path);
}

/** Vite 产物指纹：index 里 /assets/ 路径排序拼接；不看 package 版本号 */
function assetFingerprint(html: string, origin: string): string {
  return extractAssetPaths(html, origin).slice().sort().join("|");
}

/** 当前文档里的 /assets/ 指纹；只应在入口脚本刚执行、懒加载尚未灌入时调用 */
export function readDocumentAssetFingerprint(): string {
  if (typeof document === "undefined" || typeof window === "undefined") return "";
  return assetFingerprint(document.documentElement.outerHTML, window.location.origin);
}

/** 主程序入口尽早调用：此时 DOM 仍接近 index.html，只有入口 js/css */
export function capturePwaBootAssetFingerprint(): void {
  const fp = readDocumentAssetFingerprint();
  if (fp) bootAssetFingerprint = fp;
}

/** Pinia 就绪后把启动指纹写入小本本（仅本地） */
export function persistPwaBootAssetFingerprint(): void {
  if (!bootAssetFingerprint) capturePwaBootAssetFingerprint();
  if (!bootAssetFingerprint) return;
  rememberPwaActiveAssetFingerprint(bootAssetFingerprint);
}

/** 兼容旧名：不再读运行后的整页 DOM */
export function syncPwaActiveAssetFingerprintFromDocument(): void {
  persistPwaBootAssetFingerprint();
}

function rememberPwaActiveAssetFingerprint(fp: string): void {
  if (!fp) return;
  useSettingStore().settings.pwaActiveAssetFingerprint = fp;
}

function remoteIndexProbeUrl(origin: string): string {
  return `${origin}/?${PWA_PROBE_PARAM}=${Date.now()}`;
}

/** 向网络要当前入口 HTML（绕过 SW Cache / `/index.html` 308） */
async function fetchRemoteIndexHtml(timeoutMs: number): Promise<string> {
  const origin = window.location.origin;
  const remote = await fetchNoStore(remoteIndexProbeUrl(origin), timeoutMs);
  if (!isRefreshOk(remote, "/")) {
    throw new Error(`index not ok (${remote.status})`);
  }
  return remote.text();
}

/**
 * 线上入口指纹与「本次打开正在用」的启动指纹是否一致。
 * 探测失败 → false（继续完整拉新，不误报「已是最新」）。
 */
async function probeAlreadyUpToDate(): Promise<boolean> {
  try {
    persistPwaBootAssetFingerprint();
    const activeFp = bootAssetFingerprint || useSettingStore().settings.pwaActiveAssetFingerprint;
    if (!activeFp) return false;
    const origin = window.location.origin;
    const remoteFp = assetFingerprint(await fetchRemoteIndexHtml(15_000), origin);
    if (!remoteFp) return false;
    return activeFp === remoteFp;
  } catch {
    return false;
  }
}

function isRefreshOk(res: Response, path: string): boolean {
  if (!res.ok) return false;
  if (res.type !== "basic" && res.type !== "cors" && res.type !== "default") return false;
  if (path.startsWith("/assets/")) {
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("text/html")) return false;
  }
  return true;
}

async function fetchNoStore(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      credentials: "same-origin",
    });
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

async function resolveLiveCacheName(): Promise<string> {
  const keys = await caches.keys();
  const live = keys
    .filter((k) => k.startsWith("pomotention-cache-") && k !== REFRESH_STAGING)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (live.length) return live[live.length - 1];
  try {
    const res = await fetch("/sw.js", { cache: "no-store" });
    const text = await res.text();
    const m = /CACHE_VERSION\s*=\s*["']([^"']+)["']/.exec(text);
    if (m?.[1]) return `pomotention-cache-${m[1]}`;
  } catch {
    /* 回退默认名 */
  }
  return "pomotention-cache-v15";
}

/** 从入口 JS 找到 MainLayout / HomeView，再顺着依赖把进首页要用的包写入暂存 */
async function stageHomeBootAssets(
  staging: Cache,
  origin: string,
  entryPaths: string[],
  jsTextByPath: Map<string, string>,
): Promise<void> {
  const entrySet = new Set(entryPaths);
  const queued = new Set<string>();
  const queue: string[] = [];

  const enqueue = (path: string) => {
    if (!path || entrySet.has(path) || queued.has(path)) return;
    queued.add(path);
    queue.push(path);
  };

  for (const path of entryPaths) {
    const text = jsTextByPath.get(path);
    if (!text) continue;
    for (const ref of extractJsAssetPaths(text, path)) {
      if (isHomeBootSeedPath(ref)) enqueue(ref);
    }
  }

  while (queue.length) {
    const path = queue.shift();
    if (!path) break;
    const res = await fetchNoStore(`${origin}${path}`, REFRESH_FILE_TIMEOUT_MS);
    if (!isRefreshOk(res, path)) {
      throw new Error(`home asset ${path} not ok (${res.status})`);
    }
    const text = /\.m?js$/i.test(path) ? await res.clone().text() : "";
    await staging.put(path, res);
    if (!text) continue;
    for (const ref of extractJsAssetPaths(text, path)) enqueue(ref);
  }
}

/** 页面侧同一套：暂存拉齐 → 写入现网 cache；不依赖 SW 消息 */
async function refreshViaCaches(): Promise<PwaAppRefreshResult> {
  if (typeof caches === "undefined") {
    return { ok: false, reason: "no-caches" };
  }
  try {
    await caches.delete(REFRESH_STAGING);
    const staging = await caches.open(REFRESH_STAGING);
    const origin = window.location.origin;

    const indexText = await fetchRemoteIndexHtml(REFRESH_FILE_TIMEOUT_MS);
    const remoteFp = assetFingerprint(indexText, origin);
    // 已过 probe：按「本机正在用」判定需更新，勿再用 Cache 指纹短路
    const indexHtml = new Response(indexText, { headers: { "content-type": "text/html" } });
    await staging.put("/index.html", indexHtml.clone());
    await staging.put("/", indexHtml);

    for (const path of REQUIRED_SHELL) {
      if (path === "/index.html" || path === "/") continue;
      const res = await fetchNoStore(`${origin}${path}`, REFRESH_FILE_TIMEOUT_MS);
      if (!isRefreshOk(res, path)) {
        throw new Error(`shell ${path} not ok (${res.status})`);
      }
      await staging.put(path, res);
    }

    for (const path of OPTIONAL_SHELL) {
      try {
        const res = await fetchNoStore(`${origin}${path}`, REFRESH_FILE_TIMEOUT_MS);
        if (isRefreshOk(res, path)) await staging.put(path, res);
      } catch {
        /* 图标等非关键，跳过 */
      }
    }

    const assetPaths = extractAssetPaths(indexText, origin);
    if (assetPaths.length === 0) {
      // Vite 开发态 index 无 hashed /assets/：无需暂存合并，视为可刷新
      if (import.meta.env.DEV) {
        await caches.delete(REFRESH_STAGING);
        return { ok: true };
      }
      throw new Error("no /assets/ entries in index.html");
    }
    const jsTextByPath = new Map<string, string>();
    for (const path of assetPaths) {
      const res = await fetchNoStore(`${origin}${path}`, REFRESH_FILE_TIMEOUT_MS);
      if (!isRefreshOk(res, path)) {
        throw new Error(`asset ${path} not ok (${res.status})`);
      }
      if (/\.m?js$/i.test(path)) jsTextByPath.set(path, await res.clone().text());
      await staging.put(path, res);
    }
    // 入口之外还要拉进首页：MainLayout / HomeView 及其依赖，避免重载后再卡启动屏
    await stageHomeBootAssets(staging, origin, assetPaths, jsTextByPath);

    const live = await caches.open(await resolveLiveCacheName());
    const staged = await staging.keys();
    for (const req of staged) {
      const res = await staging.match(req);
      if (res) await live.put(req, res);
    }
    await caches.delete(REFRESH_STAGING);
    if (remoteFp) rememberPwaActiveAssetFingerprint(remoteFp);
    return { ok: true };
  } catch (err) {
    await caches.delete(REFRESH_STAGING).catch(() => {});
    return { ok: false, reason: err instanceof Error ? err.message : String(err) };
  }
}

function refreshViaSwMessage(worker: ServiceWorker): Promise<PwaAppRefreshResult> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    let started = false;

    const finish = (result: PwaAppRefreshResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(ackTimer);
      clearTimeout(doneTimer);
      resolve(result);
    };

    const ackTimer = setTimeout(() => {
      if (!started) {
        finish({ ok: false, reason: "no-ack" });
      }
    }, ACK_TIMEOUT_MS);

    const doneTimer = setTimeout(() => {
      finish({ ok: false, reason: "timeout" });
    }, CLIENT_TIMEOUT_MS);

    channel.port1.onmessage = (event: MessageEvent) => {
      const data = event.data as { ok?: boolean; upToDate?: boolean; phase?: string; reason?: string } | undefined;
      if (!data) return;
      if (data.phase === "started") {
        started = true;
        clearTimeout(ackTimer);
        return;
      }
      if (data.ok === true) {
        finish({ ok: true, upToDate: data.upToDate === true });
        return;
      }
      if (data.ok === false) {
        finish({ ok: false, reason: data.reason || "failed" });
      }
    };

    try {
      // force：跳过 SW 内「Cache index 指纹相同 → upToDate」，以本机正在用的指纹为准
      worker.postMessage({ type: "REFRESH_APP", force: true }, [channel.port2]);
    } catch (err) {
      finish({ ok: false, reason: err instanceof Error ? err.message : String(err) });
    }
  });
}

async function rememberFingerprintFromRemoteIndex(): Promise<void> {
  try {
    const origin = window.location.origin;
    const fp = assetFingerprint(await fetchRemoteIndexHtml(15_000), origin);
    if (fp) rememberPwaActiveAssetFingerprint(fp);
  } catch {
    /* 重启后仍会按文档再对齐 */
  }
}

/**
 * 优先问当前 SW；无 SW / 旧 SW 不识消息时，页面 Cache API 走同一套暂存合并。
 * 不调用 reg.update / SKIP_WAITING。
 * 先比线上与 settings 里「正在用」指纹；相同则 upToDate，不整包拉、不刷新。
 */
export async function requestPwaAppRefresh(options?: { skipUpToDateProbe?: boolean }): Promise<PwaAppRefreshResult> {
  if (!options?.skipUpToDateProbe && (await probeAlreadyUpToDate())) {
    return { ok: true, upToDate: true };
  }
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const worker = navigator.serviceWorker.controller || reg?.active || null;
      if (worker) {
        const viaSw = await refreshViaSwMessage(worker);
        if (viaSw.ok) {
          // 旧 SW 可能仍回 upToDate（只看 Cache）：本机已判定需更，改走页面整包
          if (viaSw.upToDate) return refreshViaCaches();
          await rememberFingerprintFromRemoteIndex();
          return viaSw;
        }
        // 旧 SW 无 REFRESH_APP：回退页面侧，避免空等后直接失败
        if (viaSw.reason === "no-ack") {
          return refreshViaCaches();
        }
        return viaSw;
      }
    } catch (err) {
      console.warn("[PWA] SW refresh probe failed, fallback to caches:", err);
    }
  }
  return refreshViaCaches();
}

async function askSwCacheFirstNextNav(): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const worker = navigator.serviceWorker.controller || reg?.active || null;
    if (!worker) return false;
    return await new Promise<boolean>((resolve) => {
      const channel = new MessageChannel();
      const timer = window.setTimeout(() => resolve(false), 800);
      channel.port1.onmessage = (event: MessageEvent) => {
        window.clearTimeout(timer);
        const data = event.data as { ok?: boolean } | undefined;
        resolve(data?.ok === true);
      };
      try {
        worker.postMessage({ type: "CACHE_FIRST_NEXT_NAV" }, [channel.port2]);
      } catch {
        window.clearTimeout(timer);
        resolve(false);
      }
    });
  } catch {
    return false;
  }
}

/** 页面 Cache API 兜底写标记（旧 SW 不识 CACHE_FIRST_NEXT_NAV 时） */
async function writeCacheFirstNavFlagViaCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const cache = await caches.open(await resolveLiveCacheName());
  await cache.put(
    new Request(`${window.location.origin}${CACHE_FIRST_NAV_FLAG}`),
    new Response("1", { headers: { "content-type": "text/plain" } }),
  );
}

/**
 * 更新后整页跳转前：确认当前页仍被 SW 控制。
 * 无 controller 时不要跳，否则导航可能绕过 SW，掉进浏览器连接错误页。
 */
export async function waitForServiceWorkerController(timeoutMs = 4000): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
  if (navigator.serviceWorker.controller) return true;
  try {
    await Promise.race([
      navigator.serviceWorker.ready.then(() => undefined),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    /* ignore */
  }
  return !!navigator.serviceWorker.controller;
}

/**
 * 暂存已合并进现网后再刷新页面。
 * - sw-act-reload / pwa-updating：启动屏 Updating + 更晚 Refresh，并吞掉随后 controllerchange
 * - CACHE_FIRST_NEXT_NAV：请 SW 写入一次性标记；导航一律用 index 壳（含 /settings）
 * - 无 SW controller 时不跳转，避免掉进浏览器连接错误页
 */
export async function reloadAfterPwaAppRefresh(): Promise<boolean> {
  const swOk = await askSwCacheFirstNextNav();
  if (!swOk) {
    try {
      await writeCacheFirstNavFlagViaCaches();
    } catch {
      /* 仍尝试跳转；无 controller 则下面会拦住 */
    }
  }

  if (!(await waitForServiceWorkerController())) {
    return false;
  }

  try {
    sessionStorage.setItem("sw-act-reload", "1");
  } catch {
    /* 隐私模式等 */
  }
  markPwaUpdating();

  // 保留当前路径（如 /settings），加 recover 避免卡死中间态；勿只用 href 以免异常 hash/状态
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("pwa_recover", String(Date.now()));
    window.location.replace(`${url.pathname}${url.search}${url.hash}`);
  } catch {
    window.location.reload();
  }
  return true;
}
