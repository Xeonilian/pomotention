/** 启动时间线：启动屏实时阶段 + 设置「调试与诊断」回看 */

export const BOOT_TIMELINE_STORAGE_KEY = "pomo-boot-last";
const PREFIX = "pomo-boot";
const PHASE_EVENT = "pomo-boot-phase";

export type BootPhaseRecord = {
  id: string;
  label: string;
  /** 相对 navigationStart 的 ms */
  atMs: number;
  /** 本段持续 ms；最后一段在 finish 时闭合 */
  durationMs: number | null;
};

export type BootTimelineReport = {
  startedAt: string;
  hostname: string;
  href: string;
  phases: BootPhaseRecord[];
  totalMs: number;
  longestId: string | null;
  longestLabel: string | null;
  longestMs: number | null;
};

type BootPhaseDetail = {
  id: string;
  label: string;
  atMs: number;
};

type PomoBootState = {
  current: BootPhaseDetail | null;
  phases: BootPhaseRecord[];
  report: BootTimelineReport | null;
};

declare global {
  interface Window {
    __POMO_BOOT__?: PomoBootState;
  }
}

const phases: BootPhaseRecord[] = [];
let current: BootPhaseDetail | null = null;
let finished = false;

function nowMs(): number {
  try {
    return performance.now();
  } catch {
    return Date.now();
  }
}

function ensureWindowState(): PomoBootState {
  const state: PomoBootState = {
    current,
    phases,
    report: null,
  };
  if (typeof window !== "undefined") {
    window.__POMO_BOOT__ = state;
  }
  return state;
}

function closeCurrent(at: number): void {
  if (!current) return;
  const last = phases[phases.length - 1];
  if (last && last.id === current.id && last.durationMs == null) {
    last.durationMs = Math.max(0, Math.round(at - last.atMs));
  }
}

function dispatchPhase(detail: BootPhaseDetail): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(PHASE_EVENT, { detail }));
  } catch {
    /* ignore */
  }
}

/** 开发环境 performance.mark（生产无开销以外的 mark 仍由 bootPhase 记时间线） */
export function bootMark(name: string): void {
  if (!import.meta.env.DEV) return;
  try {
    performance.mark(`${PREFIX}:${name}`);
  } catch {
    /* ignore */
  }
}

/** 进入新阶段：闭合上一段、更新启动屏、写入时间线 */
export function bootPhase(id: string, label: string): void {
  if (finished) return;
  const at = nowMs();

  // 同 id（如预热剩余项变化）只改启动屏文案；报告保留首条 label，避免 longest 变成「…完成」
  if (current && current.id === id) {
    current.label = label;
    ensureWindowState();
    dispatchPhase({ ...current });
    return;
  }

  closeCurrent(at);

  current = { id, label, atMs: at };
  phases.push({ id, label, atMs: Math.round(at), durationMs: null });

  try {
    performance.mark(`${PREFIX}:${id}`);
  } catch {
    /* ignore */
  }

  ensureWindowState();
  dispatchPhase(current);
}

/** 启动完成：闭合末段、写入 sessionStorage */
export function finishBootTimeline(): BootTimelineReport | null {
  if (finished) {
    return typeof window !== "undefined" ? (window.__POMO_BOOT__?.report ?? null) : null;
  }
  finished = true;
  const at = nowMs();
  closeCurrent(at);
  current = null;

  let longestId: string | null = null;
  let longestLabel: string | null = null;
  let longestMs: number | null = null;
  for (const p of phases) {
    const d = p.durationMs ?? 0;
    if (longestMs == null || d > longestMs) {
      longestMs = d;
      longestId = p.id;
      longestLabel = p.label;
    }
  }

  const report: BootTimelineReport = {
    startedAt: new Date().toISOString(),
    hostname: typeof location !== "undefined" ? location.hostname : "",
    href: typeof location !== "undefined" ? location.href.split("#")[0] : "",
    phases: phases.map((p) => ({ ...p })),
    totalMs: Math.round(at),
    longestId,
    longestLabel,
    longestMs,
  };

  const state = ensureWindowState();
  state.current = null;
  state.report = report;

  try {
    sessionStorage.setItem(BOOT_TIMELINE_STORAGE_KEY, JSON.stringify(report));
  } catch {
    /* ignore */
  }

  return report;
}

export function readLastBootTimeline(): BootTimelineReport | null {
  try {
    const raw = sessionStorage.getItem(BOOT_TIMELINE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BootTimelineReport;
  } catch {
    return null;
  }
}

export function formatBootTimelineReport(report: BootTimelineReport | null): string {
  if (!report) return "暂无启动记录（本次会话尚未完成一次启动）";
  const lines = [
    "=== Pomotention 启动过程 ===",
    `time: ${report.startedAt}`,
    `host: ${report.hostname}`,
    `url: ${report.href}`,
    `total: ${report.totalMs} ms`,
    report.longestLabel != null
      ? `longest: ${report.longestLabel} (${report.longestId}) ${report.longestMs} ms`
      : "longest: -",
    "",
    "phases:",
  ];
  for (const p of report.phases) {
    const dur = p.durationMs == null ? "-" : `${p.durationMs} ms`;
    lines.push(`  [${p.atMs} ms] ${p.label} (${p.id}) +${dur}`);
  }
  return lines.join("\n");
}
