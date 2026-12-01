/** FAB / 番茄钟 expand 共用：强制横屏全屏（保持全屏，去掉顶留白 class） */

export const FORCE_LANDSCAPE_CLASS = "fab-force-landscape";

export function isForceLandscapeUi(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains(FORCE_LANDSCAPE_CLASS);
}

export function setForceLandscapeUi(on: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle(FORCE_LANDSCAPE_CLASS, on);
  if (on && typeof window !== "undefined") {
    document.documentElement.style.setProperty("--app-vvh", `${window.innerHeight}px`);
  }
}

export function isLandscapeViewportNow(): boolean {
  if (typeof window === "undefined") return false;
  if (isForceLandscapeUi()) return true;
  const type = typeof screen !== "undefined" ? screen.orientation?.type : undefined;
  if (type?.startsWith("landscape")) return true;
  if (type?.startsWith("portrait")) return false;
  return window.innerWidth > window.innerHeight;
}

async function ensureDocumentFullscreen() {
  if (typeof document === "undefined" || document.fullscreenElement) return;
  const el = document.documentElement as HTMLElement & {
    requestFullscreen?: () => Promise<void>;
    webkitRequestFullscreen?: () => void;
  };
  if (typeof el.requestFullscreen === "function") {
    await el.requestFullscreen();
    return;
  }
  el.webkitRequestFullscreen?.();
}

/**
 * 在用户手势内调用：锁横屏并进入/保持 document 全屏，打上去留白 class。
 * 用于横屏下点番茄钟 expand，避免 PWA 丢全屏后掉回竖屏时钟。
 */
export async function ensureLandscapeFullscreen(): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  setForceLandscapeUi(true);

  const o = typeof screen !== "undefined" ? screen.orientation : null;
  const lock = async () => {
    if (o && typeof o.lock === "function") await o.lock("landscape");
  };

  try {
    await ensureDocumentFullscreen();
    await lock();
  } catch {
    try {
      await ensureDocumentFullscreen();
      await lock();
    } catch {
      // ignore：部分环境仍可能已进全屏
    }
  }

  try {
    await ensureDocumentFullscreen();
  } catch {
    // ignore
  }

  setForceLandscapeUi(true);
  // 通知布局：已强制横屏，可把已打开的悬浮钟摆回中间
  window.dispatchEvent(new CustomEvent("pomotention:force-landscape"));
}
