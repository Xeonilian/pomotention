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
        <span class="checkin-freq-cell">
          <n-tag v-if="freqLetter(row)" size="tiny" :bordered="false" class="checkin-meta-tag">
            {{ freqLetter(row) }}
          </n-tag>
        </span>
        <div class="checkin-dots">
          <div v-for="(line, li) in dotLines" :key="li" class="checkin-dot-line">
            <span
              v-for="idx in line"
              :key="dayIsos[idx]"
              class="checkin-dot"
              :class="[`is-${row.cells[idx]}`, { 'is-bound': isBoundDay(row, dayIsos[idx]!) }]"
              :style="dotStyle(row, row.cells[idx]!, dayIsos[idx]!)"
              :title="dotTitle(row, idx)"
            />
          </div>
        </div>
        <span class="checkin-stats" :title="statsTitle(row)">
          <span class="stat-count">{{ row.doneCount }}</span>
          <span class="stat-pct">{{ pctText(row) }}</span>
        </span>
        <span class="checkin-name-cell">
          <span class="checkin-name" :title="row.title">{{ row.title }}</span>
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
import { tagToDotColorCss } from "@/services/chart/tagDotPalette";

/** 点阵折行：首行最多 15，余下第二行（31 日 → 16） */
const DOTS_ROW1 = 15;

/** daily → weekly → 其它周期 → 无周期 */
const FREQ_ORDER: Record<RepeatFreq, number> = {
  daily: 0,
  weekly: 1,
  monthly: 2,
  yearly: 3,
};

const FREQ_LETTER: Record<RepeatFreq, string> = {
  daily: "D",
  weekly: "W",
  monthly: "M",
  yearly: "Y",
};

function rowSortKey(row: MonthCheckinRow): number {
  if (row.kind !== "cyclic" || !row.freq) return 10;
  return FREQ_ORDER[row.freq] ?? 9;
}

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

/** daily / weekly / … / 无周期；选中时只留当前行 */
const visibleRows = computed(() => {
  const list = props.selectedId == null ? props.rows : props.rows.filter((r) => r.projectId === props.selectedId);
  return [...list].sort((a, b) => {
    const d = rowSortKey(a) - rowSortKey(b);
    if (d !== 0) return d;
    return a.title.localeCompare(b.title, "zh");
  });
});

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

function freqLetter(row: MonthCheckinRow): string {
  if (row.kind !== "cyclic" || !row.freq) return "";
  return FREQ_LETTER[row.freq] ?? "";
}

function colorFor(row: MonthCheckinRow): string {
  if (row.tagId == null) return tagToDotColorCss(null);
  return tagToDotColorCss(tagStore.getTag(row.tagId));
}

function isBoundDay(row: MonthCheckinRow, iso: string): boolean {
  return iso === row.startIso || (row.untilIso != null && iso === row.untilIso);
}

function boundBorder(): string {
  return "var(--color-red)";
}

function dotStyle(row: MonthCheckinRow, cell: CheckinCell, iso: string) {
  const bound = isBoundDay(row, iso);
  if (cell === "done") {
    const fill = colorFor(row);
    return { backgroundColor: fill, borderColor: bound ? boundBorder() : fill };
  }
  if (bound) return { borderColor: boundBorder() };
  return undefined;
}

function cellLabel(cell: CheckinCell): string {
  if (cell === "off") return "非计划日";
  if (cell === "miss") return "计划重复";
  if (cell === "done") return "已做";
  return "占位";
}

function dotTitle(row: MonthCheckinRow, idx: number): string {
  const iso = props.dayIsos[idx]!;
  const parts = [iso, cellLabel(row.cells[idx]!)];
  if (iso === row.startIso) parts.push("开始");
  if (row.untilIso != null && iso === row.untilIso) parts.push("结束");
  return parts.join(" · ");
}
</script>

<style scoped>
.checkin-grid {
  /* 点阵略收，给名称留宽；统计固定 */
  --checkin-dot: 10px;
  --checkin-dot-gap: 2px;
  --checkin-dots-w: calc(31 * var(--checkin-dot) + 30 * var(--checkin-dot-gap));
  --checkin-stats-w: 8ch;
  --checkin-freq-w: 1.25rem;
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
  /* 周期 → 点阵 → 统计 → 题目/智能标签 */
  grid-template-columns: var(--checkin-freq-w) var(--checkin-dots-w) var(--checkin-stats-w) minmax(var(--checkin-name-min), 1fr);
  align-items: center;
  column-gap: 4px;
  width: 100%;
  min-width: 0;
  border: none;
  background: transparent;
  /* 左不加 padding，与上方 H 左缘对齐 */
  padding: 4px 0;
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

.checkin-freq-cell {
  width: var(--checkin-freq-w);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
}

.checkin-name-cell {
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
}

.checkin-name {
  min-width: 0;
  flex: 1 1 auto;
  font-size: 12px;
  font-weight: 600;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.checkin-meta-tag {
  flex-shrink: 0;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 10px;
  line-height: 1.2;
  height: auto;
  min-width: 0;
  padding: 0 3px;
  margin: 0;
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

.checkin-dot.is-off,
.checkin-dot.is-blank {
  border-color: var(--color-background-dark-dark);
  background: transparent;
}

.checkin-dot.is-miss {
  border-color: var(--color-background-dark-dark);
  background: var(--color-background-dark);
}

.checkin-dot.is-done {
  border-style: solid;
}

.checkin-dot.is-bound {
  border-color: var(--color-red);
}

.checkin-stats {
  width: var(--checkin-stats-w);
  display: grid;
  grid-template-columns: 2.5ch 5ch;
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
