/**
 * 抓取 NOAA GSOD 逐日站点数据,计算各城「极端体感」统计,生成 src/lib/climate/extremes.ts。
 *
 * 数据源:
 *   - 站点清单:NOAA ISD history(isd-history.csv),筛中国大陆 5xxxxx 站(含 CH / CN 两种国家码)
 *   - 日值:NOAA GSOD(Global Summary of the Day)
 *     https://www.ncei.noaa.gov/data/global-summary-of-the-day/access/<year>/<USAF><WBAN>.csv
 *     字段:MAX / MIN(华氏,已转℃)、DEWP(日均露点)、WDSP(平均风速,节→km/h)
 *   - ENSO 相位:NOAA CPC ONI(oni.ascii.txt,季节滑动平均)
 *
 * 口径(写进界面与 README,勿悄悄改):
 *   - 每城匹配最近的 GSOD 站;按「距离 + 站城海拔差」分级:
 *       city(≤30 km 且高差≤300 m) / near(≤50 km 且高差≤300 m) / ref(≤80 km) / far(>80 km)
 *   - 站城海拔差按 6.5℃/km 订正气温、2.0℃/km 订正露点(城区海拔更高则降温)
 *   - 热指数(HI)用 Rothfusz 公式:白天 = Tmax + 当日均露点算出的相对湿度;夜间 = Tmin + 同法;
 *     日均露点配午后最高温,午后湿度会略被高估,故 HI 偏保守(略高)。仅作气候统计,非逐日预报。
 *   - 年缺测 >35 天(有效日 <330)的年份不参与统计;再用年均温 / 年最热 HI / 年最低风寒的稳健离群检测剔除问题年
 *   - 重现期:高温(年最热日体感)与低温(年最低风寒,取负)都用年极值 Gumbel 矩法拟合;同一口径,避免 GPD 外推失控
 *   - ENSO 相位按年份夏季 JJA / 冬季 DJF 的 ONI ±0.5 分组(非正式「连续 5 季」事件清单)
 *
 * 运行:node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/fetch-extremes.mjs
 * 缓存:.tmp-dbg/gsod/(站点表 / ONI / 逐日 csv,已 gitignore)
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CITIES } from "../src/lib/climate/cities.ts";

const run = promisify(execFile);

const START = 1995;
const END = 2024;
const DIR = ".tmp-dbg/gsod";
const CACHE = path.join(DIR, "cache");
const INVENTORY = path.join(DIR, "isd-history.csv");
const ONI_FILE = path.join(DIR, "oni.ascii.txt");
fs.mkdirSync(CACHE, { recursive: true });

const r1 = (v) => Math.round(v * 10) / 10;
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

/* ---------- 下载(经系统代理的 curl;Node fetch 不走代理会超时) ---------- */
async function curl(url, file) {
  try {
    const { stdout } = await run("curl", ["-s", "-m", "60", "--ssl-no-revoke", "-w", "%{http_code}", "-o", file, url]);
    return stdout.trim() === "200";
  } catch {
    return false;
  }
}

/* ---------- CSV 解析(NAME 字段含逗号,必须处理引号) ---------- */
function csv(line) {
  const out = [];
  let cur = "";
  let q = false;
  for (let j = 0; j < line.length; j++) {
    const ch = line[j];
    if (q) {
      if (ch === '"') {
        if (line[j + 1] === '"') {
          cur += '"';
          j++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/* ---------- 热指数 / 风寒 / 相对湿度 ---------- */
const F2C = (f) => ((f - 32) * 5) / 9;
const es = (t) => Math.exp((17.625 * t) / (243.04 + t));
function rhAt(t, td) {
  return Math.max(1, Math.min(100, (100 * es(td)) / es(t)));
}
/** Rothfusz 热指数(℃)。T<27℃ 时返回气温本身。 */
function heatIndex(tc, rh) {
  const T = (tc * 9) / 5 + 32;
  if (T < 80) return tc;
  let hi =
    -42.379 +
    2.04901523 * T +
    10.14333127 * rh -
    0.22475541 * T * rh -
    0.00683783 * T * T -
    0.05481717 * rh * rh +
    0.00122874 * T * T * rh +
    0.00085282 * T * rh * rh -
    0.00000199 * T * T * rh * rh;
  if (rh < 13 && T >= 80 && T <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(T - 95)) / 17);
  if (rh > 85 && T >= 80 && T <= 87) hi += ((rh - 85) / 10) * ((87 - T) / 5);
  return ((hi - 32) * 5) / 9;
}
/** 风寒(℃)。T>10℃ 或风<4.8km/h 时无定义,返回气温。 */
function windChill(tc, kmh) {
  if (tc > 10 || kmh < 4.8) return tc;
  const T = (tc * 9) / 5 + 32;
  const V = kmh * 0.621371;
  const wc = 35.74 + 0.6215 * T - 35.75 * Math.pow(V, 0.16) + 0.4275 * T * Math.pow(V, 0.16);
  return ((wc - 32) * 5) / 9;
}

/* ---------- 统计工具 ---------- */
function quantile(sorted, p) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}
function medianMad(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const med = quantile(s, 0.5);
  const dev = s.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  return { med, mad: quantile(dev, 0.5) * 1.4826 };
}

/** Gumbel(极大值)重现水平,矩法。 */
function gumbelRL(values, T) {
  const n = values.length;
  if (n < 10) return null;
  const m = mean(values);
  const s = Math.sqrt(values.reduce((acc, v) => acc + (v - m) ** 2, 0) / (n - 1));
  const a = (s * Math.sqrt(6)) / Math.PI;
  const mu = m - 0.5772156649 * a;
  return mu - a * Math.log(-Math.log(1 - 1 / T));
}

/* ---------- 1. 站点清单与匹配 ---------- */
async function ensureInputs() {
  if (!fs.existsSync(INVENTORY)) {
    console.log("下载 NOAA ISD 站点表 …");
    const ok = await curl("https://www.ncei.noaa.gov/pub/data/noaa/isd-history.csv", INVENTORY);
    if (!ok) throw new Error("站点表下载失败");
  }
  if (!fs.existsSync(ONI_FILE)) {
    console.log("下载 NOAA ONI …");
    const ok = await curl("https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt", ONI_FILE);
    if (!ok) throw new Error("ONI 下载失败");
  }
}

function loadStations() {
  const lines = fs.readFileSync(INVENTORY, "utf8").split(/\r?\n/).slice(1).filter(Boolean);
  const rows = [];
  for (const l of lines) {
    const c = csv(l);
    if (c.length < 11) continue;
    const usaf = c[0];
    const wban = c[1];
    const lat = +c[6];
    const lon = +c[7];
    const elev = +c[8];
    if (!/^5\d{5}$/.test(usaf)) continue;
    if (c[3] !== "CH" && c[3] !== "CN") continue;
    if (!(lat >= 15 && lat <= 55 && lon >= 70 && lon <= 140)) continue;
    if (!(c[9] <= "20100101" && c[10] >= "20151231")) continue;
    rows.push({ id: usaf + wban, name: c[2], lat, lon, elev, begin: c[9], end: c[10] });
  }
  return rows;
}

const haversine = (a, b, c, d) => {
  const R = 6371;
  const toR = Math.PI / 180;
  const x =
    Math.sin(((c - a) * toR) / 2) ** 2 +
    Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(((d - b) * toR) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

function gradeOf(km, elevDiff) {
  if (km <= 30 && Math.abs(elevDiff) <= 300) return "city";
  if (km <= 50 && Math.abs(elevDiff) <= 300) return "near";
  if (km <= 80) return "ref";
  return "far";
}

/* ---------- 2. 逐日数据下载与解析 ---------- */
const isBad = (v) => {
  const x = +v;
  return x === 9999.9 || x === 999.9 || x === -9999 || Number.isNaN(x) || String(v).trim() === "";
};

async function ensureDaily(stations) {
  const tasks = [];
  for (const st of stations) for (let y = START; y <= END; y++) tasks.push({ st: st.id, y });
  let done = 0;
  let fetched = 0;
  let failed = 0;
  let i = 0;
  async function worker() {
    while (i < tasks.length) {
      const t = tasks[i++];
      const file = path.join(CACHE, `${t.st}-${t.y}.csv`);
      const ok = fs.existsSync(file) && fs.statSync(file).size > 1000;
      if (!ok) {
        const url = `https://www.ncei.noaa.gov/data/global-summary-of-the-day/access/${t.y}/${t.st}.csv`;
        const good = await curl(url, file);
        if (good) fetched++;
        else {
          fs.writeFileSync(file, "");
          failed++;
        }
      }
      done++;
      if (done % 200 === 0) console.log(`  逐日数据 ${done}/${tasks.length}(新下载 ${fetched},失败 ${failed})`);
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`  逐日数据 ${tasks.length} 个文件,新下载 ${fetched},失败 ${failed}`);
}

/** 读某站 30 年逐日数据:Map<year, [{ date, max, min, dewp, ws }]> */
function loadDaily(st) {
  const byYear = new Map();
  for (let y = START; y <= END; y++) {
    const file = path.join(CACHE, `${st.id}-${y}.csv`);
    if (!fs.existsSync(file)) continue;
    const txt = fs.readFileSync(file, "utf8");
    if (!txt.includes('"STATION"')) continue;
    const days = [];
    for (const line of txt.split(/\r?\n/).slice(1)) {
      if (!line) continue;
      const c = csv(line);
      if (c.length < 23) continue;
      const date = c[1];
      const mx = isBad(c[20]) ? null : F2C(+c[20]);
      const mn = isBad(c[22]) ? null : F2C(+c[22]);
      if (mx == null || mn == null) continue;
      const dw = isBad(c[8]) ? null : F2C(+c[8]);
      const ws = isBad(c[16]) ? null : +c[16] * 1.852;
      days.push({ date, max: mx, min: mn, dewp: dw, ws });
    }
    if (days.length) byYear.set(y, days);
  }
  return byYear;
}

/* ---------- 3. 站点级 QC:用原始站数据找可疑年份 ---------- */
function qcStation(byYear) {
  const years = [];
  for (const [y, days] of byYear) {
    if (days.length < 330) continue;
    const meanT = mean(days.map((d) => (d.max + d.min) / 2));
    let maxHI = -99;
    for (const d of days) {
      if (d.dewp == null) continue;
      maxHI = Math.max(maxHI, heatIndex(d.max, rhAt(d.max, d.dewp)));
    }
    let minWC = 99;
    for (const d of days) {
      const wc = windChill(d.min, d.ws ?? 0);
      if (wc < minWC) minWC = wc;
    }
    years.push({ y, meanT, maxHI, minWC });
  }
  const drop = new Set();
  if (years.length >= 10) {
    const mt = medianMad(years.map((r) => r.meanT));
    const mh = medianMad(years.map((r) => r.maxHI));
    const mw = medianMad(years.map((r) => r.minWC));
    for (const r of years) {
      // 只剔除「异常偏低 / 偏暖」的数据错误方向;2021、2024 这类创纪录暖年属真实信号,保留
      const coldMean = (mt.med - r.meanT) / (mt.mad || 1);
      const lowHI = (mh.med - r.maxHI) / (mh.mad || 1);
      const warmWC = (r.minWC - mw.med) / (mw.mad || 1);
      if (coldMean > 4 || lowHI > 4 || warmWC > 4) drop.add(r.y);
    }
  }
  return { drop, validYears: years.length };
}

/* ---------- 4. ONI ---------- */
function loadOni() {
  const jja = new Map();
  const djf = new Map();
  for (const line of fs.readFileSync(ONI_FILE, "utf8").split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p.length < 4) continue;
    if (p[0] === "JJA") jja.set(+p[1], +p[3]);
    else if (p[0] === "DJF") djf.set(+p[1], +p[3]);
  }
  return { jja, djf };
}

/* ---------- 5. 按城计算(含海拔订正) ---------- */
function cityStats(city, st, byYear, dropSet, oni) {
  const delta = city.elevation - st.elev;
  // 城区更高则更冷:温度直减率 6.5℃/km、露点约 2.0℃/km(向下为正)
  const dT = -0.0065 * delta;
  const dDew = -0.002 * delta;

  const perYear = [];
  const summerMaxByYear = new Map();
  const wcByDate = new Map();

  for (const [y, days] of byYear) {
    if (days.length < 330 || dropSet.has(y)) continue;
    let maxHI = -99;
    let summerMaxHI = -99;
    let hot35 = 0;
    let hot38 = 0;
    let hot40 = 0;
    let nights = 0;
    let frost = 0;
    let coldSpells = 0;
    let minWC = 99;
    let run = 0;
    let longest = 0;
    let events = 0;
    let prevDropHit = false;
    const tx = days.map((d) => d.max + dT);
    const tn = days.map((d) => d.min + dT);
    for (let i = 0; i < days.length; i++) {
      const d = days[i];
      const T = tx[i];
      const Tn = tn[i];
      if (d.dewp != null) {
        const td = d.dewp + dDew;
        const hiDay = heatIndex(T, rhAt(T, td));
        const hiNight = heatIndex(Tn, rhAt(Tn, td));
        if (hiDay > maxHI) maxHI = hiDay;
        const mo = +d.date.slice(5, 7);
        if (mo >= 6 && mo <= 9 && hiDay > summerMaxHI) summerMaxHI = hiDay;
        if (hiDay >= 35) hot35++;
        if (hiDay >= 40) hot40++;
        if (hiDay >= 38) {
          hot38++;
          run++;
          if (run > longest) longest = run;
          if (run === 3) events++;
        } else run = 0;
        if (hiNight >= 28) nights++;
      } else {
        run = 0;
      }
      if (Tn <= 0) frost++;
      const wc = windChill(Tn, d.ws ?? 0);
      if (wc < minWC) minWC = wc;
      wcByDate.set(d.date, wc);
      if (i >= 2) {
        const prevMin = Math.min(tn[i - 1], tn[i - 2]);
        const hit = prevMin - Tn >= 8;
        if (hit && !prevDropHit) coldSpells++;
        prevDropHit = hit;
      }
    }
    if (maxHI < -50) continue;
    perYear.push({ y, maxHI, hot35, hot38, hot40, nights, frost, coldSpells, minWC, events, longest });
    if (summerMaxHI > -50) summerMaxByYear.set(y, summerMaxHI);
  }
  if (!perYear.length) return null;

  const years = perYear.length;
  const hiMaxArr = perYear.map((r) => r.maxHI).sort((a, b) => a - b);
  const wcArr = perYear.map((r) => r.minWC).sort((a, b) => a - b);

  // 高温重现期:年最热日体感的 Gumbel 极值拟合(与低温同法,避免 GPD 对高阈值以上长尾的过度外推)
  const hiRls = [2, 5, 10, 20].map((T) => {
    const v = gumbelRL(hiMaxArr, T);
    return v == null ? null : r1(v);
  });
  const hiReturn = hiRls.every((v) => v == null) ? null : hiRls;

  // 低温重现期:年最低风寒取负 → Gumbel 极大值 → 取负
  const wcRls = [2, 5, 10, 20].map((T) => {
    const v = gumbelRL(
      wcArr.map((x) => -x),
      T,
    );
    return v == null ? null : r1(-v);
  });
  const wcReturn = wcRls.every((v) => v == null) ? null : wcRls;

  // ENSO 相位合成
  const phase = (v) => (v == null ? null : v >= 0.5 ? "el" : v <= -0.5 ? "la" : "ne");
  const groups = { el: { hi: [], wc: [] }, la: { hi: [], wc: [] }, ne: { hi: [], wc: [] } };
  for (const [y, v] of summerMaxByYear) {
    const p = phase(oni.jja.get(y));
    if (p) groups[p].hi.push(v);
  }
  // 冬季(DJF)按自然年归组:12 月归入下一年冬季
  const winterMin = new Map(); // winterYear -> { min, n }
  for (const [date, wc] of wcByDate) {
    const Y = +date.slice(0, 4);
    const M = +date.slice(5, 7);
    let wy = null;
    if (M === 12) wy = Y + 1;
    else if (M === 1 || M === 2) wy = Y;
    if (wy == null || wy <= START || wy > END) continue;
    const cell = winterMin.get(wy) ?? { min: 99, n: 0 };
    if (wc < cell.min) cell.min = wc;
    cell.n++;
    winterMin.set(wy, cell);
  }
  for (const [wy, cell] of winterMin) {
    if (cell.n < 80) continue;
    if (dropSet.has(wy) || dropSet.has(wy - 1)) continue;
    const p = phase(oni.djf.get(wy));
    if (p) groups[p].wc.push(cell.min);
  }
  const packGroup = (g) => ({
    n: g.hi.length,
    nw: g.wc.length,
    hi: g.hi.length ? r1(mean(g.hi)) : null,
    wc: g.wc.length ? r1(mean(g.wc)) : null,
  });

  const km = Math.round(haversine(city.lat, city.lon, st.lat, st.lon));
  const elevDiff = Math.round(delta);
  return {
    station: st.id,
    stationName: st.name,
    km,
    elevDiff,
    elevAdjusted: Math.abs(delta) > 30,
    grade: gradeOf(km, elevDiff),
    years,
    droppedYears: [...dropSet].sort(),
    hot: {
      hiMax: [r1(quantile(hiMaxArr, 0.5)), r1(quantile(hiMaxArr, 0.9)), r1(hiMaxArr[hiMaxArr.length - 1])],
      days35: r1(mean(perYear.map((r) => r.hot35))),
      days38: r1(mean(perYear.map((r) => r.hot38))),
      days40: r1(mean(perYear.map((r) => r.hot40))),
      hotNights: r1(mean(perYear.map((r) => r.nights))),
      heatwaves: r1(mean(perYear.map((r) => r.events))),
      longest: Math.max(...perYear.map((r) => r.longest)),
      rl: hiReturn,
    },
    cold: {
      wcMin: [r1(quantile(wcArr, 0.5)), r1(quantile(wcArr, 0.1)), r1(wcArr[0])],
      frostDays: r1(mean(perYear.map((r) => r.frost))),
      coldSpells: r1(mean(perYear.map((r) => r.coldSpells))),
      rl: wcReturn,
    },
    enso: { el: packGroup(groups.el), la: packGroup(groups.la), ne: packGroup(groups.ne) },
  };
}

/* ---------- 6. 生成 TS ---------- */
function writeTs(results) {
  const header = `/**
 * 各城「极端体感」统计(自动生成,请勿手改)。
 * 数据源:NOAA GSOD 逐日站点观测(${START}–${END},78 城匹配最近站)+ NOAA CPC ONI(ENSO 相位)。
 * 生成命令:node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/fetch-extremes.mjs
 *
 * 口径与分级详见 scripts/fetch-extremes.mjs 头部;与月均温 / 评分的 ERA5 口径不同,不参与评分、不做逐日预报。
 * 字段:
 *   station / stationName / km :匹配到的 GSOD 站、站名、距市中心直线距离
 *   elevDiff / elevAdjusted    :城市海拔 − 站海拔(m);|差|>30 m 时已按 6.5℃/km 订正气温、2℃/km 订正露点
 *   grade                      :city(≤30km 且高差≤300m)/ near(≤50km)/ ref(≤80km)/ far(>80km)
 *   years / droppedYears       :通过缺测与稳健离群 QC 的年份数 / 被剔除的年份
 *   hot.hiMax                  :年最热日体感(热指数)的 [中位, P90, 30 年最高]
 *   hot.days35/38/40           :年均 体感(HI)≥35/38/40℃ 的天数
 *   hot.hotNights              :年均「热夜」天数(夜间体感 = 用 Tmin 与湿度算的热指数 ≥28℃)
 *   hot.heatwaves/longest      :年均 热浪次数(连续 ≥3 天 HI≥38℃)/ 30 年最长连续天数
 *   hot.rl                     :[2, 5, 10, 20] 年一遇的日最高体感(℃),年极值 Gumbel(矩法)拟合
 *   cold.wcMin                 :年最低风寒体感的 [中位, P10, 30 年最低](℃)
 *   cold.frostDays             :年均日最低温 ≤0℃ 的天数
 *   cold.coldSpells            :年均 48 小时日最低温降幅 ≥8℃ 的过程次数
 *   cold.rl                    :[2, 5, 10, 20] 年一遇的年最低风寒体感(℃,越低越冷)
 *   enso.el/la/ne              :按夏季 JJA / 冬季 DJF 的 ONI ±0.5 分组:夏季年最热 HI 均值(hi)与冬季年最低风寒均值(wc),
 *                                n / nw 为对应组样本年数;样本少,只作统计倾向参考
 */
import type { CityId } from "./types";

export type ExtremeGrade = "city" | "near" | "ref" | "far";

export interface EnsoGroup {
  n: number;
  nw: number;
  hi: number | null;
  wc: number | null;
}

export interface CityExtremes {
  station: string;
  stationName: string;
  km: number;
  elevDiff: number;
  elevAdjusted: boolean;
  grade: ExtremeGrade;
  years: number;
  droppedYears: number[];
  hot: {
    hiMax: [number, number, number];
    days35: number;
    days38: number;
    days40: number;
    hotNights: number;
    heatwaves: number;
    longest: number;
    rl: Array<number | null> | null;
  };
  cold: {
    wcMin: [number, number, number];
    frostDays: number;
    coldSpells: number;
    rl: Array<number | null> | null;
  };
  enso: { el: EnsoGroup; la: EnsoGroup; ne: EnsoGroup };
}

export const EXTREMES_PERIOD = "${START}–${END}";
export const EXTREMES_RETURN_PERIODS = [2, 5, 10, 20] as const;

export const EXTREMES: Record<CityId, CityExtremes> = {
`;
  const body = Object.entries(results)
    .map(([id, v]) => `  ${id}: ${JSON.stringify(v)},`)
    .join("\n");
  const footer = "\n};\n";
  fs.writeFileSync("src/lib/climate/extremes.ts", header + body + footer);
}

/* ---------- main ---------- */
async function main() {
  await ensureInputs();
  const stations = loadStations();
  console.log(`中国大陆 GSOD 候选站:${stations.length}`);

  const picks = CITIES.map((city) => {
    let best = null;
    let bd = Infinity;
    for (const st of stations) {
      const d = haversine(city.lat, city.lon, st.lat, st.lon);
      if (d < bd) {
        bd = d;
        best = st;
      }
    }
    return { city, st: best, km: bd };
  });
  const unique = [...new Map(picks.map((p) => [p.st.id, p.st])).values()];
  console.log(`匹配到 ${unique.length} 个唯一站,开始确保 30 年逐日数据 …`);
  await ensureDaily(unique);

  const oni = loadOni();
  const stationCache = new Map();
  for (const st of unique) {
    const byYear = loadDaily(st);
    const qc = qcStation(byYear);
    stationCache.set(st.id, { byYear, qc });
    if (qc.drop.size) console.log(`  QC 剔除 ${st.id} ${st.name}: ${[...qc.drop].sort().join(", ")}`);
  }

  const results = {};
  const grades = { city: 0, near: 0, ref: 0, far: 0 };
  for (const p of picks) {
    const { byYear, qc } = stationCache.get(p.st.id);
    const rec = cityStats(p.city, p.st, byYear, qc.drop, oni);
    if (!rec) {
      console.log(`  ! ${p.city.id} 无有效年份,跳过`);
      continue;
    }
    grades[rec.grade]++;
    results[p.city.id] = rec;
  }
  writeTs(results);
  console.log(`已写入 src/lib/climate/extremes.ts,共 ${Object.keys(results).length} 城;分级`, grades);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
