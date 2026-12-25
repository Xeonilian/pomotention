<template>
  <section class="month-review" :class="{ 'is-mobile': isMobile }">
    <div class="month-review__head">
      <span class="month-review__title">Review</span>
    </div>
    <div
      v-if="!editing"
      class="month-review__body"
      title="单击启动编辑"
      @click="startEdit"
    >
      <div v-if="!draft" class="month-review__placeholder">单击填写本月回顾</div>
      <div v-else v-html="html"></div>
    </div>
    <textarea
      v-else
      ref="textareaRef"
      v-model="draft"
      class="month-review__textarea"
      @blur="finishEdit"
    ></textarea>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import type { Activity } from "@/core/types/Activity";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { monthReviewTitle } from "@/core/monthReview";
import { monthKeyFromTs } from "@/services/project/projectProgress";
import { formatMessage } from "@/core/utils/formatMessage";
import { useDevice } from "@/composables/platform/useDevice";
import { useDataStore } from "@/stores/useDataStore";
import { taskService } from "@/services/task/taskService";

const props = defineProps<{
  dateRange: DateRange;
}>();

const { isMobile } = useDevice();
const dataStore = useDataStore();

const monthKey = computed(() => monthKeyFromTs(getDateRangeBounds(props.dateRange).start));
const editing = ref(false);
const draft = ref("");
const baseline = ref("");
const textareaRef = ref<HTMLTextAreaElement | null>(null);

function findReviewActivity() {
  const title = monthReviewTitle(monthKey.value);
  return dataStore.activityList.find((a) => !a.deleted && a.title === title);
}

function readSaved(): string | null {
  const act = findReviewActivity();
  if (!act) return null;
  const task = act.taskId != null ? dataStore.taskById.get(act.taskId) : dataStore.taskByActivityId.get(act.id);
  return task?.description ?? null;
}

/** 无则建隐藏 T 类回顾；有则只改正文。不写 dueDate、不建 Todo。 */
function saveMarkdown(markdown: string) {
  const existing = findReviewActivity();
  const now = Date.now();
  if (existing) {
    const task =
      existing.taskId != null ? dataStore.taskById.get(existing.taskId) : dataStore.taskByActivityId.get(existing.id);
    if (task) {
      task.description = markdown;
      task.synced = false;
      task.lastModified = now;
    }
    existing.synced = false;
    existing.lastModified = now;
    dataStore.saveAllDebounced();
    return;
  }
  const activity: Activity = {
    id: now,
    class: "T",
    title: monthReviewTitle(monthKey.value),
    status: "done",
    parentId: null,
    synced: false,
    deleted: false,
    lastModified: now,
  };
  dataStore.activityList.push(activity);
  const task = taskService.createTaskFromActivity(activity.id, activity.title);
  task.description = markdown;
  dataStore.taskList = [...dataStore.taskList, task];
  activity.taskId = task.id;
  dataStore.saveAllDebounced();
}

const saved = computed(() => readSaved());
const html = computed(() => formatMessage(draft.value || ""));

function syncFromMonth() {
  draft.value = saved.value ?? "";
  editing.value = false;
}

function startEdit() {
  draft.value = saved.value ?? draft.value;
  baseline.value = draft.value;
  editing.value = true;
  nextTick(() => textareaRef.value?.focus());
}

function finishEdit() {
  if (!editing.value) return;
  if (draft.value !== baseline.value) {
    saveMarkdown(draft.value);
  }
  editing.value = false;
}

watch(monthKey, () => {
  draft.value = "";
  editing.value = false;
  syncFromMonth();
});
watch(
  () => dataStore.isDataLoaded,
  (loaded) => {
    if (loaded && !editing.value) syncFromMonth();
  },
  { immediate: true },
);
watch(saved, (text) => {
  if (text && !editing.value) draft.value = text;
});
</script>

<style scoped>
.month-review {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 0;
  padding: 4px 0 0;
  overflow: hidden;
  box-sizing: border-box;
}
.month-review__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}
.month-review__title {
  font-size: 13px;
  font-weight: 600;
}
.month-review__body {
  flex: 1 1 auto;
  overflow: auto;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  font-size: 13px;
  line-height: 1.45;
  cursor: text;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.month-review__body :deep(h2),
.month-review__body :deep(h3) {
  margin: 0.4em 0 0.2em;
  font-size: 13px;
}
.month-review__body :deep(ul) {
  margin: 0.2em 0;
  padding-left: 1.2em;
}
.month-review__placeholder {
  color: var(--color-text-secondary, #8b949e);
  font-size: 13px;
}
.month-review__textarea {
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  min-height: 0;
  margin: 0;
  padding: 6px 8px;
  border: none;
  border-radius: 12px;
  resize: none;
  outline: none;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  box-sizing: border-box;
  background-color: var(--color-background-light-transparent);
}
/* 手机：Review 固定高度，编辑时也不跟着内容长高 */
.month-review.is-mobile {
  flex: 0 0 280px;
  height: 280px;
  max-height: 280px;
  min-height: 280px;
  overflow: hidden;
}

.month-review.is-mobile .month-review__body,
.month-review.is-mobile .month-review__textarea {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}
</style>
