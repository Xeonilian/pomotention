import { ref, shallowRef, unref, watch, onMounted, onUnmounted, nextTick } from "vue";
import type { Ref } from "vue";
import * as echarts from "echarts/core";
import { LineChart, BarChart } from "echarts/charts";
import { TooltipComponent, LegendComponent, GridComponent, TitleComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { ECharts } from "echarts/core";
import { useDataStore } from "@/stores/useDataStore";
import { METRIC_DEFINITIONS } from "@/core/types/Metrics";
import { generateEChartsOption } from "@/services/chart/chartWidgetService";
import type { ChartConfig } from "@/core/types/ChartConfig";
import type { MetricName, DateString } from "@/core/types/Chart";

/**
 * 图表配置类型（支持多种传入方式）
 */
type MaybeRefOrGetter<T> = T | Ref<T> | (() => T);

/**
 * 图表 Composable
 * 封装图表的完整生命周期管理
 */
echarts.use([LineChart, BarChart, TooltipComponent, LegendComponent, GridComponent, TitleComponent, CanvasRenderer]);

function hasSize(el: HTMLElement): boolean {
  return el.clientWidth > 0 && el.clientHeight > 0;
}

/**
 * @param containerRef 组件侧声明的 DOM ref（模板 ref="…"），避免解构返回值被判 unused
 * @param dataOverride 注入日聚合（生活/账本自定义序列）；有则不再读 store
 */
export function useChart(
  config: MaybeRefOrGetter<ChartConfig>,
  containerRef?: Ref<HTMLElement | undefined>,
  dataOverride?: MaybeRefOrGetter<Map<MetricName, Map<DateString, number>> | null | undefined>,
) {
  const chartRef = containerRef ?? ref<HTMLElement>();
  const chartInstance = shallowRef<ECharts>();
  const isLoading = ref(false);
  const error = ref<Error | null>(null);

  const dataStore = useDataStore();
  let resizeObs: ResizeObserver | null = null;
  let disposed = false;
  let resizeRaf = 0;

  function scheduleResize() {
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      if (!chartInstance.value) initChart();
      else resize();
    });
  }

  /**
   * 获取配置值（统一处理 Ref、Getter、普通值）
   */
  function getConfig(): ChartConfig {
    return typeof config === "function" ? config() : unref(config);
  }

  function getOverride(): Map<MetricName, Map<DateString, number>> | null | undefined {
    if (dataOverride == null) return undefined;
    return typeof dataOverride === "function" ? dataOverride() : unref(dataOverride);
  }

  /**
   * 获取图表所需的聚合数据
   */
  function fetchChartData(): Map<MetricName, Map<DateString, number>> {
    const override = getOverride();
    if (override) return override;

    const dataByMetric = new Map<MetricName, Map<DateString, number>>();
    const currentConfig = getConfig();

    currentConfig.metrics.forEach((metricConfig) => {
      const metric = metricConfig.name;
      const metricDef = METRIC_DEFINITIONS[metric];

      // 优先使用自定义聚合方式，否则使用默认值
      const aggregationType = metricConfig.aggregationType || metricDef?.aggregationType || "sum";

      const data = dataStore.getAggregatedData(metric, currentConfig.timeGranularity, aggregationType);

      dataByMetric.set(metric, data);
    });

    return dataByMetric;
  }

  /**
   * 容器有尺寸后再 init，避免 ECharts 报 clientWidth/Height 为 0
   */
  function initChart() {
    if (disposed) return;
    const el = chartRef.value;
    if (!el) {
      error.value = new Error("图表容器未找到");
      return;
    }
    if (chartInstance.value) return;

    if (!hasSize(el)) {
      // 等布局；ResizeObserver 会在有尺寸时再调
      return;
    }

    try {
      isLoading.value = true;
      error.value = null;
      chartInstance.value = echarts.init(el);
      updateChart();
    } catch (e) {
      error.value = e as Error;
      console.error("图表初始化失败:", e);
    } finally {
      isLoading.value = false;
    }
  }

  /**
   * 更新图表数据和配置
   */
  function updateChart() {
    if (!chartInstance.value) {
      initChart();
      return;
    }

    try {
      const data = fetchChartData();
      const currentConfig = getConfig();
      const option = generateEChartsOption(currentConfig, data);

      chartInstance.value.setOption(option, true);
    } catch (e) {
      error.value = e as Error;
      console.error("图表更新失败:", e);
    }
  }

  /**
   * 调整图表尺寸
   */
  function resize() {
    const el = chartRef.value;
    if (!chartInstance.value) {
      initChart();
      return;
    }
    // 宽高为 0 时 resize 也会打同样警告
    if (!el || !hasSize(el)) return;
    chartInstance.value.resize();
  }

  /**
   * 销毁图表实例
   */
  function dispose() {
    disposed = true;
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    resizeRaf = 0;
    resizeObs?.disconnect();
    resizeObs = null;
    chartInstance.value?.dispose();
    chartInstance.value = undefined;
  }

  /**
   * 生命周期：挂载
   */
  onMounted(async () => {
    disposed = false;
    await nextTick();
    initChart();

    const el = chartRef.value;
    if (el && typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => scheduleResize());
      resizeObs.observe(el);
    }

    window.addEventListener("resize", resize, { passive: true });
  });

  /**
   * 生命周期：卸载
   */
  onUnmounted(() => {
    dispose();
    window.removeEventListener("resize", resize);
  });

  /**
   * 监听配置变化
   */
  watch(
    () => getConfig(),
    () => {
      updateChart();
    },
    { deep: true },
  );

  watch(
    () => getOverride(),
    () => {
      updateChart();
    },
    { deep: true },
  );

  /**
   * 监听数据源变化（自定义注入时跳过）
   */
  watch(
    () => [dataStore.todoList, dataStore.taskList],
    () => {
      if (getOverride()) return;
      updateChart();
    },
    { deep: true },
  );

  return {
    chartRef,
    isLoading,
    error,
    updateChart,
    resize,
  };
}
