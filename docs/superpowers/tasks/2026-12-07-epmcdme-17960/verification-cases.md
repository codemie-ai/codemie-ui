# Verification scenarios — EPMCDME-17960

10 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-17960_TC_001 | Retry on a failed earlier turn adds a variant at its position | P1 | e2e_ui | AC1, AC6 |
| EPMCDME-17960_TC_002 | Retry on a failed variant of a multi-variant turn keeps every variant | P1 | e2e_ui | AC2, AC6 |
| EPMCDME-17960_TC_003 | Last failed single-variant turn is deleted and re-sent as a new last turn | P1 | e2e_ui | AC3, AC6 |
| EPMCDME-17960_TC_004 | A failed answer with siblings shows the version switcher and reaches a sibling | P1 | e2e_ui | AC5 |
| EPMCDME-17960_TC_005 | A failed answer in a one-variant turn shows no switcher | P2 | e2e_ui | AC5 |
| EPMCDME-17960_TC_006 | Retry is not offered in a workflow chat | P2 | e2e_ui | AC4 |
| EPMCDME-17960_TC_007 | Retry is not offered on the shared read-only page | P2 | e2e_ui | AC4 |
| EPMCDME-17960_TC_008 | Retry is not offered for a failed variant without a stored request | P2 | e2e_ui | AC4 |
| EPMCDME-17960_TC_009 | Retry is hidden while another generation is running in the chat | P2 | e2e_ui | AC4, AC6 |
| EPMCDME-17960_TC_010 | Backend appends a variant to an existing turn for historyIndex (AR-4) | P2 | e2e_ui | AC1, AC2 |

### EPMCDME-17960_TC_001 — Retry on a failed earlier turn adds a variant at its position

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- chat with 3 turns; turn 1 failed with a stored request, turns 2 and 3 answered

1. open the chat and look at turn 1 → turn 1 shows the generic error and a Retry button; turns 2 and 3 show no Retry
2. click Retry on turn 1 → one generation request is sent with historyIndex 0 and turn 1's own request, raw request, files and assistant id; no delete request is sent
3. let the generation finish → turn 1 now has 2 variants (the failed one is still reachable), turns 2 and 3 keep their order and content, the chat has 3 turns

- Verification: assert captured request body fields, absence of a delete call, rendered turn order and the variant counter
- Disposition: automate — run by verification

### EPMCDME-17960_TC_002 — Retry on a failed variant of a multi-variant turn keeps every variant

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- chat with one turn that has 2 variants; the second variant failed with a stored request

1. open the chat; the failed variant is shown → error text, Retry button and a version switcher showing 2 variants
2. click Retry → one generation request is sent with historyIndex of the turn and the failed variant's own request; no delete request
3. let the generation finish → the turn has 3 variants and the earlier two are still reachable through the switcher

- Verification: assert request body, no delete call, switcher count 2 then 3 and the content of variants 1 and 2
- Disposition: automate — run by verification

### EPMCDME-17960_TC_003 — Last failed single-variant turn is deleted and re-sent as a new last turn

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- chat with 2 turns; the last turn failed, has one variant and a stored request

1. open the chat and click Retry on the last turn → a delete request for the failed turn is sent, then a generation request without historyIndex
2. let the generation finish → the chat still has 2 turns; the last turn is the new answer and no failed turn remains

- Verification: assert call order delete then generation, absence of historyIndex, final turn count (spec Behaviour: last turn unchanged)
- Disposition: automate — run by verification

### EPMCDME-17960_TC_004 — A failed answer with siblings shows the version switcher and reaches a sibling

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- chat with one turn of 2 variants; variant 2 failed, variant 1 answered

1. open the chat; the failed variant is shown → version switcher shows variant 2 of 2; no copy, rate or edit toolbar is shown
2. switch to the previous variant → the answered variant is shown with its normal toolbar

- Verification: assert switcher counter, absence of the toolbar on the failed variant, content after switching
- Disposition: automate — run by verification

### EPMCDME-17960_TC_005 — A failed answer in a one-variant turn shows no switcher

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- chat with one turn of one failed variant

1. open the chat → the failed turn shows the error and Retry, and no version switcher

- Verification: negative control for scenario 4: switcher absent when the turn has one variant
- Disposition: automate — run by verification

### EPMCDME-17960_TC_006 — Retry is not offered in a workflow chat

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- workflow chat whose earlier turn failed with a stored request

1. open the workflow chat → the failed turn shows the error and no Retry button

- Verification: assert Retry absent; positive case is scenario 1
- Disposition: automate — run by verification

### EPMCDME-17960_TC_007 — Retry is not offered on the shared read-only page

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- shared chat page of a conversation with a failed earlier turn

1. open the shared page → the failed turn shows the error and no Retry button, and no switcher toolbar

- Verification: assert Retry absent on the shared route
- Disposition: automate — run by verification

### EPMCDME-17960_TC_008 — Retry is not offered for a failed variant without a stored request

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- chat whose earlier failed turn has no stored request

1. open the chat → the failed turn shows the error and no Retry button

- Verification: assert Retry absent; positive case is scenario 1
- Disposition: automate — run by verification

### EPMCDME-17960_TC_009 — Retry is hidden while another generation is running in the chat

**Preconditions**

- app served from this checkout at HEAD
- signed in as the regular test account
- chat history for the scenario is served to the app by the verification harness; generation and delete calls are captured, not sent to an LLM
- chat with a failed earlier turn and a held (not finished) generation for its last turn

1. open the chat while the last turn is still generating → the failed earlier turn shows no Retry button
2. let the generation finish → the Retry button appears on the failed earlier turn

- Verification: hold the generation response open, assert absence, release it, assert presence
- Disposition: automate — run by verification

### EPMCDME-17960_TC_010 — Backend appends a variant to an existing turn for historyIndex (AR-4)

**Preconditions**

- dev backend serving the real generation endpoint
- a model that can answer, which makes a paid LLM call

1. retry a failed earlier turn and a failed variant against the real backend → the backend adds a new variant to that turn and leaves later turns untouched

- Verification: spec Risks: backend behaviour for historyIndex on an existing group, confirmed only against a real backend
- Disposition: automate — run by verification

