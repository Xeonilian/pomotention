import type { ViewType } from "@/core/constants";

const ORDER: readonly ViewType[] = ["day", "week", "month", "year"];

/** 从日视图用日历钮进入循环后，连点继续 日→周→月→年→日 */
let cycleActive = false;
/** 本次 viewSet 变更来自日历钮，watch 里不要清循环 */
let applyingFromCalendar = false;

/** 非日且不在循环中：先回日；否则按日周月年循环下一档 */
export function nextPlannerViewFromCalendarClick(cur: ViewType): ViewType {
  if (cycleActive || cur === "day") {
    cycleActive = true;
    const idx = ORDER.indexOf(cur);
    return ORDER[(idx + 1) % ORDER.length]!;
  }
  cycleActive = false;
  return "day";
}

export function markPlannerCalendarCycleApply() {
  applyingFromCalendar = true;
}

/** 标题跳转、快捷键等非日历钮改视图时，打断循环 */
export function syncPlannerCalendarCycleOnViewChange() {
  if (applyingFromCalendar) {
    applyingFromCalendar = false;
    return;
  }
  cycleActive = false;
}
