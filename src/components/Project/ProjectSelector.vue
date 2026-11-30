<!-- Project 选择列表：UI/交互对齐 TagSelector（5 条/页 + 滚动加载 + 关键词搜索 + 新建行） -->
<template>
  <div class="project-selector" @scroll="onListScroll">
    <div
      v-for="(project, index) in pagedProjects"
      :key="project.id"
      class="project-option"
      :class="{ highlighted: highlightedIndex === index }"
      @click.stop="$emit('select', project.id)"
      @mouseenter="highlightedIndex = index"
    >
      <span class="project-name">{{ project.title }}</span>
      <span v-if="freqOf(project)" class="project-freq">[{{ freqOf(project) }}]</span>
    </div>

    <!-- 滚动加载提示：还有未加载项时撑一行，提醒继续滚 -->
    <div v-if="hasMore" class="project-option more-hint">…</div>

    <!-- 新建：关键词不进标题（daily: open: 只过滤） -->
    <div
      v-if="showCreate"
      class="project-option create-option"
      :class="{ highlighted: highlightedIndex === pagedProjects.length }"
      @click.stop="$emit('create', query.text)"
      @mouseenter="highlightedIndex = pagedProjects.length"
    >
      <n-icon><Add20Filled /></n-icon>
      <span>新建「{{ query.text }}」</span>
    </div>

    <div v-if="showEmptyHint" class="project-option no-results">无匹配项目</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { NIcon } from "naive-ui";
import { Add20Filled } from "@vicons/fluent";
import { useProjectStore } from "@/stores/useProjectStore";
import type { Project } from "@/core/types/Project";
import { parseRepeatRule, parseSelectorQuery, isRepeatOpen, todayLocalIso } from "@/services/project/repeatRule";

const props = defineProps<{
  searchTerm: string;
}>();

const emit = defineEmits<{
  select: [projectId: number];
  create: [title: string];
}>();

const projectStore = useProjectStore();
const highlightedIndex = ref(0);

const PAGE_SIZE = 5;
const visibleCount = ref(PAGE_SIZE);

const query = computed(() => parseSelectorQuery(props.searchTerm));

/** 基础排序 = 构建时间（id 即时间戳，早建在前） */
const filteredProjects = computed<Project[]>(() => {
  const q = query.value;
  const today = todayLocalIso();
  const text = q.text.toLowerCase();
  return projectStore.allProjects
    .filter((p) => {
      if (text && !p.title.toLowerCase().includes(text)) return false;
      const rule = parseRepeatRule(p.description);
      if (q.freq && rule?.freq !== q.freq) return false;
      if (q.openOnly && !isRepeatOpen(rule, today)) return false;
      return true;
    })
    .sort((a, b) => a.id - b.id);
});

const pagedProjects = computed(() => filteredProjects.value.slice(0, visibleCount.value));
const hasMore = computed(() => filteredProjects.value.length > visibleCount.value);

/** 同名（忽略大小写）已有就不给新建行 */
const titleExists = computed(() => {
  const needle = query.value.text.toLowerCase();
  if (!needle) return false;
  return projectStore.allProjects.some((p) => p.title.toLowerCase() === needle);
});

const showCreate = computed(() => !!query.value.text && !titleExists.value);
const showEmptyHint = computed(() => filteredProjects.value.length === 0 && !showCreate.value);

/** 已配规则的 P 在右侧标频次，一眼看出哪些已是周期母本 */
function freqOf(project: Project): string | null {
  return parseRepeatRule(project.description)?.freq ?? null;
}

watch(
  () => props.searchTerm,
  () => {
    highlightedIndex.value = 0;
    visibleCount.value = PAGE_SIZE;
  },
);

function onListScroll(e: Event) {
  const el = e.target as HTMLElement;
  if (!hasMore.value) return;
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) {
    visibleCount.value += PAGE_SIZE;
  }
}

const totalOptions = computed(() => pagedProjects.value.length + (showCreate.value ? 1 : 0));

function navigateDown() {
  if (totalOptions.value === 0) return;
  highlightedIndex.value = (highlightedIndex.value + 1) % totalOptions.value;
}

function navigateUp() {
  if (totalOptions.value === 0) return;
  highlightedIndex.value = (highlightedIndex.value - 1 + totalOptions.value) % totalOptions.value;
}

function selectHighlighted() {
  if (highlightedIndex.value < pagedProjects.value.length) {
    const hit = pagedProjects.value[highlightedIndex.value];
    if (hit) emit("select", hit.id);
  } else if (showCreate.value) {
    emit("create", query.value.text);
  }
}

defineExpose({ navigateDown, navigateUp, selectHighlighted });
</script>

<style scoped>
.project-selector {
  width: 200px;
  box-sizing: border-box;
  padding: 4px;
  max-height: 240px;
  overflow-y: auto;
  scrollbar-gutter: stable;
}

.project-option {
  display: flex;
  align-items: center;
  padding: 4px 4px;
  border-radius: 4px;
  cursor: pointer;
  transition: background-color 0.2s;
  font-size: 14px;
  font-family: "Consolas", Consolas, monospace;
  touch-action: manipulation;
}

.project-option.highlighted {
  background: #d5e8ff !important;
  color: #222;
  font-weight: bold;
  border-left: 3px solid #409eff;
}

.create-option {
  color: var(--n-info-color);
}

.create-option .n-icon {
  margin-right: 8px;
}

.project-name {
  flex: 1;
  min-width: 0;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
  margin-right: 5px;
}

.project-freq {
  margin-left: auto;
  text-align: right;
  white-space: nowrap;
  flex-shrink: 0;
  color: var(--n-text-color-disabled);
}

.more-hint,
.no-results {
  justify-content: center;
  cursor: default;
  color: var(--n-text-color-disabled);
  font-weight: normal;
  min-height: 22px;
}
</style>
