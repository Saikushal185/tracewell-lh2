import { createHash } from "node:crypto";
import { z } from "zod";

export type Row = { id: string; name: string; website: string };
export type Signal = {
  id: string;
  source: string;
  url: string;
  excerpt: string;
  method: "browser" | "public API" | "fixture";
};
export const schema = z.object({
  fit: z.enum(["Fit", "Possible fit", "Not a fit", "Insufficient evidence"]),
  confidence: z.enum(["Low", "Medium", "High"]),
  reason: z.string().trim().min(10).max(650),
  cites: z.array(z.string()).max(6),
  question: z.string().trim().min(8).max(250),
});
export type Verdict = z.infer<typeof schema>;
export type Company = Row & {
  fingerprint: string;
  status: string;
  note: string | null;
  retry_at: Date | null;
  updated: Date;
  signals: Signal[] | null;
  result: Verdict | null;
};
export type Run = {
  id: string;
  origin: string;
  status: string;
  processed: number;
  skipped: number;
  errors: number;
  message: string;
  started: Date;
};
export interface Sheet {
  read(): Promise<Row[]>;
  write(row: Row, values: string[]): Promise<void>;
}
export class Issue extends Error {
  constructor(
    message: string,
    public retry = 15,
  ) {
    super(message);
  }
}
export const fingerprint = (r: Row) =>
  createHash("sha256")
    // Keep the previous evidence for audit but never reuse pre-validation error pages.
    .update(JSON.stringify(["rendered-v2", r.name.trim(), r.website.trim()]))
    .digest("hex");
export function validateVerdict(value: unknown, signals: Signal[]): Verdict {
  const v = schema.parse(value);
  const used = signals.filter((s) => v.cites.includes(s.id));
  if (
    v.cites.some((id) => !signals.some((s) => s.id === id)) ||
    (!used.length && v.fit !== "Insufficient evidence")
  )
    throw new Issue("Verdict could not be traced to the collected sources.");
  if (used.length < 2 || v.fit === "Insufficient evidence")
    v.confidence = "Low";
  if (
    v.confidence === "High" &&
    new Set(used.map((s) => new URL(s.url).hostname.replace(/^www\./, "")))
      .size < 2
  )
    v.confidence = "Medium";
  if (v.fit === "Fit" && used.length < 2) v.fit = "Possible fit";
  return v;
}
export function cells(
  status: string,
  v?: Verdict | null,
  signals: Signal[] = [],
  note = "",
) {
  return [
    status,
    v?.fit || "",
    v?.confidence || "",
    v?.reason || note,
    signals
      .filter((s) => v?.cites.includes(s.id))
      .map((s) => s.url)
      .join("\n"),
    v?.question || "",
    new Date().toISOString(),
  ];
}
