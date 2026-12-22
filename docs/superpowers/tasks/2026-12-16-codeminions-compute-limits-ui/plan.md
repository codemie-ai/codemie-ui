# CodeMinions Compute Limits UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Show why a CodeMinion session was refused or stopped by a concurrency or monthly-compute limit, keeping Continue, Clear and answering usable.

**Architecture:** Table-driven additions at existing seams: `SEND_REFUSALS` for 422 refusal reasons, a `STOP_REASON_TEXT` table read by `CodeMinionNotice`. No new screens, state machine or i18n (hardcoded English, as around it). Commit per task using the repository's existing convention. Tests are skipped by user instruction (CI runs them); keep code lint and typecheck clean.

**Tech Stack:** React/TSX, Valtio, TypeScript.

---

## Acceptance criteria

Full list in `spec.md` (AC-1..AC-8). In short:

- Five refusal reasons each show their own text; the per-user ceiling text is distinct; unknown limit-like reasons show a generic limit text with the backend message.
- After a refusal, session state is unchanged and the typed text returns to the prompt.
- `stop_reason === 'limit'` shows a quota message under `continue`, `closed` and `answer`, never "The session failed.", including after reopening.
- A limit-stopped session in `continue` mode can still send; answering while quota-stopped is not an error.
- Clear works on a limit-stopped session; the quota warning renders as a normal history entry.

### Task 1: Limit refusal reasons

**Test-first:** no — user instruction skips tests; CI covers them.

**Files:**
- Modify: `src/store/sendRefusal.ts:53-66`

- [ ] **Step 1:** Add a single constant table of the five assumed reason strings (`project_concurrency_limit`, `member_concurrency_limit`, `project_monthly_quota`, `member_monthly_quota`, `user_session_ceiling`) mapped to distinct English texts, so the strings are correctable in one place. Spread its rows into `SEND_REFUSALS`. The per-user ceiling text must differ in wording from the other four (installation-wide session ceiling vs project/member limits).
- [ ] **Step 2:** Make the lookup (the function that resolves `details.reason` to text) fall back, for a reason not in the table that ends in `_limit`, `_quota` or `_ceiling`, to a generic text: "A compute limit prevents this session from starting." plus the backend `details` message when present. Other unlisted reasons still return null (existing generic path). Do not edit `chatGeneration.ts`; `_handleRequestError` already restores the draft and keeps state.

### Task 2: Stop reason `limit` in the session notice

**Test-first:** no — user instruction skips tests; CI covers them.

**Files:**
- Modify: `src/utils/codeminionChat.ts:64-84` (add optional `answer_saved?: boolean` to `CodeMinionDetail`; add `STOP_REASON_TEXT` table next to existing codeminion helpers, including `limit`: "The session stopped because a compute limit was reached.")
- Modify: `src/pages/chat/components/CodeMinionNotice.tsx:37-98`

- [ ] **Step 1:** In `utils/codeminionChat.ts`, add `STOP_REASON_TEXT: Record<string, string>` containing `limit` (and move the existing `revoked` text into it only if that is a trivial change; otherwise leave `revoked` as is).
- [ ] **Step 2:** In `CodeMinionNotice.tsx`, after the lifecycle-notice branch and before the `input === 'continue'` and `input === 'closed'` branches, add a branch: when `detail.stop_reason === 'limit'`, render `STOP_REASON_TEXT.limit` with the existing `continue_until` line, whatever `input` is. When `detail.answer_saved` is true, also show "Answer saved. It will be used when the session resumes." Absence of the flag must change nothing. This guarantees `closed` + `limit` never reaches "The session failed.".
- [ ] **Step 3:** Leave `STATE_INFO`, `CodeMinionStatusBadge` and `ChatHeader` untouched; prompt mode stays `continue` under `idle:continue`.

### Task 3: Implementer checks (Clear, quota warning, answer path)

**Test-first:** no — verification by reading code; no tests per user instruction.

**Files:**
- Modify: `src/store/conversationStream.ts` (only if Step 2 finds a new frame kind; minimal classification, leave `GATEWAY_KINDS` alone)

- [ ] **Step 1 (Clear):** Grep chat components for the Clear action. Confirm it does not depend on `input` or `stop_reason` and that no client state resumes the old agent session on Clear. If a gate exists, relax it; add nothing new. If nothing blocks it, change nothing.
- [ ] **Step 2 (quota warning):** Inspect `src/store/__tests__/fixtures/codeminionFeed.ts` and `src/store/codeminionsMock.ts` for how lifecycle or warning entries arrive. If they are ordinary history entries, no change. Only a new frame kind justifies the minimal `conversationStream.ts` classification. Do not edit `chatGeneration.ts`.
- [ ] **Step 3 (answer):** Read the answer submit path (`chatGeneration.ts:1745-1800`) and confirm a successful submit while quota-stopped shows no refusal or error toast. Report findings; edit only if a gate contradicts AC-6, and then not `chatGeneration.ts` unless the spec's conditional case applies.
- [ ] **Step 4:** Run lint and typecheck one at a time (per `.ai-run/guides/quality-gates.md`); do not run tests.

## Negative-constraint pass

- No i18n: Tasks 1 and 2 use hardcoded English.
- No `chatGeneration.ts` or `ChatHeader` / `CodeMinionStatusBadge` edits: Tasks 1-2 avoid them; Task 3 edits only on the spec's conditional case.
- No client idempotency, no client quota or 80% computation, no admin screens: none planned.
- No tests: none planned, per user instruction and AGENTS.md.
