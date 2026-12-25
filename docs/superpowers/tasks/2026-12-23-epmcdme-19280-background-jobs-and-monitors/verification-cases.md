# Verification scenarios — EPMCDME-19280

14 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-19280_TC_001 | Direct background command stays In Progress past turn end and reload | P1 | e2e_ui | UI-AC1, AC3 |
| EPMCDME-19280_TC_002 | Nested background subagent keeps collapsed ancestors In Progress and expands to show hierarchy | P1 | e2e_ui | UI-AC1, UI-AC2, AC3 |
| EPMCDME-19280_TC_003 | Post-turn running background step toggles collapse and expand without affecting foreground steps | P2 | e2e_ui | UI-AC2, AC3 |
| EPMCDME-19280_TC_004 | Finished background command updates in place to explicit Success or Failed | P1 | e2e_ui | UI-AC3, AC4 |
| EPMCDME-19280_TC_005 | Stopped and unknown-outcome background tasks never imply Success | P1 | e2e_ui | UI-AC3, AC4 |
| EPMCDME-19280_TC_006 | Post-turn task delivery renders assistant-only follow-up without user bubble and keeps prior turn closed | P1 | e2e_ui | UI-AC4, AC5 |
| EPMCDME-19280_TC_007 | Continuing monitor emits assistant-only follow-up events while staying In Progress | P1 | e2e_ui | UI-AC4, AC5 |
| EPMCDME-19280_TC_008 | Reconnect and SSE replay do not duplicate tasks or follow-up replies | P1 | e2e_ui | UI-AC5, AC6 |
| EPMCDME-19280_TC_009 | Concurrent follow-up history refreshes coalesce without duplicate rows or dropped deliveries | P2 | e2e_ui |  |
| EPMCDME-19280_TC_010 | Compute-limit stop marks active tasks Stopped and shows quota notice ahead of sleeping | P1 | e2e_ui | UI-AC6, AC7 |
| EPMCDME-19280_TC_011 | Waking/recovering notices retain precedence over limit notice and late active events stay blocked | P2 | e2e_ui | UI-AC6, AC7 |
| EPMCDME-19280_TC_012 | Explicit stop latches UI against late events restoring In Progress across stop and reload | P1 | e2e_ui | UI-AC7, AC8 |
| EPMCDME-19280_TC_013 | Sending a Continue message clears chat stop latch for new turn while keeping pre-stop tasks closed | P2 | e2e_ui | UI-AC7, AC8 |
| EPMCDME-19280_TC_014 | Sleeping session without stop closes residual active indicators neutrally without latching | P2 | e2e_ui |  |

### EPMCDME-19280_TC_001 — Direct background command stays In Progress past turn end and reload

**Preconditions**

- CodeMinions backend (codemie + codeminions-runtime) running locally with EPMCDME-19280 changes
- Test user authenticated in a CodeMinions chat session

1. Send a prompt that launches a background command (metadata.background_task with state running) and wait for the assistant reply to finish → Turn finishes while the originating background command step continues showing the In Progress badge
2. Reload the chat page → Conversation hydrates with live state and the originating background command step still displays In Progress

- Verification: Inspect the originating ThoughtHeader badge text before and after page reload per spec.md §1 (UI-AC1, AC3)
- Disposition: automate — critical path for background task persistence across turn end and reload

### EPMCDME-19280_TC_002 — Nested background subagent keeps collapsed ancestors In Progress and expands to show hierarchy

**Preconditions**

- CodeMinions backend running locally with EPMCDME-19280 changes
- Test user authenticated in a CodeMinions chat session

1. Start a background command or subagent inside a nested subagent call and wait for the initiating turn to end → Ancestor steps collapse by default (aria-expanded=false) while showing the In Progress badge
2. Expand the collapsed ancestor step(s) → Original nesting hierarchy is revealed down to the active background step showing In Progress

- Verification: Assert ThoughtHeader aria-expanded=false with In Progress badge post-turn, then click to expand and assert nested child Thought row is visible with In Progress per spec.md §1 (UI-AC2, AC3)
- Disposition: automate — critical path for collapsed ancestor UX and hierarchy preservation

### EPMCDME-19280_TC_003 — Post-turn running background step toggles collapse and expand without affecting foreground steps

**Preconditions**

- A finished turn has an active background step not on waitingPathIds
- A separate active turn has a foreground in-progress step

1. Click the ThoughtHeader of the post-turn running background step → Step collapses (aria-expanded=false, chevron unrotated, no rounded-b-none header class) while keeping In Progress
2. Click the ThoughtHeader again → Step re-expands (aria-expanded=true) showing its details
3. Click the ThoughtHeader of an in-progress foreground step → Foreground step stays pinned open without collapsing

- Verification: Assert aria-expanded and chevron/border classes on ThoughtHeader for post-turn background vs foreground in-progress steps per spec.md §1 (UI-AC2)
- Disposition: automate — verifies pinExpanded=false toggling scoped strictly to post-turn background steps

### EPMCDME-19280_TC_004 — Finished background command updates in place to explicit Success or Failed

**Preconditions**

- CodeMinions backend running locally with EPMCDME-19280 changes
- Test user authenticated in a CodeMinions chat session

1. Run a background command that finishes with state=completed and exit_code=0 → Originating entry leaves In Progress and updates in place to Success with no duplicate row
2. Run a background command that finishes with state=failed and non-zero exit_code → Originating entry leaves In Progress and updates in place to Failed (Error badge), not Success

- Verification: Assert badge text and single matching [data-thought-id] element for completed and failed tasks per spec.md §2 (UI-AC3, AC4)
- Disposition: automate — critical path for terminal outcome reporting

### EPMCDME-19280_TC_005 — Stopped and unknown-outcome background tasks never imply Success

**Preconditions**

- CodeMinions backend running locally with EPMCDME-19280 changes
- Test user authenticated in a CodeMinions chat session

1. Observe a background task transition to state=stopped (or aborted) → Originating entry leaves In Progress and shows Stopped (Warning badge)
2. Observe a background task terminate with state=unknown or unspecified outcome → Originating entry leaves In Progress and shows Ended (neutral badge), never Success

- Verification: Assert StatusBadge label and non-success status for stopped and unknown terminal states per spec.md §2 (UI-AC3, AC4)
- Disposition: automate — critical path ensuring termination alone never implies success

### EPMCDME-19280_TC_006 — Post-turn task delivery renders assistant-only follow-up without user bubble and keeps prior turn closed

**Preconditions**

- Initiating CodeMinions turn has ended while a background task is running

1. Wait for the background task to complete and deliver its result to the agent → A new assistant follow-up reply renders with no user message bubble above it
2. Inspect the follow-up reply actions and the initiating turn activity entry → Follow-up reply does not expose Retry; originating task entry updates in place to its terminal badge without reopening the initiating turn as in-progress

- Verification: Assert absence of ChatUserMessage and Retry action on the isFollowUp group and verify originating entry status update per spec.md §3 (UI-AC4, AC5)
- Disposition: automate — critical path for assistant-only post-turn follow-up UX

### EPMCDME-19280_TC_007 — Continuing monitor emits assistant-only follow-up events while staying In Progress

**Preconditions**

- Initiating CodeMinions turn has ended with a continuing monitor (kind=monitor, continuing=true) active

1. Let the monitor emit a delivery event producing a follow-up assistant reply → Assistant-only follow-up reply appears without a user bubble while the originating monitor step remains In Progress
2. Reload the chat page → Follow-up reply persists without a user bubble and the monitor step still displays In Progress

- Verification: Assert monitor ThoughtHeader badge remains In Progress before and after delivery and page reload per spec.md §3 (UI-AC4, AC5)
- Disposition: automate — critical path for continuing monitor behavior

### EPMCDME-19280_TC_008 — Reconnect and SSE replay do not duplicate tasks or follow-up replies

**Preconditions**

- A background task has completed and delivered a follow-up assistant reply

1. Disconnect and reconnect the SSE stream so completed task and delivery frames replay → Exactly one originating task row and one follow-up assistant reply appear, with terminal message text not appended twice
2. Reload the chat page → Task and follow-up reply counts remain exactly one each

- Verification: Count matching [data-thought-id] rows and follow-up message elements before/after reconnect and reload per spec.md §3 (UI-AC5, AC6)
- Disposition: automate — critical path for idempotent replay and reconnect

### EPMCDME-19280_TC_009 — Concurrent follow-up history refreshes coalesce without duplicate rows or dropped deliveries

**Preconditions**

- Chat has an active cursor-backed SSE stream with two background tasks finishing nearly simultaneously

1. Deliver two distinct background_delivery events while the first history GET refresh is still in flight → Both follow-up assistant replies appear exactly once each, ordered by historyIndex, with neither dropped nor duplicated

- Verification: Check follow-up reply order and exact count after concurrent deliveries settle per spec.md §3 conversationPlacement.refresh coalescing
- Disposition: automate — edge case covering concurrent refresh coalescing and cursor-backed append

### EPMCDME-19280_TC_010 — Compute-limit stop marks active tasks Stopped and shows quota notice ahead of sleeping

**Preconditions**

- A CodeMinions session has an active background task

1. Trigger monthly compute-limit exhaustion (stop_reason=limit with limit_scope=project, member, or null) while lifecycle may report sleeping → Active background task leaves In Progress and shows Stopped
2. Inspect the CodeMinionNotice banner → Notice displays project/member monthly quota text (or generic limit fallback) ahead of the sleeping message

- Verification: Assert [data-testid=codeminion-notice] text and task StatusBadge label per spec.md §4 (UI-AC6, AC7)
- Disposition: automate — critical path for compute-limit enforcement notice and task state

### EPMCDME-19280_TC_011 — Waking/recovering notices retain precedence over limit notice and late active events stay blocked

**Preconditions**

- A CodeMinions session is stopped due to stop_reason=limit with affected tasks marked Stopped

1. Receive a late SSE frame attempting to mark a pre-stop task in_progress=true / state=running → Task remains Stopped and does not restore In Progress
2. Transition session lifecycle to waking, recovering, or recovered → CodeMinionNotice shows the waking/recovering/recovered message ahead of the limit message

- Verification: Assert task stays Stopped on late frame and [data-testid=codeminion-notice] reflects lifecycle precedence per spec.md §4 (UI-AC6, AC7)
- Disposition: automate — verifies notice precedence and limit-stop latch guard

### EPMCDME-19280_TC_012 — Explicit stop latches UI against late events restoring In Progress across stop and reload

**Preconditions**

- A CodeMinions session has direct and nested background tasks running

1. Click Stop (POST /stop) so the session transitions to input=continue or closed → Direct and nested background tasks immediately transition to Stopped and CodeMinionNotice displays the stopped banner
2. Receive late SSE frames with in_progress=true / state=running (and a session_terminal frame with history_ref=null) → No task reverts to In Progress and no pre-stop turn reopens
3. Reload the chat page → Pre-stop tasks remain Stopped and stopped notice persists

- Verification: Assert ThoughtHeader badges stay Stopped through late frames and page reload and [data-testid=codeminion-notice] stays visible per spec.md §4 (UI-AC7, AC8)
- Disposition: automate — critical path for explicit stop latching

### EPMCDME-19280_TC_013 — Sending a Continue message clears chat stop latch for new turn while keeping pre-stop tasks closed

**Preconditions**

- Session is explicitly stopped (input=continue) with pre-stop background tasks marked Stopped

1. Send a new message to continue the stopped session → New turn accepts live progress updates normally
2. Receive a late SSE frame referencing a pre-stop task key or alias → Pre-stop task remains Stopped and does not regain In Progress

- Verification: Verify new turn renders live updates while pre-stop task [data-thought-id] stays Stopped per spec.md §4 (UI-AC7, AC8)
- Disposition: automate — verifies stop latch scopes pre-stop refs separately from resumed session turns

### EPMCDME-19280_TC_014 — Sleeping session without stop closes residual active indicators neutrally without latching

**Preconditions**

- A CodeMinions session is active with no explicit stop or compute limit

1. Transition the session state to sleeping (sleeping=true, not live, not stopped) → CodeMinionNotice displays 'The session is asleep.' and residual active steps close neutrally (Ended, not Stopped)
2. Wake the session and deliver a new live progress frame → New activity updates normally because sleeping did not engage the stop latch

- Verification: Assert notice text and non-latched live updates after wake per spec.md §4 isSessionSleeping vs isSessionStopped
- Disposition: automate — edge case distinguishing sleeping from stopped latch

