import { useSettingStore } from "@/stores/useSettingStore";
import { dbgAudio } from "./debug";
import { getAudioContext } from "./audioContext";
import {
  isHtmlWhiteNoiseActive,
  resumeHtmlWhiteNoiseIfNeeded,
  startWhiteNoiseHtml,
  stopHtmlWhiteNoise,
  tryRetargetHtmlWhiteNoiseTrack,
} from "./whiteNoiseHtml";
import { SoundType, soundPaths } from "./types";
import { whenNonAudioIdle } from "@/core/platform/bootFetchQueue";
import { loadCueBlobUrl } from "./prefetch";

/** 雨声/鸟鸣等非滴答轨的基础音量（0–1）；与 Web Audio 提示音混音时不宜过低，否则听感像「提示远大于白噪音」 */
const WHITE_NOISE_AMBIENT_VOLUME = 0.98;

function whiteNoiseReferenceVolume(track: SoundType): number {
  return track === SoundType.WORK_TICK ? 1 : WHITE_NOISE_AMBIENT_VOLUME;
}

/** 全平台白噪音：仅 HTML 双轨 crossfade（可调接缝，不依赖 Web Audio loop） */
export async function startWhiteNoise(): Promise<void> {
  const settingStore = useSettingStore();
  if (!settingStore.settings.isWhiteNoiseEnabled) return;

  const track = settingStore.settings.whiteNoiseSoundTrack;
  const vol = whiteNoiseReferenceVolume(track);
  const path = soundPaths[track];
  if (!path) {
    dbgAudio("[WN] whiteNoiseSoundTrack 无映射，已改存 work_tick，请再切换/开始一次", { track });
    settingStore.settings.whiteNoiseSoundTrack = SoundType.WORK_TICK;
    return;
  }

  await whenNonAudioIdle();
  const blobUrl = await loadCueBlobUrl(track);
  const src = blobUrl ?? path;

  if (tryRetargetHtmlWhiteNoiseTrack(src, vol)) return;

  stopWhiteNoise();
  startWhiteNoiseHtml(src, vol);
}

/**
 * 近静音循环 white_noise_break.wav：休息段听感占位；计时中关白噪音时也用它保活 HTML 媒体链，
 * 避免手机失焦后 work_middle / 结束音无法 play（NotAllowed）。
 * 不检查 isWhiteNoiseEnabled——关白噪音时仍须起播。
 */
export async function startSilentWhiteNoiseHold(): Promise<void> {
  const track = SoundType.WHITE_NOISE_BREAK;
  const path = soundPaths[track];
  if (!path) {
    dbgAudio("[WN] white_noise_break 无路径映射");
    return;
  }

  await whenNonAudioIdle();
  const blobUrl = await loadCueBlobUrl(track);
  const src = blobUrl ?? path;

  if (tryRetargetHtmlWhiteNoiseTrack(src, WHITE_NOISE_AMBIENT_VOLUME)) return;

  stopWhiteNoise();
  startWhiteNoiseHtml(src, WHITE_NOISE_AMBIENT_VOLUME);
}

export function stopWhiteNoise(): void {
  try {
    stopHtmlWhiteNoise();
  } catch (e) {
    console.log("[WN] stopWhiteNoise 外层错误:", e);
  }
}

export function toggleWhiteNoise(): void {
  const settingStore = useSettingStore();
  settingStore.settings.isWhiteNoiseEnabled = !settingStore.settings.isWhiteNoiseEnabled;
  if (!settingStore.settings.isWhiteNoiseEnabled) {
    // 计时中：切近静音保活，勿拆双轨；空闲才真正 stop
    void import("@/stores/useTimerStore")
      .then(({ useTimerStore }) => {
        if (useSettingStore().settings.isWhiteNoiseEnabled) return;
        const ts = useTimerStore();
        if (ts.isActive) void startSilentWhiteNoiseHold();
        else stopWhiteNoise();
      })
      .catch(() => {
        stopWhiteNoise();
      });
    return;
  }
  void import("@/stores/useTimerStore")
    .then(({ useTimerStore }) => {
      if (!useSettingStore().settings.isWhiteNoiseEnabled) return;
      const ts = useTimerStore();
      if (!ts.isActive) return;
      if (ts.isWorking) void startWhiteNoise();
      else if (ts.isBreaking) void startSilentWhiteNoiseHold();
    })
    .catch(() => {
      /* Pinia 未就绪等 */
    });
}

function tryRestartWhiteNoiseIfNeeded(): void {
  try {
    if (isHtmlWhiteNoiseActive()) return;
    void import("@/stores/useTimerStore")
      .then(({ useTimerStore }) => {
        const ts = useTimerStore();
        if (!ts.isActive) return;
        const enabled = useSettingStore().settings.isWhiteNoiseEnabled;
        if (enabled && ts.isWorking) {
          void startWhiteNoise();
          dbgAudio("[WN] 前台恢复补白噪音");
        } else {
          // 休息段、或关白噪音时的近静音保活
          void startSilentWhiteNoiseHold();
          dbgAudio(enabled ? "[WN] 前台恢复补休息静音轨" : "[WN] 前台恢复补近静音保活");
        }
      })
      .catch(() => {});
  } catch {
    /* Pinia 未就绪 */
  }
}

/**
 * 休眠/合盖唤醒后须先 await，再跑墙钟 reconcile；否则 finalize 里 playSound 时 AudioContext 尚 suspended，日志可能 play OK 但听不到。
 * 从帮助整页返回时往往尚无 AudioContext：仍须 tryRestart（HTML 白噪音不依赖 ctx）。
 */
export async function resumeSharedAudioAfterForegroundAsync(): Promise<void> {
  resumeHtmlWhiteNoiseIfNeeded();

  const ctx = getAudioContext();
  if (!ctx) {
    tryRestartWhiteNoiseIfNeeded();
    return;
  }

  if (ctx.state === "running") {
    tryRestartWhiteNoiseIfNeeded();
    return;
  }

  try {
    await ctx.resume();
  } catch (e: unknown) {
    dbgAudio("[WN] resumeSharedAudio 拒绝", {
      message: e instanceof Error ? e.message : String(e),
    });
  }
  tryRestartWhiteNoiseIfNeeded();
}

/** 锁屏/切后台后 AudioContext 可能 suspend；不等待 resume（与 reconcile 并发时可能无声） */
export function resumeSharedAudioAfterForeground(): void {
  void resumeSharedAudioAfterForegroundAsync();
}
