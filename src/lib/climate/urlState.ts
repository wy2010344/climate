/**
 * 主界面关键状态 ↔ URL hash。
 * 手机上把某一座城、某个视图的链接收藏或转发给朋友,打开就直达;刷新也能回到原处。
 * 只放稳定、可分享的字段;搜索词 / 排序这类临时筛选不入 URL。
 */
import { DIMENSIONS, type DimKey } from "./score";
import type { CityId } from "./types";

export type ViewMode = "band" | "compare" | "map" | "rank" | "scale";
export type CompareMetric = "max" | "mean" | "min" | "hum";
/** 推荐视图:单城排行 / 候鸟迁徙组合。 */
export type RankMode = "single" | "migrate";

export interface AppUrlState {
  view: ViewMode;
  rankMode: RankMode;
  selected: CityId;
  picked: CityId[];
  metric: CompareMetric;
  dim: DimKey;
  /** 未指定时返回 undefined,由调用方回落到 localStorage / 1 月。 */
  startMonth: number | undefined;
}

export const DEFAULT_PICKED: CityId[] = ["kunming", "chongqing", "shenzhen"];

const VIEWS: ViewMode[] = ["band", "compare", "map", "rank", "scale"];
const METRICS: CompareMetric[] = ["max", "mean", "min", "hum"];
const DEFAULT_INPUT: Omit<AppUrlState, "startMonth"> = {
  view: "map",
  rankMode: "single",
  selected: "kunming",
  picked: DEFAULT_PICKED,
  metric: "mean",
  dim: "overall",
};

/** 解析 hash;非法值一律忽略并回落到默认值,不因手改 URL 而崩(旧链接里的 mm 参数自动忽略)。 */
export function parseUrlState(validCityIds: ReadonlySet<string>, hash: string): AppUrlState {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const city = (v: string | null): CityId | null =>
    v && validCityIds.has(v) ? (v as CityId) : null;

  const view = VIEWS.find((v) => v === q.get("view")) ?? DEFAULT_INPUT.view;
  const rankMode: RankMode = q.get("rank") === "migrate" ? "migrate" : DEFAULT_INPUT.rankMode;
  const selected = city(q.get("city")) ?? DEFAULT_INPUT.selected;
  const metric = METRICS.find((v) => v === q.get("metric")) ?? DEFAULT_INPUT.metric;
  const dim = DIMENSIONS.find((d) => d.key === q.get("dim"))?.key ?? DEFAULT_INPUT.dim;

  // picked 缺省 = 默认三城;显式为空(picked=)表示一个都不选,两者要区分。
  let picked: CityId[] = DEFAULT_PICKED;
  if (q.has("picked")) {
    const ids = (q.get("picked") ?? "").split(",").map(city).filter((v): v is CityId => v !== null);
    picked = Array.from(new Set(ids));
  }

  const startRaw = Number(q.get("start"));
  const startMonth =
    q.has("start") && Number.isInteger(startRaw) && startRaw >= 1 && startRaw <= 12 ? startRaw : undefined;

  return { view, rankMode, selected, picked, metric, dim, startMonth };
}

/** 序列化 hash(默认值不写,保持链接短);全部为默认时返回空串。 */
export function serializeUrlState(s: AppUrlState): string {
  const q = new URLSearchParams();
  if (s.view !== DEFAULT_INPUT.view) q.set("view", s.view);
  if (s.rankMode !== DEFAULT_INPUT.rankMode) q.set("rank", s.rankMode);
  if (s.selected !== DEFAULT_INPUT.selected) q.set("city", s.selected);
  const isDefaultPicked =
    s.picked.length === DEFAULT_PICKED.length && s.picked.every((id, i) => id === DEFAULT_PICKED[i]);
  if (!isDefaultPicked) q.set("picked", s.picked.join(","));
  if (s.metric !== DEFAULT_INPUT.metric) q.set("metric", s.metric);
  if (s.dim !== DEFAULT_INPUT.dim) q.set("dim", s.dim);
  if (s.startMonth && s.startMonth >= 1 && s.startMonth <= 12 && s.startMonth !== 1) {
    q.set("start", String(s.startMonth));
  }
  const str = q.toString();
  return str ? `#${str}` : "";
}
