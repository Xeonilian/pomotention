import { isTauri } from "@tauri-apps/api/core";

import App from "./App.vue";
import { bootMark, bootPhase } from "./bootTiming";
import { createApp, h, reactive } from "vue";
import { createPinia } from "pinia";
import piniaPluginPersistedstate from "pinia-plugin-persistedstate"; // 持久化插件
import { useTimerStore } from "./stores/useTimerStore";
import { resumeSharedAudioAfterForegroundAsync } from "./core/sounds";
import router from "./router";
import { NConfigProvider } from "naive-ui";
import { vStampField } from "@/core/utils/formField";
import { zhCN, dateZhCN } from "naive-ui";
import { dispatchAppNavError } from "@/composables/platform/chunkReloadGuard";
import {
  capturePwaBootAssetFingerprint,
  persistPwaBootAssetFingerprint,
} from "@/composables/platform/requestPwaAppRefresh";
import { waitForBootPwaUpdateGate } from "@/composables/platform/bootPwaUpdateGate";

bootPhase("main", "加载主程序");
bootMark("main-entry");
// 懒加载灌进 DOM 之前先记下入口指纹，供设置「更新」对比线上
capturePwaBootAssetFingerprint();

// 预加载 chunk 失败：只提示，不自动 refresh（与 router.onError 一致）
if (import.meta.env.PROD) {
  window.addEventListener("vite:preloadError", (event) => {
    event.preventDefault();
    dispatchAppNavError();
  });
}

// 创建Pinia实例
const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);

// 主题覆盖配置
const themeOverrides = reactive({
  common: {
    primaryColor: "black",
    primaryColorHover: "tomato",
    primaryColorPressed: "tomato",
    textColorBase: "#333333",
    bodyColor: "#f5f5f5",
  },
});

// 创建Vue应用并挂载，包裹NConfigProvider
const app = createApp({
  render() {
    return h(NConfigProvider, { "theme-overrides": themeOverrides, locale: zhCN, dateLocale: dateZhCN }, () => h(App));
  },
});

//配色
import "./styles/colors.css";
import "./styles/global.css";
import "./styles/markdown-reader-themes.css";

app.use(pinia);
persistPwaBootAssetFingerprint();

async function mountApp() {
  // 发现新部署时先停在 Updating：不点则等整包，点了再挂旧版
  try {
    await waitForBootPwaUpdateGate();
  } catch (err) {
    console.warn("[PWA] boot update gate failed:", err);
  }
  app.use(router);
  app.directive("stamp-field", vStampField);
  bootPhase("mount", "挂载界面");
  bootMark("before-mount");
  app.mount("#app");
  bootMark("after-mount");
  // 墙钟校准放到首帧绘制之后，避免阻塞首屏；双 rAF 确保在浏览器完成首次 paint 之后再跑
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      bootMark("reconcile");
      useTimerStore().reconcilePhaseFromWallClock();
      // 从帮助整页返回：计时已 hydrate，但 HTML 白噪音需补起（pageshow 常早于监听注册）
      void resumeSharedAudioAfterForegroundAsync();
    });
  });
}

void mountApp();
// PWA Service Worker 注册与更新提示见 PwaUpdateNotifier.vue（避免重复注册）

if (isTauri()) {
  document.documentElement.classList.add("platform-tauri");
} else {
  document.documentElement.classList.add("platform-web");
}
