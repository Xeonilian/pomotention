<template>
  <n-modal v-model:show="visible" preset="dialog" title="仪表盘布局" style="width: 360px; max-width: 92vw">
    <n-space vertical :size="10">
      <n-checkbox v-model:checked="blocks.H">番茄累积</n-checkbox>
      <n-checkbox v-model:checked="blocks.P">项目进展</n-checkbox>
      <n-checkbox v-model:checked="blocks.L">收支状况</n-checkbox>
      <n-checkbox v-model:checked="blocks.focus">工作执行</n-checkbox>
      <n-checkbox v-model:checked="blocks.life">生活习惯</n-checkbox>
    </n-space>
  </n-modal>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { NModal, NSpace, NCheckbox } from "naive-ui";
import { useChartLayoutBlocks } from "@/composables/chart/useChartLayoutBlocks";

const props = defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: "update:show", value: boolean): void;
}>();

const { blocks } = useChartLayoutBlocks();

const visible = computed({
  get: () => props.show,
  set: (value: boolean) => emit("update:show", value),
});
</script>
