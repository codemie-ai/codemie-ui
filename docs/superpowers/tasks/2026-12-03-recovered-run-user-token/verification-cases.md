# Verification scenarios — EPMCDME-18241

6 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18241_TC_001 | Details page: user_token stop shows the waiting note and Resume, no MCP prompt | P1 | e2e_ui | AC1 |
| EPMCDME-18241_TC_002 | Chat: user_token stop shows the waiting note and the resume action | P1 | e2e_ui | AC1 |
| EPMCDME-18241_TC_003 | MCP stop shows the MCP note and Resume on the details page (real payload), Signed-in note after sign-in callback; chat shows MCP note and resume action | P1 | e2e_ui | AC4, AC9 |
| EPMCDME-18241_TC_004 | Resume click sends PUT .../resume | P1 | e2e_ui | AC2 |
| EPMCDME-18241_TC_005 | 403 for a non-owner on the details page: one toast with the backend text, no generic toast | P2 | e2e_ui | AC5 |
| EPMCDME-18241_TC_006 | 403 for a non-owner in the chat: one toast, run still shown as waiting, submit works | P2 | e2e_ui | AC5 |

### EPMCDME-18241_TC_001 — Details page: user_token stop shows the waiting note and Resume, no MCP prompt

**Preconditions**

- local stack serves both branches at HEAD
- run seeded in AUTHENTICATION_REQUIRED with the stop payload

1. open the execution details page of a user_token run → note says waiting for you to sign in
2. look for Resume → Resume button shown, no MCP sign-in text

- Verification: assert page text and screenshot
- Disposition: automate — critical path of the feature

### EPMCDME-18241_TC_002 — Chat: user_token stop shows the waiting note and the resume action

**Preconditions**

- local stack serves both branches at HEAD
- run seeded in AUTHENTICATION_REQUIRED with the stop payload

1. open the workflow chat of a user_token run → note says waiting for you to sign in, no MCP prompt
2. look at the prompt → resume (Continue) action shown

- Verification: assert page text and screenshot
- Disposition: automate — critical path of the feature

### EPMCDME-18241_TC_003 — MCP stop shows the MCP note and Resume on the details page (real payload), Signed-in note after sign-in callback; chat shows MCP note and resume action

**Preconditions**

- local stack serves both branches at HEAD
- run seeded in AUTHENTICATION_REQUIRED with the stop payload

1. open details page of a run stopped with the real MCP stop payload (servers[], no cause) → MCP note and Resume shown
2. deliver the mcp_auth_callback success event for the auth_config_id of that payload → banner text becomes 'Signed in. Resume the run.'
3. open the chat of the MCP run (checked at 37e91f1f9) → MCP note and resume action shown

- Verification: assert page text and screenshot
- Disposition: automate — critical path of the feature

### EPMCDME-18241_TC_004 — Resume click sends PUT .../resume

**Preconditions**

- local stack serves both branches at HEAD
- run seeded in AUTHENTICATION_REQUIRED with the stop payload

1. click Resume on the details page → PUT .../resume sent with the session and answered

- Verification: capture the request and status
- Disposition: automate — critical path of the feature

### EPMCDME-18241_TC_005 — 403 for a non-owner on the details page: one toast with the backend text, no generic toast

**Preconditions**

- local stack serves both branches at HEAD
- run seeded in AUTHENTICATION_REQUIRED with the stop payload

1. click Resume as a user who is not the owner → one toast with the backend refusal, no generic toast

- Verification: count toast nodes and generic text
- Disposition: automate — critical path of the feature

### EPMCDME-18241_TC_006 — 403 for a non-owner in the chat: one toast, run still shown as waiting, submit works

**Preconditions**

- local stack serves both branches at HEAD
- run seeded in AUTHENTICATION_REQUIRED with the stop payload

1. click the resume action in the chat as a non-owner → one toast, note and action still shown

- Verification: count toast nodes, check note and button
- Disposition: automate — critical path of the feature

