<template>
  <div class="detail-table-wrap">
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
import { computed } from "vue";
import { NDataTable, NEmpty } from "naive-ui";
import type { DataTableColumns } from "naive-ui";
import type { MetricDetailRow, MetricDetailTable } from "@/services/chart/monthMetricDetailRows";

const props = defineProps<{
  table: MetricDetailTable;
}>();

type Row = MetricDetailRow & Record<string, string>;

const WIDE = new Set(["what", "note", "activity", "title", "project"]);

const columns = computed<DataTableColumns<Row>>(() =>
  props.table.columns.map((col) => ({
    title: col.label,
    key: col.key,
    ellipsis: { tooltip: true },
    // 列间距收紧：短列更窄，备注/任务略宽
    width: WIDE.has(col.key) ? 72 : 44,
  })),
);

const data = computed<Row[]>(() =>
  props.table.rows.map((row) => ({
    ...row,
    ...row.cells,
  })),
);

const scrollX = computed(() =>
  props.table.columns.reduce((sum, col) => sum + (WIDE.has(col.key) ? 72 : 44), 8),
);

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

.detail-table :deep(.n-data-table-th),
.detail-table :deep(.n-data-table-td) {
  padding-left: 4px !important;
  padding-right: 4px !important;
}
</style>
