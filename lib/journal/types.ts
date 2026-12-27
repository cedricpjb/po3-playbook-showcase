import { z } from "zod";

const date = z.iso.date();
const text = z.string().max(10000);
export const tradeSchema = z.object({
  id: z.uuid(),
  mode: z.enum(["backtest", "forward", "eval", "funded"]),
  account_label: text,
  instrument: z.enum(["NQ", "MNQ"]),
  date_et: date,
  time_et: z
    .string()
    .regex(/^\d{2}:\d{2}(?::\d{2})?$/)
    .nullable(),
  close_time_et: z
    .string()
    .regex(/^\d{2}:\d{2}(?::\d{2})?$/)
    .nullable()
    .default(null),
  futures_expiration: z.string().max(40).nullable().default(null),
  session: z.enum(["asia", "london", "ny_am", "lunch", "ny_pm"]),
  model: text,
  direction: z.enum(["long", "short"]),
  bias: text.nullable(),
  dol_target: text.nullable(),
  setup_grade: z.enum(["A+", "A", "B", "no-trade"]),
  entry: z.number().nullable(),
  stop: z.number().nullable(),
  target: z.number().nullable(),
  exit: z.number().nullable(),
  contracts: z.number().int().positive(),
  r_multiple: z.number().finite(),
  pnl_usd: z.number().finite(),
  fees: z.number().finite().nonnegative(),
  rules_followed: z.boolean(),
  checklist: z.record(z.string(), z.boolean()),
  tags: z.array(text),
  screenshot_url: z.url().nullable(),
  notes: text,
  emotion_before: text.nullable(),
  emotion_after: text.nullable(),
  mistakes: z.array(text),
  created_at: z.iso.datetime({ offset: true }),
});
export const accountSchema = z.object({
  id: z.uuid(),
  label: text.min(1),
  plan: text,
  start_balance: z.number().finite(),
  drawdown_type: text,
  created_at: z.iso.datetime({ offset: true }),
});
export type Trade = z.infer<typeof tradeSchema>;
export type Account = z.infer<typeof accountSchema>;
