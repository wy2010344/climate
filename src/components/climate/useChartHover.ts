/**
 * 图表读数交互:桌面端鼠标悬停,触屏端点按或横向拖动。
 * 触屏没有真正的「悬停」,所以抬手后保留当前读数,再点别处切换;
 * 配合 SVG 上的 touch-action: pan-y,纵向滑动仍交给页面滚动,不会卡住。
 */
"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export function useChartHover({
  width,
  padL,
  padR,
}: {
  /** SVG viewBox 宽度,用于把屏幕坐标换算回图形坐标。 */
  width: number;
  /** 绘图区左右边界(图形坐标)。 */
  padL: number;
  padR: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  /** 记录正在按下的触点 / 笔尖;鼠标不参与(交给悬停)。 */
  const activePointer = useRef<number | null>(null);
  const slot = (width - padL - padR) / 12;

  const indexAt = (clientX: number, el: SVGSVGElement): number | null => {
    const box = el.getBoundingClientRect();
    if (box.width === 0) return null;
    const x = ((clientX - box.left) / box.width) * width;
    if (x < padL || x > width - padR) return null;
    return Math.min(11, Math.max(0, Math.floor((x - padL) / slot)));
  };

  /** 鼠标移动:移出绘图区就清空读数。 */
  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse") {
      setHover(indexAt(e.clientX, e.currentTarget));
      return;
    }
    if (activePointer.current !== e.pointerId) return;
    const i = indexAt(e.clientX, e.currentTarget);
    if (i !== null) setHover(i);
  };

  /** 触屏 / 笔按下:从按下位置开始读数,并捕获指针以便拖动。 */
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse") return;
    activePointer.current = e.pointerId;
    // 真实触摸一定有活动指针;合成事件 / 个别浏览器上可能抛 NotFoundError,忽略即可。
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    const i = indexAt(e.clientX, e.currentTarget);
    if (i !== null) setHover(i);
  };

  const endTouch = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (activePointer.current === e.pointerId) activePointer.current = null;
  };

  /** 鼠标离开才清空;触屏没有 leave 语义,读数保留到下次点按。 */
  const onPointerLeave = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse") setHover(null);
  };

  return {
    hover,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: endTouch,
      onPointerCancel: endTouch,
      onPointerLeave,
    },
  };
}
