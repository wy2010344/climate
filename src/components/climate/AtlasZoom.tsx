/**
 * 图册缩放 / 平移的手势层。
 *
 * 图册是预生成的 SVG(viewBox 固定),这里只维护一个作用于内容分组的仿射变换
 * `translate(tx ty) scale(k)`:世界坐标(原 viewBox 坐标)→ 当前 viewBox 坐标。
 * 探针读数、等值线标注、城市点都按同一套变换换算,保证「看到的颜色」与「读到的数」还是同一处。
 *
 * 交互:
 *   - 滚轮 / 触控板捏合:以光标位置为锚点缩放;
 *   - 双指捏合:以两指中点为锚点缩放并跟着平移;
 *   - 放大后拖动 / 单指拖动:平移,边界夹紧不露出图外空白;
 *   - 未拖动就抬手:仍按「点按读数」处理(由调用方 onTap 决定固定)。
 *
 * 文字标注在组件里做 `scale(1 / k)` 反向缩放,放大时字号与线宽保持可读;
 * 底图与等值线是矢量 / 预生成栅格,放大后由浏览器重采样。
 */
"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { useAtlasColors } from "./atlasShared";

export interface ZoomTransform {
  k: number;
  tx: number;
  ty: number;
}

export interface ViewSize {
  w: number;
  h: number;
}

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 5;

const IDENTITY: ZoomTransform = { k: 1, tx: 0, ty: 0 };
const MOVE_THRESHOLD = 4;

/** 指针坐标 → SVG viewBox 坐标(对应 preserveAspectRatio="xMidYMid meet")。 */
function clientToViewBox(svg: SVGSVGElement, view: ViewSize, clientX: number, clientY: number) {
  const rect = svg.getBoundingClientRect();
  const scale = Math.min(rect.width / view.w, rect.height / view.h);
  if (!Number.isFinite(scale) || scale <= 0) return null;
  const ox = (rect.width - view.w * scale) / 2;
  const oy = (rect.height - view.h * scale) / 2;
  return { x: (clientX - rect.left - ox) / scale, y: (clientY - rect.top - oy) / scale, scale };
}

function clampZoom(z: ZoomTransform, view: ViewSize): ZoomTransform {
  const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z.k));
  return {
    k,
    tx: Math.min(0, Math.max(view.w * (1 - k), z.tx)),
    ty: Math.min(0, Math.max(view.h * (1 - k), z.ty)),
  };
}

function zoomAround(z: ZoomTransform, factor: number, vx: number, vy: number, view: ViewSize): ZoomTransform {
  const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z.k * factor));
  const ratio = k / z.k;
  return clampZoom({ k, tx: vx - (vx - z.tx) * ratio, ty: vy - (vy - z.ty) * ratio }, view);
}

interface UseAtlasZoomOptions {
  svgRef: RefObject<SVGSVGElement | null>;
  contRef: RefObject<HTMLDivElement | null>;
  view: ViewSize;
  /** 数据就绪后才挂滚轮监听(加载态没有 SVG)。 */
  enabled: boolean;
  /** 切换省份 / 拼合模式时归位。 */
  resetKey: string;
  onHover: (clientX: number, clientY: number) => void;
  onTap: (clientX: number, clientY: number) => void;
  onLeave: () => void;
  /** 开始缩放 / 平移时调用:清掉悬停或固定的读数,避免浮层停在旧位置。 */
  onClear: () => void;
}

interface Gesture {
  moved: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  pinch: { dist: number; center: { x: number; y: number }; zoom: ZoomTransform } | null;
}

export function useAtlasZoom(options: UseAtlasZoomOptions) {
  const { svgRef, contRef, view, enabled, resetKey, onHover, onTap, onLeave, onClear } = options;

  const [zoom, setZoom] = useState<ZoomTransform>(IDENTITY);
  const zoomRef = useRef<ZoomTransform>(IDENTITY);
  const viewRef = useRef(view);
  viewRef.current = view;
  const cbRef = useRef({ onHover, onTap, onLeave, onClear });
  cbRef.current = { onHover, onTap, onLeave, onClear };

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);

  const commit = useCallback((next: ZoomTransform) => {
    const clamped = clampZoom(next, viewRef.current);
    zoomRef.current = clamped;
    setZoom(clamped);
  }, []);

  // 切换省份 / 拼合模式:归位到 1×。
  useEffect(() => {
    pointers.current.clear();
    gesture.current = null;
    if (zoomRef.current !== IDENTITY) {
      zoomRef.current = IDENTITY;
      setZoom(IDENTITY);
    }
  }, [resetKey]);

  // 滚轮缩放需要非被动监听才能 preventDefault,直接挂在容器上。
  useEffect(() => {
    const el = contRef.current;
    if (!enabled || !el) return;
    const onWheel = (e: WheelEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      e.preventDefault();
      const v = clientToViewBox(svg, viewRef.current, e.clientX, e.clientY);
      if (!v) return;
      // deltaMode=1 是行滚动,换算成像素量级;触控板捏合通常是小 delta。
      const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
      const factor = Math.exp(-delta * 0.0016);
      cbRef.current.onClear();
      commit(zoomAround(zoomRef.current, factor, v.x, v.y, viewRef.current));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [enabled, commit, contRef, svgRef]);

  /** 屏幕坐标 → 世界坐标(即建造图册时的 viewBox 坐标),供探针读数使用。 */
  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current;
      if (!svg) return null;
      const v = clientToViewBox(svg, viewRef.current, clientX, clientY);
      if (!v) return null;
      const z = zoomRef.current;
      return { x: (v.x - z.tx) / z.k, y: (v.y - z.ty) / z.k };
    },
    [svgRef],
  );

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const map = pointers.current;
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 合成事件下没有活动指针,忽略 */
    }
    if (map.size === 1) {
      gesture.current = {
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        pinch: null,
      };
    } else if (map.size === 2) {
      const [a, b] = [...map.values()];
      const svg = svgRef.current;
      const mid = svg ? clientToViewBox(svg, viewRef.current, (a.x + b.x) / 2, (a.y + b.y) / 2) : null;
      gesture.current = {
        moved: true,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        pinch: {
          dist: Math.hypot(b.x - a.x, b.y - a.y) || 1,
          center: mid ? { x: mid.x, y: mid.y } : { x: viewRef.current.w / 2, y: viewRef.current.h / 2 },
          zoom: zoomRef.current,
        },
      };
      cbRef.current.onClear();
    }
  };

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    const map = pointers.current;
    if (!map.has(e.pointerId)) {
      if (e.pointerType === "mouse") cbRef.current.onHover(e.clientX, e.clientY);
      return;
    }
    map.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;

    if (map.size >= 2 && g.pinch) {
      const [a, b] = [...map.values()];
      const svg = svgRef.current;
      if (!svg) return;
      const mid = clientToViewBox(svg, viewRef.current, (a.x + b.x) / 2, (a.y + b.y) / 2);
      if (!mid) return;
      const base = g.pinch.zoom;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      const k = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, base.k * (dist / g.pinch.dist)));
      // 双指初始中点下方的世界点,始终跟随当前中点。
      const wx = (g.pinch.center.x - base.tx) / base.k;
      const wy = (g.pinch.center.y - base.ty) / base.k;
      commit(clampZoom({ k, tx: mid.x - k * wx, ty: mid.y - k * wy }, viewRef.current));
      return;
    }

    if (map.size !== 1) return;
    const dxPx = e.clientX - g.lastX;
    const dyPx = e.clientY - g.lastY;
    g.lastX = e.clientX;
    g.lastY = e.clientY;
    if (!g.moved) {
      if (Math.hypot(e.clientX - g.startX, e.clientY - g.startY) <= MOVE_THRESHOLD) return;
      g.moved = true;
      cbRef.current.onClear();
    }
    const z = zoomRef.current;
    if (z.k <= ZOOM_MIN) return;
    const svg = svgRef.current;
    if (!svg) return;
    const v = clientToViewBox(svg, viewRef.current, e.clientX, e.clientY);
    if (!v) return;
    commit(clampZoom({ k: z.k, tx: z.tx + dxPx / v.scale, ty: z.ty + dyPx / v.scale }, viewRef.current));
  };

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    const map = pointers.current;
    const g = gesture.current;
    const had = map.delete(e.pointerId);
    if (map.size >= 1) {
      // 多指中抬起一根:以剩下的那根重新起算拖动,避免坐标跳变。
      const [rest] = [...map.values()];
      gesture.current = {
        moved: true,
        startX: rest.x,
        startY: rest.y,
        lastX: rest.x,
        lastY: rest.y,
        pinch: null,
      };
      return;
    }
    gesture.current = null;
    if (had && g && !g.moved && e.type !== "pointercancel") cbRef.current.onTap(e.clientX, e.clientY);
  };

  const onPointerLeave = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "mouse" && pointers.current.size === 0) cbRef.current.onLeave();
  };

  const zoomAtCenter = (factor: number) => {
    const { w, h } = viewRef.current;
    cbRef.current.onClear();
    commit(zoomAround(zoomRef.current, factor, w / 2, h / 2, viewRef.current));
  };

  const zoomIn = () => zoomAtCenter(1.5);
  const zoomOut = () => zoomAtCenter(1 / 1.5);
  const reset = () => {
    cbRef.current.onClear();
    commit(IDENTITY);
  };

  return {
    zoom,
    clientToWorld,
    zoomIn,
    zoomOut,
    reset,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave },
  };
}

/** 图册右上角的缩放控件(与图例同纸色)。 */
export function AtlasZoomControls({
  zoom,
  onZoomIn,
  onZoomOut,
  onReset,
}: {
  zoom: ZoomTransform;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
}) {
  const { C } = useAtlasColors();
  const atMin = zoom.k <= ZOOM_MIN + 1e-6;
  const atMax = zoom.k >= ZOOM_MAX - 1e-6;
  const btn = "flex h-7 w-7 items-center justify-center text-[15px] leading-none transition-colors disabled:opacity-35";
  return (
    <div
      className="absolute right-3 top-3 z-10 flex items-center overflow-hidden rounded-md border shadow-sm"
      style={{ background: `${C.paper}f2`, borderColor: C.line }}
    >
      <button type="button" aria-label="缩小图册" title="缩小" onClick={onZoomOut} disabled={atMin} className={btn} style={{ color: C.label }}>
        −
      </button>
      <button
        type="button"
        aria-label="恢复原始比例"
        title="恢复原始比例"
        onClick={onReset}
        disabled={atMin}
        className="h-7 min-w-[42px] border-x px-1.5 font-mono text-[10px]"
        style={{ borderColor: C.line, color: atMin ? C.lineStrong : C.label }}
      >
        {zoom.k.toFixed(1)}×
      </button>
      <button type="button" aria-label="放大图册" title="放大" onClick={onZoomIn} disabled={atMax} className={btn} style={{ color: C.label }}>
        +
      </button>
    </div>
  );
}
