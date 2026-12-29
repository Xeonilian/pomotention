// repeatRule.ts — 挂在 Project.description 上的周期规则（结构 JSON）
// 判定用鸭子类型：合法 JSON + start(YYYY-MM-DD) + freq 合法 → 视为规则；不设 v/kind。
// 空、或仅含 color/colorLock/progress 的 JSON → 无周期；后者仍可读项目色与手填进度。

import type { Activity } from "@/core/types/Activity";
import type { Project } from "@/core/types/Project";
import { getDateKey } from "@/core/utils";

export type RepeatFreq = "daily" | "weekly" | "monthly" | "yearly";

/** 生成实例 class；缺省 T（旧规则兼容） */
export type RepeatKind = "T" | "S";

export interface RepeatRule {
  /** 本地日历日 YYYY-MM-DD，含当日 */
  start: string;
  freq: RepeatFreq;
  /** 每 N 个周期，缺省 1 */
  interval?: number;
  /**
   * ISO 1=周一…7=周日；仅 daily/weekly 生效。
   * - daily：缺省/省略 = 每天；有列表 = 只在这些天（可为空=永不）
   * - weekly：必须显式选择；缺省/空 = 不命中（不再默认跟 start 的星期）
   */
  weekdays?: number[];
  /** 结束日 YYYY-MM-DD 或 null（含当日） */
  until?: string | null;
  /** 生成实例 title；缺省用 Project 标题（与 P.title 区分故叫 name） */
  name?: string;
  /** 缺省 true；false = 暂停自动补条（规则仍作回顾应到基线） */
  auto?: boolean;
  /** 缺省 T；S = 日程（时间/时长/地点） */
  kind?: RepeatKind;
  /** Todo：预估番茄 1–5（字符串，与 Activity.estPomoI 同口径） */
  estPomoI?: string;
  /** Schedule：时长分钟（字符串，写入 dueRange[1]） */
  durationMin?: string;
  /** Schedule：开始时刻 HH:mm，拼到命中日 dueRange[0] */
  time?: string;
  /** Schedule：地点 */
  location?: string;
  /** 项目色 CSS；打卡圈与弹窗色圈共用 */
  color?: string;
  /** 用户手选过项目色；标签改默认色时不覆盖 */
  colorLock?: boolean;
  /** 书写模板 id；生成时把模板正文写入 Task */
  templateId?: number;
}

/** 周一…周日全选（daily 表单缺省勾选） */
export const ALL_WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 7];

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
  // 键在则采纳（可为空数组）；缺键 = daily 每天 / weekly 未选
  if ("weekdays" in o && Array.isArray(o.weekdays)) {
    const days = o.weekdays.filter((d): d is number => typeof d === "number" && Number.isInteger(d) && d >= 1 && d <= 7);
    rule.weekdays = [...new Set(days)].sort((a, b) => a - b);
  }
  if (isDateIso(o.until)) rule.until = o.until;
  else if (o.until === null) rule.until = null;
  if (typeof o.name === "string" && o.name.trim()) rule.name = o.name.trim();
  if (typeof o.auto === "boolean") rule.auto = o.auto;
  if (o.kind === "S" || o.kind === "T") rule.kind = o.kind;
  if (typeof o.estPomoI === "string" && /^[1-5]$/.test(o.estPomoI)) rule.estPomoI = o.estPomoI;
  if (typeof o.durationMin === "string" && o.durationMin.trim()) rule.durationMin = o.durationMin.trim();
  if (typeof o.time === "string" && /^\d{1,2}:\d{2}$/.test(o.time.trim())) rule.time = o.time.trim();
  if (typeof o.location === "string" && o.location.trim()) rule.location = o.location.trim();
  if (typeof o.color === "string" && o.color.trim()) rule.color = o.color.trim();
  if (o.colorLock === true) rule.colorLock = true;
  if (typeof o.templateId === "number" && Number.isInteger(o.templateId) && o.templateId > 0) {
    rule.templateId = o.templateId;
  }
  return rule;
}

/** 有效 kind：缺省 / 非法 → T */
export function repeatKindOf(rule: RepeatRule): RepeatKind {
  return rule.kind === "S" ? "S" : "T";
}

/** 命中日零点 + 可选 HH:mm → 本地时间戳（供 S.dueRange[0]） */
export function localDayTimeToTs(dayIso: string, timeHHmm?: string): number {
  const base = localIsoToTs(dayIso);
  if (!timeHHmm) return base;
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeHHmm.trim());
  if (!m) return base;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(min) || h > 23 || min > 59) return base;
  return base + h * 3_600_000 + min * 60_000;
}

/** 固定键序输出，便于对比与测试 */
export function buildRepeatRuleJson(rule: RepeatRule): string {
  const out: Record<string, unknown> = { start: rule.start, freq: rule.freq };
  if (rule.interval != null && rule.interval > 1) out.interval = rule.interval;
  // 显式列表才写出（含空数组：daily 全不选 = 永不）；全 7 天由调用方省略键
  if (rule.weekdays !== undefined) out.weekdays = [...rule.weekdays].sort((a, b) => a - b);
  if (rule.until !== undefined) out.until = rule.until;
  if (rule.name) out.name = rule.name;
  // 只写 false：缺省即 true，保持 JSON 瘦
  if (rule.auto === false) out.auto = false;
  const kind = repeatKindOf(rule);
  // 只写 S：缺省即 T
  if (kind === "S") {
    out.kind = "S";
    if (rule.durationMin) out.durationMin = rule.durationMin;
    if (rule.time) out.time = rule.time;
    if (rule.location) out.location = rule.location;
  } else if (rule.estPomoI && /^[1-5]$/.test(rule.estPomoI)) {
    out.estPomoI = rule.estPomoI;
  }
  if (rule.color) out.color = rule.color;
  if (rule.colorLock) out.colorLock = true;
  if (rule.templateId != null && Number.isInteger(rule.templateId) && rule.templateId > 0) {
    out.templateId = rule.templateId;
  }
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

/**
 * Attach 规则色：无规则黑；有规则但自动补条关 → 橙；有规则且开着 → 蓝。
 * 活动行：未归属另判浅灰；数据页 Project 行：无智能标签另判浅灰。
 */
export function attachRuleIconColor(description?: string | null): string {
  const rule = parseRepeatRule(description);
  if (!rule) return "var(--color-text-primary)";
  if (rule.auto === false) return "var(--color-orange)";
  return "var(--color-blue)";
}

/** 数据页 Project 行 Attach：无智能标签浅灰，有标签再套规则色 */
export function projectAttachIconColor(description?: string | null, tagId?: number | null): string {
  if (tagId == null) return "var(--color-text-secondary)";
  return attachRuleIconColor(description);
}

/** Attach 悬停：有则拼项目名、智能标签、频次；都没有才用 fallback */
export function attachHoverTitle(input: {
  projectTitle?: string | null;
  tagName?: string | null;
  description?: string | null;
  fallback: string;
}): string {
  const freq = parseRepeatRule(input.description)?.freq;
  const parts = [input.projectTitle?.trim(), input.tagName?.trim(), freq].filter((s): s is string => !!s);
  return parts.length ? parts.join(" · ") : input.fallback;
}

/** 选择器与活动「按项目」排序：open 在前，同组按 id（构建时间） */
export function compareProjectsBySelectorOrder(
  a: { id: number; description?: string | null },
  b: { id: number; description?: string | null },
  today: string,
): number {
  const aOpen = isRepeatOpen(parseRepeatRule(a.description), today) ? 0 : 1;
  const bOpen = isRepeatOpen(parseRepeatRule(b.description), today) ? 0 : 1;
  if (aOpen !== bOpen) return aOpen - bOpen;
  return a.id - b.id;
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
 * - daily：无 weekdays = 每天；有列表（可空）= 只在列出的周几
 * - weekly：必须有 weekdays；空/缺省 = 不命中；周间隔按 start 所在周一为第 0 周
 * - monthly/yearly：按 start 的「号」对齐，当月/当年没这天 → 凑最近日（31→月末，2/29→2/28），每期仍只命中一天
 */
export function isRepeatDueOn(rule: RepeatRule, dayIso: string): boolean {
  if (dayIso < rule.start) return false;
  if (rule.until != null && dayIso > rule.until) return false;
  const interval = rule.interval ?? 1;

  if (rule.freq === "daily") {
    const diffDays = Math.round((localIsoToTs(dayIso) - localIsoToTs(rule.start)) / DAY_MS);
    if (diffDays % interval !== 0) return false;
    if (rule.weekdays !== undefined) return rule.weekdays.includes(isoWeekdayOf(dayIso));
    return true;
  }

  if (rule.freq === "weekly") {
    if (!rule.weekdays?.length) return false;
    const weekDiff = Math.round((startOfIsoWeekTs(localIsoToTs(dayIso)) - startOfIsoWeekTs(localIsoToTs(rule.start))) / (7 * DAY_MS));
    if (weekDiff % interval !== 0) return false;
    return rule.weekdays.includes(isoWeekdayOf(dayIso));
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

  if (rule.freq === "weekly" && !rule.weekdays?.length) return null;

  if (rule.freq === "daily" || rule.freq === "weekly") {
    // daily 无 weekdays 至多 interval 天；有 weekdays / weekly 周期 ≤ 7*(interval+1)
    const cap = rule.freq === "daily" && rule.weekdays === undefined ? interval : 7 * (interval + 1);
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

/** 弹窗 Next：今天已有实例则从明天起找，否则从今天起（含今天） */
export function nextRepeatDueForDisplay(rule: RepeatRule, todayIso: string, todayAlreadyFilled: boolean): string | null {
  const from = todayAlreadyFilled && isRepeatDueOn(rule, todayIso) ? addDaysIso(todayIso, 1) : todayIso;
  return nextRepeatDueOn(rule, from);
}

/** 该日已有根实例（含已删：删掉 = 这天不再补）。T 看 dueDate，S 看 dueRange[0]。 */
export function hasRepeatInstanceOn(
  activities: readonly Activity[],
  projectId: number,
  kind: RepeatKind,
  dayIso: string,
): boolean {
  return activities.some((a) => {
    if (a.projectId !== projectId || a.parentId != null || a.class !== kind) return false;
    if (kind === "T") return a.dueDate != null && getDateKey(a.dueDate) === dayIso;
    const start = a.dueRange?.[0];
    return start != null && start !== 0 && getDateKey(start) === dayIso;
  });
}

/**
 * 命中 todayIso 且当日还没有实例的 P。
 * 幂等键 = projectId + 主到期日：根 + class 匹配 kind + 主到期日=当日。
 * 含已删：用户当天删掉 = 今天不做，勿再补；以后命中日仍可建。
 * T 看 dueDate；S 看 dueRange[0]；子项不算；不补历史漏日。
 */
export function collectDueRepeatInstances(projects: Project[], activities: Activity[], todayIso: string): DueRepeatInstance[] {
  const out: DueRepeatInstance[] = [];
  for (const p of projects) {
    if (p.deleted || p.status === "done") continue;
    const rule = parseRepeatRule(p.description);
    // auto === false：暂停自动补条（规则仍在，回顾应到照算）
    if (!rule || rule.auto === false || !isRepeatDueOn(rule, todayIso)) continue;
    const kind = repeatKindOf(rule);
    if (hasRepeatInstanceOn(activities, p.id, kind, todayIso)) continue;
    out.push({ projectId: p.id, title: rule.name ?? p.title });
  }
  return out;
}
