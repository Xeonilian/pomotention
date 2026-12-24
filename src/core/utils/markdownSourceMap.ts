type TextRange = { start: number; end: number };

/**
 * 渲染纯文本逐字对齐 Markdown 源：对不上的源文字符视为标记并跳过。
 * 重复句按出现顺序吃进，不要求全文唯一。
 */
export function alignRenderedTextToSource(rendered: string, source: string): number[] | null {
  const map: number[] = [];
  let s = 0;
  let last = -1;
  for (let r = 0; r < rendered.length; r++) {
    const ch = rendered[r];
    let found = s;
    while (found < source.length && source[found] !== ch) found += 1;
    if (found < source.length) {
      map.push(found);
      last = found;
      s = found + 1;
      continue;
    }
    // 块级标签之间的空白文本节点：源文里没有对应字符
    if (/\s/.test(ch)) {
      map.push(Math.max(last, 0));
      continue;
    }
    return null;
  }
  return map;
}

/** 把对齐后的渲染区间收成源文连续段（中间的 Markdown 标记会断开） */
export function sourceRunsFromMap(map: number[], from: number, to: number): TextRange[] {
  let start = from;
  let end = to;
  if (start > end) [start, end] = [end, start];
  if (start === end || start < 0 || end > map.length) return [];

  const runs: TextRange[] = [];
  let runStart = map[start];
  let prev = map[start];
  for (let i = start + 1; i < end; i++) {
    const cur = map[i];
    if (cur === prev) continue;
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    runs.push({ start: runStart, end: prev + 1 });
    runStart = cur;
    prev = cur;
  }
  runs.push({ start: runStart, end: prev + 1 });
  return runs;
}

/** 块级标签之间的空白文本节点不是正文，对齐和偏移都跳过 */
function isStructuralWhitespace(node: Node): boolean {
  return node.nodeType === Node.TEXT_NODE && !(node.textContent || "").trim();
}

/** 只拼接正文文本节点，跳过列表 / 表格等块之间的空白 */
export function renderedTextOf(root: Node): string {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let out = "";
  let current = walker.nextNode();
  while (current) {
    if (!isStructuralWhitespace(current)) out += current.textContent ?? "";
    current = walker.nextNode();
  }
  return out;
}

export function renderedOffsetOfPoint(root: HTMLElement, node: Node, offset: number): number | null {
  if (node !== root && !root.contains(node)) return null;
  const range = document.createRange();
  range.selectNodeContents(root);
  try {
    range.setEnd(node, offset);
  } catch {
    return null;
  }
  const holder = document.createElement("div");
  holder.appendChild(range.cloneContents());
  return renderedTextOf(holder).length;
}

export function renderedOffsetsOfNode(root: HTMLElement, node: Node): TextRange | null {
  const start = renderedOffsetOfPoint(root, node, 0);
  const endOffset = node.nodeType === Node.TEXT_NODE ? (node.textContent?.length ?? 0) : node.childNodes.length;
  const end = renderedOffsetOfPoint(root, node, endOffset);
  if (start == null || end == null || end < start) return null;
  return { start, end };
}

/** 渲染区间 → body 源文段 → description 源文段 */
export function descriptionRunsFromRenderedRange(
  rendered: string,
  body: string,
  bodyToDescription: number[],
  from: number,
  to: number,
): TextRange[] | null {
  const map = alignRenderedTextToSource(rendered, body);
  if (!map) return null;
  const bodyRuns = sourceRunsFromMap(map, from, to);
  const descRuns: TextRange[] = [];
  for (const run of bodyRuns) {
    if (run.start < 0 || run.end - 1 >= bodyToDescription.length) return null;
    let start = run.start;
    for (let i = run.start + 1; i <= run.end; i++) {
      const split = i === run.end || bodyToDescription[i] !== bodyToDescription[i - 1] + 1;
      if (!split) continue;
      descRuns.push({
        start: bodyToDescription[start],
        end: bodyToDescription[i - 1] + 1,
      });
      start = i;
    }
  }
  return descRuns;
}
