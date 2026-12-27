import type { Trade } from "./types";

export const net = (t: Trade) => t.pnl_usd - t.fees;
export function stats(trades: Trade[]) {
  if (!trades.length) return null;
  const ordered = [...trades].sort(
    (a, b) => a.date_et.localeCompare(b.date_et) || (a.time_et ?? "").localeCompare(b.time_et ?? "") || a.created_at.localeCompare(b.created_at),
  );
  let r = 0,
    dollars = 0,
    peakR = 0,
    peakDollars = 0,
    drawdownR = 0,
    drawdownUsd = 0,
    streak = 0,
    longestLosingStreak = 0;
  let wins = 0,
    gains = 0,
    losses = 0;
  const days = new Map<string, number>();
  for (const t of ordered) {
    const value = net(t);
    r += t.r_multiple;
    dollars += value;
    peakR = Math.max(peakR, r);
    peakDollars = Math.max(peakDollars, dollars);
    drawdownR = Math.max(drawdownR, peakR - r);
    drawdownUsd = Math.max(drawdownUsd, peakDollars - dollars);
    if (value > 0) {
      wins++;
      gains += value;
      streak = 0;
    } else if (value < 0) {
      losses -= value;
      streak++;
      longestLosingStreak = Math.max(streak, longestLosingStreak);
    } else streak = 0;
    days.set(t.date_et, (days.get(t.date_et) ?? 0) + value);
  }
  return {
    count: trades.length,
    netPnl: dollars,
    winRate: wins / trades.length,
    averageR: r / trades.length,
    expectancyR: r / trades.length,
    profitFactor: losses ? gains / losses : gains ? Infinity : null,
    averageWin: wins ? gains / wins : null,
    averageLoss: trades.filter((t) => net(t) < 0).length ? -losses / trades.filter((t) => net(t) < 0).length : null,
    maxDrawdownR: drawdownR,
    maxDrawdownUsd: drawdownUsd,
    longestLosingStreak,
    bestDayShare: dollars > 0 ? Math.max(0, ...days.values()) / dollars : null,
    ruleAdherence: trades.filter((t) => t.rules_followed).length / trades.length,
  };
}
export const weekday = (date: string) =>
  new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "America/New_York" }).format(new Date(`${date}T12:00:00-05:00`));
