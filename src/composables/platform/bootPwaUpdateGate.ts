import { isTauri } from "@tauri-apps/api/core";
import {
  capturePwaBootAssetFingerprint,
  readDocumentAssetFingerprint,
  reloadAfterPwaAppRefresh,
  requestPwaAppRefresh,
} from "@/composables/platform/requestPwaAppRefresh";

/** 已是最新时也不该在弱网卡满 15 秒；超时当探测失败，先放行旧版 */
const PROBE_TIMEOUT_MS = 4_000;
const PWA_PROBE_PARAM = "pwa_probe";
const SHOW_UPDATING_EVENT = "pwa-boot-show-updating";
const SKIP_UPDATE_EVENT = "pwa-boot-skip-update";
const HIDE_UPDATING_EVENT = "pwa-boot-hide-updating";

function extractAssetFingerprint(html: string, origin: string): string {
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
  return Array.from(paths).sort().join("|");
}

async function fetchRemoteFingerprint(): Promise<string> {
  const origin = window.location.origin;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`${origin}/?${PWA_PROBE_PARAM}=${Date.now()}`, {
      signal: controller.signal,
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!res.ok) return "";
    const html = await res.text();
    return extractAssetFingerprint(html, origin);
  } catch {
    return "";
  } finally {
    window.clearTimeout(timer);
  }
}

function waitForSkipUpdate(): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener(SKIP_UPDATE_EVENT, () => resolve(), { once: true });
  });
}

/**
 * 生产环境：发现入口 hash 变化则停在 Updating。
 * 不点就等整包下载完再进新版；点击则进入当前旧版，本次不切换。
 * 探测失败或尚未被 SW 接管：直接放行。
 */
export async function waitForBootPwaUpdateGate(): Promise<void> {
  if (!import.meta.env.PROD || isTauri()) return;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  if (!navigator.serviceWorker.controller) return;

  capturePwaBootAssetFingerprint();
  const activeFp = readDocumentAssetFingerprint();
  if (!activeFp) return;

  const remoteFp = await fetchRemoteFingerprint();
  if (!remoteFp || remoteFp === activeFp) return;

  let skipped = false;
  const skipWait = waitForSkipUpdate().then(() => {
    skipped = true;
  });

  window.dispatchEvent(new CustomEvent(SHOW_UPDATING_EVENT));

  // 开机探测已确认入口 hash 不同，勿再等一轮 15 秒比对
  const refreshWait = requestPwaAppRefresh({ skipUpToDateProbe: true }).then((result) => result);
  const winner = await Promise.race([
    skipWait.then(() => "skip" as const),
    refreshWait.then((result) => ({ kind: "refresh" as const, result })),
  ]);

  if (winner === "skip" || skipped) {
    window.dispatchEvent(new CustomEvent(HIDE_UPDATING_EVENT));
    return;
  }

  if (winner.result.ok && !winner.result.upToDate) {
    const reloaded = await reloadAfterPwaAppRefresh();
    if (reloaded) {
      // 整页即将离开，勿继续挂载旧版
      await new Promise(() => {});
    }
  }

  window.dispatchEvent(new CustomEvent(HIDE_UPDATING_EVENT));
}
