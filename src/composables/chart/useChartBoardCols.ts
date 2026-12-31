import { ref, onMounted, onBeforeUnmount } from "vue";

const COL1_MQ = "(max-width: 900px)";

function readColCount(): 1 | 2 {
  if (typeof window === "undefined") return 2;
  if (window.matchMedia(COL1_MQ).matches) return 1;
  return 2;
}

/** 复盘板栏数：只跟宽度走。桌面最多两栏，不再出三栏 */
export function useChartBoardCols() {
  const colCount = ref<1 | 2>(readColCount());
  let mq1: MediaQueryList | null = null;

  function sync() {
    colCount.value = readColCount();
  }

  onMounted(() => {
    mq1 = window.matchMedia(COL1_MQ);
    sync();
    mq1.addEventListener("change", sync);
  });

  onBeforeUnmount(() => {
    mq1?.removeEventListener("change", sync);
    mq1 = null;
  });

  return { colCount };
}
