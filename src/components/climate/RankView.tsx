/**
 * 旅居推荐排行:
 * - 单城榜:按偏好维度对全部候选城市排序,支持旅居时段、硬条件筛选、自定义权重与低谷排序;
 * - 迁徙组合:穷举双城 / 三城候鸟组合,给出 12 个月的排班表、换居距离与逐月最佳城市。
 * 两种模式共用硬条件与权重,左侧列表 + 右侧选中城市详情。
 */
"use client";

import { Fragment, useMemo, useState } from "react";
import { CLIMATES } from "@/lib/climate/cities";
import { FACTS, URBAN } from "@/lib/climate/archive";
import {
  NO_HARD_FILTERS,
  matchesHardFilters,
  type HardFilters,
} from "@/lib/climate/filters";
import { monthSequence } from "@/lib/climate/month";
import {
  buildMigrationPlans,
  monthlyLeaders,
  worstMonthOf,
  type MigrationPlan,
} from "@/lib/climate/migration";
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
import type { RankMode } from "@/lib/climate/urlState";
import { cn } from "@/components/ui";
import { ComfortCalendar } from "./ComfortCalendar";
import { TrendPanel } from "./TrendPanel";
import { ExtremesPanel } from "./ExtremesPanel";
import { HardFiltersPanel } from "./HardFilters";
import { TREND_BASE, TREND_RECENT, TRENDS } from "@/lib/climate/trends";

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
const DIST_LIMITS = [600, 1000, 1500] as const;

type SingleSort = "dim" | "worst" | "good";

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

function Segmented<T extends string | number>({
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
          aria-pressed={value === o.v}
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
/** 迁徙组合里前三个城市的语义色(底 + 字 + 圆点),跟随主题。 */
const PLAN_STYLES = [
  { cell: "bg-acc-orange-bg text-acc-orange-fg", dot: "bg-acc-orange-fg" },
  { cell: "bg-acc-green-bg text-acc-green-fg", dot: "bg-acc-green-fg" },
  { cell: "bg-acc-blue-bg text-acc-blue-fg", dot: "bg-acc-blue-fg" },
];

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
  const worst = useMemo(() => worstMonthOf(score), [score]);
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
          <span
            className="rounded-md bg-surface-mute px-2 py-0.5 text-[11px] text-muted"
            title="全年 12 个月里舒适度最低的一个月(旅居的保底短板)"
          >
            最差月 {worst.m} 月 · <b className="font-mono font-semibold text-ink">{worst.score.toFixed(1)}</b>
          </span>
        </div>
        <p className="mt-1.5 font-mono text-[10.5px] text-faint">
          城区约 {URBAN[id].pop} 万人 · 建成区约 {URBAN[id].area} km² · 租金中位 {FACTS[id].rent} 元/㎡·月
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
      <TrendPanel id={id} />
      <ExtremesPanel id={id} />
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

/** 单条候鸟组合卡片:排班日历、分段说明、换居距离与租金。 */
function PlanCard({
  plan,
  rank,
  scoresById,
  onSelect,
}: {
  plan: MigrationPlan;
  rank: number;
  scoresById: Map<CityId, CityScore>;
  onSelect: (id: CityId) => void;
}) {
  const styleOf = (id: CityId) => PLAN_STYLES[Math.max(0, plan.cities.indexOf(id)) % PLAN_STYLES.length];
  const nameOf = (id: CityId) => scoresById.get(id)?.name ?? id;
  const allRail = plan.cities.every((id) => FACTS[id].rail);
  const allAir = plan.cities.every((id) => FACTS[id].airport);

  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <div className="flex items-start gap-2">
        <span
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
            rank < 3 ? MEDAL[rank] : "bg-surface-mute text-muted",
          )}
        >
          {rank + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] font-medium text-ink">
            {plan.cities.map((id, i) => (
              <Fragment key={id}>
                {i > 0 && <span className="font-normal text-faint">+</span>}
                <button
                  type="button"
                  onClick={() => onSelect(id)}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <i className={cn("inline-block h-2 w-2 rounded-full", styleOf(id).dot)} />
                  {nameOf(id)}
                </button>
              </Fragment>
            ))}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-faint">
            <span>
              全年均分 <b className="font-mono text-[12px] font-semibold text-ink">{plan.mean.toFixed(1)}</b>
            </span>
            <span>
              最差月 {plan.worstMonth} 月 <b className="font-mono text-ink">{plan.worstScore.toFixed(1)}</b>
            </span>
            <span>换居 {plan.moves} 次</span>
            <span>最远一程 {plan.maxHopKm} km</span>
          </div>
        </div>
      </div>

      {/* 12 个月排班:颜色 = 当月住哪城 */}
      <div className="mt-2.5 grid grid-cols-6 gap-1 sm:grid-cols-12">
        {plan.assign.map((id, i) => (
          <div
            key={i}
            title={`${i + 1} 月 · ${nameOf(id)} · 舒适度 ${plan.monthScores[i].toFixed(1)}`}
            className={cn("rounded-md px-0.5 py-1 text-center", styleOf(id).cell)}
          >
            <div className="text-[9px] leading-none opacity-70">{i + 1}月</div>
            <div className="mt-0.5 truncate text-[10px] font-medium leading-none">{nameOf(id).slice(0, 2)}</div>
            <div className="mt-0.5 font-mono text-[10px] font-semibold leading-none">{plan.monthScores[i].toFixed(0)}</div>
          </div>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
        {plan.segments.map((seg, i) => (
          <span key={i} className="inline-flex items-center gap-1">
            <i className={cn("inline-block h-2 w-2 rounded-full", styleOf(seg.city).dot)} />
            {seg.from === seg.to ? `${seg.from} 月` : `${seg.from}–${seg.to} 月`} · {nameOf(seg.city)}
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-faint">
        {plan.legs.map((leg) => (
          <span key={`${leg.a}-${leg.b}`}>
            {nameOf(leg.a)}⇄{nameOf(leg.b)} 直线 {leg.km} km
          </span>
        ))}
        <span>
          租金 {plan.cities.map((id) => `${nameOf(id)} ${FACTS[id].rent}`).join(" / ")} 元/㎡·月
        </span>
        <span>
          {allRail ? "各城均通铁路" : allAir ? "各城均有机场(部分需公路接驳)" : "部分城市需公路 / 民航接驳"}
        </span>
      </div>
    </div>
  );
}

export function RankView({
  selected,
  onSelect,
  rankMode,
  onRankMode,
  dim,
  onDim,
  weights,
  onWeights,
  hard,
  onHard,
}: {
  selected: CityId;
  onSelect: (id: CityId) => void;
  /** 单城榜 / 迁徙组合。 */
  rankMode: RankMode;
  onRankMode: (m: RankMode) => void;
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
  const [sortMode, setSortMode] = useState<SingleSort>("dim");
  const [planSize, setPlanSize] = useState<2 | 3>(2);
  const [maxDist, setMaxDist] = useState<number | null>(null);
  const [showAllPlans, setShowAllPlans] = useState(false);

  const months = useMemo(() => monthsOfPeriod(period), [period]);
  /** 非全年时用于排序与日历高亮;全年时为 null(沿用原有全年口径)。 */
  const periodMonths = period.span < 12 ? months : null;
  const active = DIMENSIONS.find((d) => d.key === dim)!;
  const scoreList = useMemo(() => scoreAll(undefined, weights), [weights]);
  const scoresById = useMemo(() => new Map(scoreList.map((s) => [s.id, s])), [scoreList]);

  /** 满足硬条件的城市(单城榜与迁徙组合共用)。 */
  const eligible = useMemo(
    () => scoreList.filter((c) => matchesHardFilters(c, hard)),
    [scoreList, hard],
  );

  const ranked = useMemo(
    () =>
      eligible
        .map((c) => {
          const v = dimValue(c, dim, periodMonths, weights);
          const worst = worstMonthOf(c);
          return { c, v, worstScore: worst.score, worstMonth: worst.m };
        })
        .sort((a, b) => {
          if (sortMode === "worst") return b.worstScore - a.worstScore || b.v - a.v;
          if (sortMode === "good") return b.c.goodMonths - a.c.goodMonths || b.v - a.v;
          return b.v - a.v;
        }),
    [eligible, dim, periodMonths, weights, sortMode],
  );

  const plans = useMemo(
    () =>
      rankMode === "migrate"
        ? buildMigrationPlans(eligible, { size: planSize, maxDistanceKm: maxDist, limit: 8 })
        : [],
    [rankMode, eligible, planSize, maxDist],
  );
  const leaders = useMemo(
    () => (rankMode === "migrate" ? monthlyLeaders(eligible, 3) : []),
    [rankMode, eligible],
  );
  /** 同样硬条件下最佳单城均分,作为组合提升的对照。 */
  const bestSingle = useMemo(() => {
    let best: { name: string; mean: number } | null = null;
    for (const s of eligible) {
      const mean = Math.round((s.months.reduce((a, m) => a + m.score, 0) / 12) * 10) / 10;
      if (!best || mean > best.mean) best = { name: s.name, mean };
    }
    return best;
  }, [eligible]);

  const comboCount = useMemo(() => {
    const n = eligible.length;
    if (planSize === 2) return (n * (n - 1)) / 2;
    return n >= 3 ? (n * (n - 1) * (n - 2)) / 6 : 0;
  }, [eligible.length, planSize]);

  const periodPreset = presetKeyOf(period);
  const valueLabel = periodMonths && CLIMATE_DIMS.has(dim) ? "时段均分" : active.label;
  const updatePeriod = (next: Period) => setPeriod(next.span >= 12 ? FULL_YEAR : next);
  const visiblePlans = showAllPlans ? plans : plans.slice(0, 5);

  return (
    <div className="safe-bottom mx-auto max-w-5xl px-5 py-6 sm:px-8">
      <header className="mb-4">
        <h2 className="text-xl font-semibold tracking-tight text-ink">旅居推荐排行</h2>
        <div className="mt-2">
          <Segmented<RankMode>
            value={rankMode}
            onChange={onRankMode}
            options={[
              { v: "single", label: "单城榜" },
              { v: "migrate", label: "迁徙组合" },
            ]}
          />
        </div>

        {rankMode === "single" ? (
          <>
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
                          on ? "border-transparent bg-foreground text-background" : "border-line text-muted hover:text-ink",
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
          </>
        ) : (
          <>
            <p className="mt-1.5 text-[13px] leading-relaxed text-faint">
              一年不固定住一处:从满足硬条件的城市里穷举 {planSize === 2 ? "双城" : "三城"}组合,每月挑组合里气候最舒适的一城作为主居地。
              每城至少住 2 个月;点是城市名可切换右侧详情。
            </p>
            <div className="mt-3 space-y-2">
              <div className="rounded-xl border border-line bg-surface p-3">
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-[12px] font-medium text-ink">硬条件筛选</span>
                  <span className="text-[10.5px] text-faint">一票否决 · 组合里每一城都要满足</span>
                </div>
                <HardFiltersPanel value={hard} onChange={onHard} />
              </div>
              <div className="rounded-xl border border-line bg-surface p-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="text-[12px] font-medium text-ink">组合规模</span>
                  <Segmented<"2" | "3">
                    value={String(planSize) as "2" | "3"}
                    onChange={(v) => {
                      setPlanSize(Number(v) as 2 | 3);
                      setShowAllPlans(false);
                    }}
                    options={[
                      { v: "2", label: "双城" },
                      { v: "3", label: "三城" },
                    ]}
                  />
                  <label className="flex items-center gap-1 text-[10.5px] text-faint">
                    两两距离 ≤
                    <select
                      value={maxDist ?? ""}
                      onChange={(e) => {
                        setMaxDist(e.target.value ? Number(e.target.value) : null);
                        setShowAllPlans(false);
                      }}
                      className="rounded-md border border-line bg-surface px-1 py-0.5 font-mono text-[10.5px] text-ink outline-none focus:border-line-strong"
                      aria-label="组合内两两直线距离上限"
                    >
                      <option value="">不限</option>
                      {DIST_LIMITS.map((v) => (
                        <option key={v} value={v}>
                          {v} km
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-faint">
                  逐月舒适度随下方「自定义权重」实时重算;组合分只汇总气候项,租金 / 医疗 / 交通在卡片里单列,不参与「全年均分」。
                  距离为两城直线距离,实际高铁 / 自驾里程会更长。
                </p>
              </div>
            </div>
            <WeightPanel weights={weights} onChange={onWeights} />
          </>
        )}
      </header>

      {rankMode === "single" ? (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5 text-[10.5px] text-faint">
            <label className="flex items-center gap-1">
              排序
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SingleSort)}
                className="rounded-md border border-line bg-surface px-1 py-0.5 text-[10.5px] text-ink outline-none focus:border-line-strong"
                aria-label="榜单排序依据"
              >
                <option value="dim">按「{active.label}」</option>
                <option value="worst">最差月分(保底,高→低)</option>
                <option value="good">舒适月数(≥75 分,多→少)</option>
              </select>
            </label>
            <span>最差月 = 全年 12 月里最低的一个月;舒适月 = 舒适度 ≥75 分的月份数</span>
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
            {/* 榜单 */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 px-0.5 text-[11px] text-faint">
                <span>
                  共 {ranked.length}/{CLIMATES.length} 城
                  {periodMonths && CLIMATE_DIMS.has(dim) && sortMode === "dim"
                    ? ` · 按 ${periodText(periodMonths)} 排序`
                    : ""}
                </span>
                {periodMonths && CLIMATE_DIMS.has(dim) && sortMode === "dim" && <span>分值列 = {valueLabel}</span>}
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
                    {ranked.map(({ c, v, worstScore, worstMonth }, i) => {
                      const isSel = c.id === selected;
                      const rowLabel =
                        sortMode === "worst" ? "最差月分" : sortMode === "good" ? "舒适月" : valueLabel;
                      const rowValue =
                        sortMode === "worst"
                          ? worstScore.toFixed(1)
                          : sortMode === "good"
                            ? `${c.goodMonths}/12`
                            : v.toFixed(1);
                      const rowPct =
                        sortMode === "worst" ? worstScore : sortMode === "good" ? (c.goodMonths / 12) * 100 : v;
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
                                i < 3 && sortMode === "dim" ? MEDAL[i] : "bg-surface-mute text-muted",
                              )}
                            >
                              {i + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-[13px] font-medium text-ink">{c.name}</span>
                                <span className="text-[10px] text-faint">{c.region}</span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-surface-mute px-1.5 py-px text-[9.5px] text-muted">{c.climateTag}</span>
                                <span className="rounded bg-surface-mute px-1.5 py-px text-[9.5px] text-muted">{c.rainTag}</span>
                                <span className="rounded bg-surface-mute px-1.5 py-px text-[9.5px] text-muted" title="全年最差月">
                                  最差 {worstMonth} 月 {worstScore.toFixed(0)}
                                </span>
                                <span
                                  className="rounded bg-surface-mute px-1.5 py-px text-[9.5px] text-muted"
                                  title={`近 10 年(${TREND_RECENT})年均温较 30 年(${TREND_BASE})均值的偏差(NASA POWER 再分析)`}
                                >
                                  近10年 {TRENDS[c.id].delta10 >= 0 ? "+" : "−"}
                                  {Math.abs(TRENDS[c.id].delta10).toFixed(1)}°
                                </span>
                              </div>
                            </div>
                            <div className="w-28 shrink-0 sm:w-36">
                              <div className="mb-1 flex items-baseline justify-between">
                                <span className="text-[10px] text-faint">{rowLabel}</span>
                                <span className="font-mono text-[12px] font-medium text-ink">{rowValue}</span>
                              </div>
                              <div className="h-1.5 overflow-hidden rounded-full bg-surface-mute">
                                <div
                                  className="h-full rounded-full"
                                  style={{ width: `${rowPct}%`, backgroundColor: barColor(rowPct) }}
                                />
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
        </>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0.5 text-[11px] text-faint">
            <span>
              可组合 {eligible.length} 城 · 枚举 {comboCount} 组
              {plans.length > 0 ? ` · 展示前 ${plans.length} 个最优` : ""}
            </span>
            {bestSingle && plans[0] && (
              <span>
                对照:最佳单城 {bestSingle.name} 均分{" "}
                <b className="font-mono text-ink">{bestSingle.mean.toFixed(1)}</b>,最优组合{" "}
                <b className="font-mono text-ink">{plans[0].mean.toFixed(1)}</b>
              </span>
            )}
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
            {/* 候选组合 */}
            <div>
              {eligible.length < planSize ? (
                <div className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-[12px] leading-relaxed text-faint">
                  当前只剩 {eligible.length} 城满足硬条件,凑不出{planSize === 2 ? "双城" : "三城"}组合。
                  <button
                    type="button"
                    onClick={() => onHard(NO_HARD_FILTERS)}
                    className="mx-auto mt-2 block rounded-md border border-line px-2.5 py-1 text-[11px] text-ink hover:bg-surface-mute"
                  >
                    清空硬条件
                  </button>
                </div>
              ) : plans.length === 0 ? (
                <div className="rounded-xl border border-line bg-surface px-4 py-10 text-center text-[12px] leading-relaxed text-faint">
                  在当前距离上限下没有满足「每城至少住 2 个月」的组合,试试把距离上限放宽到「不限」。
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {visiblePlans.map((p, i) => (
                      <PlanCard key={p.cities.join("+")} plan={p} rank={i} scoresById={scoresById} onSelect={onSelect} />
                    ))}
                  </div>
                  {plans.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setShowAllPlans((v) => !v)}
                      className="mt-3 w-full rounded-lg border border-line py-1.5 text-[11px] text-muted transition-colors hover:bg-surface-mute hover:text-ink"
                    >
                      {showAllPlans ? "收起" : `展开其余 ${plans.length - 5} 个方案`}
                    </button>
                  )}
                </>
              )}
            </div>

            {/* 选中城市详情 */}
            <div className="lg:sticky lg:top-2 lg:self-start">
              <Detail id={selected} weights={weights} windowMonths={null} />
            </div>
          </div>

          {/* 逐月最佳城市 */}
          <section className="mt-6">
            <h3 className="text-[14px] font-semibold text-ink">逐月最佳城市</h3>
            <p className="mt-1 text-[11px] leading-relaxed text-faint">
              满足当前硬条件的 {eligible.length} 城里,每月气候舒适度最高的前 3 名(随权重实时重算);点城市可看右侧详情。
            </p>
            <div className="mt-2 overflow-hidden rounded-xl border border-line bg-surface">
              {eligible.length === 0 ? (
                <div className="px-4 py-8 text-center text-[12px] text-faint">没有满足硬条件的城市</div>
              ) : (
                <ul className="divide-y divide-line/70">
                  {leaders.map((row) => (
                    <li key={row.m} className="flex items-start gap-2 px-3 py-1.5">
                      <span className="w-9 shrink-0 pt-0.5 font-mono text-[11px] text-faint">{row.m} 月</span>
                      <div className="flex min-w-0 flex-1 flex-wrap gap-x-2 gap-y-1">
                        {row.top.map((t, i) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onSelect(t.id)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] transition-colors",
                              t.id === selected
                                ? "border-ink bg-surface-mute text-ink"
                                : "border-line text-muted hover:text-ink",
                            )}
                          >
                            <span className="font-mono text-[9.5px] text-faint">{i + 1}</span>
                            {t.name}
                            <span className="font-mono text-[11px] font-medium text-ink">{t.score.toFixed(1)}</span>
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
