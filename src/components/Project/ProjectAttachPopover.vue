<!-- Attach 弹层外壳：桌面 popover（manual trigger + 外点关闭）；手机/窄屏居中 Modal（LedgerEntryPopover 模式） -->
<template>
  <!-- 手机真机 + 窄屏预览：居中 Modal，不锚 trigger -->
  <!-- 无 header/×：面板自带题头；关靠点遮罩；手机不 autofocus 搜索框以免弹键盘 -->
  <n-modal
    v-if="centeredPanel"
    v-model:show="show"
    preset="card"
    :closable="false"
    :auto-focus="false"
    :trap-focus="false"
    class="project-attach-modal"
    :style="{ width: '85vw' }"
    :mask-closable="true"
    :z-index="zIndex"
    @click.stop
  >
    <!-- v-if=show：与桌面 popover 同款重挂载，避免草稿/搜索残留 -->
    <ProjectAttachPanel
      v-if="show"
      :activity-id="activityId"
      :project-id="projectId"
      :tag-strip-visible="tagStripVisible"
      @close="show = false"
      @toggle-tag-strip="$emit('toggle-tag-strip')"
      @bind-smart-tag="$emit('bind-smart-tag', $event)"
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
        @bind-smart-tag="$emit('bind-smart-tag', $event)"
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
  "bind-smart-tag": [tagId: number];
}>();

const centeredPanel = useCenteredPanel();
const teleportTo = computed(() => (props.teleportDisabled ? false : undefined));

const triggerWrapRef = ref<HTMLSpanElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);

/** 点落在这些 teleport 浮层 / 锚点上不算外点（日历 / 频率 / 智能 tag 选择器 / Attach 钮） */
function pathHitsOverlay(path: EventTarget[]): boolean {
  return path.some((n) => {
    if (!(n instanceof HTMLElement)) return false;
    return !!(
      n.closest(".n-date-panel") ||
      n.closest(".n-base-select-menu") ||
      n.closest(".freq-popselect-grid") ||
      n.closest(".tag-picker-panel") ||
      n.closest(".n-color-picker") ||
      n.closest(".n-color-picker-panel") ||
      n.closest(".project-color-dot-wrap") ||
      n.closest(".project-attach-trigger")
    );
  });
}

/** 与 TagPickerPopover 同款外点关闭（捕获阶段，含 shadow/teleport 路径判定） */
function handlePointerDownCapture(e: PointerEvent) {
  if (!show.value || centeredPanel.value) return;
  const path = (typeof e.composedPath === "function" ? e.composedPath() : [e.target]).filter(Boolean) as EventTarget[];
  // 日历、频率 popselect 等都 teleport 到 body，不在面板路径里
  if (pathHitsOverlay(path)) return;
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

<!-- modal teleport → body；无 header；content padding=0 与桌面 popover 一致，边距只交给 Panel -->
<style>
.project-attach-modal.n-modal .n-card,
.project-attach-modal .n-card {
  border-radius: 6px;
}
.project-attach-modal .n-card-header {
  display: none !important;
  padding: 0 !important;
}
.project-attach-modal .n-card__content {
  padding: 0 !important;
}
/* 手机 Modal 固定 85vw：选择器 / 规则表单同宽铺满 */
.project-attach-modal .project-attach-panel {
  width: 100% !important;
  max-width: 100%;
  box-sizing: border-box;
}
</style>
