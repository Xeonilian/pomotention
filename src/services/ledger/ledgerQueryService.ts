import type { LedgerDirection, LedgerEntry } from "@/core/types/LedgerEntry";
import { STANDALONE_LEDGER_ACTIVITY_ID } from "@/core/types/LedgerEntry";
import { isLedgerDayStubActivity, isStandaloneLedgerEntry } from "@/core/ledger/ledgerDayStub";
import { matchesActivityFilter } from "@/composables/filter/useActivityFilter";
import { addDays, getDayStartTimestamp } from "@/core/utils";

export type LedgerViewScale = "day" | "week" | "month" | "year";
export type LedgerTableSort = "time" | "tag" | "amount";

/** 与 todosForCurrentView 一致：todo.id 决定所属日 */
export type LedgerTodoRef = { id: number; deleted?: boolean };

/** 与 schedulesForCurrentView 一致：activityDueRange[0] 决定所属范围 */
export type LedgerScheduleRef = { id: number; activityDueRange?: [number | null, string]; deleted?: boolean };

export interface LedgerPlannerLookup {
  getTodoById: (todoId: number) => LedgerTodoRef | undefined;
  getTodoByActivityId?: (activityId: number) => LedgerTodoRef | undefined;
  getScheduleById?: (scheduleId: number) => LedgerScheduleRef | undefined;
  getScheduleByActivityId?: (activityId: number) => LedgerScheduleRef | undefined;
  getActivity?: (activityId: number) => { id: number; title: string } | undefined;
}

export interface LedgerQueryParams {
  entries: readonly LedgerEntry[];
  rangeStart: number;
  rangeEnd: number;
  viewScale: LedgerViewScale;
  filterTagIds: readonly number[];
  filterStarredOnly: boolean;
  getTodoById: (todoId: number) => LedgerTodoRef | undefined;
  getTodoByActivityId?: (activityId: number) => LedgerTodoRef | undefined;
  getScheduleById?: (scheduleId: number) => LedgerScheduleRef | undefined;
  getScheduleByActivityId?: (activityId: number) => LedgerScheduleRef | undefined;
  getActivity?: (activityId: number) => { id: number; title: string } | undefined;
  getActivityTagIds: (activityId: number) => number[] | undefined;
  hasStarredTaskForActivity: (activityId: number) => boolean;
  getTagName: (tagId: number) => string | undefined;
}
export interface LedgerSummaryStats {
  entryCount: number;
  totalExpense: number;
  totalIncome: number;
  net: number;
}

export interface LedgerPieSlice {
  name: string;
  value: number;
  tagId?: number;
}

export interface LedgerTrendBucket {
  key: string;
  label: string;
  start: number;
  expense: number;
  income: number;
}

export interface LedgerTableRow {
  id: number;
  recordedAt: number;
  direction: LedgerDirection;
  amount: number;
  memo?: string;
  categoryLabels: string[];
  categoryTagIds?: number[];
  sortTagLabel: string;
  sourceActivityId: number;
}

export interface LedgerAggregateResult {
  stats: LedgerSummaryStats;
  /** 支出分类饼（兼容旧字段） */
  pie: { show: boolean; slices: LedgerPieSlice[] };
  /** 收入分类饼 */
  incomePie: { show: boolean; slices: LedgerPieSlice[] };
  trend: LedgerTrendBucket[];
  tableRows: LedgerTableRow[];
}

const UNCATEGORIZED = "未分类";
const OTHERS_LABEL = "Others";

function getStartOfWeek(ts: number): number {
  const weekStartsOn = 1;
  const d = new Date(getDayStartTimestamp(ts));
  const jsDay = d.getDay();
  const offset = (jsDay - weekStartsOn + 7) % 7;
  return addDays(d.getTime(), -offset);
}

function getStartOfMonth(ts: number): number {
  const d = new Date(ts);
  const m0 = new Date(d.getFullYear(), d.getMonth(), 1);
  m0.setHours(0, 0, 0, 0);
  return m0.getTime();
}

function signedAmount(entry: LedgerEntry): number {
  return entry.direction === "income" ? entry.amount : -entry.amount;
}

function expenseAmount(entry: LedgerEntry): number {
  return entry.direction === "expense" ? entry.amount : 0;
}

function incomeAmount(entry: LedgerEntry): number {
  return entry.direction === "income" ? entry.amount : 0;
}

function plannerLookup(params: LedgerQueryParams): LedgerPlannerLookup {
  return {
    getTodoById: params.getTodoById,
    getTodoByActivityId: params.getTodoByActivityId,
    getScheduleById: params.getScheduleById,
    getScheduleByActivityId: params.getScheduleByActivityId,
    getActivity: params.getActivity,
  };
}

function schedulePlannerTs(schedule: LedgerScheduleRef): number | undefined {
  const due = schedule.activityDueRange?.[0];
  return due != null ? due : undefined;
}

/** 优先 sourceTodoId / sourceScheduleId；独立行 legacy=0 或 ledger-stub 日桶 */
export function resolveLedgerPlannerTs(entry: LedgerEntry, lookup: LedgerPlannerLookup): number | undefined {
  if (entry.sourceActivityId === STANDALONE_LEDGER_ACTIVITY_ID && entry.sourceTodoId > 0) {
    return getDayStartTimestamp(entry.sourceTodoId);
  }

  if (entry.sourceScheduleId) {
    const byId = lookup.getScheduleById?.(entry.sourceScheduleId);
    const schedule = byId && !byId.deleted ? byId : lookup.getScheduleByActivityId?.(entry.sourceActivityId);
    if (schedule && !schedule.deleted) {
      const ts = schedulePlannerTs(schedule);
      if (ts != null) return ts;
    }
  }

  if (entry.sourceTodoId) {
    const byTodoId = lookup.getTodoById(entry.sourceTodoId);
    const todo = byTodoId && !byTodoId.deleted ? byTodoId : lookup.getTodoByActivityId?.(entry.sourceActivityId);
    if (todo && !todo.deleted) return todo.id;
  }

  const todo = lookup.getTodoByActivityId?.(entry.sourceActivityId);
  if (todo && !todo.deleted) return todo.id;

  const schedule = lookup.getScheduleByActivityId?.(entry.sourceActivityId);
  if (schedule && !schedule.deleted) return schedulePlannerTs(schedule);

  const activity = lookup.getActivity?.(entry.sourceActivityId);
  if (activity && isLedgerDayStubActivity(activity)) {
    return getDayStartTimestamp(entry.sourceActivityId);
  }

  return undefined;
}

function matchesLedgerEntryFilter(
  entry: LedgerEntry,
  filterTagIds: readonly number[],
  filterStarredOnly: boolean,
  getActivityTagIds: (activityId: number) => number[] | undefined,
  hasStarredTaskForActivity: (activityId: number) => boolean,
  getActivity?: (activityId: number) => { id: number; title: string } | undefined,
): boolean {
  if (isStandaloneLedgerEntry(entry, getActivity)) {
    if (filterStarredOnly) return false;
    if (!filterTagIds.length) return true;
    const catIds = entry.categoryTagIds ?? [];
    return filterTagIds.every((id) => catIds.includes(id));
  }
  return matchesActivityFilter({
    filterTagIds,
    filterStarredOnly,
    activityId: entry.sourceActivityId,
    activityTagIds: getActivityTagIds(entry.sourceActivityId),
    hasStarredTaskForActivity,
  });
}

/** 与 Planner 相同的 tag / 加星筛选；范围按 planner 时间戳 */
export function filterLedgerEntries(params: LedgerQueryParams): LedgerEntry[] {
  const {
    entries,
    rangeStart,
    rangeEnd,
    filterTagIds,
    filterStarredOnly,
    getActivityTagIds,
    hasStarredTaskForActivity,
  } = params;
  const lookup = plannerLookup(params);

  return entries.filter((entry) => {
    if (entry.deleted) return false;
    const plannerTs = resolveLedgerPlannerTs(entry, lookup);
    if (plannerTs == null || plannerTs < rangeStart || plannerTs >= rangeEnd) return false;
    return matchesLedgerEntryFilter(
      entry,
      filterTagIds,
      filterStarredOnly,
      getActivityTagIds,
      hasStarredTaskForActivity,
      params.getActivity,
    );
  });
}

function primaryCategoryTagId(entry: LedgerEntry): number | undefined {
  return entry.categoryTagIds?.[0];
}

function categoryLabels(entry: LedgerEntry, getTagName: (id: number) => string | undefined): string[] {
  const ids = entry.categoryTagIds ?? [];
  if (ids.length === 0) return [];
  return ids.map((id) => getTagName(id) ?? `#${id}`);
}

function sortTagLabel(entry: LedgerEntry, getTagName: (id: number) => string | undefined): string {
  const tagId = primaryCategoryTagId(entry);
  if (tagId == null) return UNCATEGORIZED;
  return getTagName(tagId) ?? `#${tagId}`;
}

export function buildLedgerStats(entries: readonly LedgerEntry[]): LedgerSummaryStats {
  let totalExpense = 0;
  let totalIncome = 0;
  for (const entry of entries) {
    totalExpense += expenseAmount(entry);
    totalIncome += incomeAmount(entry);
  }
  return {
    entryCount: entries.length,
    totalExpense,
    totalIncome,
    net: totalIncome - totalExpense,
  };
}

/** 分类饼图：按 categoryTagIds[0]；<1% 并入 Others（默认支出） */
export function buildLedgerPie(
  entries: readonly LedgerEntry[],
  getTagName: (tagId: number) => string | undefined,
  direction: LedgerDirection = "expense",
): { show: boolean; slices: LedgerPieSlice[] } {
  const bucket = new Map<string, { value: number; tagId?: number }>();
  for (const entry of entries) {
    if (entry.direction !== direction) continue;
    const tagId = primaryCategoryTagId(entry);
    const name = tagId != null ? (getTagName(tagId) ?? `#${tagId}`) : UNCATEGORIZED;
    const prev = bucket.get(name) ?? { value: 0, tagId };
    prev.value += entry.amount;
    bucket.set(name, prev);
  }

  const rawSlices: LedgerPieSlice[] = [...bucket.entries()]
    .map(([name, { value, tagId }]) => ({ name, value, tagId }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);

  const total = rawSlices.reduce((sum, s) => sum + s.value, 0);
  if (total <= 0) {
    return { show: true, slices: [] };
  }

  const main: LedgerPieSlice[] = [];
  let others = 0;
  for (const slice of rawSlices) {
    if (slice.value / total < 0.01) {
      others += slice.value;
    } else {
      main.push(slice);
    }
  }
  if (others > 0) {
    main.push({ name: OTHERS_LABEL, value: others });
  }

  return { show: true, slices: main };
}

function formatDayLabel(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatYearMonthLabel(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleDateString("en-US", { month: "short" });
}

function getISOWeekNumber(ts: number): number {
  const d = new Date(ts);
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((+date - +firstThursday) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

function buildTrendBuckets(rangeStart: number, rangeEnd: number, viewScale: LedgerViewScale): LedgerTrendBucket[] {
  const buckets: LedgerTrendBucket[] = [];

  if (viewScale === "day") {
    const center = getDayStartTimestamp(rangeStart);
    for (let offset = -3; offset <= 3; offset++) {
      const start = addDays(center, offset);
      buckets.push({
        key: `d-${start}`,
        label: formatDayLabel(start),
        start,
        expense: 0,
        income: 0,
      });
    }
    return buckets;
  }

  if (viewScale === "week") {
    for (let d = 0; d < 7; d++) {
      const start = addDays(rangeStart, d);
      if (start >= rangeEnd) break;
      buckets.push({ key: `d-${start}`, label: formatDayLabel(start), start, expense: 0, income: 0 });
    }
    return buckets;
  }

  if (viewScale === "month") {
    let cursor = getStartOfWeek(rangeStart);
    while (cursor < rangeEnd) {
      buckets.push({
        key: `w-${cursor}`,
        label: String(getISOWeekNumber(cursor)),
        start: cursor,
        expense: 0,
        income: 0,
      });
      cursor = addDays(cursor, 7);
    }
    return buckets;
  }

  if (viewScale === "year") {
    const year = new Date(rangeStart).getFullYear();
    for (let m = 0; m < 12; m++) {
      const start = new Date(year, m, 1).getTime();
      buckets.push({
        key: `m-${start}`,
        label: formatYearMonthLabel(start),
        start,
        expense: 0,
        income: 0,
      });
    }
    return buckets;
  }

  let cursor = getStartOfMonth(rangeStart);
  while (cursor < rangeEnd) {
    buckets.push({
      key: `m-${cursor}`,
      label: formatYearMonthLabel(cursor),
      start: cursor,
      expense: 0,
      income: 0,
    });
    const d = new Date(cursor);
    cursor = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  }
  return buckets;
}

function findTrendBucketIndex(buckets: LedgerTrendBucket[], plannerTs: number, viewScale: LedgerViewScale): number {
  if (buckets.length === 0) return -1;

  if (viewScale === "day") {
    const dayStart = getDayStartTimestamp(plannerTs);
    return buckets.findIndex((b) => b.start === dayStart);
  }

  for (let i = buckets.length - 1; i >= 0; i--) {
    const start = buckets[i]!.start;
    const nextStart = i + 1 < buckets.length ? buckets[i + 1]!.start : Number.POSITIVE_INFINITY;
    if (plannerTs >= start && plannerTs < nextStart) return i;
  }
  return buckets.length - 1;
}

function sortTableRows(rows: LedgerTableRow[], sort: LedgerTableSort): LedgerTableRow[] {
  const sortGroup = (group: LedgerTableRow[]): LedgerTableRow[] => {
    const copy = [...group];
    if (sort === "time") {
      copy.sort((a, b) => b.recordedAt - a.recordedAt);
    } else if (sort === "amount") {
      copy.sort((a, b) => {
        const diff = b.amount - a.amount;
        if (diff !== 0) return diff;
        return b.recordedAt - a.recordedAt;
      });
    } else {
      copy.sort((a, b) => {
        const tagCmp = a.sortTagLabel.localeCompare(b.sortTagLabel, "zh-CN");
        if (tagCmp !== 0) return tagCmp;
        return b.recordedAt - a.recordedAt;
      });
    }
    return copy;
  };
  return [...sortGroup(rows.filter((r) => r.direction === "income")), ...sortGroup(rows.filter((r) => r.direction === "expense"))];
}

function resolveTrendQueryRange(rangeStart: number, rangeEnd: number, viewScale: LedgerViewScale): { start: number; end: number } {
  if (viewScale !== "day") return { start: rangeStart, end: rangeEnd };
  const center = getDayStartTimestamp(rangeStart);
  return { start: addDays(center, -3), end: addDays(center, 4) };
}

export function buildLedgerTrend(
  entries: readonly LedgerEntry[],
  rangeStart: number,
  rangeEnd: number,
  viewScale: LedgerViewScale,
  lookup: LedgerPlannerLookup,
): LedgerTrendBucket[] {
  const buckets = buildTrendBuckets(rangeStart, rangeEnd, viewScale);
  for (const entry of entries) {
    const plannerTs = resolveLedgerPlannerTs(entry, lookup);
    if (plannerTs == null) continue;
    const idx = findTrendBucketIndex(buckets, plannerTs, viewScale);
    if (idx < 0) continue;
    buckets[idx]!.expense += expenseAmount(entry);
    buckets[idx]!.income += incomeAmount(entry);
  }
  return buckets;
}

export function buildLedgerTableRows(
  entries: readonly LedgerEntry[],
  getTagName: (id: number) => string | undefined,
  lookup: LedgerPlannerLookup,
  sort: LedgerTableSort,
): LedgerTableRow[] {
  const rows: LedgerTableRow[] = [];
  for (const entry of entries) {
    const plannerTs = resolveLedgerPlannerTs(entry, lookup);
    if (plannerTs == null) continue;
    rows.push({
      id: entry.id,
      recordedAt: plannerTs,
      direction: entry.direction,
      amount: entry.amount,
      memo: entry.memo,
      categoryLabels: categoryLabels(entry, getTagName),
      categoryTagIds: entry.categoryTagIds ? [...entry.categoryTagIds] : undefined,
      sortTagLabel: sortTagLabel(entry, getTagName),
      sourceActivityId: entry.sourceActivityId,
    });
  }

  return sortTableRows(rows, sort);
}

export function aggregateLedger(params: LedgerQueryParams, tableSort: LedgerTableSort = "time"): LedgerAggregateResult {
  const filtered = filterLedgerEntries(params);
  const lookup = plannerLookup(params);
  const trendRange = resolveTrendQueryRange(params.rangeStart, params.rangeEnd, params.viewScale);
  const trendEntries =
    params.viewScale === "day"
      ? filterLedgerEntries({ ...params, rangeStart: trendRange.start, rangeEnd: trendRange.end })
      : filtered;
  return {
    stats: buildLedgerStats(filtered),
    pie: buildLedgerPie(filtered, params.getTagName, "expense"),
    incomePie: buildLedgerPie(filtered, params.getTagName, "income"),
    trend: buildLedgerTrend(trendEntries, params.rangeStart, params.rangeEnd, params.viewScale, lookup),
    tableRows: buildLedgerTableRows(filtered, params.getTagName, lookup, tableSort),
  };
}

export function formatLedgerMoney(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

/** 明细表金额：固定两位小数 */
export function formatLedgerMoneyFixed(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return rounded.toFixed(2);
}

export { signedAmount };
