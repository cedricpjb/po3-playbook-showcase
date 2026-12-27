import { net, weekday } from "../journal/stats";
import type { Trade } from "../journal/types";

export function wilson(wins: number, n: number) {
  if (!n) return null;
  const z = 1.959964,
    p = wins / n,
    d = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / d;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { wins, n, p, lo: Math.max(0, center - margin), hi: Math.min(1, center + margin) };
}
// Compensated accumulation limits cancellation error in long sums.
function sum(values: number[]) {
  let total = 0,
    correction = 0;
  for (const value of values) {
    const y = value - correction,
      next = total + y;
    correction = next - total - y;
    total = next;
  }
  return total;
}
export function profitFactor(values: number[]) {
  let gains = 0,
    losses = 0;
  for (const v of values)
    if (v > 0) gains += v;
    else losses -= v;
  return losses ? gains / losses : gains ? Infinity : null;
}
const finiteOrNull = (value: number) => (Number.isFinite(value) ? value : null);
export function distribution(values: number[]) {
  if (!values.length) return null;
  const n = values.length,
    sorted = [...values].sort((a, b) => a - b);
  const mean = sum(values) / n;
  const m2 = sum(values.map((b) => (b - mean) ** 2)) / n;
  const std = n > 1 ? Math.sqrt((m2 * n) / (n - 1)) : null;
  const se = std === null ? null : std / Math.sqrt(n);
  const min = sorted[0]!,
    max = sorted[n - 1]!;
  const bins: { from: number; to: number; count: number }[] = [];
  const start = Math.floor(min),
    end = Math.max(start + 0.5, Math.ceil(max));
  for (let from = start; from < end; from += 0.5) bins.push({ from, to: from + 0.5, count: 0 });
  for (const value of values) bins[Math.min(bins.length - 1, Math.floor((value - start) / 0.5))]!.count++;
  return {
    count: n,
    mean,
    median: (sorted[Math.floor((n - 1) / 2)]! + sorted[Math.floor(n / 2)]!) / 2,
    std,
    min,
    max,
    skewness: m2 ? finiteOrNull(sum(values.map((value) => (value - mean) ** 3)) / n / m2 ** 1.5) : null,
    excessKurtosis: m2 ? finiteOrNull(sum(values.map((value) => (value - mean) ** 4)) / n / m2 ** 2 - 3) : null,
    se,
    interval95: se === null ? null : { lo: mean - 1.96 * se, hi: mean + 1.96 * se, approximate: true as const },
    bins,
  };
}
export function ratios(values: number[]) {
  if (values.length < 2) return { sharpe: null, sortino: null, reason: "need at least 2 observations" };
  const mean = sum(values) / values.length;
  const std = Math.sqrt(sum(values.map((v) => (v - mean) ** 2)) / (values.length - 1));
  const downside = Math.sqrt(sum(values.map((v) => Math.min(v, 0) ** 2)) / values.length);
  const sharpe = std ? mean / std : null,
    sortino = downside ? mean / downside : null;
  return {
    sharpe: sharpe !== null && Number.isFinite(sharpe) ? sharpe : null,
    sortino: sortino !== null && Number.isFinite(sortino) ? sortino : null,
    reason: !std
      ? "zero variance"
      : !downside
        ? "zero downside deviation"
        : !Number.isFinite(sharpe ?? 0) || !Number.isFinite(sortino ?? 0)
          ? "non-finite ratio"
          : null,
  };
}
export function drawdown(trades: Trade[], values: number[]) {
  let cum = 0,
    peak = 0,
    peakIndex = -1,
    depth = 0,
    start = -1,
    trough = -1;
  for (let i = 0; i < values.length; i++) {
    cum += values[i]!;
    if (cum >= peak) {
      peak = cum;
      peakIndex = i;
    }
    if (peak - cum > depth) {
      depth = peak - cum;
      start = peakIndex;
      trough = i;
    }
  }
  if (trough < 0)
    return {
      depth: 0,
      peakIndex: null,
      peakDate: null,
      troughIndex: null,
      troughDate: null,
      recoveryIndex: null,
      recoveryDate: null,
      durationTrades: 0,
      durationDays: 0,
    };
  let sum = 0;
  const curve = values.map((v) => (sum += v));
  const peakValue = start < 0 ? 0 : curve[start]!;
  let recovery = -1;
  for (let i = trough + 1; i < curve.length; i++)
    if (curve[i]! >= peakValue) {
      recovery = i;
      break;
    }
  const peakDate = trades[Math.max(0, start)]!.date_et,
    end = recovery < 0 ? trades.length - 1 : recovery;
  const days = (Date.parse(trades[end]!.date_et + "T00:00:00Z") - Date.parse(peakDate + "T00:00:00Z")) / 86400000;
  return {
    depth,
    peakIndex: start,
    peakDate,
    troughIndex: trough,
    troughDate: trades[trough]!.date_et,
    recoveryIndex: recovery < 0 ? null : recovery,
    recoveryDate: recovery < 0 ? null : trades[recovery]!.date_et,
    durationTrades: end - start,
    durationDays: days,
  };
}
export function metrics(trades: Trade[], capitalUsd: number) {
  if (!trades.length) return null;
  const rs = trades.map((t) => t.r_multiple),
    usd = trades.map(net),
    rDistribution = distribution(rs)!;
  const days = new Map<string, number>();
  for (const t of trades) days.set(t.date_et, (days.get(t.date_et) ?? 0) + net(t));
  const daily = ratios([...days.values()].map((v) => v / capitalUsd));
  let cumR = 0,
    cumUsd = 0,
    peak = 0;
  const equity = trades.map((t, i) => {
    cumR += t.r_multiple;
    cumUsd += net(t);
    peak = Math.max(peak, cumUsd);
    return { i, date_et: t.date_et, cumR, cumUsd, drawdownUsd: peak - cumUsd };
  });
  const group = (key: (t: Trade) => string) => {
    const groups = new Map<string, Trade[]>();
    for (const t of trades) {
      const k = key(t);
      const rows = groups.get(k) ?? [];
      rows.push(t);
      groups.set(k, rows);
    }
    return [...groups].map(([name, rows]) => {
      const d = distribution(rows.map((t) => t.r_multiple))!;
      return {
        name,
        n: rows.length,
        winRate: wilson(rows.filter((t) => net(t) > 0).length, rows.length),
        expectancyR: d.mean,
        se: d.se,
        profitFactor: profitFactor(rows.map(net)),
        netUsd: sum(rows.map(net)),
        lowSample: rows.length < 20,
      };
    });
  };
  const dailyRatios = {
    ...daily,
    annualizedSharpe: daily.sharpe === null ? null : finiteOrNull(daily.sharpe * Math.sqrt(252)),
    annualizedSortino: daily.sortino === null ? null : finiteOrNull(daily.sortino * Math.sqrt(252)),
    tradingDaysOnly: true as const,
  };
  const breakdowns = {
    sessionLabel: "session / killzone",
    session: group((t: Trade) => t.session),
    weekday: group((t: Trade) => weekday(t.date_et)),
    model: group((t: Trade) => t.model),
    setupGrade: group((t: Trade) => t.setup_grade),
    direction: group((t: Trade) => t.direction),
  };
  return {
    rDistribution,
    expectancyUsd: sum(usd) / usd.length,
    winRate: wilson(usd.filter((v) => v > 0).length, usd.length),
    profitFactorUsd: profitFactor(usd),
    profitFactorR: profitFactor(rs),
    perTrade: ratios(rs),
    daily: dailyRatios,
    drawdownUsd: drawdown(trades, usd),
    drawdownR: drawdown(trades, rs),
    equity,
    breakdowns,
  };
}
