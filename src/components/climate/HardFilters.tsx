/**
 * 硬条件筛选面板:一票否决条件(机场 / 铁路 / 三级医院 / 无台风 / 非高地震区 / 无地灾 /
 * 租金上限 / 海拔上限 / 极端体感阈值)。
 * 推荐榜单与城市抽屉共用同一组件与状态。
 */
"use client";

import {
  NO_HARD_FILTERS,
  RENT_LIMITS,
  ELEVATION_LIMITS,
  HOT38_LIMITS,
  HOT_NIGHTS_LIMITS,
  WC_MIN_LIMITS,
  type HardFilters,
} from "@/lib/climate/filters";
import { cn } from "@/components/ui";

const CHIPS: Array<{
  key: "airport" | "rail" | "hospital" | "noTyphoon" | "lowSeismic" | "noGeoHazard";
  label: string;
  title: string;
}> = [
  { key: "airport", label: "民航机场", title: "必须有民航机场(含就近机场)" },
  { key: "rail", label: "铁路客运", title: "必须有铁路客运站(含动车 / 普速)" },
  { key: "hospital", label: "三级医院", title: "至少有 1 家三级(含三甲)医院" },
  { key: "noTyphoon", label: "无台风", title: "不受台风影响" },
  { key: "lowSeismic", label: "非高地震区", title: "排除地震活跃度高的城市" },
  { key: "noGeoHazard", label: "无地灾风险", title: "无明显滑坡 / 泥石流 / 岩溶地灾风险" },
];

const selectCls =
  "rounded-md border border-line bg-surface px-1 py-0.5 text-[10.5px] text-ink outline-none focus:border-line-strong";

export function HardFiltersPanel({
  value,
  onChange,
  className,
}: {
  value: HardFilters;
  onChange: (v: HardFilters) => void;
  className?: string;
}) {
  const activeCount = [
    value.airport,
    value.rail,
    value.hospital,
    value.noTyphoon,
    value.lowSeismic,
    value.noGeoHazard,
    value.maxRent != null,
    value.maxElevation != null,
    value.maxHot38Days != null,
    value.maxHotNights != null,
    value.minWcMin != null,
  ].filter(Boolean).length;

  const extremeActive = value.maxHot38Days != null || value.maxHotNights != null || value.minWcMin != null;
  const extremeHint =
    "极端体感阈值(1995–2024 GSOD 站点):仅对市区站 / 近郊站且有效年份 ≥20 年的城市生效,其余城市会被一并筛掉";

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap gap-1">
        {CHIPS.map((c) => {
          const on = value[c.key];
          return (
            <button
              key={c.key}
              type="button"
              title={c.title}
              aria-pressed={on}
              onClick={() => onChange({ ...value, [c.key]: !on })}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10.5px] transition-colors",
                on ? "border-transparent bg-foreground text-background" : "border-line text-muted hover:text-ink",
              )}
            >
              {c.label}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-faint">
        <label className="flex items-center gap-1" title="房租中位数上限(元/㎡·月)">
          租金 ≤
          <select
            value={value.maxRent ?? ""}
            onChange={(e) => onChange({ ...value, maxRent: e.target.value ? Number(e.target.value) : null })}
            className={selectCls}
          >
            <option value="">不限</option>
            {RENT_LIMITS.map((v) => (
              <option key={v} value={v}>
                {v} 元/㎡
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1" title="海拔上限(米)">
          海拔 ≤
          <select
            value={value.maxElevation ?? ""}
            onChange={(e) =>
              onChange({ ...value, maxElevation: e.target.value ? Number(e.target.value) : null })
            }
            className={selectCls}
          >
            <option value="">不限</option>
            {ELEVATION_LIMITS.map((v) => (
              <option key={v} value={v}>
                {v} m
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1" title={`${extremeHint}。体感≥38℃ 指日最高体感(热指数)`}>
          热天 ≤
          <select
            value={value.maxHot38Days ?? ""}
            onChange={(e) =>
              onChange({ ...value, maxHot38Days: e.target.value ? Number(e.target.value) : null })
            }
            className={selectCls}
          >
            <option value="">不限</option>
            {HOT38_LIMITS.map((v) => (
              <option key={v} value={v}>
                {v} 天/年
              </option>
            ))}
          </select>
          <span className="text-[9.5px]">(体感≥38℃)</span>
        </label>
        <label className="flex items-center gap-1" title={`${extremeHint}。热夜 = 夜间体感(最低温+湿度算热指数)≥28℃`}>
          热夜 ≤
          <select
            value={value.maxHotNights ?? ""}
            onChange={(e) =>
              onChange({ ...value, maxHotNights: e.target.value ? Number(e.target.value) : null })
            }
            className={selectCls}
          >
            <option value="">不限</option>
            {HOT_NIGHTS_LIMITS.map((v) => (
              <option key={v} value={v}>
                {v} 晚/年
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1" title={`${extremeHint}。30 年最低风寒体感不能低于该值`}>
          最低风寒 ≥
          <select
            value={value.minWcMin ?? ""}
            onChange={(e) => onChange({ ...value, minWcMin: e.target.value ? Number(e.target.value) : null })}
            className={selectCls}
          >
            <option value="">不限</option>
            {WC_MIN_LIMITS.map((v) => (
              <option key={v} value={v}>
                {v} ℃
              </option>
            ))}
          </select>
        </label>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={() => onChange(NO_HARD_FILTERS)}
            className="ml-auto rounded-md border border-line px-2 py-0.5 text-[10.5px] text-muted transition-colors hover:text-ink"
          >
            清空({activeCount})
          </button>
        )}
      </div>
      {extremeActive && (
        <p className="text-[10px] leading-relaxed text-faint">
          极端体感阈值只保留「市区站 / 近郊站且有效年份 ≥20 年」的城市；参考站与远端站（多为云南县市）不参与这组筛选。
        </p>
      )}
    </div>
  );
}
