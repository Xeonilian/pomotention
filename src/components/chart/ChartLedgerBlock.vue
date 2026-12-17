<template>
  <div class="ledger-block">
    <div class="ledger-charts-row">
      <div class="ledger-pies">
        <div ref="expensePieRef" class="ledger-pie" title="支出分类"></div>
        <div ref="incomePieRef" class="ledger-pie" title="收入分类"></div>
      </div>

      <div class="ledger-stats">
        <div class="ledger-stat ledger-stat--income" title="收入">
          <span class="ledger-stat__value" :style="valueStyle(incomeText)">{{ incomeText }}</span>
        </div>
        <div class="ledger-stat ledger-stat--expense" title="支出">
          <span class="ledger-stat__value" :style="valueStyle(expenseText)">{{ expenseText }}</span>
        </div>
        <div class="ledger-stat" title="结余">
          <span class="ledger-stat__value" :class="netClass" :style="valueStyle(netText)">{{ netText }}</span>
        </div>
        <div class="ledger-stat" title="笔数">
          <span class="ledger-stat__value" :style="valueStyle(String(stats.entryCount))">{{ stats.entryCount }}</span>
        </div>
      </div>
    </div>

    <!-- 仅无 P 布局时展示明细（与按月统计表同构，只读） -->
    <div v-if="showEntries" class="ledger-table-wrap">
      <table class="ledger-table">
        <colgroup>
          <col class="ledger-table__col-date" />
          <col class="ledger-table__col-tags" />
          <col />
          <col class="ledger-table__col-amount" />
        </colgroup>
        <thead>
          <tr>
            <th class="ledger-table__col-date">日期</th>
            <th class="ledger-table__col-tags">分类</th>
            <th>备注</th>
            <th class="ledger-table__col-amount">金额</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in tableRows" :key="row.id">
            <td class="ledger-table__col-date">{{ formatRowDate(row.recordedAt) }}</td>
            <td class="ledger-table__col-tags" :title="row.categoryLabels.join(' ')">
              {{ row.categoryLabels.join(" ") }}
            </td>
            <td class="ledger-table__memo" :title="row.memo || ''">{{ row.memo || "" }}</td>
            <td
              class="ledger-table__col-amount"
              :class="row.direction === 'income' ? 'is-income' : 'is-expense'"
            >
              {{ formatRowAmount(row) }}
            </td>
          </tr>
          <tr v-if="tableRows.length === 0">
            <td colspan="4" class="ledger-table__empty">本月无收支</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, shallowRef, toValue, nextTick } from "vue";
import * as echarts from "echarts/core";
import { PieChart } from "echarts/charts";
import { TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { ECharts } from "echarts/core";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useTagStore } from "@/stores/useTagStore";
import { storeToRefs } from "pinia";
import {
  aggregateLedger,
  formatLedgerMoney,
  type LedgerTableRow,
} from "@/services/ledger/ledgerQueryService";
import { buildCategoryDonutOption } from "@/services/chart/miniChartOption";

/** Chart 收支：整数，不带小数 */
function formatChartLedgerInt(amount: number): string {
  return String(Math.round(amount));
}

/** 位数多则缩小字号（含符号的万级也要完整可见） */
function valueStyle(text: string): { fontSize: string } {
  const digits = text.replace(/\D/g, "").length;
  if (digits >= 7) return { fontSize: "9px" };
  if (digits >= 5) return { fontSize: "11px" };
  return { fontSize: "13px" };
}

function formatRowDate(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${mm}-${dd}`;
}

function formatRowAmount(row: LedgerTableRow): string {
  const sign = row.direction === "income" ? "+" : "-";
  return `${sign}${formatLedgerMoney(row.amount)}`;
}

echarts.use([PieChart, TooltipComponent, CanvasRenderer]);

const props = withDefaults(
  defineProps<{
    dateRange: DateRange;
    /** 无 P 时才展开每笔明细 */
    showEntries?: boolean;
  }>(),
  { showEntries: false },
);

const dataStore = useDataStore();
const tagStore = useTagStore();
const { ledgerList, filterTagIds, filterStarredOnly, todoById, todoByActivityId, scheduleById, scheduleByActivityId } =
  storeToRefs(dataStore);

const aggregate = computed(() => {
  const { start, end } = getDateRangeBounds(props.dateRange);
  const activityMap = toValue(dataStore.activityById);
  return aggregateLedger(
    {
      entries: ledgerList.value ?? [],
      rangeStart: start,
      rangeEnd: end,
      viewScale: "month",
      filterTagIds: filterTagIds.value,
      filterStarredOnly: filterStarredOnly.value,
      getTodoById: (todoId) => todoById.value.get(todoId),
      getTodoByActivityId: (activityId) => todoByActivityId.value.get(activityId),
      getScheduleById: (scheduleId) => scheduleById.value.get(scheduleId),
      getScheduleByActivityId: (activityId) => scheduleByActivityId.value.get(activityId),
      getActivity: (activityId) => activityMap?.get(activityId),
      getActivityTagIds: (activityId) => activityMap?.get(activityId)?.tagIds,
      hasStarredTaskForActivity: (id) => dataStore.hasStarredTaskForActivity(id),
      getTagName: (id) => tagStore.getTag(id)?.name,
    },
    "time",
  );
});

const stats = computed(() => aggregate.value.stats);
const tableRows = computed(() => aggregate.value.tableRows);

const incomeText = computed(() => `+${formatChartLedgerInt(stats.value.totalIncome)}`);
const expenseText = computed(() => `-${formatChartLedgerInt(stats.value.totalExpense)}`);

const netText = computed(() => {
  const n = stats.value.net;
  const prefix = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${prefix}${formatChartLedgerInt(Math.abs(n))}`;
});

const netClass = computed(() => {
  const n = stats.value.net;
  if (n > 0) return "is-income";
  if (n < 0) return "is-expense";
  return "";
});

const expensePieOption = computed(() => buildCategoryDonutOption(aggregate.value.pie.slices));
const incomePieOption = computed(() => buildCategoryDonutOption(aggregate.value.incomePie.slices));

const expensePieRef = ref<HTMLElement>();
const incomePieRef = ref<HTMLElement>();
const expenseChart = shallowRef<ECharts>();
const incomeChart = shallowRef<ECharts>();
let pieObs: ResizeObserver | null = null;

function paintPie(chart: ECharts | undefined, option: Record<string, unknown>) {
  chart?.setOption(option, true);
}

function resizePies() {
  for (const chart of [expenseChart.value, incomeChart.value]) {
    chart?.resize();
  }
}

function tryInitPie(el: HTMLElement | undefined, holder: typeof expenseChart) {
  if (!el || holder.value) return;
  if (el.clientWidth <= 0 || el.clientHeight <= 0) return;
  holder.value = echarts.init(el);
}

function syncPies() {
  tryInitPie(expensePieRef.value, expenseChart);
  tryInitPie(incomePieRef.value, incomeChart);
  paintPie(expenseChart.value, expensePieOption.value as Record<string, unknown>);
  paintPie(incomeChart.value, incomePieOption.value as Record<string, unknown>);
}

onMounted(async () => {
  await nextTick();
  syncPies();
  const root = expensePieRef.value?.parentElement;
  if (root && typeof ResizeObserver !== "undefined") {
    pieObs = new ResizeObserver(() => {
      syncPies();
      resizePies();
    });
    pieObs.observe(root);
  }
  window.addEventListener("resize", resizePies, { passive: true });
});

onUnmounted(() => {
  window.removeEventListener("resize", resizePies);
  pieObs?.disconnect();
  expenseChart.value?.dispose();
  incomeChart.value?.dispose();
});

watch(
  [expensePieOption, incomePieOption],
  () => {
    syncPies();
  },
  { deep: true },
);
</script>

<style scoped>
.ledger-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
}

.ledger-charts-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  min-width: 0;
  width: 100%;
  padding-left: 4px;
  box-sizing: border-box;
}

.ledger-stats {
  display: grid;
  grid-template-columns: 1fr;
  grid-template-rows: repeat(4, 1fr);
  gap: 4px;

  width: 3.75rem;
  min-width: 3.75rem;
  max-width: 3.75rem;
  height: 108px;
  margin-left: auto;
  margin-top: 12px;
  box-sizing: border-box;
}

.ledger-stat {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 2px 5px;
  min-width: 0;
  min-height: 0;
  height: 100%;
  border-radius: 8px;
  background: var(--color-background-light-light, #f6f8fa);
  box-sizing: border-box;
  cursor: default;
}

.ledger-stat__value {
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: clip;
  white-space: nowrap;
  text-align: right;
  width: 100%;
  max-width: 100%;
}

.ledger-stat--income .ledger-stat__value,
.ledger-stat__value.is-income,
.ledger-table__col-amount.is-income {
  color: var(--color-green, #67c23a);
}

.ledger-stat--expense .ledger-stat__value,
.ledger-stat__value.is-expense,
.ledger-table__col-amount.is-expense {
  color: var(--color-red, #f56c6c);
}

.ledger-pies {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 108px;
  height: 108px;
  margin-top: -6px;
}

.ledger-pie {
  width: 100%;
  height: 100%;
  min-width: 0;
}

.ledger-table-wrap {
  min-width: 0;
  max-height: min(420px, 50vh);
  overflow: auto;
  scrollbar-gutter: stable;
}

.ledger-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 12px;
  line-height: 1.35;
}

.ledger-table th,
.ledger-table td {
  padding: 4px 6px;
  border-bottom: 1px solid var(--color-border, #eaeef2);
  text-align: left;
  vertical-align: middle;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ledger-table th {
  color: var(--color-text-secondary, #666);
  font-weight: 600;
  position: sticky;
  top: 0;
  background: var(--color-background, #fff);
  z-index: 1;
}

.ledger-table__col-date {
  width: 3.25rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ledger-table__col-tags {
  width: 28%;
}

.ledger-table__col-amount {
  width: 4.5rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.ledger-table th.ledger-table__col-amount,
.ledger-table td.ledger-table__col-amount {
  text-align: right;
}

.ledger-table__memo {
  min-width: 0;
}

.ledger-table__empty {
  text-align: center;
  color: var(--color-text-secondary, #999);
  padding: 12px 6px;
}
</style>
