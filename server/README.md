# Settlement configuration

The settlement endpoints read these optional environment variables:

```env
SETTLEMENT_FEE_PERCENT=5
SETTLEMENT_MIN_PAYOUT=0
SETTLEMENT_SECRET=replace-with-a-long-random-secret
```

- `SETTLEMENT_FEE_PERCENT` is the platform fee percentage. It defaults to `5`
  and must be between `0` and `100`.
- `SETTLEMENT_MIN_PAYOUT` is the minimum hospital payout in KSh. It defaults
  to `0`. Payments for a hospital remain unsettled until its payout reaches
  this amount.
- `SETTLEMENT_SECRET` is required for the scheduler endpoint. Keep it private;
  do not put it in frontend environment variables. The endpoint returns
  `503` until this value is configured.

The app also checks for a settlement older than 24 hours when it starts and
runs one catch-up settlement if needed. This is a fallback, not a daily
scheduler: Render's free service can sleep, so configure an external scheduler
to call the API every day.

## Daily external schedule

Use a service such as [cron-job.org](https://cron-job.org/):

1. Create a daily job for `https://YOUR-RENDER-SERVICE.onrender.com/api/settlement/run`.
2. Set the request method to `POST`.
3. Add the header `x-settlement-key` with the exact value of
   `SETTLEMENT_SECRET`.
4. No request body is needed.

Alternatively, a GitHub Actions workflow can call it daily. Store the service
URL and secret as repository Actions secrets named `SETTLEMENT_URL` and
`SETTLEMENT_SECRET`, then use:

```yaml
name: Daily settlement

on:
  schedule:
    - cron: '5 0 * * *'
  workflow_dispatch:

jobs:
  settle:
    runs-on: ubuntu-latest
    steps:
      - name: Run settlement
        env:
          SETTLEMENT_URL: ${{ secrets.SETTLEMENT_URL }}
          SETTLEMENT_SECRET: ${{ secrets.SETTLEMENT_SECRET }}
        run: |
          curl --fail-with-body --retry 5 --retry-delay 30 --retry-all-errors \
            --request POST "$SETTLEMENT_URL/api/settlement/run" \
            --header "x-settlement-key: $SETTLEMENT_SECRET"
```

GitHub schedule times are in UTC and can be delayed. The endpoint is safe to
retry: it selects only completed payments whose `settled` flag is still `0`.
The Super Admin dashboard uses the separate JWT-protected
`POST /api/settlement/run-now` endpoint; the scheduler secret is never sent to
the browser.

## Flexible authentication

The patient and staff login flow now sends a six-digit one-time code after a
valid password. The API issues a JWT only after `POST /api/auth/verify-otp`.
Patient registration accepts an email address, a phone number, or both. Google
sign-in is patient-facing and can only sign in to already-provisioned staff
and admin accounts.

### Configure the server

Set these variables in the server's environment (Render for production):

```env
RESEND_API_KEY=re_...
EMAIL_FROM=MediRescue <login@your-verified-domain.example>
OTP_HASH_SECRET=use-a-random-secret-at-least-32-characters-long
GOOGLE_WEB_CLIENT_ID=...
GOOGLE_ANDROID_CLIENT_ID=...
GOOGLE_IOS_CLIENT_ID=...
```

`EMAIL_FROM` must use a sender domain verified with Resend; a personal Gmail
address cannot be used as the sender. Keep the Resend key, OTP hash secret,
SMS credentials, and existing `JWT_SECRET` server-side. Google OAuth client
IDs are public identifiers and are also configured in the website and mobile
builds. Create web, Android, and iOS clients in Google Cloud; use the app
identifiers from `mobile/app.json` and the signing SHA-1 for Android.

For inbox placement, publish the SPF and DKIM records Resend provides and a
DMARC policy for the sender domain. Use the same verified domain in `EMAIL_FROM`.

Phone-only patient login uses Africa's Talking SMS. Sandbox remains the
default; production requires the live account values and an approved sender:

```env
AT_ENV=production
AT_USERNAME=your-live-username
AT_API_KEY=...
AT_SENDER_ID=your-approved-sender
```

SMS delivery has provider charges and sender approval requirements. If those
values are absent, email-based authentication still runs and SMS attempts
return an explicit configuration error rather than preventing server startup.

### Apply the database migration

Back up the TiDB database first, then run this once from the server directory:

```powershell
npm run migrate:flexible-auth
```

The script adds nullable patient identity fields and the OTP challenge tables.
It checks for duplicate patient emails and equivalent Kenyan phone numbers
before adding unique indexes, and stops if manual cleanup is needed. It is
idempotent; do not run it automatically at every server startup.

### Client configuration

For the Vite website, set `VITE_API_URL=https://medirescue.onrender.com/api`
and `VITE_GOOGLE_WEB_CLIENT_ID` in the Vercel project environment. The website
also falls back to this production API URL when `VITE_API_URL` is unset or
incorrectly points at localhost. Register `http://localhost:5173` plus the
production Vercel origin as authorized Google JavaScript origins. In `mobile/.env`, set
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`,
`EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, and
`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`. Rebuild the Expo development build after
adding native OAuth configuration; Google sign-in is not supported in Expo Go.
Set the API's `CLIENT_ORIGIN` to the deployed Vercel origin as well.

The API uses Resend's HTTPS API, so it does not depend on outbound SMTP ports.
Email OTPs expire in 10 minutes, are HMAC-hashed in the database, allow five
incorrect attempts, and enforce a 60-second resend cooldown and three-request
limit per ten minutes. Phone-only patients receive the code by SMS. Google or
email-only patients are prompted for a call-back phone before an ambulance
request; that phone is saved to their patient profile without requiring SMS
verification.
