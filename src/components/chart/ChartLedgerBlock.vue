<template>
  <div class="ledger-block">
    <ChartMetricRow
      icon="📉"
      :date-range="dateRange"
      :custom-primary="expenseText"
      :custom-series="expenseSeries"
    />
    <ChartMetricRow
      icon="📈"
      :date-range="dateRange"
      :custom-primary="incomeText"
      :custom-series="incomeSeries"
    />
    <div class="ledger-cats">
      <div ref="catRef" class="ledger-cats-chart"></div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, shallowRef, defineAsyncComponent, toValue, nextTick } from "vue";
import * as echarts from "echarts/core";
import { BarChart } from "echarts/charts";
import { TooltipComponent, GridComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { ECharts } from "echarts/core";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useTagStore } from "@/stores/useTagStore";
import { storeToRefs } from "pinia";
import { aggregateLedger, formatLedgerMoney } from "@/services/ledger/ledgerQueryService";
import { buildCategoryStackBarOption } from "@/services/chart/miniChartOption";
import { addDays, getDateKey } from "@/core/utils";
import type { CustomMetricSeries } from "@/components/chart/ChartMetricRow.vue";

const ChartMetricRow = defineAsyncComponent(() => import("@/components/chart/ChartMetricRow.vue"));

echarts.use([BarChart, TooltipComponent, GridComponent, CanvasRenderer]);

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

const expenseText = computed(() => `-¥${formatLedgerMoney(aggregate.value.stats.totalExpense)}`);
const incomeText = computed(() => `+¥${formatLedgerMoney(aggregate.value.stats.totalIncome)}`);

const dailyMoney = computed(() => {
  const { start, end } = getDateRangeBounds(props.dateRange);
  const dates: string[] = [];
  const expense: number[] = [];
  const income: number[] = [];
  const byDay = new Map<string, { e: number; i: number }>();
  for (const row of aggregate.value.tableRows) {
    const key = getDateKey(row.recordedAt);
    const cur = byDay.get(key) ?? { e: 0, i: 0 };
    if (row.direction === "expense") cur.e += row.amount;
    else cur.i += row.amount;
    byDay.set(key, cur);
  }
  let t = start;
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);
  const endTs = endDay.getTime();
  while (t <= endTs) {
    const key = getDateKey(t);
    dates.push(key);
    const v = byDay.get(key);
    expense.push(v?.e ?? 0);
    income.push(v?.i ?? 0);
    t = addDays(t, 1);
  }
  return { dates, expense, income };
});

const expenseSeries = computed<CustomMetricSeries[]>(() => [
  { key: "ledger_expense", label: "支出", type: "bar", color: "#f56c6c", data: dailyMoney.value.expense },
]);

const incomeSeries = computed<CustomMetricSeries[]>(() => [
  { key: "ledger_income", label: "收入", type: "bar", color: "#67c23a", data: dailyMoney.value.income },
]);

const catOption = computed(() => buildCategoryStackBarOption(aggregate.value.pie.slices));

const catRef = ref<HTMLElement>();
const catChart = shallowRef<ECharts>();
let catObs: ResizeObserver | null = null;

function paintCat() {
  if (!catChart.value) return;
  catChart.value.setOption(catOption.value, true);
}

function resizeCat() {
  const el = catRef.value;
  if (!catChart.value || !el) return;
  if (el.clientWidth <= 0 || el.clientHeight <= 0) return;
  catChart.value.resize();
}

function tryInitCat() {
  const el = catRef.value;
  if (!el || catChart.value) return;
  if (el.clientWidth <= 0 || el.clientHeight <= 0) return;
  catChart.value = echarts.init(el);
  paintCat();
}

onMounted(async () => {
  await nextTick();
  tryInitCat();
  const el = catRef.value;
  if (el && typeof ResizeObserver !== "undefined") {
    catObs = new ResizeObserver(() => {
      if (!catChart.value) tryInitCat();
      else resizeCat();
    });
    catObs.observe(el);
  }
  window.addEventListener("resize", resizeCat, { passive: true });
});

onUnmounted(() => {
  window.removeEventListener("resize", resizeCat);
  catObs?.disconnect();
  catChart.value?.dispose();
});

watch(catOption, () => {
  if (!catChart.value) tryInitCat();
  else paintCat();
}, { deep: true });
</script>

<style scoped>
.ledger-block {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ledger-cats {
  height: 28px;
  min-height: 28px;
  padding: 0 2px;
}

.ledger-cats-chart {
  width: 100%;
  height: 100%;
  min-height: 28px;
}
</style>
