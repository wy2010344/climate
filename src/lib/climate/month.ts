/**
 * 月份显示顺序工具。
 * 数据始终按自然月 1–12 存储,但图表 x 轴可以从任意月份起、跨年连续排列
 * (例如起始月 6 → 6,7,…,12,1,…,5),便于按旅居季看一整轮 12 个月。
 * 表格、日历等按自然月查阅的视图不使用这里的重排。
 */

/** 把任意输入规整为 1–12 的月份。 */
export function normalizeMonth(month: number): number {
  return (((Math.trunc(month) - 1) % 12) + 12) % 12 + 1;
}

/** 从 startMonth 起、跨年连续的 12 个月份序列。 */
export function monthSequence(startMonth: number): number[] {
  const start = normalizeMonth(startMonth);
  return Array.from({ length: 12 }, (_, i) => ((start - 1 + i) % 12) + 1);
}

/**
 * 把带 m 字段的逐月序列重排为从 startMonth 起的显示顺序。
 * 按 m 取值而非按下标切片,这样即使上游数组顺序变化也不会错位。
 */
export function reorderByMonth<T extends { m: number }>(rows: T[], startMonth: number): T[] {
  const byMonth = new Map(rows.map((r) => [r.m, r]));
  return monthSequence(startMonth)
    .map((m) => byMonth.get(m))
    .filter((r): r is T => r !== undefined);
}
