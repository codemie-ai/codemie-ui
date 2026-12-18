# EPMCDME-17960: Retry on earlier failed turns and on failed variants

Size M (complexity-assessment.json). Follow-up to EPMCDME-17345 (Retry on the last failed turn).

## Problem

A turn that ends with no answer shows the generic error. The Retry button appears only on the last turn that has one variant and a stored request (`ChatAiMessage.tsx:205-212`). On an earlier turn or on a turn with several variants the user sees the error and no way to recover. The 17345 mechanism (delete the group, append a new one, `chatGeneration.ts:1284-1344`) cannot be reused there: it would reorder the chat and drop siblings.

## Behaviour

- **Last turn, one variant (unchanged):** Retry works exactly as in 17345.
- **Earlier turn, or any turn with several variants:** Retry re-asks the failed variant's own request at its own position. The answer arrives as a new variant of that turn. The failed variant stays as an earlier variant, siblings and later turns are untouched, and nothing is deleted. This is the path the Resend button already uses: `createChatGeneration` with `historyIndex` (`ChatUserMessage.tsx:143-154`; A2UI re-answer `chatGeneration.ts:1485`). The group moves to its newest variant on push (`ChatHistoryGroup.tsx:30-44`).
- **Failed variant with siblings:** a failed answer shows the version switcher when the turn has more than one variant, so siblings are reachable from it. Today the switcher sits inside `ChatAiMessageActions`, which is hidden for a failed answer (`ChatAiMessage.tsx:424`; switcher `ChatAiMessageActions.tsx:160-166`). Only the switcher is shown, not the rest of the toolbar.
- **Not offered:** on the shared read-only page, in workflow chats, when the failed variant has no stored `request`, and while a generation or retry is running for the chat.
- The component shows Retry whenever those conditions hold. The store action `retryChatTurn` chooses the path: delete-and-append for the last single-variant group, re-ask in place for everything else. The store receives the failed variant's index. `isLastGroup` is no longer needed by the gate and its plumbing (`ChatHistory.tsx:65`, `ChatHistoryGroup.tsx`, `ChatAiMessage.tsx`) is removed, as nothing else reads it. This avoids the mismatch between the infinite-scroll window and `chat.history.length - 1`.
- Both paths resend the same options as 17345 today: `skillIds` and `dynamicToolsConfig`, plus the variant's `request`, `requestRaw`, `fileNames` and assistant id.
- No button may be shown that the store will silently ignore: any store guard that returns early must have a matching condition in the component gate (see Risks).

## Acceptance criteria

1. A failed earlier turn shows Retry. Retry adds a new variant to that turn at its position; later turns keep their order and are not removed.
2. A failed variant in a multi-variant turn shows Retry. Retry adds a new variant; every existing variant, including the failed one, stays.
3. The last failed turn with one variant behaves as in 17345: deleted, then re-sent as a new last turn. The existing `chatGeneration.retryTurn.test.ts` cases pass unchanged.
4. Retry is not shown on the shared page, in workflow chats, for a variant without a stored request, or while the chat is generating or retrying.
5. A failed answer in a turn with several variants shows the version switcher and the user can move to a sibling. A failed answer in a one-variant turn shows no switcher.
6. A Retry click never silently does nothing: whenever the button is shown the store takes one of the two paths.
7. Tests cover: the Retry gate in `ChatAiMessage` (last, earlier, multi-variant, shared, workflow, no request, busy); the store in-place path (correct `historyIndex` and failed variant's request, no delete call, no extra group); the existing last-turn path; and the switcher on a failed variant.

## Non-goals

- No backend change and no new endpoint; no per-variant delete or replace.
- No change to the Resend or Edit buttons, A2UI re-answer, or `editChatGeneration`.
- No Retry in workflow chats or on the shared page.
- Retry does not resend `contextOverride` or A2UI data (as in 17345).
- No full toolbar (copy, rate, edit) on failed answers; only the switcher.
- No change to `isEmptyAnswerTurn` / `emptyAnswerOptions` or to how a turn is marked failed.

## Decisions

- Retry on an earlier turn re-answers in place as a new variant, over appending at the end, replacing in place, or not offering it — user
- Retry on a failed variant adds a new variant to the group, over replacing the failed one or hiding Retry on multi-variant turns — user
- Version switcher shown on a failed answer when the turn has more than one variant, over leaving it hidden — user
- Backend behaviour for `historyIndex` on an existing group is assumed to be what Resend relies on today, over waiting for backend confirmation; recorded as a risk — user
- Last single-variant turn keeps delete-and-append over moving it to the in-place path, to keep the 17345 behaviour and tests unchanged
- The component gate decides visibility and the store decides the path, over a second action or button for the in-place case
- The retried variant's own request is resent, over the group's last request
- `isLastGroup` plumbing is removed, over keeping it beside the store's own last-turn check

## Risks

- Backend: the in-place path assumes the backend appends a variant for `historyIndex` and treats later turns as Resend does (history is sliced to groups before `historyIndex`, `chatHelpers.ts:230-268`). Not verifiable from this repo; confirm manually on a dev environment, for a failed earlier turn and a failed variant.
- Guard mismatch: `isLastGroup` is computed against the visible window (`ChatHistory.tsx:65`) while the store guards on `chat.history.length - 1` (`chatGeneration.ts:1290`). The design removes the UI side; the store's own check must be the single source of the path choice.
- Silent return: `retryChatTurn` returns without feedback on guard failure (`:1290`, `:1295`). The new path must not add silent exits that the gate does not mirror (AC 6).
- The failed variant remains in the group after a successful retry, so the user sees one more variant than before. Accepted by the decision above.
- Speculative: a new variant on an earlier turn may change that turn's `createdAt` and the history sent for later turns. Later turns are not regenerated and may refer to the failed answer's context.
