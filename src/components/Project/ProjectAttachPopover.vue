<!-- Attach 弹层外壳：桌面 popover（manual trigger + 外点关闭）；手机/窄屏居中 Modal（LedgerEntryPopover 模式） -->
<template>
  <!-- 手机真机 + 窄屏预览：居中 Modal，不锚 trigger -->
  <n-modal
    v-if="centeredPanel"
    v-model:show="show"
    preset="card"
    title="项目规则"
    :closable="false"
    class="project-attach-modal"
    :style="{ width: 'fit-content', maxWidth: 'min(340px, 92vw)' }"
    :mask-closable="true"
    :z-index="zIndex"
    @click.stop
  >
    <ProjectAttachPanel
      :activity-id="activityId"
      :project-id="projectId"
      :tag-strip-visible="tagStripVisible"
      @close="show = false"
      @toggle-tag-strip="$emit('toggle-tag-strip')"
    />
  </n-modal>

  <n-popover
    v-else
    v-model:show="show"
    trigger="manual"
    :placement="placement"
    :show-arrow="false"
    :trap-focus="false"
    :to="teleportTo"
    :z-index="zIndex"
    :style="{ padding: 0, borderRadius: '6px' }"
  >
    <template #trigger>
      <span ref="triggerWrapRef" class="project-attach__trigger">
        <slot name="trigger" />
      </span>
    </template>
    <div ref="panelRef" class="project-attach__panel">
      <!-- v-if=show：popover 内容关闭后常驻，每次打开重挂载，草稿/搜索回到当下规则 -->
      <ProjectAttachPanel
        v-if="show"
        :activity-id="activityId"
        :project-id="projectId"
        :tag-strip-visible="tagStripVisible"
        @close="show = false"
        @toggle-tag-strip="$emit('toggle-tag-strip')"
      />
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import { NModal, NPopover, type PopoverProps } from "naive-ui";
import { useCenteredPanel } from "@/composables/ui/useCenteredPanel";
import ProjectAttachPanel from "@/components/Project/ProjectAttachPanel.vue";

const show = defineModel<boolean>("show", { required: true });

const props = withDefaults(
  defineProps<{
    activityId?: number | null;
    projectId?: number | null;
    tagStripVisible?: boolean;
    placement?: PopoverProps["placement"];
    zIndex?: number;
    /** 为 true 时不 teleport（与 ActivityRow 行内 tag 弹层一致，避免表格滚动区偏移） */
    teleportDisabled?: boolean;
  }>(),
  {
    activityId: null,
    projectId: null,
    tagStripVisible: true,
    placement: "bottom-end",
    zIndex: 10001,
    teleportDisabled: false,
  },
);

defineEmits<{
  "toggle-tag-strip": [];
}>();

const centeredPanel = useCenteredPanel();
const teleportTo = computed(() => (props.teleportDisabled ? false : undefined));

const triggerWrapRef = ref<HTMLSpanElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);

/** 与 TagPickerPopover 同款外点关闭（捕获阶段，含 shadow/teleport 路径判定） */
function handlePointerDownCapture(e: PointerEvent) {
  if (!show.value || centeredPanel.value) return;
  const path = (typeof e.composedPath === "function" ? e.composedPath() : []) as EventTarget[];
  // 日历弹板 teleport 到 body，不在面板路径里；点日历不算点外面
  const inDatePanel = path.some((n) => n instanceof HTMLElement && n.closest(".n-date-panel"));
  if (inDatePanel) return;
  const inPanel = panelRef.value != null && path.some((n) => n instanceof Node && panelRef.value!.contains(n));
  const inTrigger = triggerWrapRef.value != null && path.some((n) => n instanceof Node && triggerWrapRef.value!.contains(n));
  if (!inPanel && !inTrigger) {
    show.value = false;
  }
}

watch(
  show,
  (open) => {
    if (open) {
      window.addEventListener("pointerdown", handlePointerDownCapture, true);
    } else {
      window.removeEventListener("pointerdown", handlePointerDownCapture, true);
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  window.removeEventListener("pointerdown", handlePointerDownCapture, true);
});
</script>

<style scoped>
.project-attach__trigger {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
}
</style>
