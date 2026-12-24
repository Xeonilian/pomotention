<template>
  <div class="tab-pane-container">
    <!-- Meta 信息行 -->
    <div class="meta-row" :class="{ 'meta-row--with-toc': !hideToc && isMobile && tocItems.length > 0 }">
      <div class="meta-row-main">
        <div class="meta-row-tags">
          <!-- 切换任务加星按钮 -->
          <span class="star-btn-placeholder">
            <n-button
              v-if="content.activity.value?.taskId"
              text
              type="warning"
              @click="dataStore.toggleTaskStar(content.task.value!.id)"
              title="切换加星"
              class="star-btn"
            >
              <template #icon>
                <n-icon>
                  <Star20Filled v-if="content.task.value?.starred" />
                  <Star20Regular v-else />
                </n-icon>
              </template>
            </n-button>
          </span>
          <!-- 打开标签管理器的按钮：与星标相邻，再接 TagRenderer，换行时三者仍连续 -->
          <n-button text class="tag-manager-btn" @click="openTagManager">
            <template #icon>
              <n-icon color="var(--color-blue)"><Tag16Regular /></n-icon>
            </template>
          </n-button>
          <TagRenderer
            class="tab-pane-tags"
            :tag-ids="content.tagIds.value"
            :isCloseable="true"
            @remove-tag="content.removeTag"
            @tag-click="handleTagClick"
            size="small"
            title="点击标签筛选或清除筛选 | 点击❌删除标签"
          />
        </div>
        <div class="meta-row-content">
          <!-- 实际开始 + 实际耗时（分钟）；无开始则整段不显示，不用估计 -->
          <span v-if="metaClockText" class="meta-time meta-time--clock" :title="metaClockTitle">
            <n-icon size="16" class="meta-clock-icon"><Clock20Regular /></n-icon>
            {{ metaClockText }}
          </span>
          <span v-if="props.tab.type === 'sch' && scheduleLocation" class="meta-time meta-time--loc" :title="scheduleLocation">
            <n-icon size="16" class="meta-clock-icon"><Location20Regular /></n-icon>
            {{ scheduleLocation }}
          </span>
          <!-- 批注：note 模式 / 后批划选 -->
          <span v-if="content.task.value" class="anno-toolbar">
            <n-button
              text
              size="small"
              class="anno-btn"
              :type="anno.mode === 'note' ? 'primary' : 'default'"
              title="Note 编辑模式"
              @click="anno.toggleNoteMode"
            >
              <template #icon>
                <n-icon><Note20Regular /></n-icon>
              </template>
            </n-button>
            <n-button
              text
              size="small"
              class="anno-btn"
              :type="anno.mode === 'highlight' ? 'primary' : 'default'"
              title="批注模式"
              @click="anno.toggleHighlightMode"
            >
              <template #icon>
                <n-icon><Highlight20Regular /></n-icon>
              </template>
            </n-button>
            <span v-if="anno.mode === 'highlight'" class="anno-swatches">
              <button
                v-for="c in anno.postColors"
                :key="c"
                type="button"
                class="anno-swatch"
                :class="[`anno-swatch--${c}`, { 'anno-swatch--active': anno.highlightTool === c }]"
                @click="anno.setHighlightTool(c)"
              />
              <button
                type="button"
                class="anno-swatch anno-erase"
                :class="{ 'anno-swatch--active': anno.highlightTool === 'erase' }"
                @click="anno.setHighlightTool('erase')"
              />
            </span>
          </span>
        </div>
      </div>
      <!-- 手机：固定右栏，不随 tag/时间换行漂移，也不被 overflow 裁掉 -->
      <button
        v-if="!hideToc && isMobile && tocItems.length"
        type="button"
        class="md-toc-meta-toggle"
        :title="tocCollapsed ? '展开目录' : '收起目录'"
        @click="tocCollapsed = !tocCollapsed"
      >
        <n-icon size="20">
          <ChevronDown20Filled v-if="tocCollapsed" />
          <ChevronUp20Filled v-else />
        </n-icon>
      </button>
    </div>
    <!-- 手机：目录上下展开，夹在 meta 与正文之间 -->
    <MarkdownTocNav
      v-if="!hideToc && isMobile"
      v-model:collapsed="tocCollapsed"
      layout="stack"
      :show-toggle="false"
      :items="tocItems"
      @select="scrollToHeading"
    />
    <p v-if="anno.paintHint" class="anno-hint">{{ anno.paintHint }}</p>
    <!-- 任务内容区：左正文 + 右目录（电脑）；篇幅变量挂在 content -->
    <div class="content" :style="markdownReaderStyle">
      <div ref="contentMainRef" class="content-main">
        <template v-if="content.task.value">
          <div
            class="task-content md-reader"
            :class="[
              `md-theme-${settingStore.settings.markdownReaderTheme || 'classic'}`,
              {
                'task-content--paint': anno.mode === 'highlight' && !anno.isErasePen,
                'task-content--erase': anno.isErasePen,
              },
            ]"
            v-html="renderedTaskHtml"
            @pointerdown="onBodyPointerDown"
            @pointermove="onBodyPointerMove"
            @pointerup="onBodyPointerUp"
            @pointercancel="onBodyPointerUp"
            @click="onBodyClick"
            @contextmenu="onBodyContextMenu"
          ></div>
          <TaskNoteRegion
            :notes="anno.notes"
            :editable="true"
            :force-editing="anno.mode === 'note'"
            :theme-class="`md-theme-${settingStore.settings.markdownReaderTheme || 'classic'}`"
            :reader-style="markdownReaderStyle"
            :render-note="renderNoteHtml"
            @commit="anno.commitNote"
          />
        </template>
        <div v-else class="empty">暂无任务</div>
      </div>
      <MarkdownTocNav v-if="!hideToc && !isMobile" v-model:collapsed="tocCollapsed" layout="side" :items="tocItems" @select="scrollToHeading" />
    </div>

    <!-- 标签管理器 Modal -->
    <TagManager
      v-model="tagIdsProxy"
      :show="showTagManager"
      @update:show="showTagManager = $event"
      @after-leave="handleTagManagerClose"
      :tabId="tab.id"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, toRef, reactive } from "vue";
import { storeToRefs } from "pinia";
import { NButton, NIcon } from "naive-ui";
import {
  Star20Filled,
  Star20Regular,
  Tag16Regular,
  ChevronDown20Filled,
  ChevronUp20Filled,
  Clock20Regular,
  Location20Regular,
  Note20Regular,
  Highlight20Regular,
} from "@vicons/fluent";

// 导入核心工具
import { useSearchTab } from "@/composables/search/useSearchTab";
import { useActivityTagEditor } from "@/composables/activity/useActivityTagEditor";
import { useDevice } from "@/composables/platform/useDevice";
import { useTaskAnnotationModes } from "@/composables/task/useTaskAnnotationModes";
import { useDataStore } from "@/stores/useDataStore";
import { useSearchUiStore } from "@/stores/useSearchUiStore";
import { useSettingStore } from "@/stores/useSettingStore";
import type { TabItem } from "@/stores/useSearchUiStore";
import { highlightSearchInHtml } from "@/core/utils/highlightSearchQuery";
import { markdownReaderCssVars } from "@/core/utils/markdownReaderStyle";
import { parseMarkdownWithToc, type MarkdownTocItem } from "@/core/utils/markdownToc";
import { createTaskMarkdown } from "@/core/utils/taskMarkdown";
// 导入子组件
import TagRenderer from "@/components/TagSystem/TagRenderer.vue";
import TagManager from "@/components/TagSystem/TagManager.vue";
import MarkdownTocNav from "@/components/search/MarkdownTocNav.vue";
import TaskNoteRegion from "@/components/task/TaskNoteRegion.vue";

const TOC_COLLAPSED_KEY = "pomotention.md-toc-collapsed";

// 1. 定义 props
const props = defineProps<{
  tab: TabItem;
  /** Chart 等窄栏：不渲染笔记目录 */
  hideToc?: boolean;
}>();

// 2. 实例化需要的 stores 和 composables
const dataStore = useDataStore();
const searchUiStore = useSearchUiStore();
const settingStore = useSettingStore();
const { isMobile } = useDevice();
const { searchQuery } = storeToRefs(searchUiStore);
const tocCollapsed = ref(sessionStorage.getItem(TOC_COLLAPSED_KEY) === "1");
const tagEditor = useActivityTagEditor();
const markdownReaderStyle = computed(() =>
  markdownReaderCssVars({
    fontSize: settingStore.settings.markdownReaderFontSize,
    lineHeight: settingStore.settings.markdownReaderLineHeight,
    maxWidthRem: settingStore.settings.markdownReaderMaxWidthRem,
  }),
);

const { toggleFilterTagId } = searchUiStore;

// 3. 核心：为当前 tab 调用 useTabContent
// toRef 将 props.tab (一个响应式对象) 转换为 ref，符合 useTabContent 的参数要求
const tabRef = toRef(props, "tab");
const content = useSearchTab(tabRef);

// 4. 标签管理器相关逻辑 (从 Search.vue 迁移过来)
const showTagManager = ref(false);
const tagIdsProxy = computed({
  get: () => tagEditor.tempTagIds.value,
  set: (v) => (tagEditor.tempTagIds.value = v),
});

function openTagManager() {
  // 使用来自 composable 的 activityId
  if (content.activityId.value) {
    tagEditor.openTagManager(content.activityId.value);
    showTagManager.value = true;
  }
}

function handleTagManagerClose() {
  tagEditor.saveAndCloseTagManager();
  showTagManager.value = false;
}

// 5. 事件处理
function handleTagClick(tagId: number) {
  toggleFilterTagId(tagId);
}

// 6. 辅助/格式化
const formatDate = (ts: number) => {
  const date = new Date(ts);
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear()).slice(-2);
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}/${month}/${day} ${hours}:${minutes}`;
};

/** 仅实际耗时：end - start，无效则 undefined */
function actualDurationMin(startMs?: number | null, endMs?: number | null): number | undefined {
  if (startMs == null || endMs == null || !Number.isFinite(startMs) || !Number.isFinite(endMs)) return undefined;
  if (endMs <= startMs) return undefined;
  return Math.round((endMs - startMs) / 60_000);
}

const metaClock = computed(() => {
  if (props.tab.type === "todo") {
    const todo = dataStore.todoById.get(props.tab.id);
    const start = todo?.startTime;
    if (start == null) return null;
    const mins = actualDurationMin(start, todo?.doneTime);
    return {
      text: mins != null ? `${formatDate(start)}  ${mins}min` : formatDate(start),
      title: mins != null ? "开始时间  实际耗时" : "开始时间",
    };
  }
  if (props.tab.type === "sch") {
    const sch = dataStore.scheduleById.get(props.tab.id);
    const start = sch?.activityDueRange?.[0] ?? undefined;
    if (start == null) return null;
    // 不用 activityDueRange[1] 估计时长，只用 doneTime - start
    const mins = actualDurationMin(start, sch?.doneTime);
    return {
      text: mins != null ? `${formatDate(start)}  ${mins}min` : formatDate(start),
      title: mins != null ? "开始时间  实际耗时" : "开始时间",
    };
  }
  return null;
});

const metaClockText = computed(() => metaClock.value?.text ?? "");
const metaClockTitle = computed(() => metaClock.value?.title ?? "");

const scheduleLocation = computed(() => {
  if (props.tab.type !== "sch") return "";
  const loc = dataStore.scheduleById.get(props.tab.id)?.location?.trim();
  return loc || "";
});

const contentMainRef = ref<HTMLElement | null>(null);

const taskIdRef = computed(() => content.task.value?.id ?? null);
// reactive 包一层，模板里可直接 anno.mode 而不用手写 .value
const anno = reactive(useTaskAnnotationModes(taskIdRef, () => content.task.value?.description ?? ""));

const notePreviewEngine = createTaskMarkdown({ interactiveCheckboxes: false });

const parsedTask = computed(() => {
  const md = anno.bodyMarkdown;
  if (!md?.trim() && !content.task.value?.description) return { html: "无", toc: [] as MarkdownTocItem[] };
  if (!md?.trim()) return { html: "", toc: [] as MarkdownTocItem[] };
  return parseMarkdownWithToc(md);
});

const tocItems = computed(() => parsedTask.value.toc);

const renderedTaskHtml = computed(() => highlightSearchInHtml(parsedTask.value.html, searchQuery.value));

function renderNoteHtml(inner: string): string {
  return highlightSearchInHtml(String(notePreviewEngine.parse(inner || "")), searchQuery.value);
}

function bodyRoot(ev: Event): HTMLElement | null {
  return ev.currentTarget instanceof HTMLElement ? ev.currentTarget : null;
}

function onBodyPointerDown(ev: PointerEvent) {
  anno.paintPointerDown(ev, bodyRoot(ev));
}

function onBodyPointerMove(ev: PointerEvent) {
  anno.paintPointerMove(ev);
}

function onBodyPointerUp(ev: PointerEvent) {
  anno.paintPointerUp(ev);
}

function onBodyClick(ev: MouseEvent) {
  anno.eraseHighlightFromEvent(ev, bodyRoot(ev));
}

function onBodyContextMenu(ev: Event) {
  if (anno.mode === "highlight" && !anno.isErasePen) {
    ev.preventDefault();
  }
}

function scrollToHeading(id: string) {
  const root = contentMainRef.value;
  if (!root) return;
  const el = root.querySelector(`#${CSS.escape(id)}`);
  el?.scrollIntoView({ behavior: "smooth", block: "start" });
}
</script>

<style scoped>
.tab-pane-container {
  height: 100%;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.meta-row {
  display: flex;
  flex-direction: row;
  flex-wrap: nowrap;
  align-items: flex-start;
  flex-shrink: 0; /* 长正文时勿被 content 压扁 */
  column-gap: 4px;
  padding-top: 0px;
  padding-bottom: 0px;
  background-color: var(--color-background);
  width: 100%;
  min-width: 0;
}

.meta-row-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 2px;
  column-gap: 8px;
}

.meta-row-tags {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  align-content: flex-start;
  gap: 6px;
  flex: 0 1 auto;
  min-width: 0;
  /* 无 tag 时也占满 n-tag small 行高，星星上下居中位置与有 tag 时一致 */
  min-height: 24px;
}

.meta-row-tags :deep(.tag-container) {
  padding: 0;
}

.meta-row-tags :deep(.n-tag) {
  --n-height: 24px;
}

/* 星标、标签管理按钮固定占位，不单独占满一行 */
.meta-row-tags > .star-btn-placeholder,
.meta-row-tags > .tag-manager-btn {
  flex: 0 0 auto;
  height: 24px;
}

/* 根节点不设盒子：各 n-tag 与星标/按钮同属一层 flex，空间不够时只挤下多出来的 tag，不会整组换行 */
.meta-row-tags :deep(.tab-pane-tags) {
  display: contents;
}

.meta-row-content {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 2px;
  column-gap: 10px;
  flex: 0 1 auto;
  min-width: 0;
}

.meta-time {
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  font-size: 0.85rem;
  color: var(--color-text-secondary, #666);
}

.meta-time--clock,
.meta-time--loc {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta-clock-icon {
  flex: 0 0 auto;
  color: var(--color-text-secondary, #666);
}

.md-toc-meta-toggle {
  flex: 0 0 24px;
  width: 24px;
  height: 24px;
  margin-right: 6px; /* 勿贴屏幕右缘 */
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-secondary, #666);
  cursor: pointer;
  line-height: 1;
  border-radius: 4px;
}

.md-toc-meta-toggle:hover {
  color: #000;
  background: var(--color-background-light-transparent, rgba(0, 0, 0, 0.04));
}

.content {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: row;
  align-items: stretch;
  overflow: hidden;
  width: 100%;
}

@media (min-width: 431px) {
  .content {
    margin-left: 8px;
    width: calc(100% - 8px);
  }

  /* 设置的页面宽度作用在正文列；目录跟在列右侧，不贴窗口右缘 */
  .content-main {
    flex: 1 1 auto;
    max-width: var(--md-max-width, none);
  }

  .content-main .md-reader {
    max-width: none;
  }
}

.content-main {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding-right: 6px; /* 正文右缘留缝，各主题都勿贴边 */
  box-sizing: border-box;
}

.star-btn-placeholder {
  width: 16px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.star-btn {
  margin: 0;
}

.task-content {
  margin-top: 0;
  padding-top: 10px; /* 与上方 meta 拉开一点 */
  /* 纵向滚动交给 .content-main；勿只设 overflow-y（会把 overflow-x 算成 auto → 底栏横滑） */
  overflow-x: hidden;
  max-width: 100%;
  box-sizing: border-box;
  /* 盖过 MainLayout .app-layout 的 user-select:none，允许划选复制 */
  user-select: text;
  -webkit-user-select: text;
}

/* 首标题不再额外顶 margin，间距由 padding-top 统一控 */
.task-content.md-reader :deep(> :first-child) {
  margin-top: 0;
}

/* 经典 = 原数据页阅读样式；其它主题走全局 markdown-reader-themes.css */
.task-content.md-theme-classic {
  line-height: var(--md-line-height, 1.5);
}

.task-content.md-theme-classic :deep(h1),
.task-content.md-theme-classic :deep(h2),
.task-content.md-theme-classic :deep(h3),
.task-content.md-theme-classic :deep(h4),
.task-content.md-theme-classic :deep(h5),
.task-content.md-theme-classic :deep(h6) {
  margin-top: 0.1em;
  margin-bottom: 0.2em;
}

.task-content.md-theme-classic :deep(h1) {
  font-size: 2em;
  line-height: 1;
}

.task-content.md-theme-classic :deep(p) {
  margin: 2px 0; /* 勿左右 margin，避免窄屏多出几 px 横溢 */
}

.task-content.md-theme-classic :deep(pre) {
  margin: 2px 0;
  border-radius: 8px;
  padding: 8px;
  font-family: "Consolas", "Monaco", "Courier New", monospace;
  max-width: 100%;
  overflow-x: auto;
  box-sizing: border-box;
}

.task-content.md-theme-classic :deep(code) {
  background-color: var(--color-blue-light);
  font-family: "Consolas", "Monaco", "Courier New", monospace;
  border-radius: 4px;
  margin: 0 2px;
  padding: 2px;
  line-height: inherit;
}

.task-content.md-theme-classic :deep(pre code) {
  background-color: var(--color-background-light-transparent);
  font-family: "Consolas", "Monaco", "Courier New", monospace;
  padding: 8px;
}

.task-content.md-theme-classic :deep(blockquote) {
  background-color: var(--color-background-light-transparent);
  border-radius: 4px;
  margin: 2px 0;
  padding: 2px;
  box-sizing: border-box;
}

.task-content.md-theme-classic :deep(ul),
.task-content.md-theme-classic :deep(ol) {
  padding-left: 2em;
  margin: 0.5em 0;
}

:deep(.markdown-checkbox),
:deep(li input[type="checkbox"]) {
  margin-right: 4px;
  width: 16px;
  height: 16px;
  /* middle 会偏上，略下移与文字对齐 */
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

:deep(.markdown-checkbox:checked) {
  background-color: var(--color-blue);
  border-color: var(--color-blue);
}

:deep(.markdown-checkbox:checked::after) {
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

:deep(.highlight-text) {
  background-color: var(--color-yellow-light);
  border-radius: 4px;
  padding: 2px 0;
  line-height: inherit;
}

:deep(.highlight-post.highlight-r) {
  background-color: color-mix(in srgb, var(--color-red) 35%, transparent);
}

:deep(.highlight-post.highlight-g) {
  background-color: color-mix(in srgb, var(--color-green) 40%, transparent);
}

:deep(.highlight-post.highlight-b) {
  background-color: color-mix(in srgb, var(--color-blue) 35%, transparent);
}

:deep(mark.search-hit) {
  background-color: var(--color-yellow-light, #ffe066);
  color: inherit;
  border-radius: 2px;
  padding: 0 1px;
}

.anno-toolbar {
  display: inline-flex;
  align-items: center;
  gap: 6px; /* 与 .meta-row-content column-gap 同疏密 */
}

.anno-swatches {
  display: inline-flex;
  gap: 4px;
}

.anno-swatch {
  width: 14px;
  height: 14px;
  border-radius: 3px;
  border: 1px solid var(--color-background-dark);
  cursor: pointer;
  padding: 0;
}

.anno-swatch--r {
  background: color-mix(in srgb, var(--color-red) 45%, white);
}
.anno-swatch--g {
  background: color-mix(in srgb, var(--color-green) 45%, white);
}
.anno-swatch--b {
  background: color-mix(in srgb, var(--color-blue) 45%, white);
}
.anno-swatch--active {
  outline: 1px solid var(--color-text-secondary, #666);
  outline-offset: 1px;
}

/* 白底斜杠：擦除笔，与色块同组 */
.anno-erase {
  position: relative;
  background: #fff;
}
.anno-erase::after {
  content: "";
  position: absolute;
  left: 1px;
  right: 1px;
  top: 50%;
  height: 1px;
  background: var(--color-text-secondary, #666);
  transform: rotate(-45deg);
}

.anno-hint {
  margin: 0;
  padding: 2px 8px;
  font-size: 12px;
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.task-content--paint {
  cursor: text;
  /* 上色笔：禁系统选字/复制，划选由 pointer + caret */
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  touch-action: none;
}

.task-content--erase :deep(.highlight-text) {
  cursor: pointer;
}

@media (max-width: 430px) {
  .task-content {
    padding-top: 8px;
    /* 手机勿用设置里的 rem 篇幅撑破视口 */
    max-width: 100%;
  }
}
</style>
