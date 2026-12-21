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

        <h3 className={h}>变化趋势与年际波动</h3>
        <p className={p}>
          单城页与推荐详情里的「变化与波动」是独立口径:NASA POWER 再分析格点(0.5°)1995–2024 逐日气温。「近 10 年较 30 年」= 2015–2024 年均温 − 1995–2024 年均温;「趋势」= 30 个年均温对年份的最小二乘斜率(℃/10 年,附标准误);「年际波动」= 30 个年均温的标准差(1σ);另列最暖 / 最冷年。
          它只描述变化、不参与宜居评分:城市间的趋势差异多在噪声内,年际波动又远大于趋势,拿它排序会制造虚假精确;也不做未来外推。极端日数不取自该格点(地形误差会被放大),用同一 ERA5 近 3 年数据在「逐月环境」表单列 ≥30℃ 日与 ≤0℃ 日。
        </p>

        <h3 className={h}>极端体感（站点日值）</h3>
        <p className={p}>
          单城页与推荐详情里的「极端体感」另用一套数据:NOAA GSOD 逐日站点观测(1995–2024),含日最高 / 最低温、日均露点与风速,每城匹配最近的中国大陆站。
          按距离与站城海拔差分四级(<b className="font-medium text-ink">市区站</b> ≤30 km 且高差 ≤300 m、近郊站 ≤50 km、参考站 ≤80 km、偏远参考站 &gt;80 km),高差按 6.5℃/km 订正气温、2℃/km 订正露点;年缺测超过 35 天或稳健离群年份剔除。
          <br />
          体感:白天热指数用 Rothfusz 公式,以当日最高温 + 日均露点算相对湿度(日均露点配午后高温,数值通常略偏高、偏保守);夜间热夜用当日最低温同法;风寒用最低温 + 风速。
          重现期为年极值 Gumbel 拟合的 2 / 5 / 10 / 20 年一遇水平。ENSO 相位按 NOAA CPC ONI 的夏季 JJA / 冬季 DJF ±0.5 分组,样本仅 4–5 个夏季,只作历史倾向参考。
          它不参与评分、不做逐日预报;参考站 / 偏远站与有效年份不足 20 年的城市会在面板里明确提示,硬条件筛选时也会被排除。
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
          <code className={code}>node scripts/fetch-city-data.mjs &lt;cityId&gt; &lt;lat&gt; &lt;lon&gt;</code> 新增城市时抓取数据;<code className={code}>node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/fetch-extremes.mjs</code> 重算极端体感。
        </p>

        <h3 className={h}>已知限制</h3>
        <p className={p}>
          站点只有 {CLIMATES.length} 座城市、且集中在市区代表点,叠加 DEM 平滑,小尺度山脊与谷地(尤其干热河谷)的数值是估计而非实测;极端体感的面板依赖最近的气象站,约四分之一城市(多为云南县市)站点在 50 km 外或海拔差过大,已标为参考站 / 偏远参考站,其数值只能粗估;城市档案为人工整理;所有内容仅作选城参考,不构成任何决策依据。
        </p>
      </div>
    </div>
  );
}
