<template>
  <div class="ledger-block">
    <div class="ledger-pies">
      <div ref="expensePieRef" class="ledger-pie" title="支出分类"></div>
      <div ref="incomePieRef" class="ledger-pie" title="收入分类"></div>
    </div>

    <div class="ledger-stats">
      <div class="ledger-stat ledger-stat--income">
        <span class="ledger-stat__label">收入</span>
        <span class="ledger-stat__value" :style="valueStyle(incomeText)">{{ incomeText }}</span>
      </div>
      <div class="ledger-stat ledger-stat--expense">
        <span class="ledger-stat__label">支出</span>
        <span class="ledger-stat__value" :style="valueStyle(expenseText)">{{ expenseText }}</span>
      </div>
      <div class="ledger-stat">
        <span class="ledger-stat__label">笔数</span>
        <span class="ledger-stat__value" :style="valueStyle(String(stats.entryCount))">{{ stats.entryCount }}</span>
      </div>
      <div class="ledger-stat">
        <span class="ledger-stat__label">结余</span>
        <span class="ledger-stat__value" :class="netClass" :style="valueStyle(netText)">{{ netText }}</span>
      </div>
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
import { aggregateLedger } from "@/services/ledger/ledgerQueryService";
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

echarts.use([PieChart, TooltipComponent, CanvasRenderer]);

const props = defineProps<{
  dateRange: DateRange;
}>();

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

watch([expensePieOption, incomePieOption], () => {
  syncPies();
}, { deep: true });
</script>

<style scoped>
.ledger-block {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: 8px;
  min-width: 0;
  width: 100%;
  /* 左侧留空，不贴列边 */
  padding-left: 12px;
  box-sizing: border-box;
}

.ledger-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  grid-template-rows: 1fr 1fr;
  gap: 4px;
  flex: 0 0 8.5rem;
  width: 8.5rem;
  min-width: 8.5rem;
  max-width: 8.5rem;
  margin-left: auto;
}

.ledger-stat {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-end;
  gap: 2px;
  padding: 4px 5px;
  min-width: 0;
  border-radius: 8px;
  background: var(--color-background-light-light, #f6f8fa);
  box-sizing: border-box;
}

.ledger-stat__label {
  font-size: 10px;
  color: var(--color-text-secondary);
  line-height: 1.2;
  text-align: right;
  width: 100%;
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
.ledger-stat__value.is-income {
  color: var(--color-green, #67c23a);
}

.ledger-stat--expense .ledger-stat__value,
.ledger-stat__value.is-expense {
  color: var(--color-red, #f56c6c);
}

.ledger-pies {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 132px;
  height: 132px;
}

.ledger-pie {
  width: 100%;
  height: 100%;
  min-width: 0;
}
</style>
