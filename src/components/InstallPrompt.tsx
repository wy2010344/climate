/**
 * 安装到桌面的可关闭引导:
 * - Chromium / Android:监听 beforeinstallprompt,用户点「安装」直接弹系统安装确认;
 * - iOS Safari:没有 beforeinstallprompt,提示「分享 → 添加到主屏幕」路径;
 * - 已以独立窗口运行(standalone)或用户关闭过,不再出现。
 */
"use client";

import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react/dist/ssr";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "climate-install-dismissed";

function isStandalone(): boolean {
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosTip, setIosTip] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [installed, setInstalled] = useState(() => isStandalone());

  useEffect(() => {
    if (installed || dismissed) return;
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    // iOS Safari 不会触发 beforeinstallprompt,直接给操作路径提示。
    if (isIOS() && !isStandalone()) setIosTip(true);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [installed, dismissed]);

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* 隐私模式下不可写,仅本次隐藏 */
    }
  };

  const install = async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      await deferred.userChoice;
    } catch {
      /* 用户取消或浏览器拒绝,静默收起 */
    }
    setDeferred(null);
  };

  if (installed || dismissed || (!deferred && !iosTip)) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex justify-center px-3 md:hidden"
      style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}
    >
      <div className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 shadow-lg">
        <span className="text-[12px] leading-snug text-ink">
          {deferred ? (
            <>
              安装到桌面<span className="text-faint"> · 离线也能打开图册、看城市数据</span>
            </>
          ) : (
            <>
              添加到主屏幕<span className="text-faint"> · 点浏览器「分享」→「添加到主屏幕」即可离线使用</span>
            </>
          )}
        </span>
        {deferred && (
          <button
            type="button"
            onClick={() => void install()}
            className="shrink-0 rounded-md bg-foreground px-2.5 py-1 text-[11.5px] font-medium text-background"
          >
            安装
          </button>
        )}
        <button
          type="button"
          aria-label="不再提示安装"
          onClick={dismiss}
          className="shrink-0 rounded-md p-1 text-faint transition-colors hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  );
}
