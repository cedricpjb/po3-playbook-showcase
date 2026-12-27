import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { analyze } from "./index";
import { tradeSchema } from "../journal/types";

const fixture = JSON.parse(readFileSync("test/fixtures/trades.json", "utf8")) as { trades: unknown[] };
const source = fixture.trades.map((t) => tradeSchema.parse(t));
const trades = Array.from({ length: 200 }, (_, i) => source[i % source.length]!);
const times: number[] = [];
for (let i = 0; i < 5; i++) {
  const start = performance.now();
  analyze(trades, { seed: 20261130, paths: 2000, horizon: 500 });
  times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log(`Median: ${times[2]!.toFixed(2)} ms (200 trades, 2000 paths × 500 steps, 5 runs)`);
