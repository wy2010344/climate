/**
 * PWA 更新提示。
 * 采用 prompt 模式而不是静默 autoUpdate:新 Service Worker 下载完成后先问一句,
 * 用户点「立即更新」才刷新接管,避免旧页面在后台被静默换掉导致状态丢失。
 */
"use client";

import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      console.error("Service Worker 注册失败", error);
    },
  });

  // 「已可离线」是提示性的,4 秒后自动收起;「有新版本」保留到用户处理。
  useEffect(() => {
    if (!offlineReady) return;
    const timer = window.setTimeout(() => setOfflineReady(false), 4000);
    return () => window.clearTimeout(timer);
  }, [offlineReady, setOfflineReady]);

  if (!needRefresh && !offlineReady) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] flex justify-center px-3"
      style={{ paddingTop: "calc(0.5rem + env(safe-area-inset-top, 0px))" }}
    >
      <div className="pointer-events-auto flex max-w-md flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-line bg-surface px-3 py-2 shadow-lg">
        {needRefresh ? (
          <>
            <span className="text-[12px] text-ink">
              有新版本可用<span className="text-faint"> · 更新后图册缓存同步刷新</span>
            </span>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void updateServiceWorker(true)}
                className="rounded-md bg-foreground px-2.5 py-1 text-[11.5px] font-medium text-background"
              >
                立即更新
              </button>
              <button
                type="button"
                onClick={() => setNeedRefresh(false)}
                className="rounded-md border border-line px-2 py-1 text-[11.5px] text-muted hover:text-ink"
              >
                稍后
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="text-[12px] text-ink">应用与六省数据已缓存<span className="text-faint"> · 看过的图册离线可用</span></span>
            <button
              type="button"
              onClick={() => setOfflineReady(false)}
              className="ml-auto rounded-md border border-line px-2 py-1 text-[11.5px] text-muted hover:text-ink"
            >
              知道了
            </button>
          </>
        )}
      </div>
    </div>
  );
}
