<template>
  <div class="detail-table-wrap" :class="{ 'is-mobile': isMobile }">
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
  </div>
</template>

<script setup lang="ts">
import { computed, h } from "vue";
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

/** 表头与日期/时间格不省略；其余格子过长再 tooltip */
function renderCell(row: Row, key: string) {
  const text = row[key] ?? "";
  if (DATE_TIME.has(key) || key === "type") return text;
  return h(NEllipsis, { tooltip: true }, { default: () => text });
}

const columns = computed<DataTableColumns<Row>>(() =>
  props.table.columns.map((col) => {
    const width = colWidth(col.key);
    // 任务/内容/备注列不写死宽，吃剩余；其余列宽=最小=最大，避免被重新分配
    if (isFlexCol(col.key)) {
      return {
        title: col.label,
        key: col.key,
        minWidth: COL_MEDIUM,
        render: (row: Row) => renderCell(row, col.key),
      };
    }
    return {
      title: col.label,
      key: col.key,
      width,
      minWidth: width,
      maxWidth: width,
      render: (row: Row) => renderCell(row, col.key),
    };
  }),
);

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

.detail-table {
  flex: 0 1 auto;
  min-height: 0;
  font-size: 11px;
}

.detail-table :deep(table) {
  table-layout: fixed;
  width: 100%;
}

.detail-table :deep(.n-data-table-th),
.detail-table :deep(.n-data-table-td) {
  padding-left: 4px !important;
  padding-right: 4px !important;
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
</style>
