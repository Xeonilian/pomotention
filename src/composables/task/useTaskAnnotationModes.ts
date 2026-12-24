import { computed, ref, type Ref } from "vue";
import {
  applyHighlightMarkupAtRanges,
  removeHighlightMarkupAtRange,
} from "@/services/task/taskRecordService";
import {
  appendEmptyNote,
  mapBodyToDescription,
  replaceNoteInner,
  splitTaskNotes,
  type TaskNoteBlock,
} from "@/services/task/taskNoteBlocks";
import { POST_HIGHLIGHT_COLORS, type PostHighlightColor } from "@/core/utils/taskMarkdown";
import {
  descriptionRunsFromRenderedRange,
  renderedOffsetOfPoint,
  renderedOffsetsOfNode,
  renderedTextOf,
} from "@/core/utils/markdownSourceMap";
import { taskService } from "@/services/task/taskService";

export type AnnotationMode = "idle" | "note" | "highlight";
/** 后批笔：三色或擦除 */
export type HighlightTool = PostHighlightColor | "erase";

type CaretPoint = { node: Node; offset: number };

function caretFromPoint(clientX: number, clientY: number): CaretPoint | null {
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    if (!range) return null;
    return { node: range.startContainer, offset: range.startOffset };
  }
  if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (!pos) return null;
    return { node: pos.offsetNode, offset: pos.offset };
  }
  return null;
}

function rangeBetween(a: CaretPoint, b: CaretPoint): Range | null {
  try {
    const left = document.createRange();
    left.setStart(a.node, a.offset);
    left.collapse(true);
    const right = document.createRange();
    right.setStart(b.node, b.offset);
    right.collapse(true);

    const range = document.createRange();
    if (left.compareBoundaryPoints(Range.START_TO_START, right) <= 0) {
      range.setStart(a.node, a.offset);
      range.setEnd(b.node, b.offset);
    } else {
      range.setStart(b.node, b.offset);
      range.setEnd(a.node, a.offset);
    }
    return range;
  } catch {
    return null;
  }
}

function selectRange(range: Range) {
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * 数据页批注：note 模式 / 后批划选（含擦除笔）；写回 Task.description。
 * 笔模式按下即拖，按渲染位置对齐源文后写入。
 */
export function useTaskAnnotationModes(taskId: Ref<number | null | undefined>, getDescription: () => string) {
  const mode = ref<AnnotationMode>("idle");
  const highlightTool = ref<HighlightTool>("r");
  const paintHint = ref<string | null>(null);
  const isPaintDragging = ref(false);

  const split = computed(() => splitTaskNotes(getDescription() || ""));
  const notes = computed<TaskNoteBlock[]>(() => split.value.notes);
  const bodyMarkdown = computed(() => split.value.body);
  const isErasePen = computed(() => mode.value === "highlight" && highlightTool.value === "erase");
  const isPaintPen = computed(() => mode.value === "highlight" && highlightTool.value !== "erase");

  let paintAnchor: CaretPoint | null = null;
  let paintFocus: CaretPoint | null = null;
  let paintRoot: HTMLElement | null = null;
  let paintPointerId: number | null = null;

  function persist(next: string) {
    const id = taskId.value;
    if (id == null) return;
    taskService.updateTask(id, { description: next, synced: false, lastModified: Date.now() });
  }

  function clearPaintSession() {
    paintAnchor = null;
    paintFocus = null;
    paintRoot = null;
    paintPointerId = null;
    isPaintDragging.value = false;
  }

  function setMode(next: AnnotationMode) {
    paintHint.value = null;
    window.getSelection()?.removeAllRanges();
    clearPaintSession();
    if (mode.value === next) {
      mode.value = "idle";
      return;
    }
    mode.value = next;
    if (next === "note" && splitTaskNotes(getDescription() || "").notes.length === 0) {
      persist(appendEmptyNote(getDescription() || ""));
    }
  }

  function toggleNoteMode() {
    setMode(mode.value === "note" ? "idle" : "note");
  }

  function toggleHighlightMode() {
    setMode(mode.value === "highlight" ? "idle" : "highlight");
  }

  function setHighlightTool(tool: HighlightTool) {
    highlightTool.value = tool;
  }

  function commitNote(payload: { index: number; inner: string }) {
    persist(replaceNoteInner(getDescription() || "", payload.index, payload.inner));
  }

  function paintHintFor(reason: "empty" | "not_found") {
    paintHint.value = reason === "empty" ? "请先划选文字" : "无法对应到源文，请重选";
  }

  /** 正文渲染区间 → description 源文段 */
  function descriptionRunsFromRoot(root: HTMLElement, from: number, to: number) {
    const description = getDescription() || "";
    const { body, toDescription } = mapBodyToDescription(description);
    const runs = descriptionRunsFromRenderedRange(renderedTextOf(root), body, toDescription, from, to);
    return { description, runs };
  }

  /** 把当前笔划选区按源文位置写入色标 */
  function paintRangeInRoot(root: HTMLElement): boolean {
    if (!isPaintPen.value || highlightTool.value === "erase") return false;
    if (!paintAnchor || !paintFocus) return false;

    const range = rangeBetween(paintAnchor, paintFocus);
    if (!range || range.collapsed) return false;
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return false;

    const from = renderedOffsetOfPoint(root, range.startContainer, range.startOffset);
    const to = renderedOffsetOfPoint(root, range.endContainer, range.endOffset);
    if (from == null || to == null) {
      paintHintFor("not_found");
      return false;
    }

    const { description, runs } = descriptionRunsFromRoot(root, from, to);
    if (!runs) {
      paintHintFor("not_found");
      window.getSelection()?.removeAllRanges();
      return false;
    }

    const result = applyHighlightMarkupAtRanges(description, runs, highlightTool.value);
    window.getSelection()?.removeAllRanges();
    if (!result.ok) {
      paintHintFor(result.reason);
      return false;
    }
    persist(result.next);
    paintHint.value = null;
    return true;
  }

  /** 擦除笔：点击已有高亮 span，按位置拆掉对应标记 */
  function eraseHighlightFromEvent(ev: MouseEvent, root?: HTMLElement | null): boolean {
    if (!isErasePen.value) return false;
    const target = ev.target;
    if (!(target instanceof Element)) return false;
    if (root && !root.contains(target)) return false;

    const span = target.closest(".highlight-text");
    if (!(span instanceof HTMLElement) || !root || !root.contains(span)) return false;

    const offsets = renderedOffsetsOfNode(root, span);
    if (!offsets) {
      paintHintFor("not_found");
      return false;
    }

    const { description, runs } = descriptionRunsFromRoot(root, offsets.start, offsets.end);
    if (!runs?.length) {
      paintHintFor("not_found");
      return false;
    }

    let color: PostHighlightColor | null = null;
    if (span.classList.contains("highlight-r")) color = "r";
    else if (span.classList.contains("highlight-g")) color = "g";
    else if (span.classList.contains("highlight-b")) color = "b";

    const inner = { start: runs[0].start, end: runs[runs.length - 1].end };
    const result = removeHighlightMarkupAtRange(description, inner, color);
    if (!result.ok) {
      paintHintFor(result.reason);
      return false;
    }
    persist(result.next);
    paintHint.value = null;
    return true;
  }

  function paintPointerDown(event: PointerEvent, root: HTMLElement | null | undefined) {
    if (!isPaintPen.value || !root) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    root.setPointerCapture(event.pointerId);

    paintRoot = root;
    paintPointerId = event.pointerId;
    isPaintDragging.value = true;

    const caret = caretFromPoint(event.clientX, event.clientY);
    if (!caret || !root.contains(caret.node)) {
      paintAnchor = null;
      paintFocus = null;
      return;
    }
    paintAnchor = caret;
    paintFocus = caret;
    const range = rangeBetween(caret, caret);
    if (range) selectRange(range);
  }

  function paintPointerMove(event: PointerEvent) {
    if (!isPaintDragging.value || event.pointerId !== paintPointerId || !paintAnchor || !paintRoot) return;
    event.preventDefault();
    const focus = caretFromPoint(event.clientX, event.clientY);
    if (!focus || !paintRoot.contains(focus.node)) return;
    paintFocus = focus;
    const range = rangeBetween(paintAnchor, focus);
    if (range) selectRange(range);
  }

  function paintPointerUp(event: PointerEvent) {
    if (!isPaintDragging.value || event.pointerId !== paintPointerId) return;
    const root = paintRoot;
    if (root?.hasPointerCapture(event.pointerId)) root.releasePointerCapture(event.pointerId);
    if (paintAnchor && root) {
      const focus = caretFromPoint(event.clientX, event.clientY);
      if (focus && root.contains(focus.node)) paintFocus = focus;
    }
    if (root) paintRangeInRoot(root);
    clearPaintSession();
  }

  return {
    mode,
    highlightTool,
    isErasePen,
    paintHint,
    notes,
    bodyMarkdown,
    postColors: POST_HIGHLIGHT_COLORS,
    toggleNoteMode,
    toggleHighlightMode,
    setHighlightTool,
    commitNote,
    eraseHighlightFromEvent,
    paintPointerDown,
    paintPointerMove,
    paintPointerUp,
  };
}
