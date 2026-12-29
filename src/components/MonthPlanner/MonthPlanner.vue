<!-- // src//MonthPlanner.vue -->
<template>
  <div class="month-planner">
    <div class="month-header">
      <n-card v-for="dayName in dayNames" :key="dayName" class="header-card">
        {{ dayName }}
      </n-card>
    </div>
    <div ref="gridRef" class="grid">
      <div v-for="(day, idx) in days" :key="idx" class="day-col">
        <n-card
          size="small"
          class="day-card"
          :class="[
            { 'day-card--selected': selectedDate === day.startTs },
            { 'day-card--other-month': !day.isCurrentMonth },
            { 'day-card--stats': props.showStatsOnly && !props.lifeView },
            { 'day-card--life-view': props.lifeView },
          ]"
          :style="getDayCardStyle(day)"
          @click="() => handleDayCardClick(day)"
        >
          <!-- 节名在左上角；日期徽章保持右上 -->
          <div class="month-day-top" :class="{ 'month-day-top--badge-only': !day.holiday }">
            <div
              v-if="day.holiday"
              class="month-holiday-left"
              :class="'month-holiday-left--' + day.holiday.kind"
              @click.stop="() => handleDayCardClick(day)"
            >
              {{ isMobile ? day.holiday.label.slice(0, 2) : day.holiday.label }}
            </div>
            <div
              class="date-badge"
              :class="{
                today: day.isToday,
                'date-badge--stats': props.showStatsOnly && !props.lifeView && day.isCurrentMonth,
              }"
              @click.stop="() => onDateBadgeMouseClick(day.startTs)"
              @dblclick.stop="() => onDateBadgeDblClick(day.startTs)"
              @touchstart.stop.passive="onMonthBadgeTouchStart"
              @touchend.stop="() => onMonthBadgeTouchEnd(day.startTs)"
              @touchcancel.stop.passive="onMonthBadgeTouchCancel"
              :style="getBadgeStyle(day)"
            >
              {{ formatDay(day.startTs) }}
            </div>
          </div>
          <div
            class="items"
            :class="{
              'items--life-bars': props.lifeView && day.isCurrentMonth,
              'items--stats': props.showStatsOnly && !props.lifeView && day.isCurrentMonth,
              'items--list': isDayItemList(day),
            }"
          >
            <template v-if="props.lifeView && day.isCurrentMonth">
              <MonthLifeBars :bars="day.lifeBars" :focus-kind="lifeBarFocus" @select-kind="onLifeBarSelectKind" />
            </template>
            <template v-else-if="props.showStatsOnly && day.isCurrentMonth">
              <div v-if="isMobile" class="day-stat--compact">
                <span>🍅{{ day.sumRealPomo }}</span>
                <span>{{ formatWorkHoursCompact(day.sumWorkMs) }}</span>
              </div>
              <div v-else class="day-stat--full">
                <span>🍅 x {{ day.sumRealPomo }} | {{ formatWorkHours(day.sumWorkMs) }}</span>
              </div>
            </template>
            <template v-else>
              <div
                v-for="item in day.items"
                :key="item.key"
                class="item"
                :class="[{ 'item--selected': selectedRowId === item.id }]"
                @click.stop="() => handleItemSelect(item.id, item.ts, item.activityId, item.taskId)"
              >
                <TagRenderer
                  :tag-ids="normalizeTagIds(item.tagIds)"
                  :isCloseable="false"
                  size="tiny"
                  :displayLength="Number(1)"
                  :showIdx="Number(1)"
                  class="tag"
                />
                <span v-if="item.activityDueRange?.[0]" class="schedule-time">
                  {{ timestampToTimeString(item.activityDueRange?.[0]) }}
                </span>
                <span class="title" :title="item.title" :class="[{ 'activity--selected': activeId === item.activityId }]">
                  {{ item.title }}
                </span>
              </div>
            </template>
          </div>
          <!-- 列表格右下角：当天实际行数 -->
          <div v-if="isDayItemList(day) && day.items.length" class="more">{{ day.items.length }}</div>
        </n-card>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, inject, ref } from "vue";
import { NCard } from "naive-ui";
import type { Todo } from "@/core/types/Todo";
import type { Schedule } from "@/core/types/Schedule";
import TagRenderer from "../TagSystem/TagRenderer.vue";
import MonthLifeBars from "./MonthLifeBars.vue";
import { timestampToTimeString } from "@/core/utils";
import { useDataStore } from "@/stores/useDataStore";
import { storeToRefs } from "pinia";
import { useDevice } from "@/composables/platform/useDevice";
import { createTouchScheduledSingleAndDouble } from "@/composables/platform/useTouchScheduledSingleAndDouble";
import { useSettingStore } from "@/stores/useSettingStore";
import { countCompletedPomos } from "@/services/timer/realPomoState";
import { calcTodoWorkMs, formatWorkHours, formatWorkHoursCompact } from "@/services/planner/pomoWorkStats";
import { getDateKey } from "@/core/utils";
import type { HolidayDisplay } from "@/services/planner/publicHolidays";
import { plannerHolidayMapKey } from "@/composables/planner/usePublicHolidays";
import { getPomoBadgeBgColor, getPomoColor, getStatsPomoBgColorHEX, mapPomoCountToColorRatio } from "@/core/utils/weekDays";
import { getLifeRecordKind, parseLifeRecordPlaceholder, type LifeRecordKind } from "@/core/lifeRecord";
import { resolveActivityTitle } from "@/services/activity/resolveActivityTitle";
import type { LifeRecord } from "@/core/types/Task";
import {
  activityBarScaleMs,
  clipDaySpans,
  mergeLifeRecordsById,
  eatEventsChronological,
  EMPTY_MONTH_LIFE_BARS,
  longestSleepStartOnDay,
  sleepSpansOnStartDay,
  MONTH_EAT_BAR_MIN,
  toMonthLifeBarView,
} from "@/services/lifeRecord/monthLifeBars";

const settingStore = useSettingStore();
const { isMobile } = useDevice();
/** 月生活 bar：单击一类只看这类，再点同一类取消 */
const lifeBarFocus = ref<LifeRecordKind | null>(null);
function onLifeBarSelectKind(kind: LifeRecordKind) {
  lifeBarFocus.value = lifeBarFocus.value === kind ? null : kind;
}

/** 统计格 icon：可点开切日并选中对应生活记录 */
type LifeIconRef = { activityId: number; taskId: number };
type LifeByKind = Partial<Record<LifeRecordKind, LifeIconRef>>;

type DrinkDayStat = { goalMl: number };

const emit = defineEmits<{
  "date-select": [timestamp: number];
  "date-select-day-view": [timestamp: number];
  "item-change": [id: number, activityId?: number, taskId?: number];
  "open-day-sheet": [dayStart: number];
}>();

const props = withDefaults(
  defineProps<{
    showStatsOnly?: boolean;
    /** 生活可视化开着：大格子点击进整合 sheet */
    lifeView?: boolean;
  }>(),
  { showStatsOnly: false, lifeView: false },
);

const dayNames = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

type UnifiedItem = {
  key: string;
  id: number;
  ts: number; // 用于分桶与排序的时间戳（毫秒）
  type: "todo" | "schedule";
  title: string;
  priority?: number;
  // 可选携带的原字段，便于后续交互扩展
  activityId?: number;
  activityTitle?: string;
  projectName?: string;
  taskId?: number;
  estPomo?: number[];
  realPomo?: number[];
  status?: "" | "delayed" | "ongoing" | "cancelled" | "done" | "suspended";
  pomoType?: "🍅" | "🍇" | "🍒";
  dueDate?: number;
  doneTime?: number;
  startTime?: number;
  interruption?: "I" | "E";

  // schedule 专属
  activityDueRange?: [number | null, string];
  tagIds?: number[];
};

const dataStore = useDataStore();
const {
  activeId,
  selectedRowId,
  todosForCurrentViewWithTags,
  schedulesForCurrentViewWithTags,
  selectedDate,
  taskList,
  activityById,
  taskById,
  taskByActivityId,
} = storeToRefs(dataStore);
const dateService = dataStore.dateService;

const holidayMap = inject(plannerHolidayMapKey, ref<Record<string, HolidayDisplay>>({}));
function holidayForTs(ts: number): HolidayDisplay | null {
  return holidayMap.value[getDateKey(ts)] ?? null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 本月统计/生活条以外的格子走条目列表（含邻月） */
function isDayItemList(day: { isCurrentMonth: boolean }) {
  if (props.lifeView && day.isCurrentMonth) return false;
  if (props.showStatsOnly && day.isCurrentMonth) return false;
  return true;
}

const days = computed(() => {
  // 获取月份信息
  const monthStart = startOfMonth(dateService.monthStartTs);
  const monthEnd = endOfMonth(dateService.monthStartTs);
  const calendarStart = startOfWeek(monthStart); // 月视图显示完整周
  const calendarEnd = endOfWeek(monthEnd);
  // 计算日历天数
  const totalDays = Math.ceil((calendarEnd - calendarStart) / DAY_MS);

  // 生活记录不在 todosForCurrentView* 里，按标题日键扫 task（统计格 icon 用）
  const lifeByDay = new Map<number, LifeByKind>();
  for (const task of taskList.value) {
    if (task.deleted) continue;
    const activity = activityById.value.get(task.sourceId);
    const parsed = parseLifeRecordPlaceholder(resolveActivityTitle(activity, task.activityTitle));
    const kind = parsed?.kind ?? getLifeRecordKind(activity);
    if (!kind) continue;
    const dayStart = parsed?.dayStart ?? startOfDay(task.sourceId);
    // 含日历首日前一天：跨夜睡眠可截进格
    if (dayStart < calendarStart - DAY_MS || dayStart > calendarEnd) continue;
    let byKind = lifeByDay.get(dayStart);
    if (!byKind) {
      byKind = {};
      lifeByDay.set(dayStart, byKind);
    }
    // 同日同 kind 已有则保留首条
    if (byKind[kind]) continue;
    byKind[kind] = {
      activityId: task.sourceId,
      taskId: task.id,
    };
  }

  // 将 Todo 映射到统一结构
  const todoItems: UnifiedItem[] = (todosForCurrentViewWithTags.value || [])
    .map((t) => {
      const ts = pickTodoTs(t);
      if (ts == null) return null;
      return {
        key: `todo-${t.id}`,
        id: t.id,
        ts,
        type: "todo",
        title: t.activityTitle || "-",
        activityId: t.activityId,
        activityTitle: t.activityTitle,
        projectName: t.projectName,
        taskId: t.taskId,
        estPomo: t.estPomo,
        realPomo: t.realPomo,
        status: t.status,
        priority: t.priority,
        pomoType: t.pomoType,
        dueDate: t.dueDate,
        doneTime: t.doneTime,
        startTime: t.startTime,
        interruption: t.interruption,
        tagIds: t.tagIds,
      } as UnifiedItem;
    })
    .filter((x): x is UnifiedItem => !!x);
  // 将 Schedule 映射到统一结构
  const scheduleItems: UnifiedItem[] = (schedulesForCurrentViewWithTags.value || [])
    .map((s) => {
      const ts = pickScheduleTs(s);
      if (ts == null) return null;
      return {
        key: `schedule-${s.id}`,
        id: s.id,
        ts,
        type: "schedule",
        title: s.activityTitle || "-",
        activityId: s.activityId,
        activityTitle: s.activityTitle,
        projectName: s.projectName,
        taskId: s.taskId,
        status: s.status,
        location: s.location as any,
        doneTime: s.doneTime,
        isUntaetigkeit: s.isUntaetigkeit as any,
        interruption: s.interruption,
        activityDueRange: s.activityDueRange,
        tagIds: s.tagIds,
      } as UnifiedItem;
    })
    .filter((x): x is UnifiedItem => !!x);
  const merged = [...scheduleItems, ...todoItems];
  // 分桶到各天
  const buckets: UnifiedItem[][] = Array.from({ length: totalDays }, () => []);
  for (const item of merged) {
    const dayIndex = Math.floor((item.ts - calendarStart) / DAY_MS);
    if (dayIndex >= 0 && dayIndex < totalDays) {
      buckets[dayIndex].push(item);
    }
  }
  // 构建日历天数数据
  const today = startOfDay(Date.now());
  const currentMonth = new Date(dateService.monthStartTs).getMonth();

  const result = Array.from({ length: totalDays }, (_, idx) => {
    const dayTs = calendarStart + idx * DAY_MS;
    const dayDate = new Date(dayTs);
    const bucket = buckets[idx];

    const schedules = bucket.filter((i) => i.type === "schedule");
    const todos = bucket.filter((i) => i.type === "todo");

    const prioritizedTodos = todos
      .filter((i) => (i.priority ?? 0) > 0)
      .slice()
      .sort((a, b) => {
        const pa = a.priority ?? 0;
        const pb = b.priority ?? 0;
        if (pa === pb) return a.ts - b.ts;
        return pa - pb;
      });

    const otherTodos = todos
      .filter((i) => (i.priority ?? 0) <= 0)
      .slice()
      .sort((a, b) => a.ts - b.ts);

    const sorted = [...schedules.slice().sort((a, b) => a.ts - b.ts), ...prioritizedTodos, ...otherTodos];

    // 聚合当日 realPomo - 使用 countCompletedPomos 统一统计（支持 -1 作废）
    const sumRealPomo = bucket
      .filter((i) => i.type === "todo" && i.pomoType === "🍅")
      .reduce((sum, item) => {
        return sum + countCompletedPomos(item as unknown as Todo);
      }, 0);

    const sumRealGrape = bucket
      .filter((i) => i.type === "todo" && i.pomoType === "🍇")
      .reduce((sum, item) => {
        const arr = item.realPomo;
        if (!Array.isArray(arr) || arr.length === 0) return sum;
        const itemSum = arr.reduce((s, n) => s + (Number(n) || 0), 0);
        return sum + itemSum;
      }, 0);

    const sumWorkMs = bucket.filter((i) => i.type === "todo").reduce((sum, item) => sum + calcTodoWorkMs(item as unknown as Todo), 0);

    const ratio = mapPomoCountToColorRatio(sumRealPomo);

    const drinkRef = lifeByDay.get(dayTs)?.drink;
    const drinkTask = drinkRef
      ? ((drinkRef.taskId != null ? taskById.value.get(drinkRef.taskId) : undefined) ?? taskByActivityId.value.get(drinkRef.activityId))
      : undefined;
    const drinkStat: DrinkDayStat = {
      goalMl: drinkTask?.drinkGoalMl ?? settingStore.settings.drinkDailyGoalMl,
    };

    return {
      index: idx,
      startTs: dayTs,
      endTs: dayTs + DAY_MS,
      items: sorted,
      isCurrentMonth: dayDate.getMonth() === currentMonth,
      isToday: dayTs === today,
      sumRealPomo,
      sumRealGrape,
      sumWorkMs,
      pomoRatio: ratio,
      holiday: holidayForTs(dayTs),
      drinkStat,
      lifeBars: EMPTY_MONTH_LIFE_BARS,
    };
  });

  if (!props.lifeView) return result;

  const recordsOf = (kind: LifeRecordKind, dayTs: number): LifeRecord[] => {
    const ref = lifeByDay.get(dayTs)?.[kind];
    if (!ref) return [];
    const task = (ref.taskId != null ? taskById.value.get(ref.taskId) : undefined) ?? taskByActivityId.value.get(ref.activityId);
    return task?.lifeRecords ?? [];
  };

  const now = Date.now();
  const lifeRaws = result.map((d) => {
    if (!d.isCurrentMonth) return null;
    const eatEvents = eatEventsChronological(recordsOf("eat", d.startTs));
    const sleepNearby = mergeLifeRecordsById(
      recordsOf("sleep", d.startTs - DAY_MS),
      recordsOf("sleep", d.startTs),
      recordsOf("sleep", d.startTs + DAY_MS),
    );
    const sleepSpans = sleepSpansOnStartDay(sleepNearby, d.startTs, d.endTs, now);
    const sleepBedStartAt = longestSleepStartOnDay(sleepNearby, d.startTs, d.endTs, now);
    const actSpans = clipDaySpans(recordsOf("toilet", d.startTs), d.startTs, d.endTs, now);
    const cupFallback = settingStore.settings.drinkCupMl;
    const drinkAmounts = recordsOf("drink", d.startTs).map((r) => {
      const n = Number(r.amountMl);
      return n > 0 ? n : cupFallback;
    });
    return {
      drinkAmounts,
      drinkGoalMl: d.drinkStat.goalMl,
      sleepSpans,
      sleepBedStartAt,
      eatEvents,
      activitySpans: actSpans,
    };
  });
  let eatScale = MONTH_EAT_BAR_MIN;
  let maxActivityMs = 0;
  for (const raw of lifeRaws) {
    if (!raw) continue;
    eatScale = Math.max(eatScale, raw.eatEvents.length);
    const actMs = raw.activitySpans.reduce((sum, s) => sum + s.ms, 0);
    maxActivityMs = Math.max(maxActivityMs, actMs);
  }
  const activityScale = activityBarScaleMs(maxActivityMs);
  return result.map((d, i) => {
    const raw = lifeRaws[i];
    return {
      ...d,
      lifeBars: raw ? toMonthLifeBarView({ ...raw, eatScale, activityScale }) : EMPTY_MONTH_LIFE_BARS,
    };
  });
});

function normalizeTagIds(ids?: number[] | null): number[] {
  return Array.isArray(ids) && ids.length > 0 ? ids : [0];
}

function pickTodoTs(t: Todo): number | null {
  return t.id ?? t.dueDate ?? t.startTime ?? null;
}

function pickScheduleTs(s: Schedule): number | null {
  const startTs = s.activityDueRange?.[0];
  return startTs ?? s.id ?? null;
}

function startOfDay(ts: number) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
function startOfMonth(ts: number) {
  const d = new Date(ts);
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function endOfMonth(ts: number) {
  const d = new Date(ts);
  d.setMonth(d.getMonth() + 1, 0); // 下个月的第0天 = 当月最后一天
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}
function startOfWeek(ts: number) {
  const d = new Date(ts);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // 周一为一周开始
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function endOfWeek(ts: number) {
  const d = new Date(ts);
  const day = d.getDay();
  const diff = day === 0 ? 0 : 7 - day; // 周日为一周结束
  d.setDate(d.getDate() + diff);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

function formatDay(ts: number) {
  const d = new Date(ts);
  return d.getDate().toString();
}

// 处理日期选择
const handleDateSelect = (day: number) => {
  emit("date-select", day);
};

const handleDateSelectDayView = (day: number) => {
  emit("date-select-day-view", day);
};

/** 可视化：只有日期 badge 进 sheet */
function onDateBadgeClick(ts: number) {
  if (props.lifeView) {
    emit("date-select", ts);
    emit("open-day-sheet", ts);
    return;
  }
  handleDateSelectDayView(ts);
}

/** 与 MainLayout 退出按钮一致：220ms 区分单击 / 双击 */
const BADGE_CLICK_DELAY_MS = 220;
let badgeClickTimer: ReturnType<typeof setTimeout> | null = null;

function clearBadgeClickTimer() {
  if (badgeClickTimer) {
    clearTimeout(badgeClickTimer);
    badgeClickTimer = null;
  }
}

function onDateBadgeMouseClick(ts: number) {
  if (isMobile.value) return;
  if (!props.lifeView) {
    handleDateSelectDayView(ts);
    return;
  }
  clearBadgeClickTimer();
  badgeClickTimer = setTimeout(() => {
    badgeClickTimer = null;
    onDateBadgeClick(ts);
  }, BADGE_CLICK_DELAY_MS);
}

function onDateBadgeDblClick(ts: number) {
  if (isMobile.value) return;
  clearBadgeClickTimer();
  handleDateSelectDayView(ts);
}

const monthBadgeTouch = createTouchScheduledSingleAndDouble(
  (ts) => {
    if (props.lifeView) {
      onDateBadgeClick(ts);
      return;
    }
    handleDateSelect(ts);
  },
  (ts) => handleDateSelectDayView(ts),
);

function onMonthBadgeTouchStart(e: TouchEvent) {
  if (!isMobile.value) return;
  monthBadgeTouch.touchStart(e);
}

function onMonthBadgeTouchEnd(dayStartTs: number) {
  if (!isMobile.value) return;
  monthBadgeTouch.touchEnd(dayStartTs);
}

function onMonthBadgeTouchCancel() {
  if (!isMobile.value) return;
  monthBadgeTouch.touchCancel();
}

const handleItemSelect = (id: number, _ts: number, activityId?: number, taskId?: number) => {
  emit("item-change", id, activityId, taskId);
};

type MonthDayRow = { startTs: number; pomoRatio: number; isCurrentMonth: boolean; drinkStat: DrinkDayStat };

/** 喝水皮肤：切日；有喝水行则打开日明细 Task（不快记） */
function handleDayCardClick(day: MonthDayRow) {
  if (props.lifeView) {
    emit("date-select", day.startTs);
    return;
  }
  handleDateSelect(day.startTs);
}

function getDayCardStyle(day: MonthDayRow): { backgroundColor: string } | undefined {
  // 生活可视化用竖 bar，不再铺整格纯色底
  if (props.lifeView) return undefined;
  if (!props.showStatsOnly || !day.isCurrentMonth) return undefined;
  return { backgroundColor: getStatsPomoBgColorHEX(day.pomoRatio) };
}

function getBadgeStyle(day: MonthDayRow): Record<string, string> {
  if (props.showStatsOnly && !props.lifeView) {
    if (!day.isCurrentMonth) return {};
    return {
      "--badge-pomo-color": getPomoColor(day.pomoRatio),
      "--badge-bg-color": getStatsBadgeBgColor(day.pomoRatio),
    };
  }
  // 普通月视图 / 喝水皮肤：同一套番茄灰红 badge
  return { color: getPomoColor(day.pomoRatio), backgroundColor: getPomoBadgeBgColor(day.pomoRatio) };
}

/** 统计模式 badge 底：低番茄灰底，高番茄过渡到白 */
function getStatsBadgeBgColor(ratio: number): string {
  const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
  const r = clamp(ratio);
  const from = { r: 0xef, g: 0xef, b: 0xef };
  const to = { r: 0xff, g: 0xff, b: 0xff };
  const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
  const hex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${hex(lerp(from.r, to.r, r))}${hex(lerp(from.g, to.g, r))}${hex(lerp(from.b, to.b, r))}`;
}
</script>
<style scoped>
.month-planner {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.month-header {
  display: grid;
  flex: 1 1 auto;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-auto-rows: minmax(105px, 1fr);
  text-align: center;
  height: 22px;
  max-height: 22px;
  gap: 2px;
}
.header-card {
  min-width: 0;
  overflow: hidden;
  height: 22px;
}
.header-card :deep(.n-card__content) {
  font-size: 14px;
  color: var(--color-text-primary);
  font-weight: 600;
  height: 20px;
  white-space: nowrap;
  padding: 0 !important;
  overflow: hidden;
}
.grid {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr)); /* 7列（一周7天） */
  grid-auto-rows: minmax(105px, 1fr);
  gap: 2px;
}

.day-col {
  min-width: 0;
  min-height: 0;
  height: 100%;
}

.day-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative; /* 为绝对定位的日期徽章提供定位基准 */
  overflow: hidden;
}
.day-card :deep(.n-card__content) {
  /* 格子内统一留白，避免条目贴边被裁 */
  --day-pad: 4px;
  padding: var(--day-pad);
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  position: relative;
  box-sizing: border-box;
  overflow: hidden;
}

.day-card--selected {
  border-color: var(--primary-color, #409eff) !important;
  box-shadow: 0 2px 8px rgba(64, 158, 255, 0.3);
}

/* 日期徽章：与左上角节名同一行，靠右 */
.date-badge {
  position: relative;
  top: auto;
  right: auto;
  flex-shrink: 0;
  font-size: 14px;
  width: 20px;
  height: 20px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  z-index: 10;
  padding: 1px;
  -webkit-tap-highlight-color: transparent;
}

.date-badge.today {
  color: white !important;
  background-color: var(--color-blue) !important;
  font-weight: 600;
  z-index: 100;
}

/* 统计模式：番茄底色移到整格（仅本月），badge 灰→白底 + 渐变字色 */
.day-card--stats .date-badge.date-badge--stats {
  background-color: var(--badge-bg-color, var(--color-background-light)) !important;
  color: var(--badge-pomo-color, var(--color-text-secondary)) !important;
}

.day-card--stats .date-badge.date-badge--stats.today {
  color: white !important;
  background-color: var(--color-blue) !important;
}

.day-card--other-month .date-badge {
  color: var(--color-background) !important;
  background-color: var(--color-background-light) !important;
}

.month-day-top {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  justify-content: space-between;
  gap: 4px;
  padding: 0;
  position: relative;
  flex-shrink: 0;
}

.month-holiday-left {
  flex: 1 1 0;
  min-width: 0;
  font-size: 10px;
  font-weight: 600;
  padding: 2px 2px 0 0;
  overflow: hidden;

  white-space: nowrap;
  color: var(--color-red);
}

.month-holiday-left--solar_term {
  color: var(--color-green);
}

.month-day-top--badge-only {
  justify-content: flex-end;
}

.items {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  min-height: 0;
  flex: 1;
  overflow: visible;
  padding: 2px 0 0;
  z-index: 2;
}

/* 普通列表：格子内横竖滚动，条隐藏；手机手指、桌面滚轮 */
.items--list {
  overflow: auto;
  padding: 2px 0 12px; /* 底边留给行数，滚到底也不贴边 */
  -webkit-overflow-scrolling: touch;
  touch-action: pan-x pan-y;
  scrollbar-width: none;
}
.items--list::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}

.item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  line-height: 1;
  color: var(--color-text-primary);
  cursor: pointer;
  padding: 0.5px 0px;
  border-radius: 2px;
  -webkit-tap-highlight-color: transparent;
  overflow: visible;
}

/* 整列按最长一行撑开，标题完整显示后横滑 */
.items--list .item {
  min-width: 100%;
  width: max-content;
  box-sizing: border-box;
}

/* 避免与时间点并排时把 TagRenderer 根（.tag-container / min-width:0）挤扁 */
.month-planner .item :deep(.tag-container) {
  flex-shrink: 0;
  min-width: auto;
  padding: 0px;
}

.item .title {
  flex: 0 0 auto;
  min-width: auto;
  overflow: visible;
  white-space: nowrap;
}

.item--selected {
  background-color: var(--color-yellow-light) !important;
}
.activity--selected {
  background-color: var(--color-red-light) !important;
}

/* 仅在鼠标设备启用 hover，避免触摸端出现“变灰但未选中”的假反馈 */
@media (hover: hover) and (pointer: fine) {
  .date-badge:hover {
    cursor: pointer;
    background-color: var(--color-blue-light) !important;
    color: var(--color-blue) !important;
  }

  .day-card--stats .date-badge.date-badge--stats:hover {
    cursor: pointer;
    background-color: var(--color-blue-light) !important;
    color: var(--color-blue) !important;
  }

  .item:hover:not(.item--selected) {
    background-color: var(--color-hover, rgba(0, 0, 0, 0.05));
  }
}

/* 提示点的tag的位置 */
.tag {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-width: fit-content;
  width: auto;
}

.tag :deep(.n-tag) {
  flex-shrink: 0;
  height: 11px;
  width: 11px;
  min-width: 11px;
  min-height: 11px;
  aspect-ratio: 1;
  box-sizing: border-box;
  transform: translateY(1px);
}

.tag :deep(.n-tag__content) {
  font-size: 8px;
}

.tag :deep(.n-tag.n-tag--round) {
  padding: 0px;
  align-items: center;
  justify-content: center;
}

.schedule-time {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-family: "consolas", monospace;
  color: var(--color-text);
  white-space: nowrap;
  border-radius: 2px;
  border: 1px solid var(--color-blue-light);
  box-shadow: 1px 1px 0px var(--color-background-dark);
  padding: 0px;
}

.more {
  position: absolute;
  /* 绝对定位相对 padding 边，需再内缩与格子留白一致 */
  bottom: var(--day-pad, 4px);
  right: var(--day-pad, 4px);
  text-align: right;
  color: var(--color-text-secondary);
  font-size: 12px;
  font-family: "Segoe UI Symbol", "Noto Emoji", "Twemoji Mozilla", "Apple Symbols", sans-serif;
  white-space: nowrap;
  line-height: 1;
  pointer-events: none;
  z-index: 3;
}

.day-stat--full {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  gap: 6px;
  font-size: 13px;
  line-height: 1.2;
  color: var(--color-text-primary);
  font-weight: 600;
  padding-bottom: 12px;
}

.day-stat--compact {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  gap: 4px;
  font-size: 12px;
  line-height: 1.2;
  color: var(--color-text-primary);
  padding: 6px;
  white-space: nowrap;
  text-align: center;
}

.day-card--life-view {
  cursor: pointer;
}

.items--life-bars {
  padding: 0;
  overflow: visible;
  min-height: 0;
  display: flex;
  flex-direction: column;
  flex: 1 1 0%;
}

.items--stats {
  overflow: hidden;
}

@media (max-width: 430px) {
  .header-card,
  .day-card {
    border: 0.5px solid var(--color-background-dark);
  }

  .header-card :deep(.n-card__content) {
    font-size: 13px;
  }
  .day-card :deep(.n-card__content) {
    --day-pad: 3px;
    padding: var(--day-pad);
  }

  .month-header {
    gap: 1px !important;
  }

  :deep(.items) {
    display: flex !important;
    flex-direction: column !important;
    gap: 2px !important;
    padding: 2px 0 0 !important;
    z-index: 0 !important;
    border: none !important;
  }

  :deep(.items--list) {
    overflow: auto !important;
    /* 窄屏不显示行数，底边只留格子内边距 */
    padding: 2px 0 0 !important;
  }

  :deep(.item) {
    font-size: 10px !important;
    padding: 1px 1px !important;
    gap: 2px !important;
    border: none !important;
    border-radius: 0px !important;
  }
  .tag :deep(.n-tag) {
    flex-shrink: 0;
    height: 8px !important;
    width: 8px !important;
    min-width: 8px !important;
    min-height: 8px !important;
    aspect-ratio: 1;
    box-sizing: border-box;
    transform: translateY(-0.5px);
  }
  .tag :deep(.n-tag__content) {
    font-size: 7px;
  }
  :deep(.more) {
    display: none !important;
  }

  .schedule-time {
    font-size: 9px;
    background-color: var(--color-background);
    border: 1px solid var(--color-blue-light);
    box-shadow: none;
  }
  .grid {
    gap: 1px !important;
    flex: 1 1 auto;
    min-height: 0;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr)); /* 7列（一周7天） */
    grid-auto-rows: minmax(90px, 1fr) !important;
  }
  .day-card {
    gap: 0px !important;
  }

  /* 窄屏仅覆盖尺寸，其余继承基础 .date-badge */
  .date-badge {
    font-size: 11px;
    width: 14px;
    height: 14px;
  }

  .date-badge.today {
    color: var(--color-background) !important;
    z-index: 10;
  }

  .day-card--stats .date-badge.date-badge--stats.today {
    color: var(--color-background) !important;
    background-color: var(--color-blue) !important;
  }

  /* 触摸端无 hover：整格选中时日期徽章与桌面 .date-badge:hover 一致 */
  .day-card--selected .date-badge {
    background-color: var(--color-blue-light) !important;
    color: var(--color-blue) !important;
  }

  .tag :deep(.n-tag) {
    flex-shrink: 0;
    height: 10px;
    width: 10px;
    min-width: 10px;
    min-height: 10px;
  }
  .tag :deep(.n-tag__content) {
    font-size: 7px;
  }
}
</style>
