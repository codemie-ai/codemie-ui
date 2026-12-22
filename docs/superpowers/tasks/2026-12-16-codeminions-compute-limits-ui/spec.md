# Spec: CodeMinions compute limits, UI handling (EPMCDME-19131, codemie-ui)

Sources: `technical-analysis.md` (all `path:line` cites below come from it). Size M. The UI is React/TSX with Valtio. Backend contracts are not visible in this repo, so the UI is tolerant of unknown values.

## Goal

Show the member why a CodeMinion session was refused or stopped because of a concurrency or monthly-compute limit. Keep Continue, Clear and answering usable. Add no screens, no dashboards and no new state machine.

## Behavior

1. **Refusal reasons (AC1, AC5).** `src/store/sendRefusal.ts:53-66` `SEND_REFUSALS` gains one row per reason. Each is matched on the 422 `details.reason` and gives its own text:
   - project concurrency
   - member concurrency
   - project monthly quota
   - member monthly quota
   - installation per-user session ceiling (distinct text)

   The existing path in `chatGeneration._handleRequestError` (`:2318-2340`) already removes the optimistic turn, restores the prompt text and stores the refusal, so the session and draft are kept. No change to `chatGeneration.ts` is planned. A reason that is not listed, but looks like a limit refusal, uses one generic limit text that includes the backend `details` message. Limit-like means: any 422 `details.reason` not in `SEND_REFUSALS` that ends in `_limit`, `_quota` or `_ceiling`. Reason strings are assumed to be `project_concurrency_limit`, `member_concurrency_limit`, `project_monthly_quota`, `member_monthly_quota` and `user_session_ceiling`. They live in one constant table so they can be corrected in one place.
2. **Wake and recovery refusals (AC1).** These are backend-initiated and have no client send path. They show through the session notice (item 3) when the backend sets a stop reason, and are otherwise out of UI scope.
3. **Stop reason `limit` (AC6, AC7).** `CodeMinionNotice.tsx:37-98` is the only reader of `stop_reason`.
   - Whenever `detail.stop_reason === 'limit'`, the notice shows the `STOP_REASON_TEXT` limit message, whatever the input is (`continue`, `closed`, `answer` or any other). The text is "The session stopped because a compute limit was reached." and it keeps the existing `continue_until` line.
   - `closed` + `limit` must not render "The session failed.".
   - Under `continue`, the prompt mode stays `continue` (`STATE_INFO['idle:continue']`), so the owner can continue from the checkpoint after a new month. The mapping is a small table, `STOP_REASON_TEXT`, in `utils/codeminionChat.ts`, which already holds `revoked`.
   - The notice is derived from `conversation_state`, so it persists after reopening the chat.
   - `CodeMinionStatusBadge` is left unchanged. Its "Stopped" label is already correct, and keeping it unchanged avoids rebase conflicts with the ChatHeader work in EPMCDME-19144.
4. **Quota warning (AC4).** The warning is assumed to arrive through the ordinary chat history and lifecycle path, so it renders and persists as a normal entry, and no de-duplication is added (the backend owns it). The implementer checks the quota warning's delivery shape (fixtures or the mock feed). If it is a new frame kind, a minimal classification in `conversationStream.ts` is allowed so that AC-8 can actually fail. Otherwise no UI work is planned. `GATEWAY_KINDS` stays untouched.
5. **Answer while quota-stopped (AC9).** The backend stores the answer without starting a sandbox. The UI accepts whatever the projected state is:
   - If `input==='answer'` is projected, the existing answer card and send path are used.
   - If `input==='continue'` is projected, the prompt stays enabled.
   - Optionally, the notice shows "Answer saved. It will be used when the session resumes." when `stop_reason==='limit'` and the projection says the answer was stored (a boolean `detail.answer_saved`, tolerant of its absence). This notice depends on backend confirmation and is not required for any acceptance criterion.
   - A successful answer submit, even though no sandbox starts, is not an error.
   - No client idempotency key is added. A repeat is the backend's responsibility.
6. **Clear.** No client change. Clear must not depend on `input` or `stop_reason`, and the implementer must verify that no client state resumes the old agent session on Clear (the analysis left this unchecked). If a gate exists, relax it. Do not add a new one.

## Acceptance criteria

- AC-1: Each of the five refusal reasons shows its own distinct message, and the per-user ceiling message differs from the other four (story AC1, AC5).
- AC-2: After a refusal, the session state is unchanged, the typed text returns to the prompt and no optimistic turn remains (story AC1).
- AC-3: An unknown limit-like refusal reason shows a generic limit message with the backend text. It is never a blank or silent failure.
- AC-4: A session with `stop_reason==='limit'` shows a quota message under `continue`, `closed` and `answer`, never "The session failed.", and the message is still shown after reopening the chat (story AC6).
- AC-5: A limit-stopped session in `continue` mode can still send a message to continue from the checkpoint (story AC7).
- AC-6: An answer submitted to a quota-stopped session is accepted with no error toast. A successful answer submit shows no refusal message, and the answer text is neither restored to the prompt nor needs re-sending. This holds without the "answer saved" notice, which may appear when the backend flags it (story AC9).
- AC-7: Clear is possible on a limit-stopped session and sends no resume of the old agent session (story AC6 corollary).
- AC-8: The quota warning in history is rendered like any other entry and remains after reopening (story AC4).

## Non-goals

- No admin screens, dashboards or usage meters.
- No backend changes and no tests of backend behavior.
- No i18n layer. Texts stay hardcoded English, as in the surrounding code.
- No large edits in `conversationStream.ts`.
- No client-side idempotency for answer submit.
- No client-side computation of quotas, months or 80% thresholds.
- No changes to `ChatHeader` or `CodeMinionStatusBadge` beyond what the other team already has in flight.
- No tests are written unless asked (AGENTS.md).

## Files expected

- `src/store/sendRefusal.ts`: new rows.
- `src/utils/codeminionChat.ts`: `STOP_REASON_TEXT` table, and the `answer_saved` field on `CodeMinionDetail`.
- `src/pages/chat/components/CodeMinionNotice.tsx`: branch for `limit`.

## Decisions

- Refusals go in the existing `SEND_REFUSALS` table over a new toast path: it already preserves the draft and state.
- One generic limit fallback text over the "Unknown error" path, when the reason string is not recognized.
- Stop reason `limit` is mapped through a table in `utils/codeminionChat.ts` over inline literals in the Notice: the same table serves every input.
- The `limit` message is shown whatever the input is over `closed` only: the backend projection for a limit stop is not known.
- The status badge stays unchanged over adding a "Quota" badge: this limits conflicts with EPMCDME-19144.
- No `chatGeneration.ts` edit, and at most a minimal `conversationStream.ts` classification, over a dedicated quota-warning frame kind: the warning is treated as an ordinary history entry unless the implementer's check shows otherwise.
- The "answer saved" notice is driven by an optional backend flag over a client-side guess from state.
- Clear is left as is, with an implementer check over a new Clear change: no evidence that it is blocked.

## Open risks

- The five 422 `details.reason` strings are assumed, so the backend may name them differently.
- The delivery shape of the quota warning (AC4) is unverified. If it is a new frame kind, `conversationStream.ts` needs a minimal classification (Behavior 4).
- The projected `reply:input` for a quota-stopped session with an open question is unknown. The `detail.answer_saved` flag is assumed, and an unlisted combination would show "Unknown" in the badge.
- The optional "answer saved" notice depends on backend confirmation that `detail.answer_saved` exists. AC-6 passes without it.
- Clear behavior on stopped sessions is unverified.
- Wake and recovery refusals have no client path and are visible only if the backend sets `stop_reason`.
- The analysis says the UI is React, while the task text says Vue. The spec follows the repo (React/TSX).
