# MentiLive — System Architecture

> **Status:** Implementation-ready design (Phase 1). Companion document: [`UX_UI_DESIGN.md`](./UX_UI_DESIGN.md) (visual design, wireframes, a11y).
> **Scope:** A Mentimeter-like live polling app with exactly **two slide types**: **Word Cloud** and **Multiple Choice**.
> **Target host:** one machine running Node.js **v22.14.0** (primary) or Bun **v1.4.4** (supported), reachable on the LAN (detected IP at design time: `10.131.26.229`, always re-detected at runtime).
> **Capacity goal:** 1,000 participants comfortably, 10,000+ concurrent participants on a single process.

---

## Table of contents

1. [Goals, non-goals, glossary](#1-goals-non-goals-glossary)
2. [Tech stack & rationale](#2-tech-stack--rationale)
3. [Folder & file structure](#3-folder--file-structure)
4. [Runtime topology (single port, LAN, QR)](#4-runtime-topology-single-port-lan-qr)
5. [High-concurrency architecture](#5-high-concurrency-architecture)
6. [Data models (TypeScript)](#6-data-models-typescript)
7. [Persistence](#7-persistence)
8. [REST API contract](#8-rest-api-contract)
9. [WebSocket contract](#9-websocket-contract)
10. [Security, auth & anti-abuse](#10-security-auth--anti-abuse)
11. [Thai & English text normalization](#11-thai--english-text-normalization)
12. [Word Cloud layout & measurement (no Thai clipping)](#12-word-cloud-layout--measurement-no-thai-clipping)
13. [CSV export (UTF-8 BOM)](#13-csv-export-utf-8-bom)
14. [Frontend architecture](#14-frontend-architecture)
15. [Load testing & verification plan](#15-load-testing--verification-plan)
16. [Configuration, scripts & operations](#16-configuration-scripts--operations)
17. [Implementation milestones & file ownership](#17-implementation-milestones--file-ownership)
18. [Decision log](#18-decision-log)

---

## 1. Goals, non-goals, glossary

### Goals
| # | Goal | How it's met |
|---|------|--------------|
| G1 | **Canvas Editor** to create/edit decks & slides, manage responses, launch presentations | `/` + `/edit/:deckId`, autosaving REST, responses table, CSV export, "Present" button |
| G2 | **Presentation screen** with scannable QR that works from phones on the LAN, live WC/MC results, participant names & answers | `/present/:code`, server-detected LAN URL, presenter WebSocket with 200 ms coalesced ticks |
| G3 | **Mobile participant page**: scan QR / enter code, set name (ตั้งชื่อ), answer WC/MC | `/join`, `/join/:code`, tiny code-split bundle, HTTP POST voting |
| G4 | **Max concurrency** on a single Node 22 / Bun host | Stateless HTTP ingestion fast-path, audience WS carries *no per-vote traffic*, O(1) aggregation, batched persistence, connection admission control |

### Non-goals (v1)
- Other slide types (Q&A, quiz scoring, ranking, scales, open-ended long text, images/video).
- Multi-host clustering / horizontal scaling, external databases, cloud deployment.
- User accounts. (A single optional **admin PIN** protects editor/presenter APIs.)
- HTTPS (LAN-only HTTP; see insecure-context notes in §14.6).

### Glossary
| Term | Meaning |
|------|---------|
| **Deck** | A presentation: ordered list of slides + settings. Has a permanent 6-digit **room code**. |
| **Slide** | One question: `wordcloud` or `multiple_choice`. |
| **Session** | One "results epoch" of a deck. Resetting all results starts a new session; old sessions are archived (exportable). |
| **Participant** | A phone that joined a room with a name; identified by server-issued `participantId` + signed token. |
| **Submission** | One answer POST. MC: selected option IDs. WC: 1–3 words (each word is an **entry**). |
| **Aggregate** | In-memory, incrementally maintained result per slide (counts / word frequencies). |
| **Presenter** | Privileged client (editor or presentation screen) receiving live aggregates. |
| **Audience** | Participant client; receives only room state changes (slide changed, voting locked…). |

---

## 2. Tech stack & rationale

| Layer | Choice | Why |
|-------|--------|-----|
| Runtime | **Node.js v22.14.0** (primary, benchmark target); **Bun v1.4.4** (supported, smoke-tested) | Node 22 has stable global `fetch`, `WebSocket` client, full-ICU `Intl.Segmenter` (Thai graphemes), `perf_hooks.monitorEventLoopDelay`. Bun runs the TS server directly. |
| HTTP | `node:http` + **Express 5** | Raw `node:http` handles the 4 hot participant endpoints (zero middleware); Express 5 (native async error handling) for admin/editor CRUD where ergonomics matter more than µs. |
| WebSocket | **`ws` v8** (`noServer: true`, `perMessageDeflate: false`) | Pure JS, battle-tested, manual `upgrade` handling lets us do admission control *before* allocating a socket object. `bufferutil`/`utf-8-validate` are **not** installed (optional native addons). |
| Frontend | **React 19** + **React Router 7** (library mode) + **TypeScript 5.x** | `useSyncExternalStore` for WS-fed stores, `React.lazy` code splitting so phones download only the join chunk. |
| Build | **Vite 7** + `@vitejs/plugin-react` | Fast dev; **middleware mode** inside Express gives a *single port in dev too*, so QR codes work during development. Vite 7 requires Node ≥ 22.12 ✔. |
| Styling | **Tailwind CSS v4** via `@tailwindcss/vite` (`@import "tailwindcss";`, `@theme` tokens) | No PostCSS config; tokens defined in CSS shared with UX spec. |
| QR | **`qrcode`** (pure JS), rendered **client-side** to SVG | No server CPU; crisp at any projector size. |
| Fonts | **`@fontsource/sarabun`** (Thai) + **`@fontsource/plus-jakarta-sans`** (Latin), self-hosted woff2 | LAN events may be offline. Same stack used by the Word Cloud canvas measurer (§12). |
| Server TS | Dev: **`tsx watch`**; Prod: **esbuild** bundle → `dist-server/index.js` (`--platform=node --format=esm --packages=external`); Bun: `bun server/index.ts` | Avoids `.js` extension rewrites; one output file; `moduleResolution: "Bundler"` everywhere. |
| Tests | **Vitest** (unit), `scripts/loadtest.mjs` (load, zero extra deps besides `ws`) | |

### 2.1 "Zero native C++ addons" policy
- **Runtime dependencies are 100 % pure JavaScript**: `express`, `ws`, `qrcode`, `react`, `react-dom`, `react-router`, `@fontsource/*` (static assets).
- Nothing requires `node-gyp`/compilation. No `better-sqlite3`, `bcrypt`, `uWebSockets.js`, `bufferutil`, `utf-8-validate`.
- Build-time tools (Vite/Rollup, esbuild, Tailwind's oxide/lightningcss) ship **prebuilt platform binaries** as devDependencies only; they never load in the production server process.
- Persistence uses plain files (JSON + NDJSON) via `node:fs` — no database engine.

### 2.2 Dependency manifest (majors; pin exact versions at install)
```jsonc
{
  "type": "module",
  "engines": { "node": ">=22.12" },
  "dependencies": {
    "express": "^5", "ws": "^8", "qrcode": "^1.5",
    "react": "^19", "react-dom": "^19", "react-router": "^7",
    "@fontsource/sarabun": "^5", "@fontsource/plus-jakarta-sans": "^5"
  },
  "devDependencies": {
    "vite": "^7", "@vitejs/plugin-react": "^5",
    "tailwindcss": "^4", "@tailwindcss/vite": "^4",
    "typescript": "^5.8", "tsx": "^4", "esbuild": "^0.25", "vitest": "^3",
    "@types/node": "^22", "@types/express": "^5", "@types/ws": "^8",
    "@types/react": "^19", "@types/react-dom": "^19", "@types/qrcode": "^1.5"
  }
}
```

---

## 3. Folder & file structure

```
MENTI DRAFT/
├── package.json
├── tsconfig.json                 # base + client (src/, shared/) — moduleResolution "Bundler", strict
├── tsconfig.server.json          # extends base; includes server/, shared/; types: ["node"]; noEmit (esbuild emits)
├── vite.config.ts                # react(), tailwindcss(); build.outDir "dist"; manualChunks per route
├── vitest.config.ts
├── index.html                    # SPA shell (lang="th"), <div id="root">
├── .env.example                  # documented env vars (§16.1)
├── .gitignore                    # node_modules, dist, dist-server, data/*, !data/.gitkeep
├── README.md
│
├── docs/
│   ├── ARCHITECTURE.md           # this file
│   └── UX_UI_DESIGN.md
│
├── shared/                       # isomorphic code imported by BOTH server/ and src/ (no node:* / DOM APIs)
│   ├── types.ts                  # Deck, Slide, ChoiceOption, SubmissionRecord, SlideAggregate, ... (§6)
│   ├── protocol.ts               # REST DTOs, error codes, WS message unions (§8, §9)
│   ├── constants.ts              # LIMITS (name length, options, words…), defaults, tick intervals
│   ├── normalize.ts              # Thai/English normalization + grapheme length (§11)
│   ├── validate.ts               # hand-written validators (hot path friendly, no zod)
│   └── roomCode.ts               # format "123 456", parse user input (strip spaces/dashes, Thai digits)
│
├── server/
│   ├── index.ts                  # bootstrap: config → stores → replay → http server → ws gateway → listen → shutdown hooks
│   ├── config.ts                 # env parsing w/ defaults (§16.1), --dev flag
│   ├── lan.ts                    # LAN IPv4 detection & join-URL candidates (§4.2)
│   ├── metrics.ts                # counters, event-loop delay histogram, ELU, rss (§15.4)
│   ├── log.ts                    # tiny leveled logger (console), no deps
│   │
│   ├── http/
│   │   ├── router.ts             # top-level (req,res) dispatcher: fastpath → static → vite(dev) → express
│   │   ├── fastpath.ts           # raw handlers: GET room, GET room state, POST join, POST responses (§5.2)
│   │   ├── body.ts               # bounded JSON body reader (2 KB, 5 s timeout)
│   │   ├── reply.ts              # json(res, status, obj), pre-serialized buffer replies, error envelope
│   │   ├── staticCache.ts        # prod: dist/ loaded into memory w/ precompressed br/gz + ETag (§5.7)
│   │   ├── devVite.ts            # dev: Vite createServer({ server: { middlewareMode, hmr: { server } } })
│   │   ├── app.ts                # Express 5 app for /api/* admin routes
│   │   └── routes/
│   │       ├── system.ts         # /api/health, /api/server-info, /api/metrics
│   │       ├── admin.ts          # /api/admin/login, /logout, /me
│   │       ├── decks.ts          # deck CRUD, duplicate
│   │       ├── slides.ts         # slide CRUD, reorder
│   │       ├── live.ts           # start/stop/state (active slide, lock, hide results)
│   │       ├── results.ts        # aggregates, responses list, delete, reset, sessions, participants, word respondents
│   │       └── export.ts         # CSV export (§13)
│   │
│   ├── ws/
│   │   ├── gateway.ts            # 'upgrade' handling, admission control, per-IP caps, heartbeat sharding
│   │   ├── audienceHub.ts        # room → Set<socket>; pre-serialized chunked fan-out of room state
│   │   └── presenterHub.ts       # deck → Set<socket>; 200 ms coalescing ticker, snapshots, backpressure
│   │
│   ├── domain/
│   │   ├── deckStore.ts          # in-memory Map<deckId, Deck>; debounced atomic JSON persistence
│   │   ├── roomRegistry.ts       # roomCode → deckId; PublicRoomState cache (pre-serialized per version)
│   │   ├── sessionStore.ts       # per (deck, session): participants, submissions index, NDJSON log, replay
│   │   ├── aggregator.ts         # O(1) MC/WC aggregation, top-N selection, dirty tracking
│   │   ├── ingest.ts             # validate + apply a submission (pure-ish; used by fastpath & replay)
│   │   ├── feed.ts               # bounded ring buffer of recent feed items per deck
│   │   └── tokens.ts             # HMAC participant tokens, server secret
│   │
│   ├── persistence/
│   │   ├── atomicJson.ts         # write tmp → fsync → rename (+ .bak)
│   │   └── ndjsonLog.ts          # batched append writer (single fd, ordered queue, fsync on flush/close)
│   │
│   ├── security/
│   │   ├── adminAuth.ts          # loopback-or-PIN cookie gate
│   │   └── rateLimit.ts          # token buckets (per IP, per participant), periodic sweep
│   │
│   └── export/
│       └── csv.ts                # RFC 4180 + BOM + CRLF + formula-injection guard, streaming
│
├── src/                          # React SPA
│   ├── main.tsx                  # createRoot, fonts import, router
│   ├── App.tsx                   # routes + React.lazy per page
│   ├── index.css                 # @import "tailwindcss"; @theme tokens; Thai line-height base rules
│   ├── lib/
│   │   ├── api.ts                # typed fetch wrapper (error envelope → ApiError)
│   │   ├── ws.ts                 # ReconnectingSocket (full-jitter backoff, seq gap → resync)
│   │   ├── backoff.ts            # fullJitter(attempt, base, cap)
│   │   ├── id.ts                 # uuidv4 via crypto.getRandomValues (works on insecure http://LAN)
│   │   ├── storage.ts            # localStorage helpers (per-room participant identity, submitted slides)
│   │   ├── serverInfo.ts         # resolves best join base URL (§4.2)
│   │   └── format.ts             # numbers, percentages, Thai/English dates
│   ├── stores/
│   │   ├── presenterStore.ts     # external store fed by presenter WS ticks (rAF-throttled notify)
│   │   └── roomStore.ts          # external store for participant room state (WS or polling)
│   ├── hooks/
│   │   ├── useDeck.ts, useAutosave.ts, usePresenter.ts, useRoom.ts, useFontsReady.ts, useHotkeys.ts
│   ├── pages/
│   │   ├── DeckListPage.tsx      # "/"
│   │   ├── EditorPage.tsx        # "/edit/:deckId"
│   │   ├── PresentPage.tsx       # "/present/:code"
│   │   ├── JoinPage.tsx          # "/join" (code entry) and "/join/:code" (name → participate)
│   │   └── AdminLoginPage.tsx    # shown when admin API returns 401 and ADMIN_PIN is set
│   ├── components/
│   │   ├── editor/               # SlideStrip, SlideCanvas (16:9 scaled stage), Inspector, ContentTab,
│   │   │                         # ResponsesTab, SlideTypePicker, OptionListEditor, SaveIndicator
│   │   ├── present/              # JoinBar, QrCard, QrFullscreenDialog, LiveFeed, Counters, ControlBar
│   │   ├── participant/          # CodeForm, NameForm, WordCloudForm, ChoiceCards, Submitted, Waiting, Locked
│   │   ├── results/              # McBarChart, WordCloudView (SVG), EmptyState  — shared by editor & present
│   │   └── ui/                   # Button, Dialog (native <dialog>), Field, Toast, Spinner
│   └── wordcloud/
│       ├── measure.ts            # canvas measureText w/ actual+font bounding boxes, cache (§12.2)
│       ├── layout.ts             # spiral placement + spatial hash + stability (§12.3)
│       └── palette.ts            # deterministic color by key hash
│
├── scripts/
│   ├── loadtest.mjs              # concurrency load test & correctness verification (§15)
│   ├── precompress.mjs           # post-build: emit .br/.gz next to dist assets
│   ├── lan-info.mjs              # print detected LAN URLs + OS limits (ulimit, somaxconn) + firewall hints
│   └── seed-demo.mjs             # create a demo deck (Thai + English) through the admin API
│
├── tests/
│   ├── normalize.test.ts         # Thai tone-order, SARA AM, zero-width, fullwidth, case, grapheme limits
│   ├── aggregator.test.ts        # MC change-answer, WC merge, delete/reset, top-N
│   ├── ingest.test.ts            # limits, idempotency, error codes
│   ├── csv.test.ts               # BOM, quoting, CRLF, formula guard
│   └── replay.test.ts            # NDJSON replay incl. torn last line
│
└── data/                         # runtime state (gitignored except .gitkeep); DATA_DIR overrides
    ├── secret.json               # { hmacSecret } generated on first boot (0600)
    ├── decks/
    │   └── <deckId>.json         # Deck document (atomic writes, <deckId>.json.bak)
    └── sessions/
        └── <deckId>/
            └── <sessionId>.ndjson   # append-only event log: join / sub / del / reset / rename
```

**Rules**
- `shared/` must not import from `server/` or `src/`, and must not use `node:*` or DOM globals. Both tsconfigs include it.
- Server never imports React; client never imports `server/`.
- One file = one responsibility; files above are the *complete* initial set (implementers may add private helpers inside the same folder).

---

## 4. Runtime topology (single port, LAN, QR)

### 4.1 Single port, bound to all interfaces
One `http.Server` on `HOST=0.0.0.0`, `PORT=3000` serves **everything**: SPA assets, REST API, and WebSocket upgrades at `/ws`. Rationale: the QR encodes exactly one origin (`http://10.131.26.229:3000/join/123456`); no CORS, no second port to open in the firewall, no proxy.

```mermaid
flowchart LR
  subgraph Host["Host machine (Node 22, 0.0.0.0:3000)"]
    R["router.ts"] --> FP["fastpath.ts<br/>join / vote / room state"]
    R --> ST["staticCache.ts (prod)<br/>or Vite middleware (dev)"]
    R --> EX["Express 5 /api/* admin"]
    UP["'upgrade' /ws"] --> GW["ws gateway<br/>admission control"]
    GW --> AH["audienceHub"]
    GW --> PH["presenterHub (200ms tick)"]
    FP --> AG["aggregator (in-memory)"]
    EX --> DS["deckStore"]
    AG --> LOG["ndjsonLog (batched)"]
    DS --> JS["atomic JSON"]
    AG -. dirty .-> PH
    DS -. state change .-> AH
  end
  P1["Phones (Wi-Fi)"] -- "HTTP POST votes" --> FP
  P1 -- "WS audience (state only)" --> UP
  PR["Presenter browser (localhost)"] -- "WS presenter" --> UP
  ED["Editor browser"] -- "REST" --> EX
```

**Request dispatch order** (`server/http/router.ts`):
1. `fastpath.handle(req, res)` — returns `true` if it owns the route (no Express overhead).
2. Prod: `staticCache.handle(req, res)`; Dev: Vite middlewares (`appType: 'spa'`).
3. `expressApp(req, res)` for `/api/*`; unknown non-API GETs fall back to `index.html` (SPA).

**Dev mode** keeps one port: `createViteServer({ server: { middlewareMode: true, hmr: { server: httpServer } }, appType: 'spa' })`. Vite's HMR socket uses the `vite-hmr` subprotocol on the same server; our gateway only handles `pathname === '/ws'` and ignores other upgrades. IP-address hosts are allowed by Vite's host check by default, so phones can load the dev build.

### 4.2 LAN IP detection & join URL
`server/lan.ts`:
1. Iterate `os.networkInterfaces()`; keep `family === 'IPv4' && !internal`.
2. Drop virtual/tunnel adapters by name: `/^(docker|br-|veth|vmnet|vboxnet|utun|awdl|llw|bridge|tailscale|zt|vEthernet)/i`.
3. Rank: private ranges first (`10/8` > `192.168/16` > `172.16/12`), then link-local `169.254/16` last; prefer `en0`/`en1`/`eth*`/`wlan*`/`Wi-Fi`.
4. `PUBLIC_BASE_URL` env (e.g. `http://10.131.26.229:3000` or a tunnel URL) **overrides** detection.

`GET /api/server-info` → `{ preferredBaseUrl, candidates: [{ iface, address, url }], port, version }`.

Client resolution (`src/lib/serverInfo.ts`), in order:
1. Presenter's manual override saved in `localStorage` ("Base URL override" in the QR dialog — see UX spec).
2. If `location.hostname` is **not** loopback (`localhost`, `127.*`, `::1`) → use `location.origin` (the presenter already reached us via a routable address).
3. Else `preferredBaseUrl` from the server.
4. QR dialog lists all `candidates` for one-click switching (laptops with Ethernet + Wi-Fi).

Join URL = `${base}/join/${code}`. The QR is rendered with `QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })`. The plain text URL + spaced code ("123 456") is always printed next to it.

**Network reality checks** (surfaced by `scripts/lan-info.mjs` and the README): macOS firewall must allow incoming connections for `node`/`bun`; guest Wi-Fi with *client isolation* blocks phone→laptop traffic (use a hotspot or a staff SSID); DHCP may change the IP between events (always re-detected; never hard-coded).

---

## 5. High-concurrency architecture

### 5.1 Core principles
| Principle | Consequence |
|-----------|-------------|
| **Votes travel over stateless HTTP POST**, not WS | Retry-safe (idempotency key), works with polling fallback, cheap to load test, keeps the audience WS read path empty. Keep-alive makes per-request cost ~one parse. |
| **Audience WS never carries per-vote traffic** | Fan-out is O(N) only on *rare* room-state changes (slide change, lock), never O(N × votes). |
| **Presenter WS gets coalesced ticks every 200 ms** | Work per tick is O(dirty slides + new feed items), independent of vote rate. ≤ 5 frames/s per presenter. |
| **O(1) in-memory aggregation** | Each vote = a few `Map` / array increments. Results are always ready; no query at read time. |
| **Batched append-only persistence** | One `write()` per 250 ms (or 1,000 records) instead of one per vote. Replay on boot rebuilds state. |
| **Serialize once, send many** | Every broadcast is `JSON.stringify`'d once to a `Buffer` and the same buffer is passed to every `socket.send`. |
| **Admission control before allocation** | WS caps checked in the raw `upgrade` handler → `503` + `Retry-After` without creating a `WebSocket`. |
| **Nothing synchronous & unbounded on the event loop** | Large fan-outs are chunked (500 sockets / `setImmediate`); top-N uses a bounded heap; CSV is streamed. |

### 5.2 Vote ingestion fast-path
```mermaid
sequenceDiagram
  participant Ph as Phone
  participant FP as fastpath.ts
  participant IN as ingest.ts
  participant AG as aggregator
  participant LG as ndjsonLog
  participant PH as presenterHub
  Ph->>FP: POST /api/rooms/123456/responses (Bearer token, JSON ≤2KB)
  FP->>FP: IP bucket → read body → verify HMAC token
  FP->>IN: ingest(room, participant, body)
  IN->>IN: live? active slide? not locked? participant bucket? idempotency? validate+normalize
  IN->>AG: apply(record)  (O(1))
  IN->>LG: enqueue(record line)  (no I/O yet)
  IN->>PH: markDirty(slideId) + feed.push(item)
  FP-->>Ph: 201 {ok, submissionId, remaining}
  Note over LG: every 250ms: one fd.write(joined lines)
  Note over PH: every 200ms: one 'tick' frame to each presenter
```

Steps inside `fastpath.ts` for `POST /api/rooms/:code/responses`:
1. Manual route match on `req.method` + `req.url.split('/')` (no regex router).
2. Per-IP token bucket (loopback exempt) → `429` + `Retry-After`.
3. `readJsonBody(req, 2048)` — rejects non-`application/json`, >2 KB (`413`), slow bodies (5 s).
4. Verify `Authorization: Bearer <pid>.<sig>` via HMAC-SHA256 (≈2 µs) against `(pid, deckId, sessionId)`.
5. `ingest.submit(...)` (pure validation + mutation; shared with NDJSON replay so live and replay semantics are identical).
6. Reply with a small JSON body. **Ack semantics:** acknowledged = applied in memory and queued for disk (durability window ≤ `FLUSH_INTERVAL_MS`, flushed + fsynced on graceful shutdown).

Budget: ~50–150 µs CPU per vote including HTTP parsing → **≥ 5,000 votes/s on one core**. A 10,000-person room voting within ~5 s is ~2,000 req/s.

### 5.3 Split WebSocket roles
| | Audience socket | Presenter socket |
|---|---|---|
| URL | `/ws?role=audience&code=123456` | `/ws?role=presenter&deck=<deckId>` (admin cookie or loopback) |
| Count | up to `MAX_AUDIENCE_WS` (default 15,000) | up to `MAX_PRESENTER_WS` (default 64) |
| Server → client | `hello`, `state` (on change only), optional throttled `results`, `bye` | `snapshot`, `tick` (≤ 5/s), `deck`, `state`, `bye` |
| Client → server | nothing (any inbound frame > 64 B or non-`pong` → close 1008) | `resync` only |
| `maxPayload` | 256 B | 4 KB |
| Backpressure | skip send if `bufferedAmount > 64 KB`; client will poll/resync | skip tick if `bufferedAmount > 1 MB`; send `snapshot` when drained |

All sockets: `new WebSocketServer({ noServer: true, perMessageDeflate: false, clientTracking: false, maxPayload })`. **Compression is off**: per-socket zlib contexts cost ~300 KB+ RAM each and significant CPU; our frames are tiny.

### 5.4 Presenter 200 ms coalescing ticker (`presenterHub.ts`)
```ts
setInterval(() => {
  for (const deck of decksWithPresenters) {
    const dirty = aggregator.takeDirty(deck.id);          // Set<slideId>, cleared
    const feed  = feed.drain(deck.id, 40);                // ≤40 newest items, plus `dropped` count
    const pc    = sessionStore.participantCountIfChanged(deck.id);
    const online = audienceHub.onlineCountIfChanged(deck.roomCode);
    if (!dirty.size && !feed.items.length && pc == null && online == null) continue; // idle → no frame
    const msg: PresenterTick = { t: 'tick', seq: ++deck.seq, ts: Date.now(),
      agg: Object.fromEntries([...dirty].map(id => [id, aggregator.view(deck.id, id)])),
      feed: feed.items, dropped: feed.dropped, participants: pc, online };
    const buf = Buffer.from(JSON.stringify(msg));          // serialize ONCE
    for (const s of presenters(deck.id)) if (s.bufferedAmount < 1 << 20) s.send(buf); else s.needsSnapshot = true;
  }
}, PRESENTER_TICK_MS /* 200 */);
```
- `seq` lets clients detect gaps → send `{t:'resync'}` → server replies with full `snapshot`.
- Word Cloud views contain only the **top 100** words (`aggregator.view` uses a bounded min-heap, O(K log 100), computed only for dirty slides).
- Presenter client applies ticks into an external store and notifies React at most once per `requestAnimationFrame`.

### 5.5 Audience fan-out (`audienceHub.ts`)
- Triggered by: live start/stop, active slide change, slide content edit of the active slide, `votingLocked`/`resultsHidden` toggles, session reset.
- `roomRegistry` bumps `stateVersion`, builds `PublicRoomState` **once**, caches `{ json, buf, etag: "v<ver>" }`.
- Fan-out: iterate the room's socket array in chunks of 500 per `setImmediate` to keep the loop responsive (10,000 sockets ≈ 20 chunks, < 30 ms total).
- **Optional audience results** (`deck.settings.showResultsOnPhones`, default `false`): throttled to one `results` frame per 2 s, only for the active slide, only when `resultsHidden` is false. Off by default because Wi-Fi airtime—not the server—is the bottleneck at scale.
- **Polling fallback**: if a phone can't hold a WS (captive portals, cap reached), it polls `GET /api/rooms/:code/state` every 3 s ± 1 s jitter with `If-None-Match`; unchanged → `304` from the cached ETag (no serialization).

### 5.6 Connection limits, heartbeat & reconnect
**Server-side**
- `server.listen({ port, host, backlog: 2048 })`; `server.keepAliveTimeout = 65_000`, `headersTimeout = 66_000`, `requestTimeout = 15_000`, `maxHeadersCount = 50`.
- Upgrade admission (in order): path `/ws` → role valid → global cap (`MAX_AUDIENCE_WS` / `MAX_PRESENTER_WS`) → per-IP cap (`MAX_WS_PER_IP`, default 20, loopback exempt) → room exists. Rejection: raw `HTTP/1.1 503` with `Retry-After: <2–10 s random>` (or `404`/`403`), then `socket.destroy()`.
- Heartbeat: sockets are split into **10 shards**; every 3 s one shard is visited (each socket checked every 30 s): if `!isAlive` → `terminate()`, else `isAlive = false; ping()`. Spreads 10k pings over time instead of one burst.
- Graceful shutdown (`SIGINT`/`SIGTERM`): stop accepting → broadcast `{t:'bye', reason:'restart', retryAfterMs}` where **each socket gets a different random 1–8 s** → flush + fsync NDJSON → write dirty decks → close server (10 s hard timeout).

**Client-side** (`src/lib/ws.ts`)
- Full-jitter exponential backoff: `delay = random(0, min(cap, base · 2^attempt))`; audience `base = 500 ms`, `cap = 15 s`; presenter `cap = 5 s`. Reset `attempt` after 10 s of healthy connection.
- `bye.retryAfterMs` or `Retry-After` from a 503 is honoured as the *minimum* delay (+ jitter).
- After 3 failed attempts the audience client switches to polling and retries WS every ~60 s.
- On (re)connect: audience gets `hello` with current `PublicRoomState`; presenter gets `snapshot`. No HTTP storm on reconnect.

### 5.7 Static assets under thundering herd
When 10,000 people scan a QR at once, page loads dominate. `staticCache.ts` (prod):
- Loads every file in `dist/` into memory at boot: `{ raw, br?, gz?, etag, contentType }` (`.br`/`.gz` produced by `scripts/precompress.mjs`).
- Picks `br` → `gz` → raw from `Accept-Encoding`; `/assets/*` (hashed) → `Cache-Control: public, max-age=31536000, immutable`; `index.html` → `no-cache` + ETag → `304`.
- Join route is code-split: **participant chunk target ≤ 60 KB gz** (no `qrcode`, no word-cloud layout, no editor). Fonts: only needed weights (Sarabun 400/600/700 Thai+Latin subsets, woff2).

### 5.8 Memory & CPU sizing (10,000 participants)
| Item | Estimate |
|------|----------|
| WS socket (ws + net.Socket, no deflate) | ~15–25 KB → **~250 MB** for 10k |
| Participant registry (id, name, bucket) | ~300 B → 3 MB |
| MC per-participant last answer map | ~100 B/participant/slide |
| WC map (≤ 20,000 distinct keys/slide) | ~200 B/key → ≤ 4 MB/slide |
| Feed ring (500 items/deck) | negligible |
| **Target RSS @10k** | **< 1 GB** |
| Event loop | p99 delay < 50 ms during a vote storm; ELU < 0.8 |

### 5.9 Scaling beyond one core (future, not v1)
The single process is the source of truth for aggregates. If ever needed: `SO_REUSEPORT`/`node:cluster` workers handle HTTP parsing + validation and forward compact records to the primary via IPC; audience WS can be sharded across workers since it is state-only. The fast-path/ingest split already isolates this seam.

---

## 6. Data models (TypeScript)

All in `shared/types.ts`. IDs: server-generated `crypto.randomUUID()` (server side) or `uuidv4()` from `src/lib/id.ts` (client side, insecure-context safe). Times: epoch milliseconds (`number`).

```ts
// ───────────────────────────── Identifiers ─────────────────────────────
export type DeckId = string;          // uuid
export type SlideId = string;         // uuid
export type OptionId = string;        // short uuid (8 chars ok)
export type SessionId = string;       // uuid
export type ParticipantId = string;   // uuid (server-issued)
export type SubmissionId = string;    // uuid (server-issued)
export type RoomCode = string;        // exactly 6 ASCII digits, e.g. "123456" (displayed "123 456")

export type SlideType = 'wordcloud' | 'multiple_choice';
export type ThemeId = 'light' | 'warm' | 'dark';

// ───────────────────────────── Deck & slides ─────────────────────────────
export interface Deck {
  id: DeckId;
  title: string;                       // 1..120 chars
  roomCode: RoomCode;                  // unique across decks, permanent for the deck
  slides: Slide[];                     // ordered; 0..100
  settings: DeckSettings;
  live: LiveState;
  activeSessionId: SessionId;
  sessions: SessionMeta[];             // newest last
  version: number;                     // optimistic concurrency; +1 on every mutation
  createdAt: number;
  updatedAt: number;
}

export interface DeckSettings {
  theme: ThemeId;                      // default 'light'
  showNamesInFeed: boolean;            // default true — presenter feed shows "ชื่อ: คำตอบ"
  showResultsOnPhones: boolean;        // default false (see §5.5)
  showQrOnSlides: boolean;             // default true — corner QR card on the presentation
  language: 'th' | 'en';               // UI default language for participants; default 'th'
}

export interface LiveState {
  isLive: boolean;
  activeSlideId: SlideId | null;
  stateVersion: number;                // bumps on any audience-visible change
  startedAt: number | null;
}

export interface SessionMeta {
  id: SessionId;
  label: string;                       // e.g. "Session 2 — 11 Dec 2026 10:30"
  createdAt: number;
  archivedAt: number | null;           // set when a newer session starts
}

interface BaseSlide {
  id: SlideId;
  type: SlideType;
  question: string;                    // 1..200 chars (graphemes), Thai/English
  description?: string;                // 0..300 chars, optional subheading
  state: SlideRuntimeState;            // per-slide presenter toggles (persisted)
  createdAt: number;
  updatedAt: number;
}

export interface SlideRuntimeState {
  votingLocked: boolean;               // default false — participants see "Locked"
  resultsHidden: boolean;              // default false — presenter screen hides chart/cloud
}

export interface WordCloudSlide extends BaseSlide {
  type: 'wordcloud';
  settings: WordCloudSettings;
}

export interface WordCloudSettings {
  wordsPerSubmission: 1 | 2 | 3;       // input boxes per submission; default 1 (UX §2.5)
  maxWordLength: number;               // graphemes, 1..25; default 25 (UX shows it as fixed helper text)
  allowMultipleSubmissions: boolean;   // default true (UX §2.5)
  maxSubmissionsPerParticipant: number;// used when allowMultipleSubmissions; 1..20, default 10 (anti-abuse)
}

export interface MultipleChoiceSlide extends BaseSlide {
  type: 'multiple_choice';
  options: ChoiceOption[];             // 2..8
  settings: MultipleChoiceSettings;
}

export interface ChoiceOption {
  id: OptionId;
  label: string;                       // 1..80 graphemes
  color?: string;                      // optional hex override; else theme palette by index
}

export interface MultipleChoiceSettings {
  allowMultipleSelection: boolean;     // default false
  maxSelections: number;               // 2..options.length when allowMultipleSelection; forced to 1 otherwise
  allowChangeAnswer: boolean;          // default true — re-submit replaces previous answer
  showPercentages: boolean;            // default false → show raw counts (UX §2.5)
}

export type Slide = WordCloudSlide | MultipleChoiceSlide;

// ───────────────────────────── Participants & submissions ─────────────────────────────
export interface Participant {
  id: ParticipantId;
  sessionId: SessionId;
  name: string;                        // normalized display name, 1..24 graphemes
  joinedAt: number;
  lastSeenAt: number;
}

/** Canonical persisted answer record (also the CSV row source). */
export interface SubmissionRecord {
  id: SubmissionId;
  deckId: DeckId;
  sessionId: SessionId;
  slideId: SlideId;
  slideType: SlideType;
  participantId: ParticipantId;
  participantName: string;             // denormalized at submit time (renames don't rewrite history)
  clientSubmissionId: string;          // client uuid → idempotency
  submittedAt: number;
  // MC
  choiceIds?: OptionId[];              // 1..maxSelections, unique, valid at submit time
  // WC
  words?: WordEntry[];                 // 1..wordsPerSubmission
  /** MC only: true if this record replaced an earlier answer (allowChangeAnswer). */
  supersedes?: SubmissionId;
  deleted?: boolean;                   // set in memory when a `del` event is applied
}

export interface WordEntry {
  text: string;                        // normalized display text (§11.1)
  key: string;                         // grouping key (§11.2)
}

// ───────────────────────────── Aggregates (in-memory, sent to presenters) ─────────────────────────────
export type SlideAggregate = MultipleChoiceAggregate | WordCloudAggregate;

export interface MultipleChoiceAggregate {
  type: 'multiple_choice';
  slideId: SlideId;
  counts: Record<OptionId, number>;    // includes options removed after voting (UI hides unknown ids)
  totalSelections: number;             // sum of counts
  respondents: number;                 // distinct participants with a current answer
  updatedAt: number;
}

export interface WordCloudAggregate {
  type: 'wordcloud';
  slideId: SlideId;
  top: WordCount[];                    // ≤ 100, sorted count desc, then first-seen asc
  totalEntries: number;                // all words submitted (non-deleted)
  distinctWords: number;
  respondents: number;
  overflowed: boolean;                 // true if the 20,000 distinct-key cap was hit
  updatedAt: number;
}

export interface WordCount {
  key: string;
  text: string;                        // display form (first-seen variant)
  count: number;
}

// ───────────────────────────── Live feed & room state ─────────────────────────────
export interface FeedItem {
  submissionId: SubmissionId;
  slideId: SlideId;
  participantId: ParticipantId;
  name: string;                        // "" when deck.settings.showNamesInFeed = false
  answer: string;                      // MC: option labels joined " · "; WC: words joined ", "
  ts: number;
}

/** Everything a participant phone needs; no other participants' data. */
export interface PublicRoomState {
  v: number;                           // = live.stateVersion
  code: RoomCode;
  deckTitle: string;
  theme: ThemeId;
  language: 'th' | 'en';
  isLive: boolean;
  slideIndex: number | null;           // 0-based position of active slide
  slideCount: number;
  slide: PublicSlide | null;
  showResultsOnPhones: boolean;
}

export type PublicSlide =
  | { id: SlideId; type: 'wordcloud'; question: string; description?: string;
      votingLocked: boolean; settings: WordCloudSettings }
  | { id: SlideId; type: 'multiple_choice'; question: string; description?: string;
      votingLocked: boolean; options: Pick<ChoiceOption, 'id' | 'label' | 'color'>[];
      settings: MultipleChoiceSettings };
```

### 6.1 In-memory server structures (not serialized as-is)
```ts
interface McState {                    // per MC slide in the active session
  counts: Map<OptionId, number>;
  current: Map<ParticipantId, { submissionId: SubmissionId; choiceIds: OptionId[] }>;
  totalSelections: number;
}
interface WcWord { text: string; count: number; firstSeq: number; pids: ParticipantId[] /* last 50, for tooltip */ }
interface WcState {
  words: Map<string /*key*/, WcWord>;
  perParticipant: Map<ParticipantId, { submissions: number; keys: Set<string> }>;
  totalEntries: number;
  overflowed: boolean;
}
interface SessionRuntime {
  participants: Map<ParticipantId, Participant & { bucket: TokenBucket; recentClientIds: string[] /* ring of 16 */ }>;
  submissions: Map<SubmissionId, SubmissionRecord>;   // for delete/list/export
  bySlide: Map<SlideId, SubmissionId[]>;             // insertion order → paginated listing
  mc: Map<SlideId, McState>;
  wc: Map<SlideId, WcState>;
  dirty: Set<SlideId>;
}
```
Aggregation rules:
- **MC new answer:** `counts[c]++` for each choice; `current.set(pid, …)`.
- **MC change** (`allowChangeAnswer`): decrement previous choices, increment new, mark old record `supersedes`; if not allowed → `409 ALREADY_ANSWERED`.
- **WC entry:** per word, reject if `key` already submitted by this participant on this slide (`409 DUPLICATE_ENTRY` when *all* words are duplicates; otherwise duplicates are silently dropped and reported in `skipped`). New key when `words.size ≥ 20,000` → counted in `totalEntries`, `overflowed = true`, not displayed.
- **Delete** (admin): reverse exactly the increments of that record; if it was the current MC answer, remove from `current`.
- **Reset slide:** drop that slide's `McState`/`WcState`, log `reset`.
- **Respondents:** MC `current.size`; WC `perParticipant.size`.

---

## 7. Persistence

### 7.1 Deck documents — atomic JSON
`data/decks/<deckId>.json` holds the full `Deck`. Writes are **debounced 300 ms per deck** and performed by `atomicJson.write(path, obj)`:
1. `writeFile(path + '.tmp-<pid>-<rand>', json)` → `fd.sync()` → close.
2. `copyFile(path, path + '.bak')` (best effort) → `rename(tmp, path)` (atomic on the same volume).
3. On boot: if `.json` fails to parse, fall back to `.bak` and log a warning.

### 7.2 Session event log — batched NDJSON
`data/sessions/<deckId>/<sessionId>.ndjson`, one JSON object per line, append-only:
```jsonc
{"k":"join","t":1765420000000,"pid":"…","name":"สมชาย"}
{"k":"rename","t":…,"pid":"…","name":"Somchai"}
{"k":"sub","t":…,"id":"…","pid":"…","sid":"<slideId>","st":"multiple_choice","cid":"<clientSubmissionId>","ch":["o1"]}
{"k":"sub","t":…,"id":"…","pid":"…","sid":"<slideId>","st":"wordcloud","cid":"…","w":[["ขอบคุณ","ขอบคุณ"],["Hello","hello"]]}
{"k":"del","t":…,"id":"<submissionId>"}
{"k":"reset","t":…,"sid":"<slideId>"}
```
- `ndjsonLog` keeps one open fd per active session, an in-memory array of pending lines, and flushes every `FLUSH_INTERVAL_MS` (250) **or** at 1,000 pending lines with a **single** `fd.write(lines.join('\n') + '\n')`. Writes are serialized through a promise chain (never concurrent on one fd). `fd.sync()` every 2 s and on shutdown.
- Records are enqueued **after** in-memory validation succeeds, so replay never sees invalid records.
- **Boot replay:** for each deck's `activeSessionId`, stream the file line-by-line through `ingest.apply(record, { replay: true })` (same code path, no rate limits/no broadcast). A torn final line (crash mid-write) fails `JSON.parse` → file is truncated to the last good newline. 100k records replay in well under 1 s.
- Archived sessions are not loaded at boot; they are streamed on demand for CSV export / results view (cached in an LRU of 2).

### 7.3 Server secret
`data/secret.json` `{ "hmacSecret": "<32 random bytes base64url>" }`, created on first boot with mode `0600`. Rotating it invalidates all participant tokens (clients re-join automatically, §10.2).

---

## 8. REST API contract

Conventions:
- JSON only; request bodies `Content-Type: application/json`. Responses `application/json; charset=utf-8`.
- Success: `{ "ok": true, ...payload }`. Error: `{ "ok": false, "error": { "code": ErrorCode, "message": string, "details"?: unknown } }`.
- Admin endpoints (🔒) require loopback origin or a valid admin cookie (§10.1) → else `401 UNAUTHORIZED`.
- Mutating deck endpoints accept optional `If-Match: <version>` (or `"version"` in body) → `409 VERSION_CONFLICT` with the current deck in `details`.
- ⚡ = served by `fastpath.ts` (raw `node:http`).

### 8.1 Error codes (`shared/protocol.ts`)
| HTTP | `code` | When |
|------|--------|------|
| 400 | `BAD_REQUEST`, `INVALID_JSON` | malformed input |
| 401 | `UNAUTHORIZED` | admin gate failed |
| 401 | `TOKEN_INVALID` | bad/missing participant token |
| 401 | `SESSION_RESET` | token valid for an older session → client silently re-joins |
| 403 | `FORBIDDEN` | e.g. presenter WS from non-admin |
| 404 | `ROOM_NOT_FOUND`, `DECK_NOT_FOUND`, `SLIDE_NOT_FOUND`, `SUBMISSION_NOT_FOUND` | |
| 409 | `ROOM_NOT_LIVE`, `SLIDE_NOT_ACTIVE`, `VOTING_LOCKED` | voting not currently possible |
| 409 | `ALREADY_ANSWERED`, `SUBMISSION_LIMIT_REACHED`, `DUPLICATE_ENTRY` | per-participant rules |
| 409 | `VERSION_CONFLICT` | optimistic concurrency |
| 413 | `PAYLOAD_TOO_LARGE` | body > limit |
| 422 | `INVALID_CHOICE`, `TOO_MANY_CHOICES`, `TEXT_EMPTY`, `TEXT_TOO_LONG`, `NAME_INVALID`, `VALIDATION_FAILED` | content rules |
| 429 | `RATE_LIMITED` | with `Retry-After` seconds header |
| 503 | `ROOM_FULL`, `SERVER_BUSY` | caps reached, with `Retry-After` |

### 8.2 System
| Method & path | Auth | Request | Response |
|---|---|---|---|
| `GET /api/health` | – | – | `{ ok, uptimeS, version }` |
| `GET /api/server-info` | – | – | `{ ok, preferredBaseUrl, candidates: {iface,address,url}[], port, version }` |
| `GET /api/metrics` | 🔒 | – | `MetricsSnapshot` (§15.4) |

### 8.3 Admin auth
| Method & path | Request | Response |
|---|---|---|
| `GET /api/admin/me` | – | `{ ok, isAdmin, pinRequired, via: 'loopback'|'cookie'|null }` |
| `POST /api/admin/login` | `{ pin: string }` | `200` + `Set-Cookie: ml_admin=<signed>; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200` / `401` |
| `POST /api/admin/logout` | – | clears cookie |

### 8.4 Decks & slides (🔒)
| Method & path | Request | Response |
|---|---|---|
| `GET /api/decks` | – | `{ ok, decks: DeckSummary[] }` where `DeckSummary = { id, title, roomCode, slideCount, isLive, updatedAt, responseCount }` |
| `POST /api/decks` | `{ title?: string }` | `201 { ok, deck }` (new unique room code, zero slides; the editor then opens the Slide Type Picker) |
| `GET /api/decks/:deckId` | – | `{ ok, deck }` |
| `GET /api/decks/by-code/:code` | – | `{ ok, deck }` — used by `/present/:code` to resolve the deck id before opening the presenter WS |
| `PATCH /api/decks/:deckId` | `{ version, title?, settings?: Partial<DeckSettings> }` | `{ ok, deck }` |
| `DELETE /api/decks/:deckId` | – | `{ ok }` (moves files to `data/trash/`) |
| `POST /api/decks/:deckId/duplicate` | – | `201 { ok, deck }` (new id, new room code, no results) |
| `POST /api/decks/:deckId/slides` | `{ version, type: SlideType, afterSlideId?: SlideId, question?: string }` | `201 { ok, deck, slideId }` (type defaults from `constants.ts`) |
| `PATCH /api/decks/:deckId/slides/:slideId` | `{ version, question?, description?, options?: ChoiceOption[], settings?: Partial<…> }` | `{ ok, deck }` — `type` is immutable (delete + add to change) |
| `DELETE /api/decks/:deckId/slides/:slideId` | `{ version }` | `{ ok, deck }` (results for it remain in the log, hidden) |
| `POST /api/decks/:deckId/slides/:slideId/duplicate` | `{ version }` | `201 { ok, deck, slideId }` |
| `POST /api/decks/:deckId/slides/reorder` | `{ version, slideIds: SlideId[] }` (must be a permutation) | `{ ok, deck }` |

Validation (server + client, `shared/validate.ts`): question 1–200 graphemes; options 2–8, labels 1–80 graphemes, unique non-empty; `maxSelections ≤ options.length`; WC `wordsPerSubmission ∈ {1,2,3}`, `maxWordLength 1..25`. Editing an MC option label keeps its `id` (counts survive); removing an option with votes is allowed but the editor warns.

If the edited slide is the active live slide → `roomRegistry` bumps `stateVersion` → audience `state` broadcast; presenters get `deck`.

### 8.5 Live control (🔒)
| Method & path | Request | Response |
|---|---|---|
| `POST /api/decks/:deckId/live/start` | `{ slideId?: SlideId }` (default: first slide) | `{ ok, live }` |
| `POST /api/decks/:deckId/live/stop` | – | `{ ok, live }` (participants see "waiting") |
| `POST /api/decks/:deckId/live/state` | `{ activeSlideId?: SlideId, votingLocked?: boolean, resultsHidden?: boolean, slideId?: SlideId }` (`votingLocked`/`resultsHidden` apply to `slideId` or the active slide) | `{ ok, live, slide: { id, state } }` |

All three are idempotent and broadcast at most one audience `state` + one presenter `state`.

### 8.6 Results & response management (🔒)
| Method & path | Request | Response |
|---|---|---|
| `GET /api/decks/:deckId/results?sessionId=` | – | `{ ok, sessionId, aggregates: Record<SlideId, SlideAggregate>, participants: number }` |
| `GET /api/decks/:deckId/responses?slideId=&sessionId=&cursor=&limit=50&q=` | `q` searches name/answer (normalized) | `{ ok, items: SubmissionRecord[], nextCursor: string \| null, total }` (newest first) |
| `DELETE /api/decks/:deckId/responses/:submissionId` | – | `{ ok, aggregate: SlideAggregate }` |
| `POST /api/decks/:deckId/slides/:slideId/reset` | – | `{ ok, aggregate }` (clears that slide in active session) |
| `GET /api/decks/:deckId/slides/:slideId/words/:key/respondents` | – | `{ ok, key, text, count, names: string[] /* ≤ 50 recent */ }` — powers WC tooltip lazily |
| `GET /api/decks/:deckId/participants?sessionId=&cursor=&limit=100` | – | `{ ok, items: Participant[], nextCursor, total }` |
| `GET /api/decks/:deckId/sessions` | – | `{ ok, activeSessionId, sessions: (SessionMeta & { responseCount, participantCount })[] }` |
| `POST /api/decks/:deckId/sessions` | `{ label?: string }` | `201 { ok, session }` — "Reset all results": archives current, new tokens required |
| `GET /api/decks/:deckId/export.csv?sessionId=&slideId=&kind=responses\|summary` | – | CSV stream (§13) |

### 8.7 Participant (public, ⚡)
| Method & path | Request | Response |
|---|---|---|
| `GET /api/rooms/:code` | optional `Authorization: Bearer <token>` | `{ ok, room: PublicRoomState, me?: { participantId, name, slideStatus?: { submitted: number, remaining: number, choiceIds?: OptionId[] } } }` — called on page load / reconnect only |
| `GET /api/rooms/:code/state` | `If-None-Match: "v<ver>"` | `304` or `200 { ok, room }` (pre-serialized buffer) — polling fallback |
| `POST /api/rooms/:code/join` | `{ name: string, participantId?: string, token?: string }` | `201 { ok, participantId, token, name, room }` — if a still-valid `token` is supplied, returns the same identity (rename) |
| `POST /api/rooms/:code/responses` | `Authorization: Bearer <token>`; MC: `{ slideId, clientSubmissionId, choiceIds: OptionId[] }`; WC: `{ slideId, clientSubmissionId, words: string[] }` | `201 { ok, submissionId, accepted: string[] /*WC display texts*/, skipped?: string[], remaining: number, choiceIds?: OptionId[] }`; idempotent replay of same `clientSubmissionId` → `200` with the original result |

Room code input is normalized client- and server-side (`shared/roomCode.ts`): strip spaces/dashes, Thai digits `๐–๙` → `0–9`, must match `/^\d{6}$/`.

---

## 9. WebSocket contract

Endpoint: `ws(s)://<host>:<port>/ws?role=<audience|presenter>&…`. All frames are UTF-8 JSON text with a discriminant `t`. Protocol version is carried in `hello`/`snapshot` as `pv: 1`.

### 9.1 Audience
Connect: `/ws?role=audience&code=123456` (no auth; read-only public data).

```ts
// server → audience
export type AudienceServerMsg =
  | { t: 'hello'; pv: 1; room: PublicRoomState }
  | { t: 'state'; room: PublicRoomState }                          // only when room.v increases
  | { t: 'results'; slideId: SlideId; v: number; agg: SlideAggregate } // only if showResultsOnPhones && !resultsHidden; ≤ 1 per 2 s
  | { t: 'bye'; reason: 'restart' | 'room_deleted' | 'overloaded' | 'kicked'; retryAfterMs?: number };
// audience → server: none (protocol-level pong only)
```
Client rules: ignore `state` with `room.v <=` current `v`. On `slide.id` change, reset local answer UI using `localStorage` record of what this device already submitted for that slide (no HTTP call). On `bye` → reconnect per §5.6 (or show "room closed" for `room_deleted`).

### 9.2 Presenter (editor & presentation screen)
Connect: `/ws?role=presenter&deck=<deckId>` — requires loopback or admin cookie (sent automatically by the browser on the upgrade request).

```ts
// server → presenter
export type PresenterServerMsg =
  | { t: 'snapshot'; pv: 1; seq: number; deckId: DeckId; sessionId: SessionId;
      deckVersion: number; live: LiveState; roomState: PublicRoomState;
      aggregates: Record<SlideId, SlideAggregate>;  // all slides of the active session
      feed: FeedItem[];                              // newest ≤ 100
      participants: number; online: number }
  | { t: 'tick'; seq: number; ts: number;
      agg?: Record<SlideId, SlideAggregate>;         // dirty slides only (full view of each)
      feed?: FeedItem[]; dropped?: number;           // new items since last tick (≤ 40), overflow count
      removed?: SubmissionId[];                      // admin deletions → remove from feed UI
      participants?: number; online?: number }       // only when changed
  | { t: 'state'; seq: number; live: LiveState; slideStates: Record<SlideId, SlideRuntimeState> }
  | { t: 'deck'; seq: number; deck: Deck }           // after any editor mutation (multi-window sync)
  | { t: 'session'; seq: number; sessionId: SessionId } // new session → client expects a fresh snapshot next
  | { t: 'bye'; reason: 'restart' | 'deck_deleted' | 'overloaded'; retryAfterMs?: number };

// presenter → server
export type PresenterClientMsg = { t: 'resync' };    // on seq gap or after visibility regained
```
- `seq` is per deck and shared by `tick`/`state`/`deck`/`session`; a gap (`seq !== last + 1`) ⇒ send `resync` ⇒ server sends `snapshot`.
- Presenter controls (next slide, lock, hide) are **REST** calls (§8.5); their effects arrive back over WS so multiple presenter windows (editor + projector) stay in sync.
- Keyboard map & UI behaviour are defined in `UX_UI_DESIGN.md`.

### 9.3 Close codes
| Code | Meaning | Client action |
|------|---------|---------------|
| 1000 | normal | none |
| 1001 | server going away | reconnect w/ jitter |
| 1008 | policy violation (inbound abuse) | do not auto-reconnect for 60 s |
| 1012 | service restart (`bye` sent first) | reconnect after `retryAfterMs` + jitter |
| 1013 | try again later (over capacity) | backoff, fall back to polling |
| 4004 | room/deck not found | stop, show message |

---

## 10. Security, auth & anti-abuse

### 10.1 Admin gate (`security/adminAuth.ts`)
- **No `ADMIN_PIN` set (default):** admin REST + presenter WS allowed **only from loopback** (`127.0.0.0/8`, `::1`, `::ffff:127.*`) — the presenting laptop is normally the host; phones can never reach editor APIs.
- **`ADMIN_PIN` set:** loopback still allowed; other origins must `POST /api/admin/login` → HMAC-signed cookie `ml_admin` (`exp` + signature, 12 h). Lets a second laptop present.
- `TRUST_PROXY=false` by default: client IP = `req.socket.remoteAddress` (never `X-Forwarded-For`).
- PIN comparison uses `crypto.timingSafeEqual`; login limited to 5 attempts/min/IP.

### 10.2 Participant identity (`domain/tokens.ts`)
- `join` creates `participantId = randomUUID()`, token = `` `${pid}.${base64url(HMAC_SHA256(secret, `${pid}|${deckId}|${sessionId}`)).slice(0, 22)}` ``.
- Stateless verification: recompute HMAC with the room's *current* session. Valid HMAC for an *old* session → `401 SESSION_RESET`; client auto re-joins with the stored name and retries the submission once.
- Client stores per room in `localStorage['ml:room:<code>'] = { participantId, token, name, sessionHint }`, and per slide `ml:sub:<code>:<slideId> = { count, choiceIds? }` (UX only; server is authoritative).

### 10.3 Limits (all in `shared/constants.ts`, overridable via env where noted)
| Limit | Value |
|-------|-------|
| JSON body (participant endpoints) | 2 KB |
| JSON body (admin endpoints) | 256 KB |
| Name | 1–24 graphemes after normalization, ≤ 200 UTF-16 units raw |
| WC word | 1–`maxWordLength` (≤ 25) graphemes; ≤ 200 UTF-16 raw; ≤ `wordsPerSubmission` words |
| MC choices per submission | 1–`maxSelections`, unique, must exist |
| Participants per session | `MAX_PARTICIPANTS` = 20,000 → `503 ROOM_FULL` |
| Distinct WC keys per slide | 20,000 (overflow counted, not displayed) |
| Submissions per session | 1,000,000 (hard stop, logs error) |
| Join rate | 30/min per IP (loopback exempt) |
| Submit rate | per participant bucket: capacity 5, refill 1/s; per IP: 60/s (loopback exempt) |
| WS per IP | `MAX_WS_PER_IP` = 20 (loopback exempt) |
| Audience inbound frames | none allowed (close 1008) |
| Idempotency window | last 16 `clientSubmissionId`s per participant |

Token buckets live inside the participant object (no extra map); IP buckets in a `Map<ip, bucket>` swept every 60 s for idle entries.

### 10.4 Output safety
- React escapes all text; no `dangerouslySetInnerHTML` anywhere (QR SVG is generated from our own URL string and injected via `<img src="data:image/svg+xml;…">` or a parsed SVG element — never user text).
- CSV formula-injection guard (§13).
- Security headers on HTML: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: SAMEORIGIN`, CSP `default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:`.
- Optional profanity/blocklist: `data/blocklist.txt` (one normalized key per line) — matching WC entries are accepted but hidden from the cloud and flagged in the Responses tab. Off when file absent.

---

## 11. Thai & English text normalization

Implemented once in `shared/normalize.ts`; used by the participant UI (live counter), server ingest, replay, search and CSV. Two outputs per word: **`text`** (what is displayed) and **`key`** (what is grouped/counted).

### 11.1 Display normalization `normalizeText(raw)`
Order matters:
1. **Reject** if raw length > 200 UTF-16 units.
2. `raw.normalize('NFC')`. ⚠️ **Never NFKC/NFKD**: U+0E33 SARA AM (ำ) has a *compatibility* decomposition to NIKHAHIT + SARA AA (ํา), so NFKC would corrupt Thai text. Fullwidth Latin is handled manually in step 4.
3. Remove invisible characters: zero-width space/joiners/BOM/word-joiner/soft hyphen `[\u200B-\u200D\u2060\uFEFF\u00AD]`, control chars `[\u0000-\u001F\u007F-\u009F]`, bidi controls `[\u202A-\u202E\u2066-\u2069]`.
4. Fullwidth ASCII `[\uFF01-\uFF5E]` → `code - 0xFEE0`; ideographic space `\u3000` → space.
5. **Thai repairs** (common mobile-keyboard artifacts):
   - `\u0E4D\u0E32` (ํ + า) → `\u0E33` (ำ).
   - `\u0E40\u0E40` (เ + เ) → `\u0E41` (แ).
   - Reorder tone/thanthakhat placed *before* an above/below vowel: `/([\u0E48-\u0E4C])([\u0E31\u0E34-\u0E3A])/g → '$2$1'` (e.g. ก + ่ + ิ → ก + ิ + ่). Repeat until stable (max 3 passes).
   - Collapse repeated identical combining marks: `/([\u0E31\u0E34-\u0E3A\u0E47-\u0E4E])\1+/g → '$1'`.
   - Drop orphan leading combining marks: `/^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]+/`.
6. Whitespace: `/[\s\u00A0]+/g → ' '`, then trim.
7. `normalize('NFC')` again.
8. Length check with **graphemes**: a module-level singleton `new Intl.Segmenter('th', { granularity: 'grapheme' })` (constructing per call is expensive). Thai consonant + stacked marks count as **1**; emoji ZWJ sequences count as 1. Empty → `TEXT_EMPTY`; > limit → `TEXT_TOO_LONG`.

### 11.2 Grouping key `wordKey(text)`
From the normalized display text:
1. Lowercase Latin: `text.toLowerCase()` (locale-independent; Thai has no case — avoids Turkish-i issues).
2. Thai digits `[\u0E50-\u0E59]` → ASCII `0–9`.
3. Remove spaces **between two Thai characters** (Thai is written without inter-word spaces; "ขอบ คุณ" ≡ "ขอบคุณ"): `/(?<=[\u0E01-\u0E5B]) (?=[\u0E01-\u0E5B])/g → ''`.
4. Strip leading/trailing **punctuation only** `/^[\p{P}]+|[\p{P}]+$/gu` (not symbols — emoji-only answers like "🦷" must survive). If the result is empty, fall back to the step-3 value.
5. Collapse Thai laughter/elongation? **No** — "555" and "5555" stay distinct (meaning preserved; predictable for presenters).

Display form for a key = the **first-seen** `text` (stable, avoids flicker). Examples:

| Raw input | `text` | `key` |
|-----------|--------|-------|
| `"  Hello  World "` | `Hello World` | `hello world` |
| `"ＨＥＬＬＯ"` | `HELLO` | `hello` |
| `"กิ่ง"` typed as ก ่ ิ ง | `กิ่ง` (ก ิ ่ ง) | `กิ่ง` |
| `"น้ํา"` (ํ + า) | `น้ำ` | `น้ำ` |
| `"เเมว"` | `แมว` | `แมว` |
| `"ขอบ​คุณ"` (with U+200B) | `ขอบคุณ` | `ขอบคุณ` |
| `"ขอบ คุณ!"` | `ขอบ คุณ!` | `ขอบคุณ` |
| `"๒๕๖๙"` | `๒๕๖๙` | `2569` |

### 11.3 Names
`normalizeName(raw)` = steps 1–8 of §11.1 with limit 24 graphemes; additionally collapse any internal run of spaces. Duplicate names are allowed (identity is `participantId`). Presenter feed shows the name as entered.

### 11.4 Client input handling (Thai IME)
- Do **not** use the `maxLength` attribute (counts UTF-16 units and can cut a tone mark off its consonant). Show a live grapheme counter; validate on submit.
- Respect IME composition: don't transform `value` during `compositionstart…compositionend`; normalize only on submit.
- Inputs: `autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send"` (name: `autocomplete="nickname"`).

---

## 12. Word Cloud layout & measurement (no Thai clipping)

### 12.1 Why Thai clips & the fix
Thai stacks **above-vowels + tone marks** (e.g. "ปั้", "กี่", "ซึ้ง") above the cap height and **below-vowels** ("ญู", "ฐุ") under the baseline. Typical clouds (e.g. `d3-cloud`) rasterize each word into a sprite whose height is derived from `fontSize`, and CSS layouts with `leading-none`/`overflow:hidden` cut ink outside the line box — both clip Thai marks. MentiLive therefore:
1. **Measures ink bounds**, not font size: canvas `measureText` `actualBoundingBox*` combined with `fontBoundingBox*`.
2. **Renders in SVG** with an explicit baseline (`y = top + pad + ascent`) and `overflow="visible"` — no line boxes, nothing to clip.
3. **Never rotates** words (horizontal only; vertical Thai is unreadable).
4. Uses the **same font stack** for measuring and rendering, measured only after fonts load.

### 12.2 Measurement (`src/wordcloud/measure.ts`)
```ts
const FONT_STACK = `"Plus Jakarta Sans", "Sarabun", system-ui, sans-serif`; // Latin glyphs from PJS, Thai falls back to Sarabun
export interface Box { w: number; ascent: number; descent: number; h: number; }
const cache = new Map<string, Box>();               // key `${weight}|${size}|${text}`
export function measure(text: string, size: number, weight = 700): Box {
  const k = `${weight}|${size}|${text}`; const hit = cache.get(k); if (hit) return hit;
  ctx.font = `${weight} ${size}px ${FONT_STACK}`;
  const m = ctx.measureText(text);
  const w = Math.max(m.width, (m.actualBoundingBoxLeft ?? 0) + (m.actualBoundingBoxRight ?? m.width));
  const ascent  = Math.max(m.actualBoundingBoxAscent  ?? 0, m.fontBoundingBoxAscent  ?? size * 0.95);
  const descent = Math.max(m.actualBoundingBoxDescent ?? 0, m.fontBoundingBoxDescent ?? size * 0.35);
  const box = { w: Math.ceil(w), ascent: Math.ceil(ascent), descent: Math.ceil(descent), h: Math.ceil(ascent + descent) };
  cache.set(k, box); return box;                     // cache cleared when > 5,000 entries
}
```
- `useFontsReady()` awaits `document.fonts.ready` **and** `document.fonts.load('700 64px "Sarabun"', 'กิ่ปั้ญู')` + `document.fonts.load('700 64px "Plus Jakarta Sans"', 'Ag')` before the first layout; re-layout on `document.fonts` `loadingdone`.
- Padding added in layout: horizontal `0.12·size`, vertical `0.10·size` (extra safety for stacked marks on fonts reporting tight metrics).

### 12.3 Layout algorithm (`src/wordcloud/layout.ts`)
Input: `WordCount[]` (≤ 100, sorted), stage `W×H` (16:9 stage from the presentation/editor canvas).
1. **Sizing:** `size = minF + (maxF − minF) · sqrt((c − cMin)/(cMax − cMin || 1))`, `minF = H·0.035`, `maxF = min(H·0.20, 0.9·W / measure(topWord, 1).w)` (scale so the largest word fits horizontally). Sizes are **quantized to 2 px** to maximize cache hits and stability.
2. **Order:** by size desc, then `key` asc (deterministic).
3. **Placement:** for each word, try (a) its previous center if still collision-free (stability), else (b) an **Archimedean spiral** from the stage center: `r = 4·θ`, `x = cx + r·cosθ·(W/H)`, `y = cy + r·sinθ`, step `θ += 0.35`, up to 2,000 steps. Rectangles must lie fully inside the stage.
4. **Collision:** axis-aligned rect test against a **uniform spatial hash grid** (cell = 48 px) → ~O(1) per probe.
5. **Fit loop:** if any of the top 30 words fail to place, scale all sizes by 0.88 and retry (≤ 6 iterations); remaining unplaced low-frequency words are dropped (shown as "+N more").
6. **Output:** `{ key, text, size, x, y /*box top-left*/, w, h, baselineY, color }[]`.
7. **Relayout cadence:** only when the top-set or any word's quantized size changes, throttled to ≥ 800 ms; runs synchronously (100 words ≈ 2–8 ms). If it ever exceeds 16 ms, move to a Web Worker with `OffscreenCanvas` (interface already pure).

### 12.4 Rendering (`components/results/WordCloudView.tsx`)
```tsx
<svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%" overflow="visible" role="img" aria-label={…}>
  {placed.map(p => (
    <g key={p.key} style={{ transform: `translate(${p.x + p.w / 2}px, ${p.baselineY}px)`,
                            transition: 'transform 600ms var(--ease-out), opacity 300ms' }}>
      <text textAnchor="middle" fontSize={p.size} fontWeight={700} fill={p.color}
            style={{ fontFamily: 'var(--font-cloud)', transition: 'font-size 600ms var(--ease-out)' }}>
        {p.text}
      </text>
    </g>
  ))}
</svg>
```
- `baselineY = y + padV + ascent`. `textAnchor="middle"` uses the advance width; centering on `x + w/2` keeps the ink inside the measured box.
- Colors: `palette.ts` hashes `key` (FNV-1a) into the theme's WC palette (UX spec) → a word keeps its color across relayouts.
- Tooltip/click: fetches `/words/:key/respondents` lazily (names list), per UX spec.
- An accessible `<ul class="sr-only">` lists words with counts.

### 12.5 Thai-safe typography elsewhere
Global rule in `index.css`: Thai text uses `line-height ≥ 1.5` (headings ≥ 1.3); never `leading-none`; no `overflow:hidden` on single-line Thai labels without vertical padding ≥ 0.15em; truncation via `text-overflow: ellipsis` only with that padding. MC bar labels and feed items follow the same rule.

---

## 13. CSV export (UTF-8 BOM)

`GET /api/decks/:deckId/export.csv?sessionId=<id|active>&slideId=<optional>&kind=responses|summary` (🔒), implemented in `server/export/csv.ts`.

**Encoding rules**
- Body starts with BOM `\uFEFF` (so Excel on Windows/macOS detects UTF-8 and shows Thai correctly).
- Line endings **CRLF**; RFC 4180 quoting: wrap a field in `"` if it contains `,`, `"`, `\r`, `\n` or leading/trailing space; double inner quotes.
- **Formula-injection guard:** if a cell begins with `=`, `+`, `-`, `@`, `\t` or `\r`, prefix `'`. Applies to all user-supplied strings (names, words, labels, questions).
- Headers: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="mentilive-export.csv"; filename*=UTF-8''<encodeURIComponent("mentilive-<title>-<yyyyMMdd-HHmm>.csv")>`, `Cache-Control: no-store`.
- **Streaming:** rows written in chunks of 500 with `res.write`; awaits `'drain'` when `write` returns `false`; archived sessions are streamed from NDJSON without loading everything.

**`kind=responses`** (one row per submission; WC submissions with several words → one row per word):
```
Session,Slide No.,Question,Type,Participant Name,Participant ID,Answer,Grouping Key,Submitted At (ISO 8601 UTC),Submitted At (Asia/Bangkok),Status
```
- MC multi-select answers joined with ` | `; `Status` ∈ `current`, `replaced` (superseded MC answer), `deleted` (only included with `&includeDeleted=1`).
- Local time via `Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'medium' })` (TZ configurable via `EXPORT_TZ`).

**`kind=summary`** (one block per slide):
```
Slide No.,Question,Type,Answer,Count,Percent
1,"คุณรู้จักคณะทันตแพทย์ได้อย่างไร",multiple_choice,Facebook,120,40.0%
2,"นึกถึงคำว่าอะไร",wordcloud,ฟันสวย,58,
```

---

## 14. Frontend architecture

### 14.1 Routes (`src/App.tsx`)
| Path | Page | Chunk | Notes |
|------|------|-------|-------|
| `/` | `DeckListPage` | `admin` | list/create/duplicate/delete decks |
| `/edit/:deckId` | `EditorPage` | `admin` | Canvas editor (strip · 16:9 canvas · inspector with Content/Responses tabs) |
| `/present/:code` | `PresentPage` | `present` | fullscreen stage, QR, live results, feed, control bar; optional `?slide=<index>` makes it go live on that slide (editor "Present" button) |
| `/join` | `JoinPage` (code form) | `join` | |
| `/join/:code` | `JoinPage` (name → participate) | `join` | |

Each page is `React.lazy`; `vite.config.ts` `build.rollupOptions.output.manualChunks` keeps `qrcode` + word-cloud layout out of the `join` chunk. Participant MC/WC forms don't need results components unless `showResultsOnPhones` (lazy-loaded then).

### 14.2 State management
- No global state library. Server state via small hooks; live state via **external stores** + `useSyncExternalStore`:
  - `presenterStore` — `{ snapshot, aggregates, feed (ring 200), participants, online, live, deck }`; applies `tick`s; notifies subscribers once per animation frame.
  - `roomStore` — `PublicRoomState` from audience WS or polling; plus local submission status.
- Editor autosave (`useAutosave`): optimistic local edits, PATCH debounced 600 ms per slide, `version` tracking; on `409` merge strategy = reload server deck and re-apply the pending local field edits; save indicator states `saved | saving | offline | conflict`.

### 14.3 Editor ↔ live integration
- Editor opens a presenter WS for the deck to show live counts in the canvas preview and the Responses tab (paginated REST for the full list, new rows prepended from `tick.feed`).
- "Present" opens `/present/<roomCode>` in a new window; both windows share state through the server.

### 14.4 Presentation page
- 16:9 stage scaled to viewport (`transform: scale()`), theme from `deck.settings.theme`.
- Results: `McBarChart` (pure divs/SVG, CSS transitions on height; counts or % per `showPercentages`) and `WordCloudView`.
- Live feed: newest-first list capped at 100 DOM nodes; items animate in; when > 40 items/tick arrive, shows "+N more answers".
- Controls via REST (§8.5); hotkeys per UX spec (←/→, Q, H, L, N, F).

### 14.5 Participant page
Flow: code → name (ตั้งชื่อ, prefilled from `localStorage`) → join → `roomStore` drives screen: `waiting` (not live / no slide) · `answer` · `submitted` · `locked`.
- Submit: `POST responses` with a fresh `clientSubmissionId`; on network error retry same id up to 3× with jitter (idempotent); `401 SESSION_RESET` → re-join with stored name → retry once; `429` → wait `Retry-After`.
- Never issues HTTP requests in reaction to broadcast `state` messages (prevents 10k-request storms on slide change).

### 14.6 Insecure-context (http://LAN) gotchas
Phones load `http://10.x.x.x:3000`, which is **not a secure context**:
- `crypto.randomUUID()` is **unavailable** → use `src/lib/id.ts` (`crypto.getRandomValues`-based v4).
- `navigator.clipboard` unavailable on phones → fallback to `document.execCommand('copy')` / select-text (presenter on `localhost` *is* secure).
- No Service Worker / no PWA install; `localStorage` works fine.
- Camera QR scanning is done by the phone's native camera app (URL in QR), so no `getUserMedia` needed.

---

## 15. Load testing & verification plan

### 15.1 `scripts/loadtest.mjs` overview
Plain ESM, Node 22, dependencies: `ws` (already a runtime dep) + `node:http` keep-alive `Agent` + `node:worker_threads`. No other packages.

```
node scripts/loadtest.mjs \
  --url http://127.0.0.1:3000   # target (or http://10.131.26.229:3000 from another machine)
  --participants 10000          # simulated phones (join + vote)
  --audience 10000              # audience WS connections (default = participants)
  --workers 4                   # worker_threads splitting clients
  --concurrency 512             # max in-flight HTTP requests per worker (Agent maxSockets)
  --ramp 1000                   # new WS connections per second (total)
  --window 10                   # seconds over which a vote storm is spread (0 = instantaneous burst)
  --words 3                     # words per WC submission
  --scenario full               # full | ws-only | mc | wc | soak | restart
  --duration 1800               # seconds (soak)
  --churn 5                     # % of audience sockets dropped & reconnected per minute (soak)
  --source-ips 127.0.0.1,127.0.0.2   # spread client sockets across local addresses (ephemeral port limit)
  --pin 1234                    # admin PIN if not loopback
  --report out/loadtest.json    # machine-readable report
```

### 15.2 Scenario `full` (default)
1. **Preflight:** `GET /api/health`; snapshot `/api/metrics`; create a test deck via admin API (1 MC with 4 options, 1 WC with `wordsPerSubmission:3`); `live/start` on the MC slide.
2. **Presenter:** open 1 presenter WS; record every `tick` (`seq`, arrival time, aggregates).
3. **Audience ramp:** open `--audience` WS at `--ramp`/s; record connect latency, 503s, errors. Hold all open.
4. **Join:** `POST join` for each participant (names drawn from a Thai+English list, e.g. `สมชาย 1234`, `Alice 77`).
5. **MC storm:** each participant votes once at a random time in `[0, window]`, random option, then 10 % change their answer (if allowed). Record latency per request and response codes.
6. **Slide change fan-out:** `live/state { activeSlideId: wc }` at `T0`; measure time until *every* audience socket receives `state` with the new slide (p50/p95/p99/max).
7. **WC storm:** each participant submits `--words` words from a corpus designed to exercise normalization: variants of the same word with zero-width spaces, tone-mark misordering (ก่ิ vs กิ่), `ํา` vs `ำ`, `เเ` vs `แ`, fullwidth/upper/lower case Latin, Thai digits, plus random unique words to grow distinct keys.
8. **Abuse probes (small):** oversized body (expect 413), bad token (401), voting when locked (409), burst 20 votes from one participant (expect 429s), audience WS sending a frame (expect close 1008).
9. **Settle & verify** (wait 1 s > tick + flush):
   - `GET /results` MC counts **sum == accepted MC selections** (accounting for changes); per-option counts equal the loadtest's own tally.
   - WC `totalEntries == accepted entries`; each normalization variant group collapsed into the expected single key; `distinctWords` == expected.
   - Last presenter `tick` aggregates **equal** `/results` (presenter consistency).
   - Presenter tick interval: median ≈ 200 ms, p99 < 400 ms during storms.
   - Restart-free durability: count lines in the session NDJSON (via `/api/metrics` `log.recordsWritten`) == accepted records.
   - No 5xx; zero unexpected WS closes.
10. **Report:** console table + JSON (`--report`), exit code `1` on any failed assertion.

### 15.3 Other scenarios
| Scenario | Purpose |
|----------|---------|
| `ws-only` | Pure connection capacity: open N audience sockets, hold 5 min, measure RSS/heartbeat overhead and fan-out latency of 10 state changes. |
| `mc` / `wc` | Single storm for quick iteration. |
| `soak` | `--duration` minutes at moderate load (e.g. 3,000 participants, 1 vote/participant/min, `--churn 5`), watch RSS growth (< 10 % after warm-up), FD count stable, no event-loop degradation. |
| `restart` | During a storm, the operator (or `--server-cmd` child process mode) sends `SIGTERM` and restarts the server: verify clients reconnect spread over the jitter window (no single-second spike > 25 % of clients), and post-restart `/results` == accepted-before-shutdown (replay correctness, zero lost acknowledged votes). |

### 15.4 Server metrics (`GET /api/metrics`, `server/metrics.ts`)
```ts
interface MetricsSnapshot {
  uptimeS: number; rssMB: number; heapUsedMB: number;
  eventLoop: { p50Ms: number; p99Ms: number; maxMs: number };   // perf_hooks.monitorEventLoopDelay({ resolution: 10 })
  elu: number;                                                   // performance.eventLoopUtilization() over last 5 s
  ws: { audience: number; presenter: number; rejected: number };
  http: { inflight: number; rps10s: number; status: Record<string, number> };
  votes: { accepted: number; rejected: Record<ErrorCode, number> };
  log: { pendingLines: number; recordsWritten: number; lastFlushMs: number };
  ticks: { avgMs: number; maxMs: number; lastSeq: number };
  fds?: number;                                                  // from /dev/fd count when available
}
```
(Bun: `monitorEventLoopDelay` is guarded with try/catch → fields become `null`.)

### 15.5 Acceptance thresholds (host: the event laptop, Node 22, prod build)
| Tier | Load | Pass criteria |
|------|------|---------------|
| T1 | 1,000 participants + 1,000 WS, burst window 2 s | 0 errors; vote p99 < 100 ms; fan-out p99 < 200 ms; EL p99 < 30 ms |
| T2 | 5,000 + 5,000, window 5 s | 0 errors; vote p99 < 200 ms; fan-out p99 < 500 ms; EL p99 < 50 ms |
| T3 | 10,000 + 10,000, window 10 s | error rate < 0.1 % (only 429/503 by design, retried successfully); vote p99 < 300 ms; fan-out p99 < 1 s; RSS < 1 GB; ELU < 0.85; **0 lost acknowledged votes** |
| T4 | soak 30 min @ 3,000, churn 5 %/min | RSS stable (±10 %), no FD leak, ticks steady |
| T5 | restart during T2 storm | full recovery; counts match; reconnect spread over ≥ 5 s |

### 15.6 Running large tests on macOS
- Raise limits for **both** server and load generator shells: `ulimit -n 65536`; `sudo sysctl -w kern.maxfiles=200000 kern.maxfilesperproc=100000 kern.ipc.somaxconn=4096`.
- Ephemeral ports: macOS range `49152–65535` (~16k) **per (source IP, destination)** tuple. For > 15k sockets from one machine add loopback aliases (`sudo ifconfig lo0 alias 127.0.0.2 up` …) and pass `--source-ips`; or run `loadtest.mjs --shard i/n` from several machines against the LAN IP.
- The load generator itself is CPU-heavy; use `--workers` ≈ cores − 1 and, for T3, prefer a second machine so the server isn't competing for CPU.
- Loopback is exempt from per-IP limits (§10.3), so a single-host test isn't throttled; multi-machine tests should set `MAX_WS_PER_IP` high or set `LOADTEST_ALLOW_IPS=10.131.26.0/24` (env, documented as test-only).
- `scripts/lan-info.mjs` prints current `ulimit -n`, `somaxconn`, detected IPs, and warnings.

### 15.7 Unit tests (Vitest)
`tests/normalize.test.ts` (all examples in §11.2 + grapheme counts), `aggregator.test.ts` (MC change/delete/reset invariants: `sum(counts) == Σ current choices`), `ingest.test.ts` (every error code), `csv.test.ts` (BOM, CRLF, quotes, `=SUM()` guard, Thai round-trip), `replay.test.ts` (torn last line, replay == live state).

---

## 16. Configuration, scripts & operations

### 16.1 Environment variables (`server/config.ts`, documented in `.env.example`)
| Var | Default | Meaning |
|-----|---------|---------|
| `PORT` | `3000` | single port |
| `HOST` | `0.0.0.0` | bind address |
| `PUBLIC_BASE_URL` | – | overrides detected join base URL (e.g. `http://10.131.26.229:3000`) |
| `DATA_DIR` | `./data` | persistence root |
| `ADMIN_PIN` | – | enables non-loopback admin via PIN |
| `MAX_AUDIENCE_WS` | `15000` | audience socket cap |
| `MAX_PRESENTER_WS` | `64` | presenter socket cap |
| `MAX_WS_PER_IP` | `20` | per non-loopback IP |
| `MAX_PARTICIPANTS` | `20000` | per session |
| `PRESENTER_TICK_MS` | `200` | coalescing interval |
| `FLUSH_INTERVAL_MS` | `250` | NDJSON batch interval |
| `EXPORT_TZ` | `Asia/Bangkok` | CSV local time column |
| `TRUST_PROXY` | `false` | never trust `X-Forwarded-For` unless true |
| `LOADTEST_ALLOW_IPS` | – | CIDR list exempt from per-IP limits (testing only) |
| `LOG_LEVEL` | `info` | `debug|info|warn|error` |

### 16.2 package.json scripts
```jsonc
{
  "scripts": {
    "dev":        "tsx watch server/index.ts --dev",            // Express + Vite middleware, one port, HMR
    "build":      "vite build && npm run build:server && node scripts/precompress.mjs",
    "build:server": "esbuild server/index.ts --bundle --platform=node --target=node22 --format=esm --packages=external --outfile=dist-server/index.js",
    "start":      "node dist-server/index.js",                   // production (serves dist/ from memory)
    "start:bun":  "bun server/index.ts",                         // Bun runtime (uses dist/ if built)
    "typecheck":  "tsc -p tsconfig.json --noEmit && tsc -p tsconfig.server.json --noEmit",
    "test":       "vitest run",
    "loadtest":   "node scripts/loadtest.mjs",
    "lan":        "node scripts/lan-info.mjs",
    "seed":       "node scripts/seed-demo.mjs"
  }
}
```
Mode selection: `--dev` flag ⇒ Vite middleware; otherwise production static cache from `dist/` (startup error with a helpful message if `dist/` is missing).

### 16.3 Startup banner
On listen, print:
```
MentiLive ready
  Local:    http://localhost:3000
  Network:  http://10.131.26.229:3000   ← phones use this (QR)
  Data:     ./data   Admin: loopback only (set ADMIN_PIN to allow remote)
  Limits:   ulimit -n = 65536  (warn if < 20000)
```

### 16.4 Bun compatibility notes
- Uses only `node:http`, `node:fs/promises`, `node:crypto`, `node:os`, `node:path`, `node:perf_hooks`, `ws` — all supported by Bun's Node compatibility layer.
- `ws` server with `noServer` + `handleUpgrade` must be smoke-tested on Bun 1.4.x (`scripts/loadtest.mjs --scenario mc --participants 200`) before each release; Node remains the reference runtime for capacity numbers.
- Guard Node-only diagnostics (`monitorEventLoopDelay`, `eventLoopUtilization`) with feature detection.

---

## 17. Implementation milestones & file ownership

Suggested split so parallel implementers never edit the same files:

| Milestone | Files | Done when |
|-----------|-------|-----------|
| **M0 Scaffold** | `package.json`, tsconfigs, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.env.example`, `.gitignore`, `src/main.tsx`, `src/index.css`, `src/App.tsx` (route stubs) | `npm run dev` serves a page on `0.0.0.0:3000`; `npm run build && npm start` works |
| **M1 Shared core** | `shared/*`, `tests/normalize.test.ts` | types/protocol compile on both sides; normalization tests green |
| **M2 Server core** | `server/**` (except export), `tests/aggregator|ingest|replay.test.ts` | all REST/WS endpoints per §8–9; replay works; metrics endpoint |
| **M3 Export** | `server/export/csv.ts`, `server/http/routes/export.ts`, `tests/csv.test.ts` | Excel opens Thai CSV correctly |
| **M4 Editor UI** | `src/pages/DeckListPage.tsx`, `EditorPage.tsx`, `src/components/editor/**`, `src/hooks/useDeck|useAutosave.ts` | create/edit/reorder slides, responses tab, export, present button |
| **M5 Results & Presentation UI** | `src/components/results/**`, `src/wordcloud/**`, `src/components/present/**`, `src/pages/PresentPage.tsx`, `src/stores/presenterStore.ts` | QR with LAN URL; live MC/WC; feed; controls; no Thai clipping |
| **M6 Participant UI** | `src/pages/JoinPage.tsx`, `src/components/participant/**`, `src/stores/roomStore.ts`, `src/lib/*` | full phone flow on a real device over Wi-Fi |
| **M7 Load & verify** | `scripts/*.mjs` | T1–T3 pass on the event laptop (§15.5) |

Integration contract between milestones = `shared/types.ts` + `shared/protocol.ts` (M1 lands first; changes require a board announcement).

---

## 18. Decision log

| # | Decision | Alternatives considered | Reason |
|---|----------|------------------------|--------|
| D1 | Single port, `0.0.0.0`, Vite middleware in dev | separate Vite dev port + proxy | One origin for QR in dev and prod; no CORS; one firewall rule |
| D2 | Votes via HTTP POST | votes over WS | Stateless, idempotent retries, polling fallback, simpler load tests, audience WS read-path stays empty |
| D3 | Audience WS = state only; presenter WS = 200 ms ticks | broadcast every vote to everyone | Removes O(N × votes) fan-out — the #1 scalability killer |
| D4 | In-memory aggregates + NDJSON event log + atomic JSON decks | SQLite (native addon), LowDB | Zero native deps; O(1) writes; crash-safe; replay = same code path |
| D5 | `perMessageDeflate: false` | compression on | RAM/CPU per socket; frames are tiny |
| D6 | Raw `node:http` fast-path for 4 participant routes, Express for the rest | Express everywhere / Fastify | Hot path without middleware; Express ergonomics for CRUD as requested |
| D7 | HMAC stateless participant tokens | server sessions / cookies | No lookup per vote; session reset invalidates naturally |
| D8 | Loopback-only admin by default, optional PIN | full auth | LAN event tool; phones can never reach editor APIs |
| D9 | Custom SVG word cloud with ink-bound canvas measurement, no rotation | d3-cloud / wordcloud2.js | Those clip Thai stacked vowels/tone marks; SVG baseline control fixes it |
| D10 | NFC + targeted Thai repairs; never NFKC | NFKC | NFKC corrupts SARA AM (ำ) |
| D11 | 6-digit numeric room code per deck | alphanumeric | Fast entry on phone numeric keypad; matches UX spec ("123 456") |
| D12 | CSV with BOM + CRLF + formula guard, streamed | XLSX library | Excel-compatible Thai without heavy deps; safe; memory-flat |
| D13 | Client-side QR (SVG) with server-provided LAN candidates + override | server-rendered PNG | Zero server CPU; presenter can fix wrong interface instantly |
| D14 | Self-hosted Sarabun + Plus Jakarta Sans via @fontsource | Google Fonts CDN | Works offline on LAN; consistent metrics for cloud measurement |

---

## 19. Vercel Serverless & Edge Scalability Addendum

> **Precedence:** this section **supersedes** earlier sections wherever they conflict. MentiLive ships in two modes: **Vercel** (`qaworld.vercel.app`) and **local Node.js**. Both run the *same* Express app and the *same* client.

### 19.1 Deployment modes
| | **Local Node** (`npm run dev` / `npm start`) | **Vercel** (`qaworld.vercel.app`) |
|---|---|---|
| Entry | `server/index.ts` → `createApp()` + `app.listen(3000, '0.0.0.0')`; prod also serves `dist/` + SPA fallback | `api/index.ts` → `export default createApp()` (one `@vercel/node` function); `dist/` served by Vercel CDN |
| HTTP framework | **Express 4** (`^4.21.2`) — replaces Express 5 from §2 | same |
| Data store | `UpstashRedisStore` if Redis env is set, else `MemoryFileStore` (persists JSON/NDJSON to `DATA_DIR`) | `UpstashRedisStore` (**required for correctness**); `MemoryFileStore` fallback = per-instance memory, nothing persisted, demo only |
| Live transport | HTTP polling (§19.5–19.6); WS layer (§5.3–5.6, §9) is a **deferred, local-only enhancement** | HTTP polling (Vercel functions cannot hold WebSockets) |
| Admin gate | loopback or `ADMIN_PIN` cookie | **`ADMIN_PIN` required** (no loopback on Vercel); if unset, admin routes return `503 ADMIN_PIN_REQUIRED` |
| HMAC secret | `MENTI_SECRET` env, else `data/secret.json` | **`MENTI_SECRET` env required** (read-only filesystem) |
| Client IP | `req.socket.remoteAddress` | `x-real-ip` / first `x-forwarded-for` hop (set by Vercel; trusted only when `process.env.VERCEL`) |

**One code path:** v1 uses the same polling transport in both modes, so behaviour seen in local testing matches production. Votes are still stateless `POST`s (§5.2).

### 19.2 Dual-mode `DataStore`
`server/store/` (owned by the server implementer) exposes one async interface. The rest of the server never touches Redis or files directly.

```ts
export type StorageMode = 'redis' | 'memory';           // exported from shared/types.ts

export interface DataStore {
  readonly mode: StorageMode;
  readonly persistent: boolean;                          // false for memory on Vercel
  // decks
  listDecks(): Promise<DeckSummary[]>;
  getDeck(id: DeckId): Promise<Deck | null>;
  getDeckIdByCode(code: RoomCode): Promise<DeckId | null>;
  saveDeck(deck: Deck, expectedVersion?: number): Promise<Deck>;   // throws VERSION_CONFLICT
  deleteDeck(id: DeckId): Promise<void>;
  // participants & submissions (atomic per call)
  addParticipant(deckId: DeckId, sessionId: SessionId, p: Participant): Promise<void>;
  renameParticipant(deckId: DeckId, sessionId: SessionId, pid: ParticipantId, name: string): Promise<void>;
  submit(input: SubmitCommand): Promise<SubmitOutcome>;          // validates per-participant rules atomically
  deleteSubmission(deckId: DeckId, sessionId: SessionId, id: SubmissionId): Promise<boolean>;
  resetSlide(deckId: DeckId, sessionId: SessionId, slideId: SlideId): Promise<void>;
  // reads
  getVersion(deckId: DeckId): Promise<number>;                   // cheap: 1 GET
  getAggregates(deckId: DeckId, sessionId: SessionId, slideIds: SlideId[]): Promise<Record<SlideId, SlideAggregate>>;
  getFeed(deckId: DeckId, sessionId: SessionId, limit: number): Promise<FeedItem[]>;
  listSubmissions(q: SubmissionQuery): Promise<{ items: SubmissionRecord[]; nextCursor: string | null; total: number }>;
  countParticipants(deckId: DeckId, sessionId: SessionId): Promise<number>;
  touchOnline(deckId: DeckId, pid: ParticipantId): Promise<void>;
  countOnline(deckId: DeckId, windowMs: number): Promise<number>;
  // rate limiting (shared across serverless instances)
  hit(bucketKey: string, limit: number, windowS: number): Promise<{ allowed: boolean; retryAfterS: number }>;
}
```

**Selection** (`server/store/index.ts`, evaluated once per process/instance):
1. `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` → `UpstashRedisStore`.
2. else `KV_REST_API_URL` + `KV_REST_API_TOKEN` (Vercel KV / Marketplace Upstash naming) → `UpstashRedisStore`.
3. else `MemoryFileStore` — local: in-memory aggregates (§6.1) + atomic JSON / batched NDJSON (§7) under `DATA_DIR`; on Vercel (`process.env.VERCEL`): memory only (`persistent:false`).

**Exposure:** `GET /api/health` → `{ ok, uptimeS, version, storageMode, persistent }`; `GET /api/server-info` → adds `storageMode`, `persistent`, `storageWarning?: string` (e.g. "Memory mode on Vercel: results are not shared between instances and will be lost"). The presenter/editor shows a warning banner when `storageMode === 'memory' && !persistent`.

### 19.3 `UpstashRedisStore` (zero dependencies)
- Uses global `fetch` against the Upstash REST API. Single command: `POST ${url}` with body `["HINCRBY","k","f","1"]`; batch: `POST ${url}/pipeline` with body `[[…],[…]]`; header `Authorization: Bearer ${token}`. Responses are `{ result }` / `[{ result }|{ error }]`. No `@upstash/redis`, no `ioredis`.
- Multi-step per-participant rules (MC change-answer, WC duplicate/limit checks) run as **one `EVALSHA`** (falling back to `EVAL` on `NOSCRIPT`) so they stay atomic across concurrent serverless instances. Pure reads use `/pipeline`.
- All keys are hash-tagged by deck `{d}` and namespaced `ml:`. Session-scoped keys get `EXPIRE 30d`, refreshed on write.

| Key | Type | Contents |
|-----|------|----------|
| `ml:decks` | ZSET | deckId → updatedAt |
| `ml:deck:{d}` | STRING | Deck JSON (version check in Lua: compare-and-set) |
| `ml:code:<code>` | STRING | deckId |
| `ml:ver:{d}` | STRING (INCR) | **live version**; bumped on every accepted submission, deletion, reset, live-state or active-slide edit |
| `ml:p:{d}:<s>` | HASH | pid → `{"name","joinedAt"}` JSON |
| `ml:online:{d}` | ZSET | pid → last ping ms (trimmed by `ZREMRANGEBYSCORE` on read) |
| `ml:mc:{d}:<s>:<slide>` | HASH | optionId → count, plus `_sel` (total selections) |
| `ml:mca:{d}:<s>:<slide>` | HASH | pid → current choiceIds JSON (change-answer & respondents = `HLEN`) |
| `ml:wc:{d}:<s>:<slide>` | ZSET | key → count (`ZREVRANGE 0 99 WITHSCORES` = top 100) |
| `ml:wct:{d}:<s>:<slide>` | HASH | key → first-seen display text (`HSETNX`) |
| `ml:wcp:{d}:<s>:<slide>` | HASH | pid → `{"n":submissions,"k":[keys…]}` JSON (dupes/limits; respondents = `HLEN`) |
| `ml:wcn:{d}:<s>:<slide>:<key>` | LIST | last 50 names for the tooltip (`LPUSH` + `LTRIM`) |
| `ml:sub:{d}:<s>` | HASH | submissionId → SubmissionRecord JSON |
| `ml:subi:{d}:<s>:<slide>` | ZSET | submissionId → submittedAt (pagination, newest first) |
| `ml:cid:{d}:<s>:<pid>` | STRING | last client submission ids (idempotency, `EX 3600`) |
| `ml:feed:{d}:<s>` | LIST | FeedItem JSON, `LPUSH` + `LTRIM 0 199` |
| `ml:rl:<bucket>:<window>` | STRING | fixed-window rate-limit counter (`INCR` + `EXPIRE`) |

Typical cost: **join** = 1 EVAL; **vote** = 1 EVAL (validate + mutate + feed + `INCR ver` + record); **presenter poll unchanged** = 1 `GET`; **presenter poll changed** = 1 pipeline (~4 + 2 per slide commands). Check the Upstash plan's request/command quota before large events (10k participants × ~5 interactions ≈ 50k–100k commands).

### 19.4 Participant routes (renamed; supersede §8.7)
Path segment `:code` is the 6-digit room code (the "live session" in URL terms; not the results-epoch `SessionMeta`).

| Method & path | Cache | Purpose |
|---|---|---|
| `GET /api/sessions/:code/state` | **`Cache-Control: public, s-maxage=1, stale-while-revalidate=2`** | `{ ok, room: PublicRoomState }` — identical for every caller |
| `POST /api/sessions/:code/join` | `no-store` | `{ name, participantId?, token? }` → `{ ok, participantId, token, name, room }` |
| `POST /api/sessions/:code/responses` | `no-store` | same body/response as §8.7 (Bearer token, `clientSubmissionId`) |
| `GET /api/sessions/:code/me?slideId=` | `private, no-store` | own status for a slide; call on page load / re-join only |
| `POST /api/sessions/:code/ping` | `no-store` | `{}` with Bearer token → `204`; feeds `onlineParticipants`; every 60 s ± 15 s jitter while the page is visible |

### 19.5 Edge-cached audience sync
- Phones poll `GET /api/sessions/:code/state` every **2 s ± 500 ms jitter** (pause when `document.hidden`; immediate poll on `visibilitychange`/`online`).
- **The URL must be byte-identical for all clients** (no `?t=`, no `?v=`, no auth header, no cookies on this route; the response sets no `Set-Cookie` and has no `Vary` other than `Accept-Encoding`). Vercel's Edge CDN then serves one cached object per region and the function runs about **once per second per region per room**, whatever the audience size: 10,000 phones ≈ 5,000 req/s at the edge, ≈ 1 req/s at the origin.
- Clients drop responses whose `room.v` ≤ their current `v`. Personal state (what I already answered) lives in `localStorage` and in the `POST /responses` reply, never in this response.
- Staleness budget: ≤ 1 s fresh + ≤ 2 s stale-while-revalidate ⇒ a slide change reaches phones within ~2–4 s on Vercel. Locally the same route also sends `ETag: "v<ver>"` and answers `If-None-Match` with `304`; the client poll interval drops to 1 s when `location.hostname` is a LAN/loopback address.
- Votes are never cached; a vote for a slide that changed during the stale window gets `409 SLIDE_NOT_ACTIVE`, and the client refreshes state immediately.

### 19.6 Versioned presenter live endpoint
`GET /api/decks/:id/live?v=<lastVersion>[&slides=all]` (🔒, `Cache-Control: no-store`). It replaces the presenter WS `tick`/`snapshot` (§9.2) in v1.

```ts
export type LiveResponse =
  | { ok: true; changed: false; version: number; onlineParticipants: number }
  | { ok: true; changed: true; version: number; onlineParticipants: number;
      participants: number;                          // joined in active session
      deckVersion: number; live: LiveState; sessionId: SessionId;
      slideStates: Record<SlideId, SlideRuntimeState>;
      aggregates: Record<SlideId, SlideAggregate>;   // active slide only, or all slides with slides=all (editor)
      feed: FeedItem[];                              // newest ≤ 50; client de-dupes by submissionId
      storageMode: StorageMode };
```
- Server reads `ml:ver:{d}` (or the in-memory counter) first; if it equals `v` it returns the **unchanged** shape (1 Redis command, ~100 bytes). `onlineParticipants` is cached per instance for 5 s.
- Presenter polls every **1,000 ms on Vercel** and every **300 ms locally** (`PRESENTER_POLL_MS`), with ±10 % jitter. Sends the next request only after the previous one finishes (no overlap). On error it backs off 1 s → 2 s → 4 s (max 8 s) and shows a "reconnecting" chip.
- **Coalescing comes from the version counter.** Any number of votes between two polls produce one `changed` payload, the same idea as the 200 ms tick in §5.4, without a server timer (serverless has none).
- When `deckVersion` changes, the client re-fetches `GET /api/decks/:id` so multi-window editor/projector sync keeps working.

### 19.7 Express 4 app, `api/index.ts`, `vercel.json`
```ts
// server/app.ts — shared by both modes (no listen, no static serving here)
export function createApp(): express.Express { /* json(limit), routes, error handler */ }

// api/index.ts — Vercel function entry
import { createApp } from '../server/app.js';
export default createApp();            // @vercel/node accepts an Express app as the default export

// server/index.ts — local entry
import { createApp } from './app.js';
const app = createApp();               // + express.static('dist') & SPA fallback when NODE_ENV=production
app.listen(PORT, '0.0.0.0', printBanner);
```
Express 4 does not catch rejected promises. Every async route is wrapped with `ah(fn)` (`(req,res,next) => fn(req,res,next).catch(next)`), and one error middleware maps `ApiError` to the §8.1 envelope.

```jsonc
// vercel.json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "npm run build",
  "outputDirectory": "dist",
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api/index" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```
Vercel serves files from `dist/` (hashed `/assets/*`, fonts) **before** applying rewrites, so the SPA fallback only catches client routes (`/join/123456`, `/present/123456`, `/edit/…`). The original URL is preserved in `req.url`, so Express routes see `/api/...` paths.

### 19.8 Module & import convention
- `"type": "module"` everywhere. **Relative imports in `shared/`, `server/`, `api/` (and, for consistency, `src/`) use explicit `.js` extensions**, e.g. `import { LIMITS } from '../shared/constants.js'`.
- Why: `@vercel/node` emits per-file ESM that Node executes, and Node's ESM resolver needs extensions. TypeScript (`moduleResolution: "Bundler"`), Vite and tsx all map `./x.js` to `./x.ts`, so one convention works in every toolchain.
- `shared/` stays isomorphic. It may use web-standard globals (`globalThis.crypto.getRandomValues`, `Intl`) but no `node:*` modules and no DOM APIs.

### 19.9 Local dev topology (updates D1 for dev only)
- `npm run dev` = `concurrently` running **API** (`tsx watch server/index.ts`, port 3000) and **Vite** (port 5173, `server.host: true`, proxy `/api → http://localhost:3000`).
- Phones in dev load the app from `http://<LAN-IP>:5173`, so the QR builds its join URL from the **server-reported LAN IP + `location.port`** (`src/lib/serverInfo.ts`). `npm start` (prod local) is still a single port, 3000, serving `dist/` plus the API. On Vercel the join base is `location.origin` (`https://qaworld.vercel.app`) unless overridden.

### 19.10 Serverless-specific limits & safety
- **Rate limiting** uses `store.hit()`: Redis fixed windows (`INCR` + `EXPIRE`) shared across instances, with the §10.3 values; in-memory buckets in memory mode.
- **Bodies:** `express.json({ limit: '2kb' })` on participant routes, `256kb` on admin routes (well under Vercel's 4.5 MB request limit).
- **Cold starts:** the store is created lazily at module scope and Lua SHA1s are cached per instance. No boot-time replay on Vercel (Redis already holds aggregates).
- **CSV export** on Vercel streams from `ml:sub:*` via `HSCAN`, inside the function's max duration. Sessions above ~200k submissions should be exported locally.
- **Fonts and assets** come from the CDN with `immutable` caching. Join-chunk budget is unchanged (≤ 60 KB gz).

### 19.11 Decision log additions
| # | Decision | Reason |
|---|----------|--------|
| D15 | Polling transport in both modes for v1 (WS deferred) | Vercel has no WebSockets; one code path keeps local tests representative |
| D16 | Edge-cached, user-agnostic audience state (`s-maxage=1, swr=2`) | The CDN absorbs audience polling; origin load stays O(regions), not O(participants) |
| D17 | Version-gated presenter endpoint | Replaces server-timer coalescing; an unchanged poll costs 1 Redis `GET` |
| D18 | Upstash REST via `fetch` + Lua, no SDK | Zero dependencies, works in Node 22, Bun and Vercel; atomic multi-instance rules |
| D19 | Express 4.21 + `.js` relative imports | `@vercel/node` compatibility; one import convention for Vite, tsx and Node ESM |
