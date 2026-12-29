// unifiedDateService.ts
import { reactive, computed } from "vue";
import { getDayStartTimestamp, getDateKey, addDays } from "@/core/utils";

// 导入项目中的数据类型定义
import type { Ref } from "vue";
import type { Activity } from "@/core/types/Activity";
import type { Schedule } from "@/core/types/Schedule";
import type { Todo } from "@/core/types/Todo";
import { useSettingStore } from "@/stores/useSettingStore";
import { useDataStore } from "@/stores/useDataStore";
import { useDevice } from "@/composables/platform/useDevice";
import { ensureRepeatActivitiesAfterPull } from "@/services/project/ensureRepeatActivities";

const { isMobile } = useDevice();

/**
 * unifiedDateService 的配置选项。
 * 接收外部响应式数据列表和转换函数，以便在内部处理业务逻辑。
 */
interface UnifiedDateServiceOptions {
  activityList: Ref<Activity[]>;
  scheduleList: Ref<Schedule[]>;
  todoList: Ref<Todo[]>;
}

interface DateRange {
  start: number; // 当日含零点
  end: number; // 不含零点，代表下一个区间的开始
} // end exclusive

export function unifiedDateService({ activityList, scheduleList, todoList }: UnifiedDateServiceOptions) {
  const settingStore = useSettingStore();
  const dataStore = useDataStore();
  // --- 1. 核心状态 ---
  const dateState = reactive({
    app: getDayStartTimestamp(), // 当前基准日期（零点）
    system: getDayStartTimestamp(), // 设备当天零点
  });

  // --- 2. 工具函数（使用可配置 weekStartsOn） ---
  const getStartOfWeek = (ts: number) => {
    const weekStartsOn = 1;
    const d = new Date(getDayStartTimestamp(ts));
    const jsDay = d.getDay(); // 0~6, 周日=0
    // 将 jsDay 映射到从 weekStartsOn 开始的偏移
    // 计算从 d 回退多少天到一周的起始日
    const offset = (jsDay - weekStartsOn + 7) % 7;
    return addDays(d.getTime(), -offset);
  };

  const getStartOfNextWeek = (ts: number) => addDays(getStartOfWeek(ts), 7);

  const getStartOfMonth = (ts: number) => {
    const d = new Date(ts);
    const m0 = new Date(d.getFullYear(), d.getMonth(), 1);
    m0.setHours(0, 0, 0, 0);
    return m0.getTime();
  };
  const getStartOfNextMonth = (ts: number) => {
    const d = new Date(getStartOfMonth(ts));
    const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    next.setHours(0, 0, 0, 0);
    return next.getTime();
  };

  const getStartOfYear = (ts: number) => {
    const d = new Date(ts);
    const y0 = new Date(d.getFullYear(), 0, 1);
    y0.setHours(0, 0, 0, 0);
    return y0.getTime();
  };

  const getStartOfNextYear = (ts: number) => {
    const d = new Date(getStartOfYear(ts));
    const next = new Date(d.getFullYear() + 1, 0, 1);
    next.setHours(0, 0, 0, 0);
    return next.getTime();
  };

  // ISO week 信息
  const getISOWeekInfo = (ts: number) => {
    const d = new Date(ts);
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = (date.getUTCDay() + 6) % 7; // 周一=0
    date.setUTCDate(date.getUTCDate() - dayNum + 3); // 移到周四
    const isoYear = date.getUTCFullYear();
    const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
    const weekNumber = 1 + Math.round(((+date - +firstThursday) / 86400000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
    return { isoYear, weekNumber };
  };

  const getWeekKey = (ts: number) => {
    const start = getStartOfWeek(ts);
    const { isoYear, weekNumber } = getISOWeekInfo(start);
    return `${isoYear}-W${String(weekNumber).padStart(2, "0")}`;
  };

  const getMonthKey = (ts: number) => {
    const start = getStartOfMonth(ts);
    const d = new Date(start);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };

  // --- 3. 派生状态 ---
  const appDateKey = computed(() => getDateKey(dateState.app));

  // 04/09 Mon
  const displayDateInfo = computed(() => {
    const date = new Date(dateState.app);
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    const weekDay = date.toLocaleDateString("en-US", { weekday: "short" });
    // const weekDayShort = weekDay.slice(0, 1);

    return isMobile.value ? `${mm}-${dd}` : `${mm}-${dd} ${weekDay}`;
  });

  const weekStartTs = computed(() => getStartOfWeek(dateState.app));
  const weekKey = computed(() => getWeekKey(dateState.app));

  // Week10
  const displayWeekInfo = computed(() => {
    // const start = new Date(weekStartTs.value);
    const { weekNumber } = getISOWeekInfo(weekStartTs.value);
    // const monthName = start.toLocaleString("en-US", { month: "long" }); // August
    return isMobile.value ? `W${weekNumber}\u00A0` : `Week ${weekNumber}`;
  });

  const monthStartTs = computed(() => getStartOfMonth(dateState.app));
  const monthKey = computed(() => getMonthKey(dateState.app));
  // Aug（手机 short + 不换行空格，避免与🍅贴死；桌面 long）
  const displayMonthInfo = computed(() => {
    const d = new Date(monthStartTs.value);
    const monthName = d.toLocaleString("en-US", { month: isMobile.value ? "short" : "long" });
    return isMobile.value ? `${monthName}\u00A0` : monthName;
  });

  const yearStartTs = computed(() => getStartOfYear(dateState.app));
  const yearKey = computed(() => {
    const d = new Date(yearStartTs.value);
    return String(d.getFullYear());
  });

  // 2026
  const displayYearInfo = computed(() => {
    const d = new Date(yearStartTs.value);
    return String(d.getFullYear());
  });

  // --- 3.1 可见范围（新） ---

  // 半开区间 [start, end)
  const visibleRange = computed<DateRange>(() => {
    const app = dateState.app;
    const curView = settingStore.settings.viewSet;
    if (curView === "day") {
      const start = getDayStartTimestamp(app);
      const end = addDays(start, 1);
      return { start, end };
    }
    if (curView === "week") {
      const start = getStartOfWeek(app);
      const end = getStartOfNextWeek(app);
      return { start, end };
    }
    if (curView === "year") {
      const start = getStartOfYear(app);
      const end = getStartOfNextYear(app);
      return { start, end };
    }

    // month：严格自然月
    const mStart = getStartOfMonth(app);
    const mEnd = getStartOfNextMonth(app);
    return { start: mStart, end: mEnd };

    // 方案B：若需要“按周填满月网格”，可改为：
    // const gridStart = getStartOfWeek(getStartOfMonth(app));
    // const gridEnd = getStartOfWeek(getStartOfNextMonth(app)); // 或 getStartOfNextWeek(endOfMonth)
    // return { start: gridStart, end: gridEnd };
  });

  // 系统日期与视图关系（命名更清晰）
  const currentDate = computed(() => dateState.system);
  const isViewDateToday = computed(() => dateState.app === dateState.system);
  const isViewDateYesterday = computed(() => dateState.app < dateState.system);
  const isViewDateTomorrow = computed(() => dateState.app > dateState.system);

  // --- 4. 跨天业务逻辑 ---
  const processTodoForNewDay = () => {
    const now = Date.now();
    todoList.value.forEach((todo) => {
      if (todo.status === "ongoing") {
        todo.status = "delayed";
        todo.synced = false;
        todo.lastModified = now;
        const activity = activityList.value.find((a) => a.id === todo.activityId);
        if (activity) {
          activity.status = "delayed";
          activity.synced = false;
          activity.lastModified = now;
        }
      }
    });
  };

  const processActivityForNewDay = () => {
    const todayKey = getDateKey(dateState.system);
    const now = Date.now();
    activityList.value.forEach((activity) => {
      if (activity.class === "S" && activity.dueRange && activity.dueRange[0]) {
        const activityKey = getDateKey(activity.dueRange[0]);
        if (activityKey === todayKey && !scheduleList.value.some((s) => s.activityId === activity.id)) {
          activity.status = "ongoing";
          activity.synced = false;
          activity.lastModified = now;
        }
      }
    });
  };

  /** 跨天：持久化本地变更并触发全量同步（动态 import 避免与 sync 链循环依赖） */
  const persistAndSyncAfterCrossDay = () => {
    dataStore.saveAllDebounced();
    void import("@/core/utils/autoSync").then((m) => m.autoSyncDebounced());
  };

  // --- 5. 导航（仅视图感知版本） ---
  const navigateByView = (type: "prev" | "next" | "today"): number => {
    const curView = settingStore.settings.viewSet;

    if (type === "today") {
      systemDateSync();
      const base = dateState.system;
      dateState.app =
        curView === "day"
          ? base
          : curView === "week"
            ? getStartOfWeek(base)
            : curView === "year"
              ? getStartOfYear(base)
              : getStartOfMonth(base);
      return dateState.app;
    }

    if (curView === "day") {
      dateState.app = addDays(getDayStartTimestamp(dateState.app), type === "prev" ? -1 : 1);
      return dateState.app;
    }

    if (curView === "week") {
      const start = getStartOfWeek(dateState.app);
      const step = type === "prev" ? -7 : 7;
      dateState.app = addDays(start, step);
      return dateState.app;
    }

    if (curView === "year") {
      const appTs = getDayStartTimestamp(dateState.app);
      const d = new Date(appTs);
      const currentYear = d.getFullYear();
      const prevYear = type === "prev";
      const targetYear = prevYear ? currentYear - 1 : currentYear + 1;
      const targetTs = getDayStartTimestamp(new Date(targetYear, 0, 1));
      dateState.app = targetTs;
      return dateState.app;
    }

    // month
    const start = new Date(getStartOfMonth(dateState.app));
    const m = start.getMonth();
    const y = start.getFullYear();
    const next = type === "next";
    const target = new Date(y, m + (next ? 1 : -1), 1);
    target.setHours(0, 0, 0, 0);
    dateState.app = target.getTime();
    return dateState.app;
  };

  // 跳到某个日期，并按当前视图锚定到起点
  const navigateTo = (date: Date | number): number => {
    const target = getDayStartTimestamp(date);
    const curView = settingStore.settings.viewSet;
    dateState.app =
      curView === "day"
        ? target
        : curView === "week"
          ? getStartOfWeek(target)
          : curView === "year"
            ? getStartOfYear(target)
            : getStartOfMonth(target);

    dataStore.setSelectedDate(target);
    return target;
  };

  // --- 6. 系统日期监听 ---
  const systemDateSync = (): boolean => {
    const newSystemTimestamp = getDayStartTimestamp();
    if (dateState.system === newSystemTimestamp) return false;

    dateState.system = newSystemTimestamp;
    processTodoForNewDay();
    processActivityForNewDay();
    // 跨天状态先落盘；已登录则先拉云端再补条，避免他端已有当日实例时本地空表误补
    dataStore.saveAllDebounced();
    void ensureRepeatActivitiesAfterPull()
      .catch((e) => console.warn("[cross-day] 周期补条失败:", e))
      .finally(() => persistAndSyncAfterCrossDay());
    return true;
  };

  let dateWatcherAttached = false;

  /** 页签重新可见时校准（hidden→visible） */
  const onVisibilityForDate = () => {
    if (document.visibilityState === "visible") systemDateSync();
  };

  /**
   * 全局跨天检测：窗口重新获得焦点、页签回到前台、BFCache 恢复、以及页面内任意点击。
   * 休眠唤醒后若窗口一直视为已聚焦，仅 window focus 不会触发，pointerdown 可兜底。
   */
  const setupSystemDateWatcher = () => {
    if (dateWatcherAttached) return;
    dateWatcherAttached = true;

    document.addEventListener("visibilitychange", onVisibilityForDate);
    window.addEventListener("focus", systemDateSync);
    window.addEventListener("pageshow", systemDateSync);
    window.addEventListener("pointerdown", systemDateSync, { capture: true, passive: true });
  };

  const cleanupSystemDateWatcher = () => {
    if (!dateWatcherAttached) return;
    dateWatcherAttached = false;

    document.removeEventListener("visibilitychange", onVisibilityForDate);
    window.removeEventListener("focus", systemDateSync);
    window.removeEventListener("pageshow", systemDateSync);
    window.removeEventListener("pointerdown", systemDateSync, { capture: true });
  };

  const setAppDate = (timestamp: number) => {
    const dayStart = getDayStartTimestamp(new Date(timestamp));
    dateState.app = dayStart;
  };

  // 将 appDateTimestamp 的年月日和给定时间戳的时分秒拼接
  const combineDateAndTime = (dateTimestamp: number, timeTimestamp: number): number => {
    const date = new Date(dateTimestamp);
    const time = new Date(timeTimestamp);

    const result = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      time.getHours(),
      time.getMinutes(),
      time.getSeconds(),
      time.getMilliseconds(),
    );

    return result.getTime();
  };

  // --- 7. 暴露接口 ---
  return {
    // 状态
    appDateTimestamp: computed(() => dateState.app),
    appDateKey,
    visibleRange, // {start, end} 半开区间
    currentDate,

    // 日/周/月信息
    displayDateInfo,
    weekStartTs,
    weekKey,
    displayWeekInfo,
    monthStartTs,
    monthKey,
    displayMonthInfo,
    yearStartTs,
    yearKey,
    displayYearInfo,

    // 关系判断
    isViewDateToday,
    isViewDateTomorrow,
    isViewDateYesterday,
    systemDateSync,
    setupSystemDateWatcher,
    cleanupSystemDateWatcher,
    // 导航
    navigateByView, // prev/next/today
    navigateTo, // 跳转日期并按当前视图锚定
    setAppDate,
    // 工具函数
    combineDateAndTime, // 将日期时间戳的年月日和另一个时间戳的时分秒拼接
  };
}
