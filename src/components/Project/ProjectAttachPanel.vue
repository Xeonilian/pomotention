<!-- Attach 弹层：未归属=选 P；已归属=题头+规则表单；关靠外点/Esc；样式尽量用 naive 原件 -->
<template>
  <div class="project-attach-panel" :class="{ 'project-attach-panel--select': mode === 'select' }">
    <!-- 模态 1 · 未归属：选择器 -->
    <template v-if="mode === 'select'">
      <!-- 不用 n-space：其子项包一层导致 flex:1 失效，会把右侧 tag 钮挤出视口 -->
      <div class="select-search-row">
        <n-input
          :input-props="formField('project-attach-search')"
          v-model:value="searchTerm"
          size="small"
          clearable
          placeholder="搜索 / 新建"
          class="panel-search--quiet"
          @keydown="handleSelectorKeydown"
        />
        <n-button
          v-if="showTagStripToggle"
          text
          size="tiny"
          class="select-tag-btn"
          :type="tagStripVisible ? 'info' : 'default'"
          :title="tagStripVisible ? '隐藏本行标签' : '显示本行标签'"
          @click="$emit('toggle-tag-strip')"
        >
          <template #icon>
            <n-icon :size="16"><Tag16Regular /></n-icon>
          </template>
        </n-button>
      </div>
      <ProjectSelector ref="selectorRef" :search-term="searchTerm" @select="attachTo" @create="createAndAttach" />
    </template>

    <!-- 模态 2 · 已归属 / Project 行 -->
    <template v-else>
      <!-- 标题相对面板居中；左 done 勾或智能 tag / 右操作绝对定位，不挤偏标题 -->
      <div v-if="targetProject" class="panel-title-row">
        <n-checkbox
          v-if="mode === 'project'"
          class="panel-title-done"
          :checked="isDone"
          title="完成：选择器隐藏，不可再配周期规则"
          @update:checked="onDoneChange"
        />
        <!-- Activity 侧：标题前 TagRenderer 占位/显示智能 tag；点选绑定，不提供删除 -->
        <span v-else-if="mode === 'attached'" class="panel-title-smart-tag">
          <TagPickerPopover
            v-model:show="smartTagPickerShow"
            v-model:search-term="smartTagSearch"
            input-mode="internal"
            placement="bottom-start"
            :z-index="POPUP_Z_INDEX"
            @select-tag="onSmartTagSelected"
            @create-tag="onSmartTagCreate"
          >
            <template #trigger>
              <TagRenderer
                :tag-ids="smartTagIdsForRender"
                :is-closeable="false"
                :display-length="3"
                size="tiny"
                title="智能标签"
                @tag-click="onSmartTagChipClick"
              />
            </template>
          </TagPickerPopover>
          <n-button v-if="hasRule && !isDone" text size="tiny" title="删除周期规则" @click="deleteRule">
            <template #icon>
              <n-icon :size="16"><Delete20Regular /></n-icon>
            </template>
          </n-button>
        </span>
        <span class="panel-title-wrap">
          <ProjectColorDot
            :color="projectPaintColor"
            :letter="projectFreqLetter"
            @pick="onProjectColorPick"
          />
          <n-ellipsis class="panel-title" :tooltip="false">{{ targetProject.title }}</n-ellipsis>
        </span>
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
          <!-- Project 行：题目右侧三字母；已绑可关闭（点芯片或 × 都解除），未绑点开选择器 -->
          <span v-if="mode === 'project'" class="panel-title-project-tag" @click.stop>
            <TagPickerPopover
              v-if="targetProject.tagId == null"
              v-model:show="smartTagPickerShow"
              v-model:search-term="smartTagSearch"
              input-mode="internal"
              placement="bottom-end"
              :z-index="POPUP_Z_INDEX"
              @select-tag="onProjectSmartTagSelected"
              @create-tag="onProjectSmartTagCreate"
            >
              <template #trigger>
                <n-button text size="tiny" title="绑定智能标签" @click="onSmartTagChipClick">
                  <template #icon>
                    <n-icon :size="16"><Tag16Regular /></n-icon>
                  </template>
                </n-button>
              </template>
            </TagPickerPopover>
            <TagRenderer
              v-else
              :tag-ids="[targetProject.tagId]"
              :is-closeable="true"
              :display-length="3"
              size="tiny"
              title="取消智能标签"
              @remove-tag="clearProjectSmartTag"
              @tag-click="clearProjectSmartTag"
            />
            <n-button v-if="hasRule && !isDone" text size="tiny" title="删除周期规则" @click="deleteRule">
              <template #icon>
                <n-icon :size="16"><Delete20Regular /></n-icon>
              </template>
            </n-button>
          </span>
        </n-space>
      </div>

      <n-form
        v-if="hasRule"
        size="small"
        label-placement="left"
        :label-width="52"
        :show-feedback="false"
        :show-require-mark="false"
        :disabled="isDone"
        style="width: 100%"
      >
        <!-- label 位放类型钮（无 Info 文案）；右侧格对齐 ActivityRow estPomo / min -->
        <n-form-item>
          <template #label>
            <n-popselect
              :value="kind"
              :options="KIND_OPTIONS"
              size="small"
              trigger="click"
              :show-checkmark="false"
              :z-index="POPUP_Z_INDEX"
              @update:value="onKindChange"
            >
              <n-button text type="error">{{ kind === "S" ? "Sche." : "Todo" }}</n-button>
            </n-popselect>
          </template>
          <n-space align="center" :size="6" :wrap="false" style="width: 100%">
            <n-input
              :input-props="formField('project-attach-rule-name')"
              v-model:value="ruleName"
              size="small"
              placeholder="activity..."
              style="flex: 1; min-width: 0"
              @blur="commitDraft"
            />
            <n-input
              v-if="kind === 'T'"
              :input-props="formField('project-attach-est-pomo')"
              maxlength="1"
              :value="estPomoI"
              placeholder="🍅"
              title="预估番茄"
              class="pomo-input input-center"
              @update:value="onEstPomoInput"
              @blur="commitDraft"
            />
            <n-input
              v-else
              :input-props="formField('project-attach-duration')"
              :value="durationMin"
              placeholder="min"
              title="持续时间(分钟)"
              class="pomo-input input-center input-min"
              @update:value="(v) => (durationMin = v)"
              @blur="commitDraft"
            />
          </n-space>
        </n-form-item>
        <!-- 仅 Schedule：开始时间 + 地点；空 label 占位，与上行输入列对齐 -->
        <n-form-item v-if="kind === 'S'" label=" ">
          <n-space :size="6" :wrap="false" style="width: 100%">
            <n-input
              :input-props="formField('project-attach-start-time')"
              v-model:value="startTime"
              size="small"
              placeholder="HH:mm"
              style="width: 70px"
              @blur="commitDraft"
            />
            <n-input
              :input-props="formField('project-attach-location')"
              v-model:value="location"
              size="small"
              placeholder="location"
              style="flex: 1; min-width: 0"
              @blur="commitDraft"
            />
          </n-space>
        </n-form-item>
        <n-form-item label="Task">
          <n-select
            :key="templateOptionKey"
            v-model:value="templateId"
            :options="templateOptions"
            size="small"
            clearable
            placeholder="writing template"
            :consistent-menu-width="false"
            :to="'body'"
            :menu-props="{ class: 'project-attach-template-menu' }"
            @update:show="onTemplateMenuShow"
          />
        </n-form-item>
        <n-form-item label="Next">
          <n-space justify="space-between" align="center" style="width: 100%" :wrap="false">
            <n-text style="padding-left: 2px; white-space: nowrap; flex-shrink: 0" depth="3">{{ nextDueDisplay }}</n-text>
            <n-switch v-model:value="autoEnabled" size="small" title="自动补当日条" :rail-style="autoSwitchRailStyle" />
          </n-space>
        </n-form-item>
        <n-form-item label="From">
          <n-input
            :input-props="formField('project-attach-start-iso')"
            v-model:value="startIso"
            size="small"
            placeholder="yyyy-mm-dd"
            style="width: 100%"
            @blur="onStartIsoBlur"
          />
        </n-form-item>
        <n-form-item label="To">
          <n-input
            :input-props="formField('project-attach-until-iso')"
            v-model:value="untilIso"
            size="small"
            placeholder="yyyy-mm-dd"
            style="width: 100%"
            @blur="onUntilIsoBlur"
          />
        </n-form-item>

        <n-form-item label="Every">
          <!-- number 吃剩余宽；频次钮固定，避免手机变宽时裁切 -->
          <div class="every-row">
            <n-input-number
              :input-props="formField('project-attach-interval')"
              v-model:value="interval"
              :min="1"
              :max="99"
              size="small"
              class="every-interval"
              style="width: 100%"
            />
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
              <n-button size="small" secondary type="info" class="freq-unit-btn">{{ freqUnitEn }}</n-button>
            </n-popselect>
          </div>
        </n-form-item>
        <!-- 星期靠右：前面多出空白无所谓 -->
        <n-form-item v-if="freq === 'daily' || freq === 'weekly'" :show-label="false">
          <n-space justify="end" :size="8" :wrap="false" style="width: 100%">
            <n-button
              v-for="d in 7"
              :key="d"
              circle
              size="tiny"
              secondary
              :type="weekdays.includes(d) ? 'info' : 'default'"
              @click="toggleWeekday(d)"
            >
              {{ WEEKDAY_LABELS[d - 1] }}
            </n-button>
          </n-space>
        </n-form-item>
      </n-form>

      <n-button v-if="!hasRule && !isDone" dashed block size="small" @click="addRule">+ 添加周期规则</n-button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { NButton, NCheckbox, NEllipsis, NForm, NFormItem, NIcon, NInput, NInputNumber, NPopselect, NSelect, NSpace, NSwitch, NText } from "naive-ui";
import { Delete20Regular, PlugDisconnected20Regular, Tag16Regular } from "@vicons/fluent";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useTagStore } from "@/stores/useTagStore";
import { useTemplateStore } from "@/stores/useTemplateStore";
import {
  ALL_WEEKDAYS,
  localIsoToTs,
  hasRepeatInstanceOn,
  nextRepeatDueForDisplay,
  parseRepeatRule,
  repeatKindOf,
  todayLocalIso,
  type RepeatFreq,
  type RepeatKind,
  type RepeatRule,
} from "@/services/project/repeatRule";
import {
  buildRepeatRuleJsonKeepPaint,
  descriptionAfterTagColor,
  stripRepeatRuleKeepPaint,
  readProjectPaint,
  writeProjectPaint,
  projectDotColor,
} from "@/services/project/projectColor";
import { hasProjectProgress } from "@/services/project/projectProgress";
import { formField } from "@/core/utils/formField";
import { ensureRepeatActivitiesAfterPull } from "@/services/project/ensureRepeatActivities";
import ProjectSelector from "@/components/Project/ProjectSelector.vue";
import TagPickerPopover from "@/components/TagSystem/TagPickerPopover.vue";
import TagRenderer from "@/components/TagSystem/TagRenderer.vue";
import ProjectColorDot from "@/components/Project/ProjectColorDot.vue";

const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

const KIND_OPTIONS = [
  { label: "Todo", value: "T" },
  { label: "Sche.", value: "S" },
];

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
  /** Project 行绑定智能标签：父级负责写入并收纳 */
  "bind-smart-tag": [tagId: number];
}>();

const dataStore = useDataStore();
const projectStore = useProjectStore();
const tagStore = useTagStore();
const templateStore = useTemplateStore();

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

/** Search 行：勾选完成 → status=done（选择器隐藏、不可配规则） */
const isDone = computed(() => targetProject.value?.status === "done");

/** Activity 侧智能 tag：有则显示，无则 TagRenderer id=0 空占位；不可删 */
const smartTagPickerShow = ref(false);
const smartTagSearch = ref("");
/** 选完后 popover 卸掉，同一次 click 会落到 chip 上再打开——短时吞掉 */
let suppressSmartTagOpenUntil = 0;
const smartTagIdsForRender = computed(() => {
  const tid = targetProject.value?.tagId;
  return tid != null ? [tid] : [0];
});

function onSmartTagChipClick() {
  if (Date.now() < suppressSmartTagOpenUntil) return;
  smartTagPickerShow.value = !smartTagPickerShow.value;
  if (smartTagPickerShow.value) smartTagSearch.value = "";
}

function bindSmartTag(tagId: number) {
  const p = targetProject.value;
  if (!p || tagId === 0) return;
  smartTagPickerShow.value = false;
  smartTagSearch.value = "";
  suppressSmartTagOpenUntil = Date.now() + 400;
  // 同一 tag 全局最多绑一个 P
  for (const other of projectStore.allProjects) {
    if (other.tagId === tagId && other.id !== p.id) {
      projectStore.updateProjectById(other.id, { tagId: undefined });
    }
  }
  projectStore.updateProjectById(p.id, { tagId });
  const painted = descriptionAfterTagColor(p.description, tagStore.getTag(tagId));
  if (painted != null) projectStore.updateProjectById(p.id, { description: painted });
  // 当前 Activity 也带上该 tag（若尚未有）
  if (props.activityId != null) {
    const act = dataStore.activityById.get(props.activityId);
    const ids = act?.tagIds ?? [];
    if (!ids.includes(tagId)) dataStore.setActivityTags(props.activityId, [...ids, tagId]);
  }
}

function onSmartTagSelected(tagId: number) {
  bindSmartTag(tagId);
}

function onSmartTagCreate(name: string) {
  const tag = tagStore.addTag(name, "#2080f0", "rgba(206, 227, 252, 0.5)");
  bindSmartTag(tag.id);
}

/** Project 行：选中后交给数据页收纳；此处只关选择器 */
function onProjectSmartTagSelected(tagId: number) {
  if (tagId === 0) return;
  smartTagPickerShow.value = false;
  smartTagSearch.value = "";
  // 选择器卸掉后，同一次 click 可能落到刚出现的可关闭芯片上
  suppressSmartTagOpenUntil = Date.now() + 400;
  emit("bind-smart-tag", tagId);
}

function onProjectSmartTagCreate(name: string) {
  const tag = tagStore.addTag(name, "#2080f0", "rgba(206, 227, 252, 0.5)");
  onProjectSmartTagSelected(tag.id);
}

/** 点芯片或 ×：只解除绑定，已归入的条目不动 */
function clearProjectSmartTag() {
  if (Date.now() < suppressSmartTagOpenUntil) return;
  const p = targetProject.value;
  if (!p || p.tagId == null) return;
  projectStore.updateProjectById(p.id, { tagId: undefined });
}

/**
 * 勾 done：记完成日；取消只清 status（until/auto/dueDate 不回滚，要改自己改）。
 * - 有规则 → until=今天 + auto:false
 * - 无规则 → dueDate=当天零点
 */
function onDoneChange(checked: boolean) {
  const p = targetProject.value;
  if (!p) return;
  if (!checked) {
    projectStore.updateProjectById(p.id, { status: "" });
    return;
  }
  const today = todayLocalIso();
  const rule = parseRepeatRule(p.description);
  if (rule) {
    rule.until = today;
    rule.auto = false;
    const json = buildRepeatRuleJsonKeepPaint(rule, p.description);
    projectStore.updateProjectById(p.id, { status: "done", description: json });
    // 同步只读表单展示
    untilIso.value = today;
    autoEnabled.value = false;
    lastSyncedJson.value = json;
  } else {
    projectStore.updateProjectById(p.id, { status: "done", dueDate: localIsoToTs(today) });
  }
}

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

// --- 模态 2：规则表单草稿（离散控件改动即存；名称/日期输入失焦存） ---
const startIso = ref("");
const untilIso = ref("");
const freq = ref<RepeatFreq>("daily");
const interval = ref(1);
const weekdays = ref<number[]>([]);
const ruleName = ref("");
/** 自动生成：缺省开；关掉 = 暂停补条但保留规则（回顾基线）；关时不显示 Next 预测 */
const autoEnabled = ref(true);
const kind = ref<RepeatKind>("T");
const estPomoI = ref("");
const durationMin = ref("");
const startTime = ref("");
const location = ref("");
/** 书写模板；空 = 生成时用默认 `# 标题` */
const templateId = ref<number | null>(null);
const templateOptions = computed(() => templateStore.allTemplates.map((t) => ({ label: t.title, value: t.id })));
const templateOptionKey = computed(() => templateOptions.value.map((o) => o.value).join(","));

/** 打开下拉时重读本地，避免面板先开、模板后建时选项仍是空的 */
function onTemplateMenuShow(open: boolean) {
  if (!open) return;
  templateStore.reloadTemplates();
}

const currentRule = computed(() => parseRepeatRule(targetProject.value?.description));
const hasRule = computed(() => currentRule.value != null);
const FREQ_LETTER: Record<RepeatFreq, string> = { daily: "D", weekly: "W", monthly: "M", yearly: "Y" };
const projectPaintColor = computed(() => projectDotColor(targetProject.value?.description));
const projectFreqLetter = computed(() => {
  const freq = currentRule.value?.freq;
  return freq ? FREQ_LETTER[freq] : "";
});

function onProjectColorPick(color: string) {
  const p = targetProject.value;
  if (!p) return;
  const next = writeProjectPaint(p.description, { color, colorLock: true });
  if (next === (p.description ?? "")) return;
  projectStore.updateProjectById(p.id, { description: next });
}

/** 打开面板时：已绑标签且未手选，按标签色补写一次 */
function backfillPaintFromTag() {
  const p = targetProject.value;
  if (!p || p.tagId == null) return;
  if (readProjectPaint(p.description).colorLock) return;
  const next = descriptionAfterTagColor(p.description, tagStore.getTag(p.tagId));
  if (next != null) projectStore.updateProjectById(p.id, { description: next });
}

const freqUnitEn = computed(() => FREQ_OPTIONS.find((o) => o.value === freq.value)?.label ?? "day");

/** 草稿 → 规则（自动保存与 Next 行共用）；From 非法则不算 */
const draftRule = computed<RepeatRule | null>(() => {
  const start = startIso.value.trim();
  if (!DATE_ISO_RE.test(start)) return null;
  const rule: RepeatRule = { start, freq: freq.value };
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
  const until = untilIso.value.trim();
  if (DATE_ISO_RE.test(until)) rule.until = until;
  if (kind.value === "S") {
    rule.kind = "S";
    if (durationMin.value.trim()) rule.durationMin = durationMin.value.trim();
    if (startTime.value.trim()) rule.time = startTime.value.trim();
    if (location.value.trim()) rule.location = location.value.trim();
  } else if (/^[1-5]$/.test(estPomoI.value)) {
    rule.estPomoI = estPomoI.value;
  }
  if (templateId.value != null) rule.templateId = templateId.value;
  return rule;
});

/**
 * Next：下一次还会再补的命中日。今天已有实例（含已删）则从明天起；
 * auto 关 / weekly 未选星期 → 空白。显示 `YYYY-MM-DD Mon`。
 */
const nextDueDisplay = computed(() => {
  if (!autoEnabled.value) return "";
  const r = draftRule.value;
  if (!r) return "";
  if (r.freq === "weekly" && !r.weekdays?.length) return "";
  const today = todayLocalIso();
  const pid = targetProject.value?.id;
  const filled = pid != null && hasRepeatInstanceOn(dataStore.activityList, pid, repeatKindOf(r), today);
  const next = nextRepeatDueForDisplay(r, today, filled);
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

function onKindChange(next: RepeatKind) {
  kind.value = next;
}

/** 与 ActivityRow.onInputUpdate 同口径：maxlength=1，原样写入（JSON 仍只持久化 1–5） */
function onEstPomoInput(value: string) {
  estPomoI.value = value;
}

/** From 失焦：非法则回退今天；合法才写回 */
function onStartIsoBlur() {
  const v = startIso.value.trim();
  if (!DATE_ISO_RE.test(v)) startIso.value = todayLocalIso();
  else startIso.value = v;
  commitDraft();
}

/** To 失焦：空=不限；非法则清空 */
function onUntilIsoBlur() {
  const v = untilIso.value.trim();
  if (!v) untilIso.value = "";
  else if (!DATE_ISO_RE.test(v)) untilIso.value = "";
  else untilIso.value = v;
  commitDraft();
}

/** 失焦/改动即保存的基准：草稿离此有变才写回，无变化不刷写 */
const lastSyncedJson = ref<string | null>(null);

function commitDraft() {
  const p = targetProject.value;
  const rule = draftRule.value;
  // done：规则只读，不写回
  if (!p || !rule || p.status === "done") return;
  // 尚无规则：只展示「+ 添加」，等用户点 addRule 才落库（与 Search 入口一致）
  if (!parseRepeatRule(p.description)) return;
  if (ruleName.value.trim()) rule.name = ruleName.value.trim();
  if (!autoEnabled.value) rule.auto = false;
  const json = buildRepeatRuleJsonKeepPaint(rule, p.description);
  if (json === lastSyncedJson.value) return;
  projectStore.updateProjectById(p.id, { description: json });
  lastSyncedJson.value = json;
  // 规则写回后：已登录先拉再补当日，避免他端已有实例时再造一条
  void ensureRepeatActivitiesAfterPull();
}

function initDraft() {
  const rule = currentRule.value;
  startIso.value = rule?.start ?? todayLocalIso();
  untilIso.value = rule?.until ?? "";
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
  ruleName.value = rule?.name ?? "";
  autoEnabled.value = rule?.auto !== false;
  kind.value = rule ? repeatKindOf(rule) : "T";
  estPomoI.value = rule?.estPomoI ?? "";
  durationMin.value = rule?.durationMin ?? "";
  startTime.value = rule?.time ?? "";
  location.value = rule?.location ?? "";
  templateId.value = rule?.templateId ?? null;
  // 基准 JSON：自动保存只写真变化
  lastSyncedJson.value = rule ? buildRepeatRuleJsonKeepPaint(rule, targetProject.value?.description) : null;
}

// 换目标 P 才重置草稿；同 P 的 description 变化多半是自己保存，不冲掉输入
watch(
  () => targetProject.value?.id,
  () => {
    initDraft();
    backfillPaintFromTag();
  },
  { immediate: true },
);

// 离散控件改动即存（注册在 initDraft 之后，初始回填不会触发写回）；文本框 @blur 存
watch([draftRule, autoEnabled, kind], commitDraft);

function toggleWeekday(d: number) {
  const i = weekdays.value.indexOf(d);
  if (i >= 0) weekdays.value.splice(i, 1);
  else weekdays.value.push(d);
}

/** 删除周期规则：清 description，回到「+ 添加周期规则」；已生成的条目不动 */
function deleteRule() {
  const p = targetProject.value;
  if (!p || p.status === "done") return;
  if (!parseRepeatRule(p.description)) return;
  projectStore.updateProjectById(p.id, { description: stripRepeatRuleKeepPaint(p.description) });
  lastSyncedJson.value = null;
  initDraft();
}

/** 添加周期规则：立刻落一条默认规则（今天起每天），之后靠改动即存微调 */
function addRule() {
  const p = targetProject.value;
  if (!p || p.status === "done") return;
  if (hasProjectProgress(p.description)) {
    const ok = window.confirm("加上周期后将按周期计算百分比。已填的各月进度会保留，删掉周期后恢复。");
    if (!ok) return;
  }
  initDraft(); // 防残留：上一轮删掉的旧字段值不带进新规则
  const rule = draftRule.value;
  if (!rule) return;
  const json = buildRepeatRuleJsonKeepPaint(rule, p.description);
  projectStore.updateProjectById(p.id, { description: json });
  lastSyncedJson.value = json;
  void ensureRepeatActivitiesAfterPull();
}

function unbind() {
  if (props.activityId == null) return;
  // 与 stripProjectIdFromReferences 同口径：解绑 = 置 undefined
  dataStore.updateActivityById(props.activityId, { projectId: undefined });
}

// --- tag 显隐：Activity 入口即显示钮（不依赖当前是否已有可见 tag） ---
const showTagStripToggle = computed(() => props.activityId != null);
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

/* 选择态：收紧边距，搜索与列表贴紧 */
.project-attach-panel--select {
  padding: 4px;
  gap: 2px;
}

.select-search-row {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  min-width: 0;
}
.select-search-row .panel-search--quiet {
  flex: 1;
  min-width: 0;
}
.select-tag-btn {
  flex-shrink: 0;
  margin-right: 4px;
}

.panel-title-row {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 24px;
}

.panel-title-done {
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
}

.panel-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: calc(100% - 108px);
  min-width: 0;
}

.panel-title-smart-tag {
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.panel-title-smart-tag :deep(.tag-container) {
  padding: 0;
  flex-wrap: nowrap;
}
.panel-title-smart-tag :deep(.n-tag) {
  min-width: 2.4em;
  justify-content: center;
}

.panel-title-project-tag {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.panel-title-project-tag :deep(.tag-container) {
  padding: 0;
  flex-wrap: nowrap;
}
.panel-title-project-tag :deep(.n-tag) {
  max-width: 5em;
}

.panel-title {
  min-width: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.3;
  text-align: center;
  /* 避免 ellipsis 盖住左右绝对定位控件 */
  pointer-events: none;
}

.panel-title-actions {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
}

.every-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-width: 0;
}
.every-interval {
  flex: 1;
  min-width: 0;
}
/* day/week/month/year 固定宽，不随文案伸缩 */
.freq-unit-btn {
  width: 66px;
  flex-shrink: 0;
  justify-content: center;
}

/* 固定方格；清掉 naive 左右 padding，否则 🍅 视觉偏左 */
.pomo-input {
  width: 28px !important;
  min-width: 28px !important;
  max-width: 28px !important;
  flex-shrink: 0;
  --n-height: 28px !important;
  --n-padding-left: 0px !important;
  --n-padding-right: 0px !important;
}
.input-center :deep(.n-input__input),
.input-center :deep(.n-input__input-el) {
  text-align: center;
  padding: 0 !important;
}
/* 面板内 placeholder：13 + secondary 口径 */
.project-attach-panel :deep(.n-input .n-input__placeholder) {
  font-size: 13px;
  color: var(--n-text-color-3, rgba(0, 0, 0, 0.4)) !important;
  opacity: 1;
}
.pomo-input :deep(.n-input__placeholder) {
  left: 0 !important;
  right: 0 !important;
  width: 100% !important;
  text-align: center !important;
  line-height: 28px;
  padding: 0 !important;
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

/* n-select 菜单 teleport 到 body，组件本身没有 z-index；默认 2000 会被 Activity Attach 的 10001 盖住 */
.v-binder-follower-container:has(.project-attach-template-menu) {
  z-index: 10010 !important;
}

/* 最多 6 行；上下各 4px 内边距，超出走菜单自带滚动条。naive 把 --n-height 写在行内，须 !important */
.project-attach-template-menu {
  --n-height: calc(var(--n-option-height) * 6 + 8px) !important;
}
</style>
