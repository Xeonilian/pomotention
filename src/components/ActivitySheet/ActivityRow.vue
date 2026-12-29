<!-- 单行活动：标题列与番茄列交互在本组件内 -->
<template>
  <div
    class="activity-row"
    :data-row-id="item.id"
    :class="{
      'highlight-line': isHighlighted,
      'is-dragging-row': isDraggingRow,
      'navigator-mode': isNavigatorModeActive,
    }"
  >
    <div class="activity-content">
      <span v-if="showNavigatorNumber" class="navigator-index" :class="{ 'is-active': isNavigatorCurrent }">{{ navigatorNumber }}.</span>
      <span
        v-if="item.parentId"
        class="child-activity-dot"
        @click.stop="$emit('collapse-parent', item.parentId!)"
        title="点击收起父项"
      ></span>
      <n-input
        :ref="setTitleInputRef"
        :value="titleDraft"
        type="text"
        :input-props="rowFieldInputProps('title')"
        :readonly="isMobile && !titleEditAllowed"
        :placeholder="item.isUntaetigkeit ? '无所事事' : '任务描述'"
        style="flex: 1"
        @update:value="onTitleValueUpdate"
        @keydown="handleInputKeydown"
        @focus="handleTitleInputFocus"
        @blur="handleTitleBlur"
        @touchstart.stop="handleTitleTouchStart"
        @touchmove.stop.passive="handleTitleTouchMove"
        @touchend.stop="handleTitleTouchEnd"
        @touchcancel.stop.passive="handleTitleTouchCancel"
        :class="{
          'force-hover': isHoveredRow,
          'child-activity': item.parentId,
          'has-children': hasChildrenFlag,
          'is-collapsed': isCollapsed,
          'navigator-cell-active': isNavigatorCurrent && navigatorCurrentField === 'title',
        }"
        class="input-focus-none activity-field-title"
      >
        <template #prefix>
          <div
            class="icon-drag-area"
            :class="{ 'has-children': hasChildrenFlag, 'is-collapsed': isCollapsed }"
            style="touch-action: none; cursor: grab"
            @pointerdown.prevent.stop="$emit('drag-start', $event)"
            @mousedown.prevent.stop
            @touchstart.stop.passive
            :title="dragAreaTitle"
          >
            <n-icon v-if="item.isUntaetigkeit" :color="'var(--color-blue)'"><Cloud24Regular /></n-icon>
            <n-icon
              v-if="item.interruption === 'I'"
              :color="
                item.status === 'ongoing'
                  ? 'var(--color-red)'
                  : item.status === 'delayed'
                    ? 'var(--color-blue)'
                    : item.status === 'suspended'
                      ? 'var(--color-orange)'
                      : item.status === 'cancelled'
                        ? 'var(--color-text-primary)'
                        : 'var(--color-text-secondary)'
              "
            >
              <Chat24Regular />
            </n-icon>
            <n-icon
              v-else-if="item.interruption === 'E'"
              :color="
                item.status === 'ongoing'
                  ? 'var(--color-red)'
                  : item.status === 'delayed'
                    ? 'var(--color-blue)'
                    : item.status === 'suspended'
                      ? 'var(--color-orange)'
                      : item.status === 'cancelled'
                        ? 'var(--color-text-primary)'
                        : 'var(--color-text-secondary)'
              "
            >
              <VideoPersonCall24Regular />
            </n-icon>
            <n-icon
              v-else-if="item.class === 'T'"
              :color="
                item.status === 'ongoing'
                  ? 'var(--color-red)'
                  : item.status === 'delayed'
                    ? 'var(--color-blue)'
                    : item.status === 'suspended'
                      ? 'var(--color-orange)'
                      : item.status === 'cancelled'
                        ? 'var(--color-text-primary)'
                        : 'var(--color-text-secondary)'
              "
            >
              <ApprovalsApp24Regular />
            </n-icon>
            <n-icon
              v-else-if="item.class === 'S' && !item.isUntaetigkeit"
              :color="
                item.status === 'ongoing'
                  ? 'var(--color-red)'
                  : item.status === 'delayed'
                    ? 'var(--color-blue)'
                    : item.status === 'suspended'
                      ? 'var(--color-orange)'
                      : item.status === 'cancelled'
                        ? 'var(--color-text-primary)'
                        : 'var(--color-text-secondary)'
              "
            >
              <CalendarCheckmark20Regular />
            </n-icon>
          </div>
        </template>
        <template #suffix>
          <n-icon
            text
            :color="attachIconColor"
            class="icon-tag project-attach-trigger"
            :title="attachTitle"
            @click.stop="handleAttachIconClick"
            @pointerdown.stop
            @mousedown.prevent.stop
            @touchstart.stop.passive
            @touchend.stop.passive
            @touchcancel.stop.passive
          >
            <Attach20Regular />
          </n-icon>
        </template>
      </n-input>
      <!-- 桌面 teleport→body，避免右栏 overflow 裁切后被 middle 挡住；手机仍关 teleport 防滚动区偏移 -->
      <ProjectAttachPopover
        v-model:show="attachPopoverOpen"
        :activity-id="item.id"
        :tag-strip-visible="showTagStrip"
        placement="bottom-end"
        :teleport-disabled="isMobile"
        @toggle-tag-strip="handleToggleTagStrip"
      >
        <template #trigger>
          <span style="position: absolute; pointer-events: none"></span>
        </template>
      </ProjectAttachPopover>
      <TagPickerPopover
        ref="tagPickerRef"
        :show="tagPopoverOpen"
        @update:show="
          (open: boolean) => {
            if (!open) tagEditor.closePopover();
          }
        "
        v-model:search-term="tagSearchTermWritable"
        input-mode="external"
        placement="bottom-end"
        :teleport-disabled="isMobile"
        :z-index="10001"
        :popover-style="{ '--n-space': '0px' }"
        :panel-pointer-guard="onTagPanelPointerGuard"
        @select-tag="handleTagSelected"
        @create-tag="handleTagCreate"
      >
        <template #trigger>
          <span style="position: absolute; pointer-events: none"></span>
        </template>
      </TagPickerPopover>

      <!-- 地点 -->
      <n-input
        v-if="item.class === 'S'"
        v-model:value="item.location"
        :input-props="rowFieldInputProps('place')"
        style="max-width: 50px"
        class="input-focus-none activity-field-place"
        @focus="notifyRowFocused(item.id)"
        @blur="onSectionFieldBlur"
        placeholder="地点"
        :class="{ 'force-hover': isHoveredRow, 'navigator-cell-active': isNavigatorCurrent && navigatorCurrentField === 'place' }"
        @update:value="
          () => {
            item.synced = false;
            item.lastModified = Date.now();
          }
        "
        @click.stop
      />

      <!-- 时间或番茄钟 -->
      <n-input
        v-if="item.class === 'T'"
        :ref="setPomoInputRef"
        maxlength="1"
        :input-props="rowFieldInputProps('pomo')"
        :value="pomoDisplayValue"
        :placeholder="item.pomoType"
        :title="pomoInputTitleText"
        style="max-width: 32px"
        class="pomo-input input-focus-none activity-field-pomo"
        :readonly="item.pomoType === '🍒'"
        @update:value="onInputUpdate"
        @focus="handlePomoInputFocus"
        @blur="onSectionFieldBlur"
        @mousedown.stop="handlePomoInputMouseDown"
        @touchstart.stop="handlePomoInputTouchStart"
        @touchend.stop="handlePomoInputTouchEnd"
        @touchcancel.stop.passive="handlePomoInputTouchCancel"
        :class="{
          'pomo-red': item.pomoType === '🍅',
          'pomo-purple': item.pomoType === '🍇',
          'pomo-green': item.pomoType === '🍒',
          'input-center': true,
          'force-hover': isHoveredRow,
          'navigator-cell-active': isNavigatorCurrent && navigatorCurrentField === 'pomoEstimate',
        }"
      />
      <n-input
        v-else
        :input-props="rowFieldInputProps('duration')"
        style="max-width: 32px; font-size: 14px; margin: 0 auto"
        :value="item.dueRange ? item.dueRange[1] : ''"
        @update:value="
          (val) => {
            item.dueRange ? (item.dueRange[1] = val) : (item.dueRange = [Date.now(), val]);
            item.synced = false;
            item.lastModified = Date.now();
          }
        "
        @focus="notifyRowFocused(item.id)"
        @blur="onSectionFieldBlur"
        title="持续时间(分钟)"
        placeholder="min"
        class="input-center input-min input-focus-none activity-field-duration"
        :class="{ 'force-hover': isHoveredRow, 'navigator-cell-active': isNavigatorCurrent && navigatorCurrentField === 'duration' }"
      />

      <!-- 日期选择 -->
      <n-date-picker
        v-if="item.class === 'T'"
        v-stamp-field="rowFieldInputProps('dueDate')"
        v-model:value="item.dueDate"
        type="date"
        clearable
        style="max-width: 63px"
        format="MM/dd"
        @focus="notifyRowFocused(item.id)"
        @blur="onSectionFieldBlur"
        title="死线日期"
        :class="[{ 'navigator-cell-active': isNavigatorCurrent && navigatorCurrentField === 'dueDate' }]"
        placeholder="日期"
        @update:value="
          () => {
            item.synced = false;
            item.lastModified = Date.now();
          }
        "
        class="input-focus-none activity-field-due-date"
      />
      <n-date-picker
        v-else
        v-stamp-field="rowFieldInputProps('scheduleTime')"
        :value="item.dueRange ? item.dueRange[0] : 0"
        @update:value="
          (val) => {
            item.dueRange ? (item.dueRange[0] = val) : (item.dueRange = [Date.now(), '']);
            item.synced = false;
            item.lastModified = Date.now();
          }
        "
        type="datetime"
        style="max-width: 63px"
        clearable
        format="HH:mm"
        @focus="notifyRowFocused(item.id)"
        @blur="onSectionFieldBlur"
        title="约定时间"
        :class="[{ 'navigator-cell-active': isNavigatorCurrent && navigatorCurrentField === 'scheduleTime' }]"
        placeholder="时间"
        class="input-focus-none activity-field-schedule-time"
      />
    </div>

    <!-- tag显示 -->
    <div
      v-if="item.tagIds && item.tagIds.length > 0 && tagSuffixIconHighlight && showTagStrip"
      class="tag-content"
      :class="{ 'child-activity-tag': item.parentId }"
    >
      <TagRenderer
        :tag-ids="item.tagIds"
        :isCloseable="true"
        @remove-tag="handleRemoveTag"
        class="tagRenderer-container"
        :display-length="3"
        size="tiny"
      />
    </div>
  </div>
</template>

<script lang="ts">
import type { InjectionKey, Ref } from "vue";
import { useActivityTagEditor } from "@/composables/activity/useActivityTagEditor";

/** ActivitySection provide → ActivityRow inject */
export type ActivitySectionRowInject = {
  tagEditor: ReturnType<typeof useActivityTagEditor>;
  blurSearchInput: () => void;
  notifyRowFocused: (rowId: number) => void;
  scrollTitleRowIntoView: (rowId: number) => void;
  registerTitleEditBlur: (rowId: number, blur: () => void) => () => void;
  blurOtherTitleEditingRows: (exceptRowId: number) => void;
  isMobile: Ref<boolean>;
  isTouchSupported: boolean;
  onSectionFieldBlur: () => void;
  /** Attach 弹层互斥：同 Section 同时只开一行 */
  attachActivityId: Ref<number | null>;
};

export const activitySectionRowInjectKey: InjectionKey<ActivitySectionRowInject> = Symbol("activitySectionRowInject");
</script>

<script setup lang="ts">
import { computed, inject, nextTick, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { formField } from "@/core/utils/formField";

import { NInput, NDatePicker, NIcon } from "naive-ui";
import {
  VideoPersonCall24Regular,
  ApprovalsApp24Regular,
  CalendarCheckmark20Regular,
  Cloud24Regular,
  Chat24Regular,
  Attach20Regular,
} from "@vicons/fluent";
import type { Activity } from "@/core/types/Activity";
import { useSettingStore } from "@/stores/useSettingStore";
import { useDataStore } from "@/stores/useDataStore";
import { useProjectStore } from "@/stores/useProjectStore";
import { useTagStore } from "@/stores/useTagStore";
import { storeToRefs } from "pinia";
import { togglePomoType } from "@/services/activity/activityService";
import { attachHoverTitle, attachRuleIconColor } from "@/services/project/repeatRule";
import TagRenderer from "../TagSystem/TagRenderer.vue";
import TagPickerPopover from "../TagSystem/TagPickerPopover.vue";
import ProjectAttachPopover from "@/components/Project/ProjectAttachPopover.vue";
import type { InputInst } from "naive-ui";
import { TAG_IDS_HIDDEN_IN_TAG_RENDERER } from "@/core/constants";
import { activityNavigatorInjectKey } from "@/components/ActivitySheet/activityNavigatorInject";

const props = defineProps<{
  item: Activity;
  activityId: number | null;
  activeId?: number | null | undefined;
  isDraggingRow: boolean;
  isHoveredRow: boolean;
  hasChildrenFlag: boolean;
  isCollapsed: boolean;
  showTagStrip: boolean;
  dragAreaTitle: string;
}>();

defineEmits<{
  "collapse-parent": [parentId: number];
  "drag-start": [event: PointerEvent];
}>();

const ctx = inject(activitySectionRowInjectKey)!;
const navigatorCtx = inject(activityNavigatorInjectKey, null);
const tagEditor = ctx.tagEditor;
const isMobile = ctx.isMobile;
const notifyRowFocused = (rowId: number) => ctx.notifyRowFocused(rowId);
const onSectionFieldBlur = () => ctx.onSectionFieldBlur();

const settingStore = useSettingStore();
const dataStore = useDataStore();
const { activityById } = storeToRefs(dataStore);

const titleInputRef = ref<InputInst | null>(null);
const pomoInputRef = ref<InputInst | null>(null);
const tagPickerRef = ref<InstanceType<typeof TagPickerPopover> | null>(null);

/** 同一活动可能出现在多列，用实例 id 保证内层 input 全局唯一 */
const rowFieldUid = useId();
type RowFieldKey = "title" | "place" | "pomo" | "duration" | "dueDate" | "scheduleTime";

function rowFieldInputProps(field: RowFieldKey) {
  return formField(`activity-row-${rowFieldUid}-${field}`);
}

const titleEditAllowed = ref(false);
/** 与 DayTodo 相同：标题先改草稿，失焦再写 item，避免每键牵动整表 */
const titleDraft = ref(props.item.title ?? "");
const titleFocused = ref(false);
const isPickingTagFromSelector = ref(false);

// 触摸移动检测状态（防止拖拽时误触激活输入框）
const titleTouchState = ref<{
  startX: number;
  startY: number;
  startTime: number;
  moved: boolean;
} | null>(null);

const tagSearchTermWritable = computed({
  get: () => tagEditor.tagSearchTerm.value,
  set: (v: string) => {
    tagEditor.tagSearchTerm.value = v;
  },
});

const tagPopoverOpen = computed(() => tagEditor.popoverTargetId.value === props.item.id);

/** 后缀标签图标：仅统计「可见」标签，不含四象限语义 85/126 */
const tagSuffixIconHighlight = computed(() => {
  const ids = props.item.tagIds;
  if (!ids?.length) return false;
  const hidden = new Set(TAG_IDS_HIDDEN_IN_TAG_RENDERER);
  return ids.some((id) => !hidden.has(id));
});

// --- Attach（归属项目 / 周期规则） ---
const projectStore = useProjectStore();
const tagStore = useTagStore();
/** 与 SearchProjectRows 同款：Section 级 id，保证同行互斥 */
const attachPopoverOpen = computed({
  get: () => ctx.attachActivityId.value === props.item.id,
  set: (open: boolean) => {
    ctx.attachActivityId.value = open ? props.item.id : null;
  },
});

/** 归属的 P；指向已删 P 时按未归属处理（选择器模态） */
const attachedProject = computed(() => {
  const pid = props.item.projectId;
  return pid != null ? projectStore.projectById.get(pid) ?? null : null;
});
/** 四态：未归属浅灰；归属无规则黑；有规则但自动关闭橙；有规则且开着蓝 */
const attachIconColor = computed(() => {
  if (!attachedProject.value) return "var(--color-text-secondary)";
  return attachRuleIconColor(attachedProject.value.description);
});

/** 有项目名 / 智能标签 / 频次才写具体内容，否则通用提示 */
const attachTitle = computed(() => {
  const p = attachedProject.value;
  const tagName = p?.tagId != null ? tagStore.tagById.get(p.tagId)?.name : null;
  return attachHoverTitle({
    projectTitle: p?.title,
    tagName,
    description: p?.description,
    fallback: "归属项目 / 周期规则",
  });
});

/** 再按关闭；点别行则切过去（Section 只留一个 id） */
function handleAttachIconClick() {
  attachPopoverOpen.value = !attachPopoverOpen.value;
}

/** tag 显隐：原后缀钮功能搬进 Attach；有 activity 即可切换（不因暂无可见 tag 早退） */
function handleToggleTagStrip() {
  const map = settingStore.settings.activityRowTagStripVisible;
  const cur = map[props.item.id] !== false;
  if (cur) map[props.item.id] = false;
  else delete map[props.item.id];
}

const pomoInputTitleText = "单击修改数量 | 双击切换类型";

const DOUBLE_CLICK_DELAY = 300;
const TOGGLE_DEBOUNCE = 100;
const DRAG_THRESHOLD = 8; // 拖拽阈值（像素），超过此距离认为是拖拽而非点击

const pomoDoubleClickTimer = ref<ReturnType<typeof setTimeout> | null>(null);
const pomoTapTimer = ref<ReturnType<typeof setTimeout> | null>(null);
const pomoLastTapAt = ref<number>(0);
const pomoShouldFocus = ref(false);
const pomoToggleTimer = ref<ReturnType<typeof setTimeout> | null>(null);

function setTitleInputRef(el: unknown) {
  titleInputRef.value = (el as InputInst | null) ?? null;
}

function setPomoInputRef(el: unknown) {
  pomoInputRef.value = (el as InputInst | null) ?? null;
}

let unregisterTitleBlur: (() => void) | undefined;
onMounted(() => {
  unregisterTitleBlur = ctx.registerTitleEditBlur(props.item.id, () => {
    titleEditAllowed.value = false;
    const inst = titleInputRef.value;
    if (!inst) return;
    if (typeof inst.blur === "function") inst.blur();
    else inst.inputElRef?.blur?.();
  });
});
onUnmounted(() => {
  unregisterTitleBlur?.();
  commitTitleDraft();
});

watch(
  () => props.item.title,
  (t) => {
    if (!titleFocused.value) titleDraft.value = t ?? "";
  },
);

function focusTitleInput() {
  nextTick(() => {
    const inst = titleInputRef.value;
    if (!inst) return;
    const el = (inst as { inputElRef?: HTMLInputElement | null }).inputElRef;
    if (el?.focus) {
      try {
        el.focus({ preventScroll: true });
      } catch {
        el.focus();
      }
    } else if (typeof inst.focus === "function") {
      try {
        (inst.focus as (o?: FocusOptions) => void)({ preventScroll: true });
      } catch {
        inst.focus();
      }
    }
    ctx.scrollTitleRowIntoView(props.item.id);
  });
}

function onTitleValueUpdate(v: string) {
  titleDraft.value = v;
  tagEditor.handleTitleInput(props.item.id, String(v ?? ""));
}

function commitTitleDraft() {
  if ((titleDraft.value.includes("#") || titleDraft.value.includes("@")) && tagEditor.popoverTargetId.value === props.item.id) {
    titleDraft.value = tagEditor.clearTagTriggerText(titleDraft.value);
    tagEditor.closePopover();
  }
  const next = titleDraft.value;
  if (next === (props.item.title ?? "")) return;
  props.item.title = next;
  props.item.synced = false;
  props.item.lastModified = Date.now();
}

function handleTitleInputFocus() {
  if (isMobile.value && !titleEditAllowed.value) {
    nextTick(() => {
      const inst = titleInputRef.value;
      if (!inst) return;
      if (typeof inst.blur === "function") inst.blur();
      else inst.inputElRef?.blur?.();
    });
    return;
  }
  // 已在编辑时不要用库里的旧标题盖草稿（选标签会 blur 再 focus）
  if (!titleFocused.value) titleDraft.value = props.item.title ?? "";
  titleFocused.value = true;
  notifyRowFocused(props.item.id);
  if (isMobile.value && titleEditAllowed.value) {
    ctx.scrollTitleRowIntoView(props.item.id);
  }
}

function handleTitleBlur() {
  if (isPickingTagFromSelector.value) {
    isPickingTagFromSelector.value = false;
    nextTick(() => focusTitleInput());
    return;
  }
  titleFocused.value = false;
  commitTitleDraft();
  if (isMobile.value) titleEditAllowed.value = false;
  onSectionFieldBlur();
}

function onTagPanelPointerGuard() {
  isPickingTagFromSelector.value = true;
}

function handleTitleTouchStart(e: TouchEvent) {
  if (!isMobile.value) return;
  const t = e.target;
  if (t instanceof Element && t.closest(".icon-tag")) return;
  if (t instanceof Element && t.closest(".icon-drag-area")) return; // 拖拽区域由父组件处理

  // 记录触摸起始位置和状态
  const touch = e.touches[0];
  if (touch) {
    titleTouchState.value = {
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: Date.now(),
      moved: false,
    };
  }
  e.preventDefault();
}

function handleTitleTouchMove(e: TouchEvent) {
  if (!isMobile.value || !titleTouchState.value) return;

  const touch = e.touches[0];
  if (!touch) return;

  // 检测移动距离
  const dx = Math.abs(touch.clientX - titleTouchState.value.startX);
  const dy = Math.abs(touch.clientY - titleTouchState.value.startY);
  const distance = Math.hypot(dx, dy);

  // 超过阈值标记为已移动
  if (distance > DRAG_THRESHOLD) {
    titleTouchState.value.moved = true;
  }
}

function handleTitleTouchEnd(e: TouchEvent) {
  if (!isMobile.value) return;
  const t = e.target;
  if (t instanceof Element && t.closest(".icon-tag")) return;
  if (t instanceof Element && t.closest(".icon-drag-area")) return; // 拖拽区域由父组件处理

  e.preventDefault();

  // 如果检测到移动（可能是拖拽），不激活输入框
  if (titleTouchState.value?.moved) {
    titleTouchState.value = null;
    return;
  }

  // 清理状态
  titleTouchState.value = null;

  ctx.blurOtherTitleEditingRows(props.item.id);
  ctx.blurSearchInput();
  titleEditAllowed.value = true;
  focusTitleInput();
}

function handleTitleTouchCancel() {
  if (!isMobile.value) return;
  titleTouchState.value = null;
}

function handleInputKeydown(event: KeyboardEvent) {
  if (tagEditor.shouldShowPopoverFor(props.item.id) && tagPickerRef.value) {
    tagPickerRef.value.handleHostKeydown(event);
  }

  if (event.key === "Escape" || event.key === "Esc") {
    // 退出当前输入编辑态，但保留已选中行
    event.preventDefault();
    event.stopPropagation();
    const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
    target?.blur();
    return;
  }

  if (isMobile.value && event.key === "Enter") {
    event.preventDefault();
    const input = titleInputRef.value;
    if (input) {
      if (typeof input.blur === "function") input.blur();
      else input.inputElRef?.blur?.();
    }
    return;
  }

  if ((event.key === "#" || event.key === "@") && !tagEditor.popoverTargetId.value) {
    tagEditor.popoverTargetId.value = props.item.id;
  }
}

function handleTagSelected(tagId: number) {
  titleDraft.value = tagEditor.selectTagFromPopover(props.item.id, tagId, titleDraft.value);
  isPickingTagFromSelector.value = false;
  // Activity 没有「编辑中」外观，选 tag 当作一次保存，避免用户不点别处就离开
  commitTitleDraft();
  nextTick(() => focusTitleInput());
}

function handleTagCreate(tagName: string) {
  titleDraft.value = tagEditor.createTagFromPopover(props.item.id, tagName, titleDraft.value);
  isPickingTagFromSelector.value = false;
  commitTitleDraft();
  nextTick(() => focusTitleInput());
}

function handleRemoveTag(tagId: number) {
  tagEditor.quickRemoveTag(props.item.id, tagId);
}

const isHighlighted = computed(
  () =>
    props.item.id === props.activityId ||
    props.item.id === props.activeId ||
    Boolean(
      navigatorCtx?.isActive.value && navigatorCtx.multiSelectedIds.value.has(props.item.id),
    ),
);
const navigatorNumber = computed(() => navigatorCtx?.numberById.value[props.item.id] ?? null);
const showNavigatorNumber = computed(() => Boolean(navigatorCtx?.isActive.value) && navigatorNumber.value != null);
const isNavigatorModeActive = computed(() => Boolean(navigatorCtx?.isActive.value));
const isNavigatorCurrent = computed(() => isNavigatorModeActive.value && navigatorCtx?.currentRowId.value === props.item.id);
const navigatorCurrentField = computed(() => navigatorCtx?.currentFieldKey.value ?? null);

const pomoDisplayValue = computed(() => {
  const item = props.item;
  if (item.pomoType === "🍒") return "4";
  return typeof item.estPomoI === "string" ? item.estPomoI : "";
});

function onInputUpdate(value: string) {
  const item = props.item;
  if (item.pomoType === "🍒") {
    item.estPomoI = "4";
    return;
  }
  item.estPomoI = value;
  item.synced = false;
  item.lastModified = Date.now();
}

function clearPomoTapTimer() {
  const t = pomoTapTimer.value;
  if (t) {
    clearTimeout(t);
    pomoTapTimer.value = null;
  }
}

function focusPomoInput() {
  pomoShouldFocus.value = true;
  const input = pomoInputRef.value;
  if (input) {
    nextTick(() => {
      if (typeof input.focus === "function") input.focus();
      else input.inputElRef?.focus?.();
      pomoShouldFocus.value = false;
    });
  }
}

function handlePomoInputFocus() {
  // 允许 Tab/快捷键聚焦后直接输入，避免获得焦点却无法输入
  notifyRowFocused(props.item.id);
}

function handleTogglePomoType() {
  if (pomoToggleTimer.value) clearTimeout(pomoToggleTimer.value);
  pomoToggleTimer.value = setTimeout(() => {
    togglePomoType(props.item.id, { activityById: activityById.value });
    pomoToggleTimer.value = null;
  }, TOGGLE_DEBOUNCE);
}

function handlePomoInputMouseDown(e: MouseEvent) {
  e.preventDefault();
  e.stopPropagation();

  const timer = pomoDoubleClickTimer.value;
  if (timer) {
    clearTimeout(timer);
    pomoDoubleClickTimer.value = null;
    pomoShouldFocus.value = true;
    handleTogglePomoType();
    return;
  }

  if (!ctx.isTouchSupported) {
    pomoDoubleClickTimer.value = setTimeout(() => {
      pomoDoubleClickTimer.value = null;
      focusPomoInput();
    }, DOUBLE_CLICK_DELAY);
  } else {
    focusPomoInput();
  }
}

function handlePomoInputTouchStart(e: TouchEvent) {
  e.preventDefault();
  e.stopPropagation();
  clearPomoTapTimer();
}

function handlePomoInputTouchEnd(e: TouchEvent) {
  e.preventDefault();
  e.stopPropagation();
  const now = Date.now();
  if (now - pomoLastTapAt.value < DOUBLE_CLICK_DELAY) {
    clearPomoTapTimer();
    pomoLastTapAt.value = 0;
    pomoShouldFocus.value = true;
    handleTogglePomoType();
    focusPomoInput();
    return;
  }
  pomoLastTapAt.value = now;
  clearPomoTapTimer();
  pomoTapTimer.value = setTimeout(() => {
    pomoTapTimer.value = null;
    pomoLastTapAt.value = 0;
    focusPomoInput();
  }, DOUBLE_CLICK_DELAY);
}

function handlePomoInputTouchCancel() {
  clearPomoTapTimer();
}
</script>

<style scoped>
.activity-row {
  align-items: center;
  margin: 1px 0;
  gap: 0px;
  width: 100%;
  touch-action: pan-y;
  border-radius: 4px;
}

.is-dragging-row {
  z-index: 999;
  position: relative;
}

.activity-content {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: center;
}

.activity-content .child-activity {
  margin-left: 20px;
}

.navigator-index {
  min-width: 12px;
  height: 12px;
  line-height: 12px;
  padding: 0 2px;
  text-align: center;
  border-radius: 6px;
  margin-right: 2px;
  margin-left: 3px;
  font-size: 10px;
  font-weight: bold;
  font-family: "consolas", monospace;
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.navigator-index.is-active {
  color: var(--color-text-primary);
  background: var(--color-background-light-transparent);
}

.child-activity-dot {
  position: absolute;
  left: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: 6px;
  height: 6px;
  background: var(--color-text-secondary);
  border-radius: 50%;
  cursor: pointer;
  transition: background-color 0.2s;
  z-index: 1;
}

.child-activity-dot:hover {
  background: var(--color-text-primary);
}

.tag-content {
  display: flex;
  flex-wrap: wrap;
  width: 100%;
  justify-content: left;
  padding: 0px 2px;
}
.child-activity-tag {
  margin-left: 20px;
}

.tagRenderer-container {
  margin-top: 0px;
  display: flex;
  flex-wrap: wrap;
}

.icon-drag-area {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  padding: 4px 4px; /* 增大触摸面积 */
  margin: -4px -2px; /* 负margin保持视觉大小不变，但扩大点击区域 */
  border-radius: 4px;
  margin-right: 1px;
  transition: background-color 0.2s;
  position: relative;
}

.icon-drag-area:hover {
  background-color: var(--color-blue-light);
}

.icon-drag-area:active {
  cursor: grabbing;
  background-color: var(--color-red-light);
}

/* 三角画在输入框内，直角被输入框自己的圆角裁成和红框一样的弧 */
.activity-field-title.has-children {
  overflow: hidden;
  position: relative;
}

.activity-field-title.has-children::after {
  content: "";
  position: absolute;
  left: 0;
  bottom: 0;
  width: 16px;
  height: 16px;
  background: linear-gradient(to top right, var(--color-background-dark) 50%, transparent 50%);
  pointer-events: none;
  z-index: 1;
}

.activity-field-title.has-children.is-collapsed::after {
  background: linear-gradient(to top right, var(--color-background-dark-dark) 50%, transparent 50%);
}

.icon-drag-area.has-children > * {
  position: relative;
  z-index: 1;
}

.icon-drag-area.has-children:hover::after {
  content: "";
  position: absolute;
  inset: 0;
  background-color: var(--color-blue-light);
  border-radius: 10px;
  z-index: 0;
  pointer-events: none;
  opacity: 0.7;
}

.icon-drag-area.has-children:active::after {
  content: "";
  position: absolute;
  inset: 0;
  background-color: var(--color-red-light);
  border-radius: 10px;
  z-index: 0;
  pointer-events: none;
  opacity: 0.7;
}

.icon-tag {
  display: flex;
  padding: 2px;
  border-radius: 4px;
  transition: background-color 0.2s;
}

.icon-tag:hover {
  cursor: pointer;
  background-color: var(--color-background-light);
}

.input-min :deep(.n-input-wrapper) {
  padding-left: 0px !important;
  padding-right: 0px !important;
}

:deep(.n-input .n-input-wrapper) {
  padding-left: 4px;
  padding-right: 4px;
}

.input-min :deep(.n-input__input) {
  font-size: 12px;
}

:deep(.n-input .n-input__suffix) {
  margin: 0px;
}

:deep(.n-input .n-input__prefix) {
  margin: 0px;
}

.input-min :deep(.n-input__placeholder) {
  font-size: 12px;
}

.pomo-input :deep(.n-input__placeholder) {
  opacity: 0.45;
  font-size: 10px;
}
.pomo-red {
  background: var(--color-background) !important;
}

.input-center :deep(.n-input__input) {
  text-align: center;
  color: var(--color-text-primary) !important;
  opacity: 1 !important;
}

.input-clear-disabled :deep(.n-input__input-el[disabled]) {
  color: var(--color-text-primary) !important;
  opacity: 1 !important;
  -webkit-text-fill-color: var(--color-text-primary) !important;
}

.highlight-line {
  background-color: var(--color-yellow-light) !important;
}

.activity-row.navigator-mode.highlight-line {
  background-color: var(--color-purple-light-transparent) !important;
}

.highlight-line :deep(.n-input) {
  background: transparent !important;
  --n-box-shadow-focus: none !important;
  --n-border-hover: 1px solid var(--color-blue) !important;
}
.highlight-line :deep(.n-input-wrapper) {
  background: transparent !important;
}
.highlight-line :deep(.n-date-picker) {
  background: transparent !important;
  --n-box-shadow-focus: none !important;
}
.highlight-line :deep(.n-date-picker .n-input) {
  background: transparent !important;
}

:deep(.navigator-cell-active .n-input-wrapper) {
  background-color: var(--color-blue-light-transparent) !important;
}

.input-focus-none :deep(.n-input) {
  --n-box-shadow-focus: none !important;
  --n-border-hover: none !important;
}

:deep(.n-input.input-focus-none) {
  --n-box-shadow-focus: none !important;
  --n-border-hover: none !important;
}
</style>
