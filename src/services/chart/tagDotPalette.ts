// 项目点阵直接用标签底色，不再投影到主题色

const FALLBACK = "var(--color-text-primary)";

/** 优先标签底色，没有再用字色 */
export function tagToDotColorCss(tag?: { color?: string; backgroundColor?: string } | null): string {
  if (!tag) return FALLBACK;
  const bg = tag.backgroundColor?.trim();
  if (bg) return bg;
  const fg = tag.color?.trim();
  if (fg) return fg;
  return FALLBACK;
}
