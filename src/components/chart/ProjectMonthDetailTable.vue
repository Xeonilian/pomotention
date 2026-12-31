<template>
  <div class="project-detail-wrap" :class="{ 'is-fill': fillHeight, 'is-mobile': isMobile, 'has-table': rows.length }">
    <n-empty v-if="!rows.length" description="本月暂无记录" size="small" class="project-detail-empty" />
    <n-data-table
      v-else
      class="project-detail-table"
      size="small"
      :bordered="false"
      :single-line="true"
      :columns="columns"
      :data="sortedRows"
      :row-key="rowKey"
      :row-props="rowProps"
      :flex-height="fillHeight"
      :max-height="fillHeight ? undefined : detailMaxHeight"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref } from "vue";
import { NDataTable, NEmpty, NIcon, NTag } from "naive-ui";
import { ArrowSortDown24Filled, ArrowSortUp24Filled } from "@vicons/fluent";
import type { DataTableColumns } from "naive-ui";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";
import { useDevice } from "@/composables/platform/useDevice";

type SortKey = "date" | "pomo" | "energy" | "reward" | "interrupt";

const props = defineProps<{
  rows: ProjectMonthDetailRow[];
  selectedActivityId?: number | null;
}>();

const emit = defineEmits<{
  select: [row: ProjectMonthDetailRow];
}>();

/** 与 ChartView 底栏堆叠同一断点：父级高度不定时 flex-height 会把表体压成 0 */
const { isMobile } = useDevice();
const STACK_MQ = "(max-width: 900px)";
const stacked = ref(typeof window !== "undefined" && window.matchMedia(STACK_MQ).matches);
const fillHeight = computed(() => !stacked.value);
/** 堆叠时按内容展开，超出再内部滚动 */
const detailMaxHeight = 280;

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

/** 分值列：够写 2.5 这类一位小数，不换行 */
const NUM_W = 30;
const DATE_W = 48;
const CLASS_W = 28;

/** 默认按日期倒序；icon 列点一下排序、再点复位日期倒序；日期列正倒切换 */
const sortKey = ref<SortKey>("date");
const sortDir = ref<"asc" | "desc">("desc");

/** 精力/愉悦：均值一位小数；打扰：次数；0 不占位 */
function cellNum(n: number, kind: "avg" | "count"): string {
  if (!(n > 0)) return "";
  if (kind === "avg") return n.toFixed(1).replace(/\.0$/, "");
  return String(n);
}

function onDateHeaderClick() {
  if (sortKey.value !== "date") {
    sortKey.value = "date";
    sortDir.value = "desc";
    return;
  }
  sortDir.value = sortDir.value === "desc" ? "asc" : "desc";
}

function onMetricHeaderClick(key: Exclude<SortKey, "date">) {
  if (sortKey.value === key) {
    sortKey.value = "date";
    sortDir.value = "desc";
    return;
  }
  sortKey.value = key;
  sortDir.value = "desc";
}

const sortedRows = computed(() => {
  const list = [...props.rows];
  const dir = sortDir.value === "asc" ? 1 : -1;
  const key = sortKey.value;
  list.sort((a, b) => {
    if (key === "date") return (a.sortAt - b.sortAt) * dir;
    const d = (a[key] - b[key]) * dir;
    if (d !== 0) return d;
    return b.sortAt - a.sortAt;
  });
  return list;
});

const columns = computed<DataTableColumns<ProjectMonthDetailRow>>(() => [
  {
    title: () =>
      h("button", { type: "button", class: "hdr-btn", title: "按日期排序", onClick: onDateHeaderClick }, [
        h(
          NIcon,
          { size: 16 },
          {
            default: () => h(sortKey.value === "date" && sortDir.value === "asc" ? ArrowSortUp24Filled : ArrowSortDown24Filled),
          },
        ),
      ]),
    key: "date",
    width: DATE_W,
    titleAlign: "center",
    align: "center",
  },
  {
    title: "",
    key: "class",
    width: CLASS_W,
    align: "center",
    render: (row) =>
      h(NTag, { size: "tiny", round: true, bordered: false, class: row.class === "S" ? "is-s" : "is-t" }, { default: () => row.class }),
  },
  {
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("pomo") }, "🍅"),
    key: "pomo",
    width: NUM_W,
    titleAlign: "center",
    align: "center",
    className: "is-metric",
    render: (row) => cellNum(row.pomo, "count"),
  },
  {
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("energy") }, "⚡"),
    key: "energy",
    width: NUM_W,
    titleAlign: "center",
    align: "center",
    className: "is-metric",
    render: (row) => cellNum(row.energy, "avg"),
  },
  {
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("reward") }, "😀"),
    key: "reward",
    width: NUM_W,
    titleAlign: "center",
    align: "center",
    className: "is-metric",
    render: (row) => cellNum(row.reward, "avg"),
  },
  {
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("interrupt") }, "💭"),
    key: "interrupt",
    width: NUM_W,
    titleAlign: "center",
    align: "center",
    className: "is-metric",
    render: (row) => cellNum(row.interrupt, "count"),
  },
  {
    title: "",
    key: "title",
    ellipsis: { tooltip: true },
  },
]);

function rowKey(row: ProjectMonthDetailRow) {
  return row.id;
}

function rowProps(row: ProjectMonthDetailRow) {
  return {
    style: "cursor: pointer;",
    class: row.activityId === props.selectedActivityId ? "is-row-selected" : undefined,
    onClick: () => emit("select", row),
  };
}
</script>

<style scoped>
.project-detail-wrap {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  height: auto;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

.project-detail-wrap.is-fill {
  height: 100%;
}

/* 与账本明细同一套外框 */
.project-detail-wrap.has-table {
  border: 1px solid var(--n-border-color, var(--color-border, #eaeef2));
  border-radius: 8px;
  overflow: hidden;
}

.project-detail-empty {
  margin: auto;
  padding: 12px;
}

.project-detail-table {
  flex: 0 1 auto;
  min-height: 0;
  height: auto;
  font-size: 12px;
}

.project-detail-wrap.is-fill .project-detail-table {
  flex: 1 1 auto;
  height: 100%;
}

.project-detail-table :deep(.n-data-table-th),
.project-detail-table :deep(.n-data-table-td) {
  padding: 5px 6px !important;
  vertical-align: middle;
}

/* 四个分值：等宽略小，单行写完 2.5 */
.project-detail-table :deep(.n-data-table-th.is-metric),
.project-detail-table :deep(.n-data-table-td.is-metric) {
  text-align: center;
}

.project-detail-table :deep(.n-data-table-td.is-metric) {
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 12px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.project-detail-table :deep(.n-data-table-th.is-metric .n-data-table-th__title-wrapper),
.project-detail-table :deep(.n-data-table-th.is-metric .hdr-btn) {
  justify-content: center;
  width: 100%;
}

/* 表头不用 Naive 灰底；滚动时仍用栏底色挡住行字 */
.project-detail-table :deep(.n-data-table-th) {
  background: var(--color-background, #fff) !important;
}

.project-detail-table :deep(.n-data-table-th__title-wrapper) {
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}

.project-detail-table :deep(.n-data-table-th__title) {
  display: inline-flex;
  align-items: center;
}

.project-detail-table :deep(.n-tag) {
  margin: 0;
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-weight: 700;
}

.project-detail-table :deep(.n-tag.is-t) {
  color: var(--color-blue);
  background: var(--color-blue-light);
}

.project-detail-table :deep(.n-tag.is-s) {
  color: var(--color-red);
  background: var(--color-red-light);
}

.project-detail-table :deep(.hdr-btn) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  padding: 0;
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  color: inherit;
  line-height: 1;
}

.project-detail-table :deep(.hdr-btn .n-icon) {
  display: flex;
}

.project-detail-table :deep(.hdr-btn:hover) {
  opacity: 0.75;
}

.project-detail-table :deep(tr.is-row-selected td) {
  background: rgba(32, 128, 240, 0.08) !important;
}

/* 手机明细仍可内滑，条隐藏 */
.project-detail-wrap.is-mobile :deep(.n-scrollbar-rail),
.project-detail-wrap.is-mobile :deep(.n-scrollbar-container) {
  scrollbar-width: none;
}

.project-detail-wrap.is-mobile :deep(.n-scrollbar-rail) {
  display: none;
}

.project-detail-wrap.is-mobile :deep(.n-scrollbar-container)::-webkit-scrollbar {
  display: none;
}
</style>
