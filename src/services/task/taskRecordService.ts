// src/services/taskRecordService.ts
import { wrapWithHighlightMarkup, type PostHighlightColor } from "@/core/utils/taskMarkdown";
import { joinTaskDescription, partitionTaskDescription } from "@/services/task/taskNoteBlocks";

/**
 * 提取点击上下文的“文本片段”
 */
export function getClickContextFragments(
  target: HTMLElement,
  container: HTMLElement
): string[] {
  const walker = document.createTreeWalker(
    container,
    NodeFilter.SHOW_TEXT,
    null
  );
  const textNodes: Text[] = [];
  let currentNode = walker.nextNode();
  while (currentNode) {
    textNodes.push(currentNode as Text);
    currentNode = walker.nextNode();
  }
  // 找到被点击的文本节点
  let clickedNode = textNodes.find(
    (n) => n.parentElement === target || n.parentNode === target
  );
  if (!clickedNode && target.childNodes.length > 0) {
    clickedNode = Array.from(target.childNodes).find(
      (child) => child.nodeType === Node.TEXT_NODE
    ) as Text | undefined;
  }
  if (!clickedNode) return [];
  const idx = textNodes.indexOf(clickedNode);
  const windowSize = 2;
  return textNodes
    .slice(
      Math.max(0, idx - windowSize),
      Math.min(textNodes.length, idx + windowSize + 1)
    )
    .map((n) => n.textContent?.trim() || "")
    .filter(Boolean);
}

/**
 * 在 source 文本中查找片段序列的最后结尾位置
 * 用于快速精确“锚定”原markdown行
 */
export function findFragmentSequenceInSource(
  source: string,
  fragments: string[]
): number | null {
  let currIdx = 0;
  for (let frag of fragments) {
    const foundIdx = source.indexOf(frag, currIdx);
    if (foundIdx === -1) return null;
    currIdx = foundIdx + frag.length;
  }
  return currIdx;
}

/** 按 DOM 中第 N 个任务勾选框，回写 markdown 源中对应 `- [ ]` / `- [x]` */
export function toggleTaskCheckboxInMarkdown(
  content: string,
  checkboxIndex: number,
  checked: boolean
): string {
  const lines = content.split("\n");
  let taskItemCount = 0;
  const newStatus = checked ? "x" : " ";

  return lines
    .map((line) => {
      const taskMatch = line.match(/^(\s*)(\d+\.\s+|-)\s*\[([ xX])\]\s+(.*)$/);
      if (!taskMatch) return line;

      const [, indent, prefix, , taskText] = taskMatch;
      if (taskItemCount === checkboxIndex) {
        taskItemCount++;
        return `${indent}${prefix} [${newStatus}] ${taskText}`;
      }
      taskItemCount++;
      return line;
    })
    .join("\n");
}

/**
 * 主阅读区勾选：只计 note fence 之外的任务项（与 split 后 body 渲染下标一致）。
 */
export function toggleBodyCheckboxInDescription(
  source: string,
  checkboxIndex: number,
  checked: boolean
): string {
  const segments = partitionTaskDescription(source);
  let remaining = checkboxIndex;
  const newStatus = checked ? "x" : " ";

  for (const seg of segments) {
    if (seg.kind !== "body") continue;
    const lines = seg.text.split("\n");
    let hit = false;
    const nextLines = lines.map((line) => {
      const taskMatch = line.match(/^(\s*)(\d+\.\s+|-)\s*\[([ xX])\]\s+(.*)$/);
      if (!taskMatch) return line;
      if (remaining === 0) {
        remaining = -1;
        hit = true;
        const [, indent, prefix, , taskText] = taskMatch;
        return `${indent}${prefix} [${newStatus}] ${taskText}`;
      }
      remaining -= 1;
      return line;
    });
    if (hit) {
      seg.text = nextLines.join("\n");
      return joinTaskDescription(segments);
    }
  }
  return source;
}

/** 源文半开区间 [start, end) */
export type SourceRange = { start: number; end: number };

export type ApplyHighlightResult =
  | { ok: true; next: string }
  | { ok: false; reason: "empty" | "not_found" };

/**
 * 按源文区间写入后批/原笔标记。跨行拆成多段；含 `=` 或对不齐则不写。
 */
export function applyHighlightMarkupAtRanges(
  source: string,
  ranges: SourceRange[],
  color: PostHighlightColor | null,
): ApplyHighlightResult {
  const pieces = splitAndTrimRanges(source, ranges);
  if (!pieces.length) return { ok: false, reason: "empty" };

  for (let i = 0; i < pieces.length; i++) {
    const { start, end } = pieces[i];
    if (start < 0 || end > source.length || start >= end) return { ok: false, reason: "not_found" };
    if (i > 0 && start < pieces[i - 1].end) return { ok: false, reason: "not_found" };
    if (source.slice(start, end).includes("=")) return { ok: false, reason: "not_found" };
  }

  let next = source;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const { start, end } = pieces[i];
    const wrapped = wrapWithHighlightMarkup(next.slice(start, end), color);
    next = next.slice(0, start) + wrapped + next.slice(end);
  }
  return { ok: true, next };
}

/** 按内文区间拆掉包裹它的 `==` / `==r|g|b:` 标记 */
export function removeHighlightMarkupAtRange(
  source: string,
  inner: SourceRange,
  color: PostHighlightColor | null,
): ApplyHighlightResult {
  const markup = expandToHighlightMarkup(source, inner, color);
  if (!markup) return { ok: false, reason: "not_found" };
  const text = source.slice(inner.start, inner.end);
  if (!text.trim()) return { ok: false, reason: "empty" };
  const next = source.slice(0, markup.start) + text + source.slice(markup.end);
  return { ok: true, next };
}

function splitAndTrimRanges(source: string, ranges: SourceRange[]): SourceRange[] {
  const pieces: SourceRange[] = [];
  const ordered = [...ranges].sort((a, b) => a.start - b.start);
  for (const range of ordered) {
    let i = range.start;
    while (i < range.end) {
      if (source[i] === "\n" || source[i] === "\r") {
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < range.end && source[j] !== "\n" && source[j] !== "\r") j += 1;
      const trimmed = trimRange(source, { start: i, end: j });
      if (trimmed.end > trimmed.start) pieces.push(trimmed);
      i = j;
    }
  }
  return pieces;
}

function trimRange(source: string, range: SourceRange): SourceRange {
  let { start, end } = range;
  while (start < end && /\s/.test(source[start])) start += 1;
  while (end > start && /\s/.test(source[end - 1])) end -= 1;
  return { start, end };
}

function expandToHighlightMarkup(
  source: string,
  inner: SourceRange,
  color: PostHighlightColor | null,
): SourceRange | null {
  if (inner.start < 0 || inner.end > source.length || inner.start >= inner.end) return null;
  if (source.slice(inner.end, inner.end + 2) !== "==") return null;

  const prefix = color ? `==${color}:` : "==";
  const start = inner.start - prefix.length;
  if (start < 0 || source.slice(start, inner.start) !== prefix) return null;
  // 原笔黄不要误吃后批 `==r:`：前缀必须正好是 `==`
  if (!color && /==[rgb]:$/.test(source.slice(Math.max(0, inner.start - 4), inner.start))) return null;
  return { start, end: inner.end + 2 };
}
