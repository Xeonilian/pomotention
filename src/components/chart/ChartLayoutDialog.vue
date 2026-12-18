<template>
  <n-modal v-model:show="visible" preset="dialog" title="仪表盘布局" style="width: 360px; max-width: 92vw">
    <n-space vertical :size="10">
      <n-checkbox :checked="blocks.H" @update:checked="(v) => setBlock('H', v)">番茄累积</n-checkbox>
      <n-checkbox :checked="blocks.P" @update:checked="(v) => setBlock('P', v)">项目进展</n-checkbox>
      <n-checkbox :checked="blocks.L" @update:checked="(v) => setBlock('L', v)">收支状况</n-checkbox>
      <n-checkbox :checked="blocks.focus" @update:checked="(v) => setBlock('focus', v)">工作执行</n-checkbox>
      <n-checkbox :checked="blocks.life" @update:checked="(v) => setBlock('life', v)">生活习惯</n-checkbox>
    </n-space>
  </n-modal>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { NModal, NSpace, NCheckbox } from "naive-ui";
import { useChartLayoutBlocks, type ChartLayoutBlocks } from "@/composables/chart/useChartLayoutBlocks";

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

/** 同值不写回，避免打开弹窗时 checkbox 同步触发项目等重算 */
function setBlock<K extends keyof ChartLayoutBlocks>(key: K, value: boolean) {
  if (blocks[key] === value) return;
  blocks[key] = value;
}
</script>
