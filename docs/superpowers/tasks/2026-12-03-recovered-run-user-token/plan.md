# Resume a run that waits for the user's sign-in (EPMCDME-18241, UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Chat and workflow details page show "waiting for you" and a resume action for a run stopped in AUTHENTICATION_REQUIRED (token cause and MCP), and show the backend 403 refusal once.

**Architecture:** One shared parser (`workflowStopPayload.ts`) derives `stopKind` from the stop JSON. The chat stores `stopKind` on the message and `ChatPrompt` uses one trigger helper. The details page gets a separate banner. Status sets and polling do not change.

**Tech Stack:** React, TypeScript, Valtio, vitest + React Testing Library.

**Spec:** `docs/superpowers/tasks/2026-12-03-recovered-run-user-token/spec.md` (analysis: `technical-analysis.md` in the same folder).

Commit per task using the repository's existing convention (ticket key EPMCDME-18241). Do not touch backend or SDK. Do not add a quality-gate, browser or harness task: the calling flow owns them.

## Global Constraints

- Branch only on top-level `cause === "user_token_required"`; no cause, unknown cause or bad JSON = `mcp`.
- `WORKFLOW_STATUSES`, `WORKFLOW_FINAL_STATUSES`, `isChatActiveWorkflowStatus`, polling and `parseMCPAuthRequiredErrorPayload` stay unchanged. Existing MCP tests stay green.
- No owner check in the UI; no auto-resume.
- Copy: "waiting for you to sign in" (`user_token`), "waiting for MCP sign-in" (`mcp`), "Signed in. Resume the run." (banner after sign-in success).
- Backend 403 body: `{"error":{"message","details","help"}}`.
- Error text in toasts: use the existing `formatErrorMessage(body, true, true)` from `src/utils/api.ts:145` (`literal=true` escapes the text; `handleError` uses it at `:573`). No custom escaping helper.
- Both resume calls pass `skipErrorHandling: true` (`api.ts:237-240`, `:522-524`). The rejected value is a `Response` clone with `parsedError = {message, details, help}` (`api.ts:525`). Each caller's own catch shows exactly ONE toast: `toaster.error(formatErrorMessage({ error: err.parsedError }, true, true))`.

## Review Focus

- Bad/odd JSON in `response` (array, string, `null`, huge text): `getStopKind` gives `mcp`, never throws (Task 1).
- Status not AUTHENTICATION_REQUIRED but `response` holds stop-like JSON: `stopKind` null (Task 1, 2).
- Live turn that stops with no reload: `stopKind` set on stream-end and merge branches (Task 3).
- Resume refused with input sent: optimistic turn removed, status and `stopKind` restored, one toast (Task 4).
- Backend text containing HTML shows as text (Task 4, 6).

---

### Task 1: Shared stop-payload parser and trigger helper

**Files:**
- Create: `src/utils/workflowStopPayload.ts`
- Test: `src/utils/__tests__/workflowStopPayload.test.ts`
- Modify: `src/pages/workflows/WorkflowDetailsPage.tsx:58-67`
- Test: `src/pages/workflows/__tests__/WorkflowDetailsPage.authCallback.integration.test.tsx` (must stay green)

**Interfaces:**
- Produces:
  - `export const USER_TOKEN_REQUIRED_CAUSE = 'user_token_required'`
  - `export type StopKind = 'user_token' | 'mcp'`
  - `parseStopPayload(output: string | null | undefined): { cause?: string; authConfigId?: string } | null` (never throws; `null` for null, empty, non-JSON, non-object, array)
  - `getStopKind(status: string | null | undefined, output: string | null | undefined): StopKind | null` (null unless status is `AUTHENTICATION_REQUIRED`)
  - `isResumableStop(executionStatus: string | null | undefined, stopKind: StopKind | null | undefined): boolean`

**Test-first:** yes — `parseStopPayload('')`, `null`, `'not json'`, `'[1]'`, `'"x"'` return `null`; a payload without `cause` returns no `cause`; `getStopKind('Authentication required', <backend payload>)` is `'user_token'`; unknown cause and bad JSON give `'mcp'`; other status gives `null`; `isResumableStop` is false without `stopKind`.

- [ ] **Step 1:** Write `workflowStopPayload.test.ts` with the cases above (use `WORKFLOW_STATUSES.AUTHENTICATION_REQUIRED`, not a literal).
- [ ] **Step 2:** Implement the module (parse with try/catch; read `cause` and `auth_config_id` only when they are strings).
- [ ] **Step 3:** In `WorkflowDetailsPage.tsx:58-67` replace the ad hoc `JSON.parse` of `auth_config_id` with `parseStopPayload(output)?.authConfigId`. Behaviour stays the same.
- [ ] **Step 4:** Run `npx vitest run src/utils/__tests__/workflowStopPayload.test.ts src/pages/workflows/__tests__/WorkflowDetailsPage.authCallback.integration.test.tsx`; expect PASS.

### Task 2: `stopKind` on the chat message, history hydration (AC10)

**Files:**
- Modify: `src/types/entity/conversation.ts:201,342` (add `stopKind?: StopKind | null` next to `executionStatus`)
- Modify: `src/utils/chatHelpers.ts:208-263` (set `stopKind: getStopKind(executionStatus, response)` where `executionStatus` is set, `:255`)
- Test: `src/utils/__tests__/chatHelpers.stopKind.test.ts` (or the existing chatHelpers history test file if one builds history)

**Interfaces:**
- Consumes: `getStopKind` (Task 1).
- Produces: `ChatMessage.stopKind`.

**Test-first:** yes — building history from a fixture with `response` = `{"error":"authentication_required","cause":"user_token_required","step_kind":"provider_tool","node_name":"step_2"}` and status `AUTHENTICATION_REQUIRED` gives `stopKind === 'user_token'`; an MCP fixture (`{"error":"authentication_required","servers":[...],"auth_config_id":"cfg-1"}`) gives `'mcp'`; the same user-token JSON with status SUCCEEDED gives `null`.

- [ ] **Step 1:** Write the three-case test using the exact fixture strings above (follow the history-build call used by existing chatHelpers tests).
- [ ] **Step 2:** Run it; expect FAIL (`stopKind` undefined).
- [ ] **Step 3:** Add the field and set it in the history build.
- [ ] **Step 4:** Run the test and `src/utils/__tests__/` chatHelpers tests; expect PASS.

### Task 3: `stopKind` on live paths (AC7)

**Files:**
- Modify: `src/store/chats.ts:94-116` (stream-end branch and `mergeEmptyResponseTurn`: copy `stopKind` computed with `getStopKind(status, response)` together with `executionStatus`) and `:533-570` (`refreshWorkflowExecutionIds`, including the early return for a live stream at `:553-556`)
- Modify: `src/store/chatGeneration.ts:~465-471` if the stream-end branch writes `executionStatus` there
- Test: `src/store/__tests__/chats.pollIncompleteChat.test.ts` (add cases) and a new `src/store/__tests__/chats.stopKind.test.ts` if clearer

**Interfaces:**
- Consumes: `getStopKind`, `ChatMessage.stopKind`.

**Test-first:** yes — a live turn whose merged status becomes AUTHENTICATION_REQUIRED with the token payload gets `stopKind === 'user_token'` after merge and after `refreshWorkflowExecutionIds` on the live-stream early return; a merge to RUNNING leaves `stopKind` null.

- [ ] **Step 1:** Write the failing tests (merge branch, refresh with live stream, refresh without).
- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3:** Set `stopKind` at each writer listed above, always beside `executionStatus`.
- [ ] **Step 4:** Run `npx vitest run src/store/__tests__/chats`; expect PASS including existing tests.

### Task 4: Chat resume lifecycle and 403 end state (AC2, AC5, AC8)

**Files:**
- Modify: `src/store/chatGeneration.ts:1443-1488` (`resumeWorkflowExecution`), `:1918-1933` (stream request builder: pass `skipErrorHandling: true` for the resume-execution call, so `api.ts` shows no toast of its own)
- Test: `src/store/__tests__/chatGeneration.resumeWorkflowExecution.test.ts`

**Interfaces:**
- Consumes: `ChatMessage.stopKind`; existing `_removeOptimisticTurn`, `finalizeFailedRequest`, `toaster.error`, `formatErrorMessage` (`src/utils/api.ts:145`).

**Test-first:** yes — (a) on start, last message `stopKind` becomes `null` and status leaves AUTHENTICATION_REQUIRED; (b) a stream rejecting with `{status: 403, parsedError: {message,details,help}}` calls `toaster.error` exactly once with `formatErrorMessage({error: parsedError}, true, true)`, does not write `response`, runs `finalizeFailedRequest` (not generating, submit enabled), restores previous `stopKind` and `executionStatus`, and removes the optimistic user turn when `userInput` was sent; (c) the generic "Failed to generate answer" toast is not shown; (d) a backend message `<img src=x onerror=alert(1)> denied` reaches `toaster.error` escaped (no raw `<img`), i.e. shown as text, not markup.

- [ ] **Step 1:** Write tests (a)-(d) with the stores mocked as in the existing file.
- [ ] **Step 2:** Run; expect FAIL.
- [ ] **Step 3:** Save previous `stopKind`/status before the reset; wrap the resume request in its own catch (do not route through `_handleRequestError`) that does the steps in (b). The catch shows ONE toast: `toaster.error(formatErrorMessage({ error: err.parsedError }, true, true))`. With `skipErrorHandling: true` the rejected value is a `Response` clone carrying `parsedError = {message, details, help}` (`api.ts:239,525`), so wrap it back into `{error: ...}`. `literal=true` escapes the text; no custom escaping helper.
- [ ] **Step 4:** Run `npx vitest run src/store/__tests__/chatGeneration.resumeWorkflowExecution.test.ts`; expect PASS.

### Task 5: Chat prompt trigger and AI message note (AC1, AC4, AC8)

**Files:**
- Modify: `src/pages/chat/components/ChatPrompt/ChatPrompt.tsx:153-199` (resume mode when `isInterrupted || isResumableStop(lastMessage.executionStatus, lastMessage.stopKind)` for a workflow chat; read last message the way the file already reads history)
- Modify: `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiMessage.tsx:171-184` (note by `stopKind`; no MCP prompt for `user_token`; live `mcpAuthPromptRows` prompt stays for `mcp`)
- Test: `ChatPrompt/__tests__/ChatPrompt.test.tsx` (near `:419-533`), `ChatAiMessage/__tests__/ChatAiMessage.test.tsx`

**Interfaces:**
- Consumes: `isResumableStop` (Task 1), `ChatMessage.stopKind` (Task 2).

**Test-first:** yes — ChatPrompt with last message AUTHENTICATION_REQUIRED + `stopKind 'user_token'` is in resume mode and an empty submit calls `chatGenerationStore.resumeWorkflowExecution`; same with `'mcp'`; `stopKind null` plus a running status shows no resume mode; ChatAiMessage shows "waiting for you to sign in" and no `ChatAiMcpAuthPrompt` for `user_token`; for `mcp` with `mcpAuthPromptRows` shows both the prompt and the "waiting for MCP sign-in" note.

- [ ] **Step 1:** Write the tests above.
- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3:** Implement the single trigger in ChatPrompt and the note in ChatAiMessage.
- [ ] **Step 4:** Run `npx vitest run src/pages/chat/components/ChatPrompt src/pages/chat/components/ChatHistory`; expect PASS including existing MCP tests.

### Task 6: Details page banner, 403 toast, sign-in text (AC1, AC5, AC9)

**Files:**
- Create: `src/pages/workflows/details/WorkflowResumeBanner.tsx`
- Modify: `src/pages/workflows/WorkflowDetailsPage.tsx:~69` (render banner when status is AUTHENTICATION_REQUIRED, with `getStopKind(status, output)`; pass `onSuccess` to `useAuthCallbackListener({ trackedAuthConfigIds, onSuccess })` that sets a "signed in" state)
- Modify: `src/pages/workflows/details/hooks/useExecutionResume.tsx:41-62` (`resume` and `resumeWithMessage`: replace the fixed `'Failed to resume workflow execution'` toast with ONE toast in the own catch: `toaster.error(formatErrorMessage({ error: err.parsedError }, true, true))`; when `parsedError` is missing (network error) fall back to `toaster.error('Failed to resume workflow execution')`)
- Modify: `src/store/workflowExecutions.ts:838-872` (`api.put(..., body, { skipErrorHandling: true })` at `:847-850`, so `api.ts:522-524` does not toast a second time; after the 2 s wait, reload once more while status is still AUTHENTICATION_REQUIRED)
- Test: `src/pages/workflows/details/__tests__/WorkflowResumeBanner.test.tsx`, `.../hooks/__tests__/useExecutionResume.test.tsx`, `src/store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts`, `src/pages/workflows/__tests__/WorkflowDetailsPage.authCallback.integration.test.tsx`

**Interfaces:**
- Produces: `WorkflowResumeBanner({ stopKind: StopKind, signedIn: boolean, onResume: () => void, disabled?: boolean })` showing the note by kind, or "Signed in. Resume the run." when `signedIn`, and a Resume button that is never gated by `signedIn`.
- Consumes: `useExecutionResume().resume`, `getStopKind`, `formatErrorMessage`.

**Test-first:** yes — banner shows the token note and a Resume button that calls `onResume`; the MCP banner flips to "Signed in. Resume the run." when `signedIn`, and Resume still enabled; page test: sign-in success for the tracked `auth_config_id` changes the text and calls no resume; `useExecutionResume` with a rejected error carrying `parsedError` calls `toaster.error` exactly once with the `formatErrorMessage(..., true, true)` text and no fixed toast, an error without `parsedError` shows `'Failed to resume workflow execution'`; a backend message `<img src=x onerror=alert(1)> details` reaches `toaster.error` escaped (no raw `<img`), i.e. shown as text, not markup; store test: `api.put` is called with `{ skipErrorHandling: true }`, and after resume, if the first reload still returns AUTHENTICATION_REQUIRED, a second reload runs once, otherwise only one.

- [ ] **Step 1:** Write the failing tests listed above.
- [ ] **Step 2:** Run them; expect FAIL.
- [ ] **Step 3:** Implement the banner and wire it in the page; `WorkflowExecutionStateControls` stays unchanged.
- [ ] **Step 4:** Update `useExecutionResume` (both functions) and the store (`skipErrorHandling`, reload-once-more).
- [ ] **Step 5:** Run `npx vitest run src/pages/workflows src/store/__tests__/workflowExecutions.resumeWorkflowExecution.test.ts`; expect PASS.

## Negative-constraint pass

- No change to status sets/polling: only helpers and new fields added (Tasks 1-6).
- No owner check in UI: none planned.
- No auto-resume, no new chat auth listener: banner text only changes on sign-in success (Task 6).
- No backend/SDK/harness change: none planned.
- `parseMCPAuthRequiredErrorPayload` untouched: no task edits `mcpAuth.ts`.
- No third branch in `_handleRequestError`: own catch in Task 4.
- No custom escaping helper: Tasks 4 and 6 reuse `formatErrorMessage(..., true, true)`.

## Spec coverage

AC1 T5/T6; AC2 T4/T6; AC3 T1 (no status change); AC4 T5; AC5 T4/T6; AC6 T1; AC7 T3; AC8 T4/T5; AC9 T5/T6; AC10 T2.
