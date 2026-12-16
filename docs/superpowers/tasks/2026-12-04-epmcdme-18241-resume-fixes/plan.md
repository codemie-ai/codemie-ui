# EPMCDME-18241 Resume fixes Implementation Plan

**Goal:** (1) A stop payload with `"resumable": false` is not offered for resume anywhere. (2) Resume on a chat message targets that message's execution, not the last run.

**Architecture:** Fix 1 lives in one place. `getStopKind` returns `null` for a non-resumable payload. All five consumers derive from it (hydrate `chatHelpers.ts:257`, merge `chats.ts:101-110`, details page `WorkflowDetailsPage.tsx:60-78,240`, `ChatAiMessage` `stopNote`, `ChatPrompt`), so they agree with no consumer edits. With `stopKind` null, `stopNote` is null, so `hidesStopPayload` is false and the raw payload shows as on main. Fix 2 adds an explicit execution id parameter to the store action.

Commit per task using the repository's existing convention (prefix `EPMCDME-18241: `, trailer "Generated with AI", blank line, "Co-Authored-By: codemie-ai <codemie.ai@gmail.com>"). Test guide: `.ai-run/guides/testing/testing-patterns.md`. Do not touch the abort path.

## Acceptance criteria

- A stop with `resumable: false` shows no banner, no Resume button and no "waiting for MCP sign-in" text, on the details page and in chat.
- In chat, a non-resumable stop shows the raw payload as on main (not hidden).
- The poll merge (`chats.ts`) and hydrate keep `stopKind` null for a non-resumable stop.
- A payload without `resumable` stays resumable.
- Resume on an older chat message sends that message's execution id, and the optimistic flip and rollback act on that message.
- Abort path and unrelated code are unchanged.

## Task 1 — Non-resumable stop yields no stop kind

**Files:** `src/utils/workflowStopPayload.ts:22-87`; tests in `src/utils/__tests__/workflowStopPayload.test.ts`, `src/utils/__tests__/chatHelpers.stopKind.test.ts`, `src/store/__tests__/chats.stopKind.test.ts`.

Test-first: yes — `getStopKind('AUTHENTICATION_REQUIRED', '{"cause":"mcp_auth_required","resumable":false}')` expects `null`, while the same payload without `resumable` still gives `'mcp'` (old record stays resumable), and `resumable: true` gives `'mcp'`. Also a `user_token_required` payload with `resumable:false` gives `null`.

- [ ] Add `resumable?: boolean` to `StopPayload`. In `parseStopPayload` set it only when the raw `resumable` is a boolean; leave it unset otherwise.
- [ ] In `getStopKind` (`:81-87`) return `null` when `parseStopPayload(output)?.resumable === false`, before the cause check.
- [ ] Add a hydrate case in `chatHelpers.stopKind.test.ts` (non-resumable payload gives `stopKind` null; an old payload without the field still gives `'mcp'`). Add a merge case in `chats.stopKind.test.ts` (`applyExecutionStatus` with a fresh non-resumable response leaves `stopKind` null).

## Task 2 — Consumers render a non-resumable stop as on main

**Files:** tests only, in `ChatAiMessage/__tests__/ChatAiMessage.test.tsx` and `src/pages/workflows/__tests__/WorkflowDetailsPage.resumeBanner.integration.test.tsx`. Make source edits only if a test shows a consumer reading the status without `stopKind`.

Test-first: yes — a `ChatAiMessage` with status AUTHENTICATION_REQUIRED, `stopKind: null` and a non-resumable payload as `response` shows no "waiting for MCP sign-in" text and no Resume button, and does show the raw payload text (`hidesStopPayload` false). The details page with `execution.output` carrying `resumable:false` renders no `workflow-resume-banner` and does not enable `useStopSignInStatus` (gate `stopKind === 'mcp'` at `:78`). Verify `ChatAiMessage.tsx:291-300` and `WorkflowDetailsPage.tsx:67-78,240` need no edit; if either does, keep it to the stop-kind read.

## Task 3 — Resume passes the displayed message's execution id

**Files:** `src/store/chatGeneration.ts:183` (interface) and `:1579-1647`; `ChatAiMessage.tsx:445`; tests in `src/store/__tests__/chatGeneration.resumeWorkflowExecution.test.ts` and `ChatAiMessage/__tests__/ChatAiMessage.test.tsx`.

Test-first: yes — with a chat whose history holds two executions (older `ex-1`, last `ex-2`), `resumeWorkflowExecution(undefined, undefined, 'ex-1')` sends `executionId: 'ex-1'` and the `workflowId` of that message, and flips and (on failure) restores `executionStatus`/`stopKind` of the `ex-1` item, not the last one. The user-input path with an id sends that execution's ids and copies `assistantId`/`assistant` from the target item. A call without the id behaves as today (last message; `ChatPrompt.tsx:236` stays unchanged). In `ChatAiMessage.test.tsx`, clicking Resume calls the store with the message's own `executionId`.

- [ ] Change the signature to `resumeWorkflowExecution(userInput?: string, fileNames?: string[], executionId?: string)` in the interface and implementation.
- [ ] Resolve the target once at the top: find the history position (`historyIndex`, `messageIndex`) whose message `executionId` equals the argument; fall back to the last position when the argument is absent or not found. Use this target in place of `lastHistoryIndex`, `lastMessageIndex`, `lastHistoryItem` and `lastMessage` (`:1585-1646`): thoughts reset, `data.workflowId`/`executionId`, optimistic flip, rollback, `fileNames`/`inProgress`, and the new-turn `assistantId`/`assistant`.
- [ ] In `ChatAiMessage.tsx:445` pass the message's id as the third argument: `resumeWorkflowExecution(undefined, undefined, message.executionId ?? undefined)`.
