<template>
  <span class="project-color-dot-wrap" @click.stop @pointerdown.stop>
    <span
      class="project-color-dot"
      :class="{ 'is-empty': !color, 'has-letter': !!letter }"
      :style="dotStyle"
      :title="letter ? `项目色 · ${letter}` : '项目色'"
    >
      <span v-if="letter" class="project-color-dot__letter">{{ letter }}</span>
    </span>
    <!-- 真正的 naive 触发器盖在圈上，避免外层 popover 套一层再被 Attach 当外点关掉 -->
    <n-color-picker
      class="project-color-dot-picker"
      v-stamp-field="formField(pickerFieldId)"
      :value="pickerValue"
      :show-alpha="false"
      :to="pickerTo"
      placement="bottom"
      @update:value="onPick"
    />
  </span>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from "vue";
import { NColorPicker } from "naive-ui";
import { formField } from "@/core/utils/formField";

const props = withDefaults(
  defineProps<{
    color?: string | null;
    letter?: string;
  }>(),
  { color: null, letter: "" },
);

const emit = defineEmits<{
  pick: [color: string];
}>();

const pickerHost = ref<HTMLElement | null>(null);
const pickerFieldId = `project-color-${useId()}`;
const pickerTo = computed(() => pickerHost.value ?? true);
const pickerValue = computed(() => props.color || "#2080f0");
const letterColor = computed(() => (props.color ? contrastLetterColor(props.color) : undefined));
const dotStyle = computed(() => {
  if (!props.color) return undefined;
  return { backgroundColor: props.color, borderColor: props.color, color: letterColor.value };
});

/** 浅底用深字、深底用白字，避免纯白 D 融进浅色圈 */
function contrastLetterColor(color: string): string {
  const rgb = parseCssRgb(color);
  if (!rgb) return "#333";
  const luma = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
  return luma > 0.6 ? "#333" : "#fff";
}

function parseCssRgb(color: string): { r: number; g: number; b: number } | null {
  const raw = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw);
  if (hex) {
    const h = hex[1]!.length === 3 ? hex[1]!.split("").map((c) => c + c).join("") : hex[1]!;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(raw);
  if (!rgb) return null;
  const a = rgb[4] == null ? 1 : Number(rgb[4]);
  // 半透明底按铺在白底上估算明度
  const mix = (c: number) => Math.round(c * a + 255 * (1 - a));
  return { r: mix(Number(rgb[1])), g: mix(Number(rgb[2])), b: mix(Number(rgb[3])) };
}

function onPick(color: string) {
  if (!color) return;
  emit("pick", color);
}

onMounted(() => {
  // 面板挂到独立宿主，样式只打这一路，不误伤 Tag / 设置页取色器
  const el = document.createElement("div");
  el.className = "project-color-picker-host";
  document.body.appendChild(el);
  pickerHost.value = el;
});

onUnmounted(() => {
  pickerHost.value?.remove();
  pickerHost.value = null;
});
</script>

<style scoped>
.project-color-dot-wrap {
  position: relative;
  display: inline-flex;
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: 50%;
}

.project-color-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1px solid var(--color-text-secondary, #999);
  background: transparent;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  pointer-events: none;
}

.project-color-dot.is-empty {
  background: transparent;
}

.project-color-dot__letter {
  font-size: 8px;
  font-weight: 700;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  color: inherit;
}

.project-color-dot.is-empty .project-color-dot__letter {
  color: var(--color-text-primary, #333);
}

.project-color-dot-picker {
  position: absolute;
  inset: 0;
  width: 14px !important;
  height: 14px !important;
  opacity: 0;
}

/* 只留点击热区，藏掉 naive 触发器上的色块、棋盘和色值字 */
.project-color-dot-picker :deep(.n-color-picker-trigger),
.project-color-dot-picker :deep(.n-color-picker-trigger__fill),
.project-color-dot-picker :deep(.n-color-picker-trigger__value),
.project-color-dot-picker :deep(.n-color-picker-checkboard) {
  width: 14px;
  height: 14px;
  cursor: pointer;
  opacity: 0;
}
</style>

<!-- 只作用于项目色取色宿主；须高于 Activity Attach 的 10001 -->
<style>
.project-color-picker-host {
  position: relative;
  z-index: 10020;
}

.project-color-picker-host .v-binder-follower-container {
  z-index: 10020 !important;
}

/* 手机：取色面板居中，避免贴边被挡 */
@media (max-width: 768px) {
  .project-color-picker-host .v-binder-follower-container {
    position: fixed !important;
    left: 50% !important;
    top: 50% !important;
    transform: translate(-50%, -50%) !important;
  }

  .project-color-picker-host .n-color-picker-panel {
    max-width: min(90vw, 300px);
  }
}
</style>
