<template>
  <div class="heatmap-chart" :class="{ 'is-mobile': isMobile }" :style="rootStyle">
    <div v-if="!isMobile" class="year-selector">
      <n-button text :size="desktopBtnSize" @click="changeYear(-1)">
        <template #icon><n-icon :component="ArrowUp24Filled" /></template>
      </n-button>
      <span class="year-text">{{ currentYear }}</span>
      <n-button text :size="desktopBtnSize" @click="changeYear(1)">
        <template #icon><n-icon :component="ArrowDown24Filled" /></template>
      </n-button>
    </div>

    <div v-if="isMobile" class="heatmap-top-bar">
      <div class="year-selector is-horizontal is-mobile-bar">
        <n-button text size="tiny" @click="changeYear(-1)">
          <template #icon><n-icon :component="ArrowLeft24Filled" /></template>
        </n-button>
        <span class="year-text is-horizontal is-mobile-bar">{{ currentYear }}</span>
        <n-button text size="tiny" @click="changeYear(1)">
          <template #icon><n-icon :component="ArrowRight24Filled" /></template>
        </n-button>
      </div>
      <div class="custom-legend is-horizontal is-mobile-bar">
        <div v-for="p in HEATMAP_LEGEND" :key="p.title" class="legend-item is-compact" :style="{ background: p.color }" :title="p.title" />
      </div>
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
import { ArrowUp24Filled, ArrowDown24Filled, ArrowLeft24Filled, ArrowRight24Filled } from "@vicons/fluent";
import * as echarts from "echarts/core";
import { HeatmapChart as EHeatmap } from "echarts/charts";
import { TooltipComponent, VisualMapComponent, CalendarComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { debounce } from "@/core/utils";
import { useDataStore } from "@/stores/useDataStore";
import { useDevice } from "@/composables/platform/useDevice";
import type { MetricName } from "@/core/types/Chart";
import {
  HEATMAP_LEGEND,
  HEATMAP_MAX_CELL,
  buildCalendarHeatmapOption,
  calcCellSize,
  chartCanvasSize,
  pomodoroByDayForYear,
  yearHeatmapData,
} from "@/services/chart/heatmapCalendarChart";

echarts.use([EHeatmap, TooltipComponent, VisualMapComponent, CalendarComponent, CanvasRenderer]);

const props = defineProps<{ config: { title: string; metricName: string } }>();
const dataStore = useDataStore();
const { isMobile } = useDevice();

const chartRef = ref<HTMLElement>();
const wrapRef = ref<HTMLElement>();
let chart: echarts.ECharts | undefined;
const currentYear = ref(new Date().getFullYear());
const chartStyle = ref<Record<string, string>>({});
/** 桌面侧栏（年/图例）随格子缩放，1 = 满格 16px */
const uiScale = ref(1);
const rootStyle = computed(() => ({ "--hm-scale": String(uiScale.value) }));
const desktopBtnSize = computed(() => (uiScale.value < 0.75 ? "tiny" : "small"));

/** 上次绘制尺寸；避免 ResizeObserver ↔ canvas 定宽互相触发导致右栏闪动 */
let lastPaintKey = "";

/** 父级可用宽；为 0 则布局未好 */
function measureRootWidth(): number {
  const root = wrapRef.value?.parentElement;
  return root?.clientWidth || wrapRef.value?.clientWidth || 0;
}

/** 容器有宽后再 init，并带上显式宽高，避免 ECharts 报 clientWidth=0 */
function ensureChart(): boolean {
  if (chart) return true;
  const el = chartRef.value;
  if (!el) return false;
  const rootW = measureRootWidth();
  if (rootW <= 0) return false;
  const w = Math.max(200, Math.min(900, rootW));
  const h = isMobile.value ? 72 : 160;
  chart = echarts.init(el, undefined, { width: w, height: h });
  return true;
}

function paint(overrideCell?: number) {
  if (!wrapRef.value) return;
  if (!ensureChart() || !chart) return;
  const mobile = isMobile.value;
  const rect = wrapRef.value.getBoundingClientRect();
  const rootW = measureRootWidth();
  if (rootW <= 0) return;
  // 侧栏占位用固定值，禁止依赖 uiScale（否则 measureW↔cs 振荡）
  const sidePad = mobile ? 0 : 80;
  const measureW = mobile ? Math.max(rect.width, rootW) : Math.max(200, Math.min(900, rootW - sidePad));
  const measureH = Math.max(rect.height, mobile ? 72 : 160);
  const cs = overrideCell ?? calcCellSize(mobile, currentYear.value, measureW, measureH);
  uiScale.value = mobile ? 1 : Math.max(0.5, Math.min(1, cs / HEATMAP_MAX_CELL));
  const metric = props.config.metricName as MetricName;
  const data = yearHeatmapData(currentYear.value, pomodoroByDayForYear(currentYear.value, metric, dataStore.getAggregatedData));
  const { width, height } = chartCanvasSize(cs, currentYear.value, mobile);
  if (width <= 0 || height <= 0) return;

  const paintKey = `${currentYear.value}|${cs}|${width}x${height}|${metric}`;
  if (paintKey === lastPaintKey) {
    // 仅数据可能变：仍刷新 option，但不再改 style / resize
    chart.setOption(buildCalendarHeatmapOption(currentYear.value, cs, mobile, data), { notMerge: true });
    return;
  }
  lastPaintKey = paintKey;

  chartStyle.value = {
    width: `${width}px`,
    height: `${height}px`,
  };

  chart.setOption(buildCalendarHeatmapOption(currentYear.value, cs, mobile, data), { notMerge: true });
  chart.resize({ width, height });
  if (mobile) wrapRef.value.scrollLeft = 0;
}

const paintDebounced = debounce(() => paint(), 150);

function changeYear(d: number) {
  currentYear.value += d;
}

let resizeObs: ResizeObserver | null = null;

onMounted(async () => {
  await nextTick();
  // 再等一帧，等 grid/flex 算完宽
  requestAnimationFrame(() => {
    paint();
  });
  window.addEventListener("resize", paintDebounced, { passive: true });
  // 只听父级（稳定栏宽），不听 wrap（canvas 改尺寸会回环）
  if (typeof ResizeObserver !== "undefined") {
    const root = wrapRef.value?.parentElement;
    if (root) {
      resizeObs = new ResizeObserver(() => paintDebounced());
      resizeObs.observe(root);
    }
  }
});

onUnmounted(() => {
  resizeObs?.disconnect();
  window.removeEventListener("resize", paintDebounced);
  chart?.dispose();
  chart = undefined;
});

watch(currentYear, () => paint());
watch(
  () => dataStore.todoList,
  () => paint(),
  { deep: true },
);
watch(isMobile, () => nextTick(() => paint()));
</script>

<style scoped>
.heatmap-chart {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  gap: calc(10px * var(--hm-scale, 1));
}

.year-selector {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: calc(16px * var(--hm-scale, 1));
  padding-top: calc(30px * var(--hm-scale, 1));
  flex-shrink: 0;
  font-size: calc(16px * var(--hm-scale, 1));
}

.year-selector.is-horizontal {
  flex-direction: row;
  padding-top: 0;
  gap: 4px;
}

.year-text {
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 1em;
  font-weight: 600;
  color: #24292f;
  writing-mode: vertical-rl;
  letter-spacing: 0.12em;
}

.year-text.is-horizontal {
  writing-mode: horizontal-tb;
  font-size: 14px;
  letter-spacing: 0.5px;
}

.chart-wrapper {
  display: flex;
  flex: 0 1 auto;
  width: auto;
  max-width: 900px;
  min-width: 0;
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
  flex-shrink: 0;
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
  width: calc(14px * var(--hm-scale, 1));
  height: calc(14px * var(--hm-scale, 1));
  border-radius: 2px;
  border: 1px solid rgba(27, 31, 35, 0.06);
}

.legend-item.is-compact {
  width: 8px;
  height: 8px;
}

.heatmap-chart.is-mobile {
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

.heatmap-top-bar .year-selector.is-horizontal {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  gap: 2px;
}

.year-text.is-mobile-bar {
  font-size: 12px;
  font-weight: 600;
}

.custom-legend.is-mobile-bar {
  gap: 2px;
}

.heatmap-chart.is-mobile .chart-wrapper {
  width: 100%;
  max-width: none;
  overflow-x: auto;
  align-items: flex-start;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
}

.heatmap-chart.is-mobile .chart-wrapper::-webkit-scrollbar {
  display: none;
}
</style>
