// 页面现场：Search 筛选跨刷新保留；滚动和当页选中只在本次打开期间保留
import { defineStore } from "pinia";

export type TabType = "todo" | "sch" | "activity";
export type TabItem = { key: string; type: TabType; id: number; title: string };

const SEARCH_ROW_CHUNK = 50;

function migrateOldSearchUi() {
  if (typeof localStorage === "undefined") return;
  if (localStorage.getItem("viewState")) return;
  const raw = localStorage.getItem("searchUi");
  if (raw) localStorage.setItem("viewState", raw);
}

migrateOldSearchUi();

export const useViewStateStore = defineStore("viewState", {
  state: () => ({
    searchQuery: "",
    filterStarredOnly: false,
    filterActivityClass: null as "T" | "S" | null,
    filterTagIds: [] as number[],
    openedTabs: [] as TabItem[],
    activeTabKey: undefined as string | undefined,

    homeDateReady: false,
    homeMonthStatsOnly: false,
    homeScroll: {} as Record<string, number>,

    searchVisibleCount: SEARCH_ROW_CHUNK,
    searchProjectId: null as number | null,
    searchExpandedIds: [] as number[],
    searchMonthGroupIds: [] as number[],
    searchScroll: {} as Record<string, number>,

    chartMonthOffset: 0,
    chartProjectId: null as number | null,
    chartPreviewId: null as number | null,
    chartDetailKind: null as string | null,
    chartScroll: {} as Record<string, number>,
  }),

  getters: {
    activeTab(state): TabItem | undefined {
      if (!state.activeTabKey) return undefined;
      return state.openedTabs.find((tab) => tab.key === state.activeTabKey);
    },
  },

  actions: {
    setSearchQuery(query: string) {
      this.searchQuery = query;
    },

    toggleFilterStarred() {
      this.filterStarredOnly = !this.filterStarredOnly;
    },

    toggleFilterActivityClass(cls: "T" | "S") {
      this.filterActivityClass = this.filterActivityClass === cls ? null : cls;
    },

    _makeKey(type: TabType, id: number | undefined): string {
      return `${type}-${id ?? "unknown"}`;
    },

    openTab(type: TabType, id: number, title: string) {
      const key = this._makeKey(type, id);
      if (!this.openedTabs.some((t) => t.key === key)) {
        this.openedTabs.push({ key, type, id, title });
      }
      this.activeTabKey = key;
    },

    openRow(row: { openKey: string; class?: string; currentId?: number; activityId: number; title: string }) {
      const m = /^(todo|sch|activity)-(\d+)$/.exec(row.openKey);
      if (m) {
        this.openTab(m[1] as TabType, Number(m[2]), row.title);
        return;
      }
      const type: TabType = row.class === "T" ? "todo" : row.class === "S" ? "sch" : "activity";
      this.openTab(type, row.currentId ?? row.activityId, row.title);
    },

    closeTab(key: string) {
      const idx = this.openedTabs.findIndex((t) => t.key === key);
      if (idx === -1) return;
      const wasActive = this.activeTabKey === key;
      this.openedTabs.splice(idx, 1);
      if (wasActive) {
        const nextTab = this.openedTabs[idx] || this.openedTabs[idx - 1];
        this.activeTabKey = nextTab ? nextTab.key : undefined;
      }
    },

    closeAllTabs() {
      this.openedTabs = [];
      this.activeTabKey = undefined;
    },

    toggleFilterTagId(tagId: number) {
      const index = this.filterTagIds.indexOf(tagId);
      if (index > -1) this.filterTagIds.splice(index, 1);
      else this.filterTagIds.push(tagId);
    },

    clearFilterTags() {
      this.filterTagIds = [];
    },

    removeFilterTagId(tagId: number) {
      const index = this.filterTagIds.indexOf(tagId);
      if (index > -1) this.filterTagIds.splice(index, 1);
    },
  },

  persist: {
    pick: ["searchQuery", "filterStarredOnly", "filterActivityClass", "filterTagIds", "openedTabs", "activeTabKey"],
  },
});
