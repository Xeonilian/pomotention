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

/** 色相锚点：青柠/青绿靠近 green，避免落到 blue */
const HUE_ANCHORS: { key: Exclude<TagDotPalette, "black">; h: number }[] = [
  { key: "red", h: 0 },
  { key: "orange", h: 30 },
  { key: "yellow", h: 52 },
  { key: "green", h: 130 },
  { key: "blue", h: 220 },
  { key: "purple", h: 295 },
];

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

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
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

function hueDist(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** 按色相就近锚点；青柠~青绿归 green，真蓝才 blue */
export function classifyTagDotPalette(raw?: string | null): TagDotPalette {
  if (!raw) return "black";
  const rgb = parseCssColor(raw);
  if (!rgb) return "black";
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  // 近灰 / 近白 / 近黑：当未设色
  if (s < 0.1 || l > 0.94 || l < 0.1) return "black";

  // 青柠～青绿（约 70–185）硬归 green，避免字色偏青被判蓝
  if (h >= 70 && h < 185) return "green";

  let best: TagDotPalette = "blue";
  let bestD = Infinity;
  for (const a of HUE_ANCHORS) {
    const d = hueDist(h, a.h);
    if (d < bestD) {
      bestD = d;
      best = a.key;
    }
  }
  return best;
}

/** 优先背景色归类（与 TagRenderer 观感一致），无底色再用字色 */
export function tagToDotColorCss(tag?: { color?: string; backgroundColor?: string } | null): string {
  if (!tag) return PALETTE_CSS.black;
  const sample = tag.backgroundColor?.trim() || tag.color?.trim();
  if (!sample) return PALETTE_CSS.black;
  return PALETTE_CSS[classifyTagDotPalette(sample)];
}
