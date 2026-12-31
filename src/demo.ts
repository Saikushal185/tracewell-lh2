import { type Pipeline } from "./pipeline.js";
import { type DB } from "./db.js";
import { type Verdict, type Row } from "./model.js";

// Fictional fixtures never run against the real Sheet, model, or database.
const samples: [
  string,
  string,
  Verdict["fit"],
  Verdict["confidence"],
  string,
  string,
  string,
  string,
][] = [
  [
    "Aster Health",
    "asterhealth",
    "Fit",
    "High",
    "Staff re-key patient referral forms each morning.",
    "The network processes over 900 new referrals per month.",
    "A high volume of recurring referral forms makes intake a good candidate for assisted data entry. Clinical review should stay with staff.",
    "How many minutes does it take to enter and verify one referral?",
  ],
  [
    "Northwind",
    "northwind",
    "Possible fit",
    "Medium",
    "A support specialist routes inbound tickets to regional teams.",
    "The help center lists six support regions.",
    "There is a clear routing task across regions, but ticket volume and existing automation are unknown.",
    "How many requests need manual reassignment each week?",
  ],
  [
    "Orbit Freight",
    "orbitfreight",
    "Fit",
    "High",
    "Dispatchers reconcile carrier invoices by hand.",
    "The carrier network submits 500 invoices every week.",
    "Weekly reconciliation combines repetitive comparisons and measurable volume. Exceptions could go to a dispatcher.",
    "What percentage of invoices require an exception review?",
  ],
  [
    "Forma Studio",
    "formastudio",
    "Not a fit",
    "Medium",
    "The studio only accepts one bespoke project per quarter.",
    "The owner handles all design work individually.",
    "The studio describes low-volume custom work. This weakens the case for automating intake.",
    "Which administrative task still repeats across client projects?",
  ],
  [
    "Meridian Labs",
    "meridianlabs",
    "Possible fit",
    "Medium",
    "A lab coordinator reviews samples before registration.",
    "The sample intake guide describes four steps.",
    "Sample intake has a defined sequence. The available sources do not establish where delays occur.",
    "Which registration step accounts for most corrections?",
  ],
  [
    "Cove Finance",
    "covefinance",
    "Fit",
    "High",
    "Analysts review uploaded statements each day.",
    "More than 200 accounts are opened each week.",
    "Account opening involves repeated document checks at scale. Validation could be assisted while approvals stay with analysts.",
    "How frequently do applicants need to resend a statement?",
  ],
  [
    "Relay Works",
    "relayworks",
    "Insufficient evidence",
    "Low",
    "The firm is preparing to launch a service for local businesses.",
    "",
    "The public description does not identify a recurring process or its volume.",
    "What does a typical onboarding request involve?",
  ],
  [
    "Trellis Supply",
    "trellissupply",
    "Possible fit",
    "Medium",
    "Customers can request a quote by email.",
    "A dedicated team prepares wholesale pricing.",
    "Quote requests may share common fields, but pricing may require individual negotiation.",
    "How many quotes follow a standard pricing table?",
  ],
];
const index = (r: Row) => samples.findIndex((s) => s[0] === r.name);
export function demo(db: DB): Pipeline {
  const rows = samples.map(([name, slug], i) => ({
    name,
    website: "https://" + slug + ".example",
    id: "10000000-0000-4000-8000-00000000000" + i,
  }));
  return {
    db,
    demo: true,
    sheet: {
      async read() {
        await new Promise((r) => setTimeout(r, 650));
        return [...rows].reverse();
      },
      async write() {},
    },
    async collect(r) {
      const s = samples[index(r)];
      return [s[4], s[5]].filter(Boolean).map((excerpt, i) => ({
        excerpt,
        id: "S" + (i + 1),
        method: "fixture",
        url: r.website + (i ? "/operations" : "/careers"),
        source: i ? "Operations overview" : "Job description",
      }));
    },
    async judge(r, signals) {
      const s = samples[index(r)];
      return {
        fit: s[2],
        confidence: s[3],
        reason: s[6],
        question: s[7],
        cites: signals.map((x) => x.id),
      };
    },
  };
}
