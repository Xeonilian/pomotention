<template>
  <section class="month-review" :class="{ 'is-mobile': isMobile }" :style="markdownReaderStyle">
    <div class="month-review__toolbar">
      <div class="month-review__month">
        <n-button text size="small" title="上一月" @click="emit('prev-month')">
          <template #icon>
            <n-icon><ArrowLeft24Filled /></n-icon>
          </template>
        </n-button>
        <span class="month-review__month-label">{{ monthLabel }}</span>
        <n-button text size="small" title="下一月" :disabled="!canNextMonth" @click="emit('next-month')">
          <template #icon>
            <n-icon><ArrowRight24Filled /></n-icon>
          </template>
        </n-button>
      </div>
      <div class="month-review__actions">
        <n-button text circle size="small" title="复盘布局" @mousedown.prevent @click="emit('open-layout')">
          <template #icon>
            <n-icon><SquareMultiple20Regular /></n-icon>
          </template>
        </n-button>
        <n-button text circle size="small" title="书写模板" @mousedown.prevent @click="openTemplateDialog">
          <template #icon>
            <n-icon><BookAdd20Regular /></n-icon>
          </template>
        </n-button>
        <n-button text circle size="small" title="下载 CSV" :disabled="busy" @mousedown.prevent @click="downloadCsv">
          <template #icon>
            <n-icon><ArrowDownload20Regular /></n-icon>
          </template>
        </n-button>
      </div>
    </div>
    <div
      v-if="!editing"
      class="month-review__body md-reader"
      :class="`md-theme-${settingStore.settings.markdownReaderTheme || 'classic'}`"
      title="单击启动编辑"
      @click="startEdit"
    >
      <div v-if="!draft" class="month-review__placeholder">单击开启月度复盘</div>
      <div v-else v-html="html"></div>
    </div>
    <textarea
      v-else
      ref="textareaRef"
      v-model="draft"
      v-bind="formField('chart-month-review')"
      class="month-review__textarea"
      @blur="finishEdit"
    ></textarea>
    <TemplateDialog
      :show="showTemplateDialog"
      :templates="templateStore.allTemplates"
      @update:show="showTemplateDialog = $event"
      @confirm="handleTemplateConfirm"
      @delete="handleDeleteTemplate"
    />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, toValue, watch } from "vue";
import { NButton, NIcon, useNotification } from "naive-ui";
import { ArrowDownload20Regular, ArrowLeft24Filled, ArrowRight24Filled, BookAdd20Regular, SquareMultiple20Regular } from "@vicons/fluent";
import type { Activity } from "@/core/types/Activity";
import type { DateRange } from "@/core/types/ChartConfig";
import { getDateRangeBounds } from "@/core/types/ChartConfig";
import { collapseMonthReview, readMonthReviewMarkdown, saveMonthReviewMarkdown } from "@/services/chart/monthReviewRecord";
import { monthKeyFromTs } from "@/services/project/projectProgress";
import { formField } from "@/core/utils/formField";
import { markdownReaderCssVars } from "@/core/utils/markdownReaderStyle";
import { useTaskRecordMarkdown } from "@/composables/task/useTaskRecordMarkdown";
import "highlight.js/styles/github.css";
import { saveTextFile } from "@/core/utils/saveTextFile";
import { useDevice } from "@/composables/platform/useDevice";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useTagStore } from "@/stores/useTagStore";
import { useTemplateStore } from "@/stores/useTemplateStore";
import TemplateDialog from "@/components/TaskTracker/TemplateDialog.vue";
import type { Template } from "@/core/types/Template";
import type { MonthCheckinRow } from "@/services/chart/reviewStatsService";
import {
  buildMonthReviewCsv,
  buildMonthReviewMarkdown,
  monthReviewCsvFilename,
  type MonthReviewBuildInput,
} from "@/services/chart/monthReviewFacts";

const props = defineProps<{
  dateRange: DateRange;
  checkinRows: MonthCheckinRow[];
  monthLabel: string;
  canNextMonth: boolean;
}>();

const emit = defineEmits<{
  "prev-month": [];
  "next-month": [];
  "open-layout": [];
  "review-open": [];
  "review-close": [];
}>();

const { isMobile } = useDevice();
const notification = useNotification();
const dataStore = useDataStore();
const projectStore = useProjectStore();
const settingStore = useSettingStore();
const tagStore = useTagStore();
const templateStore = useTemplateStore();
const { ensureMarkdownEngine, parseMarkdown, markdownLoaded } = useTaskRecordMarkdown();
const markdownReaderStyle = computed(() =>
  markdownReaderCssVars({
    fontSize: settingStore.settings.markdownReaderFontSize,
    lineHeight: settingStore.settings.markdownReaderLineHeight,
    maxWidthRem: settingStore.settings.markdownReaderMaxWidthRem,
  }),
);

const monthKey = computed(() => monthKeyFromTs(getDateRangeBounds(props.dateRange).start));
const editing = ref(false);
const draft = ref("");
const baseline = ref("");
const busy = ref(false);
const textareaRef = ref<HTMLTextAreaElement | null>(null);
const showTemplateDialog = ref(false);

function readSaved(): string | null {
  return readMonthReviewMarkdown(monthKey.value);
}

/** 无则建隐藏 T 类回顾；有则只改正文。写前先收口同月多余条。 */
function saveMarkdown(markdown: string) {
  saveMonthReviewMarkdown(monthKey.value, markdown);
}

const saved = computed(() => readSaved());
const html = computed(() => {
  void markdownLoaded.value;
  return parseMarkdown(draft.value || "");
});

onMounted(() => {
  void ensureMarkdownEngine();
});

function ledgerQuery(): MonthReviewBuildInput["ledger"] {
  const activityMap = toValue(dataStore.activityById) as Map<number, Activity>;
  return {
    entries: dataStore.ledgerList ?? [],
    filterTagIds: [],
    filterStarredOnly: false,
    getTodoById: (todoId) => dataStore.todoById.get(todoId),
    getTodoByActivityId: (activityId) => dataStore.todoByActivityId.get(activityId),
    getScheduleById: (scheduleId) => dataStore.scheduleById.get(scheduleId),
    getScheduleByActivityId: (activityId) => dataStore.scheduleByActivityId.get(activityId),
    getActivity: (activityId) => activityMap.get(activityId),
    getActivityTagIds: (activityId) => activityMap.get(activityId)?.tagIds,
    hasStarredTaskForActivity: (id) => dataStore.hasStarredTaskForActivity(id),
    getTagName: (id) => tagStore.getTag(id)?.name,
  };
}

function buildInput(): MonthReviewBuildInput {
  return {
    range: props.dateRange,
    activities: dataStore.activityList,
    todos: dataStore.todoList,
    tasks: dataStore.taskList,
    projects: projectStore.allProjects,
    checkinRows: props.checkinRows,
    activityById: toValue(dataStore.activityById) as Map<number, Activity>,
    drinkCupMl: settingStore.settings.drinkCupMl ?? 200,
    ledger: ledgerQuery(),
  };
}

function freshMarkdown(): string {
  return buildMonthReviewMarkdown(buildInput());
}

function syncFromMonth() {
  collapseMonthReview(monthKey.value);
  draft.value = saved.value ?? "";
  if (editing.value) emit("review-close");
  editing.value = false;
}

function isBlankReview(text: string | null | undefined): boolean {
  return !text || !text.trim();
}

function startEdit() {
  collapseMonthReview(monthKey.value);
  // 空白（含用户删空）再点，重新抽当月事实稿
  if (isBlankReview(saved.value) && isBlankReview(draft.value)) {
    draft.value = freshMarkdown();
  } else if (!isBlankReview(saved.value)) {
    draft.value = saved.value ?? "";
  }
  baseline.value = draft.value;
  editing.value = true;
  emit("review-open");
  nextTick(() => textareaRef.value?.focus());
}

function finishEdit() {
  if (!editing.value) return;
  // 删空也要落盘，否则下次点击仍读到旧稿
  if (draft.value !== (saved.value ?? "") && (!isBlankReview(draft.value) || !isBlankReview(saved.value))) {
    saveMarkdown(draft.value);
  }
  editing.value = false;
  emit("review-close");
}

function openTemplateDialog() {
  templateStore.reloadTemplates();
  showTemplateDialog.value = true;
}

function handleTemplateConfirm(template: Template) {
  const exists = templateStore.allTemplates.some((t) => t.id === template.id);
  if (!exists) {
    templateStore.addTemplate(template.title, template.content);
  } else {
    templateStore.updateTemplate(template.id, {
      title: template.title,
      content: template.content,
    });
  }
}

function handleDeleteTemplate(templateId: number) {
  templateStore.removeTemplate(templateId);
}

async function downloadCsv() {
  busy.value = true;
  try {
    collapseMonthReview(monthKey.value);
    const markdown = saved.value || draft.value || freshMarkdown();
    const result = await saveTextFile({
      contents: buildMonthReviewCsv(buildInput(), markdown),
      filename: monthReviewCsvFilename(monthKey.value),
      mime: "text/plain;charset=utf-8",
    });
    if (!result.ok && result.reason === "cancelled") return;
    if (!result.ok) {
      notification.error({ content: result.detail || "CSV 导出失败", duration: 4000 });
      return;
    }
    notification.success({ content: "已导出当月 CSV", duration: 2500 });
  } finally {
    busy.value = false;
  }
}

watch(monthKey, () => {
  draft.value = "";
  if (editing.value) emit("review-close");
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
  position: relative;
  flex: 0 1 auto;
  display: flex;
  flex-direction: column;
  gap: 0;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 0;
  height: auto;
  padding: 6px 8px;
  overflow: hidden;
  box-sizing: border-box;

  /* 与明细表同一套细框 */
  border: 1px solid var(--n-border-color, var(--color-border, #eaeef2));
  border-radius: 8px;
}
.month-review__toolbar {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  padding: 2px 0 6px;
}

.month-review__month {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
}

.month-review__month-label {
  font-family: "SF Mono", Monaco, Consolas, "Courier New", monospace;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.5px;
  min-width: 5.5em;
  text-align: center;
  color: #24292f;
}

.month-review__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}
.month-review__body {
  flex: 0 1 auto;
  overflow: auto;
  min-width: 0;
  min-height: 0;
  max-width: 100%;
  cursor: text;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.month-review__body.md-reader :deep(> :first-child) {
  margin-top: 0;
}
/* 经典主题与任务正文同一套；其它主题走 markdown-reader-themes.css */
.month-review__body.md-theme-classic {
  line-height: var(--md-line-height, 1.6);
}
.month-review__body.md-theme-classic :deep(h1) {
  font-size: 22px;
  margin-top: 0.3em;
  margin-bottom: 0.1em;
}
.month-review__body.md-theme-classic :deep(h2) {
  font-size: 18px;
  margin-top: 0.3em;
  margin-bottom: 0.1em;
}
.month-review__body.md-theme-classic :deep(h3) {
  font-size: 16px;
  margin-top: 0.1em;
  margin-bottom: 0.1em;
}
.month-review__body.md-theme-classic :deep(h4),
.month-review__body.md-theme-classic :deep(h5),
.month-review__body.md-theme-classic :deep(h6) {
  margin-top: 0.1em;
  margin-bottom: 0.1em;
}
.month-review__body.md-theme-classic :deep(p) {
  margin: 2px;
}
.month-review__body.md-theme-classic :deep(pre) {
  margin: 2px;
  border-radius: 8px;
  padding: 8px;
  font-family: "Consolas", "Monaco", "Courier New", monospace;
}
.month-review__body.md-theme-classic :deep(code) {
  background-color: var(--color-blue-light);
  font-family: "Consolas", "Monaco", "Courier New", monospace;
  border-radius: 4px;
  margin: 2px;
  padding: 2px;
  line-height: inherit;
}
.month-review__body.md-theme-classic :deep(pre code) {
  background-color: var(--color-background-light-transparent);
  font-family: "Consolas", "Monaco", "Courier New", monospace;
  padding: 8px;
}
.month-review__body.md-theme-classic :deep(blockquote) {
  background-color: var(--color-background-light-transparent);
  border-radius: 4px;
  margin: 2px;
  padding: 2px;
}
.month-review__body.md-theme-classic :deep(table) {
  border-collapse: collapse;
  width: 100%;
  margin: 0.5em 0;
  background-color: var(--color-background-light-transparent);
  border-radius: 4px;
  overflow: hidden;
}
.month-review__body.md-theme-classic :deep(th) {
  background-color: var(--color-background-light);
  padding: 4px 8px;
  text-align: left;
  font-weight: 600;
  border: 1px solid var(--color-background-dark);
}
.month-review__body.md-theme-classic :deep(td) {
  padding: 4px 8px;
  border: 1px solid var(--color-background-dark);
  background-color: var(--color-background);
}
.month-review__body.md-theme-classic :deep(tr:nth-child(even) td) {
  background-color: var(--color-background-light-light);
}
.month-review__body.md-theme-classic :deep(ul),
.month-review__body.md-theme-classic :deep(ol) {
  padding-left: 2em;
  margin: 0.5em 0;
}
.month-review__body :deep(.markdown-checkbox),
.month-review__body :deep(li input[type="checkbox"]) {
  margin-right: 4px;
  width: 16px;
  height: 16px;
  vertical-align: -0.35em;
  pointer-events: none;
  cursor: not-allowed;
  appearance: none;
  -webkit-appearance: none;
  border: 1px solid var(--color-background-dark);
  background-color: var(--color-background-light);
  border-radius: 3px;
  position: relative;
  display: inline-block;
}
.month-review__body :deep(.markdown-checkbox:checked) {
  background-color: var(--color-blue);
  border-color: var(--color-blue);
}
.month-review__body :deep(.markdown-checkbox:checked::after) {
  content: "";
  position: absolute;
  left: 4px;
  top: -1px;
  width: 5px;
  height: 10px;
  border: solid var(--color-background);
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}
.month-review__body :deep(.highlight-text) {
  background-color: var(--color-yellow-light);
  border-radius: 4px;
  padding: 2px 0;
  line-height: inherit;
}
.month-review__body :deep(.highlight-post.highlight-r) {
  background-color: color-mix(in srgb, var(--color-red) 35%, transparent);
}
.month-review__body :deep(.highlight-post.highlight-g) {
  background-color: color-mix(in srgb, var(--color-green) 40%, transparent);
}
.month-review__body :deep(.highlight-post.highlight-b) {
  background-color: color-mix(in srgb, var(--color-blue) 35%, transparent);
}
.month-review__placeholder {
  color: var(--color-text-secondary, #8b949e);
  box-sizing: border-box;
  min-height: 180px;
  display: flex;
  padding-top: 20px;
  justify-content: center;
  text-align: center;
}
.month-review__textarea {
  flex: 0 1 auto;
  width: 100%;
  height: auto;
  min-height: 180px;
  field-sizing: content;
  overflow: auto;
  margin: 0;
  padding: 6px 8px;
  border: none;
  border-radius: 12px;
  resize: none;
  outline: none;
  font-family: inherit;
  font-size: var(--md-font-size, 14px);
  line-height: var(--md-line-height, 1.6);
  box-sizing: border-box;
  background-color: var(--color-background-light-transparent);
}
/* 手机：Review 固定高度，编辑时也不跟着内容长高 */
.month-review.is-mobile {
  flex: 0 0 560px;
  height: 560px;
  max-height: 560px;
  min-height: 560px;
  overflow: hidden;
}

.month-review.is-mobile .month-review__body,
.month-review.is-mobile .month-review__textarea {
  flex: 1 1 auto;
  min-height: 0;
  height: 100%;
  overflow: auto;
}

/* 900px 起单列：尚未算手机时也给同样默认高度，避免缩成内容高 */
@media (max-width: 900px) {
  .month-review {
    flex: 0 0 560px;
    height: 560px;
    max-height: 560px;
    min-height: 560px;
    overflow: hidden;
  }

  .month-review__body,
  .month-review__textarea {
    flex: 1 1 auto;
    min-height: 0;
    height: 100%;
    overflow: auto;
  }
}

/* Review 在右列时也走同一套：能滚，条只在 hover 时出现 */
.month-review__body,
.month-review__textarea {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
}

.month-review__body:hover,
.month-review__textarea:hover {
  scrollbar-color: var(--color-background-dark) transparent;
}

.month-review__body::-webkit-scrollbar,
.month-review__textarea::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.month-review__body::-webkit-scrollbar-thumb,
.month-review__textarea::-webkit-scrollbar-thumb,
.month-review__body::-webkit-scrollbar-track,
.month-review__textarea::-webkit-scrollbar-track {
  background: transparent;
  border-radius: 3px;
}

.month-review__body:hover::-webkit-scrollbar-thumb,
.month-review__textarea:hover::-webkit-scrollbar-thumb {
  background-color: var(--color-background-dark);
}
</style>
