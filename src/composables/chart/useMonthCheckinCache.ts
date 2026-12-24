// 月本打卡缓存：切月命中邻月预计算，数据变更时整表作废
import { computed, ref, watch, type Ref } from "vue";
import type { DateRange } from "@/core/types/ChartConfig";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { computeMonthCheckin, type MonthCheckinResult } from "@/services/chart/reviewStatsService";

function rangeForOffset(offset: number): DateRange {
  return offset === 0 ? { type: "current", unit: "month" } : { type: "offset", unit: "month", value: offset };
}

function scheduleIdle(fn: () => void) {
  const ric = globalThis.requestIdleCallback;
  if (typeof ric === "function") ric(() => fn(), { timeout: 600 });
  else setTimeout(fn, 0);
}

export function useMonthCheckinCache(monthOffset: Ref<number>) {
  const dataStore = useDataStore();
  const projectStore = useProjectStore();
  const cache = new Map<number, MonthCheckinResult>();
  const cacheRev = ref(0);
  let prefetchToken = 0;

  function clearCache() {
    cache.clear();
    prefetchToken++;
    cacheRev.value++;
  }

  function computeOffset(offset: number): MonthCheckinResult {
    return computeMonthCheckin({
      activities: dataStore.activityList,
      todos: dataStore.todoList,
      projects: projectStore.allProjects,
      range: rangeForOffset(offset),
    });
  }

  function getOrCompute(offset: number): MonthCheckinResult {
    const hit = cache.get(offset);
    if (hit) return hit;
    const result = computeOffset(offset);
    cache.set(offset, result);
    return result;
  }

  function prefetchNeighbors(offset: number) {
    const token = prefetchToken;
    scheduleIdle(() => {
      if (token !== prefetchToken || !dataStore.isDataLoaded) return;
      for (const next of [offset - 1, offset + 1]) {
        if (next > 0 || cache.has(next)) continue;
        cache.set(next, computeOffset(next));
      }
    });
  }

  watch(
    () => [dataStore.isDataLoaded, dataStore.activityList, dataStore.todoList, projectStore.allProjects] as const,
    () => {
      clearCache();
      prefetchNeighbors(monthOffset.value);
    },
    { deep: true, immediate: true },
  );

  watch(
    monthOffset,
    (offset) => {
      prefetchNeighbors(offset);
    },
    { immediate: true },
  );

  const checkin = computed<MonthCheckinResult | null>(() => {
    if (!dataStore.isDataLoaded) return null;
    void cacheRev.value;
    return getOrCompute(monthOffset.value);
  });

  return { checkin };
}
