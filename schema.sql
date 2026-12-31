CREATE SCHEMA IF NOT EXISTS tracewell;
REVOKE ALL ON SCHEMA tracewell FROM PUBLIC;
CREATE TABLE IF NOT EXISTS tracewell.runs (
 id uuid PRIMARY KEY, origin text NOT NULL, status text NOT NULL, started timestamptz NOT NULL DEFAULT now(),
 finished timestamptz, expires timestamptz NOT NULL DEFAULT now()+interval '4 minutes',
 processed int NOT NULL DEFAULT 0, skipped int NOT NULL DEFAULT 0, errors int NOT NULL DEFAULT 0, message text
);
CREATE UNIQUE INDEX IF NOT EXISTS single_scan ON tracewell.runs(status) WHERE status='running';
CREATE TABLE IF NOT EXISTS tracewell.companies (
 id uuid PRIMARY KEY, name text NOT NULL, website text NOT NULL, fingerprint text NOT NULL,
 status text NOT NULL, note text, updated timestamptz NOT NULL DEFAULT now(), retry_at timestamptz, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS tracewell.evidence (
 company_id uuid REFERENCES tracewell.companies(id) ON DELETE CASCADE, fingerprint text NOT NULL, signals jsonb NOT NULL,
 captured timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(company_id,fingerprint)
);
CREATE TABLE IF NOT EXISTS tracewell.verdicts (
 company_id uuid REFERENCES tracewell.companies(id) ON DELETE CASCADE, fingerprint text NOT NULL,
 result jsonb NOT NULL, judged timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(company_id,fingerprint)
);
CREATE TABLE IF NOT EXISTS tracewell.budget (
 day date PRIMARY KEY DEFAULT (now() AT TIME ZONE 'UTC')::date, attempts int NOT NULL DEFAULT 0
);

