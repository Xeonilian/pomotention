<template>
  <div class="checkin-grid" :class="{ 'is-mobile': isMobile, 'is-stacked': stacked }">
    <div v-if="!rows.length" class="checkin-empty">本月暂无项目进度</div>

    <div v-else class="checkin-scroll">
      <div
        v-for="row in visibleRows"
        :key="row.projectId"
        class="checkin-row"
        :class="{ 'is-selected': row.projectId === selectedId, 'is-plain': row.kind !== 'cyclic' }"
        role="button"
        tabindex="0"
        @click="emit('select', row.projectId)"
        @keydown.enter.prevent="onRowEnter(row)"
      >
        <!-- 手机：上行勾选+标题+右侧信息，下行点阵 -->
        <div v-if="stacked" class="checkin-head">
          <n-checkbox
            class="checkin-done"
            :checked="isDone(row)"
            :disabled="isDone(row)"
            title="完成"
            @click.stop
            @update:checked="(v) => onDoneChecked(row, v)"
          />
          <span class="checkin-name" :title="row.title">{{ row.title }}</span>
          <span v-if="row.kind === 'cyclic'" class="checkin-plan-meta">
            <span class="checkin-date">{{ formatMd(row.startIso) }}</span>
            <span class="checkin-date checkin-until" @click.stop>
              <input
                v-if="editingUntilId === row.projectId"
                :ref="bindUntilInput"
                v-model="untilDraft"
                v-bind="formField('chart-project-until')"
                class="checkin-until-input"
                maxlength="10"
                @blur="commitUntil(row)"
                @keydown.enter.prevent="commitUntil(row)"
                @keydown.esc.prevent="cancelUntil"
              />
              <button v-else-if="row.untilIso" type="button" class="checkin-until-btn" title="完成日期" @click="startUntilEdit(row)">
                {{ formatMd(row.untilIso) }}
              </button>
            </span>
            <span class="checkin-pct">{{ pctText(row) }}</span>
          </span>
          <span v-else class="checkin-plain-meta" @click.stop>
            <span class="checkin-pct checkin-pct--plain" @click="startPctEdit(row)">
              <n-input
                v-if="editingPctId === row.projectId"
                :ref="bindPctInput"
                :input-props="formField('chart-project-pct')"
                :value="pctDraft"
                size="tiny"
                :bordered="false"
                class="checkin-pct-ninput"
                :maxlength="3"
                @update:value="onPctDraft"
                @blur="commitPct(row)"
                @keydown.enter.stop.prevent="commitPct(row)"
                @keydown.esc.stop.prevent="cancelPct"
                @click.stop
              />
              <span v-else class="checkin-pct-num">{{ pctNum(row) }}</span>
              <span class="checkin-pct-sign">%</span>
            </span>
          </span>
        </div>
        <div class="checkin-dots">
          <div v-for="(line, li) in dotLines" :key="li" class="checkin-dot-line">
            <span
              v-for="idx in line"
              :key="dayIsos[idx]"
              class="checkin-dot"
              :class="`is-${row.cells[idx]}`"
              :style="dotStyle(row, row.cells[idx]!)"
              :title="dotTitle(row, idx)"
            >
              {{ row.cells[idx] === "cancelled" ? "/" : "" }}
            </span>
          </div>
        </div>
        <template v-if="!stacked">
          <span class="checkin-name-cell">
            <span class="checkin-name" :title="row.title">{{ row.title }}</span>
          </span>
          <span class="checkin-stats">
            <span
              class="stat-pct"
              :class="{ 'stat-pct--plain': row.kind !== 'cyclic' }"
              @click.stop="row.kind !== 'cyclic' ? startPctEdit(row) : undefined"
            >
              <n-input
                v-if="row.kind !== 'cyclic' && editingPctId === row.projectId"
                :ref="bindPctInput"
                :input-props="formField('chart-project-pct')"
                :value="pctDraft"
                size="tiny"
                :bordered="false"
                class="checkin-pct-ninput"
                :maxlength="3"
                @update:value="onPctDraft"
                @blur="commitPct(row)"
                @keydown.enter.stop.prevent="commitPct(row)"
                @keydown.esc.stop.prevent="cancelPct"
                @click.stop
              />
              <span v-else class="stat-pct-num">{{ pctNum(row) }}</span>
              <span v-if="showPctSign(row)" class="stat-pct-sign">%</span>
            </span>
          </span>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { NCheckbox, NInput } from "naive-ui";
import type { CheckinCell, MonthCheckinRow } from "@/services/chart/reviewStatsService";
import type { RepeatFreq } from "@/services/project/repeatRule";
import { useProjectStore } from "@/stores/useProjectStore";
import { useDevice } from "@/composables/platform/useDevice";
import { formField } from "@/core/utils/formField";

const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 列表展示用月/日，去掉年份给标题让宽 */
function formatMd(iso: string | null | undefined): string {
  if (!iso || iso.length < 10) return iso ?? "";
  return `${iso.slice(5, 7)}/${iso.slice(8, 10)}`;
}

/** daily → weekly → 其它周期 → 无周期 */
const FREQ_ORDER: Record<RepeatFreq, number> = {
  daily: 0,
  weekly: 1,
  monthly: 2,
  yearly: 3,
};

function rowSortKey(row: MonthCheckinRow): number {
  if (row.kind !== "cyclic" || !row.freq) return 10;
  return FREQ_ORDER[row.freq] ?? 9;
}

const props = defineProps<{
  dayIsos: string[];
  rows: MonthCheckinRow[];
  selectedId: number | null;
  /** 选中时仍列出全部项目，只高亮当前行 */
  keepAllRows?: boolean;
  /** 窄列：上行题目与统计，下行点阵 */
  stacked?: boolean;
}>();

const emit = defineEmits<{
  select: [projectId: number];
  done: [projectId: number];
  until: [projectId: number, iso: string];
  progress: [projectId: number, pct: number | null];
}>();

const projectStore = useProjectStore();
const { isMobile } = useDevice();
const stacked = computed(() => isMobile.value || !!props.stacked);
const editingUntilId = ref<number | null>(null);
const untilDraft = ref("");
const untilInputRef = ref<HTMLInputElement | null>(null);
const editingPctId = ref<number | null>(null);
const pctDraft = ref("");
const pctInputRef = ref<{ focus?: () => void } | null>(null);

function bindUntilInput(el: unknown) {
  untilInputRef.value = el instanceof HTMLInputElement ? el : null;
}

function isDone(row: MonthCheckinRow): boolean {
  return projectStore.allProjects.find((p) => p.id === row.projectId)?.status === "done";
}

function onDoneChecked(row: MonthCheckinRow, checked: boolean) {
  if (!checked || isDone(row)) return;
  emit("done", row.projectId);
}

async function startUntilEdit(row: MonthCheckinRow) {
  if (!row.untilIso) return;
  editingUntilId.value = row.projectId;
  untilDraft.value = row.untilIso;
  await nextTick();
  untilInputRef.value?.focus();
  untilInputRef.value?.select();
}

function cancelUntil() {
  editingUntilId.value = null;
  untilDraft.value = "";
}

function commitUntil(row: MonthCheckinRow) {
  if (editingUntilId.value !== row.projectId) return;
  const v = untilDraft.value.trim();
  editingUntilId.value = null;
  if (!DATE_ISO_RE.test(v) || v === row.untilIso) return;
  emit("until", row.projectId, v);
}

/** daily / weekly / … / 无周期；默认选中时只留当前行 */
const visibleRows = computed(() => {
  const list = props.keepAllRows || props.selectedId == null ? props.rows : props.rows.filter((r) => r.projectId === props.selectedId);
  return [...list].sort((a, b) => {
    const d = rowSortKey(a) - rowSortKey(b);
    if (d !== 0) return d;
    return a.title.localeCompare(b.title, "zh");
  });
});

const dotLines = computed(() => {
  const n = props.dayIsos.length;
  // 电脑一排：当月有几天就几颗，不改原来的颗数
  return [Array.from({ length: n }, (_, i) => i)];
});

function bindPctInput(el: unknown) {
  const inst = el as { focus?: () => void; inputElRef?: HTMLInputElement } | null;
  pctInputRef.value = inst;
}

function onPctDraft(value: string) {
  pctDraft.value = value.replace(/\D/g, "").slice(0, 3);
}

function startPctEdit(row: MonthCheckinRow) {
  if (row.kind === "cyclic") return;
  editingPctId.value = row.projectId;
  pctDraft.value = row.completionRate != null ? String(Math.round(row.completionRate * 100)) : "";
  void nextTick(() => pctInputRef.value?.focus?.());
}

function cancelPct() {
  editingPctId.value = null;
  pctDraft.value = "";
}

/** 正在填进度时回车只确认数字，不进细节 */
function onRowEnter(row: MonthCheckinRow) {
  if (editingPctId.value === row.projectId) {
    commitPct(row);
    return;
  }
  emit("select", row.projectId);
}

function commitPct(row: MonthCheckinRow) {
  if (editingPctId.value !== row.projectId) return;
  const raw = pctDraft.value.trim();
  editingPctId.value = null;
  if (!raw) {
    emit("progress", row.projectId, null);
    return;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) return;
  emit("progress", row.projectId, Math.min(100, Math.max(0, Math.round(n))));
}

function pctNum(row: MonthCheckinRow): string {
  if (row.completionRate == null) return "";
  return String(Math.round(row.completionRate * 100));
}

function showPctSign(row: MonthCheckinRow): boolean {
  return row.kind !== "cyclic" || row.completionRate != null;
}

/** 有周期用统计百分比；无周期用手填，未填只留 % */
function pctText(row: MonthCheckinRow): string {
  if (row.kind !== "cyclic") return `${pctNum(row)}%`;
  if (row.completionRate == null) return "";
  return `${Math.round(row.completionRate * 100)}%`;
}

function dotStyle(row: MonthCheckinRow, cell: CheckinCell) {
  const c = row.color;
  // 没项目色：空圈；已做仍用灰实心，免得完成日看不出来
  if (!c) {
    if (cell === "done") return { backgroundColor: "var(--color-background-dark)", borderColor: "var(--color-background-dark)" };
    return undefined;
  }
  if (cell === "done") return { backgroundColor: c, borderColor: c };
  // 周期安排日：用完成实心同色做空心边框
  if (cell === "miss") return { backgroundColor: "transparent", borderColor: c };
  // 取消：同色空心，/ 跟边框同色
  if (cell === "cancelled") return { backgroundColor: "transparent", borderColor: c, color: c };
  return undefined;
}

function cellLabel(cell: CheckinCell): string {
  if (cell === "off") return "非计划日";
  if (cell === "miss") return "计划重复";
  if (cell === "done") return "已做";
  if (cell === "cancelled") return "已取消";
  return "占位";
}

function dotTitle(row: MonthCheckinRow, idx: number): string {
  const iso = props.dayIsos[idx]!;
  return `${iso} · ${cellLabel(row.cells[idx]!)}`;
}
</script>

<style scoped>
.checkin-grid {
  /* 电脑圈比原来大 2px；一排仍是当月全部天数 */
  --checkin-dot: 12px;
  --checkin-dot-gap: 2px;
  --checkin-dots-w: calc(31 * var(--checkin-dot) + 30 * var(--checkin-dot-gap));
  --checkin-stats-w: 4.5ch;
  --checkin-name-min: 5.5em;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  min-height: 0;
  /* 左右 padding 放到行上，选中底色才能与下方展开同宽 */
  padding: 0;

  background: transparent;
  box-sizing: border-box;
}

@media (max-width: 900px) {
  .checkin-grid {
    padding: 2px 0;
  }
}

.checkin-empty {
  font-size: 15px;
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
  gap: 0;
}

/* 手机跟页滚，不在列表里再出竖条 */
.checkin-grid.is-mobile .checkin-scroll {
  overflow: visible;
  scrollbar-width: none;
  gap: 2px; /* 每组（标题+点阵）之间稍拉开 */
}

.checkin-grid.is-mobile .checkin-scroll::-webkit-scrollbar {
  display: none;
}

.checkin-row {
  display: grid;
  /* 点阵 → 题目 → 百分比贴右 */
  grid-template-columns: var(--checkin-dots-w) minmax(0, 1fr) var(--checkin-stats-w);
  align-items: center;
  column-gap: 4px;
  width: 100%;
  min-width: 0;
  border: none;
  background: transparent;
  /* 左不加 padding，与上方 H 左缘对齐 */
  padding: 4px 4px;
  line-height: 1.25;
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

/* 窄列 / 手机：一行勾选+题目+右侧信息，一行整月圈 */
.checkin-grid.is-stacked {
  --checkin-dots-w: 100%;
}

.checkin-grid.is-mobile.is-stacked {
  --checkin-dot-gap: 1px;
}

.checkin-grid.is-stacked .checkin-row {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 2px;
}

/* 三列两行：组与组之间拉开，避免点阵贴上下一条标题 */
.checkin-grid.is-stacked:not(.is-mobile) .checkin-scroll {
  gap: 8px;
}

.checkin-grid.is-stacked:not(.is-mobile) .checkin-row {
  gap: 4px;
  padding: 2px 0;
}

.checkin-head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.checkin-done {
  flex-shrink: 0;
  margin-top: 2px;
}

.checkin-grid.is-stacked .checkin-name {
  flex: 1 1 auto;
  font-size: 16px;
}

.checkin-plan-meta {
  flex-shrink: 0;
  display: grid;
  /* 起止 + 百分比；不要多留一列，否则 % 对不齐无周期行 */
  grid-template-columns: 5.5ch 5.5ch 4.8ch;
  column-gap: 4px;
  align-items: center;
  overflow: visible;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}

.checkin-date,
.checkin-ratio,
.checkin-pct,
.checkin-plain-count {
  text-align: right;
  white-space: nowrap;
}

.checkin-plan-meta .checkin-pct,
.checkin-plain-meta .checkin-pct {
  width: 4.8ch;
  justify-content: flex-end;
}

.checkin-plain-meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex-shrink: 0;
  /* 与有周期行同一总宽，% 贴同一右边 */
  width: calc(5.5ch + 5.5ch + 4.8ch + 8px);
}

.checkin-plain-count {
  flex-shrink: 0;
  min-width: 2.5ch;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}

.checkin-pct--plain,
.stat-pct--plain {
  cursor: text;
}

.checkin-pct--plain,
.stat-pct {
  display: inline-flex;
  align-items: baseline;
  justify-content: flex-end;
}

.checkin-pct-num,
.stat-pct-num {
  min-width: 3ch;
  text-align: right;
}

.checkin-pct-ninput {
  width: 3.2ch;
}

.checkin-pct-ninput :deep(.n-input-wrapper) {
  padding: 0 1px;
  background: var(--color-blue-light);
}

.checkin-pct-ninput :deep(.n-input__border),
.checkin-pct-ninput :deep(.n-input__state-border) {
  display: none;
}

.checkin-pct-ninput :deep(.n-input__input-el) {
  text-align: right;
  font: inherit;
  height: 1.2em;
}

.checkin-until-btn,
.checkin-until-input {
  width: 5.5ch;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  color: inherit;
  text-align: right;
}

/* 编辑仍填完整 ISO，临时放宽以免裁切 */
.checkin-until-input {
  width: 10ch;
}

.checkin-until-btn {
  cursor: pointer;
}

.checkin-until-input {
  outline: 1px solid var(--color-text-secondary);
}

.checkin-grid.is-stacked .checkin-dots,
.checkin-grid.is-stacked .checkin-dot-line {
  width: 100%;
}

/* 三列两行仍用桌面圈，整排靠右 */
.checkin-grid.is-stacked:not(.is-mobile) .checkin-dots {
  align-items: flex-end;
}

.checkin-grid.is-stacked:not(.is-mobile) .checkin-dot-line {
  width: max-content;
  max-width: 100%;
  margin-left: auto;
}

.checkin-grid.is-mobile .checkin-dot {
  flex: 1 1 0;
  width: auto;
  min-width: 0;
  max-width: none;
  height: auto;
  aspect-ratio: 1;
  /* 手机圈更小，边线收细一点 */
  border-width: 1px;
}

.checkin-grid.is-mobile .checkin-dot.is-cancelled {
  font-size: 8px;
}

.checkin-name-cell {
  min-width: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
}

.checkin-name {
  min-width: 0;
  flex: 1 1 auto;
  font-size: 13px;
  line-height: 1.25;
  font-weight: 600;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
.checkin-dot.is-blank,
.checkin-dot.is-miss,
.checkin-dot.is-cancelled {
  border-color: var(--color-background-dark-dark);
  background: transparent;
}

.checkin-dot.is-done {
  border-style: solid;
}

/* 取消：空圈里写 / */
.checkin-dot.is-cancelled {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
  line-height: 1.25;
  color: var(--color-background-dark-dark);
}

.checkin-stats {
  width: var(--checkin-stats-w);
  justify-self: end;
  display: flex;
  justify-content: flex-end;
  align-items: baseline;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 13px;
  line-height: 1.25;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

.stat-count,
.stat-pct {
  overflow: visible;
  white-space: nowrap;
  text-align: right;
}

.stat-pct-sign,
.checkin-pct-sign {
  flex-shrink: 0;
}
</style>
