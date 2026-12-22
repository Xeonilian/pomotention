<template>
  <div class="act-preview">
    <!-- 番茄 / 精力 / 奖赏 / 打扰：与月表明细同口径；无数据不占位 -->
    <div v-if="hasStats" class="act-preview__stats">
      <span v-if="pomoText" class="act-preview__stat" title="番茄">🍅 {{ pomoText }}</span>
      <span v-if="energyText" class="act-preview__stat" title="精力">⚡ {{ energyText }}</span>
      <span v-if="rewardText" class="act-preview__stat" title="奖赏">😀 {{ rewardText }}</span>
      <span v-if="interruptText" class="act-preview__stat" title="打扰">💭 {{ interruptText }}</span>
    </div>

    <div v-if="combinedRecords.length" class="act-preview__timeline">
      <div v-for="record in combinedRecords" :key="`${record.type}-${record.id}`" class="act-preview__point" :title="record.description || undefined">
        <span class="act-preview__icon">{{ recordIcon(record) }}</span>
        <span class="act-preview__value" :style="{ color: recordColor(record) }">{{ formatValue(record) }}</span>
        <span class="act-preview__time">{{ formatTime(recordEventTime(record)) }}</span>
        <span v-if="record.description?.trim()" class="act-preview__desc">{{ record.description }}</span>
      </div>
    </div>

    <div class="act-preview__tab">
      <TabPaneContent :tab="searchTab" hide-toc />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { EnergyRecord, InterruptionRecord, RewardRecord, Task } from "@/core/types/Task";
import type { Activity } from "@/core/types/Activity";
import type { TabItem } from "@/stores/useSearchUiStore";
import { useDataStore } from "@/stores/useDataStore";
import { countCompletedPomos } from "@/services/timer/realPomoState";
import TabPaneContent from "@/components/search/TabPaneContent.vue";

const props = defineProps<{
  activityId: number;
}>();

const dataStore = useDataStore();

const activity = computed<Activity | null>(() => dataStore.activityById.get(props.activityId) ?? null);
const title = computed(() => activity.value?.title?.trim() || "—");
const activityClass = computed(() => (activity.value?.class === "S" ? "S" : "T"));

/** 与数据页 openTab 同源：T→todo，S→sch，否则 activity */
const searchTab = computed<TabItem>(() => {
  const t = title.value;
  if (activityClass.value === "S") {
    const sch = dataStore.scheduleByActivityId.get(props.activityId);
    if (sch) return { key: `sch-${sch.id}`, type: "sch", id: sch.id, title: t };
  } else {
    const todo = dataStore.todoByActivityId.get(props.activityId);
    if (todo) return { key: `todo-${todo.id}`, type: "todo", id: todo.id, title: t };
  }
  return { key: `activity-${props.activityId}`, type: "activity", id: props.activityId, title: t };
});

const linkedTasks = computed<Task[]>(() =>
  dataStore.taskList.filter((t) => !t.deleted && t.sourceId === props.activityId),
);

const pomoCount = computed(() => {
  let n = 0;
  for (const todo of dataStore.todoList) {
    if (todo.deleted || todo.activityId !== props.activityId || todo.pomoType !== "🍅") continue;
    n += countCompletedPomos(todo);
  }
  return n;
});

const energyAvg = computed(() => avgRecords(linkedTasks.value.flatMap((t) => t.energyRecords ?? [])));
const rewardAvg = computed(() => avgRecords(linkedTasks.value.flatMap((t) => t.rewardRecords ?? [])));
const interruptCount = computed(() => linkedTasks.value.reduce((n, t) => n + (t.interruptionRecords?.length ?? 0), 0));

function avgRecords(records: { value: number }[]): number {
  if (!records.length) return 0;
  return records.reduce((s, r) => s + r.value, 0) / records.length;
}

function cellNum(n: number, kind: "avg" | "count"): string {
  if (!(n > 0)) return "";
  if (kind === "avg") return n.toFixed(1).replace(/\.0$/, "");
  return String(n);
}

const pomoText = computed(() => cellNum(pomoCount.value, "count"));
const energyText = computed(() => cellNum(energyAvg.value, "avg"));
const rewardText = computed(() => cellNum(rewardAvg.value, "avg"));
const interruptText = computed(() => cellNum(interruptCount.value, "count"));
const hasStats = computed(() => Boolean(pomoText.value || energyText.value || rewardText.value || interruptText.value));

type CombinedRecord =
  | (EnergyRecord & { type: "energy" })
  | (RewardRecord & { type: "reward" })
  | (InterruptionRecord & { type: "interruption" });

function recordEventTime(record: CombinedRecord): number {
  const t = record.recordedAt;
  if (typeof t === "number" && Number.isFinite(t)) return t;
  return record.id;
}

const combinedRecords = computed<CombinedRecord[]>(() => {
  const energy: CombinedRecord[] = [];
  const reward: CombinedRecord[] = [];
  const interruption: CombinedRecord[] = [];
  for (const t of linkedTasks.value) {
    for (const r of t.energyRecords ?? []) energy.push({ ...r, type: "energy" });
    for (const r of t.rewardRecords ?? []) reward.push({ ...r, type: "reward" });
    for (const r of t.interruptionRecords ?? []) interruption.push({ ...r, type: "interruption" });
  }
  return [...energy, ...reward, ...interruption].sort((a, b) => recordEventTime(a) - recordEventTime(b));
});

function recordIcon(record: CombinedRecord): string {
  if (record.type === "energy") return "⚡";
  if (record.type === "reward") return "😀";
  return record.interruptionType === "I" ? "💭" : "🗣️";
}

function recordColor(record: CombinedRecord): string {
  if (record.type === "energy") return "var(--color-blue)";
  if (record.type === "reward") return "var(--color-orange)";
  return record.interruptionType === "I" ? "var(--color-blue)" : "var(--color-red)";
}

function formatValue(record: CombinedRecord): string {
  if (record.type === "interruption") return record.interruptionType;
  return record.value === 10 ? "X" : String(record.value);
}

function formatTime(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return "--:--";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "--:--";
  return d.toLocaleString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}
</script>

<style scoped>
.act-preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  height: 100%;
  box-sizing: border-box;
}

.act-preview__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 12px;
  flex-shrink: 0;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}

.act-preview__stat {
  white-space: nowrap;
}

.act-preview__timeline {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
  max-height: 22%;
  overflow: auto;
  padding: 4px 0;
  border-top: 1px solid var(--color-background-dark);
  border-bottom: 1px solid var(--color-background-dark);
}

.act-preview__point {
  display: grid;
  grid-template-columns: 1.25rem 1.25rem 3rem 1fr;
  column-gap: 4px;
  align-items: baseline;
  font-size: 12px;
}

.act-preview__desc {
  color: var(--color-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.act-preview__tab {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
}
</style>
