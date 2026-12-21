/**
 * 旅居气候对比主界面。
 * 四种视图:
 *   ① 地图图册 —— 默认视图。把「宜居度」画成六省连续等值面,悬停或点按任意位置即可读数(可固定);
 *   ② 单城气候带 —— 选一座城市,看 12 个月最低温→最高温的色带与月均温折线,以及 x 轴对齐的逐月相对湿度;
 *   ③ 多城折线对比 —— 勾选任意多座城市(可一个都不选),同屏叠折线,指标可切换最高 / 平均 / 最低温与相对湿度;
 *   ④ 推荐排行 —— 按偏好维度给全部城市排序,看选中城市的逐月舒适度日历。
 * 温度带与气温折线的 y 轴范围由全部城市一次性算出并固定,两视图共用;湿度另用一套固定范围,
 * 切换指标时互不挤压。气温是 30 年口径、湿度是近 3 年口径,界面各处均单独标注、不可混算。
 * 侧栏「起始月」是全局设置:所有折线图(含列表迷你折线)共享同一条跨年连续的月份顺序,
 * 并记在 localStorage;表格与舒适度日历仍按自然月 1–12 排列,不受影响。
 * 关键状态同步到 URL hash(见 lib/climate/urlState.ts),刷新 / 分享 / 收藏可直达同一视图。
 * 城市列表可搜索、按省份筛选、按宜居 / 避暑 / 避寒 / 海拔排序;顶栏与侧栏均适配移动端安全区。
 */
"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { dynamic } from "@/lib/dynamic";
import { Check, List, Monitor, Moon, ShareNetwork, Sun } from "@phosphor-icons/react/dist/ssr";
import { CLIMATES, climateOf } from "@/lib/climate/cities";
import { ARCHIVES, ARCHIVE_FIELDS } from "@/lib/climate/archive";
import {
  NO_HARD_FILTERS,
  activeHardFilterCount,
  matchesHardFilters,
  type HardFilters,
} from "@/lib/climate/filters";
import { computeStats } from "@/lib/climate/stats";
import { MONTHLY_ENV, ENV_PERIOD, HUM_COMFORT_BAND } from "@/lib/climate/env";
import { MONTHLY_PM25, PM25_PERIOD } from "@/lib/climate/air";
import { monthSequence, reorderByMonth } from "@/lib/climate/month";
import { DEFAULT_WEIGHTS, scoreAll, scoreOf, type ComfortWeights, type DimKey } from "@/lib/climate/score";
import { parseUrlState, serializeUrlState, type CompareMetric, type RankMode, type ViewMode } from "@/lib/climate/urlState";
import type { CityId, MonthlyTemp } from "@/lib/climate/types";
import { setTheme, useThemeMode, type ThemeMode } from "@/lib/theme";
import { Toggle, cn } from "@/components/ui";
import { TempBandChart } from "./TempBandChart";
import { HumidityChart } from "./HumidityChart";
import { ComfortCalendar } from "./ComfortCalendar";
import { HardFiltersPanel } from "./HardFilters";
import { RankView } from "./RankView";
import { TrendPanel } from "./TrendPanel";
import { ExtremesPanel } from "./ExtremesPanel";
import { ScaleView } from "./ScaleView";
import { MethodDialog } from "./MethodDialog";
import { CompareChart, LINE_COLORS, type CompareSeries, type Metric } from "./CompareChart";
import type { MapPoint } from "./atlasShared";

const THEME_LABEL: Record<ThemeMode, string> = { auto: "跟随系统", light: "日间", dark: "夜间" };
const NEXT_THEME: Record<ThemeMode, ThemeMode> = { auto: "light", light: "dark", dark: "auto" };

/** 图册数据量较大(每省等值线分别预生成),按需加载,不拖慢首屏。 */
const Atlas = dynamic(() => import("./Atlas").then((m) => m.Atlas), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-[12px] text-faint">图册加载中…</div>,
});

/** 从全部城市数据推出统一的 y 轴范围(向外取整到 5 的倍数)。 */
const DOMAIN: [number, number] = (() => {
  const vals = CLIMATES.flatMap((c) => c.months.flatMap((m) => [m.min, m.max]));
  const lo = Math.floor((Math.min(...vals) - 1) / 5) * 5;
  const hi = Math.ceil((Math.max(...vals) + 1) / 5) * 5;
  return [lo, hi];
})();

/** 湿度 y 轴:同样由全部城市一次性算出并固定(向外取整到 10 的倍数),单城与多城共用。 */
const HUM_DOMAIN: [number, number] = (() => {
  const vals = Object.values(MONTHLY_ENV).flatMap((rows) => rows.map((r) => r.hum));
  const lo = Math.floor((Math.min(...vals) - 2) / 10) * 10;
  const hi = Math.ceil((Math.max(...vals) + 2) / 10) * 10;
  return [lo, hi];
})();

/**
 * 折线图起始月:优先取 URL hash 里的 start,否则回落到 localStorage 记住的上次选择。
 * 独立站点没有 SSR,首帧即可直接读 window,不存在 hydration 不一致。
 */
const START_MONTH_KEY = "climate-start-month";
function readStoredStartMonth(): number | null {
  try {
    const saved = Number(window.localStorage.getItem(START_MONTH_KEY));
    return Number.isInteger(saved) && saved >= 1 && saved <= 12 ? saved : null;
  } catch {
    return null;
  }
}

const CITY_IDS: ReadonlySet<string> = new Set(CLIMATES.map((c) => c.id));

type SortKey = "default" | "overall" | "summer" | "winter" | "elev";

/** 城市行里的小型月均温折线,使用同一个 y 轴范围,便于列表内快速比较。 */
function Spark({ months, domain }: { months: MonthlyTemp[]; domain: [number, number] }) {
  const [lo, hi] = domain;
  const span = hi - lo || 1;
  const pts = months
    .map((m, i) => `${((i / 11) * 60).toFixed(1)},${(18 - ((m.mean - lo) / span) * 18).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox="0 0 60 18" className="h-[18px] w-[60px] shrink-0" preserveAspectRatio="none" aria-hidden>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" />
    </svg>
  );
}

/** 轻量分段控件(视图切换 / 指标切换共用)。 */
function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ v: T; label: string; divider?: boolean }>;
}) {
  return (
    <div className="inline-flex flex-wrap items-center rounded-lg border border-line bg-surface-mute/60 p-0.5">
      {options.map((o) => (
        <Fragment key={o.v}>
          {o.divider && <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-line-strong" />}
          <button
            type="button"
            onClick={() => onChange(o.v)}
            className={cn(
              "rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors",
              value === o.v ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
            )}
          >
            {o.label}
          </button>
        </Fragment>
      ))}
    </div>
  );
}

/** 单城逐月环境表:把舒适度模型的输入摊开,分数为什么高 / 低一眼可查。 */
function EnvTable({ id }: { id: CityId }) {
  const env = MONTHLY_ENV[id];
  const pm = MONTHLY_PM25[id];
  return (
    <section className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pt-3">
        <span className="text-[13px] font-medium text-ink">逐月环境</span>
        <span className="text-[10.5px] text-faint">{ENV_PERIOD}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-line text-[10.5px] text-faint">
              <th className="px-3 py-2 text-left font-medium">月份</th>
              <th className="px-3 py-2 text-right font-medium">体感</th>
              <th className="px-3 py-2 text-right font-medium">湿度</th>
              <th className="px-3 py-2 text-right font-medium">降水</th>
              <th className="px-3 py-2 text-right font-medium">雨日</th>
              <th className="px-3 py-2 text-right font-medium">日照</th>
              <th className="px-3 py-2 text-right font-medium">≥30℃日</th>
              <th className="px-3 py-2 text-right font-medium">≤0℃日</th>
              <th className="px-3 py-2 text-right font-medium">PM2.5</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {env.map((e, i) => (
              <tr key={e.m} className="border-b border-line/60 last:border-0 hover:bg-surface-mute/60">
                <td className="px-3 py-1.5 text-left font-sans text-muted">{e.m}月</td>
                <td className="px-3 py-1.5 text-right text-ink">{e.feels.toFixed(1)}°</td>
                <td className="px-3 py-1.5 text-right text-muted">{e.hum.toFixed(0)}%</td>
                <td className="px-3 py-1.5 text-right text-muted">{e.precip.toFixed(0)} mm</td>
                <td className="px-3 py-1.5 text-right text-muted">{e.rainDays.toFixed(1)} d</td>
                <td className="px-3 py-1.5 text-right text-faint">{e.sun.toFixed(0)} h</td>
                <td className="px-3 py-1.5 text-right text-muted">{e.hot30.toFixed(1)} d</td>
                <td className="px-3 py-1.5 text-right text-muted">{e.frost.toFixed(1)} d</td>
                <td className="px-3 py-1.5 text-right text-faint">{pm[i].toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-3 pb-3 pt-2 text-[10.5px] leading-relaxed text-faint">
        降水与日照已按年平均,即「平均每年该月的总量」;≥30℃日 = 日最高温超过 30℃ 的年均天数,≤0℃日 = 日最低温低于 0℃ 的年均天数,与均值指标分开列示;PM2.5 单位 μg/m³,{PM25_PERIOD}。气温表为 30 年口径,两表口径不同不可直接混算。
      </p>
    </section>
  );
}

export function ClimateApp() {
  /** 首帧从 URL hash 恢复可分享的状态(选中城市、视图、已勾选城市、指标、起始月)。 */
  const [initial] = useState(() => parseUrlState(CITY_IDS, window.location.hash));
  const [view, setView] = useState<ViewMode>(initial.view);
  const [rankMode, setRankMode] = useState<RankMode>(initial.rankMode);
  const [selected, setSelected] = useState<CityId>(initial.selected);
  const [picked, setPicked] = useState<CityId[]>(initial.picked);
  const [metric, setMetric] = useState<CompareMetric>(initial.metric);
  const [showRef, setShowRef] = useState(true);
  /** 偏好维度:地图的「宜居」图层与推荐榜单共用,两边永远说同一件事。 */
  const [dim, setDim] = useState<DimKey>(initial.dim);
  /** 自定义权重:推荐、单城、舒适度日历三处共用;图册栅格是预生成的,仍按默认权重。 */
  const [weights, setWeights] = useState<ComfortWeights>(DEFAULT_WEIGHTS);
  /** 窄屏下城市列表收进抽屉,点击城市后自动关闭。 */
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** 折线图 x 轴的起始月:全局共享,所有折线图与迷你折线同步,并记住上次选择。 */
  const [startMonth, setStartMonthState] = useState<number>(
    () => initial.startMonth ?? readStoredStartMonth() ?? 1,
  );
  /** 城市列表的临时筛选:搜索、省份、排序(不写进 URL,避免链接变长)。 */
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState("全部");
  const [sortBy, setSortBy] = useState<SortKey>("default");
  /** 硬条件:推荐页与城市抽屉共用同一份,一票否决。 */
  const [hardFilters, setHardFilters] = useState<HardFilters>(NO_HARD_FILTERS);
  const [methodOpen, setMethodOpen] = useState(false);
  /** 外观:跟随系统 / 日间 / 夜间,全站同一份状态。 */
  const theme = useThemeMode();
  const [shareNote, setShareNote] = useState<string | null>(null);
  const shareTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (shareTimer.current) window.clearTimeout(shareTimer.current);
    },
    [],
  );

  const showShareNote = (msg: string) => {
    setShareNote(msg);
    if (shareTimer.current) window.clearTimeout(shareTimer.current);
    shareTimer.current = window.setTimeout(() => setShareNote(null), 2400);
  };

  /** 分享当前视图:支持 Web Share 就调系统面板,否则复制当前 URL(已含 hash 状态)。 */
  const shareCurrentView = async () => {
    const url = window.location.href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "旅居气候对比", text: "六省旅居气候图册与城市对比", url });
        return;
      } catch (err) {
        // 用户取消不算失败;其他错误(权限/不支持)回落到复制链接。
        if ((err as DOMException)?.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showShareNote("当前视图链接已复制");
      return;
    } catch {
      /* 非安全上下文 / 权限被拒时用旧式复制回落 */
    }
    let ok = false;
    try {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand("copy");
      ta.remove();
    } catch {
      ok = false;
    }
    showShareNote(ok ? "当前视图链接已复制" : "复制失败,请手动复制地址栏链接");
  };

  const setStartMonth = (m: number) => {
    setStartMonthState(m);
    try {
      window.localStorage.setItem(START_MONTH_KEY, String(m));
    } catch {
      /* 隐私模式下 localStorage 可能不可写,忽略即可 */
    }
  };

  /** 状态变化时用 replaceState 同步 hash(不产生历史记录刷屏),分享 / 收藏即得当前视图。 */
  useEffect(() => {
    const hash = serializeUrlState({ view, rankMode, selected, picked, metric, dim, startMonth });
    const url = `${window.location.pathname}${window.location.search}${hash}`;
    window.history.replaceState(null, "", url);
  }, [view, rankMode, selected, picked, metric, dim, startMonth]);

  const scoreMap = useMemo(() => new Map(scoreAll().map((s) => [s.id, s])), []);
  const regions = useMemo(() => Array.from(new Set(CLIMATES.map((c) => c.region))), []);
  /** 抽屉列表:搜索 + 省份筛选 + 排序后的结果。 */
  const cityList = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = CLIMATES.filter(
      (c) =>
        (region === "全部" || c.region === region) &&
        matchesHardFilters(c, hardFilters) &&
        (!q || c.name.toLowerCase().includes(q) || c.region.toLowerCase().includes(q) || c.id.includes(q)),
    );
    if (sortBy === "default") return list;
    return [...list].sort((a, b) => {
      if (sortBy === "elev") return b.elevation - a.elevation;
      const sa = scoreMap.get(a.id)?.[sortBy] ?? -Infinity;
      const sb = scoreMap.get(b.id)?.[sortBy] ?? -Infinity;
      return sb - sa;
    });
  }, [query, region, sortBy, scoreMap, hardFilters]);

  /** 图表显示顺序的月份数字;数据与统计始终用自然月原始顺序。 */
  const monthOrder = useMemo(() => monthSequence(startMonth), [startMonth]);

  const city = climateOf(selected);
  const stats = useMemo(() => computeStats(city.months), [city]);
  const score = useMemo(() => scoreOf(selected, weights), [selected, weights]);
  const cityMonths = useMemo(() => reorderByMonth(city.months, startMonth), [city, startMonth]);
  const cityEnv = useMemo(() => reorderByMonth(MONTHLY_ENV[city.id], startMonth), [city, startMonth]);
  const refs = useMemo(
    () =>
      showRef
        ? CLIMATES.filter((c) => c.id !== city.id).map((c) => reorderByMonth(c.months, startMonth))
        : [],
    [city, showRef, startMonth],
  );
  /** 湿度图与气温带共用同一个「其他城市参考线」开关。 */
  const envRefs = useMemo(
    () =>
      showRef
        ? CLIMATES.filter((c) => c.id !== city.id).map((c) => reorderByMonth(MONTHLY_ENV[c.id], startMonth))
        : [],
    [city, showRef, startMonth],
  );

  // 对比序列按 CLIMATES 顺序取,保证同一城市配色稳定;env 为近 3 年湿度序列。
  const series: CompareSeries[] = useMemo(
    () =>
      CLIMATES.filter((c) => picked.includes(c.id)).map((c) => ({
        id: c.id,
        name: c.name,
        months: reorderByMonth(c.months, startMonth),
        env: reorderByMonth(MONTHLY_ENV[c.id], startMonth),
      })),
    [picked, startMonth],
  );
  const colorIndexOf = (id: CityId) => series.findIndex((s) => s.id === id);

  // 地图点位:配色与折线视图一致,都按 CLIMATES 顺序取色。
  const points: MapPoint[] = useMemo(
    () =>
      CLIMATES.map((c, i) => ({
        id: c.id,
        name: c.name,
        region: c.region,
        lat: c.lat,
        lon: c.lon,
        elevation: c.elevation,
        janMean: c.months[0].mean,
        julMean: c.months[6].mean,
        color: LINE_COLORS[i % LINE_COLORS.length],
      })),
    [],
  );

  const togglePick = (id: CityId) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  // 湿度摘要:与气温指标并列展示,但口径为近 3 年,标签里直接写明避免混算。
  const humVals = MONTHLY_ENV[city.id].map((e) => e.hum);
  const annualHum = humVals.reduce((s, v) => s + v, 0) / humVals.length;
  const humRange = Math.max(...humVals) - Math.min(...humVals);

  const chips = [
    { label: "全年均温", value: `${stats.annualMean.toFixed(1)}°` },
    { label: "最热月", value: `${stats.hottest.m}月 ${stats.hottest.mean.toFixed(1)}°` },
    { label: "最冷月", value: `${stats.coldest.m}月 ${stats.coldest.mean.toFixed(1)}°` },
    { label: "月均温极差", value: `${stats.annualRange.toFixed(1)}°` },
    { label: "平均昼夜温差", value: `${stats.diurnalRange.toFixed(1)}°` },
    { label: "宜居月数", value: `${stats.livableMonths} 个月` },
    { label: "避暑指数", value: `${stats.summerIndex.toFixed(1)}°` },
    { label: "避寒指数", value: `${stats.winterIndex.toFixed(1)}°` },
    { label: "年均湿度 · 近3年", value: `${annualHum.toFixed(0)}%` },
    { label: "湿度极差 · 近3年", value: `${humRange.toFixed(0)}%` },
  ];

  const archive = ARCHIVES[city.id];

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-canvas md:flex-row">
      {/* 移动端顶栏:视图切换 + 城市抽屉入口(避开刘海 / 状态栏) */}
      <div className="safe-top-bar safe-left flex shrink-0 items-center gap-2 border-b border-line bg-surface px-3 pb-2 md:hidden">
        <button
          type="button"
          aria-label="选择城市"
          onClick={() => setDrawerOpen(true)}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-ink"
        >
          <List size={18} />
        </button>
        <div className="min-w-0 flex-1 overflow-x-auto">
          <Segmented<ViewMode>
            value={view}
            onChange={setView}
            options={[
              { v: "band", label: "单城" },
              { v: "compare", label: "折线" },
              { v: "map", label: "图册" },
              { v: "rank", label: "推荐" },
              { v: "scale", label: "规模" },
            ]}
          />
        </div>
        <button
          type="button"
          aria-label="分享当前视图"
          title="分享当前视图链接(含选中城市与设置)"
          onClick={() => void shareCurrentView()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-ink"
        >
          <ShareNetwork size={17} />
        </button>
        <button
          type="button"
          aria-label={`外观:${THEME_LABEL[theme]},点击切换`}
          title={`外观:${THEME_LABEL[theme]}(点击切换)`}
          onClick={() => setTheme(NEXT_THEME[theme])}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line text-ink"
        >
          {theme === "auto" ? <Monitor size={17} /> : theme === "light" ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>

      {/* 宽屏左侧:视图切换 + 城市列表;窄屏作为抽屉 */}
      <aside
        className={cn(
          "safe-top safe-bottom safe-left fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-line bg-surface transition-transform duration-200",
          "md:static md:z-auto md:w-60 md:translate-x-0",
          drawerOpen ? "translate-x-0 shadow-xl" : "-translate-x-full",
        )}
      >
        <div className="border-b border-line px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <h1 className="pt-0.5 text-[13px] font-semibold text-ink">旅居气候对比</h1>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => void shareCurrentView()}
                className="rounded-md border border-line px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:bg-surface-mute hover:text-ink"
                title="分享当前视图链接(含选中城市与设置)"
              >
                分享
              </button>
              <button
                type="button"
                onClick={() => {
                  setMethodOpen(true);
                  setDrawerOpen(false);
                }}
                className="rounded-md border border-line px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:bg-surface-mute hover:text-ink"
                title="数据来源、口径与复现方式"
              >
                数据与方法
              </button>
            </div>
          </div>
          <p className="mt-0.5 text-[11px] text-faint">{CLIMATES.length} 城 · 1995–2024 共 30 年逐月均值</p>
          <div className="mt-2 flex items-center gap-1.5">
            <span className="shrink-0 text-[10px] text-faint">外观</span>
            <Segmented<ThemeMode>
              value={theme}
              onChange={setTheme}
              options={[
                { v: "auto", label: "跟随系统" },
                { v: "light", label: "日间" },
                { v: "dark", label: "夜间" },
              ]}
            />
          </div>
          <div className="mt-2">
            <Segmented<ViewMode>
              value={view}
              onChange={setView}
              options={[
                { v: "band", label: "单城" },
                { v: "compare", label: "折线" },
                { v: "map", label: "图册" },
                { v: "rank", label: "推荐" },
                { v: "scale", label: "规模" },
              ]}
            />
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <label htmlFor="climate-start-month" className="shrink-0 text-[10.5px] text-faint">
              起始月
            </label>
            <select
              id="climate-start-month"
              value={startMonth}
              onChange={(e) => setStartMonth(Number(e.target.value))}
              className="min-w-0 rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink outline-none focus:border-line-strong"
              title="所有折线图从该月起跨年连续排列;表格与日历仍按自然月"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {m} 月
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 城市搜索 / 省份筛选 / 排序 */}
        <div className="space-y-1.5 border-b border-line px-3 py-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索城市或省份"
            aria-label="搜索城市或省份"
            className="w-full rounded-md border border-line bg-surface px-2 py-1 text-[12px] text-ink outline-none placeholder:text-faint focus:border-line-strong"
          />
          <div className="flex gap-1 overflow-x-auto pb-0.5">
            {["全部", ...regions].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegion(r)}
                className={cn(
                  "shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] transition-colors",
                  region === r
                    ? "border-transparent bg-foreground text-background"
                    : "border-line text-muted hover:text-ink",
                )}
              >
                {r}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <label htmlFor="climate-sort" className="shrink-0 text-[10.5px] text-faint">
              排序
            </label>
            <select
              id="climate-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="min-w-0 rounded-md border border-line bg-surface px-1.5 py-0.5 text-[11px] text-ink outline-none focus:border-line-strong"
            >
              <option value="default">默认</option>
              <option value="overall">综合宜居</option>
              <option value="summer">避暑</option>
              <option value="winter">避寒</option>
              <option value="elev">海拔 高→低</option>
            </select>
            <span className="ml-auto font-mono text-[10px] text-faint" title="当前筛选出的城市数">
              {cityList.length}/{CLIMATES.length}
            </span>
          </div>
          <details className="rounded-lg border border-line bg-surface-mute/25 px-2 py-1">
            <summary className="cursor-pointer select-none text-[10.5px] text-muted marker:text-faint">
              硬条件筛选
              {activeHardFilterCount(hardFilters) > 0 && (
                <span className="ml-1 rounded-full bg-foreground px-1.5 py-px font-mono text-[9.5px] text-background">
                  {activeHardFilterCount(hardFilters)}
                </span>
              )}
            </summary>
            <HardFiltersPanel className="pt-1.5" value={hardFilters} onChange={setHardFilters} />
          </details>
        </div>

        <nav className="flex-1 overflow-y-auto p-2">
          {cityList.length === 0 ? (
            <div className="px-2 py-6 text-center text-[11.5px] leading-relaxed text-faint">
              没有匹配「{query.trim() || region}」的城市
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  setRegion("全部");
                  setHardFilters(NO_HARD_FILTERS);
                }}
                className="mx-auto mt-2 block rounded-md border border-line px-2.5 py-1 text-[11px] text-ink hover:bg-surface-mute"
              >
                清空筛选
              </button>
            </div>
          ) : (
            cityList.map((c) => {
              const active = view === "compare" ? picked.includes(c.id) : c.id === selected;
              const ci = colorIndexOf(c.id);
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    if (view === "compare") togglePick(c.id);
                    else {
                      setSelected(c.id);
                      setDrawerOpen(false);
                    }
                  }}
                  className={cn(
                    "mb-1 flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
                    active ? "border-line-strong bg-canvas" : "border-transparent hover:bg-surface-mute",
                  )}
                >
                  {view === "compare" && (
                    <span
                      className={cn(
                        "flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border",
                        active ? "border-transparent bg-foreground text-background" : "border-line-strong",
                      )}
                    >
                      {active && <Check size={10} weight="bold" />}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[13px] font-medium text-ink">{c.name}</span>
                      <span className="text-[10px] text-faint">{c.region}</span>
                    </div>
                    <div className="font-mono text-[10px] text-faint">海拔 {c.elevation} m</div>
                  </div>
                  <span
                    className={cn("shrink-0", view === "band" && active ? "text-acc-orange-fg" : "text-faint")}
                    style={view === "compare" && ci >= 0 ? { color: LINE_COLORS[ci % LINE_COLORS.length] } : undefined}
                  >
                    <Spark months={reorderByMonth(c.months, startMonth)} domain={DOMAIN} />
                  </span>
                </button>
              );
            })
          )}
        </nav>
      </aside>

      {/* 抽屉遮罩(仅窄屏) */}
      {drawerOpen && (
        <button
          type="button"
          aria-label="关闭城市列表"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
        />
      )}

      {/* 右侧 */}
      <main className={cn("min-w-0 flex-1", view === "map" ? "overflow-hidden" : "overflow-y-auto")}>
        {view === "rank" ? (
          <RankView
            selected={selected}
            onSelect={setSelected}
            rankMode={rankMode}
            onRankMode={setRankMode}
            dim={dim}
            onDim={setDim}
            weights={weights}
            onWeights={setWeights}
            hard={hardFilters}
            onHard={setHardFilters}
          />
        ) : view === "map" ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-surface px-3 py-1.5">
              <span className="shrink-0 text-[12px] font-medium text-ink">气候图册</span>
              <span className="text-[10.5px] leading-relaxed text-faint">
                「宜居」层是连续的面:等值线之间是色带,悬停或点按任意位置可读分数与气温,点按固定;滚轮或双指可放大、放大后拖动平移;再切气温 / 降水 / 湿度 / 人口 / 地震看成因
              </span>
            </div>
            <div className="relative min-h-0 flex-1">
              <Atlas points={points} selectedId={selected} onSelect={setSelected} dim={dim} onDim={setDim} />
            </div>
          </div>
        ) : view === "scale" ? (
          <ScaleView selected={selected} onSelect={setSelected} />
        ) : (
        <div className="safe-bottom mx-auto max-w-3xl px-5 py-6 sm:px-8">
          {view === "band" ? (
            <>
              <header className="mb-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight text-ink">{city.name}</h2>
                  <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">{city.region}</span>
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-faint">{city.note}</p>
                <p className="mt-1 font-mono text-[11px] text-faint">
                  {city.lat.toFixed(2)}°N · {city.lon.toFixed(2)}°E · 海拔 {city.elevation} m
                </p>
              </header>

              <section className="rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[13px] font-medium text-ink">
                    {startMonth === 1 ? "12 个月气温变化" : `从 ${startMonth} 月起的 12 个月气温变化`}
                  </span>
                  <Toggle label="显示其他城市参考线" checked={showRef} onChange={setShowRef} />
                </div>
                <TempBandChart months={cityMonths} monthLabels={monthOrder} domain={DOMAIN} reference={refs} />
              </section>

              <section className="mt-4 rounded-xl border border-line bg-surface p-4">
                <HumidityChart env={cityEnv} monthLabels={monthOrder} domain={HUM_DOMAIN} reference={envRefs} />
              </section>

              <section className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                {chips.map((c) => (
                  <div key={c.label} className="rounded-lg border border-line bg-surface px-3 py-2">
                    <div className="text-[10.5px] text-faint">{c.label}</div>
                    <div className="mt-0.5 font-mono text-[15px] font-medium text-ink">{c.value}</div>
                  </div>
                ))}
              </section>
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-faint">
                宜居月数 = 月均温落在 15–25 ℃ 的月份数;避暑指数 = 6–8 月平均月均温(越低越凉);避寒指数 = 12、1、2 月平均月均温(越高越暖)。湿度两项 = 逐月相对湿度的年均与最大月减最小月,为 2023–2025 近 3 年口径,与 30 年气温指标不可混算。
              </p>

              <div className="mt-4">
                <TrendPanel id={city.id} wide />
              </div>

              <div className="mt-4">
                <ExtremesPanel id={city.id} wide />
              </div>

              <ComfortCalendar score={score} />

              <section className="mt-4 overflow-hidden rounded-xl border border-line bg-surface">
                <table className="w-full border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-line text-[10.5px] text-faint">
                      <th className="px-3 py-2 text-left font-medium">月份</th>
                      <th className="px-3 py-2 text-right font-medium">最高温</th>
                      <th className="px-3 py-2 text-right font-medium">最低温</th>
                      <th className="px-3 py-2 text-right font-medium">平均温</th>
                      <th className="px-3 py-2 text-right font-medium">昼夜温差</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {city.months.map((m) => (
                      <tr key={m.m} className="border-b border-line/60 last:border-0 hover:bg-surface-mute/60">
                        <td className="px-3 py-1.5 text-left font-sans text-muted">{m.m}月</td>
                        <td className="px-3 py-1.5 text-right text-ink">{m.max.toFixed(1)}°</td>
                        <td className="px-3 py-1.5 text-right text-muted">{m.min.toFixed(1)}°</td>
                        <td className="px-3 py-1.5 text-right font-medium text-ink">{m.mean.toFixed(1)}°</td>
                        <td className="px-3 py-1.5 text-right text-faint">{(m.max - m.min).toFixed(1)}°</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <EnvTable id={city.id} />

              <section className="mt-4 overflow-hidden rounded-xl border border-line bg-surface p-4">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-[13px] font-medium text-ink">城市档案</span>
                  <span className="text-[10.5px] text-faint">人工整理 · 可能滞后 · 仅供参考</span>
                </div>
                <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ARCHIVE_FIELDS.map((f) => (
                    <div key={f.key} className="rounded-lg border border-line bg-surface-mute/40 px-3 py-2">
                      <dt className="text-[10.5px] text-faint">{f.label}</dt>
                      <dd className="mt-0.5 text-[12px] leading-relaxed text-ink">{archive[f.key]}</dd>
                    </div>
                  ))}
                </dl>
              </section>

              <p className="mt-4 text-[10.5px] leading-relaxed text-faint">
                数据:Open-Meteo 历史天气接口(ERA5 再分析)。气温为 1995–2024 年逐日值按自然月求平均;相对湿度、体感、降水等环境量为 2023–2025 近 3 年逐日聚合,两组口径不同不可直接混算。「变化与波动」另用 NASA POWER 再分析,「极端体感」用 NOAA GSOD 站点日值(1995–2024),均不参与评分。各地取市区代表点,海拔越高通常越凉。左侧「起始月」只改变折线图 x 轴的排列起点(跨年连续),下方表格与舒适度日历仍按自然月 1–12 排列。
              </p>
            </>
          ) : (
            <>
              <header className="mb-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold tracking-tight text-ink">多城折线对比</h2>
                  <Segmented<Metric>
                    value={metric}
                    onChange={setMetric}
                    options={[
                      { v: "max", label: "最高温" },
                      { v: "mean", label: "平均温" },
                      { v: "min", label: "最低温" },
                      { v: "hum", label: "湿度", divider: true },
                    ]}
                  />
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-faint">
                  {metric === "hum"
                    ? `在左侧勾选城市同屏对比逐月相对湿度,浅色带是 ${HUM_COMFORT_BAND[0]}–${HUM_COMFORT_BAND[1]}% 的舒适区间;湿度为 2023–2025 近 3 年口径,与 30 年气温不可直接混算。`
                    : "在左侧勾选城市同屏对比,可多选也可一个都不选;每条折线线尾标注城市名,并可在上方切换温度指标或切到湿度维度。"}
                </p>
              </header>

              <section className="rounded-xl border border-line bg-surface p-4">
                <CompareChart
                  series={series}
                  monthLabels={monthOrder}
                  domain={metric === "hum" ? HUM_DOMAIN : DOMAIN}
                  metric={metric}
                />
              </section>

              <p className="mt-4 text-[10.5px] leading-relaxed text-faint">
                {metric === "hum"
                  ? "数据:Open-Meteo 历史天气接口(ERA5 再分析),逐日 relative_humidity_2m_mean 按自然月求平均,2023–2025 共 3 年;气温为 1995–2024 共 30 年口径,两者不同不可直接混算。"
                  : "数据:Open-Meteo 历史天气接口(ERA5 再分析),1995–2024 年逐日气温按自然月求平均;各地取市区代表点,海拔越高通常越凉。"}
              </p>
            </>
          )}
        </div>
        )}
      </main>

      <MethodDialog open={methodOpen} onClose={() => setMethodOpen(false)} />
      {shareNote && (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[95] flex justify-center px-4"
          style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
          role="status"
          aria-live="polite"
        >
          <div className="rounded-full border border-line bg-foreground px-3 py-1 text-[11.5px] text-background shadow-lg">
            {shareNote}
          </div>
        </div>
      )}
    </div>
  );
}
