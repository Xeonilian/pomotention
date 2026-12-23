<template>
  <div class="long-view" :class="{ 'is-mobile': isMobile }">
    <div class="long-header">
      <div class="long-title-row">
        <span class="long-title" :title="title">{{ title }}</span>
        <TagRenderer
          v-if="tagId != null"
          class="long-tag"
          :tag-ids="[tagId]"
          :is-closeable="false"
          :display-length="isMobile ? null : 3"
          size="tiny"
          title="智能标签"
        />
      </div>
      <button type="button" class="long-close" aria-label="关闭" @click="emit('close')">
        <n-icon :size="16"><Dismiss20Regular /></n-icon>
      </button>
    </div>

    <div v-if="freqLabel || metaParts.length" class="long-meta">
      <n-tag v-if="freqLabel" size="tiny" :bordered="false" class="long-freq-tag">{{ freqLabel }}</n-tag>
      <span v-for="(part, i) in metaParts" :key="i" class="long-meta-item">{{ part }}</span>
    </div>

    <div
      v-if="showYearDots && dots.length"
      ref="dotsRef"
      class="long-dots"
      :class="{ 'is-capped': dotsCapped }"
      :style="capHeight ? { maxHeight: capHeight } : undefined"
    >
      <span
        v-for="d in dots"
        :key="d.iso"
        class="long-dot"
        :class="{ 'is-done': d.done, 'is-month': inSelectedMonth(d.iso), 'is-due': d.scheduled }"
        :style="dotStyle(d)"
        :title="d.iso"
      />
    </div>

    <div class="long-detail">
      <ProjectMonthDetailTable :rows="detailRows" :selected-activity-id="selectedActivityId" @select="emit('select-row', $event)" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { NIcon, NTag } from "naive-ui";
import { Dismiss20Regular } from "@vicons/fluent";
import type { ProjectYearDot } from "@/services/chart/reviewStatsService";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";
import type { RepeatFreq } from "@/services/project/repeatRule";
import ProjectMonthDetailTable from "@/components/chart/ProjectMonthDetailTable.vue";
import TagRenderer from "@/components/TagSystem/TagRenderer.vue";
import { useDevice } from "@/composables/platform/useDevice";

const props = defineProps<{
  title: string;
  color: string;
  dots: ProjectYearDot[];
  /** monthly / yearly 不展示年点阵 */
  showYearDots: boolean;
  /** 智能标签 id，走 TagRenderer */
  tagId?: number;
  /** 起始 ISO */
  startIso?: string;
  untilIso?: string | null;
  /** 当前选中月起止；当月未做用灰实心 */
  monthStartIso?: string;
  monthEndIso?: string;
  freq?: RepeatFreq;
  /** 本月已做次数 */
  monthDoneCount: number;
  /** 本月应到次数；无周期为 0 */
  expectedCount: number;
  /** 有周期：done/expected；无周期：null */
  completionRate: number | null;
  detailRows: ProjectMonthDetailRow[];
  selectedActivityId?: number | null;
}>();

const emit = defineEmits<{
  close: [];
  "select-row": [row: ProjectMonthDetailRow];
}>();

const freqLabel = computed(() => props.freq ?? "");

/** 无说明文字：起止日期、完成/应到、百分比 */
const metaParts = computed(() => {
  const parts: string[] = [];
  if (props.startIso) parts.push(props.startIso);
  if (props.untilIso) parts.push(props.untilIso);
  if (props.expectedCount > 0) parts.push(`${props.monthDoneCount}/${props.expectedCount}`);
  if (props.completionRate != null) parts.push(`${Math.round(props.completionRate * 100)}%`);
  return parts;
});

const { isMobile } = useDevice();
const dotsRef = ref<HTMLElement | null>(null);
const capHeight = ref<string | null>(null);
/** 桌面 365；手机半年 183。无结束且超过上限：高度定在上限点，其余滚动 */
const dotCap = computed(() => (isMobile.value ? 183 : 365));
const dotsCapped = computed(() => props.showYearDots && props.untilIso == null && props.dots.length > dotCap.value);

function inSelectedMonth(iso: string): boolean {
  const start = props.monthStartIso;
  const end = props.monthEndIso;
  return start != null && end != null && iso >= start && iso <= end;
}

/** 做了实心项目色；当月未做灰实心；月外安排日未做：同色空心边框 */
function dotStyle(d: ProjectYearDot): Record<string, string> | undefined {
  if (d.done) return { backgroundColor: props.color, borderColor: props.color };
  if (inSelectedMonth(d.iso)) return undefined;
  if (d.scheduled) return { backgroundColor: "transparent", borderColor: props.color };
  return undefined;
}

function measureCap() {
  const el = dotsRef.value;
  if (!el || !dotsCapped.value) {
    capHeight.value = null;
    return;
  }
  const mark = el.children[dotCap.value - 1] as HTMLElement | undefined;
  if (!mark) {
    capHeight.value = null;
    return;
  }
  capHeight.value = `${mark.offsetTop + mark.offsetHeight}px`;
}

watch(
  () => [props.dots.length, props.untilIso, props.showYearDots, dotCap.value] as const,
  async () => {
    await nextTick();
    measureCap();
  },
);

let dotsRo: ResizeObserver | null = null;

function bindDotsObserver(el: HTMLElement | null) {
  dotsRo?.disconnect();
  dotsRo = null;
  if (!el) return;
  dotsRo = new ResizeObserver(() => measureCap());
  dotsRo.observe(el);
  measureCap();
}

onMounted(() => bindDotsObserver(dotsRef.value));
watch(dotsRef, (el) => bindDotsObserver(el));
onBeforeUnmount(() => {
  dotsRo?.disconnect();
  dotsRo = null;
});
</script>

<style scoped>
.long-view {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  padding: 10px 0 0;
  border-radius: 10px;
  background: transparent;
  box-sizing: border-box;
}

.long-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}

.long-title-row {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
}

.long-title {
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.long-tag {
  flex-shrink: 0;
}

.long-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  padding: 2px;
  color: var(--color-text-secondary);
  cursor: pointer;
  flex-shrink: 0;
  border-radius: 4px;
}

.long-close:hover {
  color: var(--color-text-primary);
  background: rgba(0, 0, 0, 0.04);
}

.long-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5em;
  font-size: 12px;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.long-freq-tag {
  flex-shrink: 0;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 10px;
  line-height: 1.2;
  height: auto;
  min-width: 0;
  padding: 0 3px;
  margin: 0;
}

.long-dots {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  align-content: flex-start;
  flex-shrink: 0;
}

.long-dots.is-capped {
  overflow-x: hidden;
  overflow-y: auto;
}

/* 手机封顶后仍可滑，条隐藏 */
.long-view.is-mobile .long-dots.is-capped {
  scrollbar-width: none;
}

.long-view.is-mobile .long-dots.is-capped::-webkit-scrollbar {
  display: none;
}

.long-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: transparent;
  border: 1.5px solid var(--color-background-dark);
  flex-shrink: 0;
  box-sizing: border-box;
}

.long-dot.is-done {
  background: var(--color-blue);
  border-color: var(--color-blue);
}

/* 当月未做：灰实心 */
.long-dot.is-month:not(.is-done) {
  background: var(--color-background-dark);
  border-color: var(--color-background-dark);
}

.long-detail {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  margin-bottom: 10px;
}

/* 窄屏底栏随内容增高，明细跟页滚，避免 overflow 裁掉表体 */
@media (max-width: 900px) {
  .long-detail {
    flex: 0 0 auto;
    min-height: auto;
    overflow: visible;
  }
}
</style>
