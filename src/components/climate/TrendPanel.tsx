/**
 * 气候「变化与波动」面板:近 10 年较 30 年偏差、线性趋势、年际波动、最暖 / 最冷年。
 *
 * 数据来自 NASA POWER 再分析格点(1995–2024,见 lib/climate/trends.ts),与月均温 / 评分的
 * ERA5 口径分开标注、不参与评分;年际波动远大于城市间趋势差异,因此只作描述、不做未来外推。
 */
import { TREND_BASE, TREND_RECENT, TRENDS } from "@/lib/climate/trends";
import type { CityId } from "@/lib/climate/types";
import { cn } from "@/components/ui";

const signed = (v: number, digits = 1) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(digits)}`;

/** 偏暖用暖色、偏冷用冷色,量级接近 0 时保持中性。 */
function tempTone(v: number) {
  if (Math.abs(v) < 0.05) return "text-ink";
  return v > 0 ? "text-acc-orange-fg" : "text-acc-blue-fg";
}

export function TrendPanel({ id, wide = false }: { id: CityId; wide?: boolean }) {
  const t = TRENDS[id];
  const cells: Array<{ label: string; value: string; sub?: string; tone?: string; title: string }> = [
    {
      label: "近10年较30年",
      value: `${signed(t.delta10)}℃`,
      sub: `${TREND_RECENT} 相对 ${TREND_BASE}`,
      tone: tempTone(t.delta10),
      title: `近 10 年(${TREND_RECENT})年均温 − 30 年(${TREND_BASE})年均温`,
    },
    {
      label: "线性趋势",
      value: `${signed(t.trend)}℃/10年`,
      sub: `标准误 ±${t.trendSe.toFixed(2)}℃`,
      tone: tempTone(t.trend),
      title: "30 个年均温对年份做最小二乘回归的斜率;± 为标准误(城市间差异大多在噪声内)",
    },
    {
      label: "年际波动",
      value: `±${t.sigma.toFixed(1)}℃`,
      sub: "1σ · 单年偏离常年",
      tone: "text-ink",
      title: "30 个年均温的样本标准差:任一年相对 30 年均值,典型偏离约 ±σ",
    },
    {
      label: "最暖 / 最冷年",
      value: `${t.warmestYear} ${signed(t.warmestAnom)}°`,
      sub: `${t.coldestYear} ${signed(t.coldestAnom)}°`,
      tone: "text-ink",
      title: `相对 ${TREND_BASE} 年均值最暖 / 最冷的年份及其距平`,
    },
  ];

  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="text-[13px] font-medium text-ink">变化与波动</span>
        <span className="text-[10px] text-faint">NASA POWER 再分析 · {TREND_BASE}</span>
      </div>
      <div className={cn("grid gap-2", wide ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>
        {cells.map((c) => (
          <div key={c.label} title={c.title} className="rounded-lg border border-line bg-surface-mute/40 px-2.5 py-2">
            <div className="text-[10.5px] text-faint">{c.label}</div>
            <div className={cn("mt-0.5 font-mono text-[14px] font-medium", c.tone ?? "text-ink")}>{c.value}</div>
            {c.sub && <div className="mt-0.5 text-[10px] leading-snug text-faint">{c.sub}</div>}
          </div>
        ))}
      </div>
      <p className="mt-2 text-[10.5px] leading-relaxed text-faint">
        距平、趋势与波动由 NASA POWER 再分析格点的逐日气温在 1995–2024 内自洽计算,与月均温 / 评分的 ERA5 口径分开、不参与评分。
        年际波动通常大于城市间的趋势差异,趋势不做未来外推。
      </p>
    </section>
  );
}
