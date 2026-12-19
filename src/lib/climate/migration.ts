/**
 * 迁徙式旅居:双城 / 三城「候鸟组合」与逐月最佳城市。
 * 数据全部来自现有表:逐月舒适度来自 score.ts(随当前权重重算),坐标来自 cities.ts,
 * 租金 / 铁路 / 机场来自 archive.ts 的 FACTS;不引入新数据源。
 *
 * 组合求解是精确枚举(从满足硬条件的城市里穷举 2 城 / 3 城),每月取组合中舒适度最高的一城为主居地。
 * 约束:每城至少住 minMonths 个月、两两直线距离不超过上限;目标是全年均分最高,保住最差月。
 */
import { CLIMATES } from "./cities";
import type { CityScore } from "./score";
import type { CityId } from "./types";

const META = new Map(CLIMATES.map((c) => [c.id, c]));

/** 两城大圆距离(km,四舍五入到整数)。 */
export function distanceKm(a: CityId, b: CityId): number {
  const ma = META.get(a);
  const mb = META.get(b);
  if (!ma || !mb) return 0;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(mb.lat - ma.lat);
  const dLon = rad(mb.lon - ma.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(ma.lat)) * Math.cos(rad(mb.lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(6371 * 2 * Math.asin(Math.sqrt(h)));
}

export interface PlanSegment {
  city: CityId;
  /** 起始月(1–12);跨年段 from > to,如 10–3 月。 */
  from: number;
  to: number;
}

export interface PlanLeg {
  a: CityId;
  b: CityId;
  km: number;
}

export interface MigrationPlan {
  /** 组合城市(按候选中顺序)。 */
  cities: CityId[];
  /** 12 个月的主居城市,下标 0 = 1 月。 */
  assign: CityId[];
  /** 逐月取到的最高舒适度分。 */
  monthScores: number[];
  /** 全年均分(1 位小数)。 */
  mean: number;
  /** 最差月(1–12)与分数。 */
  worstMonth: number;
  worstScore: number;
  /** 一年内的换居次数(含 12 月→次年 1 月这一程,按循环年计)。 */
  moves: number;
  /** 相邻两段居住的连续区间;跨年段合并为一个(如 10–3 月)。 */
  segments: PlanSegment[];
  /** 实际发生过的换居城市对(去重),含直线距离。 */
  legs: PlanLeg[];
  /** 所有换居里最远的一程(km);无换居为 0。 */
  maxHopKm: number;
}

export interface MigrationOptions {
  /** 组合规模:2 或 3 城。 */
  size: 2 | 3;
  /** 每城至少居住月数,默认 2。 */
  minMonths?: number;
  /** 组合内两两直线距离上限(km);null 不限。 */
  maxDistanceKm?: number | null;
  /** 返回前 N 个方案,默认 8。 */
  limit?: number;
}

/** 把 12 个月归属拆成连续段;首尾同城时合并成跨年段(如 10–3 月)。 */
function buildSegments(assign: CityId[]): PlanSegment[] {
  const segs: PlanSegment[] = [];
  for (let i = 0; i < 12; i++) {
    const last = segs[segs.length - 1];
    if (last && last.city === assign[i]) last.to = i + 1;
    else segs.push({ city: assign[i], from: i + 1, to: i + 1 });
  }
  if (segs.length > 1 && segs[0].city === segs[segs.length - 1].city) {
    const first = segs.shift()!;
    const last = segs.pop()!;
    segs.push({ city: last.city, from: last.from, to: first.to });
  }
  return segs;
}

/**
 * 穷举候鸟组合并返回按全年均分排序的 Top N。
 * scores 须已按硬条件筛过;monthly 分数随 weights 重算,调用方用 useMemo 缓存即可。
 */
export function buildMigrationPlans(scores: CityScore[], opts: MigrationOptions): MigrationPlan[] {
  const { size, minMonths = 2, maxDistanceKm = null, limit = 8 } = opts;
  if (scores.length < size) return [];

  const plans: MigrationPlan[] = [];
  const n = scores.length;

  const evalCombo = (combo: CityScore[]) => {
    // 两两距离:先过距离约束,再逐月取最优
    const pairDist = new Map<string, number>();
    for (let i = 0; i < combo.length; i++) {
      for (let j = i + 1; j < combo.length; j++) {
        const km = distanceKm(combo[i].id, combo[j].id);
        if (maxDistanceKm != null && km > maxDistanceKm) return;
        pairDist.set(`${combo[i].id}|${combo[j].id}`, km);
      }
    }

    const assign: CityId[] = [];
    const monthScores: number[] = [];
    const used = new Array<number>(combo.length).fill(0);
    let prev = -1;
    for (let m = 0; m < 12; m++) {
      const row = combo.map((c) => c.months[m].score);
      const maxScore = Math.max(...row);
      let best = row.indexOf(maxScore);
      // 分差 ≤0.05 时优先留在上一月城市,减少无谓搬迁
      if (prev >= 0 && row[prev] >= maxScore - 0.05) best = prev;
      assign.push(combo[best].id);
      monthScores.push(row[best]);
      used[best] += 1;
      prev = best;
    }
    if (used.some((u) => u < minMonths)) return;

    let moves = 0;
    const legKeys = new Set<string>();
    let maxHopKm = 0;
    for (let m = 0; m < 12; m++) {
      const a = assign[m];
      const b = assign[(m + 1) % 12];
      if (a === b) continue;
      moves += 1;
      const [x, y] = a < b ? [a, b] : [b, a];
      const key = `${x}|${y}`;
      if (!legKeys.has(key)) {
        legKeys.add(key);
        maxHopKm = Math.max(maxHopKm, distanceKm(x, y));
      }
    }
    if (moves === 0) return;

    const legs: PlanLeg[] = Array.from(legKeys).map((key) => {
      const [a, b] = key.split("|") as [CityId, CityId];
      return { a, b, km: distanceKm(a, b) };
    });
    const rawMean = monthScores.reduce((s, v) => s + v, 0) / 12;
    let worstIdx = 0;
    for (let m = 1; m < 12; m++) if (monthScores[m] < monthScores[worstIdx]) worstIdx = m;

    plans.push({
      cities: combo.map((c) => c.id),
      assign,
      monthScores: monthScores.map((v) => Math.round(v * 10) / 10),
      mean: Math.round(rawMean * 10) / 10,
      worstMonth: worstIdx + 1,
      worstScore: Math.round(monthScores[worstIdx] * 10) / 10,
      moves,
      segments: buildSegments(assign),
      legs,
      maxHopKm,
    });
  };

  if (size === 2) {
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) evalCombo([scores[i], scores[j]]);
  } else {
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++)
        for (let k = j + 1; k < n; k++) evalCombo([scores[i], scores[j], scores[k]]);
  }

  plans.sort(
    (a, b) =>
      b.mean - a.mean ||
      b.worstScore - a.worstScore ||
      a.moves - b.moves ||
      a.maxHopKm - b.maxHopKm ||
      a.cities.join(",").localeCompare(b.cities.join(",")),
  );
  return plans.slice(0, limit);
}

export interface MonthLeader {
  m: number;
  top: Array<{ id: CityId; name: string; region: string; score: number }>;
}

/** 每月舒适度前 N 的城市(基于已按硬条件筛过的评分)。 */
export function monthlyLeaders(scores: CityScore[], topN = 3): MonthLeader[] {
  return Array.from({ length: 12 }, (_, idx) => {
    const top = [...scores]
      .sort((a, b) => b.months[idx].score - a.months[idx].score)
      .slice(0, topN)
      .map((s) => ({
        id: s.id,
        name: s.name,
        region: s.region,
        score: Math.round(s.months[idx].score * 10) / 10,
      }));
    return { m: idx + 1, top };
  });
}

/** 单城全年最差月(用于「低谷」指标)。 */
export function worstMonthOf(s: CityScore): { m: number; score: number } {
  let worst = s.months[0];
  for (const m of s.months) if (m.score < worst.score) worst = m;
  return { m: worst.m, score: worst.score };
}
