import type { MetricName } from "@/core/types/Chart";
import { getDateKey } from "@/core/utils";

export const HEATMAP_LEGEND = [
  { color: "#196127", title: "16+" },
  { color: "#239a3b", title: "11-15" },
  { color: "#7bc96f", title: "6-10" },
  { color: "#c6e48b", title: "1-5" },
  { color: "#ebedf0", title: "0" },
] as const;

/** 桌面年历：每列 7 天（一周） */
const WEEK_DAYS = 7;
/** 窄屏年历：每列 14 天（两周一轮），列数约减半以适配屏宽 */
export const FORTNIGHT_DAYS = 14;
const MIN_CELL = 8;
/** 桌面允许略放大，H|L 时才能吃满左侧槽 */
const MAX_CELL = 20;
/** 桌面侧栏缩放基准（与 calcCellSize 上限一致） */
export const HEATMAP_MAX_CELL = MAX_CELL;
/** 低于此可用宽走 14 天/列年历 */
export const NARROW_HEATMAP_MAX_WIDTH = 420;
const PAD_R = 4;
const PAD_B = 6;

const VISUAL_PIECES = [
  { min: 0, max: 0, color: "#ebedf0" },
  { min: 1, max: 5, color: "#c6e48b" },
  { min: 6, max: 10, color: "#7bc96f" },
  { min: 11, max: 15, color: "#239a3b" },
  { min: 16, color: "#196127" },
] as const;

/** 下方不够就翻到格子上方，并夹在图内，避免被热图 overflow 裁切 */
function heatmapTooltipPosition(
  point: number[],
  _params: unknown,
  _dom: unknown,
  _rect: unknown,
  size: { contentSize: number[]; viewSize: number[] },
): number[] {
  const gap = 8;
  const cw = size.contentSize[0] ?? 0;
  const ch = size.contentSize[1] ?? 0;
  const vw = size.viewSize[0] ?? 0;
  const vh = size.viewSize[1] ?? 0;
  let x = (point[0] ?? 0) + gap;
  let y = (point[1] ?? 0) + gap;
  if (x + cw > vw) x = (point[0] ?? 0) - cw - gap;
  if (y + ch > vh) y = (point[1] ?? 0) - ch - gap;
  x = Math.max(0, Math.min(x, Math.max(0, vw - cw)));
  y = Math.max(0, Math.min(y, Math.max(0, vh - ch)));
  return [x, y];
}

const HEATMAP_TOOLTIP_CHROME = {
  appendTo: "body" as const,
  confine: true,
  position: heatmapTooltipPosition,
  backgroundColor: "rgba(0,0,0,0.8)",
  borderColor: "transparent",
  textStyle: { color: "#fff", fontSize: 12 },
  padding: 8,
};

export function calendarWeekCount(year: number): number {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const mon = jan1.getDay() === 0 ? 6 : jan1.getDay() - 1;
  const days = Math.round((dec31.getTime() - jan1.getTime()) / 86400000) + 1;
  return Math.ceil((mon + days) / 7);
}

/** 与周历对齐：年历网格从「含 1/1 的那周周一」起算 */
export function yearGridStart(year: number): Date {
  const jan1 = new Date(year, 0, 1);
  const monOffset = jan1.getDay() === 0 ? 6 : jan1.getDay() - 1;
  return new Date(year, 0, 1 - monOffset);
}

/** 14 天一列时的列数（覆盖到年末） */
export function calendarFortnightCount(year: number): number {
  const weeks = calendarWeekCount(year);
  return Math.ceil(weeks / 2);
}

export function layoutInsets(mobile: boolean) {
  return {
    left: mobile ? 4 : 28,
    top: mobile ? 18 : 32,
  };
}

/** 仅看可用宽度：够窄才用 14 天/列 */
export function useNarrowHeatmap(wrapW: number): boolean {
  return wrapW > 0 && wrapW < NARROW_HEATMAP_MAX_WIDTH;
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
    const byH = Math.floor((wrapH - top - PAD_B) / WEEK_DAYS);
    return Math.max(MIN_CELL, Math.min(MAX_CELL, byH));
  }
  const weeks = calendarWeekCount(year);
  const byW = Math.floor((wrapW - left - PAD_R) / weeks);
  return Math.max(MIN_CELL, Math.min(MAX_CELL, byW));
}

/** 窄屏带侧栏字母 / 顶栏月份的边距 */
function fortnightInsets() {
  return { left: 16, top: 16 };
}

/** 窄屏 14 天/列：按可用宽度铺满（方格随宽变大），高度随格子走 */
export function calcFortnightCellSize(year: number, wrapW: number): number {
  const { left } = fortnightInsets();
  const cols = calendarFortnightCount(year);
  const byW = Math.floor((wrapW - left - PAD_R) / Math.max(1, cols));
  return Math.max(MIN_CELL, byW);
}

export function chartCanvasSize(cell: number, year: number, mobile: boolean) {
  const { left, top } = layoutInsets(mobile);
  const weeks = calendarWeekCount(year);
  const gridW = weeks * cell;
  const gridH = WEEK_DAYS * cell;
  return {
    width: left + gridW + PAD_R,
    height: top + gridH + PAD_B,
    gridW,
    gridH,
    left,
    top,
  };
}

export function chartCanvasSizeFortnight(cell: number, year: number) {
  const { left, top } = fortnightInsets();
  const cols = calendarFortnightCount(year);
  const gridW = cols * cell;
  const gridH = FORTNIGHT_DAYS * cell;
  return {
    width: left + gridW + PAD_R,
    height: top + gridH + PAD_B,
    gridW,
    gridH,
    left,
    top,
    cols,
  };
}

/** 周一开头：两周 MTWTFSS */
const FORTNIGHT_WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S", "M", "T", "W", "T", "F", "S", "S"];
const MONTH_LETTER = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/** 各列顶栏月份字母（月初所在列） */
export function fortnightMonthLabels(year: number, cols: number): string[] {
  const labels = Array.from({ length: cols }, () => "");
  const start = yearGridStart(year);
  for (let m = 0; m < 12; m++) {
    const first = new Date(year, m, 1);
    const dayIndex = Math.round((first.getTime() - start.getTime()) / 86400000);
    const col = Math.floor(dayIndex / FORTNIGHT_DAYS);
    if (col < 0 || col >= cols) continue;
    if (!labels[col]) labels[col] = MONTH_LETTER[m]!;
  }
  return labels;
}

/** 14 天列 → 该列对应的月初月份 0–11；非月初列 null */
export function fortnightColToMonth(year: number, col: number): number | null {
  const start = yearGridStart(year);
  for (let m = 0; m < 12; m++) {
    const first = new Date(year, m, 1);
    const dayIndex = Math.round((first.getTime() - start.getTime()) / 86400000);
    if (Math.floor(dayIndex / FORTNIGHT_DAYS) === col) return m;
  }
  return null;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 周历：各月 1 号所在周列与标签（供可点 graphic） */
export function calendarMonthMarks(year: number, cell: number, mobile: boolean) {
  const { left, top } = layoutInsets(mobile);
  const start = yearGridStart(year);
  const marks: { month: number; x: number; y: number; label: string }[] = [];
  for (let m = 0; m < 12; m++) {
    const first = new Date(year, m, 1);
    const dayIndex = Math.round((first.getTime() - start.getTime()) / 86400000);
    const week = Math.floor(dayIndex / WEEK_DAYS);
    marks.push({
      month: m,
      x: left + week * cell,
      y: Math.max(0, top - 14),
      label: mobile ? MONTH_LETTER[m]! : MONTH_SHORT[m]!,
    });
  }
  return marks;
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

export type FortnightCell = {
  col: number;
  row: number;
  iso: string;
  value: number;
  inYear: boolean;
};

/** 全年按 14 天一列铺格（与周历同一起点周一） */
export function buildFortnightCells(year: number, byDay: Map<string, number>): FortnightCell[] {
  const start = yearGridStart(year);
  const cols = calendarFortnightCount(year);
  const total = cols * FORTNIGHT_DAYS;
  const cells: FortnightCell[] = [];
  for (let i = 0; i < total; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = getDateKey(d.getTime());
    const inYear = d.getFullYear() === year;
    cells.push({
      col: Math.floor(i / FORTNIGHT_DAYS),
      row: i % FORTNIGHT_DAYS,
      iso,
      value: inYear ? (byDay.get(iso) ?? 0) : 0,
      inYear,
    });
  }
  return cells;
}

/** ECharts 日历热图 option（桌面 / 宽手机：7 天一周）；月份用 graphic 可点 */
export function buildCalendarHeatmapOption(
  year: number,
  cell: number,
  mobile: boolean,
  data: [string, number][],
  selectedMonth: number,
) {
  const { gridW, gridH, left, top } = chartCanvasSize(cell, year, mobile);
  const labelFont = "'SF Mono', Monaco, Consolas, 'Courier New', monospace";
  const marks = calendarMonthMarks(year, cell, mobile);
  return {
    tooltip: {
      ...HEATMAP_TOOLTIP_CHROME,
      formatter: (p: { data: [string, number] }) => `${p.data[0]}<br/><strong>${p.data[1]}</strong> pomodoros`,
    },
    visualMap: {
      show: false,
      type: "piecewise" as const,
      dimension: 1,
      seriesIndex: 0,
      min: 0,
      max: 16,
      calculable: false,
      pieces: [...VISUAL_PIECES],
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
      monthLabel: { show: false },
      splitLine: { show: false },
    },
    graphic: marks.map((mk) => ({
      type: "text" as const,
      id: `hm-month-${mk.month}`,
      left: mk.x,
      top: mk.y,
      silent: false,
      cursor: "pointer",
      style: {
        text: mk.label,
        font: `${mk.month === selectedMonth ? "bold" : "normal"} 10px ${labelFont}`,
        fill: mk.month === selectedMonth ? "#000000" : "#767676",
      },
      info: mk.month,
    })),
    series: [{ type: "heatmap" as const, coordinateSystem: "calendar" as const, data }],
  };
}

/** 窄屏全年：14 天一列；左 MTWTFSS×2，上 JFM… 可点选月 */
export function buildFortnightYearHeatmapOption(
  year: number,
  cell: number,
  byDay: Map<string, number>,
  selectedMonth: number,
) {
  const { gridW, gridH, left, top, cols } = chartCanvasSizeFortnight(cell, year);
  const cells = buildFortnightCells(year, byDay);
  const isoAt: string[][] = Array.from({ length: cols }, () => Array(FORTNIGHT_DAYS).fill(""));
  const data: [number, number, number][] = [];
  for (const c of cells) {
    isoAt[c.col]![c.row] = c.iso;
    data.push([c.col, c.row, c.inYear ? c.value : -1]);
  }
  const monthLabels = fortnightMonthLabels(year, cols);
  const colMonth = monthLabels.map((_, col) => fortnightColToMonth(year, col));
  const labelFont = "'SF Mono', Monaco, Consolas, 'Courier New', monospace";
  const fontSize = Math.max(8, Math.min(11, Math.floor(cell * 0.85)));

  return {
    tooltip: {
      ...HEATMAP_TOOLTIP_CHROME,
      formatter: (p: { data: [number, number, number] }) => {
        const [col, row, v] = p.data;
        const iso = isoAt[col]?.[row] ?? "";
        if (v < 0) return `${iso}<br/>—`;
        return `${iso}<br/><strong>${v}</strong> pomodoros`;
      },
    },
    visualMap: {
      show: false,
      type: "piecewise" as const,
      dimension: 2,
      seriesIndex: 0,
      min: -1,
      max: 16,
      calculable: false,
      pieces: [{ min: -1, max: -1, color: "#f6f8fa" }, ...VISUAL_PIECES],
    },
    grid: {
      left,
      top,
      width: gridW,
      height: gridH,
      containLabel: false,
    },
    xAxis: {
      type: "category" as const,
      data: monthLabels,
      position: "top" as const,
      axisTick: { show: false },
      axisLine: { show: false },
      splitArea: { show: false },
      triggerEvent: true,
      axisLabel: {
        interval: 0,
        fontFamily: labelFont,
        fontSize,
        margin: 2,
        cursor: "pointer",
        formatter: (val: string, idx: number) => {
          if (!val) return "";
          const m = colMonth[idx];
          const sel = m === selectedMonth;
          return sel ? `{sel|${val}}` : `{nor|${val}}`;
        },
        rich: {
          sel: { fontWeight: "bold", color: "#000000", fontFamily: labelFont, fontSize },
          nor: { fontWeight: "normal", color: "#767676", fontFamily: labelFont, fontSize },
        },
      },
    },
    yAxis: {
      type: "category" as const,
      data: FORTNIGHT_WEEKDAY_LABELS,
      inverse: true,
      axisTick: { show: false },
      axisLine: { show: false },
      splitArea: { show: false },
      axisLabel: {
        interval: 0,
        fontFamily: labelFont,
        fontSize,
        color: "#767676",
        margin: 2,
      },
    },
    series: [
      {
        type: "heatmap" as const,
        data,
        itemStyle: { borderWidth: 1, borderColor: "#fff" },
        emphasis: { itemStyle: { shadowBlur: 4, shadowColor: "rgba(0,0,0,0.15)" } },
      },
    ],
  };
}
