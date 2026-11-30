// repeatRule.ts — 挂在 Project.description 上的周期规则（纯 JSON，不混散文）
// 判定用鸭子类型：合法 JSON + start(YYYY-MM-DD) + freq 合法 → 视为规则；不设 v/kind。

import type { Activity } from "@/core/types/Activity";
import type { Project } from "@/core/types/Project";
import { getDateKey } from "@/core/utils";

export type RepeatFreq = "daily" | "weekly" | "monthly" | "yearly";

export interface RepeatRule {
  /** 本地日历日 YYYY-MM-DD，含当日 */
  start: string;
  freq: RepeatFreq;
  /** 每 N 个周期，缺省 1 */
  interval?: number;
  /** ISO 1=周一…7=周日；仅 daily/weekly 生效 */
  weekdays?: number[];
  /** 结束日 YYYY-MM-DD 或 null（含当日） */
  until?: string | null;
  /** 生成实例展示名；缺省用 Project 标题 */
  name?: string;
  /** 缺省 true；false = 暂停自动补条（规则仍作回顾应到基线） */
  auto?: boolean;
}

export const REPEAT_FREQS: readonly RepeatFreq[] = ["daily", "weekly", "monthly", "yearly"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDateIso(s: unknown): s is string {
  return typeof s === "string" && DATE_RE.test(s);
}

/** 鸭子类型解析；不是规则一律 null */
export function parseRepeatRule(description?: string | null): RepeatRule | null {
  if (!description) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(description);
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (!isDateIso(o.start)) return null;
  if (typeof o.freq !== "string" || !REPEAT_FREQS.includes(o.freq as RepeatFreq)) return null;

  const rule: RepeatRule = { start: o.start, freq: o.freq as RepeatFreq };
  if (typeof o.interval === "number" && Number.isInteger(o.interval) && o.interval >= 1) {
    rule.interval = o.interval;
  }
  if (Array.isArray(o.weekdays)) {
    const days = o.weekdays.filter((d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 7);
    if (days.length) rule.weekdays = [...new Set(days)].sort((a, b) => a - b);
  }
  if (isDateIso(o.until)) rule.until = o.until;
  else if (o.until === null) rule.until = null;
  if (typeof o.name === "string" && o.name.trim()) rule.name = o.name.trim();
  if (typeof o.auto === "boolean") rule.auto = o.auto;
  return rule;
}

/** 固定键序输出，便于对比与测试 */
export function buildRepeatRuleJson(rule: RepeatRule): string {
  const out: Record<string, unknown> = { start: rule.start, freq: rule.freq };
  if (rule.interval != null && rule.interval > 1) out.interval = rule.interval;
  if (rule.weekdays?.length) out.weekdays = [...rule.weekdays].sort((a, b) => a - b);
  if (rule.until !== undefined) out.until = rule.until;
  if (rule.name) out.name = rule.name;
  // 只写 false：缺省即 true，保持 JSON 瘦
  if (rule.auto === false) out.auto = false;
  return JSON.stringify(out);
}

/**
 * open：无规则（不会过期）或无 until / until 未到期。
 * dayIso 与 until 同为 YYYY-MM-DD，字典序即可比较。
 */
export function isRepeatOpen(rule: RepeatRule | null, dayIso: string): boolean {
  if (!rule) return true;
  return rule.until == null || rule.until >= dayIso;
}

/** 本地日历日 → 当日零点时间戳（勿用 toISOString/new Date(iso)：UTC 会串日） */
export function localIsoToTs(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function todayLocalIso(): string {
  return getDateKey(Date.now());
}

/** 本地日历日加减 n 天（Date 算术避开 DST 23/25 小时天） */
export function addDaysIso(iso: string, n: number): string {
  const d = new Date(localIsoToTs(iso));
  return getDateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime());
}

// ========== 命中判定（纯函数；块 1 补齐与块 2 应到/实到共用） ==========

const DAY_MS = 86400000;

/** ISO  weekday：1=周一…7=周日（JS getDay 的 0=周日映到 7） */
function isoWeekdayOf(dayIso: string): number {
  const js = new Date(localIsoToTs(dayIso)).getDay();
  return js === 0 ? 7 : js;
}

/** 所在 ISO 周的周一零点（本地；Date 算术避开 DST 23/25 小时天） */
function startOfIsoWeekTs(ts: number): number {
  const d = new Date(ts);
  const offset = isoWeekdayOf(getDateKey(ts)) - 1;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset).getTime();
}

/** 该月天数（m 1–12；Date(y, m, 0) = 第 m 月最后一天） */
function daysInMonth(y: number, m: number): number {
  return new Date(y, m, 0).getDate();
}

/**
 * dayIso 是否为规则命中日（含 start/until 当日）。
 * - weekly：weekdays 缺省 = start 的星期；周间隔按 start 所在周一为第 0 周
 * - monthly/yearly：按 start 的「号」对齐，当月/当年没这天 → 凑最近日（31→月末，2/29→2/28），每期仍只命中一天
 */
export function isRepeatDueOn(rule: RepeatRule, dayIso: string): boolean {
  if (dayIso < rule.start) return false;
  if (rule.until != null && dayIso > rule.until) return false;
  const interval = rule.interval ?? 1;

  if (rule.freq === "daily") {
    const diffDays = Math.round((localIsoToTs(dayIso) - localIsoToTs(rule.start)) / DAY_MS);
    if (diffDays % interval !== 0) return false;
    return rule.weekdays?.length ? rule.weekdays.includes(isoWeekdayOf(dayIso)) : true;
  }

  if (rule.freq === "weekly") {
    const weekDiff = Math.round((startOfIsoWeekTs(localIsoToTs(dayIso)) - startOfIsoWeekTs(localIsoToTs(rule.start))) / (7 * DAY_MS));
    if (weekDiff % interval !== 0) return false;
    const wanted = rule.weekdays?.length ? rule.weekdays : [isoWeekdayOf(rule.start)];
    return wanted.includes(isoWeekdayOf(dayIso));
  }

  const [sy, sm, sd] = rule.start.split("-").map(Number);
  const [y, m, d] = dayIso.split("-").map(Number);

  if (rule.freq === "monthly") {
    const monthDiff = (y - sy) * 12 + (m - sm);
    if (monthDiff % interval !== 0) return false;
    return d === Math.min(sd, daysInMonth(y, m));
  }

  // yearly
  if ((y - sy) % interval !== 0 || m !== sm) return false;
  return d === Math.min(sd, daysInMonth(y, sm));
}

/** 待补实例：projectId + 展示名（name 缺省用文件夹名） */
export interface DueRepeatInstance {
  projectId: number;
  title: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 年月加 n 月（m 1–12），返回 [年, 月] */
function addMonthsYM(y: number, m: number, n: number): [number, number] {
  const t = y * 12 + (m - 1) + n;
  return [Math.floor(t / 12), (t % 12) + 1];
}

/**
 * 从 fromIso 起（含当日、不早于 start）的下一个命中日；永远不会再命中 → null。
 * daily/weekly 候选窗口有限，逐日扫；monthly/yearly 按周期直跳，避免大 interval 空扫。
 * 命中判定一律走 isRepeatDueOn，单一事实源。
 */
export function nextRepeatDueOn(rule: RepeatRule, fromIso: string): string | null {
  const from = fromIso < rule.start ? rule.start : fromIso;
  if (rule.until != null && from > rule.until) return null;
  const interval = rule.interval ?? 1;

  if (rule.freq === "daily" || rule.freq === "weekly") {
    // daily 无 weekdays 至多 interval 天；有 weekdays 周期 ≤ 7*interval；weekly ≤ 7*(interval+1)
    const cap = rule.freq === "daily" && !rule.weekdays?.length ? interval : 7 * (interval + 1);
    let ts = localIsoToTs(from);
    for (let i = 0; i <= cap; i++) {
      const d = new Date(ts);
      const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      if (isRepeatDueOn(rule, iso)) return iso;
      ts = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    }
    return null;
  }

  const [sy, sm, sd] = rule.start.split("-").map(Number);

  if (rule.freq === "monthly") {
    let [y, m] = from.split("-").map(Number);
    const diff = (y - sy) * 12 + (m - sm);
    const rem = ((diff % interval) + interval) % interval;
    if (rem) [y, m] = addMonthsYM(y, m, interval - rem);
    // 候选月可能落在 from 当天之前（号已过），最多再跳两期必有答案
    for (let i = 0; i < 3; i++) {
      const iso = `${y}-${pad2(m)}-${pad2(Math.min(sd, daysInMonth(y, m)))}`;
      if (iso >= from && isRepeatDueOn(rule, iso)) return iso;
      [y, m] = addMonthsYM(y, m, interval);
    }
    return null;
  }

  // yearly
  let [y] = from.split("-").map(Number);
  const rem = (((y - sy) % interval) + interval) % interval;
  if (rem) y += interval - rem;
  for (let i = 0; i < 3; i++) {
    const iso = `${y}-${pad2(sm)}-${pad2(Math.min(sd, daysInMonth(y, sm)))}`;
    if (iso >= from && isRepeatDueOn(rule, iso)) return iso;
    y += interval;
  }
  return null;
}

/**
 * 命中 todayIso 且当日还没有实例的 P。
 * 幂等键 = projectId + 主到期日：存在未删根 Activity（class T、dueDate 当日）即视为已到。
 * 子 Activity / S 类不算实例；不补历史漏日（只看 todayIso 一天）。
 */
export function collectDueRepeatInstances(projects: Project[], activities: Activity[], todayIso: string): DueRepeatInstance[] {
  const out: DueRepeatInstance[] = [];
  for (const p of projects) {
    if (p.deleted) continue;
    const rule = parseRepeatRule(p.description);
    // auto === false：暂停自动补条（规则仍在，回顾应到照算）
    if (!rule || rule.auto === false || !isRepeatDueOn(rule, todayIso)) continue;
    const exists = activities.some(
      (a) =>
        !a.deleted &&
        a.projectId === p.id &&
        a.parentId == null &&
        a.class === "T" &&
        a.dueDate != null &&
        getDateKey(a.dueDate) === todayIso,
    );
    if (!exists) out.push({ projectId: p.id, title: rule.name ?? p.title });
  }
  return out;
}

/** projectSelector 的查询：freq 关键词 + open: + 剩余文本 */
export interface ProjectSelectorQuery {
  text: string;
  freq: RepeatFreq | null;
  openOnly: boolean;
}

/** 解析 `daily: open: 跑步` 这类输入；freq 关键词与 open: 可组合，其余并入文本搜索 */
export function parseSelectorQuery(input: string): ProjectSelectorQuery {
  const tokens = input.trim().split(/\s+/).filter(Boolean);
  let freq: RepeatFreq | null = null;
  let openOnly = false;
  const rest: string[] = [];
  for (const t of tokens) {
    const lower = t.toLowerCase();
    if (lower === "open:") {
      openOnly = true;
      continue;
    }
    const hit = REPEAT_FREQS.find((f) => lower === `${f}:`);
    if (hit) {
      freq = hit;
      continue;
    }
    rest.push(t);
  }
  return { text: rest.join(" "), freq, openOnly };
}
