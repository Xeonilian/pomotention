<template>
  <div class="checkin-grid">
    <div v-if="!rows.length" class="checkin-empty">本月暂无项目进度</div>

    <div v-else class="checkin-scroll">
      <button
        v-for="row in visibleRows"
        :key="row.projectId"
        type="button"
        class="checkin-row"
        :class="{ 'is-selected': row.projectId === selectedId }"
        @click="emit('select', row.projectId)"
      >
        <span class="checkin-name-cell">
          <span class="checkin-name" :title="row.title">{{ row.title }}</span>
          <n-tag v-if="freqLabel(row)" size="tiny" :bordered="false" class="checkin-freq">
            {{ freqLabel(row) }}
          </n-tag>
        </span>
        <div class="checkin-dots">
          <div v-for="(line, li) in dotLines" :key="li" class="checkin-dot-line">
            <span
              v-for="idx in line"
              :key="dayIsos[idx]"
              class="checkin-dot"
              :class="`is-${row.cells[idx]}`"
              :style="dotStyle(row, row.cells[idx]!)"
              :title="`${dayIsos[idx]} · ${cellLabel(row.cells[idx]!)}`"
            />
          </div>
        </div>
        <span class="checkin-stats" :title="statsTitle(row)">
          <span class="stat-count">{{ row.doneCount }}</span>
          <span class="stat-pct">{{ pctText(row) }}</span>
        </span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { NTag } from "naive-ui";
import type { CheckinCell, MonthCheckinRow } from "@/services/chart/reviewStatsService";
import type { RepeatFreq } from "@/services/project/repeatRule";
import { useTagStore } from "@/stores/useTagStore";
import { useDevice } from "@/composables/platform/useDevice";

/** 点阵折行：首行最多 15，余下第二行（31 日 → 16） */
const DOTS_ROW1 = 15;

const FREQ_SHORT: Record<RepeatFreq, string> = {
  daily: "D",
  weekly: "W",
  monthly: "M",
  yearly: "Y",
};

const props = defineProps<{
  dayIsos: string[];
  rows: MonthCheckinRow[];
  selectedId: number | null;
}>();

const emit = defineEmits<{
  select: [projectId: number];
}>();

const tagStore = useTagStore();
const { isMobile } = useDevice();

/** 选中时只留当前行，其余隐藏 */
const visibleRows = computed(() => {
  if (props.selectedId == null) return props.rows;
  return props.rows.filter((r) => r.projectId === props.selectedId);
});

function freqLabel(row: MonthCheckinRow): string {
  if (row.kind !== "cyclic" || !row.freq) return "";
  return isMobile.value ? FREQ_SHORT[row.freq] : row.freq;
}

const dotLines = computed(() => {
  const n = props.dayIsos.length;
  const all = Array.from({ length: n }, (_, i) => i);
  // 电脑一排；手机才 15 + 余下
  if (!isMobile.value || n <= DOTS_ROW1) return [all];
  return [all.slice(0, DOTS_ROW1), all.slice(DOTS_ROW1)];
});

/** 仅有周期才显示百分比；无周期留空占位以对齐 */
function pctText(row: MonthCheckinRow): string {
  if (row.kind !== "cyclic" || row.completionRate == null) return "";
  return `${Math.round(row.completionRate * 100)}%`;
}

function statsTitle(row: MonthCheckinRow): string {
  const pct = pctText(row);
  return pct ? `${row.doneCount} ${pct}` : String(row.doneCount);
}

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
  /* 点阵略收，给名称留宽；统计固定 */
  --checkin-dot: 10px;
  --checkin-dot-gap: 2px;
  --checkin-dots-w: calc(31 * var(--checkin-dot) + 30 * var(--checkin-dot-gap));
  --checkin-stats-w: 6.5ch;
  --checkin-name-min: 5.5em;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  min-height: 0;
  /* 左右 padding 放到行上，选中底色才能与下方展开同宽 */
  padding: 8px 0;
  border-radius: 10px;
  background: transparent;
  box-sizing: border-box;
}

@media (max-width: 900px) {
  .checkin-grid {
    --checkin-dot: 12px;
    --checkin-dots-w: calc(15 * var(--checkin-dot) + 14 * var(--checkin-dot-gap));
    padding: 6px 0;
  }
}

.checkin-empty {
  font-size: 13px;
  color: var(--color-text-secondary);
  padding: 12px;
}

.checkin-scroll {
  overflow-x: hidden;
  overflow-y: auto;
  min-height: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.checkin-row {
  display: grid;
  grid-template-columns: minmax(var(--checkin-name-min), 1fr) var(--checkin-dots-w) var(--checkin-stats-w);
  align-items: center;
  column-gap: 6px;
  width: 100%;
  min-width: 0;
  border: none;
  background: transparent;
  padding: 4px 8px;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  color: inherit;
  box-sizing: border-box;
}

.checkin-row:hover {
  background: rgba(0, 0, 0, 0.04);
}

.checkin-row.is-selected {
  background: rgba(32, 128, 240, 0.08);
}

.checkin-name-cell {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
}

.checkin-name {
  min-width: 0;
  flex: 1 1 auto;
  font-size: 12px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.checkin-freq {
  flex-shrink: 0;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 10px;
  line-height: 1.2;
  height: auto;
  padding: 0 5px;
  background: transparent !important;
  color: var(--color-text-secondary);
}

.checkin-dots {
  width: var(--checkin-dots-w);
  flex-shrink: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.checkin-dot-line {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: var(--checkin-dot-gap);
  width: var(--checkin-dots-w);
}

.checkin-dot {
  width: var(--checkin-dot);
  height: var(--checkin-dot);
  flex: 0 0 var(--checkin-dot);
  border-radius: 50%;
  box-sizing: border-box;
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
  width: var(--checkin-stats-w);
  display: grid;
  grid-template-columns: 2.5ch 3.5ch;
  column-gap: 2px;
  align-items: baseline;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 13px;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

.stat-count,
.stat-pct {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
}
</style>
