<template>
  <div class="metric-row">
    <div class="metric-left">
      <n-button
        v-if="icon"
        secondary
        size="tiny"
        class="metric-icon"
        :type="iconActive ? 'primary' : 'default'"
        :title="iconActive ? '收起明细' : '展开本月明细'"
        @click="emit('icon-click')"
      >
        {{ icon }}
      </n-button>
      <div class="metric-primary">
        <div class="metric-value">{{ primaryDisplay }}</div>
      </div>
    </div>

    <!-- chart 节点常驻，避免 isLoading 切换拆掉 echarts 容器 -->
    <div class="metric-chart">
      <div ref="chartRef" class="chart-el"></div>
      <div v-if="isLoading" class="chart-state">加载中…</div>
      <div v-else-if="error" class="chart-state chart-state--error">{{ error.message }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { NButton } from "naive-ui";
import { useChart } from "@/composables/chart/useChart";
import { useDataStore } from "@/stores/useDataStore";
import { METRIC_DEFINITIONS } from "@/core/types/Metrics";
import { createChartConfig, getDateRangeBounds, type DateRange, type MetricConfig } from "@/core/types/ChartConfig";
import type { DateString, MetricName } from "@/core/types/Chart";
import { getDateKey } from "@/core/utils";
import { lifetimeSum, monthAvgOfDays, monthSum } from "@/services/chart/monthMetricStats";

export type MetricRowKind = "pomo" | "avg-month";

export type CustomMetricSeries = {
  key: string;
  label: string;
  type: "line" | "bar";
  color: string;
  /** 与 dateRange 内连续日对齐 */
  data: number[];
  yAxisIndex?: number;
  /** tooltip：入睡时等用 HH:mm */
  tooltipFormat?: "hhmm";
};

const props = defineProps<{
  dateRange: DateRange;
  icon?: string;
  /** store 指标行 */
  metric?: MetricName;
  kind?: MetricRowKind;
  /** 生活/账本：自备左数字 + 日序列（与 metric 二选一） */
  customPrimary?: string;
  customSeries?: CustomMetricSeries[];
  dualY?: boolean;
  /** 多序列柱图叠加（如吃饭四类） */
  stacked?: boolean;
  /** icon 处于展开态（复盘明细） */
  iconActive?: boolean;
}>();

const emit = defineEmits<{
  "icon-click": [];
}>();

const dataStore = useDataStore();
const isCustom = computed(() => (props.customSeries?.length ?? 0) > 0);

const metricDef = computed(() => (props.metric ? METRIC_DEFINITIONS[props.metric] : undefined));

const dayMap = computed(() => {
  if (!props.metric || !metricDef.value) return new Map<string, number>();
  return dataStore.getAggregatedData(props.metric, "day", metricDef.value.aggregationType);
});

const lifetimeTotal = computed(() => lifetimeSum(dayMap.value));
const monthTotal = computed(() => monthSum(dayMap.value, props.dateRange));
const monthAvg = computed(() => monthAvgOfDays(dayMap.value, props.dateRange));

const primaryDisplay = computed(() => {
  if (isCustom.value) return props.customPrimary ?? "0";
  if (props.kind === "pomo") return `${monthTotal.value}/${lifetimeTotal.value}`;
  return monthAvg.value.toFixed(1);
});

const axisHidden = {
  axisLabel: { show: false },
  axisTick: { show: false },
  axisLine: { show: false },
  splitLine: { show: false },
};

function listDates(range: DateRange): string[] {
  const { start, end } = getDateRangeBounds(range);
  const dates: string[] = [];
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);
  while (cur.getTime() <= endDay.getTime()) {
    dates.push(getDateKey(cur.getTime()));
    cur.setDate(cur.getDate() + 1);
  }
  return dates;
}

function zipSeriesToMaps(series: CustomMetricSeries[], dates: string[]): Map<MetricName, Map<DateString, number>> {
  const out = new Map<MetricName, Map<DateString, number>>();
  for (const s of series) {
    const m = new Map<DateString, number>();
    dates.forEach((d, i) => m.set(d, s.data[i] ?? 0));
    out.set(s.key, m);
  }
  return out;
}

const customData = computed(() => {
  if (!isCustom.value || !props.customSeries) return null;
  return zipSeriesToMaps(props.customSeries, listDates(props.dateRange));
});

const chartConfig = computed(() => {
  const dual = props.dualY || (props.customSeries?.some((s) => (s.yAxisIndex ?? 0) > 0) ?? false);

  let metrics: (MetricName | MetricConfig)[];
  if (isCustom.value && props.customSeries) {
    metrics = props.customSeries.map((s) => ({
      name: s.key,
      label: s.label,
      color: s.color,
      chartType: s.type,
      yAxisIndex: s.yAxisIndex,
      tooltipFormat: s.tooltipFormat,
    }));
  } else if (props.metric) {
    metrics = [props.metric];
  } else {
    metrics = [];
  }

  // 全 0 时 bar 会缩成看不见：轴至少撑到 1，与有折线占位的行一致
  const yAxisBase = {
    type: "value" as const,
    min: 0,
    max: (extent: { max: number }) => Math.max(extent.max, 1),
    ...axisHidden,
  };

  return createChartConfig(metrics, {
    type: "line",
    title: "",
    dateRange: props.dateRange,
    timeGranularity: "day",
    showLegend: false,
    stacked: props.stacked === true,
    echartsOptions: {
      title: { show: false },
      tooltip: { appendTo: "body", confine: false },
      grid: { left: 4, right: 4, top: 4, bottom: 4, containLabel: false },
      legend: { show: false },
      xAxis: { ...axisHidden },
      yAxis: dual ? [yAxisBase, { ...yAxisBase, show: false }] : yAxisBase,
    },
  });
});

const chartRef = ref<HTMLElement>();
const { isLoading, error } = useChart(
  () => chartConfig.value,
  chartRef,
  () => customData.value,
);
</script>

<style scoped>
.metric-row {
  display: grid;
  /* 左侧 icon+数字固定宽，各行对齐 */
  grid-template-columns: var(--metric-left-w, 4rem) minmax(0, 1fr);
  gap: 4px;
  align-items: center;
  padding: 0;
  background: transparent;
  overflow: hidden;
}

.metric-left {
  width: var(--metric-left-w, 4rem);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  /* icon 与统计数字留空，避免贴死 */
  gap: 6px;
  min-width: 0;
}

.metric-icon {
  font-size: 15px;
  line-height: 1;
  flex-shrink: 0;
  min-width: 28px;
  height: 28px;
  padding: 0 4px;
}

.metric-primary {
  width: 100%;
  min-width: 0;
  text-align: center;
}

.metric-value {
  font-size: 12px;
  font-weight: 700;
  line-height: 1.15;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metric-chart {
  min-width: 0;
  width: 100%;
  height: 48px;
  min-height: 48px;
  position: relative;
  overflow: hidden;
}

.chart-el {
  width: 100%;
  height: 100%;
  min-width: 1px;
  min-height: 48px;
}

.chart-state {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  color: var(--color-text-secondary);
  background: rgba(255, 255, 255, 0.55);
  pointer-events: none;
}

.chart-state--error {
  color: var(--color-red);
}

@media (max-width: 768px) {
  .metric-row {
    padding-right: 12px;
  }

  .metric-chart {
    height: 44px;
    min-height: 44px;
  }

  .chart-el {
    min-height: 44px;
  }
}
</style>
