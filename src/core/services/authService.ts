// src/core/services/authService.ts

import { supabase } from "@/core/services/supabase";
import type { Session, SignUpWithPasswordCredentials, SignInWithPasswordCredentials } from "@supabase/supabase-js";

/** 本地是否还留着 Supabase 会话键（sb-*） */
export function hasSupabaseAuthStorage(): boolean {
  if (typeof localStorage === "undefined") return false;
  return Object.keys(localStorage).some((key) => key.startsWith("sb-"));
}

async function readSessionOnce(): Promise<{ session: Session | null; error: string | null }> {
  if (!supabase) return { session: null, error: null };
  const { data, error } = await supabase.auth.getSession();
  if (error) return { session: null, error: error.message };
  return { session: data.session, error: null };
}

// 获取当前会话（Session）
// 如果用户已登录，返回会话对象；否则返回 null
export async function getSession() {
  if (!supabase) {
    console.warn("[Auth] Supabase 未启用，getSession 返回 null");
    return null;
  }

  const first = await readSessionOnce();
  if (first.session) return first.session;
  if (first.error) {
    console.error("Error getting session:", first.error);
  }
  // 启动/跳过同步时可能赶上刷新令牌：本地仍有 sb-* 则短等再读一次
  if (!hasSupabaseAuthStorage()) return null;
  await new Promise<void>((resolve) => {
    window.setTimeout(() => resolve(), 300);
  });
  const second = await readSessionOnce();
  if (second.error) {
    console.error("Error getting session:", second.error);
    return null;
  }
  return second.session;
}

// 获取当前登录的用户
// 如果用户已登录，返回用户对象；否则返回 null
export async function getCurrentUser() {
  const session = await getSession();
  return session?.user ?? null;
}

// 用户注册
// 接收邮箱和密码，成功后返回用户对象
export async function signUp(credentials: SignUpWithPasswordCredentials) {
  if (!supabase) {
    const error = new Error("云同步功能未启用，暂时无法注册");
    console.warn("[Auth] signUp 在离线模式被阻止");
    return { user: null, error };
  }

  const { data, error } = await supabase.auth.signUp({
    ...credentials,
    options: {
      emailRedirectTo: import.meta.env.VITE_AUTH_REDIRECT_URL ? `${import.meta.env.VITE_AUTH_REDIRECT_URL}/auth/callback` : undefined,
    },
  });
  if (error) {
    console.error("Error signing up:", error.message);
    // 在实际应用中，你可能想把 error 抛出或返回给 UI 处理
    return { user: null, error };
  }
  return { user: data.user, error: null };
}

// 用户登录
// 接收邮箱和密码，成功后返回用户对象
export async function signIn(credentials: SignInWithPasswordCredentials) {
  if (!supabase) {
    const error = new Error("云同步功能未启用，暂时无法登录");
    console.warn("[Auth] signIn 在离线模式被阻止");
    return { user: null, error };
  }

  const { data, error } = await supabase.auth.signInWithPassword(credentials);
  if (error) {
    console.error("Error signing in:", error.message);
    return { user: null, error };
  }
  return { user: data.user, error: null };
}

/** 清除本地残留的 Supabase Auth 存储（与 signOut 互补，避免刷新后仍自动登录） */
export function purgeSupabaseAuthStorage(): void {
  if (typeof localStorage === "undefined") return;
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("sb-")) {
      localStorage.removeItem(key);
    }
  }
}

// 用户退出登录（须与 supabase 实例是否存在挂钩，勿用 isSupabaseEnabled：本地模式开关会误跳过清会话）
export async function signOut() {
  if (!supabase) {
    console.warn("[Auth] Supabase 未启用，signOut 直接返回");
    return null;
  }

  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    // 某些情况下（已无 session）会返回 Auth session missing，忽略为成功
    if (error.message?.includes("Auth session missing")) {
      console.warn("[Auth] signOut: session 缺失，忽略为已退出");
      purgeSupabaseAuthStorage();
      return null;
    }
    console.error("Error signing out:", error.message);
    purgeSupabaseAuthStorage();
    return error;
  }
  purgeSupabaseAuthStorage();
  return null;
}

// 监听认证状态变化
// 当用户登录、退出或 token 刷新时，回调函数会被触发
// 返回一个取消监听的函数
export function onAuthStateChange(callback: (event: string, session: import("@supabase/supabase-js").Session | null) => void) {
  if (!supabase) {
    console.warn("[Auth] Supabase 未启用，onAuthStateChange 返回空订阅");
    return {
      unsubscribe: () => {},
    };
  }

  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange(callback);
  return subscription;
}
