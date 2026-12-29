// collapseDuplicateTodos.ts — 同一 Activity 多条未删 Todo 收成一条
// Convert 复用留下的那条；同步后软删多余条

import type { Todo } from "@/core/types/Todo";
import { useDataStore } from "@/stores/useDataStore";

function liveTodosForActivity(activityId: number): Todo[] {
  return useDataStore().todoList.filter((t) => !t.deleted && t.activityId === activityId);
}

/** 进度高的优先；同分留更早启动的（id 更小） */
function todoKeepScore(todo: Todo): number {
  let score = 0;
  if (todo.status === "done") score += 4;
  if (todo.startTime || todo.doneTime) score += 2;
  if (todo.realPomo?.some((slot) => slot === 1)) score += 1;
  return score;
}

function pickKeeperTodo(todos: Todo[]): Todo {
  return todos.reduce((best, cur) => {
    const delta = todoKeepScore(cur) - todoKeepScore(best);
    if (delta > 0) return cur;
    if (delta < 0) return best;
    return cur.id < best.id ? cur : best;
  });
}

/** 该活动未删 Todo；多条时取应收口留下的那条 */
export function findLiveTodoForActivity(activityId: number): Todo | undefined {
  const live = liveTodosForActivity(activityId);
  if (!live.length) return undefined;
  return pickKeeperTodo(live);
}

function collapseTodosForActivity(activityId: number, now: number): boolean {
  const live = liveTodosForActivity(activityId);
  if (live.length <= 1) return false;
  const keeper = pickKeeperTodo(live);
  for (const todo of live) {
    if (todo.id === keeper.id) continue;
    todo.deleted = true;
    todo.synced = false;
    todo.lastModified = now;
  }
  return true;
}

/** 扫全部未删 Todo，按 activityId 收口。有改动返回 true */
export function collapseDuplicateActivityTodos(): boolean {
  const dataStore = useDataStore();
  const activityIds = new Set<number>();
  for (const todo of dataStore.todoList) {
    if (todo.deleted || todo.activityId == null) continue;
    activityIds.add(todo.activityId);
  }

  const now = Date.now();
  let changed = false;
  for (const activityId of activityIds) {
    if (collapseTodosForActivity(activityId, now)) changed = true;
  }
  if (changed) dataStore.saveAllDebounced();
  return changed;
}
