<template>
  <div class="act-preview">
    <div class="act-preview__head">
      <div class="act-preview__title-row">
        <n-tag size="tiny" round :bordered="false" :class="activityClass === 'S' ? 'is-s' : 'is-t'">
          {{ activityClass }}
        </n-tag>
        <span class="act-preview__title" :title="title">{{ title }}</span>
      </div>
      <button type="button" class="act-preview__close" aria-label="关闭" @click="emit('close')">
        <n-icon :size="16"><Dismiss20Regular /></n-icon>
      </button>
    </div>

    <div v-if="tagIds.length" class="act-preview__tags">
      <TagRenderer :tag-ids="tagIds" :is-closeable="false" :display-length="3" size="tiny" />
    </div>

    <div v-if="combinedRecords.length" class="act-preview__timeline">
      <div v-for="record in combinedRecords" :key="`${record.type}-${record.id}`" class="act-preview__point" :title="record.description || undefined">
        <span class="act-preview__icon">{{ recordIcon(record) }}</span>
        <span class="act-preview__value" :style="{ color: recordColor(record) }">{{ formatValue(record) }}</span>
        <span class="act-preview__time">{{ formatTime(recordEventTime(record)) }}</span>
        <span v-if="record.description?.trim()" class="act-preview__desc">{{ record.description }}</span>
      </div>
    </div>

    <div class="act-preview__body">
      <n-empty v-if="!description.trim()" description="暂无笔记" size="small" />
      <div v-else class="act-preview__note" v-html="noteHtml" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import { NEmpty, NIcon, NTag } from "naive-ui";
import { Dismiss20Regular } from "@vicons/fluent";
import type { EnergyRecord, InterruptionRecord, RewardRecord, Task } from "@/core/types/Task";
import type { Activity } from "@/core/types/Activity";
import { useDataStore } from "@/stores/useDataStore";
import { useTaskRecordMarkdown } from "@/composables/task/useTaskRecordMarkdown";

const TagRenderer = defineAsyncComponent(() => import("@/components/TagSystem/TagRenderer.vue"));

const props = defineProps<{
  activityId: number;
  taskId: number | null;
}>();

const emit = defineEmits<{
  close: [];
}>();

const dataStore = useDataStore();
const { parseMarkdown, ensureMarkdownEngine, markdownLoaded } = useTaskRecordMarkdown();
ensureMarkdownEngine();

const activity = computed<Activity | null>(() => dataStore.activityById.get(props.activityId) ?? null);

const task = computed<Task | null>(() => {
  if (props.taskId != null) {
    return dataStore.taskById.get(props.taskId) ?? null;
  }
  return dataStore.taskList.find((t) => !t.deleted && t.sourceId === props.activityId) ?? null;
});

const title = computed(() => activity.value?.title?.trim() || task.value?.activityTitle?.trim() || "—");
const activityClass = computed(() => (activity.value?.class === "S" ? "S" : "T"));
const tagIds = computed(() => activity.value?.tagIds ?? []);
const description = computed(() => task.value?.description ?? "");

const noteHtml = computed(() => {
  const raw = description.value;
  if (!raw.trim()) return "";
  if (!markdownLoaded.value) return raw.replace(/\n/g, "<br/>");
  try {
    return String(parseMarkdown(raw));
  } catch {
    return raw.replace(/\n/g, "<br/>");
  }
});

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
  const t = task.value;
  if (!t) return [];
  const energy = (t.energyRecords ?? []).map((r) => ({ ...r, type: "energy" as const }));
  const reward = (t.rewardRecords ?? []).map((r) => ({ ...r, type: "reward" as const }));
  const interruption = (t.interruptionRecords ?? []).map((r) => ({ ...r, type: "interruption" as const }));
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

.act-preview__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}

.act-preview__title-row {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
}

.act-preview__title {
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.act-preview__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: none;
  background: transparent;
  padding: 2px;
  color: var(--color-text-secondary);
  cursor: pointer;
  border-radius: 4px;
}

.act-preview__close:hover {
  color: var(--color-text-primary);
  background: rgba(0, 0, 0, 0.04);
}

.act-preview__tags {
  flex-shrink: 0;
}

.act-preview__timeline {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex-shrink: 0;
  max-height: 30%;
  overflow: auto;
  padding: 4px 0;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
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

.act-preview__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  font-size: 13px;
  line-height: 1.5;
}

.act-preview__note {
  padding: 4px 2px 12px;
  word-break: break-word;
}

.act-preview :deep(.n-tag.is-t) {
  color: var(--color-blue);
  background: var(--color-blue-light);
}

.act-preview :deep(.n-tag.is-s) {
  color: var(--color-red);
  background: var(--color-red-light);
}
</style>
