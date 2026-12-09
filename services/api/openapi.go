package main

const openAPI = `{
  "openapi": "3.1.0",
  "info": {
    "title": "Reclaim API",
    "version": "1.0.0",
    "description": "Storage-deposit visibility for Gno.land. Every number carries a provenance label: event-derived, owned-events, replay, estimated or chain-query."
  },
  "paths": {
    "/v1/stats": {"get": {"summary": "Chain-wide counters (team wallets excluded)"}},
    "/v1/address/{addr}": {"get": {"summary": "Deposits locked by an address, per realm, with status, timeline, permanent deposits and leaks",
      "parameters": [{"name": "addr", "in": "path", "required": true, "schema": {"type": "string", "pattern": "^g1"}}]}},
    "/v1/address/{addr}/reclaimable": {"get": {"summary": "Live reclaimable records per registered realm, read from the registry on-chain"}},
    "/v1/realm/{path}": {"get": {"summary": "Realm report card: terms, grade, findings, leakage, reconciliation"}},
    "/v1/index": {"get": {"summary": "Fair Realm Index leaderboard", "parameters": [{"name": "limit", "in": "query", "schema": {"type": "integer"}}]}},
    "/v1/badge/{path}.svg": {"get": {"summary": "Deposit-Fair badge (SVG)"}},
    "/v1/source/{path}": {"get": {"summary": "On-chain source file or directory listing (vm/qfile)"}},
    "/v1/alerts": {"post": {"summary": "Subscribe to alerts",
      "requestBody": {"content": {"application/json": {"schema": {"type": "object",
        "properties": {"address": {"type": "string"}, "channel": {"enum": ["telegram", "discord", "email", "webhook"]},
          "target": {"type": "string"}, "kinds": {"type": "array", "items": {"enum": ["foreign_release", "expiring", "terms_changed", "grade_dropped"]}}},
        "required": ["address", "channel", "target"]}}}}}},
    "/v1/alerts/{id}": {"delete": {"summary": "Unsubscribe and delete stored data"}}
  }
}`
