# EPMCDME-18217 Task 1 evidence

## Decision (final, after variant d): REPRODUCED in WebKit and Chromium, cause as hypothesised. Continue with Task 3.

Variant (d) reproduces the lock. After the first-read failure on a new chat, `.ql-editor` has `contenteditable="false"`, its container has `ql-disabled`, Send stays disabled and typing does nothing.

Cause (observed in the timeline below): on Send the editor remounts with `readOnly=true` / `disabled=true`. The error then flips `disabled` to `false` while Quill does not exist yet. The `[disabled]` effect (`Editor.tsx:164-173`) runs, finds no Quill and returns. When Quill is created later, PrimeReact uses the `readOnly` captured at mount (`Editor.tsx:206`; `configuration.readOnly` in `editor.esm.js`), which was `true`. Nothing re-syncs it.

It is not WebKit-only: Chromium shows the same result under variant (d).

The earlier result (variants a, b, c: cannot reproduce) is kept at the bottom. It was correct for what it ran, but variant (b) did not isolate the window; variant (d) does.

## Variant (d): hold the Quill creation of the remounted editor until the error is shown

Run: `node repro.mjs <webkit|chromium> d`.

Mechanism. `main.tsx` imports `quill` statically, so the module is already loaded and a network delay (what variant b did) cannot hold it. Variant (d) instead rewrites the dev-served `primereact_editor.js` so PrimeReact's `import('quill')` waits on `window.__quillGate`. The gate is armed right before Send (the first editor, created before that, is unaffected) and released about 1 s after the error text appears. A 40 ms sampler records the timeline, reading `readOnly` (PrimeReact prop) and `disabled` (our `Editor` prop) from the React fiber of `.editor`.

Setup as before (Vite on :5174, json-server mock on :8081). The mock was started from a temp copy with the middleware renamed to `.cjs`, because `mock-server/middleware.js` is CommonJS in a `"type": "module"` package. Repo files untouched.

### Timeline (WebKit, ms since page start)
| t | Quill exists | contenteditable | ql-disabled | Stop button | error text | `readOnly` | `disabled` |
|---|---|---|---|---|---|---|---|
| 44943 (gate armed, before Send) | yes | true | no | no | no | false | false |
| 46604 (after Send, remounted) | **no** | - | no | yes | no | true | true |
| 47492 (error shown) | **no** | - | no | no | yes | false | **false** |
| 49175 (gate released, Quill created) | yes | **false** | **yes** | no | yes | false | false |

Chromium shows the same sequence: 42534 remount with `disabled=true`; 42932 error with `disabled=false` and no Quill; 43837 Quill created with `contenteditable="false"` and `ql-disabled`.

### Requested fields
| Field | WebKit (d) | Chromium (d) |
|---|---|---|
| `ql-disabled` | on `ql-container ql-snow ql-disabled` | same |
| `.ql-editor` contenteditable | `false` | `false` |
| message `inProgress` | not read from the store; Stop button gone and error text shown | same |
| `Editor` `disabled` prop when error shown | false | false |
| Quill existed when `disabled` flipped true to false | **no** | **no** |
| Typing "again" after clicking the editor | no text (innerText is a newline) | same |
| Send enabled | no | no |
| "Maximum update depth exceeded" in console | 0 | 0 |

Files: `webkit-d.json`, `webkit-d.console.log`, `webkit-d.png`, `chromium-d.json`, `chromium-d.console.log`, `chromium-d.png`. The JSON holds the full timeline.

Caveat: the held import is a synthetic way to make Quill creation slow, and the hold lasts until the error is shown, which is the extreme of the window. It shows the lock occurs whenever Quill is created after `disabled` returned to false. It does not show how often real Safari hits that ordering, nor that a real network break produces it.

## PrimeReact `onLoad` with `showHeader={false}`

**It fires.** The earlier note here (that it would not, because of `toolbar: false`) was wrong. PrimeReact calls `onLoad` only if `quill.getModule('toolbar')` is truthy, and builds its config as `{ toolbar: showHeader ? toolbarRef : false, ...props.modules }`. `src/components/Editor/quillModules.ts:214` sets `toolbar: {}` in the modules, which is spread last and overrides `false`, so the toolbar module exists.

Measured with a probe on the `onLoad` call in the served chunk (variant d, WebKit): two calls, at 14115 ms (first editor) and 50372 ms (the held, remounted editor, right after the gate was released). So `onLoad` works as a "Quill is ready" signal for option A.

Fragility: this depends on `toolbar: {}` in `quillModules.ts`. If that is dropped, `onLoad` stops firing, and the existing `onLoad` body in `Editor.tsx` (content seeding, autofocus, `onEditorLoad`) stops running too.

## "Maximum update depth exceeded"

**Source not identified; no link to the lock found.**
- Zero occurrences in every run: WebKit a, b, c, d and Chromium a, d (`*.console.log`).
- The research candidate (`onFilesChange` from `usePromptFilesHandoff`) does not hold: it is a `useCallback` with `[]` deps, so it is stable, and the effect at `ChatPrompt.tsx:283` depends only on `[files, onFilesChange]`.
- The ticket says it appears twice on the new-chat page before any failure in a real environment. The mock harness does not reproduce it.
- The lock occurs in variant (d) without that error, so it is not needed for the lock. Recorded as a separate, unreproduced finding; not fixed.

---

# Earlier results (variants a, b, c; superseded by the decision above)

## Setup
- Vite dev server on :5174 (proxy to json-server mock on :8081, because :5173/:8080 needed real auth).
- Playwright 1.60 (borrowed from another checkout), WebKit build 2359 via explicit `executablePath`, headless, Windows.
- `repro.mjs <webkit|chromium> <a|b|c>`: wraps `window.fetch` so the `/conversations/<id>/stream` POST returns a 200
  `application/x-ndjson` response whose body stream errors with `TypeError('Load failed')` on the first read.
  Mock gaps (user, profile-settings, new conversation, assistants) are stubbed with `page.route`.
- Flow: new chat with an assistant preselected, type "hello", click Send, wait, record state, then click the editor and type "again".

## Results (state after the error text appears)
| Run | `.ql-editor` contenteditable | `ql-disabled` | typing "again" works | Send enabled after typing | "Maximum update depth" |
|---|---|---|---|---|---|
| WebKit (a) first-read failure | true | none | yes | yes | 0 |
| WebKit (b) Quill chunk delayed 4 s | false at +4 s (request still in progress, Stop button shown), true after the error landed | cleared | yes | yes | 0 |
| WebKit (c) failure after 3 s | true | none | yes | yes | 0 |
| Chromium (a) | true | none | yes | yes | 0 |

Screenshots and console logs sit next to this file (`webkit-*.png`, `*.console.log`, `*.json`).

## Why those runs missed it (reading of the later evidence)
- Variant (b) did not isolate the "disabled flipped before Quill exists" window: the delay was a network route on a module that `main.tsx` already imports statically, so it held nothing.
- Variants (a) and (c) never had Quill missing at the moment `disabled` flipped (not timed in those runs).
- Playwright WebKit on Windows is not Safari on macOS/iOS, and the backend is a mock; real error timing is only approximated.

## Post-fix verification (WebKit, variant d)

Fix: `Editor.tsx` applies the current `disabled` value in `onLoad` after Quill is created (via `disabledRef`). Test: `src/components/Editor/__tests__/Editor.disabledSync.test.tsx`.

Run: `node repro.mjs webkit d` on the fixed working tree. Pre-fix files are kept outside the repo, not in this folder.

| Field | Pre-fix (d) | Post-fix (d) |
|---|---|---|
| `.ql-editor` contenteditable after error | `false` | `true` |
| `ql-disabled` on container | yes | no |
| Typing "again" | no text | text accepted |
| Send enabled after typing | no | yes |
| `onLoad` calls | not checked | 2 (first editor, then held editor after gate release) |
| "Maximum update depth exceeded" | 0 | 0 |

Note: the `pageerror` "document.body.innerText" appears in both runs; it is from the harness, not the fix.

Not run yet: Chromium (d) post-fix, and real Safari on macOS (QA).

## Post-fix verification, independent re-run (WebKit and Chromium, variant d)

Same harness against the fixed `Editor.tsx` (the `disabledRef` + `onLoad` change already in the working tree; I did not write it). `repro.mjs` now waits up to 15 s after the gate release for `contenteditable="true"` and records `dHeld.msFromReleaseToEditable`. Files: `webkit-d-fixed.*`, `chromium-d-fixed.*`.

| Field | WebKit (d), fixed | Chromium (d), fixed |
|---|---|---|
| `.ql-editor` contenteditable after settle | `true` | `true` |
| `ql-disabled` | none | none |
| Release to editable | 3624 ms | 38 ms |
| Typing "again" | accepted | accepted |
| Send enabled after typing | yes | yes |
| "Maximum update depth exceeded" | 0 | 0 |

Observed in WebKit: Quill is created read-only (timeline shows `contenteditable="false"`, `ql-disabled`), then `onLoad` flips it to editable about 2.7 to 3.6 s later. In two earlier runs with a fixed 2 s settle window the script read the in-between state and the typing click timed out. That delay was not present in the Chromium run and I did not find its cause: the whole WebKit page is slow in this harness (sampler gaps of several seconds), so it may be harness cost, but it is unproven. Real Safari may differ.

Test-first evidence (unit): `Editor.disabledSync.test.tsx` run against a temporary copy of HEAD's `Editor.tsx` fails test (1) with `expected false to be true`; tests (2) and (3) pass. Against the current `Editor.tsx` all 3 pass.

Not verified: real Safari on macOS or iOS, a real network break, the "Maximum update depth exceeded" source.
