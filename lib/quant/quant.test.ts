import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tradeSchema } from "../journal/types";
import { stats } from "../journal/stats";
import { analyze, mulberry32, wilson } from "./index";
import { distribution, profitFactor, ratios } from "./metrics";

const fixture = JSON.parse(readFileSync(new URL("../../test/fixtures/trades.json", import.meta.url), "utf8")) as { trades: unknown[] };
const trades = fixture.trades.map((t) => tradeSchema.parse(t));
describe("quant analytics", () => {
  it("computes Wilson intervals", () => {
    for (const [wins, n, lo, hi] of [
      [7, 10, 0.39678, 0.89221],
      [0, 5, 0, 0.43448],
      [5, 5, 0.56552, 1],
    ]) {
      const result = wilson(wins!, n!)!;
      expect(result.lo).toBeCloseTo(lo!, 5);
      expect(result.hi).toBeCloseTo(hi!, 5);
    }
    expect(wilson(0, 0)).toBeNull();
  });
  it("computes distribution and ratios", () => {
    const values = [-2, -1, 0, 1, 2, 3],
      d = distribution(values)!;
    expect(d.mean).toBe(0.5);
    expect(d.median).toBe(0.5);
    expect(d.std).toBeCloseTo(Math.sqrt(3.5));
    expect(d.bins.reduce((s, b) => s + b.count, 0)).toBe(6);
    expect(ratios(values).sharpe).toBeCloseTo(0.5 / Math.sqrt(3.5));
    expect(ratios(values).sortino).toBeCloseTo(0.5 / Math.sqrt(5 / 6));
    expect(profitFactor(values)).toBe(2);
    expect(profitFactor([1, 2])).toBe(Infinity);
    expect(profitFactor([-1, -2])).toBe(0);
    expect(ratios([1]).reason).toBe("need at least 2 observations");
    expect(distribution([])).toBeNull();
    expect(analyze([]).reason).toBe("no trades");
  });
  it("matches journal drawdowns and fixture statistics", () => {
    const report = analyze(trades, { paths: 20 });
    const m = report.metrics!,
      baseline = stats(trades)!;
    expect(m.drawdownUsd.depth).toBe(baseline.maxDrawdownUsd);
    expect(m.drawdownR.depth).toBe(baseline.maxDrawdownR);
    expect(m.winRate!.wins).toBe(17);
    expect(m.winRate!.n).toBe(35);
    expect(m.winRate!.lo).toBeCloseTo(0.3299, 4);
    expect(m.winRate!.hi).toBeCloseTo(0.6443, 4);
    expect(m.rDistribution.mean).toBeCloseTo(0.522, 3);
  });
  it("tracks recovery and an open drawdown", () => {
    const sample = [1, -2, 2, -3].map((v, i) => ({ ...trades[i]!, r_multiple: v, pnl_usd: v, fees: 0, date_et: `2026-01-0${i + 1}` }));
    const m = analyze(sample, { paths: 2 }).metrics!;
    expect(m.drawdownUsd.depth).toBe(3);
    expect(m.drawdownUsd.recoveryIndex).toBeNull();
    expect(m.drawdownUsd.durationTrades).toBe(1);
    const recovered = analyze(sample.slice(0, 3), { paths: 2 }).metrics!.drawdownUsd;
    expect(recovered.depth).toBe(2);
    expect(recovered.recoveryIndex).toBe(2);
    expect(recovered.durationDays).toBe(2);
  });
  it("is deterministic and produces ordered percentiles", () => {
    const opts = { seed: 42, paths: 100, horizon: 10 };
    const a = analyze(trades, opts).monteCarlo!;
    expect(a).toEqual(analyze(trades, opts).monteCarlo);
    expect(a).not.toEqual(analyze(trades, { ...opts, seed: 43 }).monteCarlo);
    expect([mulberry32(42)(), a.fan[0]!.usd.p50]).toMatchInlineSnapshot(`
      [
        0.6011037519201636,
        -84.5,
      ]
    `);
    for (const step of a.fan)
      for (const q of [step.usd, step.r]) expect([q.p5, q.p25, q.p50, q.p75, q.p95]).toEqual([q.p5, q.p25, q.p50, q.p75, q.p95].sort((x, y) => x - y));
  });
  it("handles constant gains and losses and the full workload", () => {
    const gain = { ...trades[0]!, pnl_usd: 100, fees: 0, r_multiple: 1 };
    const a = analyze([gain], { paths: 2000, horizon: 500 }).monteCarlo!;
    expect(a.finalEquity.usd.p5).toBe(50000);
    expect(a.finalEquity.usd.p95).toBe(50000);
    expect(a.ruinUsd.p).toBe(0);
    const loss = { ...gain, pnl_usd: -100, r_multiple: -1 };
    expect(analyze([loss], { paths: 10, horizon: 25 }).monteCarlo!.ruinUsd.p).toBe(1);
  });
  it("rejects invalid trade numbers and clamps options", () => {
    const base = trades[0]!;
    const invalid = [NaN, Infinity, -Infinity].flatMap((value) => [
      { ...base, r_multiple: value },
      { ...base, pnl_usd: value },
      { ...base, fees: value },
    ]);
    const report = analyze([...invalid, base], { paths: -2, horizon: -3, capitalUsd: 0, seed: 4.9, ruinUsd: 0, ruinR: -1 });
    expect(report.count).toBe(1);
    expect(report.caveats.some((x) => x.includes("skipped 9 invalid trades"))).toBe(true);
    expect(report.monteCarlo!.paths).toBe(1);
    expect(report.monteCarlo!.horizon).toBe(1);
    expect(report.capitalUsd).toBe(50000);
    expect(analyze(invalid).reason).toBe("no valid trades");
    expect(analyze([base], { paths: Infinity, horizon: NaN, seed: NaN, capitalUsd: Infinity }).monteCarlo!.paths).toBe(2000);
    expect(analyze([base], { paths: 10001, horizon: 501 }).monteCarlo!.horizon).toBe(500);
    expect(analyze([{ ...base, r_multiple: 10001 }]).count).toBe(0);
    expect(analyze([{ ...base, pnl_usd: 1e51 }]).count).toBe(0);
  });
  it("handles constant samples, tiny moments, and account selection", () => {
    const base = trades[0]!;
    expect(distribution([2, 2])!.skewness).toBeNull();
    expect(ratios([2, 2]).reason).toBe("zero variance");
    expect(distribution([1e-100, -1e-100])!.excessKurtosis).toBeNull();
    const account = { id: base.id, label: base.account_label, plan: "x", start_balance: 1234, drawdown_type: "x", created_at: base.created_at };
    expect(analyze([base], { accounts: [account], paths: 1 }).capitalUsd).toBe(1234);
    expect(analyze([base], { accounts: [account, account], paths: 1 }).capitalUsd).toBe(50000);
    expect(analyze([base], { mode: "funded" }).reason).toBe("no trades");
    expect(analyze([base, { ...base, mode: "forward" }], { paths: 1 }).caveats.some((x) => x.includes("Mixed"))).toBe(true);
    expect(analyze([base], { capitalUsd: 1e-300, paths: 1 }).capitalUsd).toBe(1e-100);
  });
  it("reports the six trade fixture and its daily and group statistics", () => {
    const sample = [-2, -1, 0, 1, 2, 3].map((v, i) => ({
      ...trades[i]!,
      r_multiple: v,
      pnl_usd: v * 100,
      fees: 0,
      date_et: `2026-01-0${i + 1}`,
      session: "london" as const,
      model: "test",
      setup_grade: "A" as const,
      direction: "long" as const,
    }));
    const m = analyze(sample, { capitalUsd: 1000, paths: 10 }).metrics!;
    expect(m.rDistribution.mean).toBe(0.5);
    expect(m.rDistribution.se).toBeCloseTo(Math.sqrt(3.5 / 6));
    expect(m.rDistribution.interval95!.lo).toBeCloseTo(0.5 - 1.96 * Math.sqrt(3.5 / 6));
    expect(m.rDistribution.interval95!.hi).toBeCloseTo(0.5 + 1.96 * Math.sqrt(3.5 / 6));
    expect(m.daily.sharpe).toBeCloseTo(0.5 / Math.sqrt(3.5));
    expect(m.daily.sortino).toBeCloseTo(0.5 / Math.sqrt(5 / 6));
    expect(m.daily.annualizedSharpe).toBeCloseTo((0.5 / Math.sqrt(3.5)) * Math.sqrt(252));
    expect(m.breakdowns.session[0]).toMatchObject({ name: "london", n: 6, expectancyR: 0.5, profitFactor: 2, netUsd: 300, lowSample: true });
    expect(m.breakdowns.model[0]!.name).toBe("test");
    expect(m.breakdowns.setupGrade[0]!.name).toBe("A");
    expect(m.breakdowns.direction[0]!.name).toBe("long");
    expect(m.breakdowns.weekday.length).toBe(6);
    expect(m.profitFactorUsd).toBe(stats(sample)!.profitFactor);
    expect(
      analyze(
        sample.map((t) => ({ ...t, pnl_usd: 1, r_multiple: 1 })),
        { paths: 1 },
      ).metrics!.profitFactorUsd,
    ).toBe(Infinity);
    expect(
      analyze(
        sample.map((t) => ({ ...t, pnl_usd: -1, r_multiple: -1 })),
        { paths: 1 },
      ).metrics!.profitFactorUsd,
    ).toBe(0);
    expect(analyze([sample[0]!], { paths: 1 }).metrics!.perTrade.reason).toBe("need at least 2 observations");
    expect(analyze([]).metrics).toBeNull();
    expect(ratios([1, 2]).reason).toBe("zero downside deviation");
    expect(distribution([-1, -0.5, 0, 0.5, 1])!.bins).toEqual([
      { from: -1, to: -0.5, count: 1 },
      { from: -0.5, to: 0, count: 1 },
      { from: 0, to: 0.5, count: 1 },
      { from: 0.5, to: 1, count: 2 },
    ]);
  });
  it("has zero fan spread at every step for constant outcomes", () => {
    const sample = { ...trades[0]!, pnl_usd: 100, fees: 0, r_multiple: 1 };
    const fan = analyze([sample], { paths: 20, horizon: 20 }).monteCarlo!.fan;
    for (const step of fan) for (const q of [step.usd, step.r]) expect(q.p5).toBe(q.p95);
  });
});
