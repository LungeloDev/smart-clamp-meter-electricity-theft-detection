# GridWatch municipal pilot — start here

This pack contains the updated Angular frontend, Firebase backend, 150-household sample dataset, incident workflow, administration, email outbox, OpenAI integration and automated tests.

## Quick local acceptance preview

Prerequisites: Node.js 24.15 or newer in the Node 24 series, npm, and Java 21 (required by Firebase's Firestore emulator).

From this folder:

```bash
npm install
npm install --prefix functions
npm run local
```

Open **http://127.0.0.1:4200**.

| Local account | Email | Password |
| --- | --- | --- |
| Administrator | admin@gridwatch.local | GridWatchLocal!2026 |
| Technician | technician@gridwatch.local | GridWatchLocal!2026 |

These credentials only exist in the isolated **demo-gridwatch** emulators. They do not create accounts in your live Firebase project. The preview seeds exactly 150 households, 192 quarter-hour network snapshots and 28,800 household readings. The emulator's state resets on restart.

No Google login, billing credentials, Gmail password or OpenAI key is required for this preview. OpenAI is explicitly shown as **not configured**; threshold detection remains real backend logic. Emails are captured as **emulator_only**, never sent to Gmail. Administrators can expand **Preview local email** in the email queue and copy invitation setup links.

Stop with Ctrl+C. The preview uses ports 4200, 5001, 8080 and 9099; stop existing dev servers on those ports first. The first run may download the Firebase emulator JAR.

The local gateway verifies Firebase Auth emulator tokens and invokes the same callable backend handler used by the deployed Cloud Function. Cloud scheduling and actual SMTP delivery require deployment; the preview does not pretend these have happened.

## Suggested acceptance test

1. Open the public landing page. It contains no live simulation or simulation controls.
2. Sign in as the local administrator. Check all 150 households and the three 50-household checkpoints.
3. Inspect meter history. A missing reading displays as unavailable, not zero.
4. Open Administration. Invite a colleague and inspect the captured local invitation email.
5. Open Investigations. Assign an incident to Local technician.
6. Sign out and sign in as the local technician. Only assigned incidents are visible. Add notes and move an investigation to review. Administration and confirmation actions are denied.
7. Return as administrator, record a review outcome and print the investigation report.
8. Filter Reports by date, status, severity or technician. Export CSV or print.
9. Select **Refresh readings & analyse** twice, including from Households or AI analysis. Each sample refresh changes the saved readings and run revision, even within the same 15-minute window. Check that the household history, dashboard balances and AI findings refer to that revision. Ongoing conditions do not generate duplicate notification emails. Unchanged measured datasets retain their normal monitoring cache.

## Production Firebase configuration

Target project: **electricity-theft-detect-4a90b**.
Frontend URL: **https://electricity-theft-detection.netlify.app**.
Functions region: **europe-west1**.
First administrator: **Ralph**, **lungelompanza.dev@gmail.com**.

1. Enable Firebase Authentication **Email/Password** and create a Cloud Firestore database in production mode.
2. Enable Blaze billing for Cloud Functions and scheduling.
3. In Authentication → Settings → Authorized domains, add **electricity-theft-detection.netlify.app** and **localhost** if needed for production-backend development.
4. Enable Identity Platform so end-user signup/deletion can be restricted. The restriction script below disables those client actions while retaining Admin SDK account provisioning. Firestore and the backend also independently deny unprovisioned accounts.
5. Check `functions/.env.electricity-theft-detect-4a90b`. `SMTP_USER` must be a Gmail address you control; the From address is that same account. Its current default is the first administrator's Gmail address. Change it if using another authorised sender.
6. Enable 2-Step Verification on the Gmail sender and create a Gmail **app password**. Do not use the ordinary Gmail account password.

Install dependencies as above, then:

```bash
npx --prefix functions firebase login
npx --prefix functions firebase use electricity-theft-detect-4a90b
npx --prefix functions firebase functions:secrets:set OPENAI_API_KEY
npx --prefix functions firebase functions:secrets:set SMTP_PASSWORD
npx --prefix functions firebase deploy --only firestore
```

The secret commands prompt privately. Never commit these keys, put them in Angular configuration, or paste them into chat.

For the trusted one-time scripts, obtain an appropriate Firebase Admin service-account JSON from your project, store it **outside this repository**, and set its local path. The service account must be allowed to manage Firebase Authentication and Firestore; the signup restriction also needs Identity Platform configuration permissions.

```bash
export GOOGLE_APPLICATION_CREDENTIALS="/absolute/private/path/service-account.json"
export GCLOUD_PROJECT="electricity-theft-detect-4a90b"
node functions/scripts/restrict-signup.mjs electricity-theft-detect-4a90b
npm run bootstrap --prefix functions -- electricity-theft-detect-4a90b
npm run seed --prefix functions -- electricity-theft-detect-4a90b
npx --prefix functions firebase deploy --only functions
```

The bootstrap prints a private password-setup link for Ralph. Open it in your own browser, set a password, then sign in. The script refuses to claim a different existing administrator's workspace. The public application has no registration form, and the project restriction blocks client-side signup APIs.

If the signup restriction fails, enable Identity Platform/check permissions and run it again before approving live access. Never weaken Firestore rules to resolve a login or setup error.

## Frontend deployment

```bash
npm run build
```

Commit the source and updated lockfiles to your existing repository and redeploy Netlify. The included `netlify.toml` specifies Node 24, `npm run build`, and `dist/smartClampMeter/browser` with an Angular route fallback.

The normal `npm start` / production build connects to the live Firebase project. Only `npm run local` uses the isolated local environment. Angular's production configuration retains `emulators: false`.

## Live checks still required

- Complete Ralph's password setup and verify login on the Netlify URL.
- Invite a real technician and check that the message arrives in their inbox.
- Gmail's **accepted** queue status means SMTP acceptance, not confirmed inbox delivery. **unknown** means acceptance could not be established: investigate before manually resending. Confirmed rejection failures retry up to five times; administrators may queue a new retry.
- Run monitoring with your real OpenAI key and verify `aiStatus: complete` plus valid evidence references. API failures remain visible and do not erase threshold detections.
- Check the deployed `monitorNetwork` Cloud Scheduler job. It runs at 00:00, 06:00, 12:00 and 18:00 Africa/Johannesburg time. Email retries have their own ten-minute job. Both must run without any browser being open.
- Verify one complete administrator → assignment → technician findings → administrator review → report workflow.

## Data interpretation

The stored pilot source is **sample**, never measured telemetry. Initial seeding remains idempotent. Each manual **Refresh readings & analyse** request and scheduled six-hour sample run generates a new randomised revision, atomically saves all 150 current meter records, 150 histories and 192 quarter-hour network intervals, then performs threshold detection and AI review on that exact revision. Asset IDs, household locations and investigation decisions are retained. Current sample readings are complete, with historical telemetry gaps retained for data-quality exercises. Physical meter ingestion remains a separate deployment task; monitoring a measured dataset never regenerates its readings.

The shared refresh control is available on every page to administrators. Dashboard, network, household details, histories, alerts, reports and the AI page all read saved Firebase records. The AI page shows the backend's validated findings rather than a separate simulator summary. Chat reads the same saved records; a new dataset revision resets its server-side conversational context. Historical interval evidence uses versioned IDs, so a refresh cannot overwrite evidence referenced by an earlier report. Sample revisions bypass the old monitoring cache; unchanged measured datasets retain normal caching.

**Deploy both backend and frontend for this change.** Deploy the updated `api` callable and `monitorNetwork` scheduled function to the existing Firebase project, then publish the Angular build through Netlify. A frontend-only deployment cannot refresh Firebase measurements. After deployment, sign in as an administrator and select **Refresh readings & analyse** from any page. The saved result should show source `sample`, fresh data and coverage of 150 households; an OpenAI configuration/provider error is displayed separately if AI review cannot complete.

From the updated checkout, with dependencies installed and the existing project secrets configured:

```bash
npx --prefix functions firebase login
npx --prefix functions firebase deploy --only functions:gridwatch:api,functions:gridwatch:monitorNetwork --project electricity-theft-detect-4a90b
```

Merge/publish the matching frontend changes through the existing Netlify deployment after the backend deployment succeeds. Firestore rules do not need changing for this update.

Spikes and telemetry failures are not labelled confirmed theft. Only administrators can confirm suspected/reporting-discrepancy cases after investigation and a recorded human review. Technicians can investigate assigned incidents and submit findings for review.

AI receives measurement summaries for the inventory, calculated candidates, checkpoint balances and open-incident context (up to 20 recent history notes per open incident). Its structured choices must reference real supplied candidates/evidence. Numerical metrics are calculated by the backend. No hidden generator ground truth or API credentials are supplied to the model. AI responses are requested with `store: false`.

## Verification commands

```bash
npm run verify
npx --prefix functions firebase emulators:exec --only firestore --project demo-gridwatch "npm run test:rules --prefix functions"
npx --prefix functions firebase emulators:exec --only auth,firestore --project demo-gridwatch "GCLOUD_PROJECT=demo-gridwatch APP_URL=http://localhost:4200 SMTP_USER=admin@example.test npm run test:integration --prefix functions"
npm run test:local
```

`test:local` starts and stops its own emulator preview; stop `npm run local` before running it. The integration-test command shown uses macOS/Linux environment syntax. Tests deliberately refuse live-project integration execution.

The operational routes now share the `pages/operations` component, while retaining the project's existing sidebar styling, metric-card component and shared page styles. Original simulation components are no longer routed into the operational application.
