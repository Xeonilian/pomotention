import { describe, expect, it } from "vitest";
import { parseMarkdownWithToc } from "@/core/utils/markdownToc";
import {
  alignRenderedTextToSource,
  descriptionRunsFromRenderedRange,
  renderedTextOf,
  sourceRunsFromMap,
} from "@/core/utils/markdownSourceMap";
import { mapBodyToDescription, splitTaskNotes } from "@/services/task/taskNoteBlocks";
import {
  applyHighlightMarkupAtRanges,
  removeHighlightMarkupAtRange,
} from "@/services/task/taskRecordService";

describe("mapBodyToDescription", () => {
  it("matches split body and skips note fences", () => {
    const src = "alpha\n\n:::note\nhidden\n:::\n\nbeta";
    const mapped = mapBodyToDescription(src);
    expect(mapped.body).toBe(splitTaskNotes(src).body);
    expect(mapped.body).toContain("alpha");
    expect(mapped.body).toContain("beta");
    expect(src[mapped.toDescription[mapped.body.indexOf("beta")]]).toBe("b");
  });
});

describe("alignRenderedTextToSource", () => {
  it("skips markdown markers and keeps duplicate order", () => {
    const source = "xx **yy** xx";
    const rendered = "xx yy xx";
    const map = alignRenderedTextToSource(rendered, source);
    expect(map).not.toBeNull();
    expect(source.slice(map![0], map![1] + 1)).toBe("xx");
    expect(map![6]).toBe(source.lastIndexOf("xx"));
  });

  it("aligns lists, quotes, and tables whose html has block whitespace", () => {
    const samples = [
      "- 第一项\n- 第二项里有高亮笔",
      "- [ ] 待办高亮笔\n- [x] 已完成",
      "> 引用里的高亮笔\n\n下一段",
      "| 列 | 值 |\n| --- | --- |\n| 高亮笔 | 1 |",
    ];
    for (const md of samples) {
      const { html } = parseMarkdownWithToc(md);
      const root = document.createElement("div");
      root.innerHTML = html;
      const rendered = renderedTextOf(root);
      expect(alignRenderedTextToSource(rendered, md), md).not.toBeNull();
      const from = rendered.indexOf("高亮笔");
      const { body, toDescription } = mapBodyToDescription(md);
      const runs = descriptionRunsFromRenderedRange(rendered, body, toDescription, from, from + "高亮笔".length);
      const painted = applyHighlightMarkupAtRanges(md, runs!, "r");
      expect(painted.ok, md).toBe(true);
      if (painted.ok) expect(painted.next).toContain("==r:高亮笔==");
    }
  });

  it("aligns parsed html text for bold, link, and paragraphs", () => {
    const md = "Hello **world**\n\nSee [docs](https://ex.com) xx and xx";
    const { html } = parseMarkdownWithToc(md);
    const root = document.createElement("div");
    root.innerHTML = html;
    const rendered = renderedTextOf(root);
    expect(alignRenderedTextToSource(rendered, md)).not.toBeNull();

    const link = root.querySelector("a");
    const text = link?.firstChild;
    expect(text?.nodeType).toBe(Node.TEXT_NODE);
    const from = rendered.indexOf("docs");
    const { body, toDescription } = mapBodyToDescription(md);
    const runs = descriptionRunsFromRenderedRange(rendered, body, toDescription, from, from + "docs".length);
    const painted = applyHighlightMarkupAtRanges(md, runs!, "r");
    expect(painted.ok).toBe(true);
    if (painted.ok) expect(painted.next).toBe("Hello **world**\n\nSee [==r:docs==](https://ex.com) xx and xx");
  });
});

describe("highlight ranges", () => {
  it("wraps the second duplicate by source range", () => {
    const source = "xx yy xx";
    const r = applyHighlightMarkupAtRanges(source, [{ start: 6, end: 8 }], "g");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.next).toBe("xx yy ==g:xx==");
  });

  it("wraps visible text inside bold markers", () => {
    const source = "Hello **world**";
    const r = applyHighlightMarkupAtRanges(source, [{ start: 8, end: 13 }], "r");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.next).toBe("Hello **==r:world==**");
  });

  it("splits a cross-paragraph range", () => {
    const source = "foo\n\nbar";
    const r = applyHighlightMarkupAtRanges(source, [{ start: 0, end: 8 }], "b");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.next).toBe("==b:foo==\n\n==b:bar==");
  });

  it("unwraps by inner range even when the same text repeats", () => {
    const source = "==r:x== y ==r:x==";
    const second = source.lastIndexOf("x");
    const r = removeHighlightMarkupAtRange(source, { start: second, end: second + 1 }, "r");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.next).toBe("==r:x== y x");
  });

  it("maps a rendered selection onto description runs", () => {
    const source = "aa **bb** aa";
    const { body, toDescription } = mapBodyToDescription(source);
    const rendered = "aa bb aa";
    const runs = descriptionRunsFromRenderedRange(rendered, body, toDescription, 6, 8);
    expect(runs).toEqual([{ start: 10, end: 12 }]);
    const painted = applyHighlightMarkupAtRanges(source, runs!, "r");
    expect(painted.ok).toBe(true);
    if (painted.ok) expect(painted.next).toBe("aa **bb** ==r:aa==");
  });

  it("does not wrap across a note fence", () => {
    const source = "aaa\n\n:::note\nx\n:::\n\nbbb";
    const { body, toDescription } = mapBodyToDescription(source);
    const rendered = "aaabbb";
    const runs = descriptionRunsFromRenderedRange(rendered, body, toDescription, 0, rendered.length);
    expect(runs?.some((r) => source.slice(r.start, r.end).includes(":::"))).toBe(false);
    const painted = applyHighlightMarkupAtRanges(source, runs!, "r");
    expect(painted.ok).toBe(true);
    if (painted.ok) {
      expect(painted.next).toContain("==r:aaa==");
      expect(painted.next).toContain("==r:bbb==");
      expect(painted.next).toContain(":::note\nx\n:::");
    }
  });
});

describe("sourceRunsFromMap", () => {
  it("breaks runs at skipped markup", () => {
    const map = alignRenderedTextToSource("ab", "a**b")!;
    expect(sourceRunsFromMap(map, 0, 2)).toEqual([
      { start: 0, end: 1 },
      { start: 3, end: 4 },
    ]);
  });
});
