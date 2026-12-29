<!--
  Component: DayTodo.vue
-->
<template>
  <div class="table-container">
    <table class="full-width-table">
      <colgroup>
        <!-- 勾选 -->
        <col class="col-check" />
        <!-- 开始 -->
        <col class="col-start" />
        <!-- 结束 -->
        <col class="col-end" />
        <!-- 排序 -->
        <col class="col-rank" />
        <!-- 意图 -->
        <col class="col-intent" />
        <!-- 果果 -->
        <col class="col-fruit" />
        <!-- 状态 -->
        <col class="col-status" />
      </colgroup>

      <thead>
        <tr>
          <th class="col-check">
            <n-button
              :type="isMobile ? 'default' : 'info'"
              text
              @click.stop="handleQuickAddTodo"
              title="快速新增待办"
              class="add-todo-button"
            >
              <template #icon>
                <n-icon size="19">
                  <Add20Regular />
                </n-icon>
              </template>
            </n-button>
          </th>
          <th
            class="col-start"
            :class="{ 'disabled-toggle': !selectedRowId || selectedIsLife }"
            :title="!selectedRowId ? '请先选中一行' : selectedIsLife ? '生活记录在右侧表单改时间' : '点击填入当前时间'"
          >
            <span v-if="selectedRowId && selectedTodoHasStartTime" class="header-time-pop-wrap" @click.stop>
              <n-popconfirm positive-text="确定" negative-text="取消" @positive-click="handleFillCurrentTimeStart">
                <template #trigger>
                  <span class="header-time-trigger">
                    <n-icon size="20" class="header-icon">
                      <Play20Regular />
                    </n-icon>
                  </span>
                </template>
                确定用当前时间覆盖开始时间吗？
              </n-popconfirm>
            </span>
            <span v-else class="header-time-trigger" @click.stop="selectedRowId && handleFillCurrentTimeStart()">
              <n-icon size="20" class="header-icon">
                <Play20Regular />
              </n-icon>
            </span>
          </th>
          <th
            class="col-end"
            :class="{ 'disabled-toggle': !selectedRowId || selectedIsLife }"
            :title="!selectedRowId ? '请先选中一行' : selectedIsLife ? '生活记录在右侧表单改时间' : '点击填入当前时间'"
          >
            <span v-if="selectedRowId && selectedTodoHasDoneTime" class="header-time-pop-wrap" @click.stop>
              <n-popconfirm positive-text="确定" negative-text="取消" @positive-click="handleFillCurrentTimeEnd">
                <template #trigger>
                  <span class="header-time-trigger">
                    <n-icon size="20" class="header-icon">
                      <RecordStop20Regular />
                    </n-icon>
                  </span>
                </template>
                确定用当前时间覆盖结束时间吗？
              </n-popconfirm>
            </span>
            <span v-else class="header-time-trigger" @click.stop="selectedRowId && handleFillCurrentTimeEnd()">
              <n-icon size="20" class="header-icon">
                <RecordStop20Regular />
              </n-icon>
            </span>
          </th>
          <th class="col-rank" :title="rankHeaderTitle" @click.stop="openPriorityBindingModal">
            <n-icon size="20" class="header-icon"><Important20Regular /></n-icon>
          </th>
          <th class="col-intent" @click.stop="selectedRowId && handleFillCurrentTitle()" title="将当前待办意图复制到任务备注">
            <n-icon size="20" title="意图" class="header-icon"><Thinking20Regular /></n-icon>
          </th>
          <th
            class="col-fruit"
            :class="{ 'disabled-toggle': !canTogglePomoType }"
            @click.stop="canTogglePomoType && handleTogglePomoType()"
            :title="canTogglePomoType ? '点击切换类型' : '不能切换类型'"
          >
            <template v-if="selectedRowId">
              <span v-if="currentPomoType">{{ currentPomoType }}</span>
              <n-icon v-else size="20" class="header-icon">
                <FoodPizza20Regular />
              </n-icon>
            </template>
            <template v-else>
              <n-icon size="20" class="header-icon">
                <FoodPizza20Regular />
              </n-icon>
            </template>
          </th>
          <th class="col-status">
            <div class="col-status-header-actions">
              <n-button
                class="sort-button"
                text
                @click.stop="toggleDayTodoSortMode"
                :title="dayTodoSortButtonTitle"
              >
                <template #icon>
                  <n-icon size="20" class="header-icon">
                    <ArrowCircleDown20Regular v-if="dayTodoSortMode === 'startTime'" />
                    <ArrowCircleUp20Regular v-else />
                  </n-icon>
                </template>
              </n-button>
              <!-- 表头操作：对选中行执行取消/退回，仅对进行中(ongoing)任务生效 -->
              <n-button
                class="cancel-button"
                v-if="
                  selectedTodo &&
                  selectedTodo.status !== 'done' &&
                  selectedTodo.status !== 'cancelled' &&
                  !hasAnyProgress(selectedTodo) &&
                  !isMobile
                "
                text
                @click.stop="handleCancelSelectedTodo"
                title="取消选中任务，不退回活动清单"
              >
                <template #icon>
                  <n-icon size="20">
                    <DismissCircle20Regular />
                  </n-icon>
                </template>
              </n-button>
              <n-button
                class="suspend-button"
                v-if="
                  selectedTodo &&
                  selectedTodo.status !== 'done' &&
                  selectedTodo.status !== 'cancelled' &&
                  !hasAnyProgress(selectedTodo) &&
                  !selectedTodo.startTime &&
                  !isMobile
                "
                text
                @click.stop="handleSuspendSelectedTodo"
                title="撤销选中任务，退回活动清单"
              >
                <template #icon>
                  <n-icon size="20">
                    <ChevronCircleRight48Regular />
                  </n-icon>
                </template>
              </n-button>
            </div>
          </th>
        </tr>
      </thead>

      <tbody>
        <template v-if="todosForCurrentViewWithTaskRecords && todosForCurrentViewWithTaskRecords!.length > 0">
          <!-- 行 -->
          <tr
            v-for="todo in sortedTodos"
            :key="todo.id"
            :class="{
              'active-row': todo.activityId === activeId && activeId !== undefined,
              'selected-row': todo.id === selectedRowId,
              'done-row': todo.status === 'done' && isViewDateToday,
              'cancel-row': todo.status === 'cancelled',
            }"
            @click.stop="handleRowClick(todo)"
            style="cursor: pointer"
          >
            <!-- 单元格 -->
            <!-- 1 完成状态 -->
            <td
              :class="{
                'kbd-cell-active': props.navigatorActive && todo.id === selectedRowId && keyboardCellOrder[keyboardCellIndex] === 'check',
              }"
              class="col-check"
            >
              <n-checkbox
                v-if="todo.status !== 'cancelled'"
                :checked="todo.status === 'done'"
                :size="isMobile ? 'small' : 'medium'"
                @update:checked="handleCheckboxChange(todo.id, $event)"
              />
              <n-icon
                v-else
                class="cancel-icon"
                color="var(--color-text-secondary)"
                style="cursor: pointer"
                title="点击撤销取消"
                @click.stop="handleUncancelTodo(todo.id)"
              >
                <DismissSquare20Filled />
              </n-icon>
            </td>

            <!-- 2 开始时间 -->
            <td
              class="col-start"
              :class="{
                'kbd-cell-active': props.navigatorActive && todo.id === selectedRowId && keyboardCellOrder[keyboardCellIndex] === 'start',
              }"
              @click.stop="startEditing(todo.id, 'start')"
              :title="editingRowId === todo.id && editingField === 'start' ? '' : '单击编辑'"
            >
              <input
                class="start-input time-input"
                v-bind="formField('day-todo-edit')"
                v-if="editingRowId === todo.id && editingField === 'start'"
                :ref="(el: any) => (startInputRef = el)"
                v-model="editingValue"
                @blur="saveEdit(todo)"
                @keyup.enter="saveEdit(todo)"
                @keyup.esc="cancelEdit"
                :data-todo-id="todo.id"
                maxlength="5"
                autocomplete="off"
              />
              <span v-else>{{ formatTimeForDisplay(todo.startTime) }}</span>
            </td>

            <!-- 3 结束时间 -->
            <td
              class="col-end"
              :class="{
                'kbd-cell-active': props.navigatorActive && todo.id === selectedRowId && keyboardCellOrder[keyboardCellIndex] === 'done',
              }"
              @click.stop="startEditing(todo.id, 'done')"
              :title="editingRowId === todo.id && editingField === 'done' ? '' : '单击编辑'"
            >
              <input
                class="done-input time-input"
                v-bind="formField('day-todo-edit')"
                v-if="editingRowId === todo.id && editingField === 'done'"
                :ref="(el: any) => (doneInputRef = el)"
                v-model="editingValue"
                @blur="saveEdit(todo)"
                @keyup.enter="saveEdit(todo)"
                @keyup.esc="cancelEdit"
                :data-todo-id="todo.id"
                maxlength="5"
                autocomplete="off"
              />
              <span v-else>{{ formatTimeForDisplay(todo.doneTime) }}</span>
            </td>

            <!-- 4 排序：点击弹出 emoji 选择，选后写 priority 并打上绑定的 tag -->
            <td
              class="col-rank"
              :class="{
                'col-rank-disabled': todo.status === 'done' || todo.status === 'cancelled',
                'kbd-cell-active': props.navigatorActive && todo.id === selectedRowId && keyboardCellOrder[keyboardCellIndex] === 'rank',
              }"
              :title="todo.status === 'done' || todo.status === 'cancelled' ? '不能切换' : '单击选择分类'"
            >
              <n-popover
                :show="rankPopoverTodoId === todo.id"
                @update:show="(v) => !v && (rankPopoverTodoId = null)"
                trigger="click"
                placement="bottom"
                :z-index="10001"
              >
                <template #trigger>
                  <span
                    class="priority-badge"
                    :class="'priority-' + todo.priority"
                    @click.stop="openRankPopoverIfActive(todo)"
                  >
                    {{ getEmojiForPriority(todo.priority) || (todo.priority > 0 ? todo.priority : "") }}
                  </span>
                </template>
                <div class="rank-emoji-options">
                  <button
                    type="button"
                    class="rank-emoji-btn"
                    :class="{ 'rank-emoji-btn--active': rankKeyboardOptionIndex === 0 }"
                    title="清除当前优先级"
                    @click.stop="applyPriorityAndTag(todo, 0)"
                  >
                    ⚪
                  </button>
                  <button
                    type="button"
                    class="rank-emoji-btn"
                    :class="{ 'rank-emoji-btn--active': rankKeyboardOptionIndex === 1 }"
                    title="从 1 起第一个可用数字"
                    @click.stop="applyFirstAvailablePriority(todo)"
                  >
                    1️⃣
                  </button>
                  <button
                    v-for="(cat, idx) in priorityCategoriesForRankPopover"
                    :key="cat.priority"
                    type="button"
                    class="rank-emoji-btn"
                    :class="{ 'rank-emoji-btn--active': rankKeyboardOptionIndex === idx + 2 }"
                    @click.stop="applyPriorityAndTag(todo, cat.priority)"
                  >
                    {{ cat.emoji }}
                  </button>
                </div>
              </n-popover>
            </td>

            <!-- 5 意图 -->
            <td
              class="col-intent"
              :class="{
                'kbd-cell-active': props.navigatorActive && todo.id === selectedRowId && keyboardCellOrder[keyboardCellIndex] === 'title',
              }"
              @click.stop="startEditing(todo.id, 'title')"
              :title="editingRowId === todo.id && editingField === 'title' ? '' : '单击编辑'"
            >
              <div class="title-cell-inner">
                <input
                  class="title-input"
                  v-bind="formField('day-todo-edit')"
                  v-if="editingRowId === todo.id && editingField === 'title'"
                  :ref="(el: any) => (titleInputRef = el)"
                  v-model="editingValue"
                  @blur="handleTitleBlur(todo)"
                  @keyup.esc="cancelEdit"
                  @input="handleTitleInput(todo)"
                  @keydown="handleInputKeydown($event, todo)"
                  @click.stop
                  :data-todo-id="todo.id"
                />
                <TagPickerPopover
                  v-if="editingRowId === todo.id && editingField === 'title'"
                  :ref="(el: any) => setTagPickerRef(el, todo.id)"
                  :show="tagEditor.popoverTargetId.value === todo.id"
                  @update:show="
                    (open: boolean) => {
                      if (!open) tagEditor.closePopover();
                    }
                  "
                  v-model:search-term="tagSearchTermModel"
                  input-mode="external"
                  placement="bottom-end"
                  :popover-style="{ marginRight: '0px' }"
                  :z-index="10000"
                  :panel-pointer-guard="onTodoTagPanelPointerGuard"
                  :on-enter-before-select="onTodoTagEnterBeforeSelect"
                  @select-tag="(tagId: any) => handleTagSelected(tagId)"
                  @create-tag="(tagName: any) => handleTagCreate(tagName)"
                >
                  <template #trigger>
                    <span style="display: inline-block; width: 1px; height: 1px; pointer-events: none"></span>
                  </template>
                </TagPickerPopover>
                <span class="ellipsis" v-if="!(editingRowId === todo.id && editingField === 'title')">{{ todo.activityTitle ?? "-" }}</span>
                <LedgerEntryPopover
                  v-if="ledgerEntriesForTodo(todo).length > 0"
                  :entries="ledgerEntriesForTodo(todo)"
                  @delete="(id) => handleLedgerDelete(todo, id)"
                />
              </div>
            </td>

            <!-- 6 果果 -->
            <td
              :class="{
                'kbd-cell-active': props.navigatorActive && todo.id === selectedRowId && keyboardCellOrder[keyboardCellIndex] === 'fruit',
              }"
              class="col-fruit"
            >
              <div class="pomo-container">
                <!-- 将所有番茄钟内容包装在一个容器中 -->
                <div class="pomo-groups">
                  <template v-for="(est, index) in todo.estPomo" :key="index">
                    <div class="pomo-group">
                      <template v-for="i in est" :key="i">
                        <span
                          class="pomo-slot-dblwrap"
                          :class="{
                            'pomo-slot-void': isPomoVoid(todo, index, i),
                            'pomo-slot-kbd-active': isPomoKeyboardSlotActive(todo, index, i),
                          }"
                          v-on="pomoVoidFinger.listeners(todo, index, i)"
                          @mousedown.capture="handlePomoSlotMouseDown(todo, index, i)"
                          @dblclick.stop="(_e: any) => handlePomoDoubleClick(todo, index, i)"
                        >
                          <n-checkbox
                            :size="isMobile ? 'small' : 'medium'"
                            :class="{
                              'pomo-cherry': todo.pomoType === '🍒',
                              'pomo-grape': todo.pomoType === '🍇',
                              'pomo-tomato': todo.pomoType === '🍅',
                            }"
                            :checked="isPomoCompleted(todo, index, i)"
                            :disabled="todo.status === 'cancelled'"
                            @update:checked="(checked: any) => handlePomoCheck(todo, index, i, checked)"
                          />
                        </span>
                      </template>
                      <span class="pomo-separator" v-if="todo.estPomo && index < todo.estPomo.length - 1">|</span>
                    </div>
                  </template>
                </div>
                <!-- 作废态 -1：.pomo-slot-void 背景修改 -->
                <div v-if="todo.status !== 'done' && todo.status !== 'cancelled'" class="est-buttons">
                  <!-- 删除估计按钮  -->
                  <n-button
                    class="button-left"
                    :class="{ 'button-est-kbd-active': isPomoKeyboardEstButtonActive(todo, 'delete-est') }"
                    v-if="todo.pomoType != '🍒' && todo.estPomo && todo.estPomo.length < 4 && todo.estPomo.length > 0"
                    text
                    @click="handleDeleteEstimate(todo)"
                    title="减少预估番茄数量"
                  >
                    <template #icon>
                      <n-icon size="18" color="var(--color-background-dark)">
                        <CaretLeft12Filled />
                      </n-icon>
                    </template>
                  </n-button>

                  <!-- 新增估计按钮  -->
                  <n-button
                    class="button-right"
                    :class="{
                      'one-mode': !todo.estPomo,
                      'button-est-kbd-active': isPomoKeyboardEstButtonActive(todo, 'add-est'),
                    }"
                    v-if="(todo.estPomo && todo.pomoType != '🍒' && todo.estPomo.length < 3) || (!todo.estPomo && todo.pomoType != '🍒')"
                    text
                    type="default"
                    @click="handleAddEstimate(todo)"
                    title="增加预估番茄数量"
                  >
                    <template #icon>
                      <n-icon size="18" color="var(--color-background-dark)">
                        <CaretRight12Filled />
                      </n-icon>
                    </template>
                  </n-button>
                </div>
              </div>
            </td>

            <!-- 7 状态 -->
            <td class="status-col">
              <div class="status-cell">
                <div class="records-stat" title="能量值 | 奖赏值 | 内部打扰 | 外部打扰">
                  <span style="color: var(--color-blue)">{{ averageValue(todo.energyRecords) }}</span>

                  <span style="color: var(--color-text-secondary)">{{ averageValue(todo.rewardRecords) }}</span>
                  <span style="color: var(--color-red)">{{ countInterruptions(todo.interruptionRecords, "I") }}</span>
                  <span style="color: var(--color-text-secondary)">{{ countInterruptions(todo.interruptionRecords, "E") }}</span>
                </div>
              </div>
            </td>
          </tr>
        </template>
        <tr v-else class="empty-row">
          <td colspan="7">{{ isMobile ? "" : "暂无待办" }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <n-popover v-model:show="showPopover" trigger="manual" placement="top-end" style="width: 200px">
    <template #trigger>
      <div style="position: fixed; bottom: 20px; right: 20px; width: 1px; height: 1px"></div>
    </template>
    {{ popoverMessage }}
  </n-popover>
  <!-- 添加输入框弹窗 -->
  <n-modal
    v-model:show="showEstimateInput"
    preset="dialog"
    title="新增番茄钟估计"
    positive-text="确认"
    negative-text="取消"
    @positive-click="confirmAddEstimate"
    @negative-click="cancelAddEstimate"
    style="width: 300px"
    class="mobile-dialog-top"
  >
    <n-input-number
      :input-props="formField('day-todo-estimate')"
      v-model:value="newEstimate"
      :min="1"
      :max="5"
      placeholder="请输入估计的番茄数"
      style="width: 100%"
    />
  </n-modal>
  <!-- 排序槽位绑定 tag：单击表头「排序」打开，失去焦点自动保存 -->
  <n-modal
    v-model:show="showPriorityBindingModal"
    preset="card"
    title="排序分类绑定标签"
    class="mobile-dialog-top"
    style="width: 420px"
    :mask-closable="true"
    @update:show="
      (v) => {
        if (!v) savePriorityBinding();
      }
    "
  >
    <div class="priority-binding-list">
      <div v-for="cat in PRIORITY_CATEGORIES" :key="cat.priority" class="priority-binding-row">
        <n-checkbox
          class="priority-binding-show"
          :checked="priorityShowInRankDraft[cat.priority]"
          @update:checked="(v: boolean) => setPriorityShowInRankDraft(cat.priority, v)"
          title="是否在排序弹层中显示该 emoji"
        />
        <span class="priority-binding-emoji">{{ cat.emoji }}</span>
        <n-select
          :input-props="formField(`day-todo-priority-${cat.priority}`)"
          v-model:value="priorityBindingDraft[cat.priority]"
          :options="tagOptionsForBinding"
          placeholder="选择标签"
          clearable
          filterable
          :filter="filterTagOptionsPrefix"
          size="small"
          style="flex: 1; min-width: 120px"
          :render-label="renderTagOptionLabel"
        />
      </div>
    </div>
  </n-modal>
</template>
<script setup lang="ts">
import type { Todo } from "@/core/types/Todo";
import { normalizeTimeInput, parseTimesFromTitle, timestampToTimeString } from "@/core/utils";
import { sortTodosForDayDisplay } from "@/core/utils/sortTodosForDayDisplay";
import { formField } from "@/core/utils/formField";
import {
  PRIORITY_CATEGORIES,
  SPECIAL_PRIORITIES,
  getDefaultPriorityCategoryShowInRank,
  getEmojiForPriority,
} from "@/core/priorityCategories";
import {
  ChevronCircleRight48Regular,
  DismissCircle20Regular,
  DismissSquare20Filled,
  CaretLeft12Filled,
  CaretRight12Filled,
  Add20Regular,
  Important20Regular,
  Thinking20Regular,
  Play20Regular,
  RecordStop20Regular,
  FoodPizza20Regular,
  ArrowCircleDown20Regular,
  ArrowCircleUp20Regular,
} from "@vicons/fluent";
import { NCheckbox, NInputNumber, NPopover, NPopconfirm, NButton, NIcon, NModal, NSelect } from "naive-ui";
import { ref, computed, nextTick, reactive, watch, onBeforeUnmount } from "vue";

import { useDataStore } from "@/stores/useDataStore";
import { useSettingStore } from "@/stores/useSettingStore";
import { useTagStore } from "@/stores/useTagStore";
import { useTimerStore } from "@/stores/useTimerStore";
import { storeToRefs } from "pinia";
import { useActivityTagEditor } from "@/composables/activity/useActivityTagEditor";
import TagPickerPopover from "../TagSystem/TagPickerPopover.vue";
import LedgerEntryPopover from "@/components/Ledger/LedgerEntryPopover.vue";
import type { LedgerEntry } from "@/core/types/LedgerEntry";
import { getTitleTagPickerMode, replaceTagTriggerWithCategory } from "@/core/ledger/parseLedgerSegments";
import { TAG_IDS_HIDDEN_IN_TAG_RENDERER } from "@/core/constants";
import { isLifeRecordActivity } from "@/core/lifeRecord";
import { softDeleteLedgerEntryWithTitle } from "@/services/ledger/ledgerService";
import type { SelectOption } from "naive-ui";
import { useDevice } from "@/composables/platform/useDevice";
import { usePomoSlotVoidFingerDouble, pomoFingerVoidPathEnabled } from "@/composables/platform/usePomoSlotVoidFingerDouble";
import {
  ensureFlatRealPomo,
  getRealPomoState,
  setPomoState,
  hasAnyProgress,
  getSlotIndexForEst,
  totalSlots,
} from "@/services/timer/realPomoState";

const props = withDefaults(
  defineProps<{
    navigatorActive?: boolean;
  }>(),
  {
    navigatorActive: false,
  },
);

const dataStore = useDataStore();
const { isMobile } = useDevice();

const settingStore = useSettingStore();
const timerStore = useTimerStore();
const tagStore = useTagStore();
const { activeId, selectedRowId, selectedActivityId, selectedTaskId, selectedTask, todosForCurrentViewWithTaskRecords, ledgerList, todoById } =
  storeToRefs(dataStore);
const { allTags: allTagsFromStore } = storeToRefs(tagStore);

// 当前视图是否为今天（仅今天时已完成行才变灰）
const dateService = dataStore.dateService;
const isViewDateToday = computed(() => dateService.isViewDateToday);

const ledgerEntriesByActivityId = computed(() => {
  const map = new Map<number, LedgerEntry[]>();
  for (const entry of ledgerList.value) {
    if (entry.deleted) continue;
    const list = map.get(entry.sourceActivityId) ?? [];
    list.push(entry);
    map.set(entry.sourceActivityId, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.segmentIndex - b.segmentIndex);
  }
  return map;
});

function ledgerEntriesForTodo(todo: Todo): LedgerEntry[] {
  return ledgerEntriesByActivityId.value.get(todo.activityId) ?? [];
}

// 生活记录行不进表格，但激活表单时同步 watcher 会把 selectedRowId 指到它：表头快速录入需据此禁用
function isLifeTodo(todo: Todo): boolean {
  return isLifeRecordActivity(dataStore.activityById.get(todo.activityId));
}

function handleLedgerDelete(todo: Todo, entryId: number) {
  const currentTitle = todo.activityTitle ?? "";
  const { title } = softDeleteLedgerEntryWithTitle(ledgerList.value, entryId, currentTitle);
  emit("edit-todo-title", todo.id, title);
}

// 根据 selectedRowId 找到对应的 todo
const selectedTodo = computed(() => {
  if (!selectedRowId.value) return null;
  return todosForCurrentViewWithTaskRecords.value.find((t) => t.id === selectedRowId.value) || null;
});

// 选中行是否已有开始/结束时间（表头一键填入需二次确认以免误触覆盖）
const selectedTodoHasStartTime = computed(() => {
  const t = selectedTodo.value;
  if (!t) return false;
  return !!t.startTime;
});

// 选中行是否已有开始/结束时间（表头一键填入需二次确认以免误触覆盖）
const selectedTodoHasDoneTime = computed(() => {
  const t = selectedTodo.value;
  if (!t) return false;
  return !!t.doneTime;
});

// 选中行是否生活记录：表头快速录入（起止时间/意图填充）对其禁用
// 生活行不在 todosForCurrentViewWithTaskRecords 里，须用全量 todoById 判断
const selectedIsLife = computed(() => {
  if (!selectedRowId.value) return false;
  const t = todoById.value.get(selectedRowId.value);
  return t ? isLifeTodo(t) : false;
});

// 判断果果是否可以切换（todo 不是 done 和 cancelled 状态）
const canTogglePomoType = computed(() => {
  if (!selectedTodo.value) return false;
  return selectedTodo.value.status !== "done" && selectedTodo.value.status !== "cancelled";
});

// 获取当前选中 todo 的果果类型
const currentPomoType = computed(() => {
  return selectedTodo.value?.pomoType || "";
});

// 编辑用
const editingRowId = ref<number | null>(null);
const editingField = ref<null | "title" | "start" | "done">(null);
const editingValue = ref("");

// 添加状态来控制提示信息
const showPopover = ref(false);
const popoverMessage = ref("");

// 添加状态来控制输入框的显示
const showEstimateInput = ref(false);
const currentTodoId = ref<number | null>(null);
const newEstimate = ref<number>(1);

/** 番茄槽位单击去抖：双击会先触发两次 update:checked，取消待处理单击后再写作废态 */
type PomoPendingCheck = {
  timer: number;
  checked: boolean;
  todoId: number;
  estIndex: number;
  pomoIndex: number;
};
const pomoPendingCheckByKey = new Map<string, PomoPendingCheck>();
const POMO_CHECK_DEBOUNCE_MS = 220;
// 双触/双击作废后，checkbox 仍会晚到一次 update:checked，需在窗口内忽略以免把 -1 盖回打钩
const POMO_AFTER_DBL_SUPPRESS_CHECK_MS = POMO_CHECK_DEBOUNCE_MS + 200;
const pomoSuppressCheckAfterDblUntil = new Map<string, number>();

// Tag Editor
const tagEditor = useActivityTagEditor();
const tagSearchTermModel = computed({
  get: () => tagEditor.tagSearchTerm.value,
  set: (v: string) => {
    tagEditor.tagSearchTerm.value = v;
  },
});
const tagPickerRef = ref<InstanceType<typeof TagPickerPopover> | null>(null);
function setTagPickerRef(el: any, todoId: number) {
  if (tagEditor.popoverTargetId.value === todoId) {
    tagPickerRef.value = el as InstanceType<typeof TagPickerPopover> | null;
  }
}
// Enter 选中标签时置为 true，saveEdit 会跳过结束编辑以保持继续输入
const selectingTagViaEnter = ref(false);
// Enter 确认 rank 浮层时置为 true，避免 apply 关浮层后二次 Enter 退出 pe / 结束编辑
const selectingRankViaEnter = ref(false);
// 点击/触摸标签选择器时置为 true，避免移动端 blur 抢先触发保存导致选不中
const isPickingTagFromSelector = ref(false);
function onTodoTagPanelPointerGuard() {
  isPickingTagFromSelector.value = true;
}
function onTodoTagEnterBeforeSelect() {
  selectingTagViaEnter.value = true;
}
const titleInputRef = ref<HTMLInputElement | null>(null);
const startInputRef = ref<HTMLInputElement | null>(null);
const doneInputRef = ref<HTMLInputElement | null>(null);
// 移动端标题列：双击进入编辑，单击延迟后仅选中（与 ActivitySection 一致）
// 排序列：emoji 弹窗与绑定设置
const rankPopoverTodoId = ref<number | null>(null);
let rankPopoverTimer: number | null = null; // 自动关闭排序弹窗的定时器
const rankKeyboardOptionIndex = ref(0);
const RANK_POPOVER_AUTO_CLOSE_MS = 3000;
const POMO_SPACE_DOUBLE_MS = 280;
const showPriorityBindingModal = ref(false);
const keyboardCellOrder = ["check", "start", "done", "rank", "title", "fruit"] as const;
const keyboardCellIndex = ref<number>(keyboardCellOrder.indexOf("title"));
const pomoKeyboardModeTodoId = ref<number | null>(null);
const pomoKeyboardTargetIndex = ref(0);
const lastPomoSpaceAt = ref(0);

type PomoKeyboardTarget = { kind: "slot"; slotIndex: number } | { kind: "delete-est" } | { kind: "add-est" };

// 点击 popover 外视为放弃，关闭排序选择
function handleRankPopoverClickOutside(e: MouseEvent | TouchEvent) {
  const target = e.target as Node;
  if (target && document.body.contains(target) && !(target as Element).closest?.(".rank-emoji-options")) {
    rankPopoverTodoId.value = null;
  }
}
let rankPopoverOutsideCleanup: (() => void) | null = null;
watch(
  rankPopoverTodoId,
  (id) => {
    // 每次 id 变化都先清理自动关闭定时器
    if (rankPopoverTimer !== null) {
      clearTimeout(rankPopoverTimer);
      rankPopoverTimer = null;
    }
    if (rankPopoverOutsideCleanup) {
      rankPopoverOutsideCleanup();
      rankPopoverOutsideCleanup = null;
    }
    if (id != null) {
      nextTick(() => {
        const onDown = (e: MouseEvent | TouchEvent) => {
          handleRankPopoverClickOutside(e);
        };
        document.addEventListener("mousedown", onDown, true);
        document.addEventListener("touchstart", onDown, { capture: true, passive: true });
        rankPopoverOutsideCleanup = () => {
          document.removeEventListener("mousedown", onDown, true);
          document.removeEventListener("touchstart", onDown, { capture: true });
        };
      });
    }
  },
  { flush: "sync" },
);
onBeforeUnmount(() => {
  if (rankPopoverOutsideCleanup) rankPopoverOutsideCleanup();
  for (const [, p] of pomoPendingCheckByKey) clearTimeout(p.timer);
  pomoPendingCheckByKey.clear();
  emit("mobile-inline-edit-active", false);
});
const priorityBindingDraft = reactive<Record<number, number | null>>({});
const priorityShowInRankDraft = reactive<Record<number, boolean>>({});
const rankHeaderTitle = computed(
  () => "Emoji：" + PRIORITY_CATEGORIES.map((c) => `${c.priority}=${c.emoji}`).join(" ") + "；单击打开绑定标签",
);
const hiddenSystemTagIds = new Set(TAG_IDS_HIDDEN_IN_TAG_RENDERER);
const tagOptionsForBinding = computed<SelectOption[]>(() =>
  [...allTagsFromStore.value]
    .filter((t) => !hiddenSystemTagIds.has(t.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((t) => ({ label: t.name, value: t.id })),
);
function renderTagOptionLabel(option: SelectOption) {
  return option.label as string;
}
/** 标签下拉：不区分大小写，按名称前缀过滤 */
function filterTagOptionsPrefix(pattern: string, option: SelectOption) {
  const label = String(option.label ?? "");
  if (!pattern.trim()) return true;
  return label.toLowerCase().startsWith(pattern.toLowerCase());
}
/** 排序「排序」弹层里要展示的 emoji 槽位（受勾选设置） */
const priorityCategoriesForRankPopover = computed(() => {
  const defaults = getDefaultPriorityCategoryShowInRank();
  const saved = settingStore.settings.priorityCategoryShowInRank;
  return PRIORITY_CATEGORIES.filter((c) => {
    const v = saved[c.priority];
    return v !== undefined ? v : defaults[c.priority];
  });
});
function setPriorityShowInRankDraft(priority: number, v: boolean) {
  priorityShowInRankDraft[priority] = v;
}

// 根据设备类型格式化时间显示，移动端去掉冒号
function formatTimeForDisplay(timestamp?: number | null) {
  if (!timestamp) return "-";
  const timeString = timestampToTimeString(timestamp);
  if (isMobile.value) {
    return timeString.replace(":", "");
  }
  return timeString;
}
function openPriorityBindingModal() {
  Object.keys(priorityBindingDraft).forEach((k) => delete priorityBindingDraft[Number(k)]);
  const saved = settingStore.settings.priorityCategoryTagIds;
  Object.keys(saved).forEach((k) => {
    priorityBindingDraft[Number(k)] = saved[Number(k)];
  });
  Object.keys(priorityShowInRankDraft).forEach((k) => delete priorityShowInRankDraft[Number(k)]);
  const defShow = getDefaultPriorityCategoryShowInRank();
  const savedShow = settingStore.settings.priorityCategoryShowInRank;
  for (const c of PRIORITY_CATEGORIES) {
    const p = c.priority;
    priorityShowInRankDraft[p] = savedShow[p] !== undefined ? savedShow[p]! : defShow[p]!;
  }
  showPriorityBindingModal.value = true;
}
function savePriorityBinding() {
  const ids: Record<number, number> = {};
  Object.entries(priorityBindingDraft).forEach(([p, tagId]) => {
    if (typeof tagId === "number") ids[Number(p)] = tagId;
  });
  settingStore.settings.priorityCategoryTagIds = ids;
  settingStore.markSettingModified("priorityCategoryTagIds");
  const show: Record<number, boolean> = {};
  const defShow = getDefaultPriorityCategoryShowInRank();
  for (const c of PRIORITY_CATEGORIES) {
    const p = c.priority;
    show[p] = priorityShowInRankDraft[p] !== undefined ? priorityShowInRankDraft[p]! : defShow[p]!;
  }
  settingStore.settings.priorityCategoryShowInRank = show;
  settingStore.markSettingModified("priorityCategoryShowInRank");
}

// 定义 Emit
const emit = defineEmits<{
  (e: "suspend-todo", id: number): void;
  (e: "cancel-todo", id: number): void;
  (e: "uncancel-todo", id: number): void;
  // (e: "repeat-todo", id: number): void;
  (e: "update-todo-status", id: number, checked: boolean): void;
  (e: "batch-update-priorities", updates: Array<{ id: number; priority: number }>): void;
  (e: "update-todo-pomo", id: number, realPomo: number[]): void;
  (e: "update-todo-est", id: number, estPomo: number[]): void;
  (e: "edit-todo-title", id: number, newTitle: string): void;
  /** 标题 Enter 解析：title + 可选时间一次提交，避免多次 save */
  (e: "edit-todo-from-title", id: number, payload: { title: string; startTime?: string; doneTime?: string }): void;
  (e: "edit-todo-start", id: number, newTs: string): void;
  (e: "edit-todo-done", id: number, newTs: string): void;
  (e: "quick-add-todo"): void;
  (e: "toggle-pomo-type", id: number): void;
  /** 移动端行内编辑：供首页临时腾出任务区高度 */
  (e: "mobile-inline-edit-active", active: boolean): void;
}>();

// 移动端待办格子编辑态同步到首页，用于临时隐藏下方 Task 区
watch([editingRowId, editingField, isMobile], () => {
  const active = isMobile.value && editingRowId.value != null && editingField.value === "title";
  emit("mobile-inline-edit-active", active);
});

// 对待办事项排序（与键盘上下键共用同一套顺序；模式存全局设置）
const dayTodoSortMode = computed(() => settingStore.settings.dayTodoSortMode ?? "priority");
const dayTodoSortButtonTitle = computed(() =>
  dayTodoSortMode.value === "startTime"
    ? "当前：开始时间排序，点击改为优先级"
    : "当前：优先级排序，点击改为开始时间",
);
function toggleDayTodoSortMode() {
  settingStore.settings.dayTodoSortMode = dayTodoSortMode.value === "startTime" ? "priority" : "startTime";
}
// 生活记录行已在 store 的 todosForCurrentView* 源头滤掉
const sortedTodos = computed(() =>
  sortTodosForDayDisplay(todosForCurrentViewWithTaskRecords.value, dayTodoSortMode.value),
);

function openRankPopoverIfActive(todo: Todo) {
  handleRowClick(todo);
  if (todo.status === "done" || todo.status === "cancelled") return;
  exitPomoKeyboardMode();
  if (rankPopoverTimer !== null) {
    clearTimeout(rankPopoverTimer);
    rankPopoverTimer = null;
  }
  // 立刻打开弹窗
  rankPopoverTodoId.value = todo.id;
  rankKeyboardOptionIndex.value = 1;
  // navigator 模式下不自动关闭；鼠标点选保留原自动关闭时长
  if (!props.navigatorActive) {
    rankPopoverTimer = window.setTimeout(() => {
      // 只在当前仍然是这个 todo 时才关闭，防止误关其他项
      if (rankPopoverTodoId.value === todo.id) {
        rankPopoverTodoId.value = null;
      }
      rankPopoverTimer = null;
    }, RANK_POPOVER_AUTO_CLOSE_MS);
  }
}

/** 从 1 起第一个可用的优先级（1–21），考虑已完成锁定和其余进行中任务占用 */
function getFirstAvailablePriority(todos: Todo[], current: Todo): number {
  const locked = new Set<number>();
  const used = new Set<number>();
  todos.forEach((t) => {
    if (t.status === "done" && t.priority >= 1 && t.priority <= 21 && !SPECIAL_PRIORITIES.includes(t.priority)) {
      locked.add(t.priority);
    }
    if (
      t.status !== "done" &&
      t.status !== "cancelled" &&
      t.id !== current.id &&
      t.priority >= 1 &&
      t.priority <= 21 &&
      !SPECIAL_PRIORITIES.includes(t.priority)
    ) {
      used.add(t.priority);
    }
  });
  for (let n = 1; n <= 21; n++) {
    if (!locked.has(n) && !used.has(n)) return n;
  }
  return 1;
}

function applyFirstAvailablePriority(todo: Todo) {
  const desired = getFirstAvailablePriority(todosForCurrentViewWithTaskRecords.value, todo);
  applyPriorityAndTag(todo, desired);
}

type RankKeyboardOption = { kind: "clear" } | { kind: "firstAvailable" } | { kind: "priority"; priority: number };

const rankKeyboardOptions = computed<RankKeyboardOption[]>(() => [
  { kind: "clear" },
  { kind: "firstAvailable" },
  ...priorityCategoriesForRankPopover.value.map((cat) => ({ kind: "priority" as const, priority: cat.priority as number })),
]);

function applyRankKeyboardOption(todo: Todo): boolean {
  const options = rankKeyboardOptions.value;
  if (options.length === 0) return false;
  const index = Math.max(0, Math.min(options.length - 1, rankKeyboardOptionIndex.value));
  const option = options[index];
  if (!option) return false;
  if (option.kind === "clear") {
    applyPriorityAndTag(todo, 0);
    return true;
  }
  if (option.kind === "firstAvailable") {
    applyFirstAvailablePriority(todo);
    return true;
  }
  applyPriorityAndTag(todo, option.priority);
  return true;
}

function moveRankKeyboardOption(delta: number): boolean {
  const todo = selectedTodo.value;
  if (!todo) return false;
  if (delta === 0) {
    if (rankPopoverTodoId.value === todo.id) {
      rankPopoverTodoId.value = null;
      return true;
    }
    if (isPomoKeyboardModeActive(todo)) {
      exitPomoKeyboardMode();
      return true;
    }
    return false;
  }
  if (rankPopoverTodoId.value !== todo.id) {
    return movePomoKeyboardTarget(delta);
  }
  const options = rankKeyboardOptions.value;
  if (options.length === 0) return false;
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  if (step === 0) return false;
  let next = (rankKeyboardOptionIndex.value + step) % options.length;
  if (next < 0) next += options.length;
  rankKeyboardOptionIndex.value = next;
  return true;
}

function isPomoKeyboardModeActive(todo: Todo | null | undefined): boolean {
  if (!todo) return false;
  return pomoKeyboardModeTodoId.value === todo.id;
}

function exitPomoKeyboardMode() {
  pomoKeyboardModeTodoId.value = null;
  pomoKeyboardTargetIndex.value = 0;
}

function canShowDeleteEstimateButton(todo: Todo): boolean {
  return todo.pomoType !== "🍒" && Array.isArray(todo.estPomo) && todo.estPomo.length < 4 && todo.estPomo.length > 0;
}

function canShowAddEstimateButton(todo: Todo): boolean {
  return (Array.isArray(todo.estPomo) && todo.pomoType !== "🍒" && todo.estPomo.length < 3) || (!todo.estPomo && todo.pomoType !== "🍒");
}

function getPomoKeyboardTargets(todo: Todo): PomoKeyboardTarget[] {
  const targets: PomoKeyboardTarget[] = [];
  const slots = totalSlots(todo);
  for (let i = 0; i < slots; i += 1) {
    targets.push({ kind: "slot", slotIndex: i });
  }
  if (canShowDeleteEstimateButton(todo)) targets.push({ kind: "delete-est" });
  if (canShowAddEstimateButton(todo)) targets.push({ kind: "add-est" });
  return targets;
}

function enterPomoKeyboardMode(todo: Todo): boolean {
  const targets = getPomoKeyboardTargets(todo);
  if (targets.length === 0) return false;
  rankPopoverTodoId.value = null;
  pomoKeyboardModeTodoId.value = todo.id;
  pomoKeyboardTargetIndex.value = 0;
  return true;
}

function movePomoKeyboardTarget(delta: number): boolean {
  const todo = selectedTodo.value;
  if (!todo) return false;
  if (!isPomoKeyboardModeActive(todo)) return false;
  const targets = getPomoKeyboardTargets(todo);
  if (targets.length === 0) return false;
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  if (step === 0) return false;
  let next = (pomoKeyboardTargetIndex.value + step) % targets.length;
  if (next < 0) next += targets.length;
  pomoKeyboardTargetIndex.value = next;
  return true;
}

function getPomoSlotPosition(todo: Todo, slotIndex: number): { estIndex: number; pomoIndex: number } | null {
  if (!Array.isArray(todo.estPomo) || todo.estPomo.length === 0) return null;
  let cursor = 0;
  for (let estIndex = 0; estIndex < todo.estPomo.length; estIndex += 1) {
    const size = Number(todo.estPomo[estIndex]) || 0;
    for (let i = 1; i <= size; i += 1) {
      if (cursor === slotIndex) {
        return { estIndex, pomoIndex: i };
      }
      cursor += 1;
    }
  }
  return null;
}

function executePomoKeyboardTarget(todo: Todo): boolean {
  if (!isPomoKeyboardModeActive(todo)) return false;
  if (showEstimateInput.value) {
    confirmAddEstimate();
    return true;
  }
  const targets = getPomoKeyboardTargets(todo);
  if (targets.length === 0) return false;
  const target = targets[Math.max(0, Math.min(targets.length - 1, pomoKeyboardTargetIndex.value))];
  if (!target) return false;
  if (target.kind === "slot") {
    const pos = getPomoSlotPosition(todo, target.slotIndex);
    if (!pos) return false;
    const slot = getSlotIndexForEst(todo, pos.estIndex, pos.pomoIndex);
    const current = getRealPomoState(todo, slot);
    handlePomoCheck(todo, pos.estIndex, pos.pomoIndex, current !== 1);
    return true;
  }
  if (target.kind === "delete-est") {
    handleDeleteEstimate(todo);
    return true;
  }
  if (target.kind === "add-est") {
    handleAddEstimate(todo);
    return true;
  }
  return false;
}

function isPomoKeyboardSlotActive(todo: Todo, estIndex: number, pomoIndex: number): boolean {
  if (!props.navigatorActive) return false;
  if (todo.id !== selectedRowId.value) return false;
  if (!isPomoKeyboardModeActive(todo)) return false;
  const targets = getPomoKeyboardTargets(todo);
  const target = targets[Math.max(0, Math.min(targets.length - 1, pomoKeyboardTargetIndex.value))];
  if (!target || target.kind !== "slot") return false;
  const slot = getSlotIndexForEst(todo, estIndex, pomoIndex);
  return slot === target.slotIndex;
}

function isPomoKeyboardEstButtonActive(todo: Todo, kind: "delete-est" | "add-est"): boolean {
  if (!props.navigatorActive) return false;
  if (todo.id !== selectedRowId.value) return false;
  if (!isPomoKeyboardModeActive(todo)) return false;
  const targets = getPomoKeyboardTargets(todo);
  const target = targets[Math.max(0, Math.min(targets.length - 1, pomoKeyboardTargetIndex.value))];
  return target?.kind === kind;
}

// 排序列：选择 emoji 后写入 priority 并打上绑定的 tag
function applyPriorityAndTag(todo: Todo, desired: number) {
  rankPopoverTodoId.value = null;
  if (todo.status === "done" || todo.status === "cancelled") {
    popoverMessage.value = "当前任务已经结束！";
    showPopover.value = true;
    setTimeout(() => (showPopover.value = false), 2000);
    return;
  }
  if (todo.priority === desired) return;

  const before = new Map<number, number>();
  todosForCurrentViewWithTaskRecords.value.forEach((t) => before.set(t.id, t.priority));
  relayoutPriority(todosForCurrentViewWithTaskRecords.value, todo, desired);

  const updates: Array<{ id: number; priority: number }> = [];
  todosForCurrentViewWithTaskRecords.value.forEach((t) => {
    const oldP = before.get(t.id);
    if (oldP !== t.priority) {
      updates.push({ id: t.id, priority: t.priority });
    }
  });
  if (updates.length > 0) {
    popoverMessage.value = "优先级已更新";
    showPopover.value = true;
    setTimeout(() => (showPopover.value = false), 2000);
    emit("batch-update-priorities", updates);
  }

  const tagId = settingStore.settings.priorityCategoryTagIds[desired];
  if (tagId != null) {
    dataStore.addTagToActivity(todo.activityId, tagId);
  }
}

// 传入 current 和 desired，让排序更智能
function relayoutPriority(todos: Todo[], current: Todo, desired: number) {
  const specialPriorities = SPECIAL_PRIORITIES;

  // 如果目标是特殊值，直接设置并返回，不参与重新分配
  if (specialPriorities.includes(desired)) {
    current.priority = desired;
    return;
  }

  // 锁定已完成任务的优先级，这部分逻辑不变
  const locked = new Set<number>();
  todos.forEach((t) => {
    if (t.status === "done" && t.priority > 0 && !specialPriorities.includes(t.priority)) {
      locked.add(t.priority);
    }
  });

  // 筛选出需要重新排序的活动任务，排除特殊值
  const active = todos.filter((t) => t.status !== "done" && t.status !== "cancelled");

  // 关键修改：
  // 找出所有优先级大于 0 且不是特殊值的任务
  const positivePriorityTasks = active.filter((t) => t.priority > 0 && !specialPriorities.includes(t.priority) && t.id !== current.id);
  // 对它们进行排序
  positivePriorityTasks.sort((a, b) => a.priority - b.priority);

  // 将当前正在修改的任务插入到目标位置
  // 如果 desired 是 0 或负数，我们不把它放到排序列表中，因为它不需要参与重新编号
  if (desired > 0 && !specialPriorities.includes(desired)) {
    // 找到插入点
    const insertIndex = positivePriorityTasks.findIndex((t) => t.priority >= desired);
    if (insertIndex === -1) {
      positivePriorityTasks.push(current);
    } else {
      positivePriorityTasks.splice(insertIndex, 0, current);
    }
  }

  // 为被移动的任务重新编号，不触碰 priority <= 0 的任务和特殊值
  let next = 1;
  for (const t of positivePriorityTasks) {
    // 跳过锁定的优先级
    while (locked.has(next)) {
      next++;
    }
    // 如果任务原来的优先级和新计算出的优先级不同，则更新
    if (t.id === current.id) {
      current.priority = desired; // 直接应用期望的优先级
    } else if (t.priority !== next) {
      t.priority = next;
    }
    // 如果是当前任务，并且期望优先级大于0，则它的优先级就是 next
    // 否则，非当前任务的优先级按顺序递增
    if (t.id === current.id && desired > 0) {
      t.priority = next;
    } else if (t.id !== current.id) {
      t.priority = next;
    }

    next++;
  }

  // 如果 current 的目标是 0 或负数，直接设置即可，因为它不影响其他任务
  if (desired <= 0) {
    current.priority = desired;
  }
}
// ===================================
// 更新打钩状态
function handleCheckboxChange(id: number, checked: boolean) {
  const todo = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === id);
  if (todo) handleRowClick(todo);
  emit("update-todo-status", id, checked);
}

// 番茄估计=============================
// 双击前在 mousedown(capture) 记下槽位状态：两次 update:checked 会篡改 -1，不能仅靠 dblclick 时再读
const pomoDblclickStartByKey = new Map<string, number>();

function pomoSlotInteractionKey(todoId: number, estIndex: number, pomoIndex: number) {
  return `${todoId}|${estIndex}|${pomoIndex}`;
}

function handlePomoSlotMouseDown(todo: Todo, estIndex: number, pomoIndex: number) {
  if (todo.status === "cancelled") return;
  const slotIndex = getSlotIndexForEst(todo, estIndex, pomoIndex);
  const st = getRealPomoState(todo, slotIndex);
  pomoDblclickStartByKey.set(pomoSlotInteractionKey(todo.id, estIndex, pomoIndex), st);
}

// 检查番茄钟是否完成（新扁平版：使用 slotIndex 查 getRealPomoState === 1）
function isPomoCompleted(todo: Todo, estIndex: number, pomoIndex: number): boolean {
  const slotIndex = getSlotIndexForEst(todo, estIndex, pomoIndex);
  return getRealPomoState(todo, slotIndex) === 1;
}

function isPomoVoid(todo: Todo, estIndex: number, pomoIndex: number): boolean {
  const slotIndex = getSlotIndexForEst(todo, estIndex, pomoIndex);
  return getRealPomoState(todo, slotIndex) === -1;
}

function clearPomoPendingCheckForKey(key: string) {
  const p = pomoPendingCheckByKey.get(key);
  if (p) {
    clearTimeout(p.timer);
    pomoPendingCheckByKey.delete(key);
  }
}

// 处理番茄钟勾选：延迟提交，双击时由 handlePomoDoubleClick 清掉待处理，避免误触数据层
function handlePomoCheck(todo: Todo, estIndex: number, pomoIndex: number, checked: boolean) {
  const key = pomoSlotInteractionKey(todo.id, estIndex, pomoIndex);
  const suppressUntil = pomoSuppressCheckAfterDblUntil.get(key);
  if (suppressUntil != null) {
    if (Date.now() < suppressUntil) return;
    pomoSuppressCheckAfterDblUntil.delete(key);
  }

  clearPomoPendingCheckForKey(key);

  const timer = window.setTimeout(() => {
    pomoPendingCheckByKey.delete(key);
    const fresh = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === todo.id);
    if (!fresh) return;
    const slotIndex = getSlotIndexForEst(fresh, estIndex, pomoIndex);
    const newRealPomo = setPomoState(fresh, slotIndex, checked ? 1 : 0);

    emit("update-todo-pomo", todo.id, newRealPomo);
  }, POMO_CHECK_DEBOUNCE_MS);

  pomoPendingCheckByKey.set(key, { timer, checked, todoId: todo.id, estIndex, pomoIndex });
}

// 双击处理作废状态（-1 罐头）；目标态由 mousedown 时状态决定，避免两次 click 把 -1 洗成 0 后误判为「从 0 双击」
function handlePomoDoubleClick(todo: Todo, estIndex: number, pomoIndex: number) {
  const todoId = todo.id;
  const key = pomoSlotInteractionKey(todoId, estIndex, pomoIndex);
  clearPomoPendingCheckForKey(key);
  pomoSuppressCheckAfterDblUntil.set(key, Date.now() + POMO_AFTER_DBL_SUPPRESS_CHECK_MS);

  const gestureStart = pomoDblclickStartByKey.has(key)
    ? pomoDblclickStartByKey.get(key)!
    : getRealPomoState(todo, getSlotIndexForEst(todo, estIndex, pomoIndex));
  pomoDblclickStartByKey.delete(key);

  const targetState: 0 | 1 | -1 = gestureStart === -1 ? 0 : -1;

  nextTick(() => {
    const fresh = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === todoId);
    if (!fresh) return;
    const slotIndex = getSlotIndexForEst(fresh, estIndex, pomoIndex);
    const newRealPomo = setPomoState(fresh, slotIndex, targetState);

    emit("update-todo-pomo", todoId, newRealPomo);
  });
}

// 手指双触作废：逻辑集中在 usePomoSlotVoidFingerDouble（Touch+Pointer 去重、capture、coarse 指针）
const pomoVoidFinger = usePomoSlotVoidFingerDouble({
  isEnabled: () => pomoFingerVoidPathEnabled(isMobile.value),
  makeKey: pomoSlotInteractionKey,
  onRecordGestureStart(todoId, estIndex, pomoIndex) {
    const t = todosForCurrentViewWithTaskRecords.value.find((x) => x.id === todoId);
    if (t) handlePomoSlotMouseDown(t, estIndex, pomoIndex);
  },
  onDoubleByKey(key: string) {
    const parts = key.split("|");
    if (parts.length !== 3) return;
    const todoId = Number(parts[0]);
    const estIndex = Number(parts[1]);
    const pomoIndex = Number(parts[2]);
    if (!Number.isFinite(todoId) || !Number.isFinite(estIndex) || !Number.isFinite(pomoIndex)) return;
    const t = todosForCurrentViewWithTaskRecords.value.find((x) => x.id === todoId);
    if (t) handlePomoDoubleClick(t, estIndex, pomoIndex);
  },
});

// 处理新增估计（最小改动：新增段时 realPomo 末尾补0）
function handleAddEstimate(todo: Todo) {
  currentTodoId.value = todo.id;
  newEstimate.value = 1;
  showEstimateInput.value = true;
}

// 确认添加新的估计
function confirmAddEstimate() {
  if (!currentTodoId.value) return;

  const todo = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === currentTodoId.value);
  if (!todo) return;

  // 确保 estPomo 数组存在
  if (!todo.estPomo) todo.estPomo = [];

  // 必须先展平再 push：push 后会出现 realLen===estLen<totalSlots，ensureFlatRealPomo 会误判为 legacy，把扁平 [1,1] 当成两段完成数展开，勾选被洗乱
  const flatBefore = ensureFlatRealPomo(todo);
  todo.estPomo.push(newEstimate.value);

  const slots = totalSlots(todo);
  const currentFlat = [...flatBefore];
  if (currentFlat.length > slots) {
    currentFlat.length = slots;
  } else {
    while (currentFlat.length < slots) currentFlat.push(0);
  }

  // 通知父组件更新（est 和 real 同时更新以保持一致）
  emit("update-todo-est", todo.id, todo.estPomo);
  emit("update-todo-pomo", todo.id, currentFlat);

  // 重置状态并关闭对话框
  showEstimateInput.value = false;
  currentTodoId.value = null;
  newEstimate.value = 1; // 重置为默认值
}

// 取消添加
function cancelAddEstimate() {
  showEstimateInput.value = false;
  currentTodoId.value = null;
  newEstimate.value = 1; // 重置为默认值
}

// 删除估计（最小改动：使用 ensureFlatRealPomo 检查最后一段是否有非0状态）
function handleDeleteEstimate(todo: Todo) {
  if (!todo.estPomo || todo.estPomo.length === 0) {
    popoverMessage.value = "没啦，别删了~";
    showPopover.value = true;
    setTimeout(() => (showPopover.value = false), 2000);
    return;
  }

  const delIdx = todo.estPomo.length - 1;
  const flat = ensureFlatRealPomo(todo);
  const startSlot = getSlotIndexForEst(todo, delIdx, 1); // 该段起始 slot
  const segLength = typeof todo.estPomo[delIdx] === "number" ? todo.estPomo[delIdx]! : 0;
  const segSlice = flat.slice(startSlot, startSlot + segLength);
  const hasProgressInSeg = segSlice.some((v) => v !== 0); // 1 or -1 都算有进度

  if (hasProgressInSeg) {
    popoverMessage.value = "该段已有完成或作废，不可删除~";
    showPopover.value = true;
    setTimeout(() => (showPopover.value = false), 2000);
    return;
  }

  // 可以删：弹出 estPomo 最后一段，realPomo 尾部对应槽位也截断（写路径确保扁平）
  todo.estPomo.pop();
  const newReal = flat.slice(0, startSlot);
  emit("update-todo-est", todo.id, todo.estPomo);
  emit("update-todo-pomo", todo.id, newReal); // 同时更新 realPomo 长度
  if (isPomoKeyboardModeActive(todo)) {
    const targets = getPomoKeyboardTargets(todo);
    if (targets.length === 0) {
      exitPomoKeyboardMode();
    } else if (pomoKeyboardTargetIndex.value > targets.length - 1) {
      pomoKeyboardTargetIndex.value = targets.length - 1;
    }
  }
}

// 修改点击行处理函数
function handleRowClick(todo: Todo) {
  if (pomoKeyboardModeTodoId.value !== null && pomoKeyboardModeTodoId.value !== todo.id) {
    exitPomoKeyboardMode();
  }
  // 切换到其它行时先保存并退出当前编辑
  if (editingRowId.value !== null && editingRowId.value !== todo.id) {
    selectingTagViaEnter.value = false; // 避免 saveEdit 提前 return 导致仍停留在编辑态
    const prev = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === editingRowId.value);
    if (prev) saveEdit(prev);
    else cancelEdit();
  }
  // 取消激活活动
  // if (todo.status !== "done" && todo.status !== "cancelled") {
  //   activeId.value = todo.activityId;
  // } else {
  //   activeId.value = undefined;
  // }
  activeId.value = undefined;
  selectedRowId.value = todo.id;
  selectedActivityId.value = todo.activityId;
  selectedTaskId.value = todo.taskId ?? null;
}

// 快速新增待办
function handleQuickAddTodo() {
  emit("quick-add-todo");
}

// 编辑相关函数
function startEditing(todoId: number, field: "title" | "start" | "done") {
  const todo = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === todoId);
  if (!todo) return;
  // 与点击行一致：开始/结束等子格 @click.stop 不冒泡到 tr，在此补选行
  handleRowClick(todo);
  editingRowId.value = todoId;
  editingField.value = field;

  // 单击编辑：只带出原值，不自动填充当前时间
  editingValue.value =
    field === "title"
      ? todo.activityTitle || ""
      : field === "start"
        ? todo.startTime
          ? timestampToTimeString(todo.startTime)
          : ""
        : field === "done"
          ? todo.doneTime
            ? timestampToTimeString(todo.doneTime)
            : ""
          : "";

  // 单击后激活光标：用 ref 聚焦，与 col-intent 一致；v-if 挂载后再等一帧
  nextTick(() => {
    nextTick(() => {
      if (field === "title") titleInputRef.value?.focus();
      else if (field === "start") startInputRef.value?.focus();
      else if (field === "done") doneInputRef.value?.focus();
    });
  });
}

// 表头点击「开始」：给选中行填入当前时间（HH:mm）
function handleFillCurrentTimeStart() {
  if (!selectedRowId.value || selectedIsLife.value) return;
  const now = new Date();
  const ts = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
  emit("edit-todo-start", selectedRowId.value, ts);

  const todo = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === selectedRowId.value);
  if (!todo) return;

  tryInstantStartPomodoro(todo);

  // 将当前选中待办的意图同步到任务备注
  const taskId = selectedTaskId.value;
  if (taskId == null) return;
  const titleForHeader = (todo.activityTitle ?? "").trim();
  const originalDescription = selectedTask.value?.description ?? "";
  let newDescription = originalDescription;
  const trimmed = originalDescription.trim();
  if (!trimmed || trimmed === "#") {
    // 如果任务描述为空或只有一个 #，写入「# 标题\n」
    newDescription = titleForHeader ? `# ${titleForHeader}\n` : originalDescription;
  } else if (titleForHeader) {
    // 如果已有内容，只替换第一个换行前的内容
    const firstNewlineIndex = originalDescription.indexOf("\n");
    const rest = firstNewlineIndex !== -1 ? originalDescription.slice(firstNewlineIndex) : "\n";
    newDescription = `# ${titleForHeader}${rest}`;
  }
  dataStore.updateTaskById(taskId, {
    description: newDescription,
  });
}

type InstantPomoStep = {
  type: "work" | "break";
  duration: number;
};

function isInstantStartWindow(todo: Todo): boolean {
  const todoTimestamp = Number(todo.id);
  if (!Number.isFinite(todoTimestamp)) return false;
  return Math.abs(Date.now() - todoTimestamp) < 60_000;
}

function getInstantWorkCount(todo: Todo): number {
  // 樱桃：固定 15/15/15/15（2 work + 2 break），不依赖 estPomo
  if (todo.pomoType === "🍒") return 2;
  if (!Array.isArray(todo.estPomo) || todo.estPomo.length === 0) return 0;
  const firstGroup = Number(todo.estPomo[0]);
  if (!Number.isFinite(firstGroup)) return 0;
  return Math.max(0, Math.floor(firstGroup));
}

function pickBreakDurationForSequence(baseMinutes: number): number {
  const valid = [1, 2, 5, 10, 15, 30, 60];
  let closest = valid[0];
  for (const candidate of valid) {
    if (Math.abs(candidate - baseMinutes) < Math.abs(closest - baseMinutes)) {
      closest = candidate;
    }
  }
  return closest;
}

function buildInstantSteps(todo: Todo, workCount: number): InstantPomoStep[] {
  const isCherry = todo.pomoType === "🍒";
  const workDuration = isCherry ? 15 : settingStore.settings.durations.workDuration;
  const breakDuration = isCherry ? 15 : pickBreakDurationForSequence(settingStore.settings.durations.breakDuration);

  const steps: InstantPomoStep[] = [];
  for (let i = 0; i < workCount; i++) {
    steps.push({ type: "work", duration: workDuration });
    // 樱桃模式：每个 work 后都接一个 break；普通模式：最后一个 work 后不接 break
    if (isCherry || i < workCount - 1) {
      steps.push({ type: "break", duration: breakDuration });
    }
  }
  return steps;
}

function buildSequenceSnapshot(steps: InstantPomoStep[]): string {
  const defaultWork = settingStore.settings.durations.workDuration;
  // 与番茄序列输入框一致：用 🍅 / 🍅N，避免写入 wN 再被规范化成满屏数字
  const body = steps
    .map((step) => {
      if (step.type === "work") {
        return step.duration === defaultWork ? "🍅" : `🍅${step.duration}`;
      }
      return step.duration.toString().padStart(2, "0");
    })
    .join("+");
  return `>>>>${body}`;
}

function startInstantSequence(steps: InstantPomoStep[], sequenceInput: string) {
  if (steps.length === 0) return;
  settingStore.settings.showPomodoro = true;
  settingStore.settings.isCompactMode = false;
  timerStore.forceShowPomoSeq = true;
  settingStore.settings.pomoSequenceInput = sequenceInput;
  timerStore.sequenceInputSnapshot = sequenceInput;
  timerStore.sequenceStepIndex = 0;

  const runStep = (stepIndex: number) => {
    if (stepIndex >= steps.length) {
      timerStore.registerSequenceContinuation(null);
      // 与 PomodoroSequence.stopPomodoro(false) 一致：序列自然结束须 reset，否则会卡在 00:00
      timerStore.resetTimer();
      return;
    }

    timerStore.sequenceStepIndex = stepIndex;
    const step = steps[stepIndex];
    const onFinish = () => {
      if (timerStore.pomodoroState === "idle") return;
      runStep(stepIndex + 1);
    };

    if (step.type === "work") {
      timerStore.startWorking(step.duration, onFinish);
    } else {
      timerStore.startBreak(step.duration, onFinish);
    }
  };

  timerStore.registerSequenceContinuation(() => {
    const next = Math.min(timerStore.sequenceStepIndex + 1, steps.length);
    runStep(next);
  });
  runStep(0);
}

function tryInstantStartPomodoro(todo: Todo) {
  if (timerStore.isActive) return;
  if (!isInstantStartWindow(todo)) return;
  const workCount = getInstantWorkCount(todo);
  if (workCount <= 0) return;

  const steps = buildInstantSteps(todo, workCount);
  if (steps.length === 0) return;

  settingStore.settings.showPomodoro = true;
  if (workCount > 1) {
    settingStore.settings.isCompactMode = false;
    timerStore.forceShowPomoSeq = true;
  }
  if (timerStore.isActive) {
    timerStore.resetTimer();
  }

  if (workCount === 1) {
    timerStore.registerSequenceContinuation(null);
    timerStore.sequenceInputSnapshot = "";
    timerStore.sequenceStepIndex = 0;
    timerStore.startWorking(steps[0].duration);
    return;
  }

  const sequenceInput = buildSequenceSnapshot(steps);
  startInstantSequence(steps, sequenceInput);
}

// 表头点击「结束」：给选中行填入当前时间（HH:mm）
function handleFillCurrentTimeEnd() {
  if (!selectedRowId.value || selectedIsLife.value) return;
  const now = new Date();
  const ts = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
  emit("edit-todo-done", selectedRowId.value, ts);
}

// 将当前选中待办的意图同步到任务备注
function handleFillCurrentTitle() {
  if (!selectedRowId.value || selectedIsLife.value) return;
  const todo = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === selectedRowId.value);
  if (!todo) return;
  const taskId = selectedTaskId.value;
  if (taskId == null) return;
  const titleForHeader = (todo.activityTitle ?? "").trim();
  const originalDescription = selectedTask.value?.description ?? "";
  let newDescription = originalDescription;
  const trimmed = originalDescription.trim();
  if (!trimmed || trimmed === "#") {
    // 如果任务描述为空或只有一个 #，写入「# 标题\n」
    newDescription = titleForHeader ? `# ${titleForHeader}\n` : originalDescription;
  } else if (titleForHeader) {
    // 如果已有内容，只替换第一个换行前的内容
    const firstNewlineIndex = originalDescription.indexOf("\n");
    const rest = firstNewlineIndex !== -1 ? originalDescription.slice(firstNewlineIndex) : "\n";
    newDescription = `# ${titleForHeader}${rest}`;
  }
  dataStore.updateTaskById(taskId, {
    description: newDescription,
  });
}

// 表头按钮：对当前选中行执行撤销任务（退回活动清单）
function handleSuspendSelectedTodo() {
  if (
    !selectedTodo.value ||
    selectedTodo.value.status === "done" ||
    selectedTodo.value.status === "cancelled" ||
    hasAnyProgress(selectedTodo.value) // 新逻辑：有任意进度（1或-1）视为已开始，不能 suspend
  )
    return;
  emit("suspend-todo", selectedTodo.value.id);
}

// 表头按钮：对当前选中行执行取消任务（不退回活动清单）
function handleCancelSelectedTodo() {
  if (
    !selectedTodo.value ||
    selectedTodo.value.status === "done" ||
    selectedTodo.value.status === "cancelled" ||
    hasAnyProgress(selectedTodo.value) // 新逻辑：有任意进度视为已开始，不能 cancel
  )
    return;
  emit("cancel-todo", selectedTodo.value.id);
}

// 注意这里是 timestring 不是timestamp，是在Home用currentViewdate进行的转化
function saveEdit(todo: Todo) {
  if (!editingRowId.value) return;
  // rank 浮层 Enter 确认后 popover 已关，keyup 不应结束编辑
  if (selectingRankViaEnter.value) {
    selectingRankViaEnter.value = false;
    return;
  }
  if (rankPopoverTodoId.value === todo.id) return;
  // Enter 选中标签后 keyup.enter 仍会触发 saveEdit，此时不结束编辑以便继续输入
  if (selectingTagViaEnter.value) {
    selectingTagViaEnter.value = false;
    return;
  }

  // 如果输入框中有 # 开头的文本，清理并关闭 popover
  if ((editingValue.value.includes("#") || editingValue.value.includes("@")) && tagEditor.popoverTargetId.value) {
    editingValue.value = tagEditor.clearTagTriggerText(editingValue.value);
    tagEditor.closePopover();
  }

  if (editingField.value === "title") {
    const parsed = parseTimesFromTitle(editingValue.value);
    // 解析出时间后必须写回截断后的 title（可为空），避免时间 token 留在标题里再次被解析
    if (parsed.startTime || parsed.doneTime || parsed.title.trim()) {
      emit("edit-todo-from-title", todo.id, {
        title: parsed.title.trim(),
        ...(parsed.startTime ? { startTime: parsed.startTime } : {}),
        ...(parsed.doneTime ? { doneTime: parsed.doneTime } : {}),
      });
    }
  }

  if (editingField.value === "start") {
    const normalized = normalizeTimeInput(editingValue.value);
    if (normalized && normalized !== "") {
      emit("edit-todo-start", todo.id, normalized);
    }
  }

  if (editingField.value === "done") {
    const normalized = normalizeTimeInput(editingValue.value);
    if (normalized === "") {
      emit("edit-todo-done", todo.id, "");
    } else if (typeof normalized === "string") {
      emit("edit-todo-done", todo.id, normalized);
    }
  }
  cancelEdit();
}

function cancelEdit() {
  // 如果输入框中有 # 开头的文本，清理并关闭 popover
  if ((editingValue.value.includes("#") || editingValue.value.includes("@")) && tagEditor.popoverTargetId.value) {
    editingValue.value = tagEditor.clearTagTriggerText(editingValue.value);
    tagEditor.closePopover();
  }
  editingRowId.value = null;
  editingField.value = null;
  editingValue.value = "";
}

function handleTitleBlur(todo: Todo) {
  if (isPickingTagFromSelector.value) {
    isPickingTagFromSelector.value = false;
    nextTick(() => titleInputRef.value?.focus());
    return;
  }
  saveEdit(todo);
}

// 撤销取消
function handleUncancelTodo(id: number) {
  emit("uncancel-todo", id);
}

// 取消repeat功能简化页面，Activity部分可以完成同样功能
// function handleRepeatTodo(id: number) {
//   emit("repeat-todo", id);
// }

// 1) 计算平均值（适用于 EnergyRecord[] 或 RewardRecord[]）
// 空、null、undefined 或 [] 返回 null
function averageValue<T extends { value: number }>(records: T[] | null | undefined): number | string {
  if (!Array.isArray(records) || records.length === 0) return "-";
  let sum = 0,
    count = 0;
  for (const r of records) {
    const v = r?.value;
    if (typeof v === "number" && Number.isFinite(v)) {
      sum += v;
      count++;
    }
  }
  const average = Math.round(sum / count);
  return count === 0 ? "-" : average === 10 ? "x" : average;
}

// 2) 统计中断类型数量（"E" 或 "I"）
// 空、null、undefined 或 [] 返回 null
function countInterruptions(records: { interruptionType: "E" | "I" }[] | null | undefined, type: "E" | "I"): number | string {
  if (!Array.isArray(records) || records.length === 0) return "-";
  let count = 0;
  for (const r of records) if (r?.interruptionType === type) count++;
  return count === 0 ? "-" : count > 10 ? "X" : count;
}

// Tag 相关函数
function handleTitleInput(todo: Todo) {
  tagEditor.handleContentInput(todo.id, editingValue.value);
}

function isTagPickerKeyboardActive(todo: Todo): boolean {
  const popoverOpened = tagEditor.popoverTargetId.value !== null;
  const popoverMatchCurrentTodo = tagEditor.popoverTargetId.value === todo.id;
  const hasTriggerAtTail = /[#@][\p{L}\p{N}_]*$/u.test(editingValue.value);
  return popoverOpened || popoverMatchCurrentTodo || hasTriggerAtTail;
}

function handleInputKeydown(event: KeyboardEvent, todo: Todo) {
  // 输入法组字中：Enter/Esc 交给 IME，勿保存（否则需再按一次才确认）
  if ((event.key === "Enter" || event.key === "Escape") && (event.isComposing || event.keyCode === 229)) {
    return;
  }

  const isTagKey = event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === "Escape";
  const hasTriggerAtTail = /[#@][\p{L}\p{N}_]*$/u.test(editingValue.value);

  // 处于 tag 输入态时，确保 popover 目标绑定到当前 todo
  if (hasTriggerAtTail && tagEditor.popoverTargetId.value !== todo.id) {
    tagEditor.popoverTargetId.value = todo.id;
  }

  if (isTagKey && isTagPickerKeyboardActive(todo) && tagPickerRef.value) {
    if (event.key === "Enter") selectingTagViaEnter.value = true;
    // 交给选择器处理，避免输入框原生行为（光标移动/提交）抢占
    event.preventDefault();
    event.stopPropagation();
    tagPickerRef.value.handleHostKeydown(event);
    // title 仅 keydown 保存，无 keyup 消费该标志；不清理会吞掉下一次「退出编辑」的 Enter
    if (event.key === "Enter") selectingTagViaEnter.value = false;
    return;
  }

  // 用 keydown 保存：避免「全局 Enter 打开编辑 → focus → 同一次 keyup.enter 立刻保存」闪退
  if (event.key === "Enter") {
    event.preventDefault();
    saveEdit(todo);
    return;
  }

  // 特殊处理：# 键自动打开 popover
  if ((event.key === "#" || event.key === "@") && !tagEditor.popoverTargetId.value) {
    tagEditor.popoverTargetId.value = todo.id;
  }
}

function handleTagSelected(tagId: number) {
  if (!tagEditor.popoverTargetId.value) return;
  const todo = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === tagEditor.popoverTargetId.value);
  if (!todo) return;

  if (getTitleTagPickerMode(editingValue.value) === "ledgerText") {
    const name = tagStore.getTag(tagId)?.name ?? String(tagId);
    editingValue.value = replaceTagTriggerWithCategory(editingValue.value, name);
    tagEditor.closePopover();
  } else {
    editingValue.value = tagEditor.selectTagFromPopover(todo.activityId, tagId, editingValue.value);
  }
  selectingTagViaEnter.value = false;
  isPickingTagFromSelector.value = false;
  nextTick(() => titleInputRef.value?.focus());
}

function handleTagCreate(tagName: string) {
  if (!tagEditor.popoverTargetId.value) return;
  const todo = todosForCurrentViewWithTaskRecords.value.find((t) => t.id === tagEditor.popoverTargetId.value);
  if (!todo) return;

  if (getTitleTagPickerMode(editingValue.value) === "ledgerText") {
    editingValue.value = replaceTagTriggerWithCategory(editingValue.value, tagName);
    tagEditor.closePopover();
  } else {
    editingValue.value = tagEditor.createTagFromPopover(todo.activityId, tagName, editingValue.value);
  }
  selectingTagViaEnter.value = false;
  isPickingTagFromSelector.value = false;
  nextTick(() => titleInputRef.value?.focus());
}

function handleTogglePomoType() {
  if (selectedRowId.value) {
    emit("toggle-pomo-type", selectedRowId.value);
  }
}

function moveKeyboardCell(delta: 1 | -1): boolean {
  if (!selectedTodo.value) return false;
  if (pomoKeyboardModeTodoId.value !== null) {
    exitPomoKeyboardMode();
  }
  let next = keyboardCellIndex.value + delta;
  if (next < 0) next = keyboardCellOrder.length - 1;
  if (next >= keyboardCellOrder.length) next = 0;
  keyboardCellIndex.value = next;
  return true;
}

function activateKeyboardCell(): boolean {
  const todo = selectedTodo.value;
  if (!todo) return false;
  const cell = keyboardCellOrder[keyboardCellIndex.value];
  if (!cell) return false;
  if (cell === "check") {
    if (todo.status === "cancelled") {
      handleUncancelTodo(todo.id);
      return true;
    }
    handleCheckboxChange(todo.id, todo.status !== "done");
    return true;
  }
  if (cell === "start" || cell === "done" || cell === "title") {
    startEditing(todo.id, cell);
    return true;
  }
  if (cell === "rank") {
    exitPomoKeyboardMode();
    openRankPopoverIfActive(todo);
    return true;
  }
  if (cell === "fruit") {
    if (!canTogglePomoType.value) return false;
    const now = Date.now();
    const isDoubleSpace = now - lastPomoSpaceAt.value <= POMO_SPACE_DOUBLE_MS;
    lastPomoSpaceAt.value = now;
    if (isDoubleSpace) {
      exitPomoKeyboardMode();
      handleTogglePomoType();
      return true;
    }
    if (!isPomoKeyboardModeActive(todo)) {
      return enterPomoKeyboardMode(todo);
    }
    return executePomoKeyboardTarget(todo);
  }
  return false;
}

/** 全局 Space：未进 navigator 时仅切换当前选中行的勾选状态 */
function toggleCheckForSelectedRow(): boolean {
  const todo = selectedTodo.value;
  if (!todo) return false;
  if (todo.status === "cancelled") {
    handleUncancelTodo(todo.id);
    return true;
  }
  handleCheckboxChange(todo.id, todo.status !== "done");
  return true;
}

function confirmKeyboardAction(): boolean {
  const todo = selectedTodo.value;
  if (!todo) return false;
  // hotkeys 可能对同一 Enter 触发两次；第二次 popover 已关，仍视为已处理
  if (selectingRankViaEnter.value) return true;
  if (showEstimateInput.value) {
    confirmAddEstimate();
    return true;
  }
  if (isPomoKeyboardModeActive(todo)) {
    return executePomoKeyboardTarget(todo);
  }
  if (rankPopoverTodoId.value === todo.id) {
    selectingRankViaEnter.value = true;
    applyRankKeyboardOption(todo);
    void nextTick(() => {
      selectingRankViaEnter.value = false;
    });
    return true;
  }
  if (editingRowId.value === todo.id && editingField.value) {
    saveEdit(todo);
    return true;
  }
  return false;
}

function startKeyboardEdit(field: "title" | "start" | "done"): boolean {
  const todo = selectedTodo.value;
  if (!todo) return false;
  startEditing(todo.id, field);
  keyboardCellIndex.value = keyboardCellOrder.indexOf(field);
  return true;
}

defineExpose({
  startKeyboardEdit,
  moveKeyboardCell,
  activateKeyboardCell,
  confirmKeyboardAction,
  moveRankKeyboardOption,
  toggleCheckForSelectedRow,
  exitPomoKeyboardMode,
  isPomoKeyboardModeActive,
  isPomoKeyboardSlotActive,
  isPomoKeyboardEstButtonActive,
});
</script>

<style scoped>
/* 表格容器样式，占满页面 */
.table-container {
  width: 100%;
  overflow-x: auto;
  position: relative;
}

.kbd-cell-active {
  box-shadow: inset 0 0 0 1px var(--color-background-dark);
  background-color: var(--color-blue-light-transparent);
}

/* 表格占满宽度 */
.full-width-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

col.col-check {
  width: 22px;
}

col.col-start {
  width: 46px;
}

col.col-end {
  width: 46px;
}

col.col-rank {
  width: 30px;
}

td.col-rank-disabled {
  cursor: not-allowed;
}

col.col-intent {
  width: 55%;
  min-width: 0px;
}

col.col-fruit {
  width: 45%;
  min-width: 0px;
}

col.col-status {
  width: 60px;
}

@media (max-width: 430px) {
  thead th {
    border-bottom: 0px solid var(--color-background-dark) !important;
  }

  tbody td {
    border-bottom: 0px !important;
  }
  tr:hover {
    background-color: inherit !important;
  }
  col.col-check {
    width: 20px;
  }

  col.col-start {
    width: 32px;
    font-family: Consolas, "Courier New", Courier, monospace;
  }

  col.col-end {
    width: 32px;
    font-family: Consolas, "Courier New", Courier, monospace;
  }

  col.col-rank {
    width: 26px;
  }

  col.col-status {
    width: 33px;
  }

  td.col-intent {
    text-overflow: clip !important;
  }

  td.col-intent .title-cell-inner .ellipsis {
    font-size: 12px;
    line-height: 1.3;
  }

  td.col-start,
  td.col-end,
  .time-input {
    font-size: 12px;
    text-overflow: clip;
  }

  /* 移动端聚焦输入时，避免浏览器自动缩放造成表格行高抖动 */
  input.title-input {
    font-size: 14px !important;
    height: 18px;
  }

  col.col-intent {
    width: 61%;
    min-width: 0px;
  }

  col.col-fruit {
    width: 39%;
    min-width: 0px;
  }

  .cancel-icon {
    width: 14px !important;
    height: 14px !important;
  }

  .records-stat {
    gap: 1px !important;
  }
}

td.col-start,
td.col-end {
  font-family: Consolas, "Courier New", Courier, monospace;
}
/* 表头样式 */
thead th {
  padding: 2px;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  height: 20px;
  font-weight: 500;
  border-bottom: 1px solid var(--color-background-dark);
  color: var(--color-text-primary);
  background-color: var(--color-background) !important;
  line-height: 1.3;
  box-sizing: border-box;
}

/* 状态列表头不放省略号，保证排序/取消/退回按钮完整显示且居中 */
th.col-status {
  overflow: visible;
  text-overflow: clip;
}
.col-status-header-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0;
  width: 100%;
}
.col-status-header-actions .sort-button,
.col-status-header-actions .cancel-button,
.col-status-header-actions .suspend-button {
  flex-shrink: 0;
}

/* 开始/结束表头可点击，悬停为手型 */
th.col-start,
th.col-end {
  cursor: pointer;
}

th.col-start .header-time-pop-wrap,
th.col-end .header-time-pop-wrap,
th.col-start .header-time-trigger,
th.col-end .header-time-trigger {
  display: inline-flex;
  align-items: center;
  cursor: inherit;
}

/* 果果列及开始/结束列禁用状态 */
th.col-fruit.disabled-toggle,
th.col-start.disabled-toggle,
th.col-end.disabled-toggle {
  cursor: not-allowed;
}

.add-todo-button {
  cursor: pointer;
  transform: translate(0px, 4px);
}

.header-icon {
  transform: translateY(3px);
}
/* 行样式 */
/* 隔行变色 */
tr:nth-child(even) {
  background-color: var(--color-background-light-transparent);
}

@media (min-width: 650px) {
  /* hover 高亮（不加 !important，便于被 selected/active 覆盖） */
  tr:hover {
    background-color: var(--color-cyan-light-transparent);
  }
}

/* 激活行样式（覆盖一切） */
tr.active-row {
  background-color: var(--color-red-light-transparent) !important;
}

/* 选中行样式（覆盖一切） */
tr.selected-row {
  background-color: var(--planner-selected-row-bg, var(--color-yellow-transparent)) !important;
}

/* 当同时 active + selected 时，明确以 selected 的颜色为准（可留可删） */
tr.active-row.selected-row {
  background-color: var(--planner-selected-row-bg, var(--color-yellow-transparent)) !important;
}

/* 统一过渡效果 */
tr,
tr:hover,
tr.active-row,
tr.selected-row {
  transition: background-color 0.2s ease;
}

/* 行状态样式 */
tr.done-row {
  color: var(--color-text-secondary);
}

tr.cancel-row {
  color: var(--color-text-secondary);
}

tr.empty-row {
  height: 90px;
  text-align: center;
  color: var(--color-text-secondary);
  width: 100%;
}

/* 表格内容样式 */
tbody td {
  box-sizing: border-box;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  height: 28px;
  line-height: 18px;
  padding: 2px 0px;
}

td:first-child,
td:nth-child(2),
td:nth-child(3),
td:nth-child(4) {
  text-align: center;
}

td:nth-child(7) {
  min-height: 25px;
  height: 25px;
}

th.status-col,
td.status-col {
  white-space: nowrap;
  text-align: right;
  min-width: 0;
}

/* 允许描述列显示省略号 */
td.col-intent .ellipsis {
  display: block;
  width: 100%;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.start-input,
.done-input {
  width: 32px !important;
  max-width: 32px !important;
  min-width: 0 !important;
  box-sizing: border-box;
  padding: 0px 0px;
  font-size: inherit;
}

td.col-fruit,
td.col-intent {
  padding-left: 2px;
}
.priority-badge {
  display: inline-flex;
  align-items: center !important;
  justify-content: center !important;
  line-height: 1;
  width: 15px;
  height: 15px;
  position: relative;
  border-radius: 50%;
  font-size: 12px;
  font-weight: bold;
  top: -1px;
}

/* 可按 priority 分不同色 */
.priority-0 {
  background-color: var(--color-background-light);
  color: var(--color-text-secondary);
  top: 2px; /* 修复偏移 因为没有字就没有因为行高产生的定位*/
}

/* 可按 priority 分不同色 */
.priority-1 {
  background-color: #ef53505c;
  color: #ef5350;
}

/* 按 1 的风格修改 */
.priority-2 {
  background-color: #ff98005c;
  color: #ff9800;
}

/* priority-3 保持不变 */
.priority-3 {
  background-color: #ffeb3bb7;
  color: #3d3d3dc1;
}

.priority-4 {
  background-color: #4caf505c;
  color: #4caf50;
}
.priority-5 {
  background-color: #2196f35c;
  color: #2196f3;
}
.priority-6 {
  background-color: #d33af65c;
  color: #a156b8;
}

.priority-7 {
  background-color: #7e57c25c;
  color: #7e57c2;
}
.priority-8 {
  background-color: #26a69a5c;
  color: #26a69a;
}
.priority-9 {
  background-color: #7892625c;
  color: #789262;
}
.priority-10 {
  background-color: #8d6e635c;
  color: #8d6e63;
}

.priority-66 {
  background-color: #ffffff5c;
  color: #f57f17;
}

.priority-88 {
  background-color: #ffffff5c;
  color: #f9a825;
}

.priority-99 {
  background-color: #ffffff5c;
  color: #ab47bc;
}

/* 估计番茄数量 */
.pomo-container {
  display: flex;
  align-items: center;
  white-space: nowrap;
  flex-shrink: 0;
  /* 给勾选描边预留空间，避免打钩后顶部被裁切 */
  padding-block: 1px;
  margin-block: -1px;
  overflow-x: auto;
  overflow-y: hidden;
  z-index: 10;
  overflow-x: auto;
  overflow-y: hidden;
}

.pomo-groups {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  padding-right: 1px;
  z-index: 10;
}

.pomo-group {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 0.5px;
}

.pomo-slot-dblwrap {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  line-height: 0;
}

.pomo-slot-kbd-active {
  background-color: var(--color-red-transparent);
  border-radius: 4px;
}

.pomo-slot-void :deep(.n-checkbox-box) {
  background-color: var(--color-background-dark);
}

.pomo-slot-void :deep(.n-checkbox-box__border) {
  border-color: var(--color-text-secondary);
}

.pomo-separator {
  color: var(--color-text-secondary);
  flex-shrink: 0;
  transform: translateY(-1px);
}

:deep(.n-checkbox) {
  --n-color-checked: transparent !important;
  --n-check-mark-color: var(--color-text-primary) !important;
}

.pomo-tomato :deep(.n-checkbox-box) {
  --n-color: var(--color-red-light-transparent);
  --n-box-shadow-focus: 0 0 0 0;
  --n-border: 1px solid var(--color-red-dark);
  --n-border-checked: 1px solid var(--color-red-dark);
}

.pomo-cherry :deep(.n-checkbox-box) {
  --n-color: var(--color-green-light-transparent);
  --n-box-shadow-focus: 0 0 0 0;
  --n-border: 1px solid var(--color-green-dark);
  --n-border-checked: 1px solid var(--color-green-dark);
}

.pomo-grape :deep(.n-checkbox-box) {
  --n-color: var(--color-purple-light-transparent);
  --n-box-shadow-focus: 0 0 0 0;
  --n-border: 1px solid var(--color-purple-dark);
  --n-border-checked: 1px solid var(--color-purple-dark);
}

.est-buttons {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.button-left {
  margin-left: -4px;
  z-index: 1;
}

.button-right {
  margin-left: -8px;
  z-index: 2;
}

.button-right.one-mode {
  margin-left: -4px;
  z-index: 2;
}

.button-est-kbd-active :deep(.n-icon) {
  color: var(--color-red) !important;
}

/* 状态信息 */
.status-cell {
  display: flex;
  justify-content: center;
  align-items: center;
  margin: 0 auto;
}

/* 统计值为内联块，避免撑满 */
.records-stat {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  font-family: Consolas, "Courier New", Courier, monospace;
  font-size: 14px;
  gap: 2px;
}

:deep(.n-button) :hover {
  color: var(--color-red);
}
.cancel-button {
  transform: translateY(3px);
}
.suspend-button {
  transform: translateY(3px);
}

td.col-check {
  padding-left: 1px;
}

.cancel-icon {
  display: inline-flex;
  width: 16px;
  height: 16px;
  align-items: center;
  justify-content: center;
  transform: scale(1.4) translateY(2px) !important;
  transform-origin: center;
}

.cancel-icon svg {
  display: block;
  width: 100%;
  height: 100%;
}

/* 排序列 emoji 弹窗：10 个选项 5×2 网格，不留多余空白 */
.rank-emoji-options {
  display: grid;
  grid-template-columns: repeat(5, 24px);
  grid-template-rows: repeat(2, 24px);
  gap: 6px;
  padding: 0px;
  width: fit-content;
}
.rank-emoji-btn {
  width: 24px;
  height: 24px;
  font-size: 16px;
  border: 1px solid var(--n-border-color);
  border-radius: 6px;
  background: var(--n-color);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.rank-emoji-btn:hover {
  background: var(--n-color-hover);
}

.rank-emoji-btn--active {
  border-color: var(--color-blue);
  box-shadow: 0 0 0 1px var(--color-blue) inset;
}

/* 排序绑定标签弹层 */
.priority-binding-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.priority-binding-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.priority-binding-show {
  flex-shrink: 0;
}
.priority-binding-emoji {
  font-size: 20px;
  width: 28px;
  text-align: center;
}

.rank-input {
  border: 1px solid #40a9ff;
  width: 20px;
  height: 18px;
  border-radius: 4px;
  outline: none;
  margin-left: 6px;
}

.rank-input :deep(.n-input-wrapper) {
  height: 18px;
  line-height: 22px;
  padding-left: 2px;
  padding-right: 2px;
}

.rank-input :deep(.n-input .n-input__input-el) {
  --n-border-radius: 4px;
  --n-height: 12px;
  transform: translateY(-1px);
}

.title-cell-inner {
  display: flex;
  align-items: center;
  min-width: 0;
  width: 100%;
}

td.col-intent .title-cell-inner .ellipsis {
  flex: 1 1 auto;
  width: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title-input {
  flex: 1 1 0;
  min-width: 0;
  width: auto;
  padding: 0px 0px;
  border: 1px solid #40a9ff;
  border-radius: 4px;
  outline: none;
}

.time-input {
  border: 1px solid #40a9ff;
  border-radius: 4px;
  outline: none;
}
</style>
