# Verification scenarios — EPMCDME-18488_bulk-clear-member-overrides

13 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-18488_bulk-clear-member-overrides_TC_001 | Use project allocation for all selected members and all three categories in one save is one bulk call and finishes under 10 s | P1 | e2e_ui | AC1, AC2, AC4, AC6 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_002 | One rebalance time for a seeded budget is recorded under the AC2 conditions | P1 | e2e_api | AC2 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_003 | Bulk DELETE over the API clears every fixed member in three budgets in input order | P1 | e2e_api | AC4, AC1 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_004 | Cleared members are routed to the shared child budget in the database | P1 | e2e_db | AC4 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_005 | A non-member and an unknown budget become per-member 404 results while the rest are applied | P2 | e2e_api | AC5 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_006 | The UI names a member whose clear failed and applies the others | P2 | e2e_ui | AC5, AC6 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_007 | A plain project member is rejected by the bulk DELETE | P2 | e2e_api | AC7 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_008 | The Override budgets action is hidden from a plain project member | P2 | e2e_ui | AC7 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_009 | The bulk DELETE validates its item list | P2 | e2e_api |  |
| EPMCDME-18488_bulk-clear-member-overrides_TC_010 | A repeated pair and an already-equal member are reported ok | P2 | e2e_api |  |
| EPMCDME-18488_bulk-clear-member-overrides_TC_011 | The bulk POST still sets fixed overrides as before | P2 | e2e_api | AC8, AC9 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_012 | The single-member clear route still clears one member | P2 | e2e_api | AC9 |
| EPMCDME-18488_bulk-clear-member-overrides_TC_013 | One save that sets one category and clears another applies both | P2 | e2e_ui | AC1, AC4 |

### EPMCDME-18488_bulk-clear-member-overrides_TC_001 — Use project allocation for all selected members and all three categories in one save is one bulk call and finishes under 10 s

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. open the project's Members page, select all members with the header checkbox, open Bulk Actions > Override budgets → the Budget Override modal opens for every selected member
2. click Use project allocation in the platform, cli and premium_models cards, then Save Override → Save Override shows its busy state while the request is in flight
3. watch the network traffic of the save → exactly one DELETE to /v1/admin/project-budgets/member-overrides/bulk carrying every fixed member of all three categories, and no per-member DELETE .../members/{user_id}/override
4. wait for the save to finish → a success toast names the updated user count; the save completes in under 10 s end to end
5. reload the Members page → no selected member keeps a fixed override in any category; the reported 1-2 minute wait no longer happens

- Verification: assert network requests, the toast, elapsed time from click to toast, and after reload the members table plus GET /v1/admin/project-budgets/{id}/members
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_002 — One rebalance time for a seeded budget is recorded under the AC2 conditions

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. read the budget's provider and the project's enforce_member_spend_limits → provider is litellm with sync status ok and member spend limits are enforced
2. POST /v1/admin/project-budgets/{budget_id}/rebalance on the platform budget of the seeded project → 200; the elapsed time of one rebalance is recorded

- Verification: time the rebalance call; record provider, sync status, enforcement flag and member count
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_003 — Bulk DELETE over the API clears every fixed member in three budgets in input order

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. DELETE /v1/admin/project-budgets/member-overrides/bulk with every fixed member of all three budgets → 200; results has one ok entry per item in input order; budgets holds the three touched budgets
2. GET /v1/admin/project-budgets/{budget_id}/members for each budget → every cleared member has allocation_mode equal

- Verification: assert status, results order and status, budgets ids, and members allocation_mode
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_004 — Cleared members are routed to the shared child budget in the database

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories
- the members were just cleared through the bulk DELETE

1. read project_member_budget_assignments for the cleared members with one read-only query → allocation_mode equal, override_budget_id null, override_reason null, effective_budget_id equal to shared_budget_id, one shared budget per category

- Verification: read-only SELECT through the postgres container client; no migration in this change
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_005 — A non-member and an unknown budget become per-member 404 results while the rest are applied

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. DELETE the bulk endpoint with a fixed member, a user who is not a project member, and an unknown budget id → 200; results in input order: ok, failed with code 404 and a message, failed with code 404 and a message
2. read the fixed member's allocation → the fixed member is now equal

- Verification: assert per-item status, code and message presence, and the applied member's mode
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_006 — The UI names a member whose clear failed and applies the others

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. select three fixed members, open Override budgets and click Use project allocation on cli → the modal shows the pending project allocation
2. before saving, unassign one of the three from the project through the API, then click Save Override → an error toast says 2 users were updated and names the failed member
3. read the other two members' cli allocation → both are equal

- Verification: make the backend produce a real 404 by unassigning the member; assert the toast text and the remaining members' mode
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_007 — A plain project member is rejected by the bulk DELETE

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories
- a plain project member account (not project admin, not maintainer)

1. as the plain member, DELETE the bulk endpoint for a fixed member → 403
2. as admin, read that member's allocation → still fixed

- Verification: assert status and that nothing changed
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_008 — The Override budgets action is hidden from a plain project member

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories
- a plain project member account

1. log in as the plain member and open the project's Members page → the page does not offer Bulk Actions or Override budgets (or denies access to the admin page)

- Verification: negative control is scenario 001, where the admin sees and uses the action
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_009 — The bulk DELETE validates its item list

**Preconditions**

- logged in as the admin test account

1. DELETE the bulk endpoint with items [] → 422
2. DELETE with 1001 items → 422
3. DELETE with an item missing user_id → 422

- Verification: spec What: request body has 1..1000 items of budget_id and user_id
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_010 — A repeated pair and an already-equal member are reported ok

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. DELETE the bulk endpoint with one fixed member twice and one member already on project allocation → 200; all three results ok
2. read the repeated member's allocation → equal

- Verification: spec Decisions: repeated pair processed in order with the second ok; clear for a member already on project allocation reported ok
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_011 — The bulk POST still sets fixed overrides as before

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. POST /v1/admin/project-budgets/member-overrides/bulk with fixed amounts for three members in all three budgets → 200; every result ok; budgets holds the three budgets
2. read those members' allocations → fixed with the posted max and soft amounts

- Verification: assert status, results, and allocations
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_012 — The single-member clear route still clears one member

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. DELETE /v1/admin/project-budgets/{budget_id}/members/{user_id}/override for one fixed member → 2xx
2. read the budget's members → that member is equal; another fixed member is still fixed

- Verification: assert status and modes
- Disposition: automate — run by verification

### EPMCDME-18488_bulk-clear-member-overrides_TC_013 — One save that sets one category and clears another applies both

**Preconditions**

- logged in as the admin test account
- throwaway project with a budget group (platform, cli, premium_models), enterprise LiteLLM provider active, member spend limits enforced
- at least 40 members with fixed overrides in all three categories

1. select three fixed members, open Override budgets, type a new max and soft in platform and click Use project allocation on cli, then Save Override → one bulk POST and one bulk DELETE are sent, no per-member DELETE
2. wait for the save → a success toast for 3 users
3. read the three members' allocations → platform fixed with the new amounts, cli equal

- Verification: assert network calls, toast, and allocations
- Disposition: automate — run by verification

