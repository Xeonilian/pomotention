<!-- Attach 弹层：未归属=选 P；已归属=题头+规则表单；关靠外点/Esc；样式尽量用 naive 原件 -->
<template>
  <div class="project-attach-panel">
    <!-- 模态 1 · 未归属：选择器 -->
    <template v-if="mode === 'select'">
      <n-input
        v-model:value="searchTerm"
        size="small"
        clearable
        placeholder="搜索 / 新建"
        class="panel-search--quiet"
        @keydown="handleSelectorKeydown"
      />
      <ProjectSelector ref="selectorRef" :search-term="searchTerm" @select="attachTo" @create="createAndAttach" />
    </template>

    <!-- 模态 2 · 已归属 / Project 行 -->
    <template v-else>
      <!-- 标题相对面板居中；右侧操作绝对定位，不挤偏标题 -->
      <div v-if="targetProject" class="panel-title-row">
        <n-ellipsis class="panel-title" :tooltip="false">{{ targetProject.title }}</n-ellipsis>
        <n-space class="panel-title-actions" :size="8" :wrap="false">
          <n-button
            v-if="showTagStripToggle"
            text
            size="tiny"
            :type="tagStripVisible ? 'info' : 'default'"
            :title="tagStripVisible ? '隐藏本行标签' : '显示本行标签'"
            @click="$emit('toggle-tag-strip')"
          >
            <template #icon>
              <n-icon :size="16"><Tag16Regular /></n-icon>
            </template>
          </n-button>
          <n-button v-if="mode === 'attached'" text size="tiny" title="从项目移除" @click="unbind">
            <template #icon>
              <n-icon :size="16"><PlugDisconnected20Regular /></n-icon>
            </template>
          </n-button>
        </n-space>
      </div>

      <n-form
        v-if="hasRule"
        size="small"
        label-placement="left"
        :label-width="52"
        :show-feedback="false"
        :show-require-mark="false"
        style="width: 100%"
      >
        <n-form-item label="Info">
          <n-input v-model:value="ruleName" placeholder="activity..." @blur="commitDraft" />
        </n-form-item>
        <n-form-item label="From">
          <n-date-picker v-model:value="startTs" type="date" :clearable="false" :z-index="POPUP_Z_INDEX" style="width: 100%" />
        </n-form-item>
        <n-form-item label="To">
          <n-date-picker v-model:value="untilTs" type="date" clearable placeholder="" :z-index="POPUP_Z_INDEX" style="width: 100%" />
        </n-form-item>
        <n-form-item label="Next">
          <n-space justify="space-between" align="center" style="width: 100%" :wrap="false">
            <n-text depth="3">{{ nextDueDisplay }}</n-text>
            <n-switch v-model:value="autoEnabled" size="small" title="自动补当日条" :rail-style="autoSwitchRailStyle" />
          </n-space>
        </n-form-item>
        <n-form-item label="Every">
          <n-space align="center" :wrap="false">
            <n-input-number v-model:value="interval" :min="1" :max="99" style="width: 92px" />
            <n-popselect
              :value="freq"
              :options="FREQ_OPTIONS"
              size="small"
              trigger="click"
              :show-checkmark="false"
              :z-index="POPUP_Z_INDEX"
              content-class="freq-popselect-grid"
              @update:value="onFreqChange"
            >
              <n-button size="small" secondary type="info">{{ freqUnitEn }}</n-button>
            </n-popselect>
          </n-space>
        </n-form-item>
        <!-- 无 label；满宽 + justify 才居中（align 只管交叉轴） -->
        <n-form-item v-if="freq === 'daily' || freq === 'weekly'" :show-label="false">
          <n-space justify="center" :size="8" :wrap="false" style="width: 100%">
            <n-button
              v-for="d in 7"
              :key="d"
              circle
              size="tiny"
              :type="weekdays.includes(d) ? 'info' : 'tertiary'"
              @click="toggleWeekday(d)"
            >
              {{ WEEKDAY_LABELS[d - 1] }}
            </n-button>
          </n-space>
        </n-form-item>
      </n-form>

      <n-button v-if="!hasRule" dashed block size="small" @click="addRule">+ 添加周期规则</n-button>

      <n-text v-if="proseOverwriteWarning" type="warning" depth="3" style="font-size: 12px">现有描述非规则 JSON，改动后将覆盖</n-text>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  NButton,
  NDatePicker,
  NEllipsis,
  NForm,
  NFormItem,
  NIcon,
  NInput,
  NInputNumber,
  NPopselect,
  NSpace,
  NSwitch,
  NText,
} from "naive-ui";
import { PlugDisconnected20Regular, Tag16Regular } from "@vicons/fluent";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { TAG_IDS_HIDDEN_IN_TAG_RENDERER } from "@/core/constants";
import { getDateKey } from "@/core/utils";
import {
  ALL_WEEKDAYS,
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

/** ISO 1=周一…7=周日 → 圆圈英文缩写 */
const WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
/** Next 行：JS getDay 0=Sun…6=Sat → Mon…Sun */
const JS_DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FREQ_OPTIONS: { label: string; value: RepeatFreq }[] = [
  { label: "day", value: "daily" },
  { label: "week", value: "weekly" },
  { label: "month", value: "monthly" },
  { label: "year", value: "yearly" },
];
/** 面板内 naive 弹层（日历 / popselect）层级：须高于 Attach 弹层 10001 */
const POPUP_Z_INDEX = 10010;

/** 开启轨用项目蓝，与 weekday info 钮一致 */
function autoSwitchRailStyle({ checked }: { checked: boolean }) {
  // rail-style 要求始终返回 string | CSSProperties，不能 undefined
  return checked ? { background: "var(--color-blue, #2080f0)" } : {};
}

const activity = computed(() => (props.activityId != null ? (dataStore.activityById.get(props.activityId) ?? null) : null));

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
/** 自动生成：缺省开；关掉 = 暂停补条但保留规则（回顾基线）；关时不显示 Next 预测 */
const autoEnabled = ref(true);

const currentRule = computed(() => parseRepeatRule(targetProject.value?.description));
const hasRule = computed(() => currentRule.value != null);
/** description 有内容但不是规则 JSON：任何改动会整段覆盖，先警告 */
const proseOverwriteWarning = computed(() => {
  const desc = targetProject.value?.description;
  return !!desc && currentRule.value == null;
});

const freqUnitEn = computed(() => FREQ_OPTIONS.find((o) => o.value === freq.value)?.label ?? "day");

/** 草稿 → 规则（自动保存与 Next 行共用）；start 缺失时不算 */
const draftRule = computed<RepeatRule | null>(() => {
  if (startTs.value == null) return null;
  const rule: RepeatRule = { start: getDateKey(startTs.value), freq: freq.value };
  if (interval.value > 1) rule.interval = interval.value;
  if (freq.value === "daily") {
    // 全选 = 省略 weekdays（每天）；否则写出列表（可空=永不）
    if (weekdays.value.length < ALL_WEEKDAYS.length) {
      rule.weekdays = [...weekdays.value].sort((a, b) => a - b);
    }
  } else if (freq.value === "weekly") {
    // 未选则省略 → 引擎不命中；有选才写出
    if (weekdays.value.length) rule.weekdays = [...weekdays.value].sort((a, b) => a - b);
  }
  if (untilTs.value != null) rule.until = getDateKey(untilTs.value);
  return rule;
});

/**
 * Next：auto 关 / weekly 未选星期 → 空白；有命中日才显示 `YYYY-MM-DD Mon`
 */
const nextDueDisplay = computed(() => {
  if (!autoEnabled.value) return "";
  const r = draftRule.value;
  if (!r) return "";
  if (r.freq === "weekly" && !r.weekdays?.length) return "";
  const next = nextRepeatDueOn(r, todayLocalIso());
  if (!next) return "";
  const js = new Date(localIsoToTs(next)).getDay();
  return `${next} ${JS_DAY_SHORT[js]}`;
});

/** 切换频次时重置星期：daily 全选；weekly 全不选 */
function onFreqChange(next: RepeatFreq) {
  freq.value = next;
  if (next === "daily") weekdays.value = [...ALL_WEEKDAYS];
  else if (next === "weekly") weekdays.value = [];
  else weekdays.value = [];
}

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
  if (rule?.weekdays !== undefined) {
    weekdays.value = [...rule.weekdays];
  } else if ((rule?.freq ?? "daily") === "daily") {
    // daily 省略 weekdays = 每天 → 表单全勾
    weekdays.value = [...ALL_WEEKDAYS];
  } else {
    // weekly/月年：未写 weekdays → 全不勾（weekly 须用户自选才有 Next）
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

/** 添加周期规则：立刻落一条默认规则（今天起每天），之后靠改动即存微调；挂上后只靠自动开关暂停，不提供清空 */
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

// --- tag 显隐（原后缀钮 / 底部文案 → 题头 tag 钮） ---
const showTagStripToggle = computed(() => {
  if (props.activityId == null) return false;
  const ids = activity.value?.tagIds;
  if (!ids?.length) return false;
  const hidden = new Set(TAG_IDS_HIDDEN_IN_TAG_RENDERER);
  return ids.some((id) => !hidden.has(id));
});
</script>

<style scoped>
/* 宽约束 + 与 TagPicker 同款安静搜索框；其余交给 naive */
.project-attach-panel {
  width: 228px;
  max-width: 100%;
  box-sizing: border-box;
  /* 内核离边框：上右下 6、左 4 */
  padding: 6px 12px 12px 6px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.panel-title-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 24px;
}

.panel-title {
  max-width: calc(100% - 56px);
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
  text-align: center;
}

.panel-title-actions {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
}

:deep(.n-input.panel-search--quiet) {
  --n-box-shadow-focus: none !important;
  --n-border: none !important;
  --n-border-focus: none !important;
}

/* form-item 默认底边距偏大；标签不换行，控件区吃满剩余宽 */
:deep(.n-form-item) {
  margin-bottom: 8px;
}
:deep(.n-form-item:last-child) {
  margin-bottom: 0;
}
:deep(.n-form-item-label) {
  white-space: nowrap;
}
:deep(.n-form-item-blank) {
  flex: 1;
  min-width: 0;
}
</style>

<!-- popselect 2×2：内容 teleport 到 body，只能非 scoped -->
<style>
.freq-popselect-grid .n-base-select-menu .n-scrollbar-content,
.freq-popselect-grid .n-base-select-menu__list {
  display: grid !important;
  grid-template-columns: 1fr 1fr;
  gap: 2px;
  padding: 4px;
  min-width: 0;
}

.freq-popselect-grid .n-base-select-option {
  justify-content: center;
}
</style>
