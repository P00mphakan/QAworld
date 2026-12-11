# MentiLive — UX/UI Design Specification

> Status: implementation-ready design spec (phase 1). Companion to `docs/ARCHITECTURE.md`.
> Scope: **only two slide types — Word Cloud (WC) and Multiple Choice (MC).**
> Primary event context: bilingual Thai + English live events (e.g. **DENT CMU OPEN HOUSE**), projected on a large screen, with hundreds to thousands of phones joining by QR.

---

## 0. Design Principles

| # | Principle | What it means in practice |
|---|-----------|---------------------------|
| P1 | **Canvas first, chrome last** | Like Mentimeter (ref. screenshots #1, #3): a clean white 16:9 slide on a soft grey workspace. UI chrome is quiet, thin and greyscale; colour is reserved for content (words, bars, names). |
| P2 | **Thai is a first-class script** | Every text container is sized for Thai stacked marks (above-vowels + tone marks, e.g. `รู้สึก`, `ที่`, `น้ำ`, and below-vowels `ุ ู`). No clipping, ever. Minimum line-heights are tokens, not suggestions. |
| P3 | **What you edit is what you present** | The editor canvas and the presentation stage render the **same `<SlideStage>` component** with the same 1920×1080 reference coordinate system, scaled by container query units. |
| P4 | **Names are celebrated, charts stay clean** | Participant names appear in a dedicated live feed rail and in tooltips — never painted onto bars or inside the word cloud itself. |
| P5 | **Phone flow in ≤ 3 taps** | Scan → name → answer. The join route is tiny, loads instantly on venue Wi-Fi, and remembers the name. |
| P6 | **Native platform over custom widgets** | `<dialog>` + `showModal()`, native form validation, native radio/checkbox inputs, `:user-invalid`, container queries, `prefers-reduced-motion`. |
| P7 | **Projector-proof** | Colours tested for WCAG contrast on white, warm and dark themes; minimum word size and bar labels readable from the back of a lecture hall. |

---

## 1. Visual Design System & Tokens

All tokens are CSS custom properties declared in `src/styles/tokens.css` and exposed to Tailwind v4 via `@theme`. Presentation themes override a subset of tokens via `[data-theme="light|warm|dark"]` on the `<SlideStage>` root (not on `<html>`), so the editor UI stays light while previewing a dark slide.

### 1.1 Colour — UI (application chrome, always light)

| Token | Hex | Usage | Contrast |
|-------|-----|-------|----------|
| `--ml-canvas` | `#FFFFFF` | Slide canvas, cards, header, inspector, dialogs | — |
| `--ml-workspace` | `#F2F3F5` | Editor workspace behind the canvas, slide strip background, mobile page bg | — |
| `--ml-surface-hover` | `#EBECEF` | Hover pill in lists / picker items (ref. screenshot #2 "Scales" hover) | — |
| `--ml-surface-pressed` | `#E2E4EA` | Pressed state, selected list row | — |
| `--ml-ink` | `#101834` | Primary text | 17.5:1 on white |
| `--ml-ink-2` | `#4A5068` | Secondary text, labels | 8.0:1 on white |
| `--ml-muted` | `#5F657A` | Helper text, section headings ("Interactive questions"), placeholders | 5.8:1 on white, 5.2:1 on workspace |
| `--ml-divider` | `#E2E4EA` | Decorative 1px dividers only (not component boundaries) | 1.27:1 (decorative) |
| `--ml-border-field` | `#8A90A6` | Form-field borders, toggles off-state (WCAG 1.4.11 needs ≥3:1) | 3.2:1 on white |
| `--ml-primary` | `#4353D6` | Primary buttons, focus ring, selected slide thumbnail border, links | 6.1:1 on white; white text on it 6.1:1 |
| `--ml-primary-hover` | `#3644C0` | Primary hover | — |
| `--ml-primary-pressed` | `#2C38A6` | Primary active | — |
| `--ml-primary-soft` | `#ECEEFE` | Selected chip bg, active tab bg, info banners | — |
| `--ml-primary-ring` | `#C9CDF6` | Inline-editable title hover border (ref. screenshot #3 lavender border) | decorative |
| `--ml-accent` | `#C73B34` | Brand coral (logo mark, "LIVE" dot, destructive accents) | 5.1:1 on white |
| `--ml-success` | `#177A4C` | Submitted check, "online" dot, saved status | ≥4.8:1 |
| `--ml-warning` | `#A65F00` | Localhost warning, reconnecting | 4.9:1 |
| `--ml-danger` | `#B42318` | Delete, validation error text & border | 6.6:1 |
| `--ml-danger-soft` | `#FDECEA` | Error message bg | — |
| `--ml-scrim` | `rgb(16 24 52 / 0.48)` | `::backdrop` for dialogs | — |

**Brand mark:** "MentiLive" wordmark top-right of every slide (ref. screenshot #1, #3 "Menti" logo position). Mark = two rounded rectangles: coral `#C73B34` + primary `#4353D6`, wordmark in `--ml-ink` (Plus Jakarta Sans 700). Height on stage: `44u` (see §1.8 for `u`).

### 1.2 Colour — Presentation Themes

Three themes. Each theme defines stage tokens; WC/MC palettes are per theme (§1.3, §1.4).

| Token | Light "Clean" (default) | Warm "Open House" | Dark "Auditorium" |
|-------|-------------------------|-------------------|-------------------|
| `--stage-bg` | `#FFFFFF` | `#FFF8EF` | `#0E1124` |
| `--stage-surface` (QR card, feed cards) | `#FFFFFF` + border | `#FFFFFF` | `#171A30` |
| `--stage-border` | `#E2E4EA` | `#EFE2D0` | `#2A2E4A` |
| `--stage-ink` (title, labels) | `#101834` | `#3A2A1E` | `#F4F5FA` |
| `--stage-ink-2` (meta, counters) | `#4A5068` | `#6B5646` | `#B7BCD0` |
| `--stage-track` (empty bar track) | `#F2F3F5` | `#F6EADB` | `#1E2240` |
| `--stage-joinbar-bg` | `#F2F3F5` | `#F8EBDB` | `#171A30` |
| `--stage-accent` (code highlight) | `#4353D6` | `#B4462B` | `#8C9BFF` |
| `--stage-focus` | `#4353D6` | `#B4462B` | `#8C9BFF` |

Contrast verified: stage ink ≥ 13:1 on its bg for all themes; ink-2 ≥ 6.5:1.

### 1.3 Word Cloud Palette — "pastel to vibrant"

Ref. screenshot #3: the editor shows **sample** words in soft pastels. MentiLive keeps that look for preview/sample data and switches to the **vibrant** set the moment real responses exist. This is a deliberate signal: *pastel = placeholder, vibrant = live audience*.

Colour assignment: deterministic `hash(normalizedWord) % 8` so a word keeps its colour across re-layouts and across presenter/editor views. The **top-ranked word** always uses slot 1 (theme accent) for emphasis.

**Light theme** (all vibrant colours ≥ 4.2:1 on white, i.e. pass for large text at any WC size because min word size is ≥ 28u ≈ large text):

| Slot | Vibrant (live) | Contrast | Pastel (sample/preview) |
|------|----------------|----------|-------------------------|
| 1 Indigo | `#4353D6` | 6.1 | `#C9CDF6` |
| 2 Coral | `#C73B34` | 5.1 | `#F2C9C4` |
| 3 Slate | `#4A5068` | 8.0 | `#C8CAD6` |
| 4 Rose | `#B0406E` | 5.5 | `#EBC6D3` |
| 5 Teal | `#0F7F72` | 4.9 | `#BFE3DD` |
| 6 Amber | `#A65F00` | 4.9 | `#F1DDBB` |
| 7 Violet | `#7A4BD0` | 5.6 | `#DCCDF5` |
| 8 Ocean | `#1F6FB8` | 5.2 | `#C3DCF2` |

**Warm theme** (on `#FFF8EF`): `#B4462B` (terracotta), `#8A5A00` (honey), `#2F6F5E` (sage), `#A23B5C` (berry), `#5B4BA8` (plum), `#7A4E2D` (cocoa), `#2E6497` (denim), `#6B7A1E` (olive). All ≥ 4.5:1. Pastels: same hues at ~25% saturation/90% lightness.

**Dark theme** (on `#0E1124`): `#8C9BFF`, `#FF8A80`, `#5EE0C8`, `#FFB86B`, `#D59BFF`, `#7CC7FF`, `#FF8FC0`, `#C6E86B`. All ≥ 7.3:1. Pastels: same hues at 35% opacity.

Pastel sample words are decorative (`aria-hidden="true"`) and carry a "ตัวอย่าง · Sample" chip on the canvas so nobody mistakes them for data.

### 1.4 Multiple Choice Bar Palette

Bars use the theme's WC vibrant palette **in order** (option 1 → slot 1, option 2 → slot 2, …; max 8 options = 8 slots). Each option shows a colour dot in the inspector so presenters can see the mapping. Option labels and values are always drawn in `--stage-ink` (never in the bar colour) to keep contrast independent of palette.

- Bar fill: palette colour, 100% opacity. Bars are graphics; all slot colours ≥ 3:1 vs stage bg (WCAG 1.4.11).
- Bar track (0-state ghost): `--stage-track`, full chart height, so an empty chart still reads as "a chart".
- "Leading" option: no special colour (keeps it neutral), but its value label gets weight 700.
- Monochrome option (inspector toggle "ใช้สีเดียว / Single colour"): all bars `--stage-accent`.

### 1.5 Typography

**Families** (self-hosted via `@fontsource`, because events on LAN may have no internet):

```css
--font-sans: "Plus Jakarta Sans", "Sarabun", "Noto Sans Thai", system-ui, -apple-system, "Segoe UI", sans-serif;
--font-thai: "Sarabun", "Noto Sans Thai", "Plus Jakarta Sans", system-ui, sans-serif;
--font-num:  "Plus Jakarta Sans", system-ui, sans-serif; /* + font-variant-numeric: tabular-nums */
```

- Plus Jakarta Sans has **no Thai glyphs**, so with `--font-sans` the browser renders Latin in Jakarta and falls back per-glyph to Sarabun for Thai. Mixed strings like `รู้สึกอย่างไรที่ได้เข้าร่วมกิจกรรม DENT CMU OPEN HOUSE` render naturally (ref. screenshot #1).
- Load weights: Jakarta 400/500/600/700/800 (latin subset); Sarabun 400/500/600/700 (thai + latin subsets). `font-display: swap`. Preload only `Sarabun-400-thai` and `Jakarta-500-latin` on `/join` (mobile budget).
- Sarabun's Thai x-height is visually smaller than Jakarta's Latin; apply `size-adjust: 108%` in the Sarabun `@font-face` so mixed lines look even.
- `lang` attributes: `<html lang="th">`; English-only UI strings may carry `lang="en"`. User content inherits `th` (Thai line-breaking dictionary is used by Chrome/Safari for word-wrap).

**Thai line-height rules (non-negotiable):**

| Context | Min `line-height` | Extra rules |
|---------|-------------------|-------------|
| Body / UI text | **1.6** | — |
| Inputs (single line) | **1.5** + `padding-block ≥ 0.5em` | Never fix `height` without padding; use `min-height`. |
| Headings ≥ 24px | **1.35** | `padding-block: 0.08em` on any element with `overflow: hidden` or `text-overflow: ellipsis` |
| Line-clamped text (`-webkit-line-clamp`) | **1.5** | Add `padding-top: 0.12em` so line-1 tone marks are not clipped by the clamp box. |
| Word Cloud words | **1.45** (measured box) | Layout uses measured glyph bounds + 0.12em vertical padding (see §5). |
| Buttons | **1.4** | `min-height` not `height`. |

**UI scale (editor & mobile; rem, 1rem = 16px):**

| Token | Size / line-height | Weight | Use |
|-------|--------------------|--------|-----|
| `--text-xs` | 12 / 18 | 500 | Badges, thumbnail numbers, shortcut hints |
| `--text-sm` | 14 / 22 | 400–500 | Inspector labels, table cells, picker items (ref. #2) |
| `--text-md` | 16 / 26 | 400 | Body, inputs (16px min on mobile prevents iOS zoom) |
| `--text-lg` | 18 / 28 | 600 | Inspector section titles, mobile option cards |
| `--text-xl` | 22 / 32 | 600 | Mobile question text, dialog titles |
| `--text-2xl` | 28 / 40 | 700 | Mobile screen H1 ("ตั้งชื่อของคุณ") |
| `--text-code` | 40 / 52 | 700, `tabular-nums`, `letter-spacing: 0.08em` | Room-code input on mobile |

**Stage scale (presentation & editor canvas; in `u` = 1/1920 of stage width, §1.8):**

| Token | Size / line-height | Weight | Use |
|-------|--------------------|--------|-----|
| `--stage-title` | 64u / 1.35 | 500 | Slide question (ref. #1: regular weight, left-aligned, top-left) |
| `--stage-title-long` | 52u / 1.35 | 500 | Auto-switch when title > 80 chars; > 140 chars → 44u |
| `--stage-joinbar` | 30u / 1.4 | 500 (code 800) | "เข้าร่วมที่ … รหัส 123 456" |
| `--stage-bar-value` | 44u / 1.2 | 700, tabular | Count / % above bar |
| `--stage-bar-label` | 30u / 1.45 | 500 | Option label below bar, max 2 lines |
| `--stage-feed-name` | 24u / 1.45 | 700 | Feed: participant name |
| `--stage-feed-answer` | 26u / 1.5 | 400 | Feed: answer |
| `--stage-counter` | 24u / 1.4 | 600, tabular | Online / responses counters |
| `--stage-wc-min` / `--stage-wc-max` | 28u / 168u | 600 (Latin 600, Thai 600) | Word Cloud size range |
| `--stage-empty` | 36u / 1.5 | 500 | Empty-state hint |

### 1.6 Spacing, Radii, Borders

- **Spacing scale (4px base):** `--sp-0: 0`, `--sp-1: 4px`, `--sp-2: 8px`, `--sp-3: 12px`, `--sp-4: 16px`, `--sp-5: 20px`, `--sp-6: 24px`, `--sp-8: 32px`, `--sp-10: 40px`, `--sp-12: 48px`, `--sp-16: 64px`. Stage uses the same numbers in `u` (e.g. stage padding `72u` horizontal, `56u` top).
- **Radii:** `--r-xs: 4px` (badges), `--r-sm: 8px` (inputs, thumbnails, inline-edit title box ref. #3), `--r-md: 12px` (slide canvas, cards, mobile option cards), `--r-lg: 16px` (dialogs, QR card), `--r-xl: 24px` (mobile bottom sheet), `--r-full: 9999px` (pills, picker hover, chips, toggles). Bars: top corners `12u`, bottom 0.
- **Borders:** 1px default; 2px for selected thumbnail & focused field; focus ring = `outline: 2px solid var(--ml-primary); outline-offset: 2px`.

### 1.7 Elevation (shadows)

| Token | Value | Use |
|-------|-------|-----|
| `--shadow-0` | `0 0 0 1px var(--ml-divider)` | Canvas edge on workspace (ref. #1 — almost flat) |
| `--shadow-1` | `0 1px 2px rgb(16 24 52 / .06), 0 0 0 1px rgb(16 24 52 / .04)` | Cards, thumbnails, mobile option cards |
| `--shadow-2` | `0 4px 12px rgb(16 24 52 / .08), 0 1px 3px rgb(16 24 52 / .06)` | Popovers, tooltips, QR card, floating control bar |
| `--shadow-3` | `0 24px 48px rgb(16 24 52 / .18), 0 4px 12px rgb(16 24 52 / .08)` | Dialogs |
| Dark theme | multiply alpha × 2.5 and add `0 0 0 1px #2A2E4A` | — |

### 1.8 Stage Coordinate System (shared by Editor canvas & Presentation)

```css
.slide-stage {
  container-type: size;            /* inline+block size for cqw/cqh */
  aspect-ratio: 16 / 9;
  --u: calc(100cqw / 1920);        /* 1u = 1px on a 1920×1080 stage */
}
.slide-stage .title { font-size: calc(64 * var(--u)); }
```

- Editor: stage width = available center column, `object-fit: contain` behaviour (max-height respected).
- Presentation: stage fills viewport; if viewport ratio ≠ 16:9, the stage is **letterboxed with `--stage-bg`** (bars of same colour → invisible), so layout never distorts.
- Word Cloud layout runs in the 1920×1080 reference space and is scaled → identical results in editor thumbnail, editor canvas and projector.

### 1.9 Motion

| Token | Value | Use |
|-------|-------|-----|
| `--ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Most UI transitions |
| `--ease-out-expo` | `cubic-bezier(0.16, 1, 0.3, 1)` | Bars growing, word re-layout (FLIP), feed items sliding in |
| `--ease-spring` | `linear(0, 0.5 7%, 1.06 18%, 1.1 22%, 1.02 32%, 0.99 42%, 1)` | New word "pop", submit checkmark |
| `--ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | Exits |
| `--dur-1` | 120ms | Hover, pressed |
| `--dur-2` | 200ms | Tabs, toggles, tooltips |
| `--dur-3` | 320ms | Dialogs open, slide-strip reorder, mobile screen transitions |
| `--dur-4` | 600ms | Bar height change, word cloud re-layout |
| `--dur-5` | 900ms | New-word highlight ring fade |

Rules:
- Presenter broadcasts arrive coalesced (~200ms). Bar/word animations must be **interruptible** (animate to latest target from current value; never queue).
- Slide change on stage: cross-fade 320ms + 16u upward drift of the new title.
- `@media (prefers-reduced-motion: reduce)`: all durations → 0.01ms except opacity fades ≤ 120ms; no spring, no drift, no pulsing.
- Dialog: `@starting-style` + `transition: opacity, scale (0.98→1), display allow-discrete, overlay allow-discrete` for open/close.

### 1.10 Z-index & Breakpoints

- Z: `--z-strip-drag: 10`, `--z-header: 20`, `--z-popover: 30`, `--z-toast: 40`, `--z-control-bar: 50`. Dialogs use the top layer (no z-index needed).
- Breakpoints (UI): `sm 480`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`. Editor full 3-column ≥ 1280; inspector becomes a toggleable drawer 1024–1279; < 1024 shows "แนะนำให้แก้ไขบนคอมพิวเตอร์" banner but still functions (strip becomes horizontal bottom rail).

---

## 2. Information Architecture & User Flows

### 2.1 Route Map

| Route | Who | Purpose |
|-------|-----|---------|
| `/` | Presenter | Opens the **most recently edited deck** in the editor (`replace` → `/edit/:deckId`). If none exists, creates "งานนำเสนอใหม่ · Untitled" with one WC slide and opens the Slide Type Picker. |
| `/edit/:deckId` | Presenter | Canvas Editor (header, slide strip, canvas, inspector). Deck switcher lives in header. |
| `/present/:code` | Presenter (projector) | Full-viewport presentation stage, presenter controls, QR. Opens in a new tab/window from "▶ นำเสนอ". |
| `/join` | Participant | Enter 6-digit room code. |
| `/join/:code` | Participant (QR target) | Name entry → live question view. |

Room code: 6 digits, displayed grouped `123 456`, typed ungrouped. QR encodes `{baseUrl}/join/{code}`.

### 2.2 Presenter Flow

```mermaid
flowchart TD
  A["Open / (or /edit/:deckId)"] --> B{"Deck has slides?"}
  B -- No --> C["Slide Type Picker opens: Word Cloud or Multiple Choice"]
  B -- Yes --> D["Canvas Editor"]
  C --> D
  D --> E["Edit question on canvas or in Inspector > Content"]
  E --> F["Configure settings: words per person, multiple submissions, MC options"]
  F --> G["Click Present (or Cmd/Ctrl+Enter)"]
  G --> H["/present/:code opens in new tab, starts on current slide"]
  H --> I["Audience scans corner QR or Fullscreen QR (Q)"]
  I --> J["Live results + name feed update in real time"]
  J --> K{"Presenter action"}
  K -- "Right arrow / Left arrow" --> L["Change slide: all phones follow instantly"]
  K -- L --> M["Lock voting: phones show locked state"]
  K -- H --> N["Hide results: chart hidden, votes still counted"]
  K -- N --> O["Toggle name feed rail"]
  L --> J
  M --> J
  N --> J
  J --> P["Back in editor: Inspector > Responses: moderate, export CSV, reset"]
```

### 2.3 Participant Flow

```mermaid
flowchart TD
  S["Scan QR on screen"] --> T["/join/123456"]
  M0["Type URL /join"] --> U["Enter room code"] --> T
  T --> V{"Code valid?"}
  V -- No --> W["Error: ไม่พบห้องนี้ + retry code"]
  V -- Yes --> X{"Name saved on this device?"}
  X -- No --> Y["ตั้งชื่อ: enter display name"]
  X -- Yes --> Z["Skip: show 'Hi, ชื่อ' chip with Change link"]
  Y --> Q["Current slide question"]
  Z --> Q
  Q --> R{"Slide type"}
  R -- "Word Cloud" --> WC["1-3 word inputs + Submit"]
  R -- "Multiple Choice" --> MC["Touch cards + Submit"]
  WC --> OK["Submitted: your answer + 'see the screen'"]
  MC --> OK
  OK -- "multiple submissions allowed" --> WC
  OK -- "change answer allowed" --> MC
  Q -- "presenter locks" --> LK["Locked state"]
  OK -- "presenter changes slide" --> Q
  LK -- "presenter changes slide / unlocks" --> Q
```

### 2.4 Participant View State Machine

```mermaid
stateDiagram-v2
  [*] --> Connecting
  Connecting --> CodeEntry: no code in URL
  Connecting --> InvalidCode: room not found
  Connecting --> NameEntry: code ok and no saved name
  Connecting --> Answering: code ok and saved name
  CodeEntry --> Connecting: submit code
  InvalidCode --> CodeEntry
  NameEntry --> Answering: name valid
  Answering --> Submitting: tap Submit
  Submitting --> Submitted: 2xx
  Submitting --> Answering: error (draft kept, inline error)
  Submitted --> Answering: Submit more / Change answer
  Answering --> Locked: votingLocked
  Submitted --> Locked: votingLocked
  Locked --> Answering: unlocked
  Answering --> Waiting: no active slide / presentation ended
  Waiting --> Answering: slide activated
  Answering --> Answering: slide changed (new question)
  Submitted --> Answering: slide changed
  Locked --> Answering: slide changed
```

Overlay (not a state): **Reconnecting** banner whenever the socket is down; Submit stays enabled (HTTP POST path) and a failed POST retries with backoff, showing "กำลังส่ง…".

### 2.5 Slide Settings Surfaced in UX (must map to data model in ARCHITECTURE.md)

| Setting | Type / default | Applies to | UI control |
|---------|----------------|------------|------------|
| `question` | string ≤ 200, required | both | Canvas inline edit + Inspector textarea |
| `wordsPerSubmission` | 1–3, default 1 | WC | Segmented control `1 | 2 | 3` |
| `maxWordLength` | 25 (fixed, informational) | WC | Helper text |
| `allowMultipleSubmissions` | bool, default **true** | WC | Toggle "ส่งได้หลายครั้ง" |
| `options[]` | 2–8, each label ≤ 80 | MC | Sortable list |
| `allowMultipleSelection` + `maxSelections` | bool false / 2..n | MC | Toggle + stepper |
| `allowChangeAnswer` | bool, default true | MC | Toggle "เปลี่ยนคำตอบได้" |
| `showPercentages` | bool, default false (show counts) | MC | Toggle |
| `votingLocked` | runtime, false | both | L key / control bar / Responses tab |
| `resultsHidden` | runtime, false | both | H key / control bar |
| Deck `theme` | `light` / `warm` / `dark` | deck | Header theme menu |
| Deck `showNamesInFeed` | bool, default true | deck | Inspector + N key (N only toggles visibility live) |

---

## 3. Screen Specs

### 3.1 Canvas Editor — `/`, `/edit/:deckId`

#### 3.1.1 Layout (≥ 1280px)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ HEADER 56px  bg #FFF, border-bottom 1px divider                                           │
│ [■■ MentiLive] │ DENT CMU OPEN HOUSE ✎ ▾ │ ✓ บันทึกแล้ว      [รหัส 123 456 ⧉] [◐ ธีม ▾] [▶ นำเสนอ] │
├────────┬─────────────────────────────────────────────────────────────┬───────────────────┤
│ STRIP  │ WORKSPACE  bg #F2F3F5, padding 24px                         │ INSPECTOR 344px   │
│ 120px  │                                                             │ bg #FFF, border-l │
│ bg     │  ┌───────────────────────────────────────────────────────┐ │ ┌───────┬────────┐ │
│ #F2F3F5│  │                                          [■■ MentiLive]│ │ │เนื้อหา │ คำตอบ 96│ │
│        │  │  รู้สึกอย่างไรที่ได้เข้าร่วมกิจกรรม DENT CMU OPEN HOUSE  │ │ └───────┴────────┘ │
│[+ ใหม่] │  │  บอกกันหน่อยนะ :)                                       │ │ ประเภทสไลด์          │
│        │  │                                                       │ │ [☁ Word Cloud    ▾]│
│ 1 ┌──┐ │  │              fast        bold                         │ │                    │
│   │▣ │◀│  │           creative                 (sample, pastel)   │ │ คำถาม               │
│   └──┘ │  │            leader   focus      inspiration            │ │ ┌────────────────┐ │
│ 2 ┌──┐ │  │         transpiration                [ตัวอย่าง·Sample] │ │ │                │ │
│   │▥ │ │  │                                                       │ │ └────────────────┘ │
│   └──┘ │  │                                                       │ │ จำนวนคำต่อคน        │
│ 3 ┌──┐ │  └───────────────────────────────────────────────────────┘ │ [ 1 | 2 | 3 ]      │
│   │  │ │        16:9 white canvas, radius 12px, --shadow-0          │ ส่งได้หลายครั้ง  [●━] │
│   └──┘ │                                                             │ แสดงชื่อในฟีด    [●━] │
│        │                                                             │                    │
│ ⊞      │                                                             │                    │
└────────┴─────────────────────────────────────────────────────────────┴───────────────────┘
```

#### 3.1.2 Header (56px, `--ml-canvas`, `border-bottom: 1px solid --ml-divider`)

| Zone | Element | Spec |
|------|---------|------|
| Left | Logo | 28px mark + wordmark; links to `/` |
| Left | Deck title | Inline-editable `<input>` styled as text (16/26, 600). Hover → `--ml-surface-hover` bg, radius 8. Max 120 chars. `▾` opens **deck menu** popover: recent decks list, "＋ งานนำเสนอใหม่", "ทำสำเนา", "ลบงานนำเสนอ" (confirm dialog). |
| Left | Save status | `--text-xs` muted: `กำลังบันทึก…` (spinner 12px) → `✓ บันทึกแล้ว` (success colour, fades to muted after 2s) → `⚠ บันทึกไม่สำเร็จ · ลองอีกครั้ง` (danger, button). Autosave debounce 600ms. |
| Right | Room-code chip | `รหัส 123 456` pill, `--ml-primary-soft` bg, primary text, copy icon; click copies join URL, toast "คัดลอกลิงก์แล้ว". |
| Right | Theme menu | Ghost button with swatch dot; popover with 3 theme cards (mini 16:9 previews) — radio group. |
| Right | Present | Primary button `▶ นำเสนอ` (Present), 40px tall, radius full. Opens `/present/:code?slide={currentIndex}` in a new tab (`window.open(url, 'mentilive-present')` — reuses the same projector tab). Shortcut `Ctrl/⌘ + Enter`. |

#### 3.1.3 Left Slide Strip (120px, workspace bg; ref. screenshot #1)

- Top: `＋ สไลด์ใหม่` button (full width minus 16px, 36px, secondary style: white bg, `--shadow-1`, radius full). Opens the **Slide Type Picker** dialog (§3.2).
- List: `role="listbox"` `aria-label="สไลด์"` `aria-orientation="vertical"`, each item `role="option"` + `aria-selected`.
  - Row = slide number (`--text-xs`, muted, right-aligned 16px column, top-aligned — ref. #1 shows "1" at the thumbnail's top-left) + thumbnail 88×49.5 (16:9), radius 6, `--shadow-1`.
  - Thumbnail is a real scaled `<SlideStage>` (pointer-events none) so titles and a mini WC/bar chart show.
  - Type badge bottom-right of thumbnail: 14px icon (WC pink blob / MC blue bars).
  - Selected: 2px `--ml-primary` border (ref. #1 lavender/indigo outline) + number in primary 700.
  - Hover: border `--ml-border-field`; kebab `⋯` appears top-right → menu: ทำสำเนา (Duplicate), ย้ายขึ้น/ลง, ลบ (Delete).
  - Live badge: small coral dot top-left when this slide is currently being presented.
  - Response count badge under thumbnail when > 0: `96` `--text-xs` muted.
- Drag-and-drop reorder (pointer + keyboard): 4px primary insertion line, dragged item lifts with `--shadow-2`, scale 1.03.
- Keyboard: ↑/↓ move selection (roving tabindex), `Alt+↑/↓` reorder, `⌘/Ctrl+D` duplicate, `Delete/Backspace` delete → **undo toast** "ลบสไลด์แล้ว · เลิกทำ" (6s) instead of a confirm dialog.
- Bottom: grid-view toggle `⊞` (ref. #1 bottom-left icon) → switches workspace to a grid overview of all slides (4 columns of 16:9 cards); click card → back to canvas on that slide.

#### 3.1.4 Center Canvas (workspace + live `<SlideStage>`)

- Workspace padding 24px; stage centred, sized to `min(available width, available height × 16/9)`; radius 12px; `--shadow-0`.
- **Stage contents (reference 1920×1080):**
  - Logo top-right at (right 56u, top 40u), 44u tall (ref. #1, #3).
  - **Title** at left 72u, top 104u, width 1680u. In editor it is an inline-editable `<textarea>` auto-growing, styled identically to the stage title. Ref. #3: on hover a 1px `--ml-primary-ring` border, radius `16u`, padding `16u 24u`; on focus a 2px `--ml-primary` border. Placeholder: `พิมพ์คำถามของคุณ… · Type your question…` in `--ml-muted`. Ref. #1 shows the unfocused state with no border.
  - **Content area** below title (top ≈ 280u to bottom 80u):
    - WC with 0 responses → pastel **sample cloud** (ref. #3 words: fast, creative, bold, leader, focus, inspiration, transpiration — for Thai decks use a bilingual sample: `สนุก`, `ประทับใจ`, `fun`, `ได้ความรู้`, `creative`, `อยากเรียนทันตะ`, `inspiring`) + chip `ตัวอย่าง · Sample` bottom-right (`--text-xs` scaled, pill, workspace bg).
    - WC with responses → real vibrant cloud (same renderer as presentation).
    - MC with 0 responses → bars at a **sample** distribution (e.g., 40/25/20/15%) in pastel + "Sample" chip; with responses → real bars.
  - The editor canvas does **not** show the join bar, QR card or feed (keeps it clean like ref. #1); a toggle in the canvas toolbar "ดูแบบหน้าจอนำเสนอ · Preview as presented" overlays them at 60% opacity.
- Canvas toolbar (floating, bottom-centre of workspace, 40px pill, `--shadow-2`): zoom fit / 100%, preview-as-presented toggle, "เปิดผลจริง/ตัวอย่าง" (real vs sample) toggle.

#### 3.1.5 Right Inspector (344px)

Tabs: native buttons in a `role="tablist"`: **เนื้อหา · Content** | **คำตอบ · Responses** (with live count badge). Tab bar 48px, active tab: 2px primary underline + ink text; inactive: muted.

**Content tab**

```
ประเภทสไลด์ · Slide type
[ ☁ Word Cloud                 ▾ ]   ← <select>-like button; switching WC↔MC keeps question,
                                       warns if responses exist ("คำตอบเดิมจะถูกล้าง")
คำถาม · Question                       ← <textarea required maxlength=200 rows=3>, counter "54/200"
┌───────────────────────────────┐
│ What word comes to mind...    │
└───────────────────────────────┘

── Word Cloud ──────────────────
จำนวนคำต่อการส่ง · Words per submission
[  1  |  2  |  3  ]                  ← segmented (radio group), 36px
ส่งได้หลายครั้ง · Allow multiple submissions      [toggle]
ⓘ แต่ละคำยาวได้ไม่เกิน 25 ตัวอักษร

── Multiple Choice ─────────────
ตัวเลือก · Options (2–8)
⋮⋮ ● [ ตัวเลือก 1               ] ✕
⋮⋮ ● [ ตัวเลือก 2               ] ✕
[ ＋ เพิ่มตัวเลือก ]                    ← disabled at 8 with hint
เลือกได้หลายข้อ · Multiple selection            [toggle] → "สูงสุด [ 2 ▴▾ ] ข้อ"
เปลี่ยนคำตอบได้ · Allow changing answer          [toggle]
แสดงเป็นเปอร์เซ็นต์ · Show percentages          [toggle]
ใช้สีเดียว · Single colour bars                  [toggle]

── การแสดงผล · Display ─────────
แสดงชื่อผู้ตอบในฟีด · Show names in live feed     [toggle]
```

- Option row: drag handle (keyboard: focus handle, `Alt+↑/↓`), 10px colour dot = bar colour, input (`required`, maxlength 80, placeholder `ตัวเลือก {n}`), remove ✕ (disabled when only 2 remain). `Enter` in the last option adds a new one and focuses it; `Backspace` on an empty option removes it and focuses the previous.
- Toggles: native `<input type="checkbox" role="switch">`, 36×20, off track `--ml-border-field`, on track `--ml-primary`, thumb white.

**Responses tab**

```
┌ 96 คำตอบ · 128 คนออนไลน์ ─────────────────┐
│ [🔒 ปิดรับคำตอบ] [👁 ซ่อนผล]               │   ← mirrors L / H runtime state
└──────────────────────────────────────────┘
[🔍 ค้นหาชื่อหรือคำตอบ…            ]
┌──────────────────────────────────────────┐
│ 10:42  ภูมิ          ประทับใจ           ⋯ │   ← ⋯ : ซ่อนคำตอบนี้ (moderate) / ลบ
│ 10:42  Mint          fun, creative      ⋯ │
│ 10:41  นักเรียน ม.6   อยากเรียนทันตะ      ⋯ │
│ …  (virtualised list, newest first)       │
└──────────────────────────────────────────┘
WC only: คำยอดนิยม · Top words
  สนุก 32 · ประทับใจ 21 · fun 12 …  (click word → filter list; ⋯ → ซ่อนคำนี้ hides it from cloud)
[⤓ ส่งออก CSV]        [↺ ล้างผลลัพธ์…]      ← reset opens confirm <dialog>
```

- List virtualised (thousands of rows). New rows animate in (`--dur-2` fade/slide 8px) only when scrolled to top; otherwise a pill "▲ 12 คำตอบใหม่" appears.
- Hidden (moderated) words render with strikethrough + "ซ่อนแล้ว" chip and are excluded from cloud and feed.
- Reset confirm dialog: title "ล้างผลลัพธ์ของสไลด์นี้?", body "คำตอบ 96 รายการจะถูกลบถาวร", buttons `ยกเลิก` (default focus) / `ล้างผลลัพธ์` (danger).

### 3.2 Slide Type Picker (dialog; ref. screenshot #2)

Faithful to screenshot #2's visual language — white panel, small grey section headings with ⓘ, two-column list of icon + label items, light-grey full-pill hover, ✕ top-right — but with **only two items**, plus a hover/focus preview pane to use the space meaningfully.

```
┌──────────────────────────────────────────── ✕ ┐   width 400px, radius 16, --shadow-3, padding 24
│ คำถามแบบโต้ตอบ · Interactive questions  ⓘ      │   --text-sm, --ml-muted, 500
│                                                │
│  ( ▁▃▅ Multiple Choice )   ( ✖ Word Cloud )    │   2-col grid, gap 8; item 44px, radius full,
│                                                │   hover/focus bg --ml-surface-hover
│ ┌────────────────────────────────────────────┐ │
│ │  [ mini 16:9 preview of hovered type ]     │ │   preview card 352×198, radius 12, workspace bg
│ │  เลือกคำตอบจากตัวเลือก แสดงผลเป็นกราฟแท่ง     │ │   description --text-sm ink-2
│ │  Pick from options; results as a bar chart │ │
│ └────────────────────────────────────────────┘ │
│                                                │
│        ประเภทอื่นจะมาเร็วๆ นี้ · More types soon  │   --text-xs muted, centered (no disabled clutter)
└────────────────────────────────────────────────┘
```

- **Icons (20px, inline SVG, colours from ref. #2):**
  - Multiple Choice: three ascending rounded bars, `#4353D6` (left bar 40% height, middle 70%, right 100%).
  - Word Cloud: four-lobed rounded "✖" blob, `#E5566A`.
- Item label `--text-sm` 500 ink. Items are `<button type="button">` in a grid with arrow-key navigation (←/→/↑/↓ move focus, Enter/Space selects).
- Selecting an item: closes dialog, inserts a new slide **after the current slide**, selects it, focuses the canvas title textarea.
- Default focus: Word Cloud item if the deck is empty (event use case "How do you feel…"), otherwise the last-used type.
- Opened by `＋ สไลด์ใหม่` and by `⌘/Ctrl+M`. Implemented as `<dialog closedby="any">` (§6.1). On ≥1024px it is positioned near the strip (left 136px, top 72px) via CSS `margin` (`dialog { margin: 72px auto auto 136px; }`), still modal; on mobile it's centered.

### 3.3 Presentation Screen — `/present/:code`

#### 3.3.1 Layout (1920×1080 reference, all values in `u`)

```
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ JOIN BAR h=72u, bg --stage-joinbar-bg                                                     │
│  เข้าร่วมที่ 10.131.26.229:5173/join  ·  ใช้รหัส 123 456            [● 128 ออนไลน์] [■■ MentiLive] │
├──────────────────────────────────────────────────────────────┬───────────────────────────┤
│ MAIN STAGE (w = 1920 − 72·2 − rail)                          │ RIGHT RAIL w=400u          │
│                                                              │ ┌───────────────────────┐ │
│ รู้สึกอย่างไรที่ได้เข้าร่วมกิจกรรม DENT CMU OPEN HOUSE          │ │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓   │ │
│ บอกกันหน่อยนะ :)                               (title 64u)    │ │ ▓▓   QR 240u    ▓▓   │ │
│                                                              │ │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓   │ │
│                                                              │ │  สแกนเพื่อร่วมตอบ  ⤢   │ │
│                    ประทับใจ                                    │ │  รหัส 123 456         │ │
│          สนุก              fun        ได้ความรู้                │ └───────────────────────┘ │
│                 อยากเรียนทันตะ                                  │ คำตอบล่าสุด · Live        │
│        creative         inspiring      ตื่นเต้น                 │ ┌───────────────────────┐ │
│                                                              │ │ ภูมิ                  │ │
│                                                              │ │ ประทับใจ             │ │
│                                                              │ ├───────────────────────┤ │
│                                                              │ │ Mint                  │ │
│                                                              │ │ fun, creative         │ │
│                                                              │ └───────────────────────┘ │
│ [✓ 96 คำตอบ]                                    [🔒 ปิดรับแล้ว] │ … (max 7 visible)          │
└──────────────────────────────────────────────────────────────┴───────────────────────────┘
                      ┌──────────────────────────────────────────────────┐
                      │ ◀  3 / 8  ▶ │ 🔒 L │ 👁 H │ ▦ Q │ 💬 N │ ⛶ F │ ⋯ │   floating control bar
                      └──────────────────────────────────────────────────┘
```

- Stage padding: 72u left/right, 40u below join bar; content bottom margin 80u (room for counters + control bar).
- **Rail visibility matrix:** QR shown & feed shown → rail 400u with both. QR hidden (Q) → feed moves up. Feed hidden (N) → QR card only (rail stays 400u). Both hidden → rail collapses (`grid-template-columns` transition `--dur-3`), chart widens to full width, and the WC re-lays out with FLIP.
- Whole page: `body { overflow: hidden; cursor: auto }`; cursor hides after 2.5s idle (`cursor: none` on stage) along with the control bar.

#### 3.3.2 Join Bar (top, 72u)

- Text: `เข้าร่วมที่ ` (stage-ink-2) + **join host/path** (stage-ink, 600) + ` · ใช้รหัส ` + **`123 456`** (`--stage-accent`, 800, tabular, letter-spacing .06em). English line in the same bar when width allows: `Join at … · code 123 456` — implementation: render Thai first; append `lang="en"` text after a `·` only on stages ≥ 1600 px actual width.
- The URL shown omits `http://` and is derived from the **effective Base URL** (§3.3.4).
- Right side: online counter pill `● 128 ออนไลน์` (green dot pulses softly once per 2s; reduced-motion: static) + logo.
- Hidden with the QR (Q) only in "focus mode" (`⇧Q`); by default the bar stays because it's the fallback for people whose camera can't scan.

#### 3.3.3 Corner QR Card (rail top)

- Card: `--stage-surface`, radius 24u, `--shadow-2`, padding 24u, width 352u.
- QR: 240u square, dark modules `#101834` on white **always** (even in dark theme the QR sits on a white quiet-zone tile, 16u margin — scanners need dark-on-light). Error correction level **M**. Rendered as SVG for crispness.
- Caption: `สแกนเพื่อร่วมตอบ` (24u, 600) + `รหัส 123 456` (22u, stage-ink-2).
- Expand affordance `⤢` icon button top-right of the card (and the whole card is a `<button>`): opens Fullscreen QR Modal. Hover: lift `translateY(-2u)` + `--shadow-3`.

#### 3.3.4 Fullscreen QR Modal (`<dialog closedby="any">`, opened by clicking the corner QR card or pressing `⇧Q`)

```
┌─────────────────────────────────────────────────────────────────────── ✕ ┐
│                        สแกนเพื่อเข้าร่วม · Scan to join                    │  48u, 700
│                                                                          │
│                     ┌──────────────────────────────┐                     │
│                     │                              │                     │
│                     │      QR  min(64vh, 56vw)     │                     │
│                     │                              │                     │
│                     └──────────────────────────────┘                     │
│                10.131.26.229:5173/join   ·   รหัส  123 456                │  40u / code 64u 800
│                                                                          │
│  ▸ ตั้งค่าลิงก์ · Link settings                                              │  <details> (collapsed by default)
│    Base URL  [ http://10.131.26.229:5173            ]  [ใช้ค่านี้] [รีเซ็ต]    │
│    ตรวจพบ:  (● http://10.131.26.229:5173)  ( http://192.168.1.20:5173 )  │  radio chips from server-detected IPs
│    ⚠ "localhost" ใช้ได้เฉพาะเครื่องนี้ — โทรศัพท์จะเข้าไม่ได้                  │  shown only if host is localhost/127.*
│                                              [⧉ คัดลอกลิงก์]  [ปิด]        │
└──────────────────────────────────────────────────────────────────────────┘
```

- Dialog fills viewport: `width: min(96vw, 1400px); height: min(94vh, 1000px)`, radius 24px, bg `--stage-bg`, text `--stage-ink`.
- **Base URL override:** `<input type="url" required pattern="https?://.+">`, placeholder `http://192.168.x.x:5173`. Validation with `:user-invalid` (§6.2). On apply: QR, join bar and corner card update immediately; value persisted in `localStorage['mentilive.baseUrl']`. "รีเซ็ต" restores the server-detected default. Trailing slash stripped.
- Detected-address chips come from the server's LAN interface list (Architecture API); the first non-internal IPv4 is default (e.g. `10.131.26.229`).
- Localhost warning uses `--ml-warning` text + `⚠` icon, `role="status"`.
- Close: ✕ button, `Esc`, backdrop click (`closedby="any"`), or pressing `⇧Q` again.

#### 3.3.5 Word Cloud Stage

**Empty state (0 responses, live):**

```
                 ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┐
                 │   ☁  (WC icon 96u, pastel, gentle float)│
                 │   รอคำตอบแรก…                            │  36u 500 stage-ink-2
                 │   สแกน QR หรือไปที่ 10.131…/join รหัส 123 456 │  26u stage-ink-2
                 └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┘
```
No dashed border is actually drawn (shown for spec only); content centred in the main stage. Float animation 4s ease-in-out infinite (off under reduced motion).

**Active state:**
- Words sized by count with `sqrt` scale between `--stage-wc-min` (28u) and `--stage-wc-max` (168u); the max shrinks automatically when > 60 distinct words so everything fits.
- Max 120 distinct words rendered; others summarised as a chip bottom-right `+38 คำอื่น` (opens nothing on stage; full list in Responses tab).
- Orientation: **horizontal only** (Thai rotated 90° is unreadable).
- Colour: deterministic palette slot (§1.3); top word = slot 1 + weight 700.
- **New word arrival:** if word is new → pop in with `--ease-spring` from scale 0.6 / opacity 0 (`--dur-4`). If an existing word grows → FLIP to new size/position + a soft ring highlight (`box-shadow`/outline in word colour at 30% alpha, fades in `--dur-5`). Max 3 simultaneous highlights per broadcast to avoid flashing.
- Text rendering: `white-space: nowrap`, `line-height: 1.45`, `padding: 0.12em 0.18em` inside measured boxes; never `overflow: hidden` on words.

**Tooltip on hover / click (word):**

```
          ┌────────────────────────────────┐
          │ ประทับใจ                         │  28u 700 ink
          │ 21 คน · 18% ของคำตอบ             │  22u ink-2, tabular
          │ ─────────────────────────────── │
          │ ภูมิ, Mint, น้องเฟิร์น, Ploy,        │  22u ink, line-height 1.6
          │ ต้นกล้า, Jay, …  และอีก 15 คน       │  first 10 names, then "and N more"
          └───────────────▼────────────────┘
```
- Implemented with the Popover API (`popover="hint"` where supported, fallback `popover="manual"`) + CSS anchor positioning (`position-anchor`, `position-try-fallbacks: flip-block, flip-inline`); fallback JS positioning for Safari < 18.
- Hover (mouse) shows after 150ms; click/tap pins it; `Esc` or click elsewhere closes. Keyboard: words are focusable (`tabindex="0"`, `role="button"`, `aria-label="ประทับใจ, 21 คน"`) only when the presenter presses `Tab` (the stage is mostly mouse/keyboard-shortcut driven).
- Names omitted (count only) if deck `showNamesInFeed = false`.

#### 3.3.6 Multiple Choice Stage (vertical bars)

```
  44u value →     32           18            9            41
                ┌────┐                                 ┌────┐
                │    │                                 │▓▓▓▓│
                │▓▓▓▓│       ┌────┐                    │▓▓▓▓│
                │▓▓▓▓│       │▓▓▓▓│       ┌────┐       │▓▓▓▓│
  baseline ─────┴────┴───────┴────┴───────┴────┴───────┴────┴──── 2u stage-border
  30u labels    ชอบมาก      ชอบ       เฉยๆ      อยากเรียน
                                               ทันตะเลย!        ← max 2 lines, centered, text-wrap: balance
```

- Chart area: main stage below title; bars area height = 60% of available; labels zone 2 lines × 1.45 = ~ 88u + 24u gap.
- Bar width: `min(200u, (chartWidth − gaps) / n)`, gap = 0.5 × bar width (min 32u). Bars centred as a group.
- Track: each bar slot shows a full-height `--stage-track` ghost with top radius 12u; fill grows from baseline.
- Height = count / maxCount (not / total) so the leader always reaches full height — reads best from afar. Percent labels (if enabled) are of total respondents.
- Value label sits 12u above the fill; animates numerically (count-up over `--dur-4`, tabular nums).
- Labels: `--stage-bar-label`, `-webkit-line-clamp: 2` with `padding-top: .12em`; full text in `title` + tooltip.
- Hover/click a bar → tooltip: `ชอบมาก · 32 คน (40%)` + up to 10 names (same component as WC tooltip).
- Multiple-selection slides: subtitle under title `เลือกได้สูงสุด 2 ข้อ · 80 คนตอบ` (24u ink-2).
- **Hidden results (H):** bars & values replaced by a centered card: `👁‍🗨 ผลลัพธ์ถูกซ่อนไว้ · Results hidden` + `96 คำตอบ` live counter (so the room still sees momentum). Same for WC.

#### 3.3.7 Live Participant Name & Answer Feed (rail)

- Heading `คำตอบล่าสุด · Live` 22u 700 ink-2 with a coral live dot.
- Item card: `--stage-surface`, radius 16u, padding 16u 20u, gap 12u, `--shadow-1` (light/warm) / border (dark).
  - Line 1: **name** (`--stage-feed-name`, 700, colour = the palette colour of the answer — WC word colour, or MC option colour — so the eye links name → chart).
  - Line 2: answer (`--stage-feed-answer`, ink). WC multi-word: `fun · creative`. MC: option label(s) prefixed with the option colour dot.
  - Format conveys **ชื่อผู้ตอบ: คำตอบ**; screen-reader text renders `"{name}: {answer}"`.
  - Both lines clamp to 1 line each with ellipsis (`padding-block: .12em` for Thai marks).
- Newest at top; enter animation: slide down 24u + fade, `--ease-out-expo` `--dur-3`; list shows max 7, older items fade out at the bottom (mask-image gradient 48u).
- **Rate shaping for big rooms:** the feed displays at most **3 new items per second**; excess arrivals are sampled (latest wins) and a header counter shows `+142 ใน 10 วิ`. This keeps names readable and prevents a waterfall when 1,000 phones submit at once.
- Moderated/hidden answers never appear; names are rendered as plain text (no HTML).
- When `showNamesInFeed = false`, items show answer only and heading becomes `คำตอบล่าสุด`.

#### 3.3.8 Counters & Status Chips

- Bottom-left of main stage: `✓ 96 คำตอบ` (`--stage-counter`), count-up animation; for WC multiple submissions also `· 71 คน`.
- Online count lives in join bar (`● 128 ออนไลน์`).
- Bottom-right of main stage: state chips — `🔒 ปิดรับคำตอบแล้ว` (warning-tinted) when locked; `👁 ซ่อนผลอยู่` when hidden. Chips also appear briefly as a centre toast (1.2s) when toggled so the presenter gets feedback.
- Connection lost (presenter socket): top-centre banner `กำลังเชื่อมต่อใหม่…` warning colour; results freeze with 60% opacity overlay until reconnected.

#### 3.3.9 Floating Presenter Control Bar & Shortcuts

- Pill, bottom-centre 24px above viewport bottom, height 52px, radius full, `--shadow-2`, bg `rgb(255 255 255 / .92)` + `backdrop-filter: blur(12px)` (dark theme: `rgb(23 26 48 / .9)`).
- Real CSS px (not `u`) so it stays a usable size on any projector resolution.
- Auto-show on mouse move / any key; auto-hide after 2.5s idle; always visible while focused or hovered; `aria-hidden` never toggled (just `opacity`/`translateY`), and it remains in tab order.
- Buttons (icon 20px + tooltip with shortcut, `aria-keyshortcuts`):

| Button | Label (aria) | Key(s) | Behaviour |
|--------|--------------|--------|-----------|
| ◀ | สไลด์ก่อนหน้า · Previous | `←`, `PageUp`, `⇧Space` | Change active slide (audience follows) |
| `3 / 8` | ไปที่สไลด์… | — | Opens slide list popover (thumbnails) to jump |
| ▶ | สไลด์ถัดไป · Next | `→`, `PageDown`, `Space` | Next slide (clickers send PageUp/PageDown) |
| 🔒 | ปิด/เปิดรับคำตอบ · Lock voting | `L` | Toggle `votingLocked`; pressed state `aria-pressed` |
| 👁 | ซ่อน/แสดงผล · Hide results | `H` | Toggle `resultsHidden` |
| ▦ | QR | `Q` | Toggle corner QR card; `⇧Q` opens Fullscreen QR modal |
| 💬 | ฟีดชื่อ · Name feed | `N` | Toggle feed rail |
| ⛶ | เต็มจอ · Fullscreen | `F` | `document.documentElement.requestFullscreen()` toggle |
| ⋯ | เพิ่มเติม | — | Menu: ธีม (light/warm/dark), ล้างผลสไลด์นี้…, กลับไปแก้ไข (editor), คีย์ลัด (`?`) |

- Additional keys: `Esc` closes topmost dialog/popover or exits fullscreen; `?` opens shortcut help dialog; `Home`/`End` first/last slide.
- Shortcuts are ignored when focus is in an `input`, `textarea`, `select` or `[contenteditable]`, and when any modifier except Shift is held (so browser shortcuts keep working).
- Single-key shortcuts are documented in the help dialog and on button tooltips (WCAG 2.1.4: can be turned off via ⋯ → "ปิดคีย์ลัดตัวอักษร").

### 3.4 Participant Mobile Screen — `/join`, `/join/:code`

Mobile-first (designed at 360×740, scales to 430 wide; on tablets/desktop centred column max-width 480px). Background `--ml-workspace`; content cards white. Uses `100dvh`, `env(safe-area-inset-*)`. Performance budget: join route JS ≤ 60 KB gz, first render ≤ 1s on 3G-fast, fonts swap.

#### 3.4.1 Shared Mobile Chrome

```
┌────────────────────────────────────┐
│ [■■ MentiLive]     DENT CMU OPEN… ● │  56px header: logo 24px, deck title (truncated, 14/22 muted), connection dot
├────────────────────────────────────┤
│ 👤 ภูมิ · เปลี่ยนชื่อ                 │  name chip row (after name set), 40px
│                                    │
│   ...screen content...             │
│                                    │
├────────────────────────────────────┤
│ [          ส่งคำตอบ           ]     │  sticky action bar: 56px button, padding 16 + safe-area
└────────────────────────────────────┘
```

- Connection dot: green = live; amber pulsing = reconnecting (+ thin banner "กำลังเชื่อมต่อใหม่…" under header); red = offline ("ออฟไลน์ — จะส่งเมื่อกลับมาออนไลน์").
- All tap targets ≥ 48×48px; primary button full width, radius full, 56px, `--text-lg` 600.
- Screen transitions: horizontal slide 24px + fade `--dur-3` (reduced motion: fade 120ms).

#### 3.4.2 Room Code Entry — `/join`

```
┌────────────────────────────────────┐
│           [■■ MentiLive]            │
│                                    │
│   เข้าร่วมกิจกรรม                     │  --text-2xl 700
│   กรอกรหัสที่แสดงบนจอ                 │  --text-md muted
│   Enter the code on the screen     │  lang="en", --text-sm muted
│                                    │
│   ┌──────────────────────────────┐ │
│   │        1 2 3   4 5 6          │ │  --text-code, centered, 72px tall
│   └──────────────────────────────┘ │
│   ⚠ รหัสต้องเป็นตัวเลข 6 หลัก         │  error (only :user-invalid)
│                                    │
│   [          เข้าร่วม            ]   │
└────────────────────────────────────┘
```

- `<input name="code" inputmode="numeric" autocomplete="off" enterkeyhint="go" required pattern="\d{3}\s?\d{3}" maxlength="7" aria-describedby="code-hint code-error">`. Visual grouping inserted after 3 digits as user types; pasted `123456` or full URLs (`…/join/123456`) are parsed.
- Auto-submit when 6 digits entered (with 250ms delay so the user sees the last digit).
- Invalid room → inline error `ไม่พบห้องรหัสนี้ ลองตรวจสอบอีกครั้ง` (`aria-invalid="true"`, focus stays in input, value selected).

#### 3.4.3 Name Entry ("ตั้งชื่อ") — `/join/:code`

```
┌────────────────────────────────────┐
│ [■■ MentiLive]   DENT CMU OPEN HOUSE│
│                                    │
│   ตั้งชื่อของคุณ                      │  --text-2xl 700
│   ชื่อนี้จะแสดงบนจอพร้อมคำตอบของคุณ     │  --text-md ink-2
│                                    │
│   ชื่อที่ใช้แสดง · Display name        │  label --text-sm 600
│   ┌──────────────────────────────┐ │
│   │ เช่น ภูมิ, Mint               │ │  52px min-height
│   └──────────────────────────────┘ │
│   0/24                  🎲 สุ่มชื่อ   │  counter left, "random name" text button right
│                                    │
│   [            ไปต่อ →          ]   │
│   ชื่อจะถูกจดจำไว้บนอุปกรณ์นี้          │  --text-xs muted, centered
└────────────────────────────────────┘
```

- `<input name="displayName" required minlength="1" maxlength="24" autocomplete="nickname" autocapitalize="words" enterkeyhint="go" spellcheck="false">`. Value trimmed; whitespace-only → custom validity `กรุณาตั้งชื่อก่อนนะ`.
- `🎲 สุ่มชื่อ` fills a friendly bilingual name (e.g. `ฟันน้ำนม 23`, `Happy Molar 07`, `แปรงสีฟัน 41`) — fun for a dentistry open house; user can edit.
- Autofocus the input (allowed here: single-purpose screen). Name saved in `localStorage['mentilive.name']`; next visit skips this screen and shows the name chip with `เปลี่ยนชื่อ` (opens this screen as a bottom sheet `<dialog>`).
- Copy reassures about visibility: names *are* shown publicly — no surprise.

#### 3.4.4 Word Cloud Answer Form

```
┌────────────────────────────────────┐
│ 👤 ภูมิ · เปลี่ยนชื่อ                 │
│                                    │
│ รู้สึกอย่างไรที่ได้เข้าร่วมกิจกรรม       │  --text-xl 600, line-height 1.5
│ DENT CMU OPEN HOUSE บอกกันหน่อยนะ :) │
│ พิมพ์ได้สูงสุด 3 คำ                   │  --text-sm muted (when wordsPerSubmission > 1)
│                                    │
│ ┌──────────────────────────────┐   │
│ │ คำที่ 1                       │ 0/25│  each input 52px, radius 8, border-field
│ └──────────────────────────────┘   │
│ ┌──────────────────────────────┐   │
│ │ คำที่ 2 (ไม่บังคับ)            │    │
│ └──────────────────────────────┘   │
│ ┌──────────────────────────────┐   │
│ │ คำที่ 3 (ไม่บังคับ)            │    │
│ └──────────────────────────────┘   │
├────────────────────────────────────┤
│ [          ส่งคำตอบ           ]     │  disabled until ≥1 non-empty word
└────────────────────────────────────┘
```

- Inputs: first `required`, others optional; `maxlength="25"`, `enterkeyhint="next"` (last: `"send"`), `autocomplete="off"`, `autocorrect="off"`. Enter moves to next field; on last submits.
- Character counter appears at ≥ 20 chars (`aria-live="polite"` announces only at 25).
- Duplicate words within one submission are merged client-side with a hint `คำซ้ำถูกรวมแล้ว`.
- Draft kept per slide in `sessionStorage` (survives slide flip-backs and reloads).

#### 3.4.5 Multiple Choice Touch Cards

```
┌────────────────────────────────────┐
│ คุณสนใจคณะทันตแพทยศาสตร์แค่ไหน?       │  --text-xl 600
│ เลือก 1 ข้อ                          │  or "เลือกได้สูงสุด 2 ข้อ"
│                                    │
│ ┌──────────────────────────────┐   │
│ │ ◯  ● ชอบมาก                  │   │  card min-height 60px, radius 12, white, --shadow-1
│ └──────────────────────────────┘   │
│ ┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓   │
│ ┃ ◉  ● ชอบ                  ✓  ┃   │  selected: 2px primary border, --ml-primary-soft bg
│ ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛   │
│ ┌──────────────────────────────┐   │
│ │ ◯  ● อยากเรียนทันตะเลย!        │   │  long labels wrap (no clamp on mobile)
│ └──────────────────────────────┘   │
├────────────────────────────────────┤
│ [          ส่งคำตอบ           ]     │
└────────────────────────────────────┘
```

- Markup: `<fieldset>` + `<legend>` (question) + each card is a `<label>` wrapping a native `<input type="radio">` (single) or `<input type="checkbox">` (multi). Native input visually replaced by a 22px custom indicator but remains in the accessibility tree (`appearance: none` styled, not `display:none`).
- Colour dot (10px) = bar colour on the big screen, helping people find "their" bar.
- Multi-select: when `maxSelections` reached, unselected cards get `aria-disabled` look (60% opacity) and a hint `เลือกครบ 2 ข้อแล้ว`; tapping one shakes the hint (reduced motion: no shake).
- Press feedback: scale 0.98 for `--dur-1`; optional `navigator.vibrate(10)` on selection when supported.

#### 3.4.6 Submission Confirmation

```
┌────────────────────────────────────┐
│                                    │
│               ( ✓ )                │  64px circle, success; checkmark stroke draw 400ms spring
│        ส่งคำตอบแล้ว!                 │  --text-2xl 700
│   ดูคำตอบของคุณบนจอได้เลย 👀          │  --text-md ink-2
│                                    │
│   ┌──────────────────────────────┐ │
│   │ ภูมิ                          │ │  "your card" mirrors the feed card on the big screen
│   │ ประทับใจ · สนุก                │ │
│   └──────────────────────────────┘ │
│                                    │
│   [ ＋ ส่งคำเพิ่ม ]   (WC, multiple)  │  secondary button
│   [ ✎ เปลี่ยนคำตอบ ] (MC, change)    │
└────────────────────────────────────┘
```

- Live region: container `role="status"` announces "ส่งคำตอบแล้ว".
- WC submit-more counter: `ส่งไปแล้ว 2 ครั้ง`.
- If neither multi-submission nor change is allowed: no buttons; text `รอคำถามถัดไปจากผู้นำเสนอ`.

#### 3.4.7 Locked, Waiting & Slide-Change States

| State | Visual | Copy |
|-------|--------|------|
| **Locked** (`votingLocked`) | 64px lock icon in warning-soft circle; question still visible above; inputs replaced; user's submitted answer card shown if any | `ปิดรับคำตอบแล้ว` / `ขอบคุณที่ร่วมสนุก! รอคำถามถัดไปนะ` |
| **Waiting** (no active slide / presenter not presenting) | Three pulsing dots (reduced motion: static), logo | `รอผู้นำเสนอเริ่มกิจกรรม…` / `Waiting for the presenter…` |
| **Presentation ended** | Check icon | `จบกิจกรรมแล้ว ขอบคุณที่เข้าร่วม 🎉` |
| **Slide changed while typing** | New question slides in; toast at top (3s) | `ผู้นำเสนอเปลี่ยนคำถามแล้ว` — draft for previous slide kept in sessionStorage |
| **Results hidden** | No change for participants (they can still answer) | — |
| **Room full / rate-limited** | Inline error card with retry countdown | `มีผู้ใช้จำนวนมาก กำลังลองใหม่ใน 3 วินาที…` |
| **Submission error** | Inline danger banner above action bar, button re-enabled, draft intact | `ส่งไม่สำเร็จ ลองอีกครั้ง` |

---

## 4. Component Catalogue (shared)

| Component | Variants | Key spec |
|-----------|----------|----------|
| `Button` | primary, secondary (white + shadow-1), ghost, danger, icon | Heights 32 / 40 / 56; radius full; `min-height` (Thai); focus ring §1.6; disabled = 40% opacity + `disabled` attr (not just aria). Loading: spinner replaces icon, label stays, `aria-busy="true"`. |
| `TextField` | single, textarea, code | Border `--ml-border-field`; hover ink-2; focus 2px primary; `:user-invalid` 2px danger + error text; counter optional. |
| `Switch` | — | `<input type="checkbox" role="switch">`, label clickable, 36×20. |
| `Segmented` | 2–4 items | Radio group, track workspace bg, selected white pill + shadow-1. |
| `Chip/Pill` | neutral, primary, success, warning | 24px, `--text-xs` 600, radius full. |
| `Tooltip` | hint, rich (names list) | Popover API + anchor positioning; 8px radius; bg `--ml-ink` (hint) or surface + shadow-2 (rich). |
| `Toast` | info, success, undo | Bottom-centre (editor) / top (mobile); `role="status"`; auto-dismiss 4s (undo 6s); pauses on hover/focus. |
| `Dialog` | modal, fullscreen, bottom-sheet (mobile) | Native `<dialog>` §6.1. |
| `SlideStage` | editor, thumbnail, present | §1.8; props: `slide`, `aggregate`, `theme`, `mode`, `showSample`. |
| `WordCloud` | sample, live | §5. |
| `BarChart` | sample, live, hidden | §3.3.6. |
| `QrCard` / `QrModal` | corner, fullscreen | §3.3.3–3.3.4. |
| `FeedItem` | WC, MC | §3.3.7. |
| `Counter` | online, responses | Tabular nums, count-up animation interruptible. |

---

## 5. Word Cloud Visual & Layout Rules (UX contract for the renderer)

1. **Normalisation display:** words are grouped by normalized key (trim, NFC, lowercase Latin, collapse spaces, strip zero-width chars) but **displayed using the most frequent original casing/spelling**.
2. **Measurement:** measure each word with `CanvasRenderingContext2D.measureText()` using the exact stage font (after `document.fonts.ready`), box height = `actualBoundingBoxAscent + actualBoundingBoxDescent` (captures Thai above/below marks) + `0.12em` padding top and bottom, width = `actualBoundingBoxLeft + actualBoundingBoxRight` + `0.18em` each side.
3. **Placement:** spiral (Archimedean, centre-out, slightly wider than tall — 16:9 aspect) collision against measured boxes; largest first; deterministic seed per slide so re-renders are stable; words that existed keep approximate positions (FLIP animate deltas).
4. **Rendering:** DOM `<span>`s absolutely positioned (crisp text, selectable, accessible, tooltippable) — not `<canvas>` pixels.
5. **Fit:** if layout fails, scale the whole size range down 10% and retry (max 4 tries), then truncate by count with the `+N คำอื่น` chip.
6. **Accessibility:** no `role="img"` on the cloud; instead a visually hidden `<ol>` lists the top 20 words with counts ("ประทับใจ 21 คน") for screen readers; visual spans are `aria-hidden` unless keyboard-focus mode is on.

---

## 6. Accessibility & Modern Web Platform Specs

### 6.1 Dialogs — native `<dialog>`

Used for: Slide Type Picker, Fullscreen QR Modal, Reset confirm, Delete deck confirm, Shortcut help, mobile Change-name sheet.

```html
<dialog id="qr-modal" closedby="any" aria-labelledby="qr-modal-title">
  <div class="dialog-body">
    <h2 id="qr-modal-title">สแกนเพื่อเข้าร่วม · Scan to join</h2>
    …
    <button type="button" commandfor="qr-modal" command="close" aria-label="ปิด">✕</button>
  </div>
</dialog>
```

Rules:
- Open with `dialog.showModal()` only (top layer, inert background, focus trapping, `Esc` → `cancel`). **Do not** add `role="dialog"` or `aria-modal="true"` — they are implicit for a modal `<dialog>`.
- `aria-labelledby` → the visible heading; optional `aria-describedby` for confirm text.
- Initial focus: `autofocus` on the most useful control (Picker: default type button; Confirm: the **Cancel** button; QR modal: close button). Focus returns to the invoker automatically on close.
- Close paths: ✕ button (`command="close"` via Invoker Commands, with a JS `onclick → dialog.close()` fallback), `Esc`, backdrop click via `closedby="any"`.
- Confirm dialogs that destroy data use `closedby="closerequest"` (Esc allowed, backdrop click **not**) to prevent accidental dismissal mid-decision; they never auto-confirm.
- CSS:

```css
dialog { padding: 0; border: 0; border-radius: var(--r-lg); box-shadow: var(--shadow-3);
         max-height: calc(100dvh - 32px); overflow: auto; }
dialog:modal { overscroll-behavior: contain; }
dialog::backdrop { background: var(--ml-scrim); overscroll-behavior: contain; }
html:has(dialog:modal) { overflow: hidden; }   /* scroll lock behind modal */
dialog { transition: opacity var(--dur-3) var(--ease-standard), scale var(--dur-3) var(--ease-standard),
                     display var(--dur-3) allow-discrete, overlay var(--dur-3) allow-discrete;
         opacity: 0; scale: .98; }
dialog[open] { opacity: 1; scale: 1; }
@starting-style { dialog[open] { opacity: 0; scale: .98; } }
```

- **Safari / older-browser fallback for `closedby`:** feature-detect and polyfill light-dismiss:

```ts
const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
if (!supportsClosedBy) {
  dialog.addEventListener('click', (e) => {
    if (dialog.getAttribute('closedby') !== 'any' || e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();           // click landed on ::backdrop
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    if (!inside) dialog.close();
  });
}
// Invoker Commands fallback: if !('command' in HTMLButtonElement.prototype) wire [commandfor] buttons manually.
```
  The `.dialog-body` wrapper (dialog has `padding: 0`) guarantees clicks on content never hit the `dialog` element itself. `Esc` works natively in all target browsers.

### 6.2 Forms — HTML5 constraint validation + `:user-invalid`

- Every input uses native constraints (`required`, `minlength`, `maxlength`, `pattern`, `type="url"`). Thai custom messages via `setCustomValidity()` on `input`, e.g. pattern mismatch on room code → `รหัสต้องเป็นตัวเลข 6 หลัก`.
- Forms use `novalidate` **only to suppress native bubbles**; submission still calls `form.checkValidity()` / `reportValidity()` logic in our handler, and the first invalid field gets focus.
- Styling only after interaction:

```css
input:user-invalid, textarea:user-invalid { border-color: var(--ml-danger); outline-color: var(--ml-danger); }
.field:has(:user-invalid) .field-error { display: flex; }   /* error text visible */
```

- **ARIA sync** (CSS pseudo-class is not exposed to AT): on `input`, `blur` and `invalid` events set `aria-invalid="true|false"` to mirror `!el.validity.valid && el.matches(':user-invalid')` (on submit attempt: mirror `!el.validity.valid`). Error element `id="{name}-error"` is referenced by `aria-describedby` alongside the hint; it contains `el.validationMessage` and uses `role="alert"` only on submit (not on every keystroke).
- Fallback for browsers without `:user-invalid`: add `.touched` class on `blur`/submit and style `.touched:invalid`.

### 6.3 Keyboard Navigation

| Area | Keys |
|------|------|
| Global editor | `⌘/Ctrl+M` new slide (picker), `⌘/Ctrl+Enter` present, `⌘/Ctrl+D` duplicate slide, `⌘/Ctrl+Z` undo delete (toast), `F6` cycles landmarks: header → strip → canvas → inspector |
| Slide strip | `↑/↓` select, `Alt+↑/↓` reorder, `Delete` delete (undo toast), `Enter` focus canvas title |
| Picker dialog | Arrow keys between type buttons, `Enter/Space` select, `Esc` close |
| Inspector MC options | `Enter` add next option, `Backspace` on empty removes, `Alt+↑/↓` reorder |
| Presentation | `←/→`, `PageUp/PageDown`, `Space`, `Home/End`, `L`, `H`, `Q`, `⇧Q`, `N`, `F`, `?`, `Esc` (see §3.3.9) |
| Mobile | `Enter` moves through WC inputs then submits; arrow keys move within radio group (native) |

- Landmarks: `<header>`, `<nav aria-label="สไลด์">` (strip), `<main>` (canvas), `<aside aria-label="ตัวตรวจสอบ">` (inspector). Skip link "ข้ามไปที่เนื้อหา" first in tab order.
- Visible focus everywhere (`:focus-visible` ring 2px primary + 2px offset; on dark stage, `--stage-focus`).

### 6.4 WCAG 2.2 AA Checklist

- Text contrast ≥ 4.5:1 (body) / 3:1 (large ≥ 24px or 18.66px bold) — verified in §1.1–1.3. UI component boundaries ≥ 3:1 (`--ml-border-field` 3.2:1, all bar fills ≥ 3:1).
- Colour is never the only signal: selected MC card has check icon + border; locked uses icon + text; feed links colours **and** shows text.
- Target size ≥ 24×24 (2.5.8) everywhere; mobile ≥ 48×48.
- Reflow: mobile join works at 320px width & 200% zoom; editor at 1024px.
- Motion: `prefers-reduced-motion` honoured (§1.9); no flashing > 3/s (new-word highlights capped).
- Live updates: participant status uses `role="status"`; presenter feed is `role="log" aria-live="off"` by default (projection context; avoids SR flooding) with a toggle in ⋯ to enable polite announcements throttled to 1 per 5s.
- Language: `lang="th"` root, `lang="en"` on English-only strings.
- Focus not obscured (2.4.11): floating control bar and sticky mobile action bar reserve `scroll-padding-bottom` equal to their height.
- Single-character shortcuts can be disabled (2.1.4).
- Accessible authentication: n/a (no login); name entry has no cognitive test.

---

## 7. Microcopy Deck (Thai primary · English secondary)

| Key | Thai | English |
|-----|------|---------|
| present | นำเสนอ | Present |
| newSlide | สไลด์ใหม่ | New slide |
| pickerSection | คำถามแบบโต้ตอบ | Interactive questions |
| wc | Word Cloud (เมฆคำ) | Word Cloud |
| mc | Multiple Choice (หลายตัวเลือก) | Multiple Choice |
| questionPh | พิมพ์คำถามของคุณ… | Type your question… |
| saved | บันทึกแล้ว | Saved |
| joinBar | เข้าร่วมที่ {url} · ใช้รหัส {code} | Join at {url} · code {code} |
| scanToJoin | สแกนเพื่อร่วมตอบ | Scan to join |
| waitingFirst | รอคำตอบแรก… | Waiting for the first answer… |
| liveFeed | คำตอบล่าสุด | Live answers |
| online | {n} ออนไลน์ | {n} online |
| responses | {n} คำตอบ | {n} responses |
| locked | ปิดรับคำตอบแล้ว | Voting closed |
| hidden | ผลลัพธ์ถูกซ่อนไว้ | Results hidden |
| joinTitle | เข้าร่วมกิจกรรม | Join |
| codeHint | กรอกรหัสที่แสดงบนจอ | Enter the code on the screen |
| codeError | รหัสต้องเป็นตัวเลข 6 หลัก | Code must be 6 digits |
| roomNotFound | ไม่พบห้องรหัสนี้ ลองตรวจสอบอีกครั้ง | Room not found |
| nameTitle | ตั้งชื่อของคุณ | Choose your name |
| nameSub | ชื่อนี้จะแสดงบนจอพร้อมคำตอบของคุณ | Shown on screen with your answer |
| nameRequired | กรุณาตั้งชื่อก่อนนะ | Please enter a name |
| randomName | สุ่มชื่อ | Random name |
| continue | ไปต่อ | Continue |
| submit | ส่งคำตอบ | Submit |
| submitted | ส่งคำตอบแล้ว! | Submitted! |
| seeScreen | ดูคำตอบของคุณบนจอได้เลย | Look for your answer on the screen |
| submitMore | ส่งคำเพิ่ม | Submit another |
| changeAnswer | เปลี่ยนคำตอบ | Change answer |
| waitingPresenter | รอผู้นำเสนอเริ่มกิจกรรม… | Waiting for the presenter… |
| slideChanged | ผู้นำเสนอเปลี่ยนคำถามแล้ว | The question changed |
| reconnecting | กำลังเชื่อมต่อใหม่… | Reconnecting… |
| localhostWarn | "localhost" ใช้ได้เฉพาะเครื่องนี้ — โทรศัพท์จะเข้าไม่ได้ | "localhost" only works on this computer |
| exportCsv | ส่งออก CSV | Export CSV |
| reset | ล้างผลลัพธ์ | Reset results |

---

## 8. Responsive & Edge Cases

- **Very long Thai question (>140 chars):** stage title steps 64u → 52u → 44u, max 3 lines; content area shrinks accordingly; WC re-fits.
- **Long names (24 chars, no spaces, e.g. Thai):** feed clamps to 1 line with ellipsis; tooltip wraps with `overflow-wrap: anywhere`.
- **Emoji in answers/names:** allowed; rendered with system emoji font fallback appended to font stacks (`"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji"`).
- **8 MC options with long labels:** bar width shrinks to min 120u; labels 2-line clamp; full labels in tooltip.
- **Projector at 1024×768 (4:3):** stage letterboxed; control bar in real px remains usable.
- **Presenter opens /present on a laptop then drags to projector:** layout is purely container-unit based → reflows instantly; QR re-renders as SVG at any size.
- **Phone rotated to landscape:** single column remains, max-width 480 centred; action bar stays sticky.
- **Slow venue Wi-Fi:** submit button shows `กำลังส่ง…` with spinner after 300ms; idempotent retries (architecture) prevent duplicates; user never loses typed text.
- **Dark theme QR:** always on white tile (scannability).

---

## 9. Acceptance Criteria (design QA)

1. Editor visually matches ref. #1: grey workspace `#F2F3F5`, numbered thumbnail strip with primary outline on selection, white 16:9 canvas with logo top-right and top-left regular-weight title; Thai title with tone marks (`รู้สึก…ที่ได้เข้าร่วม…`) never clipped at any zoom.
2. Empty WC slide in editor shows pastel sample cloud like ref. #3 with an inline-editable question box (lavender hover border) and a "ตัวอย่าง · Sample" chip.
3. Slide Type Picker matches ref. #2 styling (grey section label with ⓘ, icon+label items, pill hover, ✕) and offers **only** Multiple Choice and Word Cloud.
4. Presentation shows join bar + corner QR; `⇧Q`/click opens fullscreen QR with working Base URL override and localhost warning; phone scanning the QR lands on `/join/:code`.
5. Participant can go QR → name → answer → confirmation in ≤ 3 interactions with a saved name skipping step 2 on return.
6. A submission appears in the presenter feed as **name + answer** within the broadcast window, the word/bar updates with an interruptible animation, and hovering the word/bar lists participant names.
7. `L` locks voting and all phones switch to the Locked state; `H` hides results while the response counter continues; `←/→` changes slide and phones follow; `N`, `Q`, `F` toggle rail feed, QR, fullscreen.
8. All dialogs are native `<dialog>` opened with `showModal()`, close on Esc/backdrop (polyfilled in Safari), with no `role="dialog"`/`aria-modal` attributes, and background scroll is contained.
9. Invalid inputs show error styling only after interaction (`:user-invalid`), with `aria-invalid` and `aria-describedby` in sync.
10. axe-core run on editor, presentation and join pages returns zero serious/critical violations; contrast values match §1.
