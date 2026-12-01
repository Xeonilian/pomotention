<!-- Project 选择列表：6 条/页 + 滚动；title 搜索；点 freq tag 筛选（再点取消）；open 前排 -->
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
      <n-tag
        v-if="freqOf(project)"
        size="small"
        :bordered="false"
        :type="freqFilter === freqOf(project) ? 'info' : 'default'"
        class="project-freq"
        @click.stop="toggleFreqFilter(freqOf(project)!)"
      >
        {{ freqOf(project) }}
      </n-tag>
    </div>

    <!-- 还有未加载：点按或滚到底加载下一批（6 条刚好装满时滚不动，靠点击兜底） -->
    <div v-if="hasMore" class="project-option more-hint" @click.stop="loadMore">…</div>

    <!-- 新建：搜索词即标题 -->
    <div
      v-if="showCreate"
      class="project-option create-option"
      :class="{ highlighted: highlightedIndex === pagedProjects.length }"
      @click.stop="$emit('create', titleQuery)"
      @mouseenter="highlightedIndex = pagedProjects.length"
    >
      <n-icon><Add20Filled /></n-icon>
      <span>新建「{{ titleQuery }}」</span>
    </div>

    <div v-if="showEmptyHint" class="project-option no-results">无匹配项目</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { NIcon, NTag } from "naive-ui";
import { Add20Filled } from "@vicons/fluent";
import { useProjectStore } from "@/stores/useProjectStore";
import type { Project } from "@/core/types/Project";
import {
  parseRepeatRule,
  isRepeatOpen,
  todayLocalIso,
  type RepeatFreq,
} from "@/services/project/repeatRule";

const props = defineProps<{
  searchTerm: string;
}>();

const emit = defineEmits<{
  select: [projectId: number];
  create: [title: string];
}>();

const projectStore = useProjectStore();
const highlightedIndex = ref(0);

const PAGE_SIZE = 6;
const visibleCount = ref(PAGE_SIZE);

/** 点行尾 freq tag 设筛选；再点同一 freq 取消 */
const freqFilter = ref<RepeatFreq | null>(null);

const titleQuery = computed(() => props.searchTerm.trim());

/** title 子串匹配 + 可选 freq；排序：open 在前，同组按 id（构建时间） */
const filteredProjects = computed<Project[]>(() => {
  const today = todayLocalIso();
  const text = titleQuery.value.toLowerCase();
  const freq = freqFilter.value;
  return projectStore.allProjects
    .filter((p) => {
      // 已完成：不再作为挂靠候选
      if (p.status === "done") return false;
      if (text && !p.title.toLowerCase().includes(text)) return false;
      if (freq) {
        const rule = parseRepeatRule(p.description);
        if (rule?.freq !== freq) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aOpen = isRepeatOpen(parseRepeatRule(a.description), today) ? 0 : 1;
      const bOpen = isRepeatOpen(parseRepeatRule(b.description), today) ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;
      return a.id - b.id;
    });
});

const pagedProjects = computed(() => filteredProjects.value.slice(0, visibleCount.value));
const hasMore = computed(() => filteredProjects.value.length > visibleCount.value);

/** 同名（忽略大小写）已有就不给新建行 */
const titleExists = computed(() => {
  const needle = titleQuery.value.toLowerCase();
  if (!needle) return false;
  return projectStore.allProjects.some((p) => p.title.toLowerCase() === needle);
});

const showCreate = computed(() => !!titleQuery.value && !titleExists.value);
const showEmptyHint = computed(() => filteredProjects.value.length === 0 && !showCreate.value);

/** 已配规则的 P 在右侧标频次 */
function freqOf(project: Project): RepeatFreq | null {
  return parseRepeatRule(project.description)?.freq ?? null;
}

function toggleFreqFilter(freq: RepeatFreq) {
  freqFilter.value = freqFilter.value === freq ? null : freq;
}

function resetPaging() {
  highlightedIndex.value = 0;
  visibleCount.value = PAGE_SIZE;
}

watch(() => props.searchTerm, resetPaging);
watch(freqFilter, resetPaging);

function loadMore() {
  if (!hasMore.value) return;
  visibleCount.value += PAGE_SIZE;
}

function onListScroll(e: Event) {
  const el = e.target as HTMLElement;
  if (!hasMore.value) return;
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) {
    loadMore();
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
    emit("create", titleQuery.value);
  }
}

defineExpose({ navigateDown, navigateUp, selectHighlighted });
</script>

<style scoped>
.project-selector {
  width: 100%;
  box-sizing: border-box;
  padding: 0;
  /* 约 5.5 行高：6 条装不满视口，才能滚出下一批；点 … 也可加载 */
  max-height: 168px;
  overflow-y: auto;
}

.project-option {
  display: flex;
  align-items: center;
  padding: 3px 4px;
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
  flex-shrink: 0;
  cursor: pointer;
}

.more-hint,
.no-results {
  justify-content: center;
  color: var(--n-text-color-disabled);
  font-weight: normal;
  min-height: 22px;
}
.more-hint {
  cursor: pointer;
}
.no-results {
  cursor: default;
}
</style>
