# Tracewell demo guide

Use a clean browser profile and the deployed app. Hide all API credentials and the reviewer code. Replace the examples below with the result you actually see. Check that the reviewer can open the links before recording.

| Time | Show | What to explain |
| --- | --- | --- |
| 0:00–0:25 | Introduce yourself on camera, then open Tracewell. | “Hi, I’m Sai Kushal. I built Tracewell to answer a specific question. Does this company have a recurring task worth discussing for automation? I’ll add a company and show how the evidence leads to a decision.” |
| 0:25–0:50 | Add a new public company and its website to columns A and B of the live Sheet. Click **Run now** in the app. | A scheduled GitHub workflow also starts scans. The manual trigger makes it possible to evaluate a company immediately. Both use the same code. |
| 0:50–1:25 | Show the run in progress and the data path in the README. | Playwright opens a real browser and follows public links. The collector looks for a second signal and, when linked, GitHub organization data. Show the difference between a job requirement and a marketing claim. |
| 1:25–2:10 | Open the new company, read the verdict and follow a cited source. | Explain which statement supports the verdict and what is still unknown. Show why a single source caps confidence. Read the follow-up question and explain how an answer could change the decision. |
| 2:10–2:45 | Return to the Sheet and rerun the pipeline. | Point to the matching row, evidence links, and timestamp. Unchanged rows are skipped. A failed write can resume from the stored verdict without another model call. |
| 2:45–3:20 | Add a row missing a website. Show the input warning, fix it and run again. | One invalid row does not stop the rest. The agent asks for a website instead of guessing an ambiguous identity. |
| 3:20–3:50 | Show the passing checks and a scheduled scan in GitHub Actions. | Explain the free browser budget, scheduled checks and the next improvement you would make. Wrap up with the four submission links. |

If a provider is unavailable during recording, say so. A sample run is useful for rehearsing the UI, but it does not demonstrate a live model call or Sheet write.

