# Running a Tracebench workspace

[Back to the README](../README.md)

## Server variables

| Variable | Purpose |
| --- | --- |
| `MANAGER_KEY` | Private owner sign-in key. Generate a separate value for every installation. |
| `BLOB_STORE_ID` or `BLOB_READ_WRITE_TOKEN` | Private storage on Vercel using project OIDC or a server-side token. |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `AI_GATEWAY_API_KEY` | Alternative to the dashboard connection. A Gemini key saved in **AI settings** takes precedence. |
| `USE_VERCEL_GATEWAY=1` | Use project OIDC for an eligible Vercel AI Gateway account. |
| `AI_MODEL` | Optional model ID for the provider configured through the environment. |
| `KEY_PEPPER` | Optional additional secret for key derivation. Set it before storing credentials and keep it stable. |
| `RESEND_API_KEY`, `INVITE_FROM`, `APP_ORIGIN` | Optional invitation email through Resend. Use a verified sender and your HTTPS origin. The production Vercel URL is the fallback. Copying a link or opening an email draft works without Resend. |

Keep secrets out of Git and client-side `VITE_` variables. Never publish manager, reviewer, or candidate links. Rotating the manager key or pepper may require reconnecting the provider and reissuing invitations.


## Access and data

- An owner signs in with a workspace key and receives a seven-day session cookie. The app uses a separate browser cookie to bind an interview to the first device that starts it. Candidates should return in the same browser profile.
- **Reviewer access** creates a single isolated workspace with a 72-hour lifetime and a budget of 45 AI requests. Each workflow step can use several requests. Copy the private link when it appears. Test it in a different browser profile from the owner. Revocation also disables that reviewer's candidate links.
- Reviewers can generate assessments, invite a candidate by link, and inspect their own reports. They cannot read owner assessments or change provider settings. Batch generation and sending through Resend require the owner.
- An owner can create up to 15 variations of one exercise. Use anonymous labels. Reusing a label in a batch resumes its existing draft. Each variation still goes through both approvals.
- Archiving pauses unused invitations and hides the record from active lists. It retains the underlying data. An active interview must finish before it can be archived.

## Provider setup and rotation

**Test & save** checks the selected Gemini model with a live request. The server encrypts the provider credential using AES-256-GCM, stores the result, and verifies the saved data. [Credential handling](../server/credentials.js) derives separate keys for provider access and invitation recovery.

To rotate a stored Gemini key, verify its replacement in the dashboard before revoking the old credential at the provider. To rotate the manager key or pepper, let interviews finish, update the deployment, reconnect the provider, and reissue invitations. Keep exported JSON private because it can contain code and interview responses.

## Validation and review

The brief generator checks the input signature and numeric rules before review. Check the business rules against the original notes, especially inclusive thresholds, rounding, and fees. If validation fails, inspect the reported case. Regenerating the project requires another approval.

**Test runs** links each execution to the preceding discussion, custom inputs, and file changes. A per-run diff excerpt can contain up to 5,000 characters. **Scope change** shows the code on either side of the new requirement. The reporting prompt includes up to 12 recent custom runs separately from the official results.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The hosted site asks for a key | Use an owner key or open a reviewer link. A public source repository does not grant access to a hosted workspace. |
| Generation stops at the provider check | Confirm the selected model is available to the account, check quota, and repeat **Test & save**. |
| Storage is unavailable on Vercel | Verify the private Blob connection for the environment being used, then redeploy. |
| Sharing is paused | Return to the same browser profile and resume sharing. The server deadline continues during interruptions. |
| No tab marker is detected | Select the interview tab itself. The local marker check is unavailable for whole-window and monitor shares. |
| An expired interview still appears active | Refresh the manager dashboard to finalize a session that was closed before its deadline. |
| The evaluation is missing | Review the saved evidence and choose **Retry analysis** once the provider is available. |

## Pilot limits

Tracebench is designed for a small hiring workspace. The dashboard reads individual assessment records. There is no scheduled retention or cleanup job. Before expanding to a larger deployment, plan for identity management, retention, rate limits, independent execution isolation, and scheduled expiry processing.
