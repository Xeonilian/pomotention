import { reactive, computed } from "vue";

/** Chart 五块显隐（MainLayout 选择器 ↔ ChartView 共用；暂不落盘） */
export type ChartLayoutBlocks = {
  /** 热图 */
  H: boolean;
  /** 项目列表；月度复盘始终显示 */
  P: boolean;
  /** 收支 */
  L: boolean;
  /** 工作执行：番茄 / 打扰 / 奖励 / 精力 / 预约(待接) */
  focus: boolean;
  /** 生活习惯：喝水 / 吃饭 / 睡觉 / 出门等 */
  life: boolean;
};

const blocks = reactive<ChartLayoutBlocks>({
  H: true,
  P: true,
  L: true,
  focus: true,
  life: true,
});

export function useChartLayoutBlocks() {
  const showTrends = computed(() => blocks.focus || blocks.life);

  return {
    blocks,
    showTrends,
  };
}
