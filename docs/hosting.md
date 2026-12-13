# Hosting Reclaim for free (gno.land mainnet)

| Piece | Where | Plan |
|---|---|---|
| Website | Vercel | Hobby (free) |
| API + indexer + analyzer, one container | Render web service | Free |
| Database | Render Postgres | Free (deleted after 30 days; see below) |
| Raw chain data | gno.land's public tx-indexer | Already running |
| Keep-awake ping | UptimeRobot | Free |

Render's free web service sleeps after 15 minutes without requests, and the indexer runs inside it, so
UptimeRobot pings the API every 5 minutes to keep it awake. One always-on service fits in Render's 750 free hours a
month.

## 1. Backend on Render

1. Sign in at [render.com](https://render.com) with GitHub.
2. **New → Blueprint**, pick the `reclaim` repository, and confirm. Render reads [`render.yaml`](../render.yaml) and
   creates `reclaim-api` (Docker, free) and `reclaim-db` (Postgres, free).
3. Wait for the first deploy (about 5 minutes). Open the service and copy its URL, e.g.
   `https://reclaim-api.onrender.com`.
4. Check it: `https://<your-api>/v1/healthz` shows `{"ok":"true"}`.

The first catch-up through mainnet's history takes about 10 hours (2,000 blocks per query, 25–60 seconds each when
tested, and mainnet has about 2.25 million blocks). Progress is saved in the database, so a restart carries on where it stopped. Until then, scans
only include the blocks indexed so far. The analyzer first runs 5 minutes after start, then every 6 hours, pausing
500 ms between realms.

**The free database is deleted 30 days after it's created.** If you need it longer, create a free database at
[neon.tech](https://neon.tech) and set the service's `DATABASE_URL` to its connection string (Environment tab).

## 2. Keep it awake with UptimeRobot

1. Sign in at [uptimerobot.com](https://uptimerobot.com).
2. **New monitor → HTTP(s)**. URL: `https://<your-api>/v1/healthz`. Interval: 5 minutes. Save.

## 3. Website on Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub.
2. **Add New → Project**, import the `reclaim` repository.
3. **Root Directory**: `apps/web`. Vercel picks up [`apps/web/vercel.json`](../apps/web/vercel.json) for the
   install and build commands.
4. **Environment Variables**:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | your Render URL, e.g. `https://reclaim-api.onrender.com` |
   | `NEXT_PUBLIC_RPC_URL` | `https://rpc.gno.land:443` |
   | `NEXT_PUBLIC_CHAIN_ID` | `gnoland-1` |
   | `NEXT_PUBLIC_REGISTRY` | `gno.land/r/nym-deleo123/reclaim/registry` |

5. **Deploy**. These are read at build time, so after changing one, redeploy.

## Onyx testnet instead

Use `RPC_URL=https://gno-onyx-rpc.bonynode.online:443` and
`TXINDEXER_URL=https://indexer.onyx.testnets.gno.land/graphql/query` on Render, and
`NEXT_PUBLIC_RPC_URL=https://gno-onyx-rpc.bonynode.online:443`, `NEXT_PUBLIC_CHAIN_ID=onyx-1` on Vercel. (The official
Onyx node, `https://rpc.onyx.testnets.gno.land`, was timing out when this was written.)
