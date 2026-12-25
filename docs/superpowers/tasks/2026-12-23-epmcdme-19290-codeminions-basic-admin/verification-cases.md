# Verification scenarios — EPMCDME-19290

15 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| EPMCDME-19290_TC_001 | CodeMinions navigation entry and default tab when enabled | P1 | e2e_ui | AC1 |
| EPMCDME-19290_TC_002 | Role-scoped session visibility across global, project, and dual roles | P1 | e2e_ui | AC1, AC2 |
| EPMCDME-19290_TC_003 | Sessions table columns, combinable filters, pagination, and task omission | P1 | e2e_ui | AC3, AC16 |
| EPMCDME-19290_TC_004 | Cross-tab session_id jump round-trip and URL state normalization | P1 | e2e_ui | AC4 |
| EPMCDME-19290_TC_005 | Cross-page selection and Stop selected workflow | P1 | e2e_ui | AC5, AC6, AC9 |
| EPMCDME-19290_TC_006 | Single and bulk Revoke confirmation and irreversibility | P1 | e2e_ui | AC5, AC7, AC9 |
| EPMCDME-19290_TC_007 | Installation-wide Stop all and Revoke all restricted to can_bulk_all | P1 | e2e_ui | AC8, AC9 |
| EPMCDME-19290_TC_008 | Bulk operation_id polling, 4-state outcomes across tabs, and Retry unfinished | P1 | e2e_ui | AC10 |
| EPMCDME-19290_TC_009 | Snapshots tab displays 8 columns and 5 AC11 filters with pagination | P1 | e2e_ui | AC11 |
| EPMCDME-19290_TC_010 | Individual snapshot Delete confirmation, success, and 409/503 errors | P1 | e2e_ui | AC12 |
| EPMCDME-19290_TC_011 | Customer Configuration SettingCard internal link and unsafe path omission | P1 | e2e_ui | AC13 |
| EPMCDME-19290_TC_012 | Disabled-flag behavior for global vs non-global roles and re-enable | P1 | e2e_ui | AC14, AC15 |
| EPMCDME-19290_TC_013 | Pure Auditor read-only mode hides all mutations across both tabs | P1 | e2e_ui | AC17, AC2 |
| EPMCDME-19290_TC_014 | Direct API authorization, disabled-flag 404, and task omission | P2 | e2e_api | AC2, AC15, AC16, AC17 |
| EPMCDME-19290_TC_015 | Missing-entity 404 re-probes /access without false lockout; 401/opaqueredirect expires auth | P2 | e2e_ui |  |

### EPMCDME-19290_TC_001 — CodeMinions navigation entry and default tab when enabled

**Preconditions**

- global CodeMinions feature flag is enabled
- backend serves finalized /v1/admin/codeminions/access contract

1. log in as the maintainer, global admin, project admin, and auditor test accounts and open Settings -> Administration → CodeMinions entry is visible in the sidebar for each authorized role
2. open CodeMinions from the sidebar → Sessions tab is selected by default and Snapshots is the only other tab
3. log in as the ordinary user test account and open Settings -> Administration → CodeMinions entry is hidden in the sidebar

- Verification: assert sidebar navigation visibility per role and tab list on /settings/administration/codeminions (spec AC1)
- Disposition: automate — critical path, executes every release

### EPMCDME-19290_TC_002 — Role-scoped session visibility across global, project, and dual roles

**Preconditions**

- global CodeMinions feature flag is enabled
- sessions exist in two projects plus an unassigned session

1. open Sessions as the global admin and maintainer test accounts → both see identical full scope including unassigned sessions and projects
2. open Sessions as the project admin test account for project A only → only project A sessions and project A filter options appear; project B and unassigned sessions are absent
3. open Sessions as the dual auditor plus project admin (project A) test account → all projects and unassigned sessions are readable (read_scope global) while write controls appear only for project A (write_scope project, projects[].can_write)

- Verification: assert /access-driven read_scope/write_scope enforcement and row-level action visibility per role (spec AC1/AC2, finalized contract)
- Disposition: automate — critical authorization path

### EPMCDME-19290_TC_003 — Sessions table columns, combinable filters, pagination, and task omission

**Preconditions**

- global CodeMinions feature flag is enabled
- more than 20 sessions exist including an unassigned session and a session with a stored task prompt

1. open Sessions as the global admin test account → rows display session ID, project (Unassigned when null), CodeMinion, initiator, status, start/update times, and latest snapshot status; no task prompt, config, events, or approvals appear
2. apply combinable filters (project, unassigned, initiator, codeminion, 9-value status, separate revoked boolean, started_from/started_to, session_id) → request uses 0-indexed page=0 with per_page=20 and separate revoked query param; table narrows to matching rows
3. click Clear filters and advance to page 2 → filters clear back to defaults and pagination requests page=1 while displaying matching rows

- Verification: assert rendered columns, query parameters, 0-indexed pagination mapping, and absence of task prompt text (spec AC3/AC16, plan Task 3/4/5)
- Disposition: automate — critical listing and privacy path

### EPMCDME-19290_TC_004 — Cross-tab session_id jump round-trip and URL state normalization

**Preconditions**

- global CodeMinions feature flag is enabled
- a session with at least one snapshot exists

1. filter Sessions by project and status on page 2, then click View snapshots on a session row → Snapshots tab opens filtered solely by session_id with page=0 and incompatible Sessions params removed
2. click the Session ID link in Snapshots → Sessions tab opens filtered solely by session_id with page=0
3. navigate directly to ?tab=unknown&page=0&per_page=20 and reload → tab normalizes to sessions without sessionStorage leakage; valid filtered URLs restore tab and filters within permissions

- Verification: assert URL search params, active tab, and restored rows without sessionStorage entries (spec AC4, plan Task 4/7)
- Disposition: automate — critical navigation and deep-link path

### EPMCDME-19290_TC_005 — Cross-page selection and Stop selected workflow

**Preconditions**

- global CodeMinions feature flag is enabled
- eligible active sessions and a sleeping session exist across multiple pages

1. select rows across page 1 and page 2, then switch to Select all matching and change a filter → selection count and scope label update explicitly across pages and clear immediately on filter change
2. select eligible sessions and click Stop selected, then click Cancel in the modal → modal identifies frozen eligible count and scope; Cancel closes without changing session state
3. reopen Stop selected and confirm → preview uses POST /bulk/preview (supporting excluded_session_ids when scope is filtered) and execute calls POST /bulk/execute; active sessions stop without waking sleeping sessions

- Verification: assert selection scope label, filter-change reset, frozen preview/execute payloads, and post-action states (spec AC5/AC6/AC9, clarified contract)
- Disposition: automate — critical destructive selection flow

### EPMCDME-19290_TC_006 — Single and bulk Revoke confirmation and irreversibility

**Preconditions**

- global CodeMinions feature flag is enabled
- running, sleeping, and stopped resumable sessions exist with can_revoke true

1. click Revoke on a single session row and click Cancel → modal identifies the target session ID, warns that revocation is irreversible, and leaves state unchanged on Cancel
2. confirm Revoke on the single session → POST /v1/admin/codeminions/sessions/{id}/revoke runs, pending approvals close, continuation rights are permanently lost, and no new snapshot is created
3. select multiple sessions and confirm Revoke selected → bulk modal shows frozen eligible count and irreversibility warning; late events cannot restart revoked sessions while new sessions remain allowed

- Verification: assert modal warnings, cancel no-op, revoked flag on refreshed rows, and absence of new snapshot (spec AC5/AC7/AC9)
- Disposition: automate — critical irreversible mutation flow

### EPMCDME-19290_TC_007 — Installation-wide Stop all and Revoke all restricted to can_bulk_all

**Preconditions**

- global CodeMinions feature flag is enabled
- sessions exist in multiple projects including stopped resumable sessions

1. open Sessions as the project admin test account → Stop all sessions and Revoke all sessions buttons are absent while Select all matching remains scoped to administered projects
2. open Sessions as the global admin test account, apply a narrow filter, and click Stop all sessions → confirmation explicitly covers all projects and pages ignoring filters, shows frozen eligible count, and warns new sessions can start if enabled
3. open Revoke all sessions confirmation and click Cancel → eligible count includes previously stopped resumable sessions; Cancel changes nothing

- Verification: assert button visibility by can_bulk_all and preview scope=all modal copy (spec AC8/AC9)
- Disposition: automate — critical global bulk safeguard

### EPMCDME-19290_TC_008 — Bulk operation_id polling, 4-state outcomes across tabs, and Retry unfinished

**Preconditions**

- a bulk stop or revoke produces completed, pending, skipped, and failed targets

1. confirm a bulk action and observe the BulkOutcomePanel → UI polls GET /v1/admin/codeminions/sessions/bulk/{operation_id} and distinguishes completed, pending (revocation != confirmed shutdown), skipped, and failed with literal reasons
2. switch to Snapshots tab and back to Sessions → BulkOutcomePanel state persists from codeminionsAdminOperationsStore across tab switches
3. click Retry unfinished (including when feature flag is off as global admin or maintainer) → POST /v1/admin/codeminions/sessions/bulk/{operation_id}/retry runs for unfinished targets only without repeating completed work

- Verification: assert operation_id lifecycle requests, 4-state panel rendering, cross-tab persistence, and retry call (spec AC10, finalized contract)
- Disposition: automate — critical partial-failure recovery flow

### EPMCDME-19290_TC_009 — Snapshots tab displays 8 columns and 5 AC11 filters with pagination

**Preconditions**

- global CodeMinions feature flag is enabled
- snapshots exist across projects and states including an unassigned session snapshot

1. open Snapshots tab as the global admin test account → table displays all 8 columns (snapshot ID, session ID, project, CodeMinion, initiator, creation time, reason, state) with no bulk delete checkboxes or CodeMinion filter
2. filter by project, unassigned, initiator, session_id, and state → GET /v1/admin/codeminions/snapshots uses 0-indexed page=0 and narrows results accordingly
3. click Clear filters and paginate → all filters clear and next page loads with incremented 0-indexed page param

- Verification: assert 8 columns, 5 AC11 filters only, absence of bulk delete, and 0-indexed pagination (spec AC11, plan Task 6)
- Disposition: automate — critical snapshots browsing flow

### EPMCDME-19290_TC_010 — Individual snapshot Delete confirmation, success, and 409/503 errors

**Preconditions**

- global CodeMinions feature flag is enabled
- deletable snapshot exists and backend can return 409 conflict or 503 provider_unavailable/delete_failed

1. click Delete on a snapshot row and choose Cancel → modal identifies snapshot ID, warns deletion is irreversible and can prevent continuation, and preserves the snapshot on Cancel
2. trigger Delete on a snapshot that fails with 409 or 503 → literal backend error message/code is displayed without false success and the row remains
3. confirm Delete on an eligible snapshot → DELETE /v1/admin/codeminions/snapshots/{id} returns 200 and removes the snapshot recovery option from the table

- Verification: assert modal warning, cancel no-op, literal 409/503 error reporting, and row removal on 200 (spec AC12, plan Task 6)
- Disposition: automate — critical snapshot deletion flow

### EPMCDME-19290_TC_011 — Customer Configuration SettingCard internal link and unsafe path omission

**Preconditions**

- authenticated as global admin or maintainer
- GET /v1/config/declarations returns link on features:codeminions and null on other declarations

1. open Customer Configuration with CodeMinions enabled and again with CodeMinions disabled → CodeMinions card unconditionally shows plain-text description noting switching off leaves work running and renders Manage sessions and snapshots link via React Router
2. click Manage sessions and snapshots while CodeMinions is disabled → navigates to /settings/administration/codeminions Sessions tab with disabled-state notice
3. inspect other configuration cards with link null (and verify declarations with unsafe link paths like //evil or /\evil omit the link) → unlinked cards remain unchanged and unsafe paths are not rendered as links

- Verification: assert SettingCard plain-text description, internal <Link> navigation, unchanged unlinked cards, and CWE-601 fail-closed path check (spec AC13, plan Task 1)
- Disposition: automate — critical config-to-admin entry path

### EPMCDME-19290_TC_012 — Disabled-flag behavior for global vs non-global roles and re-enable

**Preconditions**

- global CodeMinions feature flag is turned off while sessions remain

1. check Settings -> Administration sidebar across all roles → CodeMinions nav entry is hidden for everyone regardless of active session count
2. open /settings/administration/codeminions directly as global admin or maintainer (and reload) → SettingsLayout renders with allowUnmatchedRoute (activeId empty), shows disabled-state InfoWarning, and keeps both tabs and actions available
3. open /settings/administration/codeminions (or trigger refresh on an open page) as project admin or auditor → /access returns 404, cached rows/selection clear, in-place refreshCustomerConfig() runs without flipping isConfigFetched false, and unavailable notice renders with no data
4. re-enable the global feature flag → role-based access and nav entry return without reversing prior revocations

- Verification: assert hidden nav, allowUnmatchedRoute layout, 200 disabled warning vs 404 non-global lockout, and re-enable state (spec AC14/AC15, plan Task 2/7)
- Disposition: automate — critical feature-flag lockout contract

### EPMCDME-19290_TC_013 — Pure Auditor read-only mode hides all mutations across both tabs

**Preconditions**

- global CodeMinions feature flag is enabled
- pure auditor account has read_scope global, write_scope none, can_write false

1. open Sessions as the pure auditor test account → all projects including Unassigned are browsable and filterable; checkboxes, bulk bar, Stop, Revoke, Stop all, Revoke all, and Retry are absent
2. open Snapshots as the pure auditor test account → all snapshots including Unassigned are browsable and filterable; Delete buttons are absent
3. open Customer Configuration as the pure auditor test account → configuration edits are unavailable

- Verification: assert full read visibility and absence of every mutating control for pure Auditor (spec AC17/AC2)
- Disposition: automate — critical read-only RBAC contract

### EPMCDME-19290_TC_014 — Direct API authorization, disabled-flag 404, and task omission

**Preconditions**

- codemie backend running on finalized 19290 contract
- session with a saved task exists

1. call GET /v1/admin/codeminions/access unauthenticated, as ordinary user (flag on), and as project admin/auditor (flag off) → responses return 401, 403, and standard 404 respectively
2. call POST /sessions/{id}/stop, /revoke, and DELETE /snapshots/{id} as pure auditor and out-of-scope project admin → requests are denied with 403 without side effects
3. call list, detail, stop, revoke, and bulk endpoints as global admin on a session with a stored task → every JSON response and error omits the task field and never echoes the initial prompt

- Verification: assert HTTP status codes and absence of task field in JSON payloads via Playwright request fixture (spec AC2/AC15/AC16/AC17, finalized contract)
- Disposition: automate — edge-case direct API security and privacy checks

### EPMCDME-19290_TC_015 — Missing-entity 404 re-probes /access without false lockout; 401/opaqueredirect expires auth

**Preconditions**

- global CodeMinions feature flag is enabled
- authenticated as project admin

1. trigger an action on a session or snapshot ID that returns 404 while GET /v1/admin/codeminions/access still returns 200 → UI re-probes /access, keeps the page accessible with no false disabled-state lockout, and reports the missing-entity error literally
2. trigger an admin API request that receives 401 or opaqueredirect → UI treats the response as auth expiry rather than a generic permission or disabled-state error

- Verification: assert /access re-probe keeps active view when /access is 200 and handles 401/opaqueredirect as auth expiry (plan Task 3, clarified contract)
- Disposition: automate — edge case from finalized contract and diff

