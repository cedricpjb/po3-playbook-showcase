import rules from "./account-defaults.json";
import type { Account, Trade } from "../journal/types";
import { metrics } from "./metrics";
import { monteCarlo } from "./montecarlo";

export type QuantOptions = {
  mode?: "all" | Trade["mode"];
  capitalUsd?: number;
  accounts?: Account[];
  seed?: number;
  paths?: number;
  horizon?: number;
  ruinUsd?: number;
  ruinR?: number;
};
const positive = (value: number | undefined, fallback: number) =>
  value !== undefined && Number.isFinite(value) && value > 0 ? Math.min(1e100, Math.max(1e-100, value)) : fallback;
const integer = (value: number | undefined, fallback: number, min: number, max: number) =>
  value !== undefined && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : fallback;
export function analyze(trades: Trade[], opts: QuantOptions = {}) {
  const selected = trades.filter((t) => !opts.mode || opts.mode === "all" || t.mode === opts.mode);
  // Bound accepted magnitudes so moments, ratios and the fixed-width histogram remain representable.
  const valid = selected.filter(
    (t) =>
      Number.isFinite(t.r_multiple) &&
      Math.abs(t.r_multiple) <= 10000 &&
      Number.isFinite(t.pnl_usd) &&
      Math.abs(t.pnl_usd) <= 1e50 &&
      Number.isFinite(t.fees) &&
      Math.abs(t.fees) <= 1e50,
  );
  const ordered = valid
    .slice()
    .sort((a, b) => a.date_et.localeCompare(b.date_et) || (a.time_et ?? "").localeCompare(b.time_et ?? "") || a.created_at.localeCompare(b.created_at));
  const labels = new Set(ordered.map((t) => t.account_label));
  const matches = opts.accounts?.filter((a) => labels.has(a.label)) ?? [];
  const accountCapital = labels.size === 1 && matches.length === 1 ? matches[0]!.start_balance : rules.startBalance;
  const capitalUsd = positive(opts.capitalUsd, positive(accountCapital, rules.startBalance));
  const paths = integer(opts.paths, 2000, 1, 10000);
  const horizon = integer(opts.horizon, Math.min(500, Math.max(1, ordered.length)), 1, 500);
  const seed = integer(opts.seed, 20261130, -2147483648, 4294967295);
  const caveats = [
    "Bootstrap assumes trades are independent and the future looks like the sample.",
    "Daily ratios count trading days only and omit zero-return days, which can overstate them.",
    "Results are hypothetical and are not financial advice.",
  ];
  if (selected.length !== valid.length)
    caveats.push(`skipped ${selected.length - valid.length} invalid trades (non-finite or outside supported numerical range)`);
  if (ordered.length < 30) caveats.push("n < 30: intervals are wide.");
  if (new Set(ordered.map((t) => t.mode)).size > 1) caveats.push("Mixed trade modes, including potentially backtest and forward trades.");
  const tradeMetrics = metrics(ordered, capitalUsd);
  const simulationOptions = { seed, paths, horizon, ruinUsd: positive(opts.ruinUsd, rules.mllAmount), ruinR: positive(opts.ruinR, 10) };
  const simulation = monteCarlo(ordered, simulationOptions);
  const reason = ordered.length ? null : selected.length ? "no valid trades" : "no trades";
  return {
    count: ordered.length,
    capitalUsd,
    metrics: tradeMetrics,
    monteCarlo: simulation,
    reason,
    caveats,
  };
}
export type QuantReport = ReturnType<typeof analyze>;
export { wilson } from "./metrics";
export { mulberry32 } from "./rng";
