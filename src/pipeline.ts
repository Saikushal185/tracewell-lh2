import {
  cells,
  Issue,
  type Sheet,
  type Run,
  type Signal,
  type Verdict,
  type Row,
} from "./model.js";
import type { DB } from "./db.js";

export interface Pipeline {
  db: DB;
  sheet: Sheet;
  demo: boolean;
  collect: (r: Row) => Promise<Signal[]>;
  judge: (r: Row, s: Signal[]) => Promise<Verdict>;
}
export async function processRun(ctx: Pipeline, run: Run) {
  const { db, sheet } = ctx;
  try {
    const rows = await sheet.read();
    await db.reconcile(rows);
    for (const row of rows) {
      run.message = "Checking " + (row.name || row.website).slice(0, 90);
      await db.progress(run);
      const c = await db.prepare(row);
      if (
        ["synced", "needs input"].includes(c.status) ||
        (c.retry_at && +new Date(c.retry_at) > Date.now())
      ) {
        run.skipped++;
        continue;
      }
      let verdict = c.result,
        signals = c.signals || [];
      try {
        if (
          !row.website ||
          !row.name ||
          row.name.length > 140 ||
          row.website.length > 2048
        )
          throw new Issue("Enter a company name and public website URL.", 0);
        if (!verdict) {
          if (!signals.length) {
            await db.state(c.id, "collecting");
            if (!ctx.demo && !(await db.reserve()))
              throw new Issue(
                "Browser allowance reserved for the day. Retry tomorrow.",
                60,
              );
            signals = await ctx.collect(c);
            if (!signals.length)
              throw new Issue(
                "No usable public evidence. The site may be unavailable.",
                60,
              );
            await db.evidence(c, signals);
          }
          await db.state(c.id, "judging");
          verdict = await ctx.judge(c, signals);
          await db.verdict(c, verdict);
        }
        await db.state(c.id, "pending sync");
        await sheet.write(c, cells("Synced", verdict, signals));
        await db.state(c.id, "synced");
        run.processed++;
      } catch (error) {
        const issue =
          error instanceof Issue
            ? error
            : new Issue(
                verdict
                  ? "Could not update the Sheet. Saved the verdict for retry."
                  : "Source or provider unavailable. Retrying on the next eligible scan.",
              );
        const status = verdict
          ? "pending sync"
          : issue.retry
            ? "retry"
            : "needs input";
        await db.state(c.id, status, issue.message, issue.retry || null);
        if (!verdict)
          try {
            await sheet.write(c, cells(status, null, [], issue.message));
          } catch {
            await db.state(c.id, "retry", "Could not update the Sheet.", 5);
          }
        run.errors++;
      }
    }
    run.status = run.errors ? "partial" : "complete";
    run.message = run.errors
      ? "Some rows need attention."
      : run.processed
        ? "Results synced."
        : "No new or changed rows.";
  } catch {
    run.status = "failed";
    run.message = "Scan interrupted. Check database, Sheet access and headers.";
  }
  await db.progress(run, true);
}
