// 智能标签色 → 主题饱和 token（点阵不用浅底）

export type TagDotPalette = "red" | "orange" | "yellow" | "green" | "blue" | "purple" | "black";

const PALETTE_CSS: Record<TagDotPalette, string> = {
  red: "var(--color-red)",
  orange: "var(--color-orange)",
  yellow: "var(--color-yellow-dark)",
  green: "var(--color-green)",
  blue: "var(--color-blue)",
  purple: "var(--color-purple)",
  /** 未设 / 近黑灰 */
  black: "var(--color-text-primary)",
};

function parseCssColor(raw: string): { r: number; g: number; b: number } | null {
  const s = raw.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hex) {
    let h = hex[1]!;
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  if (rgb) {
    return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
  }
  return null;
}

function rgbToHue(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case R:
      h = ((G - B) / d + (G < B ? 6 : 0)) * 60;
      break;
    case G:
      h = ((B - R) / d + 2) * 60;
      break;
    default:
      h = ((R - G) / d + 4) * 60;
      break;
  }
  return { h, s, l };
}

/** 按色相归到红/橙/黄/绿/蓝/紫；无色或近灰黑 → black */
export function classifyTagDotPalette(raw?: string | null): TagDotPalette {
  if (!raw) return "black";
  const rgb = parseCssColor(raw);
  if (!rgb) return "black";
  const { h, s, l } = rgbToHue(rgb.r, rgb.g, rgb.b);
  // 近灰 / 近白 / 近黑：当未设色
  if (s < 0.12 || l > 0.92 || l < 0.12) return "black";
  if (h < 18 || h >= 345) return "red";
  if (h < 42) return "orange";
  if (h < 75) return "yellow";
  if (h < 165) return "green";
  if (h < 255) return "blue";
  return "purple";
}

/** 优先用 tag.color（字色），浅底 backgroundColor 只作兜底采样 */
export function tagToDotColorCss(tag?: { color?: string; backgroundColor?: string } | null): string {
  if (!tag) return PALETTE_CSS.black;
  const sample = tag.color || tag.backgroundColor;
  return PALETTE_CSS[classifyTagDotPalette(sample)];
}
