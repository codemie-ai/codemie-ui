# Code Review — EPMCDME-14672

## Decision

**request-changes**

## Confidence

**high (0.94)**

Reviewed the frozen diff, current source at `479cce9cd`, approved spec/plan, and the applicable
repository architecture, component, accessibility, state, security, styling, quality-gate, and
testing guides.

## Findings

### 1. [high] A concurrent submit is treated as a decline and can discard current toolkit edits

**Evidence**

- `src/pages/assistants/hooks/useRenameConflictCheck.ts:29-32` returns `false` when
  `inFlightRef.current` is already set.
- `src/pages/assistants/components/AssistantForm/AssistantForm.tsx:440-445` interprets any
  `false` result as a user decline, restores `assistant?.toolkits`, and blocks the transition.
- The outer edit-page Save button is only disabled by `isLoading` at
  `src/pages/assistants/EditAssistantPage.tsx:119-120`; it does not observe the rename check's
  in-flight state. Form submission via Enter can also race the first check.

If a user submits twice while the first preview request is pending, the second submission can
restore the saved toolkit list before the first request resolves. This loses unsaved toolkit
changes and may leave the eventual confirmation modal detached from the user's current form
state. A busy/concurrent result must be a no-op (or a distinct non-decline outcome), not the same
value used for an explicit user decline.

### 2. [medium] Production caller coverage required by the approved plan is still missing

The `id` guard correctly fixes the prior clone/template correctness finding:
`src/pages/assistants/utils/checkForRenameConflict.ts:64` skips the `id: ''` objects produced by
`src/pages/assistants/NewAssistantPage.tsx:86-114`, and the detector regression test covers an
unsaved object at `src/pages/assistants/utils/__tests__/checkForRenameConflict.test.ts:91-99`.
The second prior finding is also fixed: the design artifact now shows the correct
`api.post(url, requestBody, options)` order at
`docs/superpowers/specs/2026-09-03-epmcdme-14672-git-tools-rename-warning-design.md:89-92`.

However, the approved plan explicitly requires production-shaped clone/template and
chat/configuration caller coverage (`plan.md:46-62`). The form suite only exercises
`assistant={undefined}` for creation at
`src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx:284-300`; it
does not render the `id: ''` clone/template object or the real chat caller. The implementation
fix is present, but acceptance criteria 7-8 and the plan's caller/restoration proof remain
unverified.

### 3. [low] Rename pairs are rendered without list semantics

`src/pages/assistants/components/AssistantForm/AssistantForm.tsx:973-976` renders each
`oldName → newName` pair as an independent `div`. This is a list of affected tool renames and
should use list semantics (`ul`/`li` or an equivalent accessible structure), consistent with
`.ai-run/guides/patterns/accessibility-patterns.md`'s modal/list guidance.

## Strengths

- The prior unsaved-assistant bug is fixed at the shared detector boundary rather than in
  individual callers.
- The prior preview API-call-order documentation defect is fixed.
- Detection covers URL changes, Code-context-to-repository transitions, repository-to-Code
  transitions, selected Git tools, and the approved narrow URL normalization.
- The store owns the API call, maps the snake-case response, and fails open with the established
  toaster behavior.
- The hook filters unchanged preview pairs and resets pending/in-flight state after accept,
  decline, and no-change paths.
- The submit check remains before the existing missing-integration/save chain; no new dependency,
  route, HTML sink, redirect, secret, or cross-window messaging surface was introduced.

## Verification

Executed after `npm ci`:

- `npm ci` — dependencies installed; Husky's `prepare` could not lock `.git/config` in the
  sandbox (`Operation not permitted`).
- `npm run typecheck` — passed.
- `npm run lint` — passed, with the repository's existing React-version warning.
- Focused rename/form unit gate — **4 files, 25 tests passed**:
  `checkForRenameConflict`, `useRenameConflictCheck`, `assistants.renamePreview`, and
  `AssistantForm`.
- `git diff --check bb79a985a..479cce9cd` — passed.

## Verification gaps

- No real backend contract test validates the preview response shape or rename semantics.
- No browser/manual verification in this round confirms modal focus/keyboard behavior or the
  actual edit, chat-configuration, and clone/template save flows.
- The focused `AssistantForm` run passes but emits repeated
  `useGuardrailAssignmentPanelData.ts:46` `TypeError: Cannot read properties of undefined
  (reading 'map')` messages from its incomplete fixture; the test signal is therefore noisy and
  should not be treated as clean runtime evidence.
- The focused run also reports Vitest/Vite `WebSocket listen EPERM` sandbox warnings.
- Full unit and integration suites were not rerun in this round; the prior report's full-suite
  results are not new evidence for the updated commit.

single-agent fallback; nested fan-out unavailable
