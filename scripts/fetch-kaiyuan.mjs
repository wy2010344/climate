/**
 * 抓取开远真实 ERA5 数据并替换估算值(在 data.ts / env.ts 中的 kaiyuan 条目)。
 *
 * 用法:node --experimental-strip-types --import ./scripts/ts-register.mjs scripts/fetch-kaiyuan.mjs
 *
 * 背景:开远初版用近邻建水/蒙自按海拔差插值的估算值(年均 20.4℃,与官方 20.3℃ 吻合)。
 * ERA5 免费层日限 1 万,额度恢复后跑本脚本抓真实值替换。空气(air.ts)已是 CAMS 真实值,不在本脚本范围。
 * 脚本自带限流等待:当日额度用尽则挂起至重置时间再抓,不会写坏文件。
 *
 * 口径与 fetch-city-data.mjs 完全一致:
 *   ① 气温 1995–2024 逐日温度按自然月求平均 → data.ts
 *   ② 环境 2023–2025 逐日聚合,求和/计数类按覆盖年数归一 → env.ts
 */
import fs from "node:fs";

const API = "https://archive-api.open-meteo.com/v1/archive";
const LAT = 23.72, LON = 103.26;
const r1 = (v) => Math.round(v * 10) / 10;
const P = "src/lib/climate/";

const TEMP_VARS = ["temperature_2m_max", "temperature_2m_min", "temperature_2m_mean"];
const ENV_VARS = [
  "temperature_2m_max", "temperature_2m_min", "apparent_temperature_mean", "relative_humidity_2m_mean",
  "precipitation_sum", "sunshine_duration", "cloud_cover_mean", "shortwave_radiation_sum",
  "wind_speed_10m_mean", "wind_gusts_10m_max",
];

/** 带限流等待的逐日抓取。 */
async function fetchDaily(start, end, vars, tries = 30) {
  const url = `${API}?latitude=${LAT}&longitude=${LON}&start_date=${start}&end_date=${end}&daily=${vars.join(",")}&timezone=Asia%2FShanghai`;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (res.status === 429) {
        const reset = Number(res.headers.get("x-ratelimit-reset"));
        const secs = Number.isFinite(reset) ? Math.max(5, reset - Date.now() / 1000 + 3) : 90;
        console.log(`  ⏳ 限流,等 ${(secs / 60).toFixed(1)} 分钟 (${i + 1}/${tries})…`);
        await new Promise((r) => setTimeout(r, secs * 1000));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!json.daily?.time) throw new Error("返回缺少 daily.time");
      return json.daily;
    } catch (e) {
      if (i === tries - 1) throw e;
      console.error(`  ! 第 ${i + 1} 次失败(${e.message}),5s 重试…`);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

/** 30 年气温:按自然月求平均 → [max, min, mean]。 */
function aggregateTemps(daily) {
  const { time, temperature_2m_max: mx, temperature_2m_min: mn, temperature_2m_mean: me } = daily;
  const acc = Array.from({ length: 12 }, () => ({ mx: [], mn: [], me: [] }));
  for (let i = 0; i < time.length; i++) {
    const m = Number(time[i].slice(5, 7)) - 1;
    if (mx[i] != null) acc[m].mx.push(mx[i]);
    if (mn[i] != null) acc[m].mn.push(mn[i]);
    if (me[i] != null) acc[m].me.push(me[i]);
  }
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
  return acc.map((a) => [r1(mean(a.mx)), r1(mean(a.mn)), r1(mean(a.me))]);
}

/** 环境:求和/计数类按覆盖年数归一。 */
function aggregateEnv(daily) {
  const { time, apparent_temperature_mean: feels, relative_humidity_2m_mean: hum, precipitation_sum: precip,
    sunshine_duration: sun, cloud_cover_mean: cloud, shortwave_radiation_sum: rad, wind_speed_10m_mean: wind,
    wind_gusts_10m_max: gust, temperature_2m_max: tmax, temperature_2m_min: tmin } = daily;
  const acc = Array.from({ length: 12 }, () => ({
    feels: [], hum: [], precip: [], sun: [], cloud: [], rad: [], wind: [], gust: [],
    rainDays: 0, heavyRain: 0, windyDays: 0, hot30: 0, frost: 0, years: new Set(),
  }));
  for (let i = 0; i < time.length; i++) {
    const m = Number(time[i].slice(5, 7)) - 1, a = acc[m];
    a.years.add(time[i].slice(0, 4));
    if (feels[i] != null) a.feels.push(feels[i]);
    if (hum[i] != null) a.hum.push(hum[i]);
    if (precip[i] != null) { a.precip.push(precip[i]); if (precip[i] >= 1) a.rainDays++; if (precip[i] >= 25) a.heavyRain++; }
    if (sun[i] != null) a.sun.push(sun[i]);
    if (cloud[i] != null) a.cloud.push(cloud[i]);
    if (rad[i] != null) a.rad.push(rad[i]);
    if (wind[i] != null) a.wind.push(wind[i]);
    if (gust[i] != null) { a.gust.push(gust[i]); if (gust[i] >= 39) a.windyDays++; }
    if (tmax[i] != null && tmax[i] > 30) a.hot30++;
    if (tmin[i] != null && tmin[i] < 0) a.frost++;
  }
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
  return acc.map((a, idx) => {
    const y = a.years.size;
    return {
      m: idx + 1, feels: r1(mean(a.feels)), hum: r1(mean(a.hum)),
      precip: Math.round(a.precip.reduce((s, x) => s + x, 0) / y),
      rainDays: r1(a.rainDays / y), heavyRain: r1(a.heavyRain / y),
      sun: Math.round(a.sun.reduce((s, x) => s + x, 0) / 3600 / y),
      cloud: r1(mean(a.cloud)), rad: r1(mean(a.rad)), wind: r1(mean(a.wind)), gust: r1(mean(a.gust)),
      windyDays: r1(a.windyDays / y), hot30: r1(a.hot30 / y), frost: r1(a.frost / y),
    };
  });
}

/** 精确替换某文件里的 kaiyuan 条目。 */
function replaceEntry(file, re, block) {
  const src = fs.readFileSync(P + file, "utf8");
  if (!re.test(src)) throw new Error(`${file} 未找到 kaiyuan 条目`);
  fs.writeFileSync(P + file, src.replace(re, block));
}

console.log(`▶ 抓取开远 (${LAT}, ${LON}) 真实 ERA5 数据`);

console.log("  · 气温 1995–2024 …");
const temps = aggregateTemps(await fetchDaily("1995-01-01", "2024-12-31", TEMP_VARS));
console.log("  · 环境 2023–2025 …");
const env = aggregateEnv(await fetchDaily("2023-01-01", "2025-12-31", ENV_VARS));

// data.ts
replaceEntry("data.ts", /  \/\/ 开远\(海拔约 1050 m\)[\s\S]*?\n  kaiyuan: \[[\s\S]*?\n  \],\n/,
  "  // 开远(海拔约 1050 m):ERA5 1995–2024 逐日气温按自然月求平均。\n  kaiyuan: [\n" +
  temps.map((t) => `    [${t[0]}, ${t[1]}, ${t[2]}],`).join("\n") + "\n  ],\n");
// env.ts
replaceEntry("env.ts", /  \/\/ 开远\(近邻插值估算[\s\S]*?\n  kaiyuan: \[[\s\S]*?\n  \],\n/,
  "  // 开远:ERA5 2023–2025 逐日聚合。\n  kaiyuan: [\n" +
  env.map((e) => `    { m: ${e.m}, feels: ${e.feels}, hum: ${e.hum}, precip: ${e.precip}, rainDays: ${e.rainDays}, heavyRain: ${e.heavyRain}, sun: ${e.sun}, cloud: ${e.cloud}, rad: ${e.rad}, wind: ${e.wind}, gust: ${e.gust}, windyDays: ${e.windyDays}, hot30: ${e.hot30}, frost: ${e.frost} },`).join("\n") + "\n  ],\n");

console.log(`✓ 开远真实数据已替换:年均 ${r1(temps.reduce((s, m) => s + m[2], 0) / 12)}℃`);
console.log("  运行 pnpm build 验证后提交即可。");
