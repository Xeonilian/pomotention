<template>
  <div class="metric-row">
    <div class="metric-left">
      <span v-if="icon" class="metric-icon">{{ icon }}</span>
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
import { computed } from "vue";
import { useChart } from "@/composables/chart/useChart";
import { useDataStore } from "@/stores/useDataStore";
import { METRICS, METRIC_DEFINITIONS } from "@/core/types/Metrics";
import { createChartConfig, type DateRange } from "@/core/types/ChartConfig";
import type { MetricName } from "@/core/types/Chart";
import { lifetimeSum, monthAvgOfDays, monthSum } from "@/services/chart/monthMetricStats";

export type MetricRowKind = "pomo" | "avg-month";

const props = defineProps<{
  metric: MetricName;
  kind: MetricRowKind;
  dateRange: DateRange;
  icon?: string;
}>();

const dataStore = useDataStore();
const metricDef = computed(() => METRIC_DEFINITIONS[props.metric]);

const dayMap = computed(() => {
  const agg = metricDef.value.aggregationType;
  return dataStore.getAggregatedData(props.metric, "day", agg);
});

const lifetimeTotal = computed(() => lifetimeSum(dayMap.value));
const monthTotal = computed(() => monthSum(dayMap.value, props.dateRange));
const monthAvg = computed(() => monthAvgOfDays(dayMap.value, props.dateRange));

/** 番茄：月总/生涯总；均值类：月均 */
const primaryDisplay = computed(() => {
  if (props.kind === "pomo") return `${monthTotal.value}/${lifetimeTotal.value}`;
  return monthAvg.value.toFixed(1);
});

const axisHidden = {
  axisLabel: { show: false },
  axisTick: { show: false },
  axisLine: { show: false },
  splitLine: { show: false },
};

const chartConfig = computed(() => {
  // 番茄行叠内/外打扰；打扰走右轴，避免被番茄量级压平
  const metrics =
    props.kind === "pomo"
      ? [
          { name: props.metric },
          { name: METRICS.INTERRUPTION_INTERNAL, yAxisIndex: 1 },
          { name: METRICS.INTERRUPTION_EXTERNAL, yAxisIndex: 1 },
        ]
      : [props.metric];

  return createChartConfig(metrics, {
    type: "line",
    title: "",
    dateRange: props.dateRange,
    timeGranularity: "day",
    showLegend: false,
    echartsOptions: {
      title: { show: false },
      // 挂到 body，避免被行容器 overflow:hidden 裁切
      tooltip: { appendTo: "body", confine: false },
      grid: { left: 10, right: 10, top: 10, bottom: 10, containLabel: false },
      legend: { show: false },
      xAxis: { ...axisHidden },
      yAxis:
        props.kind === "pomo"
          ? [
              { type: "value", ...axisHidden },
              { type: "value", show: false, ...axisHidden },
            ]
          : { type: "value", ...axisHidden },
    },
  });
});

const { chartRef, isLoading, error } = useChart(() => chartConfig.value);
</script>

<style scoped>
.metric-row {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 6px;
  align-items: center;
  padding: 2px 0;
  background: transparent;
  overflow: hidden;
}

.metric-left {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.metric-icon {
  font-size: 22px;
  line-height: 1;
  flex-shrink: 0;
}

.metric-primary {
  min-width: 0;
}

.metric-value {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

.metric-chart {
  min-width: 0;
  height: 88px;
  position: relative;
  overflow: hidden;
}

.chart-el {
  width: 100%;
  height: 100%;
}

.chart-state {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: var(--color-text-secondary);
  background: rgba(255, 255, 255, 0.55);
  pointer-events: none;
}

.chart-state--error {
  color: var(--color-red);
}

@media (max-width: 768px) {
  .metric-chart {
    height: 72px;
  }

  .metric-value {
    font-size: 15px;
  }
}
</style>
