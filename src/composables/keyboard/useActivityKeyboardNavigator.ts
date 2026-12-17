import { ref } from "vue";

type NavigatorApi = {
  enter: () => boolean;
  move: (delta: 1 | -1) => boolean;
  /** ae 内 Shift+↑/↓：锚点到光标的连续多选 */
  moveRange: (delta: 1 | -1) => boolean;
  moveVisible: (delta: 1 | -1) => boolean;
  hasVisibleRows: () => boolean;
  pickByDigit: (digit: number) => boolean;
  moveField: (delta: 1 | -1) => boolean;
  activateField: () => boolean;
  confirmField: () => boolean;
  navigateSubSelection: (delta: number) => boolean;
  exit: () => void;
  isActive: () => boolean;
};

let navigatorApi: NavigatorApi | null = null;

/** 活动清单可见行增删后递增，供按钮禁用状态 / ae 候选列表重新查 DOM */
export const activityVisibleRowEpoch = ref(0);

export function bumpActivityVisibleRowEpoch() {
  activityVisibleRowEpoch.value += 1;
}

/** 把活动行滚进所属 section 列表容器（ae ↑↓ / 多选 / 移动端标题聚焦） */
export function scrollActivityRowIntoSection(rowId: number) {
  const row = document.querySelector(`.activity-row[data-row-id="${rowId}"]`);
  if (!(row instanceof HTMLElement)) return;
  const root = row.closest(".section-content-container");
  if (!(root instanceof HTMLElement)) {
    row.scrollIntoView({ block: "nearest" });
    return;
  }
  const pad = 10;
  const cr = row.getBoundingClientRect();
  const sr = root.getBoundingClientRect();
  if (cr.top < sr.top + pad) root.scrollTop += cr.top - sr.top - pad;
  else if (cr.bottom > sr.bottom - pad) root.scrollTop += cr.bottom - sr.bottom + pad;
}

export function registerActivityNavigatorApi(api: NavigatorApi) {
  navigatorApi = api;
  return () => {
    if (navigatorApi === api) navigatorApi = null;
  };
}

export function enterActivityNavigator(): boolean {
  return navigatorApi?.enter() ?? false;
}

export function moveActivityNavigator(delta: 1 | -1): boolean {
  return navigatorApi?.move(delta) ?? false;
}

export function moveActivityNavigatorRange(delta: 1 | -1): boolean {
  return navigatorApi?.moveRange(delta) ?? false;
}

export function moveActivityVisibleSelection(delta: 1 | -1): boolean {
  return navigatorApi?.moveVisible(delta) ?? false;
}

/** 当前活动清单里是否有可循环选中的可见行 */
export function hasActivityVisibleRows(): boolean {
  void activityVisibleRowEpoch.value;
  return navigatorApi?.hasVisibleRows() ?? false;
}

export function pickActivityRowByDigit(digit: number): boolean {
  return navigatorApi?.pickByDigit(digit) ?? false;
}

export function moveActivityNavigatorField(delta: 1 | -1): boolean {
  return navigatorApi?.moveField(delta) ?? false;
}

export function activateActivityNavigatorField(): boolean {
  return navigatorApi?.activateField() ?? false;
}

export function confirmActivityNavigatorField(): boolean {
  return navigatorApi?.confirmField() ?? false;
}

export function navigateActivityNavigatorSubSelection(delta: number): boolean {
  return navigatorApi?.navigateSubSelection(delta) ?? false;
}

export function exitActivityNavigator() {
  navigatorApi?.exit();
}

export function isActivityNavigatorActive(): boolean {
  return navigatorApi?.isActive() ?? false;
}
