import type { MetricName } from "@/core/types/Chart";

export const HEATMAP_LEGEND = [
  { color: "#196127", title: "16+" },
  { color: "#239a3b", title: "11-15" },
  { color: "#7bc96f", title: "6-10" },
  { color: "#c6e48b", title: "1-5" },
  { color: "#ebedf0", title: "0" },
] as const;

const DAYS = 7;
const MIN_CELL = 8;
const MAX_CELL = 16;
/** 桌面侧栏缩放基准（与 calcCellSize 上限一致） */
export const HEATMAP_MAX_CELL = MAX_CELL;
const PAD_R = 4;
const PAD_B = 6;

export function calendarWeekCount(year: number): number {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const mon = jan1.getDay() === 0 ? 6 : jan1.getDay() - 1;
  const days = Math.round((dec31.getTime() - jan1.getTime()) / 86400000) + 1;
  return Math.ceil((mon + days) / 7);
}

export function layoutInsets(mobile: boolean) {
  return {
    left: mobile ? 4 : 28,
    top: mobile ? 18 : 32,
  };
}

/**
 * 手机：按高度定格（可横滑）；桌面：按可用宽度定格，高度随格子走，避免 wrap 高度循环压扁。
 */
export function calcCellSize(
  mobile: boolean,
  year: number,
  wrapW: number,
  wrapH: number,
): number {
  const { left, top } = layoutInsets(mobile);
  if (mobile) {
    const byH = Math.floor((wrapH - top - PAD_B) / DAYS);
    return Math.max(MIN_CELL, Math.min(MAX_CELL, byH));
  }
  const weeks = calendarWeekCount(year);
  const byW = Math.floor((wrapW - left - PAD_R) / weeks);
  return Math.max(MIN_CELL, Math.min(MAX_CELL, byW));
}

export function chartCanvasSize(cell: number, year: number, mobile: boolean) {
  const { left, top } = layoutInsets(mobile);
  const weeks = calendarWeekCount(year);
  const gridW = weeks * cell;
  const gridH = DAYS * cell;
  return {
    width: left + gridW + PAD_R,
    height: top + gridH + PAD_B,
    gridW,
    gridH,
    left,
    top,
  };
}

export function yearHeatmapData(
  year: number,
  byDay: Map<string, number>,
): [string, number][] {
  const out: [string, number][] = [];
  const d = new Date(year, 0, 1);
  const end = new Date(year, 11, 31);
  while (d <= end) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const key = `${y}-${m}-${day}`;
    out.push([key, byDay.get(key) ?? 0]);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

export function pomodoroByDayForYear(
  year: number,
  metric: MetricName,
  getAggregatedData: (m: MetricName, g: "day", a: "sum") => Map<string, number>,
): Map<string, number> {
  const map = new Map<string, number>();
  const prefix = `${year}-`;
  getAggregatedData(metric, "day", "sum").forEach((v, date) => {
    if (date.startsWith(prefix)) map.set(date, v);
  });
  return map;
}

/** ECharts 日历热图 option；不设 right/bottom，避免格子被拉扁 */
export function buildCalendarHeatmapOption(
  year: number,
  cell: number,
  mobile: boolean,
  data: [string, number][],
) {
  const { gridW, gridH, left, top } = chartCanvasSize(cell, year, mobile);
  const labelFont = "'SF Mono', Monaco, Consolas, 'Courier New', monospace";
  return {
    tooltip: {
      formatter: (p: { data: [string, number] }) => `${p.data[0]}<br/><strong>${p.data[1]}</strong> pomodoros`,
      backgroundColor: "rgba(0,0,0,0.8)",
      borderColor: "transparent",
      textStyle: { color: "#fff", fontSize: 12 },
      padding: 8,
    },
    visualMap: {
      show: false,
      type: "piecewise" as const,
      dimension: 1,
      seriesIndex: 0,
      min: 0,
      max: 16,
      calculable: false,
      pieces: [
        { min: 0, max: 0, color: "#ebedf0" },
        { min: 1, max: 5, color: "#c6e48b" },
        { min: 6, max: 10, color: "#7bc96f" },
        { min: 11, max: 15, color: "#239a3b" },
        { min: 16, color: "#196127" },
      ],
    },
    calendar: {
      top,
      left,
      width: gridW,
      height: gridH,
      cellSize: cell,
      range: year,
      itemStyle: { borderWidth: 1, borderColor: "#fff" },
      yearLabel: { show: false },
      dayLabel: {
        show: !mobile,
        firstDay: 1,
        nameMap: ["S", "M", "T", "W", "T", "F", "S"],
        margin: 6,
        fontFamily: labelFont,
        fontSize: 10,
        color: "#767676",
      },
      monthLabel: {
        nameMap: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        margin: mobile ? 3 : 6,
        fontFamily: labelFont,
        fontSize: 10,
        color: "#767676",
      },
      splitLine: { show: false },
    },
    series: [{ type: "heatmap" as const, coordinateSystem: "calendar" as const, data }],
  };
}