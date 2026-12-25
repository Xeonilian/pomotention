import { ref, computed, watch } from "vue";
import { defineStore } from "pinia";
import { loadTags, saveTags } from "@/services/data/localStorageService";
import { scheduleDebouncedCloudUpload } from "@/core/utils";
import { useDataStore } from "./useDataStore"; // 依赖 activity 数据
import { useViewStateStore } from "./useViewStateStore";
import type { Tag } from "@/core/types/Tag";

export type TagWithCount = Tag & { count: number };

export const useTagStore = defineStore("tagStore", () => {
  // ----------------------------------------------------------------
  // STATE
  // ----------------------------------------------------------------

  // 原始 tag 数据（单一数据源），从 localStorage 加载
  const rawTags = ref<Tag[]>(loadTags());
  const _tagById = new Map<number, Tag>();
  watch(
    rawTags,
    (list) => {
      _tagById.clear();
      for (const t of list) {
        _tagById.set(t.id, t);
      }
    },
    { deep: true, immediate: true },
  );

  // 数据变更时落盘；云上传仅在用户编辑类 action 中显式调度（与 useDataStore 一致）
  watch(
    rawTags,
    (tags) => {
      saveTags(tags);
    },
    { deep: true },
  );

  // ----------------------------------------------------------------
  // GETTERS (COMPUTED)
  // ----------------------------------------------------------------

  const dataStore = useDataStore();

  /**
   * ✅ 主要的响应式 Getter，供所有 UI 使用。
   * 它会自动关联 activity 数据，计算出每个 tag 的 `count`。
   * 当 activities 或 tags 变化时，它会自动更新。
   */
  const allTags = computed(() => {
    const countMap = new Map<number, number>();

    // 1. 响应式地计算所有 tag 的引用计数
    for (const activity of dataStore.activeActivities) {
      if (activity.deleted || !activity.tagIds) continue;
      for (const tagId of activity.tagIds) {
        countMap.set(tagId, (countMap.get(tagId) || 0) + 1);
      }
    }

    // 2. 将计算出的 count 合并到 tag 对象上，并过滤掉已删除的 tag
    return rawTags.value
      .filter((tag) => !tag.deleted)
      .map((tag) => ({
        ...tag,
        count: countMap.get(tag.id) || 0,
      }));
  });

  /** 带 count 的标签 Map，全应用共用一份缓存，避免每个 TagRenderer 各自 new Map(allTags) */
  const tagWithCountById = computed(() => {
    const m = new Map<number, TagWithCount>();
    for (const t of allTags.value) {
      m.set(t.id, t);
    }
    return m;
  });

  /**
   * ✅ 为同步服务提供的 Getter，用于获取所有本地未同步的变更。
   */
  const unsyncedTags = computed(() => rawTags.value.filter((t) => !t.synced));

  // ----------------------------------------------------------------
  // ACTIONS
  // ----------------------------------------------------------------

  function findTagIndex(id: number): number {
    return rawTags.value.findIndex((t) => t.id === id);
  }

  /** 分配新 id：以当前时间为基准，避开已有 id（同毫秒多标签递增） */
  function allocateNextTagId(): number {
    const used = new Set(rawTags.value.map((t) => t.id));
    let candidate = Date.now();
    while (used.has(candidate)) candidate++;
    return candidate;
  }

  /**
   * 添加一个新 tag。
   */
  function addTag(name: string, color: string, backgroundColor: string): Tag {
    const trimmedName = name.trim();
    const existing = rawTags.value.find((t) => !t.deleted && t.name.toLowerCase() === trimmedName.toLowerCase());
    if (existing) {
      return allTags.value.find((t) => t.id === existing.id)!;
    }

    const id = allocateNextTagId();
    const newTag: Tag = {
      id,
      name: trimmedName,
      color,
      backgroundColor,
      deleted: false,
      synced: false, // 标记为需要同步
      lastModified: id,
    };

    rawTags.value.push(newTag);
    scheduleDebouncedCloudUpload();
    return newTag;
  }

  /** 幂等确保固定 id 的系统 tag 存在（生活记录等专用 tag，缺则补建并待同步） */
  function ensureSystemTag(tag: Tag) {
    if (rawTags.value.some((t) => t.id === tag.id)) return;
    rawTags.value.push({ ...tag, lastModified: Date.now(), synced: false });
    scheduleDebouncedCloudUpload();
  }

  /**
   * 更新一个 tag 的信息。
   * 所有更新都会自动将 `synced` 设为 false 并更新 `lastModified`。
   */
  function updateTagById(id: number, patch: Partial<Omit<Tag, "id">>) {
    const index = findTagIndex(id);
    if (index !== -1) {
      rawTags.value[index] = {
        ...rawTags.value[index],
        ...patch,
        lastModified: Date.now(),
        synced: false,
      };
      scheduleDebouncedCloudUpload();
    }
  }

  /**
   * 仅本地更新标签的最后使用时间，不修改同步状态
   */
  function touchTagLastUsed(id: number) {
    const index = findTagIndex(id);
    if (index === -1) return;
    rawTags.value[index].lastUsed = Date.now();
  }

  /**
   * 批量本地更新多个标签的最后使用时间，不修改同步状态
   */
  function touchTagsLastUsed(ids: number[]) {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);
    const now = Date.now();
    for (let i = 0; i < rawTags.value.length; i++) {
      const tag = rawTags.value[i];
      if (!idSet.has(tag.id)) continue;
      rawTags.value[i].lastUsed = now;
    }
  }

  /**
   * 软删除一个 tag。
   */
  function removeTag(id: number) {
    updateTagById(id, { deleted: true });
    dataStore.stripTagIdFromReferences(id);
    // 搜索页 filterTagIds 仍可能保留已删 id；getTag 已查不到标签导致筛选栏消失但列表仍被筛选
    useViewStateStore().removeFilterTagId(id);
  }

  /**
   * 如果本地没有 tags，加载一套初始默认 tags。
   */
  function loadInitialTags(defaultTags: Tag[]) {
    if (rawTags.value.length === 0) {
      rawTags.value = defaultTags.map((t) => ({
        ...t,
        lastModified: Date.now(),
        synced: false,
      }));
      scheduleDebouncedCloudUpload();
    }
  }

  // ----------------------------------------------------------------
  // GETTERS (FUNCTIONS)
  // ----------------------------------------------------------------

  function getTag(id: number): Tag | undefined {
    return allTags.value.find((t) => t.id === id);
  }

  function getTagsByIds(ids: number[]): Tag[] {
    if (!ids || ids.length === 0) return [];
    const tagMap = new Map(allTags.value.map((tag) => [tag.id, tag]));
    return ids.map((id) => tagMap.get(id)).filter((tag): tag is Tag & { count: number } => tag !== undefined);
  }

  function getTagNamesByIds(tagIds: number[]): string {
    return getTagsByIds(tagIds)
      .map((tag) => tag.name)
      .join(", ");
  }

  function findByName(keyword: string): TagWithCount[] {
    const trimmedKeyword = keyword.trim().toLowerCase();
    if (!trimmedKeyword) return allTags.value;
    return allTags.value.filter((t) => t.name.toLowerCase().includes(trimmedKeyword));
  }

  // ----------------------------------------------------------------
  // SYNC ACTIONS
  // ----------------------------------------------------------------

  /**
   * ✅ 合并从服务器拉取的数据。
   */
  function mergeTags(serverTags: Tag[]) {
    const localTagMap = new Map(rawTags.value.map((t) => [t.id, t]));

    for (const serverTag of serverTags) {
      const localTag = localTagMap.get(serverTag.id);

      if (!localTag) {
        // 本地不存在该 tag，直接添加并标记为已同步
        rawTags.value.push({ ...serverTag, synced: true });
      } else if (serverTag.lastModified > localTag.lastModified) {
        // 服务器版本更新，覆盖本地
        const index = findTagIndex(serverTag.id);
        if (index !== -1) {
          rawTags.value[index] = { ...serverTag, synced: true };
        }
      }
    }
  }

  /**
   * ✅ 更新指定 tags 的同步状态。
   * @param ids - 要更新的 tag ID 数组
   * @param synced - 新的同步状态
   */
  function updateSyncedStatus(ids: number[], synced: boolean) {
    for (const id of ids) {
      const index = findTagIndex(id);
      if (index !== -1 && rawTags.value[index].synced !== synced) {
        rawTags.value[index].synced = synced;
      }
    }
  }

  /**
   * 清空标签数据
   *
   */
  function clearData() {
    rawTags.value.length = 0;
  }

  return {
    // State
    rawTags, // 内部状态管理
    allTags, // UI 使用
    tagWithCountById,
    unsyncedTags, // 同步服务使用

    tagById: computed(() => new Map(rawTags.value.map((t) => [t.id, t]))),
    _tagById,

    // Actions
    clearData,
    addTag,
    ensureSystemTag,
    updateTagById,
    removeTag,
    loadInitialTags,
    touchTagLastUsed,
    touchTagsLastUsed,
    getTag,
    getTagsByIds,
    getTagNamesByIds,
    findByName,

    // Sync Actions
    mergeTags,
    updateSyncedStatus,

    // 保存到 localStorage
    saveTags,
  };
});
