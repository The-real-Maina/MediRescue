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
