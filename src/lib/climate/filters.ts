/**
 * 「硬条件」筛选:旅居里常见的刚性要求(机场 / 铁路 / 三级医院 / 租金 / 海拔 / 灾害风险)
 * 作为一票否决条件,与加权排序正交:先筛掉不符合的,再按偏好维度排剩下的。
 * 字段全部来自 archive.ts 的 FACTS 与 CityMeta.elevation,不引入新数据。
 */
import { FACTS } from "./archive";
import type { CityMeta } from "./types";

export interface HardFilters {
  /** 必须有民航机场(含就近机场)。 */
  airport: boolean;
  /** 必须有铁路客运站(含动车 / 普速)。 */
  rail: boolean;
  /** 至少 1 家三级(含三甲)医院。 */
  hospital: boolean;
  /** 不受台风影响。 */
  noTyphoon: boolean;
  /** 排除地震活跃度高的城市(seismic = 2)。 */
  lowSeismic: boolean;
  /** 无较高地质灾害风险(滑坡 / 泥石流 / 岩溶)。 */
  noGeoHazard: boolean;
  /** 房租中位数上限,元/㎡·月;null 表示不限。 */
  maxRent: number | null;
  /** 海拔上限,m;null 表示不限。 */
  maxElevation: number | null;
}

export const NO_HARD_FILTERS: HardFilters = {
  airport: false,
  rail: false,
  hospital: false,
  noTyphoon: false,
  lowSeismic: false,
  noGeoHazard: false,
  maxRent: null,
  maxElevation: null,
};

/** 下拉可选档位(只给常用几档,避免手机端选项过长)。 */
export const RENT_LIMITS = [15, 20, 25, 30] as const;
export const ELEVATION_LIMITS = [1200, 1500, 2000, 2500] as const;

export function activeHardFilterCount(f: HardFilters): number {
  return [
    f.airport,
    f.rail,
    f.hospital,
    f.noTyphoon,
    f.lowSeismic,
    f.noGeoHazard,
    f.maxRent != null,
    f.maxElevation != null,
  ].filter(Boolean).length;
}

/** 是否同时满足所有已启用的硬条件。 */
export function matchesHardFilters(
  city: Pick<CityMeta, "id" | "elevation">,
  f: HardFilters,
): boolean {
  const facts = FACTS[city.id];
  if (f.airport && !facts.airport) return false;
  if (f.rail && !facts.rail) return false;
  if (f.hospital && facts.hospitals < 1) return false;
  if (f.noTyphoon && facts.typhoon) return false;
  if (f.lowSeismic && facts.seismic >= 2) return false;
  if (f.noGeoHazard && facts.geoHazard) return false;
  if (f.maxRent != null && facts.rent > f.maxRent) return false;
  if (f.maxElevation != null && city.elevation > f.maxElevation) return false;
  return true;
}
