# Tracebench

**A live JavaScript debugging interview where the requirements change halfway through.**

A candidate opens a seven-file project with two bugs, runs tests, and explains each fix to an AI engineering manager and a senior architect. When a business rule changes, the test suite changes with it. The hiring manager can see which edits, prompts, and decisions led to the final result.

[Open Tracebench](https://tracebench-henna.vercel.app/) · [Run locally](#run-locally) · [Try an interview](#try-an-interview) · [Deploy on Vercel](#deploy-on-vercel)

The hosted workspace requires a manager key or a private reviewer link. Candidates enter through their own invitation. You can run the tests locally without a workspace or an AI key.

```mermaid
flowchart LR
    A["Approve the brief"] --> B["Generate and validate code"]
    B --> C["Private rehearsal"]
    B --> D["Candidate invitation"]
    C --> E["Debug and adapt"]
    D -->|Consent and screen sharing| E
    E --> F["Review evidence"]
    classDef stage fill:#f1f1ff,stroke:#6658dc,color:#24204c
    classDef result fill:#e0f7ee,stroke:#238665,color:#164332
    class A,B,E stage
    class F result
```

## A checkout bug, from first run to final report

A customer spends **₹500** and qualifies for free standard delivery. Checkout still charges **₹50**. Express orders are missing their surcharge.

In this rehearsal, the candidate reproduced the first bug with **Try input**, corrected the boundary check, and explained why the change leaves ₹499 and ₹501 orders alone. Then the engineering manager introduced a ₹10 loyalty discount on the ₹30 express fee.

| What happened | Tests passing |
| --- | ---: |
| Run the original project | 3 / 7 |
| Include orders of exactly ₹500 in free shipping | 4 / 7 |
| Run the same code under the new requirement | 4 / 9 |
| Apply the discount to express orders only | 9 / 9 |
| Submit and rerun the final code | 9 / 9 |

The candidate also tried express orders at ₹499, ₹500, and ₹501. The fees came back as **₹70, ₹20, and ₹20**. Those custom runs appear in the report separately from the scored tests.

<details>
<summary><strong>What the manager can learn from this run</strong></summary>

| Evidence | What to look for |
| --- | --- |
| Interview | The architect asked about the comparison in `shipping.js`. The answer explains why equality matters at the threshold. |
| Assistant | The assistant declined a request for the full fix. A second prompt described the input, expected result, and actual output. The response suggested nearby cases to try. |
| Activity | The assistant blocked a file paste. The manager can review what the candidate did next before interpreting the event. |
| Scope change | The first edit fixed the threshold. The later edit applied the discount only to express orders and retained the original fix. |

**Export evidence** downloads the supporting JSON. **Print** prints the selected report view.

</details>

## Run locally

Use **Node.js 22.12+ or 24** and **npm**. A live AI provider is required for interviews.

```sh
git clone https://github.com/monal071/tracebench.git
cd tracebench
npm install
npm test
```

1. Copy [`.env.example`](.env.example) to `.env.local`. Use `cp .env.example .env.local` on macOS or Linux, or `Copy-Item .env.example .env.local` in PowerShell.
2. Generate a private workspace key. Paste the output after `MANAGER_KEY=` in `.env.local` and keep it for sign-in.

   ```sh
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

3. Run `npm run dev` and open the local URL printed by Vite. Sign in with your workspace key.
4. Open **AI settings**, select an available Gemini model, enter a [Google AI Studio key](https://aistudio.google.com/apikey), and choose **Test & save**. This makes a live request and verifies that the encrypted settings can be read back. You can also configure a provider through [server variables](docs/operations.md#server-variables).

Local development uses the same API handler as Vercel. With no Blob credentials set, sessions are stored under the ignored `.local/` directory. Restart the dev server after changing environment variables.

## Try an interview

1. **Set the role.** Select **New assessment**. Enter a job description, primary and secondary skills, and rough business notes, or select **Use example** for the checkout scenario.
2. **Review the brief.** Select **Generate brief**. Check the symptoms, numeric rules, and `solve(input)` contract. Edit the draft, then select **Approve & generate code**.
3. **Inspect and validate.** Review the seven starter files, two intentional defects, test cases, and planned requirement change. Select **Approve & validate**. Each generation can produce different files and rules.
4. **Choose how to run it.** Start a private rehearsal or create a candidate link. For multiple candidates, the owner can queue up to 15 variations using separate labels. Keep the tab open while generating and review each draft individually.
5. **Review the evidence.** Open **Reports** after submission. Compare the AI evaluation with the interview, prompts, activity, code diff, and execution history. If analysis fails, the submission remains saved and **Retry analysis** is available.

| Access | What it does |
| --- | --- |
| **Rehearse interview** | Starts a manager-only copy with its own timer and report. Screen sharing is off and the candidate invitation stays unused. |
| **Create candidate link** | Issues a private invitation for one person. Use a desktop browser, accept the monitoring notice, and share the interview tab. Resume in the same browser profile. |
| **Reviewer access** | Gives a reviewer a separate workspace for 72 hours with up to 45 AI requests against the configured provider. They can try the workflow without accessing owner records or settings. The owner can revoke access. |

### Inside the room

The desktop layout keeps the file explorer and editor on the left, interview chat in the middle, and the test runner above the coding assistant on the right.

- **Engineering manager** introduces the issue and changes the requirement when a run improves on the baseline and fixes at least one isolated defect, or when 55% of the session time has elapsed.
- **Senior architect** asks why the candidate changed a particular identifier or line. The interviewer is instructed to probe reasoning without giving hints.
- **Coding assistant** offers guidance on a specific problem. The composer blocks pastes and drops. Server-side filters check requests and responses for bulk code or complete solutions. A useful prompt includes the input, expected output, observed output, and what the candidate already tried.
- **Editor and runner** support multi-file edits, autosave, custom input, console output, and regression tests. The server runs the current suite again on submission.

## How validation works

Tracebench checks syntax with Acorn and runs the project in QuickJS compiled to WebAssembly. Each test gets a fresh context with memory, stack, and execution time limits. Candidate code can import the exercise files. The runner exposes no host filesystem, network, or Node.js modules.

Before a link can be issued, the checks must reproduce each bug independently, find an unaffected control case, and confirm that both reference solutions pass their own tests on repeated runs. A new test must distinguish the revised rule. A separate AI review checks the implementation against both specifications.

If the generated tests miss a working example or fail to isolate a bug, Tracebench tries up to 32 additional inputs in QuickJS. A control must match the reference with both bugs present and with each bug alone. This prevents two errors from cancelling each other out. When inputs alone cannot solve the problem, Tracebench [tries alternative defects](server/mutations.js) in the existing expressions and validates the project again. The reference implementation stays unchanged during this search. If necessary, the AI gets the failure details and can regenerate the project within the same three-attempt limit.

**100% Validated** means every configured check passed. Other defects can still exist outside the tested cases.

## Architecture

| Component | Implementation |
| --- | --- |
| [Interview room](src/room.jsx) | React, Vite, and the [Ace editor](src/editor.jsx) with separate sessions for each file |
| [API](api/assessment.js) | A Node.js function at `/api/assessment` handles same-origin JSON requests and cookie-based access |
| [Interview workflow](server/service.js) | Approvals, invitation binding, deadlines, scope changes, final runs, and report recovery |
| [Generation](server/generate.js) | Structured model output and [project assembly](server/layers.js) for the entry point, form adapter, handler, in-memory store, service, and two business modules |
| [AI integration](server/ai.js) | Gemini, OpenAI, or Vercel AI Gateway with separate instructions for generation, review, interviewers, guidance, and evaluation |
| [Test runner](server/runner.js) | Acorn and QuickJS/WASM with expected results compared outside the guest context |
| [Storage](server/store.js) | Private Vercel Blob objects with conditional writes, or local JSON during development |
| [Report](src/report.jsx) | Transcript, activity timeline, test evidence, changes by phase, and JSON export |

## Deploy on Vercel

1. Import the repository as a Vite project. Keep the root at the repository root so [`api/assessment.js`](api/assessment.js) is deployed with the frontend.
2. Connect a **private Vercel Blob store**. The function region in [`vercel.json`](vercel.json) is Mumbai (`bom1`).
3. Set a unique `MANAGER_KEY` for your deployment. The repository includes a one-way verifier for the original installation. Every independent deployment should override it.
4. Deploy, sign in, and connect your model. Run a rehearsal through **Submit & finish** and check the report before issuing invitations. Redeploy after changing server variables or the storage connection.

See the [operations guide](docs/operations.md) for provider options, private storage, optional Resend email, key rotation, and troubleshooting. Keep keys out of Git and client-side `VITE_` variables.

## Tests and operating limits

`npm test` uses temporary storage, injected model responses, and the real QuickJS runner. The [workflow tests](tests/flow.test.js) cover validation, access boundaries, submission, and recovery. The [monitoring tests](tests/monitor.test.js) cover local tab checks. `npm run build` runs the tests before building the frontend.

- **Runtime.** Exercises use synchronous JavaScript and return a finite number, boolean, or short string. The exercise database resets for each test. The terminal shows execution output and does not provide a general shell.
- **Monitoring.** A shared browser tab supports a local marker check. Window and desktop shares cannot verify the marker. Screen pixels stay on the device. The manager sees code and activity events. Tab switches, lost focus, and paste attempts are signals for human review and can be inaccurate.
- **Timing.** The server clock continues during interruptions. The next session request or dashboard refresh finalizes abandoned sessions after expiry.
- **Data.** The configured model may receive code, prompts, transcripts, test output, and activity. Archiving retains records. Review consent and retention before using real applicant data. A human reviewer makes the hiring decision.
