/**
 * 旅居推荐排行:按某一偏好维度(综合 / 避暑 / 避寒 / 多日照 / 少雨 / 怕风)对全部候选城市排序,
 * 左侧榜单 + 右侧选中城市详情(逐月舒适度日历 + 六维指标)。
 * 支持按「旅居时段」只看某几个月的舒适度(日历同步高亮),并支持机场 / 铁路 / 医院 / 租金 / 海拔 / 灾害等硬条件筛选。
 */
"use client";

import { useMemo, useState } from "react";
import { CLIMATES } from "@/lib/climate/cities";
import { URBAN } from "@/lib/climate/archive";
import {
  NO_HARD_FILTERS,
  matchesHardFilters,
  type HardFilters,
} from "@/lib/climate/filters";
import { monthSequence } from "@/lib/climate/month";
import {
  DEFAULT_WEIGHTS,
  DIMENSIONS,
  normalizedWeights,
  periodComfort,
  periodOverall,
  scoreAll,
  scoreOf,
  type CityScore,
  type ComfortWeights,
  type DimKey,
} from "@/lib/climate/score";
import type { CityId } from "@/lib/climate/types";
import { cn } from "@/components/ui";
import { ComfortCalendar } from "./ComfortCalendar";
import { HardFiltersPanel } from "./HardFilters";

/** 旅居时段:从 start 月起连续 span 个月(可跨年)。span=12 视同全年。 */
interface Period {
  start: number;
  span: number;
}
const FULL_YEAR: Period = { start: 1, span: 12 };
const PERIOD_PRESETS: Array<{ key: string; label: string; period: Period }> = [
  { key: "year", label: "全年", period: FULL_YEAR },
  { key: "summer", label: "盛夏 7–8 月", period: { start: 7, span: 2 } },
  { key: "winter", label: "避寒 12–2 月", period: { start: 12, span: 3 } },
];
const CLIMATE_DIMS: ReadonlySet<DimKey> = new Set<DimKey>([
  "overall",
  "summer",
  "winter",
  "sunny",
  "dry",
  "calm",
]);

function monthsOfPeriod(p: Period): number[] {
  return monthSequence(p.start).slice(0, p.span);
}

/** 7–8 月 / 12–2 月 / 全年。 */
function periodText(months: number[]): string {
  if (months.length >= 12) return "全年";
  return months.length === 1 ? `${months[0]} 月` : `${months[0]}–${months[months.length - 1]} 月`;
}

function presetKeyOf(p: Period): string | null {
  return (
    PERIOD_PRESETS.find(
      (x) => x.period.span === p.span && (p.span === 12 || x.period.start === p.start),
    )?.key ?? null
  );
}

/** 当前维度在指定旅居时段下的取值;months 为 null 时沿用原有全年口径。 */
function dimValue(s: CityScore, dim: DimKey, months: number[] | null, weights: ComfortWeights): number {
  if (!months) return s[dim];
  if (dim === "overall") return periodOverall(s, weights, months);
  if (dim === "summer" || dim === "winter") return periodComfort(s, months);
  if (dim === "sunny" || dim === "dry" || dim === "calm") {
    const key = dim === "sunny" ? "sun" : dim === "dry" ? "rain" : "wind";
    const set = new Set(months);
    const picked = s.months.filter((m) => set.has(m.m));
    return (
      Math.round((picked.reduce((sum, m) => sum + m[key], 0) / Math.max(1, picked.length)) * 10) / 10
    );
  }
  return s[dim];
}

function barColor(v: number) {
  const hue = Math.max(0, Math.min(130, (v - 45) * 2.6));
  return `hsl(${hue.toFixed(0)} 60% 45%)`;
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ v: T; label: string }>;
}) {
  return (
    <div className="inline-flex flex-wrap rounded-lg border border-line bg-surface-mute/60 p-0.5">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          onClick={() => onChange(o.v)}
          className={cn(
            "rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors",
            value === o.v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 权重滑块的十三项要素:气候七项 + 生活三项 + 院落三项。 */
const WEIGHT_GROUPS: Array<{ title: string; items: Array<{ key: keyof ComfortWeights; label: string }> }> = [
  {
    title: "气候(逐月舒适度)",
    items: [
      { key: "thermal", label: "气温舒适" },
      { key: "rain", label: "雨日" },
      { key: "humidity", label: "湿度" },
      { key: "wind", label: "大风" },
      { key: "heat", label: "酷热" },
      { key: "frost", label: "霜冻" },
      { key: "sun", label: "日照" },
    ],
  },
  {
    title: "生活(事实值规则换算)",
    items: [
      { key: "cost", label: "物价" },
      { key: "safety", label: "安全" },
      { key: "convenience", label: "便利" },
    ],
  },
  {
    title: "院落与集市(想找院子种花草就调高)",
    items: [
      { key: "courtyard", label: "院落可得" },
      { key: "planting", label: "种植条件" },
      { key: "market", label: "集市快递" },
    ],
  },
];

/** 自定义权重:滑块只调相对比例,右侧显示归一后的真实占比。 */
function WeightPanel({
  weights,
  onChange,
}: {
  weights: ComfortWeights;
  onChange: (w: ComfortWeights) => void;
}) {
  const pct = normalizedWeights(weights);
  const changed = WEIGHT_GROUPS.flatMap((g) => g.items).some((it) => weights[it.key] !== DEFAULT_WEIGHTS[it.key]);
  const lifeShare = (pct.cost + pct.safety + pct.convenience + pct.courtyard + pct.planting + pct.market) * 100;
  const defPct = normalizedWeights(DEFAULT_WEIGHTS);
  const defClimate =
    (defPct.thermal + defPct.rain + defPct.humidity + defPct.wind + defPct.heat + defPct.frost + defPct.sun) * 100;
  return (
    <details className="mt-3 rounded-xl border border-line bg-surface">
      <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-2 gap-y-1 px-3 py-2 text-[12px] font-medium text-ink">
        自定义权重
        <span className="text-[10.5px] font-normal text-faint">
          {changed
            ? `已偏离默认比例,榜单与单城分数随之重算(气候占 ${(100 - lifeShare).toFixed(0)}%)`
            : `默认:气候约 ${defClimate.toFixed(0)}%、生活与院落约 ${(100 - defClimate).toFixed(0)}%;想找院子种花草就把「院落可得」拉高,想穷游就把物价拉高`}
        </span>
      </summary>
      {WEIGHT_GROUPS.map((g) => (
        <div key={g.title} className="px-3">
          <div className="mt-1.5 text-[10px] font-medium text-faint">{g.title}</div>
          <div className="grid gap-x-5 gap-y-2 pt-1 sm:grid-cols-2">
            {g.items.map((it) => (
              <label key={it.key} className="flex items-center gap-2">
                <span className="w-14 shrink-0 text-[11px] text-muted">{it.label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={weights[it.key]}
                  onChange={(e) => onChange({ ...weights, [it.key]: Number(e.target.value) })}
                  className="h-1 flex-1 cursor-pointer accent-ink"
                />
                <span className="w-9 shrink-0 text-right font-mono text-[11px] text-ink">
                  {(pct[it.key] * 100).toFixed(0)}%
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-2.5 pt-2">
        <p className="flex-1 text-[10px] leading-relaxed text-faint">
          滑块只是相对比例,系统自动归一,全部调大不影响结果。物价按房租中位数换算,便利按机场 / 铁路 / 三级医院折算,
          安全按地震、台风、地质灾害扣分;院落可得按城区人口与租金、种植条件按无霜期 / 日照 / 年降水、集市快递按人口与
          铁路机场折算,规则见 lib/climate/score.ts。图册的连续等值面是预生成栅格,只反映气候项。
        </p>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_WEIGHTS)}
          disabled={!changed}
          className="rounded-md border border-line px-2 py-0.5 text-[11px] text-muted transition-colors hover:text-ink disabled:opacity-40"
        >
          恢复默认
        </button>
      </div>
    </details>
  );
}

const MEDAL = ["bg-acc-yellow-fg text-black", "bg-muted/40 text-ink", "bg-acc-orange-fg/70 text-black"];

function Detail({
  id,
  weights,
  windowMonths,
}: {
  id: CityId;
  weights: ComfortWeights;
  windowMonths: number[] | null;
}) {
  const score = useMemo(() => scoreOf(id, weights), [id, weights]);
  const periodC = windowMonths ? periodComfort(score, windowMonths) : null;
  const dims: Array<{ key: DimKey; label: string }> = [
    { key: "overall", label: "综合" },
    { key: "summer", label: "避暑" },
    { key: "winter", label: "避寒" },
    { key: "sunny", label: "多日照" },
    { key: "dry", label: "少雨" },
    { key: "calm", label: "怕风" },
    { key: "cost", label: "物价" },
    { key: "safety", label: "安全" },
    { key: "convenience", label: "便利" },
    { key: "courtyard", label: "院落可得" },
    { key: "planting", label: "种植条件" },
    { key: "market", label: "集市快递" },
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-ink">{score.name}</h3>
          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">{score.region}</span>
          <span className="font-mono text-[10.5px] text-faint">海拔 {score.elevation} m</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="rounded-md bg-acc-green-bg px-2 py-0.5 text-[11px] font-medium text-acc-green-fg">{score.climateTag}</span>
          <span className="rounded-md bg-acc-blue-bg px-2 py-0.5 text-[11px] font-medium text-acc-blue-fg">{score.rainTag}</span>
          <span className="rounded-md bg-surface-mute px-2 py-0.5 text-[11px] text-muted">舒适月 {score.goodMonths}/12</span>
        </div>
        <p className="mt-1.5 font-mono text-[10.5px] text-faint">
          城区约 {URBAN[id].pop} 万人 · 建成区约 {URBAN[id].area} km²
        </p>

        {windowMonths && periodC != null && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-surface-mute/40 px-2.5 py-1.5 text-[11px]">
            <span className="text-faint">所选时段 {periodText(windowMonths)}</span>
            <span className="text-muted">
              气候均分 <b className="font-mono font-semibold text-ink">{periodC.toFixed(1)}</b>
            </span>
            <span className="text-muted">
              时段综合 <b className="font-mono font-semibold text-ink">{periodOverall(score, weights, windowMonths).toFixed(1)}</b>
            </span>
            <span className="ml-auto text-[10px] text-faint">下方 12 项指标为全年口径</span>
          </div>
        )}

        <div className="mt-3 grid grid-cols-3 gap-2">
          {dims.map((d) => {
            const v = (score as Record<DimKey, number>)[d.key];
            return (
              <div key={d.key} className="rounded-lg border border-line bg-surface-mute/40 px-2.5 py-1.5">
                <div className="text-[10.5px] text-faint">{d.label}</div>
                <div className="mt-0.5 font-mono text-[15px] font-medium text-ink">{v.toFixed(1)}</div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-mute">
                  <div className="h-full rounded-full" style={{ width: `${v}%`, backgroundColor: barColor(v) }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <ComfortCalendar score={score} highlight={windowMonths ?? undefined} />

      {/* 院落与邻里无法用公开数据打分,只给一份实地核验清单,避免分数制造虚假精确感。 */}
      <details className="rounded-xl border border-line bg-surface">
        <summary className="cursor-pointer px-3 py-2 text-[12px] font-medium text-ink">
          院落 / 邻里实地核验清单
          <span className="ml-1.5 text-[10.5px] font-normal text-faint">付费签字前逐条确认</span>
        </summary>
        <ul className="list-disc space-y-1 px-6 pb-3 pt-1 text-[11px] leading-relaxed text-muted">
          <li>权属与租期:宅基地 / 农房能否出租、租期多久、违约与续租条款。</li>
          <li>边界与共用:院墙、通道、排水、采光、树木归属写进合同。</li>
          <li>邻里:隔壁是否常住、有无养殖 / 作坊噪声、村规民约、是否曾有纠纷。</li>
          <li>种植:土层厚度、是否水泥硬化、灌溉水源、冬季日照是否被遮挡。</li>
          <li>集市快递:快递能否到院、最近菜市场与卫生室多远、赶集是哪几天。</li>
        </ul>
      </details>
      <p className="text-[10.5px] leading-relaxed text-faint">
        评分模型:月均温用 1995–2024 共 30 年均值;体感、湿度、雨日、日照、大风、高温、霜冻用 2023–2025 近年逐月数据。
        各子项归一到 0–100 后按上方权重合成逐月舒适度,拖动滑块即可改比例(默认气温 0.38、雨日 0.20、湿度 0.14、风 0.08、高温 0.08、霜冻 0.06、日照 0.06)。
      </p>
    </div>
  );
}

export function RankView({
  selected,
  onSelect,
  dim,
  onDim,
  weights,
  onWeights,
  hard,
  onHard,
}: {
  selected: CityId;
  onSelect: (id: CityId) => void;
  /** 当前偏好维度:与地图上的「宜居」图层共用同一个。 */
  dim: DimKey;
  onDim: (d: DimKey) => void;
  /** 自定义权重:与单城 / 日历共用,保证全站同一套算法。 */
  weights: ComfortWeights;
  onWeights: (w: ComfortWeights) => void;
  /** 硬条件:与城市抽屉共用同一份,一票否决。 */
  hard: HardFilters;
  onHard: (h: HardFilters) => void;
}) {
  const [period, setPeriod] = useState<Period>(FULL_YEAR);
  const months = useMemo(() => monthsOfPeriod(period), [period]);
  /** 非全年时用于排序与日历高亮;全年时为 null(沿用原有全年口径)。 */
  const periodMonths = period.span < 12 ? months : null;
  const active = DIMENSIONS.find((d) => d.key === dim)!;
  const scoreList = useMemo(() => scoreAll(undefined, weights), [weights]);

  const ranked = useMemo(
    () =>
      scoreList
        .filter((c) => matchesHardFilters(c, hard))
        .map((c) => ({ c, v: dimValue(c, dim, periodMonths, weights) }))
        .sort((a, b) => b.v - a.v),
    [scoreList, hard, dim, periodMonths, weights],
  );

  const periodPreset = presetKeyOf(period);
  const valueLabel = periodMonths && CLIMATE_DIMS.has(dim) ? "时段均分" : active.label;

  const updatePeriod = (next: Period) => setPeriod(next.span >= 12 ? FULL_YEAR : next);

  return (
    <div className="safe-bottom mx-auto max-w-5xl px-5 py-6 sm:px-8">
      <header className="mb-4">
        <h2 className="text-xl font-semibold tracking-tight text-ink">旅居推荐排行</h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-faint">
          按你的偏好给 {CLIMATES.length} 城打分排序。当前维度:{active.label}——{active.desc}。点榜单里的城市可看右侧详情。
        </p>
        {["overall", "summer", "winter", "sunny", "dry", "calm"].includes(dim) ? (
          <p className="mt-1 text-[12px] leading-relaxed text-faint">
            这一列分数已经画成了云南全境的连续宜居度面:切到「地图 · 宜居」图层,同一个维度会以等值线加色带呈现,
            鼠标移到任意位置都能读出该点的分项,不止这 {CLIMATES.length} 个点。
          </p>
        ) : (
          <p className="mt-1 text-[12px] leading-relaxed text-faint">
            这一维来自各城的事实值(租金 / 人口 / 风险 / 机场铁路医院),按固定规则换算成 0–100,只有这 {CLIMATES.length} 个点,
            图册没有对应的连续等值面。
          </p>
        )}
        <div className="mt-3 space-y-2">
          <div>
            <Segmented<DimKey>
              value={dim}
              onChange={onDim}
              options={DIMENSIONS.map((d) => ({ v: d.key, label: d.label }))}
            />
          </div>

          {/* 旅居时段:只看某几个月的舒适度 */}
          <div className="rounded-xl border border-line bg-surface p-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
              <span className="text-[12px] font-medium text-ink">旅居时段</span>
              {PERIOD_PRESETS.map((p) => {
                const on = periodPreset === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => updatePeriod(p.period)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] transition-colors",
                      on ? "border-transparent bg-ink text-white" : "border-line text-muted hover:text-ink",
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
              <span aria-hidden className="mx-0.5 h-4 w-px bg-line-strong" />
              <label className="flex items-center gap-1 text-[10.5px] text-faint">
                起始
                <select
                  value={period.start}
                  onChange={(e) => updatePeriod({ ...period, start: Number(e.target.value) })}
                  className="rounded-md border border-line bg-surface px-1 py-0.5 font-mono text-[10.5px] text-ink outline-none focus:border-line-strong"
                  aria-label="时段起始月"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                    <option key={m} value={m}>
                      {m} 月
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1 text-[10.5px] text-faint">
                持续
                <select
                  value={period.span}
                  onChange={(e) => updatePeriod({ ...period, span: Number(e.target.value) })}
                  className="rounded-md border border-line bg-surface px-1 py-0.5 font-mono text-[10.5px] text-ink outline-none focus:border-line-strong"
                  aria-label="时段持续月数"
                >
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} 个月
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="mt-1.5 text-[10.5px] leading-relaxed text-faint">
              {periodMonths
                ? `当前按 ${periodText(periodMonths)} 排序:综合分的气候项取该时段平均舒适度后再按权重合成;多日照 / 少雨 / 怕风取该时段对应子项均值;物价等非气候维度不随时段变化。右侧日历同步高亮所选月份。`
                : "默认按全年排序;选一个时段(如 7–8 月避暑、12–2 月避寒)可只看那几个月的舒适度,并同步高亮右侧日历。"}
            </p>
          </div>

          {/* 硬条件:一票否决 */}
          <div className="rounded-xl border border-line bg-surface p-3">
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2">
              <span className="text-[12px] font-medium text-ink">硬条件筛选</span>
              <span className="text-[10.5px] text-faint">一票否决 · 筛完再按当前维度排序</span>
            </div>
            <HardFiltersPanel value={hard} onChange={onHard} />
          </div>
        </div>
        <WeightPanel weights={weights} onChange={onWeights} />
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        {/* 榜单 */}
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 px-0.5 text-[11px] text-faint">
            <span>
              共 {ranked.length}/{CLIMATES.length} 城
              {periodMonths && CLIMATE_DIMS.has(dim) ? ` · 按 ${periodText(periodMonths)} 排序` : ""}
            </span>
            {periodMonths && CLIMATE_DIMS.has(dim) && <span>分值列 = {valueLabel}</span>}
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            {ranked.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12px] leading-relaxed text-faint">
                没有同时满足这些硬条件的城市
                <button
                  type="button"
                  onClick={() => onHard(NO_HARD_FILTERS)}
                  className="mx-auto mt-2 block rounded-md border border-line px-2.5 py-1 text-[11px] text-ink hover:bg-surface-mute"
                >
                  清空硬条件
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-line/70">
                {ranked.map(({ c, v }, i) => {
                  const isSel = c.id === selected;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(c.id)}
                        className={cn(
                          "flex w-full items-center gap-3 px-3 py-2 text-left transition-colors",
                          isSel ? "bg-acc-orange-bg/40" : "hover:bg-surface-mute/60",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
                            i < 3 ? MEDAL[i] : "bg-surface-mute text-muted",
                          )}
                        >
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-[13px] font-medium text-ink">{c.name}</span>
                            <span className="text-[10px] text-faint">{c.region}</span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className="rounded bg-surface-mute px-1.5 py-px text-[9.5px] text-muted">{c.climateTag}</span>
                            <span className="rounded bg-surface-mute px-1.5 py-px text-[9.5px] text-muted">{c.rainTag}</span>
                          </div>
                        </div>
                        <div className="w-28 shrink-0 sm:w-36">
                          <div className="mb-1 flex items-baseline justify-between">
                            <span className="text-[10px] text-faint">{valueLabel}</span>
                            <span className="font-mono text-[12px] font-medium text-ink">{v.toFixed(1)}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface-mute">
                            <div className="h-full rounded-full" style={{ width: `${v}%`, backgroundColor: barColor(v) }} />
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* 选中城市详情 */}
        <div className="lg:sticky lg:top-2 lg:self-start">
          <Detail id={selected} weights={weights} windowMonths={periodMonths} />
        </div>
      </div>
    </div>
  );
}
