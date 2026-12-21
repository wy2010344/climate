/**
 * 气候「极端体感」面板:日最高体感(热指数)与最低风寒的年极值、超阈值日数、热夜、
 * 热浪持续、重现期,以及按 ENSO 相位(ONI)分组的历史合成。
 *
 * 数据来自 NOAA GSOD 逐日站点观测(1995–2024,见 lib/climate/extremes.ts),
 * 与月均温 / 评分的 ERA5 口径不同,不参与评分;只描述气候统计,不做逐日预报。
 */
import {
  EXTREMES,
  EXTREMES_PERIOD,
  EXTREMES_RETURN_PERIODS,
  type ExtremeGrade,
} from "@/lib/climate/extremes";
import type { CityId } from "@/lib/climate/types";
import { cn } from "@/components/ui";

const GRADE_TEXT: Record<ExtremeGrade, string> = {
  city: "市区站",
  near: "近郊站",
  ref: "参考站",
  far: "偏远参考站",
};

const n1 = (v: number) => v.toFixed(1);
const rlAt = (rl: Array<number | null> | null, years: number) => {
  if (!rl) return "—";
  const i = EXTREMES_RETURN_PERIODS.indexOf(years as (typeof EXTREMES_RETURN_PERIODS)[number]);
  const v = i >= 0 ? rl[i] : null;
  return v == null ? "—" : `${v.toFixed(1)}℃`;
};
const gradeTone = (g: ExtremeGrade) =>
  g === "city" || g === "near" ? "border-line text-muted" : "border-acc-orange-fg/30 bg-acc-orange-bg text-acc-orange-fg";

function Cell({ label, value, sub, title }: { label: string; value: string; sub?: string; title?: string }) {
  return (
    <div title={title} className="rounded-lg border border-line bg-surface-mute/40 px-2.5 py-2">
      <div className="text-[10.5px] text-faint">{label}</div>
      <div className="mt-0.5 font-mono text-[14px] font-medium text-ink">{value}</div>
      {sub && <div className="mt-0.5 text-[10px] leading-snug text-faint">{sub}</div>}
    </div>
  );
}

export function ExtremesPanel({ id, wide = false }: { id: CityId; wide?: boolean }) {
  const e = EXTREMES[id];
  if (!e) return null;

  const h = e.hot;
  const c = e.cold;
  const lowSample = e.years < 20;
  const weakStation = e.grade === "ref" || e.grade === "far";

  const hotCells = [
    {
      label: "年最热日体感",
      value: `${n1(h.hiMax[2])}℃`,
      sub: `中位 ${n1(h.hiMax[0])} · P90 ${n1(h.hiMax[1])}`,
      title: "每年日最高体感(热指数)的最热一天:中位数 / 90 分位 / 30 年最高",
    },
    {
      label: "体感 ≥38℃ 日数",
      value: `${n1(h.days38)} 天/年`,
      sub: `≥40℃ ${n1(h.days40)} 天/年`,
      title: "年均日最高体感(热指数)达到 38℃ / 40℃ 的天数;热指数由最高温与日均露点算相对湿度后按 Rothfusz 公式得到,通常略偏保守(偏高)",
    },
    {
      label: "热夜",
      value: `${n1(h.hotNights)} 晚/年`,
      sub: "夜间体感 ≥28℃",
      title: "夜间体感 = 用当日最低温与湿度算的热指数;夜间降不下来是热浪里最难熬的部分",
    },
    {
      label: "热浪持续",
      value: `${h.longest} 天`,
      sub: `年均 ${n1(h.heatwaves)} 次 · 连续 ≥3 天 ≥38℃`,
      title: "热浪 = 连续 ≥3 天日最高体感 ≥38℃;显示 30 年中最长一次连续天数与年均次数",
    },
  ];

  const coldCells = [
    {
      label: "年最低风寒体感",
      value: `${n1(c.wcMin[2])}℃`,
      sub: `中位 ${n1(c.wcMin[0])} · P10 ${n1(c.wcMin[1])}`,
      title: "每年最低风寒体感(最低温 + 风速,>10℃ 或无风时按气温):中位数 / 10 分位 / 30 年最低",
    },
    {
      label: "10 年一遇最冷",
      value: rlAt(c.rl, 10),
      sub: `2 年 ${rlAt(c.rl, 2)} · 20 年 ${rlAt(c.rl, 20)}`,
      title: "年最低风寒的 Gumbel 重现水平:[2, 5, 10, 20] 年一遇",
    },
    {
      label: "霜冻日",
      value: `${n1(c.frostDays)} 天/年`,
      sub: "日最低温 ≤0℃",
      title: "年均日最低温 ≤0℃ 的天数(站点订正到城区海拔后)",
    },
    {
      label: "寒潮",
      value: `${n1(c.coldSpells)} 次/年`,
      sub: "48 小时最低温降 ≥8℃",
      title: "48 小时内日最低温降幅 ≥8℃ 的过程年均次数",
    },
  ];

  const ensoRows: Array<{ label: string; g: typeof e.enso.el }> = [
    { label: "厄尔尼诺", g: e.enso.el },
    { label: "中性", g: e.enso.ne },
    { label: "拉尼娜", g: e.enso.la },
  ];

  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
        <span className="text-[13px] font-medium text-ink">极端体感</span>
        <span className="text-[10px] text-faint">NOAA GSOD 站点 · {EXTREMES_PERIOD}</span>
      </div>

      <div className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-faint">
        <span className={cn("rounded-full border px-1.5 py-px", gradeTone(e.grade))}>
          {GRADE_TEXT[e.grade]} · {e.stationName} · {e.km} km
        </span>
        <span>
          海拔差 {e.elevDiff > 0 ? "+" : ""}
          {e.elevDiff} m{e.elevAdjusted ? "(已按直减率订正)" : ""}
        </span>
        <span>有效 {e.years} 年</span>
      </div>

      {(weakStation || lowSample) && (
        <p className="mb-2.5 rounded-lg border border-acc-orange-fg/30 bg-acc-orange-bg px-2.5 py-1.5 text-[10.5px] leading-relaxed text-acc-orange-fg">
          {weakStation && `最近站距城 ${e.km} km、与城区海拔差 ${Math.abs(e.elevDiff)} m，地形与气候未必代表城区，以下数值仅供粗估。`}
          {lowSample && ` 有效样本仅 ${e.years} 年（站点停更或启用晚），极值重现期参考性有限。`}
        </p>
      )}

      <div className="mb-1 text-[10.5px] font-medium text-muted">怕热看</div>
      <div className={cn("grid gap-2", wide ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>
        {hotCells.map((cell) => (
          <Cell key={cell.label} {...cell} />
        ))}
      </div>

      <div className="mb-1 mt-3 text-[10.5px] font-medium text-muted">怕冷看</div>
      <div className={cn("grid gap-2", wide ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>
        {coldCells.map((cell) => (
          <Cell key={cell.label} {...cell} />
        ))}
      </div>

      <div className="mt-3 rounded-lg border border-line bg-surface-mute/30 px-2.5 py-2">
        <div className="mb-1.5 text-[10.5px] font-medium text-muted">
          ENSO 相位下的大致倾向 <span className="font-normal text-faint">按夏季 JJA / 冬季 DJF 的 ONI ±0.5 分组，样本有限</span>
        </div>
        <div className="grid gap-1.5 sm:grid-cols-3">
          {ensoRows.map((row) => (
            <div key={row.label} className="rounded-md border border-line bg-surface px-2 py-1.5 text-[10.5px] leading-relaxed">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium text-ink">{row.label}</span>
                <span className="font-mono text-[9.5px] text-faint">
                  夏 {row.g.n} 年 / 冬 {row.g.nw} 年
                </span>
              </div>
              <div className="mt-0.5 text-muted">
                最热日 <span className="font-mono text-ink">{row.g.hi == null ? "—" : `${n1(row.g.hi)}℃`}</span>
                <span className="mx-1 text-faint">·</span>
                最低风寒 <span className="font-mono text-ink">{row.g.wc == null ? "—" : `${n1(row.g.wc)}℃`}</span>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-1.5 text-[10px] leading-relaxed text-faint">
          ENSO 影响高度依赖区域、季节与事件类型，这里只是历史年份的分组均值，不是预测；厄尔尼诺与拉尼娜年的样本各只有 4–5 个夏季。
        </p>
      </div>

      <p className="mt-2 text-[10.5px] leading-relaxed text-faint">
        体感：白天 = 最高温 + 日均露点算出的湿度，按 Rothfusz 热指数（日均配午后高温，数值通常略偏高）；夜间 = 最低温同法；风寒 = 最低温 + 风速。
        重现期为年极值 Gumbel 拟合的 2 / 5 / 10 / 20 年一遇水平，不是逐日预报；不参与评分，与月均温的 ERA5 口径分开看。
      </p>
    </section>
  );
}
