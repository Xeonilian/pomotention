<template>
  <div class="ledger-block" :class="{ 'is-mobile': isMobile }">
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
        <!-- 点笔数：交给父级把整块账本挪到趋势位 -->
        <button
          v-if="dockable"
          type="button"
          class="ledger-stat ledger-stat--count"
          :class="{ 'is-open': docked }"
          title="笔数"
          @click="emit('toggle-entries')"
        >
          <span class="ledger-stat__value" :style="valueStyle(String(stats.entryCount))">{{ stats.entryCount }}</span>
        </button>
        <div v-else class="ledger-stat" title="笔数">
          <span class="ledger-stat__value" :style="valueStyle(String(stats.entryCount))">{{ stats.entryCount }}</span>
        </div>
      </div>
    </div>

    <!-- 只读明细：列与排序跟账本统计表；无删改追加 -->
    <div v-if="tableVisible" class="ledger-table-wrap">
      <table class="ledger-table">
        <colgroup>
          <col class="ledger-table__col-date" />
          <col class="ledger-table__col-tags" />
          <col />
          <col class="ledger-table__col-amount" />
        </colgroup>
        <thead>
          <tr>
            <th class="ledger-table__col-date">
              <button
                type="button"
                class="ledger-table__sort-head"
                :class="{ 'is-active': tableSort === 'time' }"
                title="按时序排序"
                @click="tableSort = 'time'"
              >
                日期
                <n-icon :size="12"><ArrowSortDownLines24Regular /></n-icon>
              </button>
            </th>
            <th class="ledger-table__col-tags">
              <button
                type="button"
                class="ledger-table__sort-head"
                :class="{ 'is-active': tableSort === 'tag' }"
                title="按分类排序"
                @click="tableSort = 'tag'"
              >
                分类
                <n-icon :size="12"><TextSortAscending16Regular /></n-icon>
              </button>
            </th>
            <th>备注</th>
            <th class="ledger-table__col-amount">
              <button
                type="button"
                class="ledger-table__sort-head ledger-table__sort-head--amount"
                :class="{ 'is-active': tableSort === 'amount' }"
                title="按金额从多到少"
                @click="tableSort = 'amount'"
              >
                金额
                <n-icon :size="12"><ArrowSortDown24Filled /></n-icon>
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in tableRows" :key="row.id">
            <td class="ledger-table__col-date">{{ formatRowDate(row.recordedAt) }}</td>
            <td class="ledger-table__col-tags" :title="row.categoryLabels.join(' ')">
              {{ row.categoryLabels.join(" ") }}
            </td>
            <td class="ledger-table__memo" :title="row.memo || ''">{{ row.memo || "" }}</td>
            <td class="ledger-table__col-amount" :class="row.direction === 'income' ? 'is-income' : 'is-expense'">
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
import { NIcon } from "naive-ui";
import { ArrowSortDown24Filled, ArrowSortDownLines24Regular, TextSortAscending16Regular } from "@vicons/fluent";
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
import { useDevice } from "@/composables/platform/useDevice";
import { aggregateLedger, formatLedgerMoney, type LedgerTableRow, type LedgerTableSort } from "@/services/ledger/ledgerQueryService";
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
    /** 布局要求常驻明细（关趋势或无项目，或已挪到趋势位） */
    showEntries?: boolean;
    /** 点笔数可展开/收回，由父级改布局 */
    dockable?: boolean;
    /** 账本已挪到展开布局，再点一次退回 */
    docked?: boolean;
  }>(),
  { showEntries: false, dockable: false, docked: false },
);

const emit = defineEmits<{
  "toggle-entries": [];
}>();

const { isMobile } = useDevice();
const dataStore = useDataStore();
const tagStore = useTagStore();
const tableSort = ref<LedgerTableSort>("time");
const tableVisible = computed(() => props.showEntries);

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
    tableSort.value,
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

const expensePieOption = computed(() => buildCategoryDonutOption(aggregate.value.pie.slices, "#e4e7ec", isMobile.value));
const incomePieOption = computed(() => buildCategoryDonutOption(aggregate.value.incomePie.slices, "#e4e7ec", isMobile.value));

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
  /* 圈与数字列稍拉开；两圈间距仍由 .ledger-pies 控制 */
  gap: 20px;
  min-width: 0;
  width: max-content;
  max-width: 100%;
  /* 单独占一列时，图在列里居中 */
  align-self: center;
  padding-left: 0;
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
  height: 120px;
  margin-left: 0;
  margin-top: 0;
  box-sizing: border-box;
  flex: 0 0 auto;
}

.ledger-stat {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 2px 5px;
  min-width: 0;
  min-height: 0;
  height: 100%;
  border: none;
  border-radius: 8px;
  background: var(--color-background-light-light, #f6f8fa);
  box-sizing: border-box;
  cursor: default;
  font: inherit;
  color: inherit;
}

.ledger-stat--count {
  cursor: pointer;
}

.ledger-stat--count.is-open {
  background: color-mix(in srgb, var(--color-red, #f56c6c) 22%, var(--color-background, #fff));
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
  display: flex;
  flex-direction: row;
  gap: 24px;
  flex: 0 0 auto;
  width: max-content;
  height: 120px;
  margin-top: 0;
}

.ledger-pie {
  /* 画布大于圈，点击放大后边缘仍画得下 */
  width: 120px;
  height: 120px;
  flex: 0 0 auto;
  overflow: visible;
}

.ledger-table-wrap {
  min-width: 0;
  max-height: min(420px, 50vh);
  overflow: auto;
  scrollbar-gutter: stable;
  border: 1px solid var(--n-border-color, var(--color-border, #eaeef2));
  border-radius: 8px;
}

.ledger-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 12px;
}

.ledger-table th,
.ledger-table td {
  padding: 5px 6px;
  border-bottom: 1px solid var(--n-border-color, var(--color-border, #eaeef2));
  text-align: left;
  vertical-align: middle;
}

.ledger-table th {
  color: var(--color-text-secondary, #666);
  font-weight: 500;
  position: sticky;
  top: 0;
  background: var(--color-background, #fff);
  z-index: 1;
}

.ledger-table__sort-head {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  font: inherit;
  font-weight: 500;
  color: inherit;
  cursor: pointer;
  white-space: nowrap;
}

.ledger-table__sort-head.is-active {
  color: var(--n-primary-color, #2080f0);
}

.ledger-table__sort-head--amount {
  justify-content: flex-end;
  width: 100%;
}

.ledger-table__sort-head :deep(.n-icon) {
  display: flex;
}

.ledger-table__col-date {
  width: 3.5rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ledger-table__col-tags {
  width: 28%;
  color: var(--color-text-secondary);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ledger-table__col-amount {
  width: 5.5rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  white-space: nowrap;
}

.ledger-table th.ledger-table__col-amount,
.ledger-table td.ledger-table__col-amount {
  text-align: right;
}

.ledger-table__memo {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ledger-table__empty {
  text-align: center;
  color: var(--color-text-secondary, #999);
  padding: 12px 6px;
}

/* 手机：左右留边；统计靠右顶对齐；两圈占剩余宽并居中 */
.ledger-block.is-mobile {
  padding-left: 12px;
  /* 容器右 margin 比左少 2px，表右边多留一点才和左边齐 */
  padding-right: 14px;
}

.ledger-block.is-mobile .ledger-charts-row {
  width: 100%;
  max-width: 100%;
  align-items: flex-start;
  gap: 8px;
}

.ledger-block.is-mobile .ledger-pies {
  flex: 1 1 auto;
  width: auto;
  min-width: 0;
  justify-content: center;
  /* 画布加大后收一点两圈间距，窄屏仍能并排 */
  gap: 2px;
}

.ledger-block.is-mobile .ledger-stats {
  margin-top: 0;
}

/* 窄屏单列：表在圈下，左右留边；四个数字 2×2 */
@media (max-width: 900px) {
  .ledger-block:not(.is-mobile) {
    padding-left: 12px;
    /* 容器右 margin 比左少 2px，表右边多留一点才和左边齐 */
    padding-right: 14px;
  }

  .ledger-charts-row {
    gap: 48px;
  }

  .ledger-stats {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr 1fr;
    width: 7.5rem;
    min-width: 7.5rem;
    max-width: 7.5rem;
    height: 100px;
  }
}
</style>
