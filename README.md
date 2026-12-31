# NoEcho

NoEcho lets you share a text message that the recipient can open once. The browser encrypts the message before sending it to the server. See [Protocol v1](docs/protocol.md) for data formats and API routes.

## Local setup

Use Node.js 26 through NVM. The server uses only built-in Node.js modules at runtime. Browser tests require OpenSSL and Playwright's Chromium.

From the project root, install the development tools, build the client and run the checks.

```sh
nvm use 26
npm ci --include=dev
npm run check
npm run build
npx playwright install chromium --only-shell
npm run browser
npm audit --include=dev
```

For a new installation, create a private data directory and prepare a certificate for the server's hostname. The following example generates a self-signed certificate for isolated testing on localhost. Preserve any existing keys.

```sh
umask 077
mkdir -p data
test -e data/key.pem || openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 \
  -nodes -days 90 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1' \
  -keyout data/key.pem -out data/cert.pem
npm start -- init
npm start
```

Run `init` only once, when setting up a new installation. The server listens on `https://127.0.0.1:3001` by default. For LAN access, set `HOST` to a local address or a comma-separated list of addresses and configure `PORT`, `TLS_KEY` and `TLS_CERT`. The default key and certificate paths are `data/key.pem` and `data/cert.pem`.

Browsers may warn about a self-signed development certificate. Before sharing real secrets, verify that the browser trusts the server's HTTPS certificate.

## Operations and recovery

### Running the service

Run a single server instance. Send SIGTERM or SIGINT to finish pending requests and close SQLite. Restart with `npm start`.

Each process allows 120 API requests per address per minute and tracks up to 4,096 addresses per window in memory. SQLite limits the primary database to 131,072 pages and the replica to 65,536 pages. Monitor disk usage and leave space for journals. Increase capacity as needed while preserving the full link history.

### Registry storage

The primary database (`DB`) defaults to `data/main.sqlite`. The synchronous registry replica (`REPLICA`) defaults to `data/history.sqlite` and contains only hashes, states and counters. SQLite updates both databases in a single transaction using DELETE journal mode. Do not switch either database to WAL.

Two files on one disk cannot protect against disk loss or a simultaneous rollback. Use a separate, reliable storage device for the replica to protect it independently. Exclude the primary database, its journals and the TLS key from registry backups.

### Recovering the registry

Startup stops if either file is missing or the registries disagree. Stop writes, preserve the original files and identify the complete registry. If you cannot establish an unbroken history, keep link creation disabled at the original address.

Losing the primary database means losing the message contents. Recovery requires a verified, current replica.

1. Wait until all outstanding messages have expired, up to 30 days after the last possible link creation.
2. Make a separate working copy of the current replica. Set `REPLICA` to that copy and `DB` to a new file path that does not yet exist.
3. Run `npm start -- restore`. This marks all remaining active entries as expired in both files.
4. Verify the result and start the server with the same paths.

Never use `init` for recovery. Running it with two new paths starts an empty history.

### Release checks

Repeat the setup checks before each release. The browser test runs the built client in Chromium against a temporary HTTPS server. Separately verify mobile Safari, link delivery through real messaging apps and certificate trust on the target devices.

## Security contracts

### Link format and entropy

Links take the form `https://noecho.example/#<secret>`. Anyone with the full link can retrieve and decrypt the message while it is available. Share it only with the intended recipient. NoEcho does not verify the recipient's identity or require a second password.

- The browser uses `crypto.getRandomValues()` to select each character independently and uniformly from the case-sensitive alphabet `0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ+-`.
- Links start with 24 random characters. Each contributes 6 bits of entropy, giving 144 bits and `64^24 = 2^144` possible secrets. Neither HKDF nor the AES key length increases the original secret's entropy.
- The entire secret resides in the [URL fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment). The browser omits the fragment from the page request. The client reads it without the leading `#`, validates the alphabet and length, then removes it from the address bar using `history.replaceState()`. The client keeps the secret only in the tab's memory. Treat `+` literally because [URLSearchParams](https://developer.mozilla.org/en-US/docs/Web/API/URLSearchParams#preserving_plus_signs) can convert it to a space.
- Keep the full link out of API requests, logs, analytics and persistent application storage. Removing the fragment from the address bar leaves copies in other apps untouched.

### Encryption and key separation

The client uses the Web Crypto API and [HKDF-SHA-256](https://www.rfc-editor.org/rfc/rfc5869.html) to derive two values from the same secret with distinct `info` parameters.

| Purpose | HKDF context |
| --- | --- |
| API identifier | `noecho:v1:identifier` |
| 256-bit encryption key | `noecho:v1:encryption` |

The browser encrypts the text with AES-256-GCM and generates a fresh random [96-bit IV](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) for each encryption. Never reuse an IV with the same key. The client verifies the 128-bit authentication tag before displaying any plaintext.

The server receives the identifier, ciphertext with its tag, IV and protocol metadata. It stores a SHA-256 hash of the identifier. The plaintext, link secret and decryption key stay in the browser. Database access alone does not reveal the plaintext. This protection assumes a trusted browser running unmodified client code. An attacker who replaces the JavaScript served to the browser can capture the secret. Obfuscation cannot prevent that.

### Permanent uniqueness and link length

1. The server tracks the current length `L` and the number of links successfully issued at each length `N(L)`. Initially, `L = 24`. The browser fetches the current length before generating a link.
2. A permanent SQLite registry keyed by `SHA-256(identifier)` covers every link ever issued, including consumed and expired links. A single transaction reserves the hash, stores the message and updates the counters. The client shares the link only after the transaction commits.
3. On a hash collision, the server returns `409 Conflict` and preserves the existing record. The client generates a fresh secret and IV and encrypts the text again. After three total creation attempts, the client reports an error. It never searches exhaustively for an unused combination.
4. Once `100 × N(L) >= 64^L`, the server increases the length by one character in the same transaction. The next link uses 25 characters, then 26 at the next threshold, and so on. Only successful creations at that length count. Consumption and expiration never decrement the counters. Use exact integer arithmetic throughout.
5. The length never decreases. A client with a stale length must fetch the current value before retrying. Existing links retain their original format and remain valid until consumption or expiration. Format and algorithm changes must preserve the prohibition on secret reuse.

Permanent uniqueness requires an unbroken registry history. Back up permanent records, counters and the current length. Exclude message contents. If the registry is lost or rolled back, suspend link creation until the full history is restored. A stale backup alone cannot provide this guarantee.

### One-time delivery

- Loading a page, previewing a link or checking its status leaves the message available. The client calls `POST /api/messages/consume` only when the recipient selects **Read message**.
- In one SQLite transaction, the server checks the deadline and state, retrieves the ciphertext, deletes the contents and marks the link as consumed. It sends the data only after the transaction commits. At most one concurrent request can receive the message.
- After deletion, the registry retains the hash and reason for deletion indefinitely. It stores neither the viewing time nor participant details.
- A consumed status means the server committed the delivery. If the connection drops after that point, the message may be lost. NoEcho cannot guarantee that a person read the message, prevent copying or guarantee physical erasure of every trace from storage.

### Link states

The server applies the same rules to status checks and delivery attempts. The interface displays each state in the selected language.

| State | What the recipient sees in English |
| --- | --- |
| `available` | A one-time viewing warning and the **Read message** button |
| `consumed` | Message already viewed |
| `expired` | Message expired. Deleted before anyone opened it. |
| `not_found` | Invalid link |

Only an `available` message can transition to `consumed` or `expired`. Both states are final. A consumed message keeps its status after its original deadline.

Delivery stops as soon as the server clock reaches the deadline. For an unread message, the next request or background cleanup deletes the contents and records `expired` in one transaction. A missing registry hash yields `not_found`. The interface reports network and storage errors separately from link states.

### XSS prevention and copying

Treat message contents as untrusted text even after successful decryption. Preserve literal HTML, JavaScript, HTML entities, spaces and line breaks.

- Read the sender's input from the `value` of a plain `textarea`. Accept pasted content as plain text and check its UTF-8 byte length. Preserve tags and entities without decoding or escaping the string before encryption. The server validates the format and size of the encrypted data without access to the original text.
- Follow [OWASP's guidance on safe text output](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html#safe-sinks) on both screens. Assign the string to the `textContent` of a `pre` element or the `value` of a `textarea`. Never parse messages as HTML, use `innerHTML` or interpolate message content into markup templates, attributes, URLs, styles or executable code. Message content must never create elements, trigger event handlers or initiate resource requests.
- **Copy message** is available only while the text is visible. On explicit user action, pass the original decrypted string to [navigator.clipboard.writeText](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/writeText) as plain text without an HTML representation. The message stays readable and copyable for as long as the page remains open. Reloading or leaving the page clears the displayed text and leaves the system clipboard unchanged. The server cannot deliver the message again.

### Client and API protections

Require HTTPS, a strict Content Security Policy, `Cache-Control: no-store` and `Referrer-Policy: no-referrer`. The client uses no third-party scripts, CDNs, external fonts or analytics. It displays messages as plain text without interpreting HTML or automatically creating links.

Send identifiers in request bodies. Keep request and response bodies, IP addresses and User-Agent values out of service logs. Limit request rates, storage capacity and input size. The plaintext limit is 128 KiB (131,072 UTF-8 bytes). The server separately limits the encrypted data size to account for the authentication tag and transport encoding.

## Third-party assets

The seven country flags come from [flag-icons](https://github.com/lipis/flag-icons/tree/800b69b1fdc022f14592d15ee4335d1db3b0f723/flags/4x3) by Panayiotis Lipiridis, distributed under the [MIT license](web/flags/LICENSE). The build embeds the SVGs and license in the page so language selection requires no external requests.

The theme picker uses [Sun Moon, Sun and Moon from Lucide](https://github.com/lucide-icons/lucide/tree/3a60c05e8923a2a8467d197a3d1d8ab0adc75ae1/icons). The [Lucide and Feather license notices](web/icons/LICENSE) are included with the embedded icons.
