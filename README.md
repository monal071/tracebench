# Tracebench

A debugging interview for one hiring workspace. Managers generate and approve a JavaScript project. Candidates investigate it in a browser, discuss their reasoning with two AI personas and run real regression tests. Managers can inspect the evidence and read a structured evaluation.

[Open the deployed workspace](https://tracebench-henna.vercel.app/)

## First interview

1. Sign in with the private manager launcher or your workspace key. Keep this separate from candidate invitations. A manager session lasts seven days.
2. Open **AI settings**. Select a Gemini model, enter a key from [Google AI Studio](https://aistudio.google.com/apikey) and use **Test & save**. This makes a real request and verifies the encrypted settings can be read back. Checks and interviews consume the selected account's quota.
3. Choose **New assessment**, enter the job and business rules, or use the editable example. Pick the duration and generate the brief.
4. Review the input contract, symptoms and rules. A missing number or conflicting solve signature triggers one correction attempt. The review form flags remaining numeric omissions and requires any explicit signature to use `solve(input)`. **Approve & generate code** builds the exercise. Review the seven editable files, test inputs and expected results, the two intentional bugs and the future requirement.
5. **Approve & validate** repeats the execution checks on the reviewed files and requests a separate AI assessment. **Rehearse interview** starts an independent manager-only copy with its own timer and report. It never consumes an invitation and does not request screen access. Use **Create candidate link** on the original to issue one private invitation. **New variation** copies role details into a new generation request.
6. The candidate opens the link on desktop over HTTPS, enters their name, consents and shares a surface. Use the same browser profile if reconnecting. The server clock keeps running during interruptions.
7. Open **Reports** to inspect AI observations, full chat, prompts, activity, diffs and runs. Expand any **Test runs** entry to see the preceding discussion, custom inputs and code changes. New sessions retain a diff excerpt of up to 5,000 characters per run. The AI sees up to 12 recent custom runs separately from official tests. Export the supporting JSON or print the selected view. Archive rehearsals or old assessments to move them out of the active list. Archiving pauses unused invitations and retains the data.

## Architecture

| Layer | Implementation |
| --- | --- |
| Client | React, Vite, self-hosted Geist and Ace with per-file undo history. Candidate URLs keep the invitation secret in a fragment and immediately use it in JSON requests. |
| API | One Node Vercel Function at `/api/assessment`. Same-origin JSON requests, HttpOnly cookies, separate manager and candidate projections. |
| Workflow | `server/service.js` owns transitions, deadlines, question cadence, limits and submission. The browser serializes changes and sends debounced saves. |
| Persistence | One private Vercel Blob object per session, conditional writes and uncached reads. Local development uses atomic JSON writes under `.local/`. |
| Inference | `server/ai.js` uses real chat completions. Each role has a distinct instruction and output contract. The production path has no fixture model. |
| Execution | Acorn syntax checks, fresh QuickJS WebAssembly contexts per input, CPU interrupt, memory and stack bounds. No host filesystem or networking is exposed to candidate code. Test comparisons run outside the guest. |
| Credentials | Private settings use AES-256-GCM, random nonces, distinct HKDF keys for inference and link recovery, and per-interview wrapping. The manager session and invitation are bearer credentials. Never put either in a public issue or screenshot. |

The state sequence is `draft → review → validated → ready → live → finished`. Managers can archive inactive records. Only validated records can issue an invitation. The first start binds a candidate session to a browser cookie. Reports and reference implementations are never included in candidate responses.

### Validation and scope

The model authors a correct synchronous CommonJS function, two helper modules and two exact mutations. The server constructs the starter and runs it. Each defect must produce a distinct failing witness and there must be an unaffected control. Original and revised reference solutions must pass their own suites on repeat execution. A new test must distinguish the revised rule. An independent AI review checks semantic agreement. Failed generation can be repaired up to twice.

**100% Validated** means all configured checks passed. Finite tests and AI review cannot prove the absence of other bugs. Check the supplied business rules and cases yourself.

The change is issued once an improved run fixes at least one of the two isolated cases, or at 55% elapsed time during an active session. The report preserves changes on either side of that event. The server then applies the new suite. The current code is executed again at submission. If the candidate submits early, the report preserves the fact that no change was attempted. A closed browser is finalized on the next request to that session or a dashboard refresh after its deadline. A failed report request leaves a saved submission and a retry action.

### Reviewing the project

- New assessments run through index.js, a form adapter, request handler, per-test in-memory document store, service and two generated business modules. **Try input** runs custom values through these files without changing the official results. Existing invitations retain their original files. There is no external database inside the execution sandbox.
- Both interviewers accept directed replies. The architect uses syntax locations, recent edits, tests and conversation. Approved vocabulary and visible identifiers constrain generated questions. If a question fails these checks a contextual probe is substituted.
- For a hands-on demo, choose **New assessment → Use example → Generate brief**, check the ₹500 threshold, ₹50 fallback and separate ₹30 express fee, then follow both approval steps. Choose **Rehearse interview** to test the change without consuming an invitation. Each assessment uses live generation, so files and changes may vary.
- The owner can open **Reviewer access** to create one isolated 72-hour workspace with 45 AI requests. Copy its link once. The reviewer can run the complete workflow with the configured provider. They cannot read owner records, change settings, send server email, create batches or invite other managers. Revocation ends access, including reviewer candidate links. Use a different browser profile for testing.
- **Create candidate variations** queues up to 15 separately reviewable briefs, one per label. Leave the tab open while generating. Each label resumes an existing draft within its batch. The subsequent approvals remain manual. Use anonymous labels. The owner can open a local email draft or configure Resend and send a single invitation manually from the UI.
- The dashboard refreshes the current candidate's latest code and activity while they work. A browser tab share allows a local four-color marker check. A hidden, covered or resized tab can affect this observation. Windows and monitor shares have no marker verification. Pixels are neither transmitted nor stored. Browser events and inferred locations can be inaccurate.
- An assessment must be approved again if it is regenerated. Validation can be retried after a service failure. Do not use the owner key or a real applicant's session in a reviewer demonstration.

### Local development

Use Node.js 22.12+ or 24 and npm.

```sh
npm install
cp .env.example .env.local
npm run dev
```

In PowerShell use `Copy-Item .env.example .env.local`. Set `MANAGER_KEY` to a long random value before signing in locally. Generate one with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. Configure Gemini from the UI or set a server-side environment variable. Never prefix secrets with `VITE_`. Restart the server after changing environment values.

```sh
npm test
npm run build
```

The build runs the Node test suite before bundling. The tests use temporary storage, injected provider responses and actual QuickJS execution. They check validation failures, access boundaries, invitation reuse, prompt restrictions, scope transitions, timeout, concurrent saves, report recovery, credential encryption and rehearsal isolation.

### Vercel deployment

Import the repository as a Vite project. Connect a **private** Blob store to the project. The included configuration places the Node function in Mumbai. Choose a matching storage region where possible. Set a new high-entropy `MANAGER_KEY` for any fork or independent deployment. The original installation has a deployment-specific SHA-256 verifier, never the raw manager key. Redeploy after changing environment variables or the store connection.

| Server variable | Purpose |
| --- | --- |
| `BLOB_STORE_ID` | Private Blob store using project OIDC. A server-only `BLOB_READ_WRITE_TOKEN` is also supported. |
| `RESEND_API_KEY`, `INVITE_FROM`, `APP_ORIGIN` | Optional. Verified sender and HTTPS root of your deployment. On Vercel the production URL is the fallback. Disable email click tracking for private invitations. |
| `MANAGER_KEY` | Override the installation verifier. Use 32 random bytes in hex. Changing this invalidates existing manager access and may prevent recovering old invitations. |
| `KEY_PEPPER` | Optional extra high-entropy server secret. Set before the first credential is stored. Treat a change like a manager-key rotation. |
| `GEMINI_API_KEY` | Optional Google credential when no key is stored through manager settings. |
| `OPENAI_API_KEY` | Optional direct OpenAI connection when Gemini is unconfigured. |
| `AI_GATEWAY_API_KEY` or `USE_VERCEL_GATEWAY=1` | Optional Vercel AI Gateway access via explicit key or project OIDC. Requires account eligibility. |
| `AI_MODEL` | Optional server-side model ID for the environment-selected provider. A key saved in the manager UI takes precedence. |

To rotate a **Gemini** key, test and save its replacement first, then revoke the old credential in Google AI Studio. To rotate a **manager** credential, close open sessions, replace the environment value, reconnect the provider and reissue open invitations. Existing completed evidence remains available to the authenticated manager.

## Operating limits

- The MVP supports one manager workspace and synchronous JavaScript projects with scalar outputs. Use an HTTPS desktop browser with the Screen Capture API. Screen video stays local. Sharing status, page visibility, blocked pastes and edit activity come from the browser and can be circumvented. They are observations for human review.
- The assistant receives the brief, recent requests and limited run context. It never receives the reference solution. Large pastes are prevented in the composer and suspicious requests are filtered again on the server. Blocked clipboard events record length, not clipboard content. An output filter rejects code and direct solutions. No LLM guardrail is infallible.
- Assessment prompts, code, interview transcripts, output and activity may be sent to the configured model for analysis. Candidate names are excluded from the reporting prompt, but free text can contain personal data. Check provider terms, retention and consent before using real applicant data. The evaluation assists a human reviewer and makes no hiring decision.
- Blob storage and the dashboard's per-assessment reads suit a small pilot. There is no automatic data deletion. For broader use add managed user identities, retention policies, rate limiting, scheduled expiry processing and a transactional database. Use an independent execution service for higher-risk multi-tenant workloads.
