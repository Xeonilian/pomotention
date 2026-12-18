<template>
  <div class="long-view">
    <div class="long-header">
      <div class="long-title-row">
        <span class="long-title" :title="title">{{ title }}</span>
        <TagRenderer
          v-if="tagId != null"
          class="long-tag"
          :tag-ids="[tagId]"
          :is-closeable="false"
          :display-length="3"
          size="tiny"
          title="智能标签"
        />
      </div>
      <button type="button" class="long-close" aria-label="关闭" @click="emit('close')">
        <n-icon :size="16"><Dismiss20Regular /></n-icon>
      </button>
    </div>

    <div v-if="metaParts.length" class="long-meta">
      <span v-for="(part, i) in metaParts" :key="i" class="long-meta-item">{{ part }}</span>
    </div>

    <div v-if="showYearDots && dots.length" class="long-dots">
      <span
        v-for="d in dots"
        :key="d.iso"
        class="long-dot"
        :class="{ 'is-done': d.done }"
        :style="d.done ? { backgroundColor: color } : undefined"
        :title="d.iso"
      />
    </div>

    <div class="long-detail">
      <ChartMetricDetailTable :table="detailTable" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { NIcon } from "naive-ui";
import { Dismiss20Regular } from "@vicons/fluent";
import type { ProjectYearDot } from "@/services/chart/reviewStatsService";
import type { MetricDetailTable } from "@/services/chart/monthMetricDetailRows";
import type { RepeatFreq } from "@/services/project/repeatRule";
import ChartMetricDetailTable from "@/components/chart/ChartMetricDetailTable.vue";
import TagRenderer from "@/components/TagSystem/TagRenderer.vue";

const FREQ_LABEL: Record<RepeatFreq, string> = {
  daily: "每日",
  weekly: "每周",
  monthly: "每月",
  yearly: "每年",
};

const STATUS_LABEL: Record<string, string> = {
  "": "进行中",
  ongoing: "进行中",
  done: "已完成",
  cancelled: "已取消",
};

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
  freq?: RepeatFreq;
  status?: string;
  /** 本月已做次数 */
  monthDoneCount: number;
  /** 累计完成次数（根活动 done） */
  totalDoneCount: number;
  detailTable: MetricDetailTable;
}>();

const emit = defineEmits<{
  close: [];
}>();

const metaParts = computed(() => {
  const parts: string[] = [];
  if (props.startIso) parts.push(`起始 ${props.startIso}`);
  if (props.untilIso) parts.push(`至 ${props.untilIso}`);
  if (props.freq) parts.push(FREQ_LABEL[props.freq] ?? props.freq);
  parts.push(STATUS_LABEL[props.status ?? ""] ?? "进行中");
  parts.push(`本月 ${props.monthDoneCount} 次`);
  parts.push(`累计 ${props.totalDoneCount} 次`);
  return parts;
});
</script>

<style scoped>
.long-view {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  flex: 0 0 auto;
  padding: 10px 0;
  border-radius: 10px;
  background: transparent;
  box-sizing: border-box;
}

.long-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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
  gap: 4px 10px;
  font-size: 12px;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}

.long-meta-item::before {
  content: "·";
  margin-right: 10px;
  opacity: 0.45;
}

.long-meta-item:first-child::before {
  content: none;
  margin: 0;
}

.long-dots {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  align-content: flex-start;
}

.long-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #e4e7ec;
  flex-shrink: 0;
}

.long-dot.is-done {
  background: rgba(100, 140, 200, 0.85);
}

.long-detail {
  min-width: 0;
  max-height: 220px;
  overflow: auto;
}

.long-detail :deep(.detail-table-wrap) {
  flex: none;
  min-height: 80px;
}

.long-detail :deep(.detail-table) {
  height: auto;
  min-height: 0;
}
</style>
