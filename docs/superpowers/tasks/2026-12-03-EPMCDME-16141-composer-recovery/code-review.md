# EPMCDME-16141: Code review of MR !2384 (composer recovery after a failed request)

Scope: branch `EPMCDME-16141_safari-composer`, diff against `main` (9 files, source in
`src/store/chatGeneration.ts`, `src/store/chats.ts`, `src/types/entity/conversation.ts`, plus tests).

Method: diff review against `main`, the open thread on `chatGeneration.ts`, the SonarQube
quality gate for the MR, and the affected unit suites. This is a review by the author's agent
session, not an independent reviewer run.

## Findings and status

1. **Fixed: failure fallback lost the error text and local retention** (open thread,
   `src/store/chatGeneration.ts`, `_dispatchResponse` catch). The secondary-error fallback
   called `finalizeFailedRequest` only. It now calls `_finalizeUnusableResponse` (default error
   text plus `failedLocally`) for non-A2UI turns. A2UI turns keep the previous behaviour.
   The handler-rejection test now asserts the error text and `failedLocally`.

2. **Fixed: redundant non-null assertion** (SonarQube, `src/store/chats.ts`, `keepsFailedLocalTurn`
   branch). `Object.assign(existingChat!, …)` became `Object.assign(existingChat, …)`. The
   `existingChat!.history` read stays.

3. **Fixed: stale mocks in `ChatPrompt.errorRecovery.test.tsx`.** `ChatPrompt` now reads
   `setMentionSignal`, `canAttachFiles` and `contextOverride` from `useChatContext()`, and
   `assistantsStore.getAssistant` is in use. The test's mocks lacked them and failed on the MR tip
   before this change. The mocks now include them.

4. **Open, author-noted (not changed here): length heuristic in `setOpenChat`.** The failed turn is
   kept only while the server history is shorter than the local one. At equal length or longer, the
   server copy wins. This matches the MR description and is limited to non-workflow chats whose last
   turn is flagged `failedLocally`.

5. **Open, author-noted (out of scope): tool-call resume.** A mid-stream error on a tool-call resume
   turn still skips `_settleResume`, because `_dispatchResponse` does not receive `resumeCtx`.

## Verification

- Unit suites affected by the change: `chatGeneration.dispatchFailure`, `chatGeneration.firstTurnFailure`,
  `ChatPrompt.errorRecovery`, `Editor` (`__tests__`), `router`: 7 files, 41 tests pass.
- `tsc --noEmit`: pass. ESLint on the changed source and test files: pass.
- Not re-run in this review: the full unit and integration suites, and the Sonar analysis.
