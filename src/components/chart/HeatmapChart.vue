<template>
  <div class="heatmap-chart" :class="{ 'is-mobile': isMobile }" :style="rootStyle">
    <div v-if="isMobile" class="heatmap-top-bar">
      <div class="month-nav is-mobile-bar">
        <n-button text size="tiny" @click="shiftMonth(-1)">
          <template #icon><n-icon :component="CaretLeft16Filled" /></template>
        </n-button>
        <span class="month-label is-mobile-bar">{{ monthLabel }}</span>
        <n-button text size="tiny" :disabled="atCurrentMonth" @click="shiftMonth(1)">
          <template #icon><n-icon :component="CaretRight16Filled" /></template>
        </n-button>
      </div>
      <div class="custom-legend is-horizontal is-mobile-bar">
        <div v-for="p in HEATMAP_LEGEND" :key="p.title" class="legend-item is-compact" :style="{ background: p.color }" :title="p.title" />
      </div>
    </div>

    <!-- 桌面：数字旁上下 caret 切月；字母点选与热力保留 -->
    <div v-if="!isMobile" class="month-selector">
      <n-button text :size="desktopBtnSize" @click="shiftMonth(-1)">
        <template #icon><n-icon :component="CaretUp20Filled" /></template>
      </n-button>
      <span class="month-label is-vertical">{{ monthLabel }}</span>
      <n-button text :size="desktopBtnSize" :disabled="atCurrentMonth" @click="shiftMonth(1)">
        <template #icon><n-icon :component="CaretDown20Filled" /></template>
      </n-button>
    </div>

    <div ref="wrapRef" class="chart-wrapper">
      <div ref="chartRef" class="chart-container" :style="chartStyle"></div>
    </div>

    <div v-if="!isMobile" class="custom-legend">
      <span class="legend-label">More</span>
      <div v-for="p in HEATMAP_LEGEND" :key="p.title" class="legend-item" :style="{ background: p.color }" :title="p.title" />
      <span class="legend-label">Less</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from "vue";
import { NButton, NIcon } from "naive-ui";
import { CaretLeft16Filled, CaretRight16Filled, CaretUp20Filled, CaretDown20Filled } from "@vicons/fluent";
import * as echarts from "echarts/core";
import type { ECElementEvent } from "echarts/core";
import { HeatmapChart as EHeatmap } from "echarts/charts";
import { TooltipComponent, VisualMapComponent, CalendarComponent, GridComponent, GraphicComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { debounce } from "@/core/utils";
import { useDataStore } from "@/stores/useDataStore";
import { useDevice } from "@/composables/platform/useDevice";
import type { MetricName } from "@/core/types/Chart";
import {
  HEATMAP_LEGEND,
  HEATMAP_MAX_CELL,
  buildCalendarHeatmapOption,
  buildFortnightYearHeatmapOption,
  calcCellSize,
  calcFortnightCellSize,
  chartCanvasSize,
  chartCanvasSizeFortnight,
  layoutInsets,
  FORTNIGHT_DAYS,
  fortnightColToMonth,
  pomodoroByDayForYear,
  useNarrowHeatmap,
  yearGridStart,
  yearHeatmapData,
} from "@/services/chart/heatmapCalendarChart";

echarts.use([EHeatmap, TooltipComponent, VisualMapComponent, CalendarComponent, GridComponent, GraphicComponent, CanvasRenderer]);

const props = defineProps<{
  config: { title: string; metricName: string };
  /** 当前选中月 0–11 */
  selectedMonth: number;
  /** 当前选中年（与月一起由 Chart 驱动） */
  selectedYear: number;
  /** 顶栏只有热图、没有旁挂收支时再矮 30px */
  soloShorter?: boolean;
}>();

const emit = defineEmits<{
  selectMonth: [payload: { year: number; month: number }];
}>();

const dataStore = useDataStore();
const { isMobile } = useDevice();

const chartRef = ref<HTMLElement>();
const wrapRef = ref<HTMLElement>();
let chart: echarts.ECharts | undefined;
const currentYear = ref(props.selectedYear);
const chartStyle = ref<Record<string, string>>({});
const uiScale = ref(1);
/** 图随槽缩放；日期控件另有下限，避免缩太小 */
const NAV_SCALE_MIN = 0.8;
const rootStyle = computed(() => ({
  "--hm-scale": String(uiScale.value),
  "--hm-nav-scale": String(Math.max(NAV_SCALE_MIN, uiScale.value)),
}));
const desktopBtnSize = computed(() => (uiScale.value >= 0.95 ? "medium" : "small"));

const monthLabel = computed(() => {
  const y = props.selectedYear;
  const m = String(props.selectedMonth + 1).padStart(2, "0");
  return `${y}-${m}`;
});

const atCurrentMonth = computed(() => {
  const now = new Date();
  return props.selectedYear === now.getFullYear() && props.selectedMonth === now.getMonth();
});

let lastPaintKey = "";
let paintRaf = 0;
let clickBound = false;

/** 优先用热图槽自身分配宽（H|L 同行时已扣掉收支列） */
function measureRootWidth(): number {
  const el = wrapRef.value;
  if (!el) return 0;
  const slot = el.closest(".heatmap-block") as HTMLElement | null;
  if (slot && slot.clientWidth > 0) return slot.clientWidth;
  const top = el.closest(".chart-top") as HTMLElement | null;
  if (top && top.clientWidth > 0) return top.clientWidth;
  const container = el.closest(".chart-container") as HTMLElement | null;
  if (container && container.clientWidth > 0) return container.clientWidth;
  const root = el.parentElement;
  return root?.clientWidth || el.clientWidth || 0;
}

function ensureChart(width: number, height: number): boolean {
  if (chart) return true;
  const el = chartRef.value;
  if (!el || width <= 0 || height <= 0) return false;
  chart = echarts.init(el, undefined, { width, height });
  bindChartClicks();
  return true;
}

function emitMonth(year: number, month: number) {
  const now = new Date();
  if (year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth())) return;
  emit("selectMonth", { year, month });
}

function bindChartClicks() {
  if (!chart || clickBound) return;
  clickBound = true;
  chart.on("click", (params: ECElementEvent) => {
    const year = currentYear.value;
    const info = (params as ECElementEvent & { info?: unknown }).info;
    // 周历：点月份 graphic
    if (params.componentType === "graphic" && typeof info === "number") {
      emitMonth(year, info);
      return;
    }
    // 14 天列：点顶栏月份字母
    if (params.componentType === "xAxis" && params.targetType === "axisLabel" && params.dataIndex != null) {
      const m = fortnightColToMonth(year, params.dataIndex);
      if (m != null) emitMonth(year, m);
      return;
    }
    // 点格子：按日期进月
    if (params.componentType === "series" && Array.isArray(params.data)) {
      const d = params.data as unknown[];
      if (typeof d[0] === "string") {
        const month = Number(d[0].slice(5, 7)) - 1;
        if (month >= 0 && month <= 11) emitMonth(year, month);
      } else if (typeof d[0] === "number" && typeof d[1] === "number") {
        const start = yearGridStart(year);
        const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d[0] * FORTNIGHT_DAYS + d[1]);
        if (day.getFullYear() === year) emitMonth(year, day.getMonth());
      }
    }
  });
}

/** 把格子收到目标高度以内（桌面单独热图少 30px） */
function fitCellToMaxHeight(cell: number, maxH: number, days: number, top: number): number {
  const byH = Math.floor((maxH - top - 6) / days);
  return Math.max(8, Math.min(cell, byH));
}

function paint(forceData = false) {
  if (!wrapRef.value) return;
  const mobile = isMobile.value;
  const rect = wrapRef.value.getBoundingClientRect();
  const rootW = measureRootWidth();
  if (rootW <= 0) return;

  // 按槽宽扣两侧 chrome 定格；chrome 估紧一点，H|L 时多把宽留给格子
  const sideChrome = mobile ? 0 : 72;
  const measureW = mobile ? Math.max(rect.width, rootW) : Math.max(200, Math.max(0, rootW - sideChrome));
  const narrow = useNarrowHeatmap(measureW);

  const metric = props.config.metricName as MetricName;
  const byDay = pomodoroByDayForYear(currentYear.value, metric, dataStore.getAggregatedData);
  const selMonth = props.selectedMonth;

  let width: number;
  let height: number;
  let cs: number;
  let option: Record<string, unknown>;

  if (narrow) {
    cs = calcFortnightCellSize(currentYear.value, measureW);
    let size = chartCanvasSizeFortnight(cs, currentYear.value);
    // 单独热图：格子缩小，画布矮 30px
    if (props.soloShorter && !mobile) {
      cs = fitCellToMaxHeight(cs, size.height - 15, FORTNIGHT_DAYS, 16);
      size = chartCanvasSizeFortnight(cs, currentYear.value);
    }
    width = size.width;
    height = size.height;
    uiScale.value = 1;
    option = buildFortnightYearHeatmapOption(currentYear.value, cs, byDay, selMonth) as Record<string, unknown>;
  } else {
    const measureH = Math.max(rect.height, mobile ? 72 : 160);
    cs = calcCellSize(mobile, currentYear.value, measureW, measureH);
    let size = chartCanvasSize(cs, currentYear.value, mobile);
    if (props.soloShorter && !mobile) {
      cs = fitCellToMaxHeight(cs, size.height - 15, 7, layoutInsets(false).top);
      size = chartCanvasSize(cs, currentYear.value, mobile);
    }
    uiScale.value = mobile ? 1 : Math.max(0.5, Math.min(1, cs / HEATMAP_MAX_CELL));
    const data = yearHeatmapData(currentYear.value, byDay);
    width = size.width;
    height = size.height;
    option = buildCalendarHeatmapOption(currentYear.value, cs, mobile, data, selMonth) as Record<string, unknown>;
  }

  if (width <= 0 || height <= 0) return;
  if (!mobile) {
    width = Math.min(width, Math.max(200, rootW - sideChrome));
  }
  if (!ensureChart(width, height) || !chart) return;

  const paintKey = `${currentYear.value}|${narrow ? "f14" : "w7"}|${cs}|${width}x${height}|${metric}|m${selMonth}`;
  // 同布局尺寸：resize 循环里勿反复 setOption（会闪）；数据变更才强制刷
  if (paintKey === lastPaintKey) {
    if (forceData) chart.setOption(option, { notMerge: true, lazyUpdate: true });
    return;
  }
  lastPaintKey = paintKey;

  chartStyle.value = { width: `${width}px`, height: `${height}px` };
  chart.setOption(option, { notMerge: true, lazyUpdate: true });
  chart.resize({ width, height });
  if (mobile) wrapRef.value.scrollLeft = 0;
}

function schedulePaint(forceData = false) {
  if (paintRaf) return;
  paintRaf = requestAnimationFrame(() => {
    paintRaf = 0;
    setTimeout(() => paint(forceData), 0);
  });
}

/** 窗级缩放可稍 debounce；槽宽变化用 rAF 立刻跟，避免裁左 */
const paintDebounced = debounce(() => schedulePaint(false), 80);
const paintDataDebounced = debounce(() => schedulePaint(true), 200);

/** 左右 caret：按月步进（跨年自动换年） */
function shiftMonth(delta: number) {
  let y = props.selectedYear;
  let m = props.selectedMonth + delta;
  while (m < 0) {
    m += 12;
    y -= 1;
  }
  while (m > 11) {
    m -= 12;
    y += 1;
  }
  emitMonth(y, m);
}

let resizeObs: ResizeObserver | null = null;

onMounted(async () => {
  await nextTick();
  currentYear.value = props.selectedYear;
  schedulePaint();
  window.addEventListener("resize", paintDebounced, { passive: true });
  if (typeof ResizeObserver !== "undefined") {
    // 观察左列（或热图容器），勿因 canvas 自身改高反复测宽
    const root =
      (wrapRef.value?.closest(".heatmap-block, .chart-top, .chart-container") as HTMLElement | null) ||
      wrapRef.value?.parentElement ||
      null;
    if (root) {
      resizeObs = new ResizeObserver(() => schedulePaint(false));
      resizeObs.observe(root);
    }
  }
});

onUnmounted(() => {
  if (paintRaf) cancelAnimationFrame(paintRaf);
  paintRaf = 0;
  resizeObs?.disconnect();
  window.removeEventListener("resize", paintDebounced);
  chart?.off("click");
  clickBound = false;
  chart?.dispose();
  chart = undefined;
});

watch(currentYear, () => schedulePaint());
watch(
  () => props.soloShorter,
  () => schedulePaint(),
);
watch(
  () => [props.selectedMonth, props.selectedYear] as const,
  ([, y]) => {
    if (y !== currentYear.value) currentYear.value = y;
    schedulePaint();
  },
);
watch(
  () => dataStore.todoList.length,
  () => paintDataDebounced(),
);
watch(isMobile, () => nextTick(() => schedulePaint()));
</script>

<style scoped>
.heatmap-chart {
  /* 月切换 | 图 | More/Less 贴紧；靠左铺满测宽，不拉大三者间距 */
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: max-content;
  max-width: 100%;
  margin-inline: 0;
  padding: 0;
  gap: calc(10px * var(--hm-scale, 1));
  overflow: hidden;
  box-sizing: border-box;
}

.month-selector {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(12px * var(--hm-nav-scale, 1));
  padding-top: calc(24px * var(--hm-nav-scale, 1));
  flex: 0 0 auto;
}

.month-nav {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 4px;
}

.month-label {
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: #24292f;
  min-width: 5.5em;
  text-align: center;
}

.month-label.is-vertical {
  writing-mode: vertical-rl;
  letter-spacing: 0.12em;
  min-width: 0;
  /* 随图缩放，但不低于 --hm-nav-scale 下限 */
  font-size: calc(15px * var(--hm-nav-scale, 1));
}

.chart-wrapper {
  display: flex;
  flex: 0 0 auto;
  width: auto;
  min-width: 0;
  justify-content: center;
  overflow: hidden;
}

.chart-container {
  flex-shrink: 0;
  position: relative;
}

.custom-legend {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(3px * var(--hm-scale, 1));
  padding-top: calc(25px * var(--hm-scale, 1));
  padding-left: calc(4px * var(--hm-scale, 1));
  flex: 0 0 auto;
  font-size: calc(11px * var(--hm-scale, 1));
}

.custom-legend.is-horizontal {
  flex-direction: row;
  padding: 0;
  gap: 3px;
}

.legend-label {
  font-size: 1em;
  color: #767676;
  margin: 0.35em 0;
}

.legend-item {
  width: calc(12px * var(--hm-scale, 1));
  height: calc(12px * var(--hm-scale, 1));
  border-radius: 2px;
  border: 1px solid rgba(27, 31, 35, 0.06);
}

.legend-item.is-compact {
  width: 6px;
  height: 6px;
}

.heatmap-chart.is-mobile {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
  padding: 0 0 2px;
}

.heatmap-top-bar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-height: 22px;
  margin-right: 8px;
}

.heatmap-top-bar .month-nav {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  gap: 2px;
}

.month-label.is-mobile-bar {
  font-size: 12px;
}

.custom-legend.is-mobile-bar {
  gap: 2px;
}

.heatmap-chart.is-mobile .chart-wrapper {
  width: 100%;
  max-width: none;
  overflow-x: auto;
  overflow-y: hidden;
  align-items: flex-start;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}

.heatmap-chart.is-mobile .chart-wrapper::-webkit-scrollbar {
  display: none;
}
</style>
