<template>
  <div class="detail-table-wrap" :class="{ 'is-mobile': isMobile, 'has-table': table.rows.length }">
    <n-empty v-if="!table.rows.length" description="本月暂无记录" size="small" class="detail-empty" />
    <n-data-table
      v-else
      class="detail-table"
      size="small"
      :bordered="false"
      :single-line="true"
      :columns="columns"
      :data="data"
      :row-key="rowKey"
      :scroll-x="scrollX"
      :max-height="detailMaxHeight"
    />
    <!-- 手机：格子显示不全时点击弹出全文，水平贴屏 -->
    <Teleport to="body">
      <div v-if="mobilePopover" class="detail-ellipsis-mask" @click="closeMobilePopover" />
      <div
        v-if="mobilePopover"
        class="detail-ellipsis-panel"
        :class="{ 'is-below': mobilePopover.placement === 'below' }"
        :style="
          mobilePopover.placement === 'below'
            ? { top: `${mobilePopover.edge}px` }
            : { bottom: `${mobilePopover.edge}px` }
        "
      >
        <p class="detail-ellipsis-text">{{ mobilePopover.text }}</p>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, h, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { NDataTable, NEllipsis, NEmpty } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import type { MetricDetailTable } from "@/services/chart/monthMetricDetailRows";
import { useDevice } from "@/composables/platform/useDevice";

const props = defineProps<{
  table: MetricDetailTable;
}>();

const { isMobile } = useDevice();

type Row = { id: string } & Record<string, string>;

/** 日期/时间 32；最窄 26；中等 64；项目固定 72；任务吃剩余宽 */
const COL_DATE_TIME = 36;
const COL_NARROW = 26;
const COL_MEDIUM = 64;
const COL_PROJECT = 72;

const DATE_TIME = new Set(["date", "time", "startTime", "endTime", "kind", "course"]);
const NARROW = new Set(["count", "est", "value", "mins", "hours", "src", "hunger", "satiety", "energy", "type"]);
const MEDIUM = new Set(["what", "note", "ml"]);

/** 番茄任务、打扰内容、愉悦/精力备注吃剩余宽 */
function isFlexCol(key: string): boolean {
  return key === "title" || key === "what" || key === "note";
}

function colWidth(key: string): number | undefined {
  if (isFlexCol(key)) return undefined;
  if (key === "project" || key === "activity") return COL_PROJECT;
  if (DATE_TIME.has(key)) return COL_DATE_TIME;
  if (NARROW.has(key)) return COL_NARROW;
  if (MEDIUM.has(key)) return COL_MEDIUM;
  return COL_MEDIUM;
}

/** 桌面 ellipsis popover：限制宽度，长文换行 */
const DESKTOP_TOOLTIP: { style: CSSProperties; contentStyle: CSSProperties } = {
  style: { maxWidth: "min(20rem, calc(100vw - 32px))" },
  contentStyle: { whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word" },
};

type MobilePopover = { text: string; placement: "above" | "below"; edge: number };
const mobilePopover = ref<MobilePopover | null>(null);
const MOBILE_FLIP_TOP = 96;
const MOBILE_PANEL_GAP = 6;

function closeMobilePopover() {
  mobilePopover.value = null;
}

function ellipsisRoot(el: HTMLElement): HTMLElement {
  return (el.closest(".n-ellipsis") as HTMLElement | null) ?? el;
}

function isTruncated(el: HTMLElement): boolean {
  const root = ellipsisRoot(el);
  if (root.scrollWidth > root.clientWidth + 1) return true;
  const inner = root.firstElementChild as HTMLElement | null;
  return !!inner && inner.scrollWidth > inner.clientWidth + 1;
}

function onMobileEllipsisClick(e: MouseEvent, text: string) {
  if (!text.trim()) return;
  const hit = e.currentTarget as HTMLElement | null;
  const el = hit?.querySelector<HTMLElement>(".n-ellipsis") ?? hit;
  if (!el || !isTruncated(el)) return;
  e.stopPropagation();
  const rect = ellipsisRoot(el).getBoundingClientRect();
  const placement = rect.top < MOBILE_FLIP_TOP ? "below" : "above";
  const edge = placement === "below" ? rect.bottom + MOBILE_PANEL_GAP : window.innerHeight - rect.top + MOBILE_PANEL_GAP;
  mobilePopover.value = { text, placement, edge };
}

/** 表头与日期/时间格不省略；其余格子过长：桌面限宽 tooltip，手机点击弹出 */
function renderCell(row: Row, key: string, mobile: boolean) {
  const text = row[key] ?? "";
  if (DATE_TIME.has(key) || key === "type") return text;
  if (mobile) {
    // NEllipsis inheritAttrs=false，且内部 onClick 会覆盖 attrs，点击挂在外层
    return h(
      "span",
      { class: "detail-ellipsis-hit", onClick: (e: MouseEvent) => onMobileEllipsisClick(e, text) },
      [h(NEllipsis, { tooltip: false }, { default: () => text })],
    );
  }
  return h(NEllipsis, { tooltip: DESKTOP_TOOLTIP }, { default: () => text });
}

const columns = computed<DataTableColumns<Row>>(() => {
  const mobile = isMobile.value;
  return props.table.columns.map((col) => {
    const width = colWidth(col.key);
    // 任务/内容/备注列不写死宽，吃剩余；其余列宽=最小=最大，避免被重新分配
    if (isFlexCol(col.key)) {
      return {
        title: col.label,
        key: col.key,
        minWidth: COL_MEDIUM,
        render: (row: Row) => renderCell(row, col.key, mobile),
      };
    }
    return {
      title: col.label,
      key: col.key,
      width,
      minWidth: width,
      maxWidth: width,
      render: (row: Row) => renderCell(row, col.key, mobile),
    };
  });
});

const data = computed<Row[]>(() =>
  props.table.rows.map((row) => ({
    id: row.id,
    ...row.cells,
  })),
);

const scrollX = computed(() => props.table.columns.reduce((sum, col) => sum + (colWidth(col.key) ?? COL_MEDIUM), 8));

/** 不用 flex-height：父级常为 display:contents / 高度不定，会压成空白 */
const detailMaxHeight = 280;

function rowKey(row: Row) {
  return row.id;
}

watch(
  () => props.table,
  () => closeMobilePopover(),
);
watch(isMobile, () => closeMobilePopover());
onUnmounted(() => closeMobilePopover());
</script>

<style scoped>
.detail-table-wrap {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 120px;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

.detail-empty {
  margin: auto;
  padding: 12px;
}

/* 与账本明细同一套外框 */
.detail-table-wrap.has-table {
  border: 1px solid var(--n-border-color, var(--color-border, #eaeef2));
  border-radius: 8px;
  overflow: hidden;
}

.detail-table {
  flex: 0 1 auto;
  min-height: 0;
  font-size: 12px;
}

.detail-table :deep(table) {
  table-layout: fixed;
  width: 100%;
}

.detail-table :deep(.n-data-table-th),
.detail-table :deep(.n-data-table-td) {
  padding: 5px 6px !important;
  vertical-align: middle;
}

/* 表头不用 Naive 灰底；滚动时仍用栏底色挡住行字 */
.detail-table :deep(.n-data-table-th) {
  background: var(--color-background, #fff) !important;
}

/* 表头、日期、时间明明够宽，完整显示，不截成省略号 */
.detail-table :deep(.n-data-table-th),
.detail-table :deep(.n-data-table-th__title-wrapper),
.detail-table :deep(.n-data-table-th__title),
.detail-table :deep(.n-data-table-td[data-col-key="date"]),
.detail-table :deep(.n-data-table-td[data-col-key="time"]),
.detail-table :deep(.n-data-table-td[data-col-key="startTime"]),
.detail-table :deep(.n-data-table-td[data-col-key="endTime"]) {
  overflow: visible;
  text-overflow: clip;
  white-space: nowrap;
}

.detail-table :deep(.n-data-table-td[data-col-key="type"]) {
  overflow: visible;
  text-overflow: clip;
  white-space: nowrap;
}

/* 手机明细仍可内滑，条隐藏；各指标同一套 */
.detail-table-wrap.is-mobile {
  scrollbar-width: none;
}

.detail-table-wrap.is-mobile::-webkit-scrollbar {
  display: none;
}

.detail-table-wrap.is-mobile :deep(.n-scrollbar-rail),
.detail-table-wrap.is-mobile :deep(.n-scrollbar-container) {
  scrollbar-width: none;
}

.detail-table-wrap.is-mobile :deep(.n-scrollbar-rail) {
  display: none;
}

.detail-table-wrap.is-mobile :deep(.n-scrollbar-container)::-webkit-scrollbar {
  display: none;
}

.detail-ellipsis-hit {
  display: block;
  min-width: 0;
  max-width: 100%;
}

/* 手机全文弹出：水平贴屏、垂直跟着格子，点空白关闭 */
.detail-ellipsis-mask {
  position: fixed;
  inset: 0;
  z-index: 10000;
}

.detail-ellipsis-panel {
  position: fixed;
  left: 12px;
  right: 12px;
  z-index: 10001;
  box-sizing: border-box;
  padding: 8px 12px;
  border-radius: 6px;
  background: var(--color-bg-base, #fff);
  color: var(--color-text-primary, #333);
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.16);
}

.detail-ellipsis-text {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
}
</style>
