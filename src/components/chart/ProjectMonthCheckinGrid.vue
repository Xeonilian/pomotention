<template>
  <div class="checkin-grid">
    <div class="checkin-header">
      <span class="checkin-title">项目打卡</span>
    </div>

    <div v-if="!rows.length" class="checkin-empty">本月暂无项目进度</div>

    <div v-else class="checkin-scroll">
      <button
        v-for="row in rows"
        :key="row.projectId"
        type="button"
        class="checkin-row"
        :class="{ 'is-selected': row.projectId === selectedId }"
        :style="dayRowStyle"
        @click="emit('select', row.projectId)"
      >
        <span class="checkin-name" :title="row.title">{{ row.title }}</span>
        <span
          v-for="(cell, i) in row.cells"
          :key="dayIsos[i]"
          class="checkin-dot"
          :class="`is-${cell}`"
          :style="dotStyle(row, cell)"
          :title="`${dayIsos[i]} · ${cellLabel(cell)}`"
        />
        <span class="checkin-stats">
          <template v-if="row.kind === 'cyclic'">
            {{ row.doneCount }}次
            <template v-if="row.completionRate != null">
              · {{ Math.round(row.completionRate * 100) }}%
            </template>
          </template>
          <template v-else>{{ row.doneCount }} 天</template>
        </span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { CheckinCell, MonthCheckinRow } from "@/services/chart/reviewStatsService";
import { useTagStore } from "@/stores/useTagStore";

const props = defineProps<{
  dayIsos: string[];
  rows: MonthCheckinRow[];
  selectedId: number | null;
}>();

const emit = defineEmits<{
  select: [projectId: number];
}>();

const tagStore = useTagStore();

const dayRowStyle = computed(() => ({
  gridTemplateColumns: `minmax(72px, 0.9fr) repeat(${props.dayIsos.length}, 14px) minmax(64px, 0.7fr)`,
}));

function colorFor(row: MonthCheckinRow): string {
  if (row.tagId == null) return "rgba(100, 140, 200, 0.85)";
  const tag = tagStore.getTag(row.tagId);
  return tag?.backgroundColor || tag?.color || "rgba(100, 140, 200, 0.85)";
}

function dotStyle(row: MonthCheckinRow, cell: CheckinCell) {
  if (cell !== "done") return undefined;
  return { backgroundColor: colorFor(row), borderColor: colorFor(row) };
}

function cellLabel(cell: CheckinCell): string {
  if (cell === "off") return "未安排";
  if (cell === "miss") return "安排未做";
  if (cell === "done") return "已做";
  return "—";
}
</script>

<style scoped>
.checkin-grid {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  min-height: 0;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--color-background-light-light, #f6f8fa);
  box-sizing: border-box;
}

.checkin-header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.checkin-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.checkin-empty {
  font-size: 13px;
  color: var(--color-text-secondary);
  padding: 12px 0;
}

.checkin-scroll {
  overflow: auto;
  min-height: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.checkin-row {
  display: grid;
  align-items: center;
  column-gap: 2px;
  min-width: max-content;
  width: 100%;
}

.checkin-row {
  border: none;
  background: transparent;
  padding: 4px 0;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  color: inherit;
}

.checkin-row:hover {
  background: rgba(0, 0, 0, 0.04);
}

.checkin-row.is-selected {
  background: rgba(32, 128, 240, 0.08);
}

.checkin-name {
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding-right: 4px;
}

.checkin-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  box-sizing: border-box;
  margin: 0 auto;
  border: 1.5px solid transparent;
  background: transparent;
}

.checkin-dot.is-off {
  border-color: #b0b8c4;
  background: transparent;
}

.checkin-dot.is-miss {
  border-color: #d0d4da;
  background: #d8dde4;
}

.checkin-dot.is-done {
  border-style: solid;
}

.checkin-dot.is-blank {
  border-color: transparent;
  background: transparent;
}

.checkin-stats {
  font-size: 11px;
  color: var(--color-text-secondary);
  font-variant-numeric: tabular-nums;
  padding-left: 4px;
  white-space: nowrap;
}
</style>
