import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import {
  fingerprint,
  type Row,
  type Signal,
  type Verdict,
  type Company,
  type Run,
} from "./model.js";

export async function database(url?: string, path = "memory://") {
  const pg = url
    ? new Pool({
        connectionString: url,
        max: 3,
        connectionTimeoutMillis: 10000,
        statement_timeout: 12000,
        ssl: { rejectUnauthorized: true, ca: readFileSync("supabase.crt") },
      })
    : null;
  pg?.on("error", () => console.error("Database connection interrupted"));
  const local = pg ? null : new PGlite(path);
  if (local) await local.exec(readFileSync("schema.sql", "utf8"));
  async function q<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    return (pg ? await pg.query(sql, params) : await local!.query(sql, params))
      .rows as T[];
  }
  await q("select 1 from tracewell.runs limit 1");
  const companyQuery =
    "select c.*,e.signals,v.result from tracewell.companies c left join tracewell.evidence e on (c.id,c.fingerprint)=(e.company_id,e.fingerprint) left join tracewell.verdicts v on (c.id,c.fingerprint)=(v.company_id,v.fingerprint)";
  return {
    close: async () => {
      if (pg) await pg.end();
      else await local!.close();
    },
    async acquire(origin: string) {
      await q(
        "update tracewell.runs set status='interrupted',finished=now() where status='running' and expires<now()",
      );
      const [created] = await q<Run>(
        "insert into tracewell.runs (id,origin,status) values($1,$2,'running') on conflict do nothing returning *",
        [randomUUID(), origin],
      );
      return created;
    },
    async progress(run: Run, finished = false) {
      const rows = await q(
        "update tracewell.runs set processed=$2,skipped=$3,errors=$4,message=$5,status=$6,expires=now()+interval '4 minutes',finished=case when $7 then now() else null end where id=$1 and status='running' returning id",
        [
          run.id,
          run.processed,
          run.skipped,
          run.errors,
          run.message,
          run.status,
          finished,
        ],
      );
      if (!rows.length) throw Error("Run lease expired");
    },
    async reserve() {
      const rows = await q(
        "insert into tracewell.budget (attempts) values(1) on conflict(day) do update set attempts=tracewell.budget.attempts+1 where tracewell.budget.attempts<20 returning attempts",
      );
      return !!rows.length;
    },
    async reconcile(rows: Row[]) {
      await q(
        "update tracewell.companies set active=false where active and id not in (select jsonb_array_elements_text($1::jsonb)::uuid)",
        [JSON.stringify(rows.map((r) => r.id))],
      );
    },
    async prepare(row: Row) {
      await q(
        "insert into tracewell.companies (id,name,website,fingerprint,status) values($1,$2,$3,$4,'queued') on conflict(id) do update set active=true,name=$2,website=$3,fingerprint=$4,status=case when companies.fingerprint=$4 then companies.status else 'queued' end,retry_at=case when companies.fingerprint=$4 then companies.retry_at end,note=case when companies.fingerprint=$4 then companies.note end",
        [row.id, row.name, row.website, fingerprint(row)],
      );
      return (await q<Company>(companyQuery + " where c.id=$1", [row.id]))[0];
    },
    async state(
      id: string,
      status: string,
      note: string | null = null,
      minutes: number | null = null,
    ) {
      await q(
        "update tracewell.companies set status=$2,note=$3,retry_at=now()+($4::int*interval '1 minute'),updated=now() where id=$1",
        [id, status, note, minutes],
      );
    },
    async evidence(c: Company, signals: Signal[]) {
      await q(
        "insert into tracewell.evidence (company_id,fingerprint,signals) values ($1,$2,$3) on conflict(company_id,fingerprint) do update set signals=$3,captured=now()",
        [c.id, c.fingerprint, JSON.stringify(signals)],
      );
    },
    async verdict(c: Company, v: Verdict) {
      await q(
        "insert into tracewell.verdicts(company_id,fingerprint,result) values ($1,$2,$3) on conflict(company_id,fingerprint) do update set result=$3,judged=now()",
        [c.id, c.fingerprint, JSON.stringify(v)],
      );
    },
    async list() {
      return q<Company>(
        companyQuery + " where c.active order by c.updated desc,c.name",
      );
    },
    async run(id: string) {
      return (
        await q<Run>("select * from tracewell.runs where id=$1", [id])
      )[0];
    },
    async history() {
      return q<Run>(
        "select *,case when status='running' and expires<now() then 'interrupted' else status end as display_status from tracewell.runs order by started desc limit 30",
      );
    },
  };
}
export type DB = Awaited<ReturnType<typeof database>>;
