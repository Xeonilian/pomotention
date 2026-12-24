import type { EChartsOption } from "echarts";

const axisHidden = {
  axisLabel: { show: false },
  axisTick: { show: false },
  axisLine: { show: false },
  splitLine: { show: false },
};

export type MiniSeries = {
  name: string;
  type: "line" | "bar";
  data: number[];
  color?: string;
  yAxisIndex?: number;
  barMaxWidth?: number;
};

/** 指标行用的紧凑 ECharts option（无轴刻度；tooltip 挂 body） */
export function buildMiniChartOption(input: { dates: string[]; series: MiniSeries[]; dualY?: boolean }): EChartsOption {
  return {
    title: { show: false },
    legend: { show: false },
    tooltip: {
      trigger: "axis",
      appendTo: "body",
      confine: false,
    },
    grid: { left: 8, right: 8, top: 8, bottom: 8, containLabel: false },
    xAxis: {
      type: "category",
      data: input.dates.map((d) => d.slice(5)),
      ...axisHidden,
    },
    yAxis: input.dualY
      ? [
          { type: "value", ...axisHidden },
          { type: "value", show: false, ...axisHidden },
        ]
      : { type: "value", ...axisHidden },
    series: input.series.map((s) => ({
      name: s.name,
      type: s.type,
      data: s.data,
      yAxisIndex: s.yAxisIndex ?? 0,
      itemStyle: s.color ? { color: s.color } : undefined,
      lineStyle: s.type === "line" && s.color ? { color: s.color, width: 1.5 } : undefined,
      smooth: s.type === "line",
      showSymbol: false,
      barMaxWidth: s.barMaxWidth ?? 6,
    })),
  };
}

/** 支出分类横向堆叠条（pie slices 拉成） */
export function buildCategoryStackBarOption(slices: { name: string; value: number }[]): EChartsOption {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const list = slices.length > 0 ? slices : [{ name: "无", value: 1 }];
  return {
    title: { show: false },
    tooltip: {
      trigger: "item",
      appendTo: "body",
      confine: false,
      formatter: (p: unknown) => {
        const item = p as { seriesName?: string; value?: number };
        const v = Number(item.value) || 0;
        if (total <= 0) return String(item.seriesName ?? "");
        const pct = ((v / total) * 100).toFixed(0);
        return `${item.seriesName ?? ""} ${v.toFixed(2)} (${pct}%)`;
      },
    },
    grid: { left: 0, right: 0, top: 4, bottom: 4, containLabel: false },
    xAxis: { type: "value", max: Math.max(total, 1), show: false },
    yAxis: { type: "category", data: [" "], show: false },
    series: list.map((s) => ({
      name: s.name,
      type: "bar" as const,
      stack: "cat",
      data: [s.value],
      barWidth: "60%",
      emphasis: { focus: "series" as const },
    })),
  };
}

/** tooltip 固定在图中央，避免手机上贴边/出屏 */
function tooltipCenterPosition(
  _point: number[],
  _params: unknown,
  _dom: unknown,
  _rect: unknown,
  size: { contentSize: number[]; viewSize: number[] },
): number[] {
  return [(size.viewSize[0] - size.contentSize[0]) / 2, (size.viewSize[1] - size.contentSize[1]) / 2];
}

/** 紧凑分类圈图（支出/收入各一张）；centerTooltip 时与账本圈图同样居中 */
export function buildCategoryDonutOption(
  slices: { name: string; value: number }[],
  emptyColor = "#e4e7ec",
  centerTooltip = false,
): EChartsOption {
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (total <= 0) {
    return {
      title: { show: false },
      tooltip: { show: false },
      series: [
        {
          type: "pie",
          // 细环；画布 120 时外径约 45px，与旧 100 画布观感一致
          radius: ["58%", "75%"],
          silent: true,
          label: { show: false },
          labelLine: { show: false },
          data: [{ value: 1, name: " ", itemStyle: { color: emptyColor } }],
        },
      ],
    };
  }
  return {
    title: { show: false },
    tooltip: centerTooltip
      ? {
          trigger: "item",
          confine: true,
          position: tooltipCenterPosition,
          formatter: (p: unknown) => {
            const item = p as { name?: string; value?: number; percent?: number };
            return `${item.name ?? ""} ${Math.round(Number(item.value ?? 0))} (${Number(item.percent ?? 0).toFixed(0)}%)`;
          },
        }
      : {
          trigger: "item",
          appendTo: "body",
          confine: false,
          formatter: (p: unknown) => {
            const item = p as { name?: string; value?: number; percent?: number };
            return `${item.name ?? ""} ${Math.round(Number(item.value ?? 0))} (${Number(item.percent ?? 0).toFixed(0)}%)`;
          },
        },
    series: [
      {
        type: "pie",
        // 细环；画布 120、外径 75%（约 45px），hover +6px 仍在画布内
        radius: ["52%", "75%"],
        label: { show: false },
        labelLine: { show: false },
        data: slices.map((s) => ({ name: s.name, value: s.value })),
        emphasis: { scale: true, scaleSize: 6 },
      },
    ],
  };
}
