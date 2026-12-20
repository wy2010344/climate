/**
 * 外观模式:auto 跟随系统 / light 日间 / dark 夜间。
 * 首帧的 data-theme 由 index.html 内联脚本写入;这里负责之后的切换与系统偏好变化。
 */
import { useSyncExternalStore } from "react";

export type ThemeMode = "auto" | "light" | "dark";

const KEY = "climate-theme";
const LIGHT_META = "#f5f3ee";
const DARK_META = "#171614";

const media = window.matchMedia("(prefers-color-scheme: dark)");
const listeners = new Set<() => void>();

function read(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

let mode: ThemeMode = read();

function effective(m: ThemeMode): "light" | "dark" {
  return m === "auto" ? (media.matches ? "dark" : "light") : m;
}

function apply(m: ThemeMode) {
  const dark = effective(m) === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? DARK_META : LIGHT_META);
}

function emit() {
  for (const l of listeners) l();
}

/** 切换外观并持久化;auto 会写 localStorage,这样刷新后仍跟随系统但不会被固定成某一档。 */
export function setTheme(next: ThemeMode) {
  if (mode === next) return;
  mode = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* 隐私模式下 localStorage 可能不可写,仅本次会话生效 */
  }
  apply(mode);
  emit();
}

/** 供 useSyncExternalStore 使用:全站外观状态只有一份。 */
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, () => mode, () => "auto" as ThemeMode);
}

/** 当前实际呈现的深浅色(auto 会解析系统偏好);DOM 组件按此切换配色。 */
export function useDark(): boolean {
  return useSyncExternalStore(subscribe, () => effective(mode) === "dark", () => false);
}

// 系统偏好变化:auto 模式下实时跟随;手动模式下不受影响。
media.addEventListener("change", () => {
  if (mode === "auto") {
    apply(mode);
    emit();
  }
});

// 跨标签页同步(另一个标签改了外观)。
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  const next = read();
  if (next === mode) return;
  mode = next;
  apply(mode);
  emit();
});

// 模块加载时校正一次 meta theme-color(内联脚本已设置 data-theme)。
apply(mode);
