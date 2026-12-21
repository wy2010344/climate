/**
 * 各城气候趋势与年际波动(自动生成,请勿手改)。
 * 数据源:NASA POWER 逐日 T2M / T2M_MAX / T2M_MIN(NASA 再分析,1995–2024,共 30 年),
 * 生成命令:node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/fetch-trends.mjs
 *
 * 与 data.ts 的 ERA5 30 年均值来源不同,故本文件所有量都在 POWER 内部自洽计算,
 * 只用于描述「变化」——近 10 年较 30 年的偏差、线性趋势、年际波动;
 * 平均态(月均温、评分)仍用 data.ts / env.ts,不用本文件替代。
 * 极端日数不从本文件取:格点地形误差会放大,改用 env.ts 的 ERA5 近 3 年 hot30 / frost。
 *
 * 字段:
 *   mean30 / mean10  :1995–2024 与 2015–2024 的年均温(℃)
 *   delta10          :mean10 − mean30(℃),正值为近 10 年更暖
 *   trend / trendSe  :30 个年均温对年份的线性趋势斜率(℃/10a)及其标准误
 *   sigma            :30 个年均温的样本标准差(℃),年际波动的 1σ
 *   warmestYear/Anom :最暖年及其相对 30 年均值的距平(℃)
 *   coldestYear/Anom :最冷年及其距平(℃)
 */
import type { CityId } from "./types";

export interface CityTrend {
  mean30: number;
  mean10: number;
  delta10: number;
  trend: number;
  trendSe: number;
  sigma: number;
  warmestYear: number;
  warmestAnom: number;
  coldestYear: number;
  coldestAnom: number;
}

export const TREND_BASE = "1995–2024";
export const TREND_RECENT = "2015–2024";

export const TRENDS: Record<CityId, CityTrend> = {
  kunming: { mean30: 15.32, mean10: 15.64, delta10: 0.32, trend: 0.36, trendSe: 0.07, sigma: 0.46, warmestYear: 2023, warmestAnom: 0.84, coldestYear: 1997, coldestAnom: -0.85 },
  yuxi: { mean30: 16.13, mean10: 16.48, delta10: 0.35, trend: 0.36, trendSe: 0.08, sigma: 0.49, warmestYear: 2019, warmestAnom: 0.94, coldestYear: 1997, coldestAnom: -0.81 },
  mengzi: { mean30: 17.33, mean10: 17.74, delta10: 0.41, trend: 0.41, trendSe: 0.09, sigma: 0.55, warmestYear: 2024, warmestAnom: 1.11, coldestYear: 2008, coldestAnom: -0.84 },
  puer: { mean30: 18.72, mean10: 19.1, delta10: 0.38, trend: 0.33, trendSe: 0.07, sigma: 0.44, warmestYear: 2024, warmestAnom: 1.02, coldestYear: 2011, coldestAnom: -0.71 },
  yongren: { mean30: 17.83, mean10: 18.16, delta10: 0.33, trend: 0.38, trendSe: 0.08, sigma: 0.52, warmestYear: 2023, warmestAnom: 1.09, coldestYear: 2000, coldestAnom: -0.94 },
  chongqing: { mean30: 18.3, mean10: 18.49, delta10: 0.18, trend: 0.09, trendSe: 0.1, sigma: 0.46, warmestYear: 2024, warmestAnom: 1.11, coldestYear: 2012, coldestAnom: -0.79 },
  shenzhen: { mean30: 23.48, mean10: 23.93, delta10: 0.46, trend: 0.39, trendSe: 0.06, sigma: 0.45, warmestYear: 2021, warmestAnom: 0.88, coldestYear: 1995, coldestAnom: -0.91 },
  qujing: { mean30: 14.28, mean10: 14.62, delta10: 0.33, trend: 0.37, trendSe: 0.07, sigma: 0.48, warmestYear: 2023, warmestAnom: 1.09, coldestYear: 1997, coldestAnom: -0.89 },
  xingyi: { mean30: 16.8, mean10: 17.19, delta10: 0.39, trend: 0.33, trendSe: 0.1, sigma: 0.53, warmestYear: 2023, warmestAnom: 1.38, coldestYear: 2008, coldestAnom: -1.18 },
  renhe: { mean30: 17.82, mean10: 18.16, delta10: 0.34, trend: 0.37, trendSe: 0.09, sigma: 0.51, warmestYear: 2023, warmestAnom: 1.15, coldestYear: 2000, coldestAnom: -0.89 },
  lincang: { mean30: 17.09, mean10: 17.32, delta10: 0.22, trend: 0.23, trendSe: 0.07, sigma: 0.38, warmestYear: 2023, warmestAnom: 0.87, coldestYear: 1997, coldestAnom: -0.72 },
  baoshan: { mean30: 16.06, mean10: 16.24, delta10: 0.18, trend: 0.2, trendSe: 0.07, sigma: 0.38, warmestYear: 2023, warmestAnom: 0.78, coldestYear: 1997, coldestAnom: -0.87 },
  gejiu: { mean30: 17.33, mean10: 17.74, delta10: 0.41, trend: 0.41, trendSe: 0.09, sigma: 0.55, warmestYear: 2024, warmestAnom: 1.11, coldestYear: 2008, coldestAnom: -0.84 },
  yuanyang: { mean30: 18.07, mean10: 18.43, delta10: 0.36, trend: 0.34, trendSe: 0.08, sigma: 0.49, warmestYear: 2024, warmestAnom: 1.05, coldestYear: 2011, coldestAnom: -0.79 },
  lvchun: { mean30: 18.37, mean10: 18.76, delta10: 0.39, trend: 0.36, trendSe: 0.08, sigma: 0.48, warmestYear: 2024, warmestAnom: 1.07, coldestYear: 2011, coldestAnom: -0.78 },
  honghe: { mean30: 17.94, mean10: 18.34, delta10: 0.4, trend: 0.38, trendSe: 0.08, sigma: 0.52, warmestYear: 2024, warmestAnom: 1.05, coldestYear: 2008, coldestAnom: -0.74 },
  mojiang: { mean30: 18.26, mean10: 18.73, delta10: 0.47, trend: 0.41, trendSe: 0.09, sigma: 0.55, warmestYear: 2019, warmestAnom: 1.17, coldestYear: 2000, coldestAnom: -0.8 },
  yuanjiang: { mean30: 18.26, mean10: 18.73, delta10: 0.47, trend: 0.41, trendSe: 0.09, sigma: 0.55, warmestYear: 2019, warmestAnom: 1.17, coldestYear: 2000, coldestAnom: -0.8 },
  dali: { mean30: 14.26, mean10: 14.51, delta10: 0.25, trend: 0.28, trendSe: 0.07, sigma: 0.41, warmestYear: 2023, warmestAnom: 0.72, coldestYear: 1997, coldestAnom: -0.96 },
  tengchong: { mean30: 16.71, mean10: 16.84, delta10: 0.12, trend: 0.15, trendSe: 0.08, sigma: 0.38, warmestYear: 2023, warmestAnom: 0.64, coldestYear: 1997, coldestAnom: -0.9 },
  chuxiong: { mean30: 16.03, mean10: 16.33, delta10: 0.3, trend: 0.33, trendSe: 0.08, sigma: 0.46, warmestYear: 2023, warmestAnom: 0.94, coldestYear: 1997, coldestAnom: -0.9 },
  chengjiang: { mean30: 16.35, mean10: 16.72, delta10: 0.37, trend: 0.39, trendSe: 0.08, sigma: 0.5, warmestYear: 2023, warmestAnom: 1, coldestYear: 1997, coldestAnom: -0.79 },
  tonghai: { mean30: 17.22, mean10: 17.61, delta10: 0.39, trend: 0.38, trendSe: 0.08, sigma: 0.51, warmestYear: 2019, warmestAnom: 1.04, coldestYear: 1997, coldestAnom: -0.79 },
  jianshui: { mean30: 17.33, mean10: 17.74, delta10: 0.41, trend: 0.41, trendSe: 0.09, sigma: 0.55, warmestYear: 2024, warmestAnom: 1.11, coldestYear: 2008, coldestAnom: -0.84 },
  kaiyuan: { mean30: 17.33, mean10: 17.74, delta10: 0.41, trend: 0.41, trendSe: 0.09, sigma: 0.55, warmestYear: 2024, warmestAnom: 1.11, coldestYear: 2008, coldestAnom: -0.84 },
  shiping: { mean30: 17.94, mean10: 18.34, delta10: 0.4, trend: 0.38, trendSe: 0.08, sigma: 0.52, warmestYear: 2024, warmestAnom: 1.05, coldestYear: 2008, coldestAnom: -0.74 },
  mile: { mean30: 16.14, mean10: 16.44, delta10: 0.3, trend: 0.34, trendSe: 0.09, sigma: 0.51, warmestYear: 2023, warmestAnom: 1.13, coldestYear: 1997, coldestAnom: -0.76 },
  luxi: { mean30: 16.14, mean10: 16.44, delta10: 0.3, trend: 0.34, trendSe: 0.09, sigma: 0.51, warmestYear: 2023, warmestAnom: 1.13, coldestYear: 1997, coldestAnom: -0.76 },
  weishan: { mean30: 15.59, mean10: 15.84, delta10: 0.25, trend: 0.28, trendSe: 0.07, sigma: 0.41, warmestYear: 2023, warmestAnom: 0.89, coldestYear: 1997, coldestAnom: -0.88 },
  pingbian: { mean30: 17.9, mean10: 18.29, delta10: 0.39, trend: 0.33, trendSe: 0.08, sigma: 0.49, warmestYear: 2024, warmestAnom: 1.05, coldestYear: 2011, coldestAnom: -0.91 },
  jingdong: { mean30: 17.12, mean10: 17.36, delta10: 0.23, trend: 0.25, trendSe: 0.07, sigma: 0.4, warmestYear: 2023, warmestAnom: 0.88, coldestYear: 1997, coldestAnom: -0.74 },
  xichang: { mean30: 11.12, mean10: 11.47, delta10: 0.35, trend: 0.31, trendSe: 0.07, sigma: 0.43, warmestYear: 2023, warmestAnom: 1.07, coldestYear: 2000, coldestAnom: -0.77 },
  guangzhou: { mean30: 22.63, mean10: 23.15, delta10: 0.52, trend: 0.41, trendSe: 0.09, sigma: 0.54, warmestYear: 2021, warmestAnom: 1.21, coldestYear: 1995, coldestAnom: -0.96 },
  zhuhai: { mean30: 23.48, mean10: 23.93, delta10: 0.46, trend: 0.39, trendSe: 0.06, sigma: 0.45, warmestYear: 2021, warmestAnom: 0.88, coldestYear: 1995, coldestAnom: -0.91 },
  shantou: { mean30: 22.27, mean10: 22.64, delta10: 0.37, trend: 0.26, trendSe: 0.07, sigma: 0.38, warmestYear: 2021, warmestAnom: 0.92, coldestYear: 1995, coldestAnom: -0.73 },
  shaoguan: { mean30: 19.05, mean10: 19.56, delta10: 0.51, trend: 0.39, trendSe: 0.07, sigma: 0.49, warmestYear: 2021, warmestAnom: 1.07, coldestYear: 2011, coldestAnom: -0.94 },
  zhanjiang: { mean30: 23.64, mean10: 23.99, delta10: 0.35, trend: 0.2, trendSe: 0.09, sigma: 0.44, warmestYear: 2019, warmestAnom: 1.01, coldestYear: 2011, coldestAnom: -0.97 },
  meizhou: { mean30: 20.79, mean10: 21.34, delta10: 0.55, trend: 0.4, trendSe: 0.09, sigma: 0.55, warmestYear: 2021, warmestAnom: 1.7, coldestYear: 2011, coldestAnom: -0.74 },
  zhaoqing: { mean30: 21.98, mean10: 22.47, delta10: 0.49, trend: 0.34, trendSe: 0.09, sigma: 0.52, warmestYear: 2021, warmestAnom: 1.23, coldestYear: 2008, coldestAnom: -0.84 },
  huizhou: { mean30: 22.42, mean10: 22.9, delta10: 0.48, trend: 0.43, trendSe: 0.08, sigma: 0.52, warmestYear: 2021, warmestAnom: 1.18, coldestYear: 1995, coldestAnom: -1.04 },
  nanning: { mean30: 21.8, mean10: 22.03, delta10: 0.23, trend: 0.1, trendSe: 0.1, sigma: 0.46, warmestYear: 2023, warmestAnom: 0.91, coldestYear: 2011, coldestAnom: -1.09 },
  liuzhou: { mean30: 20.22, mean10: 20.61, delta10: 0.39, trend: 0.24, trendSe: 0.09, sigma: 0.46, warmestYear: 2023, warmestAnom: 1.24, coldestYear: 2011, coldestAnom: -1.01 },
  guilin: { mean30: 17.58, mean10: 17.99, delta10: 0.41, trend: 0.28, trendSe: 0.08, sigma: 0.47, warmestYear: 2023, warmestAnom: 1.19, coldestYear: 2011, coldestAnom: -1.02 },
  wuzhou: { mean30: 21.86, mean10: 22.24, delta10: 0.38, trend: 0.18, trendSe: 0.1, sigma: 0.5, warmestYear: 2021, warmestAnom: 1.3, coldestYear: 2008, coldestAnom: -0.97 },
  beihai: { mean30: 23.96, mean10: 24.38, delta10: 0.42, trend: 0.25, trendSe: 0.09, sigma: 0.48, warmestYear: 2019, warmestAnom: 1.05, coldestYear: 2011, coldestAnom: -1.09 },
  baise: { mean30: 20.31, mean10: 20.6, delta10: 0.29, trend: 0.18, trendSe: 0.09, sigma: 0.46, warmestYear: 2023, warmestAnom: 1.29, coldestYear: 2011, coldestAnom: -1.09 },
  hechi: { mean30: 19.41, mean10: 19.77, delta10: 0.36, trend: 0.23, trendSe: 0.09, sigma: 0.49, warmestYear: 2023, warmestAnom: 1.47, coldestYear: 2011, coldestAnom: -1.07 },
  yulin: { mean30: 21.79, mean10: 22.12, delta10: 0.33, trend: 0.14, trendSe: 0.09, sigma: 0.45, warmestYear: 2021, warmestAnom: 0.82, coldestYear: 2011, coldestAnom: -1.07 },
  guiyang: { mean30: 14.73, mean10: 15.05, delta10: 0.32, trend: 0.19, trendSe: 0.09, sigma: 0.43, warmestYear: 2023, warmestAnom: 1.03, coldestYear: 2011, coldestAnom: -0.95 },
  zunyi: { mean30: 15.57, mean10: 15.82, delta10: 0.25, trend: 0.17, trendSe: 0.09, sigma: 0.43, warmestYear: 2023, warmestAnom: 1.06, coldestYear: 2012, coldestAnom: -0.91 },
  liupanshui: { mean30: 14.05, mean10: 14.39, delta10: 0.34, trend: 0.25, trendSe: 0.09, sigma: 0.48, warmestYear: 2023, warmestAnom: 1.12, coldestYear: 2008, coldestAnom: -1.03 },
  anshun: { mean30: 14.86, mean10: 15.15, delta10: 0.3, trend: 0.15, trendSe: 0.09, sigma: 0.44, warmestYear: 2023, warmestAnom: 1.04, coldestYear: 2008, coldestAnom: -0.97 },
  bijie: { mean30: 13.34, mean10: 13.65, delta10: 0.31, trend: 0.22, trendSe: 0.09, sigma: 0.46, warmestYear: 2024, warmestAnom: 1.12, coldestYear: 2008, coldestAnom: -0.86 },
  tongren: { mean30: 16.17, mean10: 16.59, delta10: 0.43, trend: 0.3, trendSe: 0.09, sigma: 0.51, warmestYear: 2023, warmestAnom: 1.42, coldestYear: 2012, coldestAnom: -1.05 },
  kaili: { mean30: 15.33, mean10: 15.68, delta10: 0.35, trend: 0.23, trendSe: 0.09, sigma: 0.47, warmestYear: 2023, warmestAnom: 1.3, coldestYear: 2011, coldestAnom: -0.92 },
  chengdu: { mean30: 17.59, mean10: 18.01, delta10: 0.42, trend: 0.22, trendSe: 0.11, sigma: 0.55, warmestYear: 2024, warmestAnom: 1.38, coldestYear: 2012, coldestAnom: -1.06 },
  mianyang: { mean30: 14.93, mean10: 15.4, delta10: 0.47, trend: 0.29, trendSe: 0.1, sigma: 0.54, warmestYear: 2024, warmestAnom: 1.29, coldestYear: 2012, coldestAnom: -1.05 },
  yibin: { mean30: 18.45, mean10: 18.73, delta10: 0.28, trend: 0.13, trendSe: 0.1, sigma: 0.5, warmestYear: 2024, warmestAnom: 1.36, coldestYear: 2012, coldestAnom: -0.9 },
  luzhou: { mean30: 18.31, mean10: 18.47, delta10: 0.15, trend: 0.06, trendSe: 0.1, sigma: 0.45, warmestYear: 2024, warmestAnom: 1.17, coldestYear: 2012, coldestAnom: -0.67 },
  nanchong: { mean30: 17.35, mean10: 17.56, delta10: 0.21, trend: 0.02, trendSe: 0.11, sigma: 0.49, warmestYear: 2024, warmestAnom: 1.13, coldestYear: 2012, coldestAnom: -0.9 },
  dazhou: { mean30: 16.71, mean10: 17.04, delta10: 0.33, trend: 0.14, trendSe: 0.1, sigma: 0.47, warmestYear: 2024, warmestAnom: 1.07, coldestYear: 2012, coldestAnom: -0.9 },
  kangding: { mean30: 2.65, mean10: 2.83, delta10: 0.18, trend: 0.23, trendSe: 0.08, sigma: 0.41, warmestYear: 2009, warmestAnom: 0.72, coldestYear: 1997, coldestAnom: -1.11 },
  maerkang: { mean30: 2.2, mean10: 2.39, delta10: 0.18, trend: 0.18, trendSe: 0.07, sigma: 0.36, warmestYear: 2023, warmestAnom: 0.53, coldestYear: 1997, coldestAnom: -0.89 },
  wenshan: { mean30: 16.61, mean10: 16.96, delta10: 0.35, trend: 0.34, trendSe: 0.08, sigma: 0.49, warmestYear: 2023, warmestAnom: 0.99, coldestYear: 2011, coldestAnom: -0.78 },
  yanshan: { mean30: 16.61, mean10: 16.96, delta10: 0.35, trend: 0.34, trendSe: 0.08, sigma: 0.49, warmestYear: 2023, warmestAnom: 0.99, coldestYear: 2011, coldestAnom: -0.78 },
  qiubei: { mean30: 16.89, mean10: 17.2, delta10: 0.31, trend: 0.34, trendSe: 0.09, sigma: 0.51, warmestYear: 2023, warmestAnom: 1.11, coldestYear: 2008, coldestAnom: -0.82 },
  guangnan: { mean30: 17.38, mean10: 17.78, delta10: 0.41, trend: 0.36, trendSe: 0.09, sigma: 0.53, warmestYear: 2023, warmestAnom: 1.32, coldestYear: 2008, coldestAnom: -0.99 },
  xichou: { mean30: 16.61, mean10: 16.96, delta10: 0.35, trend: 0.34, trendSe: 0.08, sigma: 0.49, warmestYear: 2023, warmestAnom: 0.99, coldestYear: 2011, coldestAnom: -0.78 },
  maguan: { mean30: 17.1, mean10: 17.5, delta10: 0.4, trend: 0.3, trendSe: 0.08, sigma: 0.46, warmestYear: 2024, warmestAnom: 1.01, coldestYear: 2011, coldestAnom: -0.96 },
  hekou: { mean30: 19.98, mean10: 20.39, delta10: 0.41, trend: 0.31, trendSe: 0.08, sigma: 0.48, warmestYear: 2019, warmestAnom: 0.97, coldestYear: 2011, coldestAnom: -1.06 },
  yuanmou: { mean30: 16.55, mean10: 16.85, delta10: 0.3, trend: 0.37, trendSe: 0.08, sigma: 0.5, warmestYear: 2023, warmestAnom: 0.96, coldestYear: 2000, coldestAnom: -0.9 },
  sanya: { mean30: 24.1, mean10: 24.4, delta10: 0.3, trend: 0.21, trendSe: 0.07, sigma: 0.36, warmestYear: 2019, warmestAnom: 0.75, coldestYear: 2011, coldestAnom: -0.82 },
  dongfang: { mean30: 24.72, mean10: 25.08, delta10: 0.35, trend: 0.25, trendSe: 0.08, sigma: 0.44, warmestYear: 2019, warmestAnom: 0.98, coldestYear: 2011, coldestAnom: -1.06 },
  lijiang: { mean30: 10.34, mean10: 10.63, delta10: 0.3, trend: 0.27, trendSe: 0.06, sigma: 0.38, warmestYear: 2023, warmestAnom: 0.7, coldestYear: 1997, coldestAnom: -1.02 },
  xining: { mean30: 5.29, mean10: 5.45, delta10: 0.16, trend: 0.08, trendSe: 0.08, sigma: 0.38, warmestYear: 1998, warmestAnom: 0.72, coldestYear: 2012, coldestAnom: -0.97 },
  harbin: { mean30: 4.23, mean10: 4.34, delta10: 0.11, trend: -0.1, trendSe: 0.14, sigma: 0.67, warmestYear: 2007, warmestAnom: 1.37, coldestYear: 2013, coldestAnom: -1.55 },
  dalian: { mean30: 11.62, mean10: 12.04, delta10: 0.42, trend: 0.17, trendSe: 0.11, sigma: 0.55, warmestYear: 2019, warmestAnom: 0.79, coldestYear: 2010, coldestAnom: -1.11 },
  qingdao: { mean30: 13.73, mean10: 14.23, delta10: 0.5, trend: 0.28, trendSe: 0.1, sigma: 0.54, warmestYear: 2023, warmestAnom: 0.99, coldestYear: 2011, coldestAnom: -1.05 },
};
