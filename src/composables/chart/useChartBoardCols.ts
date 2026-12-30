import { ref, onMounted, onBeforeUnmount } from "vue";

const COL1_MQ = "(max-width: 900px)";
const COL3_MQ = "(min-width: 1280px)";

function readColCount(): 1 | 2 | 3 {
  if (typeof window === "undefined") return 2;
  if (window.matchMedia(COL1_MQ).matches) return 1;
  if (window.matchMedia(COL3_MQ).matches) return 3;
  return 2;
}

/** 复盘板栏数：只跟宽度走，不跟显隐组合走 */
export function useChartBoardCols() {
  const colCount = ref<1 | 2 | 3>(readColCount());
  let mq1: MediaQueryList | null = null;
  let mq3: MediaQueryList | null = null;

  function sync() {
    colCount.value = readColCount();
  }

  onMounted(() => {
    mq1 = window.matchMedia(COL1_MQ);
    mq3 = window.matchMedia(COL3_MQ);
    sync();
    mq1.addEventListener("change", sync);
    mq3.addEventListener("change", sync);
  });

  onBeforeUnmount(() => {
    mq1?.removeEventListener("change", sync);
    mq3?.removeEventListener("change", sync);
    mq1 = null;
    mq3 = null;
  });

  return { colCount };
}
