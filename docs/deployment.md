# Running and deploying Reclaim

## Requirements

Go 1.24+, Node 22+ with pnpm, Docker, and a checkout of [gnolang/gno](https://github.com/gnolang/gno) with
`gnodev`, `gno` and `gnokey` installed (`make install` in `gnovm` and `contribs/gnodev`). On Windows, run the chain
in WSL.

## Local stack

1. **Chain** (WSL/Linux). Loads every Reclaim package and realm:
   ```sh
   scripts/dev.sh -node-rpc-listener 0.0.0.0:26657
   ```
2. **Demo data** (optional). Alice posts, a moderator deletes her post and collects the refund, a call locks a
   surprise deposit, and Alice reclaims one post. Uses gnodev's public `test1` key:
   ```sh
   scripts/seed-local.sh
   ```
3. **Backend**: Postgres, tx-indexer, indexer and API. Point `RPC_URL` at the node as the containers see it. From
   Docker Desktop with the chain in WSL, use the WSL VM's IP (`hostname -I` in WSL); `host.docker.internal` does not
   reach WSL.
   ```sh
   RPC_URL=http://<wsl-ip>:26657 docker compose up -d --build
   RPC_URL=http://<wsl-ip>:26657 docker compose run --rm analyzer
   ```
   After restarting the chain, also reset the indexers: `docker compose down -v`.
4. **Website** at http://localhost:3000:
   ```sh
   cp apps/web/.env.example apps/web/.env.local
   pnpm install && pnpm --filter @reclaim/sdk build && pnpm --filter @reclaim/web dev
   ```
5. **Deposit Guard extension**: `pnpm --filter @reclaim/extension build`, then load
   `apps/extension/.output/chrome-mv3` unpacked in `chrome://extensions`. Set the RPC per chain id in its popup.

## Tests

```sh
go test ./...                                   # Go
cd realms && gno test ./p/... ./r/...           # Gno unit tests
GNO_REPO=~/gno scripts/run-integration.sh       # refund scenarios on a real gnoland node
pnpm --filter @reclaim/sdk test                 # SDK
pnpm --filter @reclaim/web test:e2e           # website (needs the local stack)
```

## Deploying the realms

Package paths must sit under a **namespace you control**: your own address (`gno.land/r/g1youraddress/...`) or a
registered username. On Onyx, usernames are registered at
[`r/sys/namereg/v0`](https://onyx.testnets.gno.land/r/sys/namereg/v0) and look like `nym-` + 5–13 letters + 3 digits.

This repository is set to `nym-deleo123`. To use another namespace:

```sh
scripts/set-namespace.sh <your-username-or-g1-address>
```

It rewrites every import, test, path constant, the SDK and web defaults, Docker and CI, and moves
`realms/{p,r}/<old>/reclaim` to the new namespace. Then deploy everything in dependency order (defaults target
Onyx; packages already on chain are skipped, so it is safe to re-run):

```sh
gnokey add <key-name> --recover   # once: import your wallet's seed phrase
scripts/deploy.sh <key-name>
```

Onyx runs in **inert** mode: a new package is parked until one of the chain's package approvers
(`vm:p:pkg_approvers`) enables it, and you cannot enable your own. The script submits packages in 4 rounds (each round only imports earlier
rounds) and stops after a round that isn't fully live yet; re-run it once that round is live to start the next. With
`ALL=1` it submits all four rounds at once without waiting, and prints the order approvers must enable them in.
Submitting doesn't need the dependencies to be live; enabling does. Don't resubmit a parked package: that replaces
it and restarts its approval. Check a package with `vm/qpkgmeta_json` (`live`, `inert` or `absent`).

When everything is live, it prints the follow-up calls: `index.Bootstrap` (makes that key the index admin and publisher) and
`RegisterWithReclaim` on the fair demos. Call `AddPublisher` on the index for the analyzer's key if it differs.
Then point the website (`NEXT_PUBLIC_RPC_URL`, `NEXT_PUBLIC_REGISTRY`, `NEXT_PUBLIC_CHAIN_ID`) and the services
(`RPC_URL`, `REGISTRY_PATH`, `INDEX_PATH`) at the network.

On a local gnodev at 100 ugnot per byte, the ten packages locked about 12.9 GNOT of storage deposit, plus the gas fee
per transaction (`GAS_FEE`, default 1 GNOT each).
