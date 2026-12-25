// 按选择器记下/恢复滚动位置；同类节点用序号区分
import { nextTick } from "vue";

function nodesFor(root: HTMLElement, sel: string): HTMLElement[] {
  const list = [...root.querySelectorAll(sel)] as HTMLElement[];
  if (root.matches(sel)) list.unshift(root);
  return list;
}

export function readScroll(root: HTMLElement | null, selectors: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  if (!root) return out;
  for (const sel of selectors) {
    nodesFor(root, sel).forEach((node, i) => {
      out[`${sel}#${i}`] = node.scrollTop;
    });
  }
  return out;
}

export function writeScroll(root: HTMLElement | null, saved: Record<string, number>) {
  if (!root) return;
  for (const [key, top] of Object.entries(saved)) {
    const cut = key.lastIndexOf("#");
    if (cut < 0) continue;
    const sel = key.slice(0, cut);
    const i = Number(key.slice(cut + 1));
    const el = nodesFor(root, sel)[i];
    if (el) el.scrollTop = top;
  }
}

/** 等列表撑开后再写滚动，避免高度不够掉回顶部 */
export async function restoreScroll(root: HTMLElement | null, saved: Record<string, number>) {
  await nextTick();
  writeScroll(root, saved);
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  writeScroll(root, saved);
  // 首页 planner 是异步组件，再补一次
  await new Promise<void>((resolve) => window.setTimeout(resolve, 80));
  writeScroll(root, saved);
}
