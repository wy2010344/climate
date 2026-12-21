/**
 * 抓取各城 1995–2024 逐日平均气温 T2M(NASA POWER 再分析),计算趋势与年际波动 → src/lib/climate/trends.ts。
 *
 * 用法:node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/fetch-trends.mjs [cityId]
 *
 * 为什么另用 NASA POWER:Open-Meteo 免费层日限 1 万,31 年单城就要数千调用,抓不完 78 城;
 * POWER 是 NASA 免费开放接口,无密钥、不按调用次数限流,返回逐日 T2M / T2M_MAX / T2M_MIN。
 *
 * 口径(全部在 1995–2024 同一来源内计算,保证可比):
 *   - 30 年均值 = 30 个年均温的平均;近 10 年 = 2015–2024 的年均温平均;
 *   - 趋势 = 30 个年均温对年份做最小二乘线性回归的斜率(℃/10a),附标准误;
 *   - 年际波动 = 30 个年均温的样本标准差(1σ);
 *   - 最暖 / 最冷年 = 背离 30 年均值最多的年份;
 *
 * 原始 JSON 缓存在 .tmp-dbg/trends-cache/,重跑直接读缓存。
 */
import fs from "node:fs";
import path from "node:path";
import { CITIES } from "../src/lib/climate/cities.ts";

const API = "https://power.larc.nasa.gov/api/temporal/daily/point";
const CACHE = ".tmp-dbg/trends-cache";
const YEAR0 = 1995;
const YEAR1 = 2024;
const RECENT0 = 2015;
const OUT = "src/lib/climate/trends.ts";

const only = process.argv[2];
const targets = only ? CITIES.filter((c) => c.id === only) : CITIES;
if (targets.length === 0) {
  console.error(`未找到城市 ${only}`);
  process.exit(1);
}
fs.mkdirSync(CACHE, { recursive: true });

async function fetchPower(city, tries = 4) {
  const file = path.join(CACHE, `${city.id}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const q = new URLSearchParams({
    parameters: "T2M",
    community: "AG",
    longitude: String(city.lon),
    latitude: String(city.lat),
    start: `${YEAR0}0101`,
    end: `${YEAR1}1231`,
    format: "JSON",
    "time_standard": "LST",
  });
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(`${API}?${q}`, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const p = json?.properties?.parameter;
      if (!p?.T2M) throw new Error("返回缺少 properties.parameter.T2M");
      fs.writeFileSync(file, JSON.stringify(json));
      return json;
    } catch (e) {
      if (i === tries - 1) throw e;
      console.error(`  ! ${city.id} 第 ${i + 1} 次失败(${e.message}),重试…`);
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
}

const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const sd = (a) => {
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};
const r2 = (v) => Math.round(v * 100) / 100;

/** 由逐日序列计算趋势与极端日数。 */
function compute(json) {
  const p = json.properties.parameter;
  const keys = Object.keys(p.T2M).filter((k) => p.T2M[k] > -900);
  const byYear = new Map();
  for (const k of keys) {
    const y = Number(k.slice(0, 4));
    let cell = byYear.get(y);
    if (!cell) {
      cell = { t: [] };
      byYear.set(y, cell);
    }
    cell.t.push(p.T2M[k]);
  }
  const years = [];
  for (let y = YEAR0; y <= YEAR1; y++) {
    const cell = byYear.get(y);
    // 缺测太多的年份直接报错,避免悄悄算出残缺均值。
    if (!cell || cell.t.length < 330) throw new Error(`${y} 年有效日数不足(${cell?.t.length ?? 0})`);
    years.push({ y, mean: mean(cell.t) });
  }
  const annual = years.map((r) => r.mean);
  const base30 = mean(annual);
  const recent = years.filter((r) => r.y >= RECENT0);
  const recent10 = mean(recent.map((r) => r.mean));
  const delta10 = recent10 - base30;

  // 最小二乘:slope 为每年斜率,Sxx 为年份离差平方和。
  const xm = mean(years.map((r) => r.y));
  const Sxx = years.reduce((s, r) => s + (r.y - xm) ** 2, 0);
  const Sxy = years.reduce((s, r) => s + (r.y - xm) * (r.mean - base30), 0);
  const slope = Sxy / Sxx;
  const sse = years.reduce((s, r) => s + (r.mean - (base30 + slope * (r.y - xm))) ** 2, 0);
  const se = Math.sqrt(sse / (years.length - 2) / Sxx);

  let warm = years[0], cold = years[0];
  for (const r of years) {
    if (r.mean > warm.mean) warm = r;
    if (r.mean < cold.mean) cold = r;
  }
  return {
    mean30: r2(base30),
    mean10: r2(recent10),
    delta10: r2(delta10),
    trend: r2(slope * 10),
    trendSe: r2(se * 10),
    sigma: r2(sd(annual)),
    warmestYear: warm.y,
    warmestAnom: r2(warm.mean - base30),
    coldestYear: cold.y,
    coldestAnom: r2(cold.mean - base30),
  };
}

console.log(`▶ 抓取 ${targets.length} 城 ${YEAR0}–${YEAR1} 逐日气温(NASA POWER)`);
const results = new Map();
let done = 0;
const queue = [...targets];
async function worker() {
  for (;;) {
    const city = queue.shift();
    if (!city) return;
    const t0 = Date.now();
    const json = await fetchPower(city);
    const stat = compute(json);
    results.set(city.id, stat);
    done++;
    console.log(
      `  [${done}/${targets.length}] ${city.id} ${((Date.now() - t0) / 1000).toFixed(1)}s` +
        ` · 近10年较30年 ${stat.delta10 >= 0 ? "+" : ""}${stat.delta10}℃ · 趋势 ${stat.trend >= 0 ? "+" : ""}${stat.trend}℃/10a` +
        ` · σ ${stat.sigma}`,
    );
  }
}
await Promise.all(Array.from({ length: 4 }, worker));

if (only) {
  console.log("单城模式只打印结果,不写文件:");
  console.log(results.get(only));
  process.exit(0);
}

// 按 CITIES 顺序写回 trends.ts
if (results.size !== CITIES.length) {
  console.error(`城市数不齐(${results.size}/${CITIES.length}),不写文件`);
  process.exit(1);
}
const body = CITIES.map((c) => {
  const s = results.get(c.id);
  return `  ${c.id}: { mean30: ${s.mean30}, mean10: ${s.mean10}, delta10: ${s.delta10}, trend: ${s.trend}, trendSe: ${s.trendSe}, sigma: ${s.sigma}, warmestYear: ${s.warmestYear}, warmestAnom: ${s.warmestAnom}, coldestYear: ${s.coldestYear}, coldestAnom: ${s.coldestAnom} },`;
}).join("\n");
const out = `/**
 * 各城气候趋势与年际波动(自动生成,请勿手改)。
 * 数据源:NASA POWER 逐日平均气温 T2M(NASA 再分析,1995–2024,共 30 年),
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

export const TREND_BASE = "${YEAR0}–${YEAR1}";
export const TREND_RECENT = "${RECENT0}–${YEAR1}";

export const TRENDS: Record<CityId, CityTrend> = {
${body}
};
`;
fs.writeFileSync(OUT, out);
console.log(`✓ 已写出 ${OUT}(${CITIES.length} 城)`);
