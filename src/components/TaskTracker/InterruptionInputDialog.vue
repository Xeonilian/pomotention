<template>
  <n-modal
    v-model:show="showModal"
    preset="dialog"
    title="记录打扰"
    class="mobile-dialog-top"
    :on-after-leave="handleCancel"
    @keyup.enter="handleModalEnterKeyup"
  >
    <n-space vertical size="large">
      <n-radio-group v-model:value="interruptionType" name="interruptionType">
        <n-radio value="I">内部打扰</n-radio>
        <n-radio value="E">外部打扰</n-radio>
      </n-radio-group>
      <div class="interrupt-time-row">
        <n-date-picker
          v-stamp-field="formField('interrupt-recorded-at')"
          v-model:value="recordedAt"
          type="datetime"
          class="interrupt-time-row__start"
        />
        <n-input-number
          :input-props="formField('interrupt-duration')"
          v-model:value="durationMinutes"
          :min="1"
          :precision="0"
          clearable
          placeholder="min"
          class="interrupt-time-row__duration"
        />
      </div>
      <n-input
        :input-props="formField('interrupt-description')"
        v-model:value="description"
        placeholder="请输入打扰内容"
        maxlength="40"
        show-count
      />
      <n-space vertical>
        <n-text>转换为活动：</n-text>
        <n-radio-group v-model:value="activityType" name="activityType">
          <n-radio value="T">待办活动</n-radio>
          <n-radio value="S">预约活动</n-radio>
        </n-radio-group>
      </n-space>

      <!-- 待办事项的截止日期（可选） -->
      <n-space vertical v-if="activityType === 'T'">
        <n-text>截止日期（可选）：</n-text>
        <n-date-picker
          v-stamp-field="formField('interrupt-todo-due')"
          v-model:value="todoDueDate"
          type="date"
          clearable
          placeholder="选择截止日期"
        />
      </n-space>
    </n-space>
    <template #action>
      <n-button type="primary" @click="handleConfirm">确认</n-button>
      <n-button @click="handleCancel">取消</n-button>
    </template>
  </n-modal>
</template>

<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { flushPickerValueToVue, pickRecordedAtMs, isEventFromDateTimePickerDeep } from "@/utils/recordedAtPick";
import { NModal, NSpace, NRadioGroup, NRadio, NInput, NInputNumber, NButton, NText, NDatePicker } from "naive-ui";
import { formField } from "@/core/utils/formField";

const props = defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: "update:show", value: boolean): void;
  (
    e: "confirm",
    value: {
      interruptionType: "E" | "I";
      description: string;
      asActivity: boolean;
      activityType?: "T" | "S";
      dueDate?: number | null;
      recordedAt: number;
      durationMinutes?: number;
    },
  ): void;
}>();

const interruptionType = ref<"E" | "I">("I"); // 默认内部打扰
const description = ref("");
const activityType = ref<"T" | "S" | null>(null); // 默认不选中
const todoDueDate = ref<number | null>(null); // 待办截止日期
const recordedAt = ref<number | null>(Date.now());
/** 持续分钟；可选，确认时有值才写入 */
const durationMinutes = ref<number | null>(null);

watch(
  () => props.show,
  (open) => {
    if (open) {
      recordedAt.value = Date.now();
      durationMinutes.value = null;
    }
  },
);

const showModal = computed({
  get: () => props.show,
  set: (v: boolean) => emit("update:show", v),
});

function handleModalEnterKeyup(e: KeyboardEvent) {
  if (isEventFromDateTimePickerDeep(e.target)) return;
  void handleConfirm();
}

function resetForm() {
  interruptionType.value = "I";
  description.value = "";
  activityType.value = null;
  todoDueDate.value = null;
  durationMinutes.value = null;
}

async function handleConfirm() {
  await flushPickerValueToVue();
  const mins = durationMinutes.value;
  emit("confirm", {
    interruptionType: interruptionType.value,
    description: description.value.trim(),
    asActivity: activityType.value !== null,
    activityType: activityType.value || undefined,
    dueDate: todoDueDate.value || undefined,
    recordedAt: pickRecordedAtMs(recordedAt.value),
    ...(typeof mins === "number" && mins > 0 ? { durationMinutes: Math.round(mins) } : {}),
  });
  emit("update:show", false);
  resetForm();
}

function handleCancel() {
  emit("update:show", false);
  description.value = "";
  durationMinutes.value = null;
}
</script>

<style scoped>
.interrupt-time-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}
.interrupt-time-row__start {
  flex: 1 1 auto;
  min-width: 0;
  width: auto;
}
.interrupt-time-row__start :deep(.n-input) {
  width: 100%;
}
.interrupt-time-row__duration {
  flex: 0 0 120px;
  width: 120px;
}
</style>
