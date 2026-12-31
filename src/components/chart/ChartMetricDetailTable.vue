<template>
  <div class="detail-table-wrap" :class="{ 'is-fill': fillHeight, 'is-mobile': isMobile, 'has-table': table.rows.length }">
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
      :flex-height="fillHeight"
      :max-height="fillHeight ? undefined : detailMaxHeight"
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
import { computed, h, onBeforeUnmount, onMounted, onUnmounted, ref, watch, type CSSProperties } from "vue";
import { NDataTable, NEllipsis, NEmpty } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import type { MetricDetailTable } from "@/services/chart/monthMetricDetailRows";
import { useDevice } from "@/composables/platform/useDevice";

const props = defineProps<{
  table: MetricDetailTable;
}>();

const { isMobile } = useDevice();
/** 与 ChartView 两栏同一断点：宽屏父级有确定高度，表体铺满剩余空间 */
const STACK_MQ = "(max-width: 900px)";
const stacked = ref(typeof window !== "undefined" && window.matchMedia(STACK_MQ).matches);
const fillHeight = computed(() => !stacked.value);

let stackMq: MediaQueryList | null = null;

function onStackMqChange() {
  stacked.value = stackMq?.matches ?? false;
}

onMounted(() => {
  stackMq = window.matchMedia(STACK_MQ);
  stacked.value = stackMq.matches;
  stackMq.addEventListener("change", onStackMqChange);
});

onBeforeUnmount(() => {
  stackMq?.removeEventListener("change", onStackMqChange);
  stackMq = null;
});

type Row = { id: string } & Record<string, string>;

/** 日期/时间 36；电脑数值列加宽并居中；中等 64；项目固定 72；任务吃剩余宽 */
const COL_DATE_TIME = 36;
const COL_NARROW = 26;
/** 手机打扰：类 / 长 略宽于窄列，单字表头和数字能居中放下 */
const COL_INTERRUPT_MOBILE = 32;
/** 手机睡眠时长：表头「时长h」和 8.5 这类小数能放下 */
const COL_SLEEP_HOURS_MOBILE = 44;
const COL_NARROW_DESKTOP = 44;
const COL_MEDIUM = 64;
const COL_PROJECT = 72;
const COL_PROJECT_DESKTOP = 108;

const DATE_TIME = new Set(["date", "time", "startTime", "endTime", "kind", "course"]);
const NARROW = new Set(["count", "est", "value", "mins", "hours", "src", "hunger", "satiety", "energy", "type"]);
const MEDIUM = new Set(["what", "note", "ml"]);

/** 番茄任务、打扰内容、愉悦/精力备注吃剩余宽 */
function isFlexCol(key: string): boolean {
  return key === "title" || key === "what" || key === "note";
}

function colWidth(key: string): number | undefined {
  if (isFlexCol(key)) return undefined;
  if (key === "project" || key === "activity") return stacked.value ? COL_PROJECT : COL_PROJECT_DESKTOP;
  if (DATE_TIME.has(key)) return COL_DATE_TIME;
  if (isMobile.value && (key === "type" || key === "mins")) return COL_INTERRUPT_MOBILE;
  if (isMobile.value && key === "hours") return COL_SLEEP_HOURS_MOBILE;
  if (NARROW.has(key)) return isMobile.value ? COL_NARROW : COL_NARROW_DESKTOP;
  if (MEDIUM.has(key)) return COL_MEDIUM;
  return COL_MEDIUM;
}

/** 电脑上数值列与表头一起居中 */
function isValueCol(key: string): boolean {
  return NARROW.has(key) || key === "ml";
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
  const lastKey = props.table.columns[props.table.columns.length - 1]?.key;
  return props.table.columns.map((col) => {
    const width = colWidth(col.key);
    // 表头：最后一列靠左，其余居中
    const headCenter = col.key !== lastKey;
    const headAlign = headCenter ? "center" : "left";
    const headClass = headCenter ? "is-head-center" : undefined;
    // 任务/内容/备注列不写死宽，吃剩余；其余列宽=最小=最大，避免被重新分配
    if (isFlexCol(col.key)) {
      return {
        title: col.label,
        key: col.key,
        minWidth: COL_MEDIUM,
        titleAlign: headAlign,
        className: headClass,
        render: (row: Row) => renderCell(row, col.key, mobile),
      };
    }
    // 手机窄列表头收成单字；🍅/估/类/长/悦/精/喝水种类/吃饭饿饱/睡眠与活动精 居中
    const title =
      mobile && col.key === "est"
        ? "估"
        : mobile && col.key === "type"
          ? "类"
          : mobile && col.key === "mins"
            ? "长"
            : mobile && props.table.kind === "reward" && col.key === "value"
              ? "悦"
              : mobile && props.table.kind === "energy" && col.key === "value"
                ? "精"
                : mobile && (props.table.kind === "sleep" || props.table.kind === "activity") && col.key === "energy"
                  ? "精"
                  : col.label;
    const pomoPair = col.key === "count" || col.key === "est";
    const interruptPair = col.key === "type" || col.key === "mins";
    const moodValue = (props.table.kind === "reward" || props.table.kind === "energy") && col.key === "value";
    const drinkKind = props.table.kind === "drink" && col.key === "kind";
    const eatScore = props.table.kind === "eat" && (col.key === "hunger" || col.key === "satiety");
    const lifeEnergy = (props.table.kind === "sleep" || props.table.kind === "activity") && col.key === "energy";
    const centerValue =
      (!mobile && isValueCol(col.key)) ||
      (mobile && (pomoPair || interruptPair || moodValue || drinkKind || eatScore || lifeEnergy));
    const className = [headClass, centerValue ? "is-value" : ""].filter(Boolean).join(" ") || undefined;
    return {
      title,
      key: col.key,
      width,
      minWidth: width,
      maxWidth: width,
      titleAlign: headAlign,
      align: centerValue ? "center" : undefined,
      className,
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

/** 堆叠时父级高度不定，仍按 280 封顶，避免 flex-height 把表体压成 0 */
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

.detail-table-wrap.is-fill {
  min-height: 0;
  height: 100%;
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

.detail-table-wrap.is-fill .detail-table {
  flex: 1 1 auto;
  height: 100%;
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

/* 表头：除最后一列外全部居中 */
.detail-table :deep(.n-data-table-th.is-head-center),
.detail-table :deep(.n-data-table-th.is-head-center .n-data-table-th__title-wrapper) {
  text-align: center;
  justify-content: center;
  width: 100%;
}

/* 电脑数值列：够宽、不换行、与表头居中 */
.detail-table-wrap:not(.is-mobile) :deep(.n-data-table-th.is-value),
.detail-table-wrap:not(.is-mobile) :deep(.n-data-table-td.is-value) {
  text-align: center;
  white-space: nowrap;
  padding-left: 3px !important;
  padding-right: 3px !important;
}

.detail-table-wrap:not(.is-mobile) :deep(.n-data-table-th.is-value .n-data-table-th__title-wrapper) {
  justify-content: center;
  width: 100%;
}

/* 手机短列：🍅 / 估 / 类 / 长 / 悦 / 精 / 喝水种类 / 饿 / 饱 / 睡眠与活动精 一起居中 */
.detail-table-wrap.is-mobile :deep(.n-data-table-th.is-value),
.detail-table-wrap.is-mobile :deep(.n-data-table-td.is-value) {
  text-align: center;
  white-space: nowrap;
}

.detail-table-wrap.is-mobile :deep(.n-data-table-th.is-value .n-data-table-th__title-wrapper) {
  justify-content: center;
  width: 100%;
}

.detail-table-wrap.is-mobile :deep(.n-data-table-td.is-value .detail-ellipsis-hit) {
  text-align: center;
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
