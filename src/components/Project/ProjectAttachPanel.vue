<!-- Attach 弹层内容：未归属=选 P；已归属=所属 P + 规则表单 + 解绑；Project 行直入=仅规则表单 -->
<template>
  <div class="project-attach-panel">
    <!-- 模态 1 · 未归属：选择器（对齐 TagPickerPopover：搜索框 + 列表） -->
    <template v-if="mode === 'select'">
      <div class="panel-search-row">
        <n-input
          v-model:value="searchTerm"
          size="small"
          clearable
          placeholder="搜索 / 新建项目文件夹…"
          class="panel-search panel-search--quiet"
          @keydown="handleSelectorKeydown"
        />
      </div>
      <ProjectSelector
        ref="selectorRef"
        :search-term="searchTerm"
        @select="attachTo"
        @create="createAndAttach"
      />
      <div class="panel-hint">关键词：daily: weekly: monthly: yearly: open:</div>
    </template>

    <!-- 模态 2 · 已归属 / Project 行：规则表单 -->
    <template v-else>
      <div v-if="mode === 'attached' && targetProject" class="panel-owner">所属 P：{{ targetProject.title }}</div>

      <div class="rule-form">
        <label class="rule-field">
          <span class="rule-label">开始</span>
          <n-date-picker v-model:value="startTs" type="date" size="small" :clearable="false" class="rule-control" />
        </label>

        <div class="rule-field">
          <span class="rule-label">频次</span>
          <n-radio-group v-model:value="freq" size="small">
            <n-radio-button value="daily">每天</n-radio-button>
            <n-radio-button value="weekly">每周</n-radio-button>
            <n-radio-button value="monthly">每月</n-radio-button>
            <n-radio-button value="yearly">每年</n-radio-button>
          </n-radio-group>
        </div>

        <label class="rule-field">
          <span class="rule-label">间隔</span>
          <span class="rule-control rule-interval">
            <span>每</span>
            <n-input-number v-model:value="interval" size="small" :min="1" :max="99" :show-button="false" />
            <span>{{ intervalUnit }}</span>
          </span>
        </label>

        <!-- ISO 1=周一…7=周日；仅 daily/weekly 生效，与规则语义一致 -->
        <div v-if="freq === 'daily' || freq === 'weekly'" class="rule-field">
          <span class="rule-label">星期</span>
          <span class="rule-control rule-weekdays">
            <button
              v-for="d in 7"
              :key="d"
              type="button"
              class="weekday-btn"
              :class="{ 'is-on': weekdays.includes(d) }"
              @click="toggleWeekday(d)"
            >
              {{ WEEKDAY_LABELS[d - 1] }}
            </button>
          </span>
        </div>

        <label class="rule-field">
          <span class="rule-label">结束</span>
          <n-date-picker v-model:value="untilTs" type="date" size="small" clearable placeholder="不限" class="rule-control" />
        </label>

        <label class="rule-field">
          <span class="rule-label">名称</span>
          <n-input v-model:value="ruleName" size="small" placeholder="实例显示名，缺省用文件夹名" class="rule-control" />
        </label>

        <label class="rule-field">
          <span class="rule-label">自动</span>
          <span class="rule-control rule-auto">
            <n-switch v-model:value="autoEnabled" size="small" />
            <span class="rule-auto-hint">命中日自动补一条；关掉只留回顾基线</span>
          </span>
        </label>
      </div>

      <!-- 草稿实时算下次命中，边改边看 -->
      <div v-if="nextDueText" class="panel-next-due">{{ nextDueText }}</div>

      <!-- 散文描述会被规则 JSON 整段覆盖，先给一句提示 -->
      <div v-if="proseOverwriteWarning" class="panel-warning">现有描述非规则 JSON，保存后将覆盖</div>

      <div class="panel-actions">
        <n-button size="small" type="primary" :disabled="startTs == null" @click="saveRule">保存规则</n-button>
        <n-button v-if="hasRule" size="small" text @click="clearRule">清除规则</n-button>
        <n-button v-if="mode === 'attached'" size="small" text type="error" class="unbind-btn" @click="unbind">
          与 P 解绑
        </n-button>
      </div>
    </template>

    <!-- tag 显隐入口不杀：从原后缀钮搬进面板底部 -->
    <div v-if="showTagStripToggle" class="panel-footer" @click="$emit('toggle-tag-strip')">
      本行标签：{{ tagStripVisible ? "显示中，点击隐藏" : "已隐藏，点击显示" }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { NButton, NDatePicker, NInput, NInputNumber, NRadioButton, NRadioGroup, NSwitch } from "naive-ui";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { TAG_IDS_HIDDEN_IN_TAG_RENDERER } from "@/core/constants";
import { getDateKey } from "@/core/utils";
import {
  addDaysIso,
  buildRepeatRuleJson,
  isRepeatDueOn,
  localIsoToTs,
  nextRepeatDueOn,
  parseRepeatRule,
  todayLocalIso,
  type RepeatFreq,
  type RepeatRule,
} from "@/services/project/repeatRule";
import ProjectSelector from "@/components/Project/ProjectSelector.vue";

const props = withDefaults(
  defineProps<{
    /** 从 Activity 行进入：归属/解绑写它的 projectId */
    activityId?: number | null;
    /** 从 Project 行进入：直接编该 P 的规则 */
    projectId?: number | null;
    /** 本行 tag 条当前是否可见（仅 activity 模式用） */
    tagStripVisible?: boolean;
  }>(),
  { activityId: null, projectId: null, tagStripVisible: true },
);

const emit = defineEmits<{
  close: [];
  "toggle-tag-strip": [];
}>();

const dataStore = useDataStore();
const projectStore = useProjectStore();

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

const activity = computed(() => (props.activityId != null ? dataStore.activityById.get(props.activityId) ?? null : null));

/** 规则表单目标 P：Project 行直入优先，其次 Activity 已归属的 P */
const targetProject = computed(() => {
  if (props.projectId != null) return projectStore.projectById.get(props.projectId) ?? null;
  const act = activity.value;
  if (act?.projectId != null) return projectStore.projectById.get(act.projectId) ?? null;
  return null;
});

const mode = computed<"select" | "attached" | "project">(() => {
  if (props.projectId != null) return "project";
  return targetProject.value ? "attached" : "select";
});

// --- 模态 1：选择器 ---
const searchTerm = ref("");
const selectorRef = ref<InstanceType<typeof ProjectSelector> | null>(null);

function attachTo(projectId: number) {
  if (props.activityId == null) return;
  dataStore.updateActivityById(props.activityId, { projectId });
  searchTerm.value = "";
}

function createAndAttach(title: string) {
  const trimmed = title.trim();
  if (!trimmed) return;
  const created = projectStore.addProject({ title: trimmed });
  attachTo(created.id);
}

function handleSelectorKeydown(event: KeyboardEvent) {
  if (!selectorRef.value) return;
  switch (event.key) {
    case "ArrowDown":
      selectorRef.value.navigateDown();
      event.preventDefault();
      break;
    case "ArrowUp":
      selectorRef.value.navigateUp();
      event.preventDefault();
      break;
    case "Enter":
      selectorRef.value.selectHighlighted();
      event.preventDefault();
      break;
    case "Escape":
      emit("close");
      event.preventDefault();
      break;
  }
}

// --- 模态 2：规则表单草稿（保存才写回 description） ---
const startTs = ref<number | null>(null);
const freq = ref<RepeatFreq>("daily");
const interval = ref(1);
const weekdays = ref<number[]>([]);
const untilTs = ref<number | null>(null);
const ruleName = ref("");
/** 自动生成：缺省开；关掉 = 暂停补条但保留规则（回顾基线） */
const autoEnabled = ref(true);

const currentRule = computed(() => parseRepeatRule(targetProject.value?.description));
const hasRule = computed(() => currentRule.value != null);
/** description 有内容但不是规则 JSON：保存会整段覆盖，先警告 */
const proseOverwriteWarning = computed(() => {
  const desc = targetProject.value?.description;
  return !!desc && currentRule.value == null;
});

const intervalUnit = computed(() => ({ daily: "天", weekly: "周", monthly: "月", yearly: "年" })[freq.value]);

/** 草稿 → 规则（saveRule 与下次命中预览共用）；start 缺失时不算 */
const draftRule = computed<RepeatRule | null>(() => {
  if (startTs.value == null) return null;
  const rule: RepeatRule = { start: getDateKey(startTs.value), freq: freq.value };
  if (interval.value > 1) rule.interval = interval.value;
  if ((freq.value === "daily" || freq.value === "weekly") && weekdays.value.length) {
    rule.weekdays = [...weekdays.value].sort((a, b) => a - b);
  }
  if (untilTs.value != null) rule.until = getDateKey(untilTs.value);
  return rule;
});

/** 命中预览：今天命中拆开说；「下次」严格指明天起的下一天 */
const nextDueText = computed(() => {
  const r = draftRule.value;
  if (!r) return null;
  const today = todayLocalIso();
  const fmt = (iso: string) => {
    const js = new Date(localIsoToTs(iso)).getDay();
    return `${iso}（周${WEEKDAY_LABELS[(js === 0 ? 7 : js) - 1]}）`;
  };
  if (isRepeatDueOn(r, today)) {
    const next = nextRepeatDueOn(r, addDaysIso(today, 1));
    return next ? `今天命中；下次：${fmt(next)}` : "今天命中；之后不会再命中";
  }
  const next = nextRepeatDueOn(r, today);
  return next ? `下次命中：${fmt(next)}` : "按当前规则不会再命中";
});

function initDraft() {
  const rule = currentRule.value;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  startTs.value = rule ? localIsoToTs(rule.start) : todayStart.getTime();
  freq.value = rule?.freq ?? "daily";
  interval.value = rule?.interval ?? 1;
  weekdays.value = rule?.weekdays ? [...rule.weekdays] : [];
  untilTs.value = rule?.until ? localIsoToTs(rule.until) : null;
  ruleName.value = rule?.name ?? "";
  autoEnabled.value = rule?.auto !== false;
}

// 换目标 P 才重置草稿；同 P 的 description 变化多半是自己保存，不冲掉输入
watch(
  () => targetProject.value?.id,
  () => initDraft(),
  { immediate: true },
);

function toggleWeekday(d: number) {
  const i = weekdays.value.indexOf(d);
  if (i >= 0) weekdays.value.splice(i, 1);
  else weekdays.value.push(d);
}

function saveRule() {
  const p = targetProject.value;
  const rule = draftRule.value;
  if (!p || !rule) return;
  if (ruleName.value.trim()) rule.name = ruleName.value.trim();
  if (!autoEnabled.value) rule.auto = false;
  projectStore.updateProjectById(p.id, { description: buildRepeatRuleJson(rule) });
  emit("close");
}

function clearRule() {
  const p = targetProject.value;
  if (!p) return;
  projectStore.updateProjectById(p.id, { description: "" });
}

function unbind() {
  if (props.activityId == null) return;
  // 与 stripProjectIdFromReferences 同口径：解绑 = 置 undefined
  dataStore.updateActivityById(props.activityId, { projectId: undefined });
}

// --- tag 显隐（原后缀钮功能） ---
const showTagStripToggle = computed(() => {
  if (props.activityId == null) return false;
  const ids = activity.value?.tagIds;
  if (!ids?.length) return false;
  const hidden = new Set(TAG_IDS_HIDDEN_IN_TAG_RENDERER);
  return ids.some((id) => !hidden.has(id));
});
</script>

<style scoped>
.project-attach-panel {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 220px;
  max-width: 100%;
  box-sizing: border-box;
  padding: 4px;
}

.panel-search-row {
  display: flex;
  align-items: center;
  padding: 0 0 4px;
}

.panel-search {
  flex: 1;
  min-width: 0;
}

/* 与 TagPickerPopover 一致：去掉焦点外发光环 */
:deep(.n-input.panel-search--quiet),
:deep(.n-input-wrapper.panel-search--quiet) {
  --n-box-shadow-focus: none !important;
  --n-border: none !important;
  --n-border-focus: none !important;
}

.panel-hint {
  padding: 2px 4px 0;
  font-size: 12px;
  color: var(--n-text-color-disabled);
}

.panel-owner {
  padding: 2px 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--n-text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rule-form {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 2px 4px;
}

.rule-field {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.rule-label {
  flex: 0 0 2.4em;
  color: var(--n-text-color-disabled);
}

.rule-control {
  flex: 1;
  min-width: 0;
}

.rule-interval {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.rule-interval :deep(.n-input-number) {
  width: 56px;
}

.rule-auto {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rule-auto-hint {
  font-size: 12px;
  color: var(--n-text-color-disabled);
}

.rule-weekdays {
  display: inline-flex;
  gap: 2px;
}

.weekday-btn {
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid var(--n-border-color, #e0e0e6);
  border-radius: 4px;
  background: transparent;
  color: var(--n-text-color);
  font-size: 12px;
  cursor: pointer;
  line-height: 1;
}

.weekday-btn.is-on {
  background: var(--n-primary-color, #2080f0);
  border-color: var(--n-primary-color, #2080f0);
  color: #fff;
}

.panel-next-due {
  padding: 0 4px;
  font-size: 12px;
  color: var(--n-info-color, #2080f0);
}

.panel-warning {
  padding: 0 4px;
  font-size: 12px;
  color: var(--n-warning-color, #f0a020);
}

.panel-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 4px 0;
}

.unbind-btn {
  margin-left: auto;
}

.panel-footer {
  margin-top: 2px;
  padding: 4px;
  border-top: 1px dashed var(--n-border-color, #e0e0e6);
  font-size: 12px;
  color: var(--n-text-color-disabled);
  cursor: pointer;
}

.panel-footer:hover {
  color: var(--n-text-color);
}
</style>
