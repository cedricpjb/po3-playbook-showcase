import { net } from "../journal/stats";
import type { Trade } from "../journal/types";
import { wilson } from "./metrics";
import { mulberry32 } from "./rng";

const levels = [0.05, 0.25, 0.5, 0.75, 0.95] as const;
function quantiles(column: Float64Array) {
  // Select only the ten adjacent order statistics used by the five quantiles.
  const positions = [
    ...new Set(
      levels.flatMap((p) => {
        const x = (column.length - 1) * p;
        return [Math.floor(x), Math.ceil(x)];
      }),
    ),
  ].sort((a, b) => a - b);
  function select(lo: number, hi: number, first: number, last: number): void {
    if (first > last || lo >= hi) return;
    const pivot = column[(lo + hi) >>> 1]!;
    let i = lo,
      j = hi;
    while (i <= j) {
      while (column[i]! < pivot) i++;
      while (column[j]! > pivot) j--;
      if (i <= j) {
        const v = column[i]!;
        column[i] = column[j]!;
        column[j] = v;
        i++;
        j--;
      }
    }
    let left = first;
    while (left <= last && positions[left]! <= j) left++;
    let right = left;
    while (right <= last && positions[right]! < i) right++;
    if (first < left) select(lo, j, first, left - 1);
    if (right <= last) select(i, hi, right, last);
  }
  select(0, column.length - 1, 0, positions.length - 1);
  const q = (p: number) => {
    const x = (column.length - 1) * p,
      i = Math.floor(x),
      f = x - i;
    return column[i]! * (1 - f) + column[Math.min(i + 1, column.length - 1)]! * f;
  };
  return { p5: q(levels[0]), p25: q(levels[1]), p50: q(levels[2]), p75: q(levels[3]), p95: q(levels[4]) };
}
export function monteCarlo(trades: Trade[], options: { seed: number; paths: number; horizon: number; ruinUsd: number; ruinR: number }) {
  if (!trades.length || !options.horizon) return null;
  const { paths, horizon, ruinUsd, ruinR } = options,
    random = mulberry32(options.seed);
  const dollars = trades.map(net),
    rs = trades.map((t) => t.r_multiple);
  // Preserve the original path-major random draw order while storing compact indices.
  const picks = trades.length <= 65536 ? new Uint16Array(paths * horizon) : new Uint32Array(paths * horizon);
  for (let i = 0; i < picks.length; i++) picks[i] = Math.floor(random() * trades.length);
  const usd = new Float64Array(paths),
    r = new Float64Array(paths);
  const peakUsd = new Float64Array(paths),
    peakR = new Float64Array(paths);
  const ddUsd = new Float64Array(paths),
    ddR = new Float64Array(paths);
  const scratchUsd = new Float64Array(paths),
    scratchR = new Float64Array(paths);
  const fan: { step: number; usd: ReturnType<typeof quantiles>; r: ReturnType<typeof quantiles> }[] = [];
  for (let step = 0; step < horizon; step++) {
    for (let p = 0; p < paths; p++) {
      const pick = picks[p * horizon + step]!;
      const u = usd[p]! + dollars[pick]!,
        valueR = r[p]! + rs[pick]!;
      usd[p] = u;
      r[p] = valueR;
      peakUsd[p] = Math.max(peakUsd[p]!, u);
      peakR[p] = Math.max(peakR[p]!, valueR);
      ddUsd[p] = Math.max(ddUsd[p]!, peakUsd[p]! - u);
      ddR[p] = Math.max(ddR[p]!, peakR[p]! - valueR);
      scratchUsd[p] = u;
      scratchR[p] = valueR;
    }
    fan.push({ step: step + 1, usd: quantiles(scratchUsd), r: quantiles(scratchR) });
  }
  let ruinedUsd = 0,
    ruinedR = 0;
  for (let p = 0; p < paths; p++) {
    if (ddUsd[p]! >= ruinUsd) ruinedUsd++;
    if (ddR[p]! >= ruinR) ruinedR++;
  }
  return {
    paths,
    horizon,
    fan,
    finalEquity: { usd: fan[horizon - 1]!.usd, r: fan[horizon - 1]!.r },
    maxDrawdown: { usd: quantiles(ddUsd), r: quantiles(ddR) },
    ruinUsd: wilson(ruinedUsd, paths)!,
    ruinR: wilson(ruinedR, paths)!,
  };
}
