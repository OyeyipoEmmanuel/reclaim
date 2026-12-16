-- Reclaim indexer schema (Postgres 15+).
-- Every derived number keeps the height it was computed at so the UI can say "as of block N".

CREATE TABLE IF NOT EXISTS checkpoint (
    id          TEXT PRIMARY KEY,           -- e.g. 'blocks'
    height      BIGINT NOT NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tx (
    hash        TEXT PRIMARY KEY,
    height      BIGINT NOT NULL,
    idx         INT NOT NULL,
    signer      TEXT NOT NULL,              -- first signer (fee payer, deposit payer)
    success     BOOLEAN NOT NULL,
    gas_used    BIGINT,
    msg_types   TEXT[] NOT NULL DEFAULT '{}',
    block_time  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS tx_signer_idx ON tx (signer);
CREATE INDEX IF NOT EXISTS tx_height_idx ON tx (height);

-- One row per storage-deposit event the chain emitted (event mode, §6.1).
-- fee_delta is signed: positive = locked from signer, negative = refunded to signer
-- (or to the fee collector on restricted-denom networks; see refund_to).
CREATE TABLE IF NOT EXISTS deposit_event (
    tx_hash      TEXT NOT NULL REFERENCES tx(hash) ON DELETE CASCADE,
    ev_idx       INT NOT NULL,
    height       BIGINT NOT NULL,
    signer       TEXT NOT NULL,
    realm        TEXT NOT NULL,
    bytes_delta  BIGINT NOT NULL,
    fee_delta    BIGINT NOT NULL,           -- ugnot
    refund_to    TEXT,                      -- NULL = signer
    PRIMARY KEY (tx_hash, ev_idx)
);
CREATE INDEX IF NOT EXISTS deposit_event_signer_realm ON deposit_event (signer, realm);
CREATE INDEX IF NOT EXISTS deposit_event_realm ON deposit_event (realm, height);
-- Events still waiting for creditEnabled to say who paid.
CREATE INDEX IF NOT EXISTS deposit_event_unsigned ON deposit_event (tx_hash) WHERE signer = '';

-- Realm totals sampled from vm/qstorage, used for reconciliation.
CREATE TABLE IF NOT EXISTS realm_totals (
    realm          TEXT NOT NULL,
    height         BIGINT NOT NULL,
    storage_bytes  BIGINT NOT NULL,
    deposit        BIGINT NOT NULL,         -- ugnot
    PRIMARY KEY (realm, height)
);

-- Chain params by height (storage price, restricted denoms, default deposit).
CREATE TABLE IF NOT EXISTS param_history (
    key     TEXT NOT NULL,
    height  BIGINT NOT NULL,
    value   TEXT NOT NULL,
    PRIMARY KEY (key, height)
);

-- Package deployments (permanent deposits + re-upload leak detection).
CREATE TABLE IF NOT EXISTS package_deploy (
    tx_hash     TEXT NOT NULL REFERENCES tx(hash) ON DELETE CASCADE,
    pkg_path    TEXT NOT NULL,
    creator     TEXT NOT NULL,
    height      BIGINT NOT NULL,
    code_bytes  BIGINT NOT NULL,
    fee_delta   BIGINT NOT NULL,
    PRIMARY KEY (tx_hash, pkg_path)
);
CREATE INDEX IF NOT EXISTS package_deploy_creator ON package_deploy (creator);
CREATE INDEX IF NOT EXISTS package_deploy_path ON package_deploy (pkg_path, height);

-- Path A: records written through p/reclaim/owned (exact attribution).
CREATE TABLE IF NOT EXISTS owned_record (
    realm        TEXT NOT NULL,
    record_id    TEXT NOT NULL,
    owner        TEXT NOT NULL,
    est_bytes    BIGINT NOT NULL,
    terms_ver    INT NOT NULL DEFAULT 1,
    created_tx   TEXT NOT NULL,
    created_at   BIGINT NOT NULL,           -- height
    expires_at   BIGINT,                    -- unix seconds, NULL = never
    hidden       BOOLEAN NOT NULL DEFAULT false,
    evicted      BOOLEAN NOT NULL DEFAULT false,
    released_tx  TEXT,
    released_by  TEXT,
    status       TEXT NOT NULL DEFAULT 'live',   -- live | hidden | evicted | released | swept
    PRIMARY KEY (realm, record_id)
);
CREATE INDEX IF NOT EXISTS owned_record_owner ON owned_record (owner, status);

-- Path B: object-level attribution from the instrumented replay node.
CREATE TABLE IF NOT EXISTS attribution (
    object_id   TEXT NOT NULL,
    realm       TEXT NOT NULL,
    created_tx  TEXT NOT NULL,
    creator     TEXT NOT NULL,
    size        BIGINT NOT NULL,
    freed_tx    TEXT,
    freer       TEXT,
    method      TEXT NOT NULL DEFAULT 'replay',   -- replay | probabilistic
    confidence  REAL NOT NULL DEFAULT 1.0,
    PRIMARY KEY (object_id, created_tx)
);
CREATE INDEX IF NOT EXISTS attribution_realm ON attribution (realm);

-- Registry state mirrored from r/reclaim/registry events.
CREATE TABLE IF NOT EXISTS registered_realm (
    realm        TEXT PRIMARY KEY,
    name         TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    terms_json   JSONB NOT NULL,
    terms_ver    INT NOT NULL,
    registered_h BIGINT NOT NULL,
    updated_h    BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS reclaim_action (
    tx_hash   TEXT NOT NULL,
    ev_idx    INT NOT NULL,
    height    BIGINT NOT NULL,
    usr       TEXT NOT NULL,
    realm     TEXT NOT NULL,
    records   INT NOT NULL,
    est_bytes BIGINT NOT NULL,
    PRIMARY KEY (tx_hash, ev_idx)
);

CREATE TABLE IF NOT EXISTS analyzer_finding (
    realm       TEXT NOT NULL,
    run_id      TEXT NOT NULL,
    rule        TEXT NOT NULL,
    severity    TEXT NOT NULL,
    file        TEXT NOT NULL,
    line        INT NOT NULL,
    func_name   TEXT,
    message     TEXT NOT NULL,
    confidence  REAL NOT NULL,
    PRIMARY KEY (realm, run_id, rule, file, line)
);

CREATE TABLE IF NOT EXISTS grade_snapshot (
    run_id      TEXT NOT NULL,
    realm       TEXT NOT NULL,
    height      BIGINT NOT NULL,
    grade       TEXT NOT NULL,
    score       REAL NOT NULL,
    confidence  REAL NOT NULL,
    report_hash TEXT NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (run_id, realm)
);

CREATE TABLE IF NOT EXISTS alert_subscription (
    id          TEXT PRIMARY KEY,
    address     TEXT NOT NULL,
    channel     TEXT NOT NULL,             -- telegram | discord | email | webhook
    target      TEXT NOT NULL,             -- chat id, webhook url, email
    kinds       TEXT[] NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_height BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS alert_subscription_addr ON alert_subscription (address);

-- Excluded addresses (team wallets) for public metrics.
CREATE TABLE IF NOT EXISTS excluded_address (
    address TEXT PRIMARY KEY,
    reason  TEXT NOT NULL DEFAULT 'team'
);

-- Net deposit position per (signer, realm), event-derived.
CREATE MATERIALIZED VIEW IF NOT EXISTS address_realm_balance AS
SELECT de.signer,
       de.realm,
       SUM(de.fee_delta)   AS net_locked,
       SUM(de.bytes_delta) AS net_bytes,
       MIN(de.height)      AS first_height,
       MAX(de.height)      AS last_height,
       COUNT(*)            AS events
FROM deposit_event de
GROUP BY de.signer, de.realm;
CREATE UNIQUE INDEX IF NOT EXISTS address_realm_balance_pk ON address_realm_balance (signer, realm);

-- Event-level leakage signal: refunds collected by an address that never paid that much into the realm.
-- "Exact" leakage needs owned_record (Path A) or attribution (Path B); this view is labelled event-derived.
CREATE MATERIALIZED VIEW IF NOT EXISTS realm_leakage AS
WITH per AS (
    SELECT realm, signer,
           SUM(CASE WHEN fee_delta > 0 THEN fee_delta ELSE 0 END)  AS paid,
           SUM(CASE WHEN fee_delta < 0 THEN -fee_delta ELSE 0 END) AS refunded
    FROM deposit_event GROUP BY realm, signer
)
SELECT realm,
       SUM(paid)                                         AS total_paid,
       SUM(refunded)                                     AS total_refunded,
       SUM(GREATEST(refunded - paid, 0))                 AS refunded_beyond_own_payments,
       COUNT(*) FILTER (WHERE refunded > paid)           AS net_collectors,
       COUNT(*) FILTER (WHERE paid > 0)                  AS depositors
FROM per GROUP BY realm;
CREATE UNIQUE INDEX IF NOT EXISTS realm_leakage_pk ON realm_leakage (realm);
