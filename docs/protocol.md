# NoEcho v1

The fragment contains a case-sensitive ASCII secret of at least 24 symbols from
`0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+-`. Unprefixed
links always use v1. Reserve a distinct prefix outside this alphabet for future
versions. Use the exact ASCII bytes as HKDF input, SHA-256, empty salt, UTF-8
info strings from README and 32 output bytes per context. Encode the identifier,
12-byte random IV and ciphertext including the final 16-byte GCM tag as lowercase
hex. Encrypt UTF-8 without additional data. See the [fixture](../test/protocol.test.ts).

| Request | JSON body | 200 result |
| --- | --- | --- |
| GET /api/length | none | `{"length":24}` |
| POST /api/messages | `{version:1,length,id,iv,payload,ttl}` | `{"status":"created"}` |
| POST /api/status | `{id}` | `{status}` |
| POST /api/messages/consume | `{id}` | `{status:"delivered",version:1,iv,payload}` or terminal status |

POST requires application/json. TTL is an integer in seconds from the domain
allowlist. Status is available, consumed, expired or not_found. Status checks
never return ciphertext. Consume is final even when the response is lost.
409 collision or stale length permits a fresh attempt with a new secret and IV.
400 invalid, 403 forbidden, 404 unknown route, 413 too large, 415 wrong media,
429 throttled, 503 unavailable. Never replay ambiguous writes automatically.

SQLite uses a permanent hash registry and a separate attached registry replica
without payloads. Commit both under rollback journaling in a single transaction.
Validate agreement at startup, stop on divergence, provision explicitly and
restore only from a known current replica. Losing both independent histories
or rolling both back together is outside the local recovery guarantee.
