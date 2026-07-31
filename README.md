# codex-quota-monitor

Dockerized quota monitoring backend for Codex usage, plus a local agent that pushes usage events on an interval.

## What Is Included

- `server/`: Fastify API written in TypeScript
- `agent/`: local TypeScript usage pusher
- `docker-compose.yml`: server and Caddy reverse proxy
- `Caddyfile`: example reverse proxy config
- SQLite storage in `./data`

## API

- `GET /api/health`: public health check
- `POST /api/usage/push`: upload usage events, requires `SERVER_UPLOAD_TOKEN`
- `GET /api/quota`: read quota state, requires `WATCH_READ_TOKEN`
- `POST /api/settings`: update quota settings, requires `SERVER_UPLOAD_TOKEN`

Tokens are only accepted through `Authorization: Bearer ...` headers and are never returned in API responses.

## Environment Variables

Copy the example file and choose long random tokens:

```bash
cp .env.example .env
```

Required for Docker:

```env
SERVER_UPLOAD_TOKEN=replace-with-a-long-random-upload-token
WATCH_READ_TOKEN=replace-with-a-long-random-read-token
```

Server variables:

```env
DATABASE_PATH=/data/quota.sqlite
PORT=3000
HOST=0.0.0.0
SERVER_UPLOAD_TOKEN=...
WATCH_READ_TOKEN=...
```

## Run With Docker Compose

```bash
docker compose up --build -d
```

SQLite data is persisted in `./data/quota.sqlite`.

For a real deployment, edit `Caddyfile` and replace `quota.example.com` with your domain. Then point DNS at the host and run Docker Compose. Caddy will handle HTTPS certificates automatically for public domains.

## Local Server Development

```bash
cd server
npm install
SERVER_UPLOAD_TOKEN=dev-upload WATCH_READ_TOKEN=dev-read DATABASE_PATH=../data/quota.sqlite npm run dev
```

On Windows PowerShell:

```powershell
cd server
npm install
$env:SERVER_UPLOAD_TOKEN="dev-upload"
$env:WATCH_READ_TOKEN="dev-read"
$env:DATABASE_PATH="../data/quota.sqlite"
npm run dev
```

## Agent Setup

Create a local config from the example:

```bash
cp agent/config.example.json agent/config.json
```

Edit `agent/config.json`:

```json
{
  "server_url": "http://localhost:3000",
  "upload_token": "dev-upload",
  "interval_seconds": 60,
  "mock": {
    "enabled": true,
    "min_amount": 1,
    "max_amount": 4,
    "model": "codex"
  }
}
```

Run the agent:

```bash
cd agent
npm install
npm run dev
```

The first version generates mock events. It stores local retry and dedupe state in `agent/state.json`.

## Curl Examples

Health:

```bash
curl http://localhost:3000/api/health
```

Push usage:

```bash
curl -X POST http://localhost:3000/api/usage/push \
  -H "Authorization: Bearer dev-upload" \
  -H "Content-Type: application/json" \
  -d '{
    "events": [
      {
        "event_id": "example-usage-0001",
        "timestamp": "2026-07-03T12:00:00.000Z",
        "amount": 3,
        "model": "codex",
        "metadata": { "source": "manual-test" }
      }
    ]
  }'
```

Read quota:

```bash
curl http://localhost:3000/api/quota \
  -H "Authorization: Bearer dev-read"
```

Update settings:

```bash
curl -X POST http://localhost:3000/api/settings \
  -H "Authorization: Bearer dev-upload" \
  -H "Content-Type: application/json" \
  -d '{
    "five_hour_limit": 100,
    "weekly_limit": 1000,
    "subscription_ends_at": "2026-12-31T23:59:59.000Z",
    "low_quota_threshold": 0.15,
    "expiry_reminder_days": 7
  }'
```

Invalid or missing bearer tokens return `401`.

## Quota Calculations

- `five_hour.used`: sum of event `amount` values from the last 5 hours
- `five_hour.remaining`: configured limit minus used, floored at zero
- `five_hour.reset_at`: oldest event in the active 5-hour window plus 5 hours
- `weekly.used`: sum of event `amount` values from Monday 00:00 in `Europe/London`
- `weekly.remaining`: configured limit minus used, floored at zero
- `weekly.reset_at`: next Monday 00:00 in `Europe/London`
- `subscription.days_left`: whole days left until `subscription_ends_at`
- `warnings`: booleans for low five-hour quota, low weekly quota, and subscription expiry reminder
- `alerts`: human-readable active alert entries

## Payload Limits

The server caps request bodies at 256 KiB and accepts at most 100 usage events per push. Each `event_id` is unique, so repeated uploads are deduplicated safely.
