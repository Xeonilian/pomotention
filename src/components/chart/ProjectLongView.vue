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

    <div v-if="showYearDots && dots.length" class="long-dots">
      <template v-for="item in dotItems" :key="item.key">
        <button
          v-if="item.type === 'dot'"
          type="button"
          class="long-dot"
          :class="{ 'is-done': item.dot.done, 'is-due': item.dot.scheduled }"
          :style="dotStyle(item.dot)"
          :title="item.dot.jumpIso"
          @click="emit('select-dot', item.dot.jumpIso)"
        />
        <button
          v-else
          type="button"
          class="long-month"
          :title="item.month"
          @click="emit('select-dot', `${item.month}-01`)"
        >
          {{ item.letter }}
        </button>
      </template>
    </div>

    <div class="long-detail">
      <ProjectMonthDetailTable :rows="detailRows" :selected-activity-id="selectedActivityId" @select="emit('select-row', $event)" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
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
  /** 有长线点才画 */
  showYearDots: boolean;
  /** 智能标签 id，走 TagRenderer */
  tagId?: number;
  /** 起始 ISO */
  startIso?: string;
  untilIso?: string | null;
  freq?: RepeatFreq;
  /** 本月已做次数 */
  monthDoneCount: number;
  /** 本月应到次数；无周期为 0 */
  expectedCount: number;
  /** 有周期：done/expected；无周期：当前月手填，未填则 null */
  completionRate: number | null;
  detailRows: ProjectMonthDetailRow[];
  selectedActivityId?: number | null;
}>();

const emit = defineEmits<{
  close: [];
  "select-row": [row: ProjectMonthDetailRow];
  "select-dot": [jumpIso: string];
}>();

const freqLabel = computed(() => props.freq ?? "");

/** 与热图同一套月份首字母 */
const MONTH_LETTER = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

type LongDotItem =
  | { type: "dot"; key: string; dot: ProjectYearDot }
  | { type: "month"; key: string; month: string; letter: string };

/** 日/周/无周期按天：月份变化时插入灰色首字母；月/年本身已按月年一颗 */
const insertMonthLetter = computed(() => props.freq !== "monthly" && props.freq !== "yearly");

const dotItems = computed<LongDotItem[]>(() => {
  const items: LongDotItem[] = [];
  let lastMonth = "";
  for (const d of props.dots) {
    const month = d.iso.slice(0, 7);
    if (insertMonthLetter.value && month !== lastMonth) {
      const m = Number(month.slice(5, 7)) - 1;
      items.push({ type: "month", key: `month-${month}`, month, letter: MONTH_LETTER[m] ?? "" });
    }
    items.push({ type: "dot", key: d.iso, dot: d });
    lastMonth = month;
  }
  return items;
});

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

/** 与当月点阵同一套：做了实心；安排日未做同色空心；没色则空圈，已做灰实心 */
function dotStyle(d: ProjectYearDot): Record<string, string> | undefined {
  const c = props.color;
  if (!c) {
    if (d.done) return { backgroundColor: "var(--color-background-dark)", borderColor: "var(--color-background-dark)" };
    return undefined;
  }
  if (d.done) return { backgroundColor: c, borderColor: c };
  if (d.scheduled) return { backgroundColor: "transparent", borderColor: c };
  return undefined;
}
</script>

<style scoped>
.long-view {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  padding: 2px 0 0;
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
  /* 高度不够时在点阵内滚，不把多出来的天藏掉 */
  flex: 0 1 auto;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
}

/* 手机跟页滚，不在点阵里再出竖条 */
.long-view.is-mobile .long-dots {
  overflow: visible;
  scrollbar-width: none;
}

.long-view.is-mobile .long-dots::-webkit-scrollbar {
  display: none;
}

.long-dot {
  width: 8px;
  height: 8px;
  padding: 0;
  border-radius: 50%;
  background: transparent;
  border: 1.5px solid var(--color-background-dark);
  flex-shrink: 0;
  box-sizing: border-box;
  cursor: pointer;
}

/* 电脑上展开圈边线收细一点 */
.long-view:not(.is-mobile) .long-dot {
  border-width: 1.3px;
}

.long-dot.is-done {
  border-style: solid;
}

/* 换月首字母：与点同大的灰圈，避免把后面的点挤歪 */
.long-month {
  width: 8px;
  height: 8px;
  flex: 0 0 8px;
  padding: 0;
  border: none;
  border-radius: 50%;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 7px;
  font-weight: 600;
  line-height: 8px;
  color: var(--color-text-secondary);
  background: var(--color-background-light);
  cursor: pointer;
}

.long-detail {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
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
