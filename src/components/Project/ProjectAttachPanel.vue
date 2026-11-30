<!-- Attach 弹层内容：未归属=选 P；已归属/Project 行=标题栏(解绑/删规则/关闭) + 有规则:From/To/Next+失焦保存表单 / 无规则:添加按钮 -->
<template>
  <div class="project-attach-panel">
    <!-- 模态 1 · 未归属：选择器（对齐 TagPickerPopover：搜索框 + 列表） -->
    <template v-if="mode === 'select'">
      <div class="panel-search-row">
        <n-input
          v-model:value="searchTerm"
          size="small"
          clearable
          placeholder="搜索 / 新建；daily: open: 等前缀过滤"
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
    </template>

    <!-- 模态 2 · 已归属 / Project 行：规则表单 -->
    <template v-else>
      <div v-if="targetProject" class="panel-header">
        <span class="panel-title" :title="targetProject.title">{{ targetProject.title }}</span>
        <span class="panel-header-btns">
          <button v-if="mode === 'attached'" type="button" class="icon-btn" title="与 P 解绑" @click="unbind">
            <n-icon :size="16"><PlugDisconnected20Regular /></n-icon>
          </button>
          <button v-if="hasRule" type="button" class="icon-btn" title="删除规则" @click="deleteRule">
            <n-icon :size="16"><Delete20Regular /></n-icon>
          </button>
          <button type="button" class="icon-btn" title="关闭" @click="$emit('close')">
            <n-icon :size="16"><Dismiss20Regular /></n-icon>
          </button>
        </span>
      </div>

      <template v-if="hasRule">
      <!-- From/To/Next：等宽字体，日期同一起点 -->
      <div class="rule-dates">
        <label class="dt-row">
          <span class="dt-label">From</span>
          <n-date-picker
            v-model:value="startTs"
            type="date"
            size="small"
            :clearable="false"
            :z-index="POPUP_Z_INDEX"
            class="dt-picker"
          />
        </label>
        <label class="dt-row">
          <span class="dt-label">To</span>
          <n-date-picker
            v-model:value="untilTs"
            type="date"
            size="small"
            clearable
            placeholder="不限"
            :z-index="POPUP_Z_INDEX"
            class="dt-picker"
          />
        </label>
        <div class="dt-row">
          <span class="dt-label">Next</span>
          <span class="dt-value">{{ nextDueDisplay }}</span>
        </div>
      </div>

      <div class="rule-form">

        <div class="rule-field">
          <n-radio-group v-model:value="freq" size="small">
            <n-radio-button value="daily">每天</n-radio-button>
            <n-radio-button value="weekly">每周</n-radio-button>
            <n-radio-button value="monthly">每月</n-radio-button>
            <n-radio-button value="yearly">每年</n-radio-button>
          </n-radio-group>
        </div>

        <label class="rule-field">
          <span class="rule-control rule-interval">
            <span>每</span>
            <n-input-number v-model:value="interval" size="small" :min="1" :max="99" :show-button="false" />
            <span>{{ intervalUnit }}</span>
          </span>
        </label>

        <!-- ISO 1=周一…7=周日；仅 daily/weekly 生效，与规则语义一致 -->
        <div v-if="freq === 'daily' || freq === 'weekly'" class="rule-field">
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
          <n-input v-model:value="ruleName" size="small" placeholder="实例显示名，缺省用文件夹名" class="rule-control" @blur="commitDraft" />
        </label>

        <label class="rule-field">
          <span class="rule-label">自动</span>
          <span class="rule-control rule-auto">
            <n-switch v-model:value="autoEnabled" size="small" />
          </span>
        </label>
      </div>
      </template>
      <!-- 无规则态：没有表单，删除规则后也回到这里，和「有规则」一眼可分 -->
      <button v-if="!hasRule" type="button" class="add-rule-btn" @click="addRule">+ 添加周期规则</button>

      <!-- 散文描述会被规则 JSON 整段覆盖，先给一句提示 -->
      <div v-if="proseOverwriteWarning" class="panel-warning">现有描述非规则 JSON，改动后将覆盖</div>
    </template>

    <!-- tag 显隐入口不杀：从原后缀钮搬进面板底部 -->
    <div v-if="showTagStripToggle" class="panel-footer" @click="$emit('toggle-tag-strip')">
      {{ tagStripVisible ? "隐藏本行标签" : "显示本行标签" }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { NDatePicker, NIcon, NInput, NInputNumber, NRadioButton, NRadioGroup, NSwitch } from "naive-ui";
import { Delete20Regular, Dismiss20Regular, PlugDisconnected20Regular } from "@vicons/fluent";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { TAG_IDS_HIDDEN_IN_TAG_RENDERER } from "@/core/constants";
import { getDateKey } from "@/core/utils";
import {
  buildRepeatRuleJson,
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
/** 面板内 naive 弹层（日历）层级：须高于 Attach 弹层 10001，否则被压住点不中 */
const POPUP_Z_INDEX = 10010;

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

// --- 模态 2：规则表单草稿（离散控件改动即存；名称输入失焦存） ---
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
/** description 有内容但不是规则 JSON：任何改动会整段覆盖，先警告 */
const proseOverwriteWarning = computed(() => {
  const desc = targetProject.value?.description;
  return !!desc && currentRule.value == null;
});

const intervalUnit = computed(() => ({ daily: "天", weekly: "周", monthly: "月", yearly: "年" })[freq.value]);

/** 草稿 → 规则（自动保存与 Next 行共用）；start 缺失时不算 */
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

/** Next 行：含今天（今天命中则 Next=今天）；不再命中给实话 */
const nextDueDisplay = computed(() => {
  const r = draftRule.value;
  if (!r) return "—";
  const next = nextRepeatDueOn(r, todayLocalIso());
  if (!next) return "不再命中";
  const js = new Date(localIsoToTs(next)).getDay();
  return `${next}（周${WEEKDAY_LABELS[(js === 0 ? 7 : js) - 1]}）`;
});

/** 失焦/改动即保存的基准：草稿离此有变才写回，无变化不刷写 */
const lastSyncedJson = ref<string | null>(null);

function commitDraft() {
  const p = targetProject.value;
  const rule = draftRule.value;
  if (!p || !rule) return;
  if (ruleName.value.trim()) rule.name = ruleName.value.trim();
  if (!autoEnabled.value) rule.auto = false;
  const json = buildRepeatRuleJson(rule);
  if (json === lastSyncedJson.value) return;
  projectStore.updateProjectById(p.id, { description: json });
  lastSyncedJson.value = json;
}

function initDraft() {
  const rule = currentRule.value;
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  startTs.value = rule ? localIsoToTs(rule.start) : todayStart.getTime();
  freq.value = rule?.freq ?? "daily";
  interval.value = rule?.interval ?? 1;
  if (rule?.weekdays) {
    weekdays.value = [...rule.weekdays];
  } else if (rule?.freq === "weekly") {
    // weekly 缺省 weekday = start 的星期；回显预勾，「全不亮」会被当成没设
    const js = new Date(localIsoToTs(rule.start)).getDay();
    weekdays.value = [js === 0 ? 7 : js];
  } else {
    weekdays.value = [];
  }
  untilTs.value = rule?.until ? localIsoToTs(rule.until) : null;
  ruleName.value = rule?.name ?? "";
  autoEnabled.value = rule?.auto !== false;
  // 基准 JSON：自动保存只写真变化
  lastSyncedJson.value = rule ? buildRepeatRuleJson(rule) : null;
}

// 换目标 P 才重置草稿；同 P 的 description 变化多半是自己保存，不冲掉输入
watch(
  () => targetProject.value?.id,
  () => initDraft(),
  { immediate: true },
);

// 离散控件改动即存（注册在 initDraft 之后，初始回填不会触发写回）；名称输入框 @blur 存
watch([draftRule, autoEnabled], commitDraft);

function toggleWeekday(d: number) {
  const i = weekdays.value.indexOf(d);
  if (i >= 0) weekdays.value.splice(i, 1);
  else weekdays.value.push(d);
}

/** 垃圾桶：删规则，面板留开露出「无规则」态（删除的可见反馈）。不动草稿——动了会被自动保存写回来 */
function deleteRule() {
  const p = targetProject.value;
  if (!p) return;
  projectStore.updateProjectById(p.id, { description: "" });
}

/** 添加周期规则：立刻落一条默认规则（今天起每天），之后靠改动即存微调 */
function addRule() {
  const p = targetProject.value;
  if (!p) return;
  initDraft(); // 防残留：上一轮删掉的旧字段值不带进新规则
  const rule = draftRule.value;
  if (!rule) return;
  const json = buildRepeatRuleJson(rule);
  projectStore.updateProjectById(p.id, { description: json });
  lastSyncedJson.value = json;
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
  width: 300px; /* 与 naive 日历弹板宽度对齐，避免宽宽窄窄 */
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

.panel-header {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 4px;
}

.panel-title {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--n-text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-header-btns {
  display: inline-flex;
  gap: 2px;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--n-text-color-disabled);
  cursor: pointer;
}

.icon-btn:hover {
  background: rgba(0, 0, 0, 0.08);
  color: var(--n-text-color);
}

/* From/To/Next：等宽字体，日期同一起点 */
.rule-dates {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 2px 4px;
  font-family: ui-monospace, "Cascadia Mono", Consolas, monospace;
}

.dt-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.dt-label {
  flex: 0 0 4ch; /* From/To/Next 等宽对齐，日期起点一致 */
  color: var(--n-text-color-disabled);
}

.dt-picker {
  flex: 1;
  min-width: 0;
}

.dt-picker :deep(.n-input__input-el) {
  font-family: inherit;
}

/* 对齐 input 内文字起点（1px 边框 + 内左距） */
.dt-value {
  padding-left: 11px;
  color: var(--n-text-color);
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

.add-rule-btn {
  margin: 2px 4px;
  padding: 6px 0;
  border: 1px dashed var(--n-border-color, #e0e0e6);
  border-radius: 6px;
  background: transparent;
  color: var(--n-text-color-disabled);
  font-size: 13px;
  cursor: pointer;
}

.add-rule-btn:hover {
  color: var(--n-text-color);
}

.panel-warning {
  padding: 0 4px;
  font-size: 12px;
  color: var(--n-warning-color, #f0a020);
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
