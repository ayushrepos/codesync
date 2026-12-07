# CodeSync

Real-time collaborative code/text editor synced over WebSockets on Cloudflare Workers + Durable Objects.

**Live:** https://coderepos.ayushrepos.workers.dev

## Features

- Real-time room sync over WebSockets (`/ws?room=<id>`)
- Per-room persistence with Durable Object storage
- Shareable room links
- Static frontend served by Cloudflare Workers Assets
- Auto-reconnect on disconnect/deploy

## Development

```bash
npm install
npm run preview
```

## Deploy

```bash
npm run deploy
```

This deploys the Worker, static assets, and Durable Object binding configured in `wrangler.jsonc`.
