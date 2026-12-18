<template>
  <div class="project-detail-wrap">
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
      flex-height
    />
  </div>
</template>

<script setup lang="ts">
import { computed, h, ref } from "vue";
import { NDataTable, NEmpty, NTag } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import type { ProjectMonthDetailRow } from "@/services/chart/projectMonthActivityDetail";

type SortKey = "date" | "pomo" | "energy" | "reward" | "interrupt";

const props = defineProps<{
  rows: ProjectMonthDetailRow[];
  selectedActivityId?: number | null;
}>();

const emit = defineEmits<{
  select: [row: ProjectMonthDetailRow];
}>();

/** 窄列：够写两位数字；日期列保持可读 */
const NUM_W = 28;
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
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: onDateHeaderClick }, "日"),
    key: "date",
    width: DATE_W,
    ellipsis: { tooltip: true },
  },
  {
    title: "",
    key: "class",
    width: CLASS_W,
    align: "center",
    render: (row) =>
      h(
        NTag,
        { size: "tiny", round: true, bordered: false, class: row.class === "S" ? "is-s" : "is-t" },
        { default: () => row.class },
      ),
  },
  {
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("pomo") }, "🍅"),
    key: "pomo",
    width: NUM_W,
    align: "right",
    render: (row) => cellNum(row.pomo, "count"),
  },
  {
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("energy") }, "⚡"),
    key: "energy",
    width: NUM_W,
    align: "right",
    render: (row) => cellNum(row.energy, "avg"),
  },
  {
    title: () => h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("reward") }, "😀"),
    key: "reward",
    width: NUM_W,
    align: "right",
    render: (row) => cellNum(row.reward, "avg"),
  },
  {
    title: () =>
      h("button", { type: "button", class: "hdr-btn", onClick: () => onMetricHeaderClick("interrupt") }, "💭"),
    key: "interrupt",
    width: NUM_W,
    align: "right",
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
  height: 100%;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

.project-detail-empty {
  margin: auto;
  padding: 12px;
}

.project-detail-table {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  font-size: 12px;
}

.project-detail-table :deep(.n-data-table-th),
.project-detail-table :deep(.n-data-table-td) {
  padding-left: 4px !important;
  padding-right: 4px !important;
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
  border: none;
  background: transparent;
  padding: 0;
  cursor: pointer;
  font: inherit;
  color: inherit;
  line-height: 1;
}

.project-detail-table :deep(.hdr-btn:hover) {
  opacity: 0.75;
}

.project-detail-table :deep(tr.is-row-selected td) {
  background: rgba(32, 128, 240, 0.08) !important;
}
</style>
