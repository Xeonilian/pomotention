<template>
  <div class="long-view">
    <div class="long-header">
      <span class="long-title">{{ title }}</span>
      <button type="button" class="long-close" @click="emit('close')">关闭</button>
    </div>
    <p class="long-hint">本年分布（有点 = 当天有完成/推进）</p>
    <div class="long-dots">
      <span
        v-for="d in dots"
        :key="d.iso"
        class="long-dot"
        :class="{ 'is-done': d.done }"
        :style="d.done ? { backgroundColor: color } : undefined"
        :title="d.iso"
      />
    </div>
    <div class="long-meta">{{ doneDays }} / {{ dots.length }} 天</div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { ProjectYearDot } from "@/services/chart/reviewStatsService";

const props = defineProps<{
  title: string;
  color: string;
  dots: ProjectYearDot[];
}>();

const emit = defineEmits<{
  close: [];
}>();

const doneDays = computed(() => props.dots.filter((d) => d.done).length);
</script>

<style scoped>
.long-view {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  height: 100%;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--color-background-light-light, #f6f8fa);
  box-sizing: border-box;
}

.long-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.long-title {
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.long-close {
  border: none;
  background: transparent;
  font-size: 12px;
  color: var(--color-text-secondary);
  cursor: pointer;
  flex-shrink: 0;
}

.long-close:hover {
  color: var(--color-text-primary);
}

.long-hint {
  margin: 0;
  font-size: 12px;
  color: var(--color-text-secondary);
}

.long-dots {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  overflow: auto;
  min-height: 0;
  flex: 1;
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

.long-meta {
  font-size: 12px;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
}
</style>
