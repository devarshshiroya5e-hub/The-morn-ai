# MornAI launch security configuration

## Backend environment variables

The Express API runs on Render at the URL configured by the frontend. Add the following variables to the **Render backend service only**:

| Variable | Value |
|---|---|
| `FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON_BASE64` | Base64-encoded JSON for a dedicated Firebase service account with the **Cloud Datastore User** role on project `themorn-ai` |
| `MORNAI_DAILY_TOKEN_LIMIT` | `30000` (default if omitted) |
| `MORNAI_DAILY_REQUEST_LIMIT` | `80` (default if omitted) |

The backend also accepts unencoded JSON in `FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON`, but the base64 variable is easier to paste into Render. Never prefix either service-account variable with `VITE_` and never put the JSON in the Git repository, Firebase Hosting, or browser code.

### Create a least-privilege service account

1. Open Google Cloud Console and select Firebase project `themorn-ai`.
2. Go to **IAM & Admin → Service Accounts** and create a dedicated account, for example `mornai-ai-quota`.
3. Grant it only the **Cloud Datastore User** role (`roles/datastore.user`) on this project. This account is used only for Firestore AI quota records.
4. Create a JSON key and download the file. Keep it private.
5. On Windows PowerShell, convert the downloaded JSON file to one base64 string:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\to\mornai-quota-service-account.json"))
```

6. In Render, open the MornAI API service → **Environment** and add `FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON_BASE64` with the generated value. Add the two quota limits above if you want them explicitly visible.
7. Save the environment and redeploy/restart the Render service.

Do not send the key in chat, add it to GitHub source, or put it in any variable whose name starts with `VITE_`.

## Enforced AI limits

- 30,000 estimated/recorded provider tokens per Firebase account per UTC day.
- 80 AI POST requests per account per UTC day.
- 20 AI POST requests per account per minute.
- At most 2 simultaneous AI requests per account and 12 simultaneous requests per server process.
- Existing IP rate limit: 40 AI requests per minute.
- Existing Website Studio limit: 2 source-generation requests per account every 4 minutes.
- A daily allowance resets at 00:00 UTC.

The server reserves a conservative amount before calling a provider. It uses provider usage metadata when available. If a provider attempt fails or usage metadata is missing, it charges the reserved amount instead of refunding an uncertain cost. Requests that never reach an AI provider are refunded. Limits are enforced by Firestore transactions, so simultaneous requests and server restarts cannot reset the per-account daily quota.

The in-memory simultaneous-request caps are per Render process. The daily token and daily request counters are persistent and shared through Firestore.

## Firestore security

The `aiUsage/{uid}` collection is explicitly denied to Firebase client SDK reads and writes. The backend accesses it using the dedicated service account. The service account bypasses Firestore Security Rules, so keep its IAM role and private key restricted.

Deploy the updated `firestore.rules` from the repository with the normal Firebase deployment workflow.

## Frontend configuration and secrets

The following are public browser configuration and are expected to appear in frontend assets:
- Firebase Web API key and Firebase web-app configuration. Firebase Web API keys identify a project; they are not server credentials.
- Supabase project URL and Supabase publishable key.
- The MornAI Render API base URL.

The following must remain server-only:
- `GROQ_API_KEY`
- `OPENROUTER_API_KEY` and model-specific OpenRouter keys
- `GEMINI_API_KEY`
- `FIREBASE_QUOTA_SERVICE_ACCOUNT_JSON_BASE64` / service-account private key

The build now scans `dist/assets` and fails if it finds server-only key names, known provider-secret formats, or a private-key block. `.env*` files are excluded from Git except `.env.example`.

## Known launch limitations

This change adds strong account-level AI cost controls, not a complete anti-abuse or DDoS platform. Attackers can still create multiple accounts or distribute traffic across IPs. Before running paid AI models at scale, also configure provider spending alerts and hard spend limits, monitor Render resource usage, and consider Firebase App Check or an edge WAF. The server's per-process concurrency cap is not a distributed lock across multiple Render instances.