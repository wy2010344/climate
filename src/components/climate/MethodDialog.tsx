/**
 * 数据与方法说明弹层:数据从哪来、两套口径为什么不能混算、图册怎么生成、如何复现。
 * 放在站内而不是只写 README,手机上也能直接翻;桌面端从侧栏「数据与方法」打开。
 */
"use client";

import { useEffect } from "react";
import { CLIMATES } from "@/lib/climate/cities";

export function MethodDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const h = "mt-4 text-[12.5px] font-semibold text-ink first:mt-0";
  const p = "mt-1 text-[12px] leading-relaxed text-muted";
  const code = "rounded bg-surface-mute px-1 py-0.5 font-mono text-[11px] text-ink";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button type="button" aria-label="关闭说明" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="method-title"
        className="safe-bottom relative z-10 max-h-[88dvh] w-full overflow-y-auto rounded-t-2xl border border-line bg-surface px-5 pb-6 pt-4 shadow-xl sm:mx-4 sm:max-w-xl sm:rounded-2xl sm:pb-5"
      >
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 id="method-title" className="text-[15px] font-semibold text-ink">
            数据与方法
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full border border-line text-[15px] leading-none text-muted hover:bg-surface-mute hover:text-ink"
            aria-label="关闭"
          >
            ×
          </button>
        </div>

        <h3 className={h}>数据来源</h3>
        <p className={p}>
          <b className="font-medium text-ink">气温</b>:Open-Meteo 历史天气接口(ERA5 再分析),1995–2024 共 30 年逐日值按自然月求平均。
          <br />
          <b className="font-medium text-ink">湿度 / 体感 / 降水 / 日照 / 大风</b>:同一接口近 3 年(2023–2025)逐日聚合,按自然月求平均,降水与日照已折成“平均每年该月总量”。
          <br />
          <b className="font-medium text-ink">PM2.5</b>:CAMS 近 3 年(2023–2025)月均,单位 μg/m³。
          <br />
          <b className="font-medium text-ink">城市档案</b>(人口、医疗、机场、铁路、房租、灾害)为公开资料人工整理,可能滞后,仅供参考。
          <br />
          <b className="font-medium text-ink">图册底图</b>:行政边界来自阿里云 DataV.GeoAtlas,高程来自 AWS Terrain Tiles,均在构建期写入等值线与分层设色底图;站点运行时不请求在线地图瓦片,放大后仍可离线读数。
        </p>

        <h3 className={h}>两套口径,不可直接混算</h3>
        <p className={p}>
          气温是 1995–2024 的 30 年气候态,湿度与环境量是 2023–2025 的 3 年近期值。界面里气温与湿度分开配色、分开坐标轴、分别标注,任何“综合分”都只在同一套口径内计算。
        </p>

        <h3 className={h}>宜居度怎么算</h3>
        <p className={p}>
          每座城市先按气温、湿度、雨日、日照、大风与水热匹配算气候分,再按当前权重合成物价、安全、便利、院落、种植、集市等维度,得到 0–100 分。图册的连续面不是给城市着色,而是把气象要素插值到栅格后,
          用<b className="font-medium text-ink">同一套函数逐像元</b>合成:气温先按 0.65 ℃/100 m 直减率扣掉地形影响再插值,再按真实 DEM 还原;高程还原用的是约 5 km 分辨率(4 格)的平滑 DEM,以保留干热河谷这类窄谷。
          「最低温 / 最高温」分别取全年最冷月的月平均最低温与最热月的月平均最高温。
        </p>

        <h3 className={h}>图册怎么生成</h3>
        <p className={p}>
          scripts/build-atlas.mjs 读取站点逐月场 → 插值成面 → marching squares 提等值线 → 分层设色 PNG → 像素探针二进制(probe.bin)。
          六省共用同一套色阶与探针字段,因此可横向比较;等值线、探针与色带都来自同一份栅格,读数与图面严格对应。全部资源预生成,离线可用。
        </p>

        <h3 className={h}>复现命令</h3>
        <p className={p}>
          <code className={code}>pnpm build:atlas</code> 重新生成六省图册资源; <code className={code}>pnpm verify:atlas</code> 校验宜居度面与评分模型一致;
          <code className={code}>node scripts/fetch-city-data.mjs &lt;cityId&gt; &lt;lat&gt; &lt;lon&gt;</code> 新增城市时抓取数据。
        </p>

        <h3 className={h}>已知限制</h3>
        <p className={p}>
          站点只有 {CLIMATES.length} 座城市、且集中在市区代表点,叠加 DEM 平滑,小尺度山脊与谷地(尤其干热河谷)的数值是估计而非实测;城市档案为人工整理;所有内容仅作选城参考,不构成任何决策依据。
        </p>
      </div>
    </div>
  );
}
