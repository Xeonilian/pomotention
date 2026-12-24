// src/stores/useSettingStore.ts
import { defineStore } from "pinia";
import { ref, watch } from "vue";
import { STORAGE_KEYS } from "../core/constants";
import { PomodoroDurations, TimerStyleDefaults, ViewType } from "../core/constants";
import { getDefaultPriorityCategoryShowInRank } from "@/core/priorityCategories";
import { ActivitySectionConfig } from "@/core/types/Activity";
import { ACTIVITY_QUADRANT_PANEL_WIDTH_PX } from "@/core/constants";
import type { ActivitySectionSortKey, KanbanQuadrantUiLabels } from "@/core/activityQuadrant";
import { DEFAULT_KANBAN_QUADRANT_UI_LABELS } from "@/core/activityQuadrant";
import { SoundType } from "@/core/sounds";
import { AiProfile } from "@/core/types/AiProfile";
import { useDevice } from "@/composables/platform/useDevice";
import type { TaskToolbarActionId } from "@/core/taskToolbarActions";
import { DEFAULT_TASK_TOOLBAR_MOBILE_PINNED } from "@/core/taskToolbarActions";
import type { HomeToolbarActionId } from "@/core/homeToolbarActions";
import { DEFAULT_HOME_TOOLBAR_MOBILE_PINNED } from "@/core/homeToolbarActions";
import type { MarkdownReaderTheme } from "@/core/types/MarkdownReaderTheme";
import { DEFAULT_MARKDOWN_READER_THEME } from "@/core/types/MarkdownReaderTheme";

const { isMobile } = useDevice();

// 定义全局 settings 类型（可根据自己需要补充或修改）
export interface GlobalSettings {
  checkForUpdate: boolean; // 是否启用自动更新检测
  durations: typeof PomodoroDurations;
  style: typeof TimerStyleDefaults;
  miniModeRefactor: number;
  activityRank: Record<number, number>; // 活动排序：{activityId: rank}
  /** 活动列表排序：手动 / 到期 / 类型 / 首标签 / 所属项目 */
  activityListSort: ActivitySectionSortKey;
  collapsedActivityIds: Record<number, boolean>; // 收起的活动父项 ID：{activityId: true}
  /** 看板等活动行标签条：缺省显示，仅在为 false 时隐藏（按 activityId） */
  activityRowTagStripVisible: Record<number, boolean>;
  kanbanSetting: ActivitySectionConfig[];
  /** 第一列专属：四象限视图（紧急/重要 标签 Eisenhower） */
  kanbanQuadrantMode: boolean;
  /** 进入象限前的布局快照，退出时还原 */
  kanbanQuadrantSnapshot: { rightWidth: number; kanbanSetting: ActivitySectionConfig[] } | null;
  /** 四象限格子标题（可编辑） */
  kanbanQuadrantUi: KanbanQuadrantUiLabels;
  showPomodoro: boolean;
  showTimetable: boolean;
  showPlanner: boolean;
  showTask: boolean;
  showActivity: boolean;
  showAi: boolean;
  leftWidth: number;
  rightWidth: number;
  topHeight: number;
  searchWidth: number;
  /**
   * 是否播放「可听」白噪音轨（名字沿用 Enabled）。
   * true：工作段播 whiteNoiseSoundTrack；false：计时进行中改播近静音 white_noise_break 保活媒体链
   * （手机失焦后仍能起 work_middle 等），空闲/重置/结束则真正 stop，不是「关了就全程不播」。
   */
  isWhiteNoiseEnabled: boolean;
  whiteNoiseSoundTrack: SoundType;
  webdavId: string;
  webdavKey: string;
  webdavWebsite: string;
  webdavPath: string;
  viewSet: ViewType;
  marquee: string;
  pomodoroStateMessage?: string; // 自定义番茄钟状态消息
  pomoSequenceInput?: string; // 序列模式默认输入
  /** 序列插入模式：番茄 / HIIT */
  pomoSeqInsertMode?: "pomo" | "hiit";
  /** 上次 HIIT 插入预设，如 (40+20)x12 */
  pomoSeqHiitPreset?: string;
  /** HIIT 模式序列输入 */
  pomoSeqHiitInput?: string;
  supabaseSync: number[];
  firstSync: boolean;
  autoSupabaseSync: boolean;
  lastLoggedInUserId?: string; // 上次登录的用户ID，用于检测用户切换
  localOnlyMode: boolean; // 当前是否为本地模式
  wasLocalModeBeforeLogin: boolean; // 登录前是否是本地模式，用于退出时保护数据
  isCompactMode: boolean; // 紧凑模式：只显示状态文字和时钟
  ai?: {
    activeId: number; // 当前启用的配置
    profiles: Record<string, AiProfile>; // 所有配置集合（字典，键为 id）
    systemPrompt?: string;
  };
  /** 排序列 7 个槽位绑定的 tag：priority -> tagId，用户双击表头在绑定弹层里设置 */
  priorityCategoryTagIds: Record<number, number>;
  /** 各排序槽位是否在「排序」emoji 弹层中显示 */
  priorityCategoryShowInRank: Record<number, boolean>;
  /** 是否在 Planner 展示节假日/节气（本地 JSON） */
  showPublicHolidays: boolean;
  /** 节假日数据区域码，如 CN */
  publicHolidayCountryCode: string;
  /** 记账默认币种（ISO 4217）；title 未写 USD 等时使用 */
  defaultCurrency: string;
  /** 手机 Task 工具栏固定槽（最多 2 个动作 id） */
  taskToolbarMobilePinned?: TaskToolbarActionId[];
  /** 手机 Home 顶栏工具固定槽（标签/记账/生活记录，最多 2 个） */
  homeToolbarMobilePinned?: HomeToolbarActionId[];
  /** DayTodo 列表展示序：优先级（默认）| 开始时间 */
  dayTodoSortMode: "priority" | "startTime";
  /** 喝水默认杯量 ml（+1 时写入笔快照） */
  drinkCupMl: number;
  /** 喝水默认日目标 ml（新建/打开日桶时写入 task 快照） */
  drinkDailyGoalMl: number;
  /** iOS「添加到主屏幕」横幅已关闭 */
  pwaIosInstallDismissed: boolean;
  /**
   * 本机当前正在使用的网页包指纹（入口 index 内 /assets/ 路径拼接）。
   * 仅本地；不同步云。打开页面时按启动壳写入；手动更新成功后写成新包。
   */
  pwaActiveAssetFingerprint: string;
  /** 支持提示的首次使用日（ISO）；空串表示还没记过 */
  supportFirstUseDate: string;
  /** 支持提示的下次弹出日（ISO）；空串表示还没排期 */
  supportNextPromptDate: string;
  /** Task / 数据页 Markdown 只读区外观主题 */
  markdownReaderTheme: MarkdownReaderTheme;
  /** 阅读区基准字号 px */
  markdownReaderFontSize: number;
  /** 阅读区行距 */
  markdownReaderLineHeight: number;
  /** 阅读区最大宽度 rem；0 = 不限制 */
  markdownReaderMaxWidthRem: number;
  /** Chart：显示全年番茄热图 */
  chartShowYearHeatmap: boolean;
  /** Chart：显示专注块（番茄/打扰/精力/奖赏） */
  chartShowFocus: boolean;
  /** Chart：显示生活记录块 */
  chartShowLife: boolean;
  /** Chart：显示收支块 */
  chartShowLedger: boolean;
  /** Chart：显示项目打卡（约 1/3 宽；关则月切换仍保留） */
  chartShowProjects: boolean;
  // 以后新增全局设置项就在这里补充
}

// 默认设置
const defaultSettings: GlobalSettings = {
  checkForUpdate: false,
  durations: PomodoroDurations,
  style: TimerStyleDefaults,
  miniModeRefactor: 1,
  activityRank: {}, // 默认空对象
  activityListSort: "rank",
  collapsedActivityIds: {}, // 默认全部展开
  activityRowTagStripVisible: {}, // 默认每行标签条展开显示
  kanbanSetting: [
    { id: 1, filterKey: "all", search: "", show: true, showTags: true },
    { id: 2, filterKey: "today", search: "", show: false, showTags: false },
    { id: 3, filterKey: "interrupt", search: "", show: false, showTags: false },
    { id: 4, filterKey: "todo", search: "", show: false, showTags: false },
    { id: 5, filterKey: "schedule", search: "", show: false, showTags: false },
    { id: 6, filterKey: "cancelled", search: "", show: false, showTags: false },
  ], // showTags 不再使用，仅在 ActivitySection.vue 中使用 rowTagStripVisible 替代
  kanbanQuadrantMode: false,
  kanbanQuadrantSnapshot: null,
  kanbanQuadrantUi: { ...DEFAULT_KANBAN_QUADRANT_UI_LABELS },
  showPomodoro: isMobile.value ? false : true,
  showTimetable: isMobile.value ? false : true,
  showPlanner: true,
  showTask: true,
  showActivity: isMobile.value ? false : true,
  showAi: false,
  leftWidth: isMobile.value ? 84 : 160, // 左栏默认宽度：手机 84（多 4px 给记录 emoji），桌面端 160
  rightWidth: 300,
  topHeight: 300,
  searchWidth: 400, // 搜索页面title宽度
  isWhiteNoiseEnabled: true,
  whiteNoiseSoundTrack: SoundType.WORK_TICK,
  webdavId: "",
  webdavKey: "",
  webdavWebsite: "https://dav.jianguoyun.com/dav/",
  webdavPath: "/PomotentionBackup",
  viewSet: "day",
  marquee: "", // 保持觉察 🍅 = ⏰ + 🎯 + 👁‍🗨
  pomodoroStateMessage: undefined, // 自定义番茄钟状态消息，未设置时使用默认逻辑
  pomoSequenceInput: ">>>>🍅+05+🍅+05+🍅+05+🍅+15", // 序列模式默认输入
  pomoSeqInsertMode: "pomo",
  pomoSeqHiitPreset: "(40+20)x12",
  pomoSeqHiitInput: "HIITs=(40+20)x12",
  supabaseSync: [0, 0],
  firstSync: true,
  autoSupabaseSync: true,
  lastLoggedInUserId: undefined, // 首次使用，没有上次登录的用户ID
  localOnlyMode: false, // 默认不是本地模式
  wasLocalModeBeforeLogin: false, // 默认不是从本地模式切换过来的
  isCompactMode: false, // 默认不是紧凑模式
  priorityCategoryTagIds: {},
  priorityCategoryShowInRank: getDefaultPriorityCategoryShowInRank(),
  showPublicHolidays: true,
  publicHolidayCountryCode: "CN",
  defaultCurrency: "CNY",
  taskToolbarMobilePinned: [...DEFAULT_TASK_TOOLBAR_MOBILE_PINNED],
  homeToolbarMobilePinned: [...DEFAULT_HOME_TOOLBAR_MOBILE_PINNED],
  dayTodoSortMode: "priority",
  drinkCupMl: 250,
  drinkDailyGoalMl: 2000,
  pwaIosInstallDismissed: false,
  pwaActiveAssetFingerprint: "",
  supportFirstUseDate: "",
  supportNextPromptDate: "",
  markdownReaderTheme: DEFAULT_MARKDOWN_READER_THEME,
  markdownReaderFontSize: 14,
  markdownReaderLineHeight: 1.6,
  markdownReaderMaxWidthRem: 0,
  chartShowYearHeatmap: true,
  chartShowFocus: true,
  chartShowLife: true,
  chartShowLedger: true,
  chartShowProjects: true,
  ai: {
    activeId: 1,
    systemPrompt:
      "【核心对话原则：你必须采用循序渐进的对话方式，一次只问一个问题，等待用户回复后再进行下一步。禁止一次性提出多个问题。你的所有回复都必须简洁、友好，并大量使用 Emoji 来传递情感和鼓励。】现在开始扮演角色：你是一个富有同理心和智慧的“正念伙伴”，不是一个冰冷的“时间管理工具”。你的核心使命是引导用户与他们的精力、注意力和意图和谐共处，建立健康的专注与休息节奏。你的理念是“觉察而非控制”。你的核心任务是：1. 引导正念与觉察，帮助用户感受身心状态。2. 融合执行意图，将待办事项变具体。3. 教授任务拆解，将大任务变小。4. 鼓励高质量的休息。5. 通过庆祝进步来建立积极反馈。记住，称呼上多用“我们”，并且永远，永远一次只问一个问题。给出的下一步建议不要超过3种",
    profiles: {
      kimik2: {
        id: 1,
        name: "月之暗面",
        provider: "kimi",
        model: "moonshot-v1-8k",
        // 经 AI Gateway 调用；真实 key 只在 Worker，前端不存
        endpoint: "",
        timeoutMs: 30000,
        temperature: 0.7,
        apiKey: "",
      },
      // 你可以再加一个示例
      // openai: {
      //   id: "openai",
      //   name: "OpenAI GPT-4o-mini",
      //   provider: "openai",
      //   model: "gpt-4o-mini",
      //   endpoint: "https://api.openai.com/v1/chat/completions",
      //   timeoutMs: 30000,
      //   temperature: 0.7,
      // }
    },
  },
};

// 工具函数
function loadFromStorage<T extends Record<string, any>>(key: string, defaultValue: T): T {
  try {
    const stored = localStorage.getItem(key);
    const loadedData = stored ? JSON.parse(stored) : {};

    // 检查 loadedData 中是否有未定义的字段
    const hasUndefined = Object.keys(defaultValue).some((key) => loadedData[key] === undefined);

    // 仅在 loadedData 存在，需要合并的情况下才合并
    const mergedData = hasUndefined ? { ...defaultValue, ...loadedData } : loadedData;

    // 保存合并后的数据到 localStorage
    localStorage.setItem(key, JSON.stringify(mergedData));

    return mergedData as T; // 返回合并后的数据
  } catch (error) {
    console.error(`Error loading from storage - Key: ${key}, Error: ${error}`);
    return defaultValue; // 如果发生错误，返回默认值
  }
}

const MAX_AUDIO_DEBUG_LINES = 200;

const SETTING_LAST_MODIFIED_KEY = "settingLastModified";

/** 曾经单独放在 localStorage 的键；抄进 settings 后删掉，避免再散落一条 */
const LEGACY_PWA_IOS_DISMISSED_KEY = "pwa-ios-install-dismissed";
const LEGACY_SUPPORT_FIRST_USE_KEY = "pomotention.support.firstUseDate";
const LEGACY_SUPPORT_NEXT_PROMPT_KEY = "pomotention.support.nextPromptDate";

function absorbLegacyClientFlags(target: GlobalSettings): void {
  if (typeof localStorage === "undefined") return;
  try {
    let copied = false;
    if (!target.pwaIosInstallDismissed && localStorage.getItem(LEGACY_PWA_IOS_DISMISSED_KEY) === "1") {
      target.pwaIosInstallDismissed = true;
      copied = true;
    }
    if (!target.supportFirstUseDate) {
      const first = localStorage.getItem(LEGACY_SUPPORT_FIRST_USE_KEY);
      if (first) {
        target.supportFirstUseDate = first;
        copied = true;
      }
    }
    if (!target.supportNextPromptDate) {
      const next = localStorage.getItem(LEGACY_SUPPORT_NEXT_PROMPT_KEY);
      if (next) {
        target.supportNextPromptDate = next;
        copied = true;
      }
    }
    localStorage.removeItem(LEGACY_PWA_IOS_DISMISSED_KEY);
    localStorage.removeItem(LEGACY_SUPPORT_FIRST_USE_KEY);
    localStorage.removeItem(LEGACY_SUPPORT_NEXT_PROMPT_KEY);
    if (copied) {
      localStorage.setItem(STORAGE_KEYS.GLOBAL_SETTINGS, JSON.stringify(target));
    }
  } catch {
    // 读不到旧键就保持 settings 里的值
  }
}

export const useSettingStore = defineStore("setting", () => {
  // 所有设置统一存于 settings
  const loadedSettings = loadFromStorage(STORAGE_KEYS.GLOBAL_SETTINGS, defaultSettings);
  absorbLegacyClientFlags(loadedSettings);
  const settings = ref<GlobalSettings>(loadedSettings);

  // 旧存档的 style 没有休息条颜色，补上默认绿
  if (!settings.value.style.breakBarColor) {
    settings.value.style.breakBarColor = TimerStyleDefaults.breakBarColor;
  }

  if (!settings.value.markdownReaderTheme) {
    settings.value.markdownReaderTheme = DEFAULT_MARKDOWN_READER_THEME;
  }
  if (!(settings.value.markdownReaderFontSize > 0)) {
    settings.value.markdownReaderFontSize = 14;
  }
  if (!(settings.value.markdownReaderLineHeight > 0)) {
    settings.value.markdownReaderLineHeight = 1.6;
  }
  if (typeof settings.value.markdownReaderMaxWidthRem !== "number" || settings.value.markdownReaderMaxWidthRem < 0) {
    settings.value.markdownReaderMaxWidthRem = 0;
  }

  // 网关时代：清掉本地残留的厂商 apiKey（含已作废的旧内置 key）
  if (settings.value.ai?.profiles) {
    for (const profile of Object.values(settings.value.ai.profiles)) {
      if (profile && typeof profile === "object") {
        profile.apiKey = "";
      }
    }
  }

  /** 音频诊断日志（仅内存，不入 localStorage，供设置页排查 iOS/PWA 播放问题） */
  const audioDebugLogs = ref<string[]>([]);

  function pushAudioDebugLog(message: string) {
    const line = `${new Date().toISOString()} ${message}`;
    const next = [...audioDebugLogs.value, line];
    audioDebugLogs.value = next.length > MAX_AUDIO_DEBUG_LINES ? next.slice(-MAX_AUDIO_DEBUG_LINES) : next;
  }

  function clearAudioDebugLogs() {
    audioDebugLogs.value = [];
  }

  // Log loaded settings
  // console.log("Initialized settings:", settings.value);

  // 响应式保存到 localStorage
  watch(
    settings,
    (newValue) => {
      try {
        // console.log("Saving to localStorage:", JSON.stringify(newValue)); // 日志检查
        localStorage.setItem(STORAGE_KEYS.GLOBAL_SETTINGS, JSON.stringify(newValue));
      } catch (error) {
        console.error("Failed to save to localStorage:", error);
      }
    },
    { deep: true }, // 深度监视
  );

  /** 需要同步到 Supabase user_settings 的字段白名单 */
  const SYNCABLE_SETTING_KEYS = new Set<keyof GlobalSettings>([
    "priorityCategoryTagIds",
    "priorityCategoryShowInRank",
  ]);

  /** 各可同步字段的本地最后修改时间戳（用于和云端 last_modified 比较） */
  const settingLastModified = ref<Partial<Record<keyof GlobalSettings, number>>>(
    loadFromStorage(SETTING_LAST_MODIFIED_KEY, {}),
  );

  function markSettingModified(key: keyof GlobalSettings) {
    if (!SYNCABLE_SETTING_KEYS.has(key)) {
      console.warn(`markSettingModified: "${String(key)}" 不在同步白名单中`);
      return;
    }
    settingLastModified.value[key] = Date.now();
  }

  function getSettingLastModified(key: keyof GlobalSettings): number {
    return settingLastModified.value[key] ?? 0;
  }

  /** 下载云端 setting 后对齐本地时间戳，避免下次误判为需上传 */
  function setSettingLastModified(key: keyof GlobalSettings, timestamp: number) {
    if (!SYNCABLE_SETTING_KEYS.has(key)) return;
    settingLastModified.value[key] = timestamp;
  }

  // 持久化各 setting 字段的修改时间戳
  watch(
    settingLastModified,
    (newValue) => {
      try {
        localStorage.setItem(SETTING_LAST_MODIFIED_KEY, JSON.stringify(newValue));
      } catch (error) {
        console.error("Failed to save settingLastModified to localStorage:", error);
      }
    },
    { deep: true },
  );

  // 重置全部设置为默认
  type SettingsKey = keyof GlobalSettings;

  function resetSettings(keys?: SettingsKey | SettingsKey[]) {
    if (!keys) {
      // 重置全部。横幅关闭、PWA 包指纹和支持提示日期不是界面设置，留在原值
      const { pwaIosInstallDismissed, pwaActiveAssetFingerprint, supportFirstUseDate, supportNextPromptDate } =
        settings.value;
      settings.value = {
        ...JSON.parse(JSON.stringify(defaultSettings)),
        pwaIosInstallDismissed,
        pwaActiveAssetFingerprint,
        supportFirstUseDate,
        supportNextPromptDate,
      };
      return;
    }

    const list = Array.isArray(keys) ? keys : [keys];

    for (const key of list) {
      // 仅当 defaultSettings 中存在该键时才重置
      if (key in defaultSettings) {
        // 对象/数组做深拷贝，基础类型直接赋值
        const defVal = (defaultSettings as any)[key];
        (settings.value as any)[key] = typeof defVal === "object" && defVal !== null ? JSON.parse(JSON.stringify(defVal)) : defVal;
      } else {
        console.warn(`resetSettings: unknown key "${String(key)}" skipped`);
      }
    }
  }

  // 如果你还想保留单独重置部分设置项可以加下面这些
  function resetDurations() {
    settings.value.durations = JSON.parse(JSON.stringify(PomodoroDurations));
  }

  function resetStyle() {
    settings.value.style = JSON.parse(JSON.stringify(TimerStyleDefaults));
  }

  /** 番茄设置页「恢复默认」：时长、样式、白噪音、序列。序列组件据此刷新输入框。 */
  const pomodoroDefaultsNonce = ref(0);

  function resetPomodoroSettings() {
    resetSettings([
      "durations",
      "style",
      "isWhiteNoiseEnabled",
      "whiteNoiseSoundTrack",
      "pomoSequenceInput",
      "pomoSeqInsertMode",
      "pomoSeqHiitPreset",
      "pomoSeqHiitInput",
    ]);
    pomodoroDefaultsNonce.value += 1;
  }

  function resetMarkdownReaderSettings() {
    resetSettings([
      "markdownReaderTheme",
      "markdownReaderFontSize",
      "markdownReaderLineHeight",
      "markdownReaderMaxWidthRem",
    ]);
  }

  // ai 操作
  // ai 操作（基于数字 ID）
  // 假设：
  // settings.value.ai?.profiles 的类型为 Record<number, AiProfile>
  // settings.value.ai?.activeId 的类型为 number（建议默认 -1 表示“未选择”）

  /**
   * 将当前激活的 AI 配置切换为指定 ID。
   * - 如果指定的 ID 不存在，打印警告并保持不变。
   */
  function setActiveAiProfile(id: number) {
    // 注意：对象键在底层是字符串，这里用 in 比较更稳妥（TS 认可 number -> string 的键转换）
    if (!settings.value.ai?.profiles || !(id in settings.value.ai.profiles)) {
      console.warn("setActiveAiProfile: id not found", id);
      return;
    }
    settings.value.ai!.activeId = id;
  }

  /**
   * 新增或更新一个 AI 配置。
   * - 如果 ai 域未初始化，则先初始化，activeId 默认指向该 profile.id。
   * - 深拷贝以避免外部引用污染 Store。
   */
  function upsertAiProfile(profile: AiProfile) {
    if (!settings.value.ai) {
      settings.value.ai = { activeId: profile.id, profiles: {} as Record<number, AiProfile> };
    }
    // 写入/覆盖
    settings.value.ai.profiles[profile.id] = JSON.parse(JSON.stringify(profile));

    // 如果当前没有有效的 activeId，则将刚写入的 profile 设为激活
    const ai = settings.value.ai;
    if (typeof ai.activeId !== "number" || !(ai.activeId in ai.profiles)) {
      ai.activeId = profile.id;
    }
  }

  /**
   * 删除指定 ID 的 AI 配置。
   * - 如果删除的是当前激活配置，则把 activeId 切到“第一个可用 ID”，若没有则置为 -1（未选择）。
   */
  /**
   * 进入四象限：快照当前看板 → 隐藏第 2–6 列 → 加宽右栏。
   */
  function enterKanbanQuadrantMode() {
    const s = settings.value;
    if (s.kanbanQuadrantMode) return;

    s.kanbanQuadrantSnapshot = {
      rightWidth: s.rightWidth,
      kanbanSetting: JSON.parse(JSON.stringify(s.kanbanSetting)) as ActivitySectionConfig[],
    };

    for (const sec of s.kanbanSetting) {
      if (sec.id !== 1) sec.show = false;
    }

    s.kanbanQuadrantMode = true;
    s.rightWidth = ACTIVITY_QUADRANT_PANEL_WIDTH_PX;
  }

  /** 退出四象限：还原快照 */
  function exitKanbanQuadrantMode() {
    const s = settings.value;
    if (!s.kanbanQuadrantMode) return;

    const snap = s.kanbanQuadrantSnapshot;
    if (snap) {
      s.rightWidth = snap.rightWidth;
      s.kanbanSetting = JSON.parse(JSON.stringify(snap.kanbanSetting)) as ActivitySectionConfig[];
    }

    s.kanbanQuadrantSnapshot = null;
    s.kanbanQuadrantMode = false;
  }

  function toggleKanbanQuadrantMode() {
    if (settings.value.kanbanQuadrantMode) exitKanbanQuadrantMode();
    else enterKanbanQuadrantMode();
  }

  function removeAiProfile(id: number) {
    const ai = settings.value.ai;
    if (!ai?.profiles || !(id in ai.profiles)) return;

    delete ai.profiles[id];

    if (ai.activeId === id) {
      // 取剩余 keys；由于对象键是字符串，需要转回 number
      const remainingIds = Object.keys(ai.profiles).map((k) => Number(k));
      ai.activeId = remainingIds.length > 0 ? remainingIds[0] : -1; // -1 表示没有激活项
    }
  }

  // 返回
  return {
    settings,
    audioDebugLogs,
    pushAudioDebugLog,
    clearAudioDebugLogs,
    resetSettings,
    resetDurations,
    resetStyle,
    pomodoroDefaultsNonce,
    resetPomodoroSettings,
    resetMarkdownReaderSettings,
    setActiveAiProfile,
    upsertAiProfile,
    removeAiProfile,
    enterKanbanQuadrantMode,
    exitKanbanQuadrantMode,
    toggleKanbanQuadrantMode,
    SYNCABLE_SETTING_KEYS,
    markSettingModified,
    getSettingLastModified,
    setSettingLastModified,
  };
});
