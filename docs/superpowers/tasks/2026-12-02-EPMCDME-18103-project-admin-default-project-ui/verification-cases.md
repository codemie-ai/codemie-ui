# Verification scenarios — EPMCDME-18103

12 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18103_TC_001 | Row menu shows Set project budget as default for platform admin with an assigned budget | P1 | e2e_ui | AC1 |
| EPMCDME-18103_TC_002 | Bulk menu shows the item with a selection | P1 | e2e_ui | AC2 |
| EPMCDME-18103_TC_003 | Real backend rejection shows the server message and keeps the selection | P1 | e2e_ui | AC5 |
| EPMCDME-18103_TC_004 | Row action success toast with updated count, request scoped to the current project (stubbed POST) | P1 | e2e_ui | AC4, AC6 |
| EPMCDME-18103_TC_005 | Bulk success toast and selection cleared (stubbed POST) | P1 | e2e_ui | AC4, AC6 |
| EPMCDME-18103_TC_006 | Negative control: item absent with real empty budgets | P2 | e2e_ui | AC3 |
| EPMCDME-18103_TC_007 | Negative control: item absent with the flag on but real empty budgets | P2 | e2e_ui | AC3 |
| EPMCDME-18103_TC_008 | Negative control: personal project has no Members tab and no item | P2 | e2e_ui | AC3 |
| EPMCDME-18103_TC_009 | Negative control: maintainer-only and plain member get no member actions (stubbed user role) | P2 | e2e_ui | AC3 |
| EPMCDME-18103_TC_010 | Double click is idempotent | P3 | e2e_ui |  |
| EPMCDME-18103_TC_011 | All-or-nothing, 400 and 404 behaviours against the real backend | P3 | e2e_ui |  |
| EPMCDME-18103_TC_012 | Selection over 100 is blocked in the UI | P3 | e2e_ui | AC7 |

### EPMCDME-18103_TC_001 — Row menu shows Set project budget as default for platform admin with an assigned budget

**Preconditions**

- platform admin test account signed in
- disposable shared project with 3 disposable members
- budget management flag and project budgets list stubbed so one budget exists

1. open the project Members tab and the row Actions menu of a member → menu lists "Set project budget as default"

- Verification: assert menu item text
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_002 — Bulk menu shows the item with a selection

**Preconditions**

- platform admin test account signed in
- disposable shared project with 3 disposable members
- budget management flag and project budgets list stubbed so one budget exists

1. select two members and open Bulk Actions → menu lists "Set project budget as default"

- Verification: assert menu item text
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_003 — Real backend rejection shows the server message and keeps the selection

**Preconditions**

- platform admin test account signed in
- disposable shared project with 3 disposable members
- budget stubbed; POST left real (backend has budget management off)

1. select two members, Bulk Actions, choose the item → error toast shows the server message and the selection stays

- Verification: assert the real 403 response, toast text and "2 selected"
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_004 — Row action success toast with updated count, request scoped to the current project (stubbed POST)

**Preconditions**

- platform admin test account signed in
- disposable shared project with 3 disposable members
- budget management flag and project budgets list stubbed so one budget exists
- POST assignments/default stubbed to {project, updated:1}

1. choose the item in a member row menu → no picker or modal; one POST to the current project with that user id; toast "Default project set for 1 user(s)"

- Verification: assert request URL, body and toast
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_005 — Bulk success toast and selection cleared (stubbed POST)

**Preconditions**

- platform admin test account signed in
- disposable shared project with 3 disposable members
- budget management flag and project budgets list stubbed so one budget exists
- POST stubbed to {project, updated:2}

1. select two members, Bulk Actions, choose the item → toast shows 2 and the selection is cleared

- Verification: assert toast and absence of "N selected"
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_006 — Negative control: item absent with real empty budgets

**Preconditions**

- platform admin signed in
- no stubs; real backend returns no budgets

1. open the row menu and the bulk menu → item absent from both

- Verification: assert menu item count is 0
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_007 — Negative control: item absent with the flag on but real empty budgets

**Preconditions**

- platform admin signed in
- only GET /v1/config stubbed to enable the flag

1. open the row menu → item absent

- Verification: assert menu item count is 0
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_008 — Negative control: personal project has no Members tab and no item

**Preconditions**

- platform admin signed in
- flag and budgets stubbed

1. open the admin personal project page → page says the section is not available; no member actions

- Verification: assert page text and absence of menu buttons
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_009 — Negative control: maintainer-only and plain member get no member actions (stubbed user role)

**Preconditions**

- GET /v1/user stubbed to is_admin=false, maintainer or plain, no project admin
- flag and budgets stubbed

1. open the Members tab → no row Actions button and no bulk bar, so no item

- Verification: assert counts of More options and Bulk Actions are 0
- Disposition: automate — user-visible behaviour of the changed Members tab

### EPMCDME-18103_TC_010 — Double click is idempotent

**Preconditions**

- budget-enabled stand

1. choose the item twice for the same member → same 200 and count both times

- Verification: plan note
- Disposition: skip — needs a budget-enabled stand

### EPMCDME-18103_TC_011 — All-or-nothing, 400 and 404 behaviours against the real backend

**Preconditions**

- budget-enabled stand

1. set default for a non-member, a personal project, a project without budget → server messages shown in the error toast

- Verification: spec Goal paragraph
- Disposition: skip — needs a budget-enabled stand

### EPMCDME-18103_TC_012 — Selection over 100 is blocked in the UI

**Preconditions**

- more than 100 members

1. select more than 100 members and choose the item → limit toast and no request

- Verification: unit tested
- Disposition: skip — covered by unit tests; not attempted by instruction

