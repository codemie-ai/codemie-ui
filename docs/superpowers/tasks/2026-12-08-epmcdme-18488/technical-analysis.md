# Technical Research

**Task**: budget member-override bulk project-allocation
**Generated**: 2026-12-08
**Research path**: filesystem

Paths: `UI/` = `worktrees/codemie-ui-EPMCDME-18488`, `BE/` = `worktrees/codemie-EPMCDME-18488` (both under `C:/Users/KostiantynPshenychny/Documents/epm-cdme/`).

---

## 1. Original Context

Ticket EPMCDME-18488 (Bug): Bulk "Use project allocation" is slow for large numbers of users: override requests are processed one by one.

Description: Clicking *Use project allocation* in the member Budget Override flow takes 1–2 minutes or longer, depending on the number of selected users. Each override request is sent one by one for each user, and each takes about 3–5 seconds. The total duration grows linearly with the number of users.
Preconditions: user is project admin; project has a budget and many members with budget allocations; Members tab in Project Details is available.
Steps: Project Details → Members tab → select 20–40 members → open Budget Override flow → click *Use project allocation* → save → measure.
Expected: completes within a few seconds regardless of member count; the project allocation is applied to every selected member.
Actual: requests sent sequentially, one per user, ~3–5 s each (ticket says PATCH; the actual requests are DELETE).
Acceptance Criteria:
1. Using *Use project allocation* does not send one sequential request per user. It is processed as a single batch operation or with bounded parallel processing.
2. Using *Use project allocation* for 40 selected members completes in under 10 seconds.
3. The response time does not grow linearly with the number of selected members.
4. The project allocation is applied correctly to every selected member, and the updated budget allocations are displayed.
5. If an individual user fails, the result identifies the affected user(s) and the remaining users are still processed.
6. The UI remains responsive during the operation and shows progress or completion feedback.
7. Users who are not project admins cannot use the action.

Investigation already done (verify, don't trust blindly):
- EPMCDME-16071 (closed) fixed the same symptom for *setting* overrides: backend added `POST /v1/admin/project-budgets/member-overrides/bulk` (backend commit 66ed87f0e9; `bulk_override_member_allocations` in `src/codemie/rest_api/routers/project_budget_router.py`, `BulkMemberOverrideRunner` + `project_budget_service.bulk_override_member_allocations` in `src/codemie/service/budget/project_budget_service.py`, models `BulkMemberOverrideItem/Request/Result/Response` in `src/codemie/rest_api/models/project_budget.py`), rebalancing each touched budget once. UI commit 7d6f4c0ea switched to it (`projectBudgetsStore.bulkOverrideMemberAllocations` in `src/store/projectBudgets.ts`).
- EPMCDME-16073 (UI commit e7ac5fce9, merged 2026-11-26) added "Use project allocation" to the bulk override modal (`BulkBudgetOverrideModal.tsx`, `BudgetOverrideCategoryCard.tsx`). In `src/pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx` (~lines 251-270) updates with `removeOverride: true` are sent in a sequential `for` loop of `projectBudgetsStore.clearMemberOverride(budgetId, userId, true)` → `DELETE /v1/admin/project-budgets/{budget_id}/members/{user_id}/override`; only non-removal updates go to the bulk endpoint. Comment there says the batch endpoint only sets overrides.
- Backend `project_budget_service.clear_member_override` clears the override, re-routes the member to the shared child budget, syncs the provider, then calls `rebalance_project_budget` for the whole budget on every call — the 3–5 s per member. `BulkMemberOverrideItem` has only amounts + reason, no way to clear.

Intended fix (user approved scope "one run, both repos"): backend — let the bulk endpoint also clear overrides with one rebalance per touched budget and per-item failure results (design choice open: item-level flag such as `clear_override: true` on the existing endpoint vs. a separate bulk-clear endpoint — report the evidence for each, e.g. how the runner is structured, OpenAPI baseline, activity events/correlation_id (EPMCDME-17522), tests); UI — send removals in the same batch call and drop the sequential loop; update related tests.

Repositories (both are git worktrees on branch EPMCDME-18488_bulk-clear-member-overrides, fresh from origin/main):
- UI: C:\Users\KostiantynPshenychny\Documents\epm-cdme\worktrees\codemie-ui-EPMCDME-18488 (this run's repo; read its AGENTS.md and .ai-run/guides)
- Backend: C:\Users\KostiantynPshenychny\Documents\epm-cdme\worktrees\codemie-EPMCDME-18488 (read its agentic docs/guides too)

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: an admin returns many selected members to the project (shared) allocation in one action**
- UI submit handler `UI/src/pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx:249-303`. Splits updates into `removals` and `overrides` (253-263). Removals: sequential `for … await projectBudgetsStore.clearMemberOverride(budgetId, userId, true)` (264-273), catch adds `userId` to `failedUserIds`. Overrides: one `bulkOverrideMemberAllocations` call (274-285); `status === 'failed'` results and a rejected call add user ids to the same set. Toasts: all ok / partial with names / all failed (286-301). Then `finishBudgetAction` (131-139) calls `onBudgetsChanged` and closes the popup. Ignores the response `budgets` field.
- UI modal `UI/.../projectsManagement/BulkBudgetOverrideModal.tsx`: update union type `BulkBudgetOverrideUpdate` (31-38; `removeOverride: true` has no payload). `handleSubmit` (346-383): for a category with "Use project allocation" pending, emits a removal **only for users whose allocation in that category is `allocation_mode === 'fixed'`** (351-358). Other categories emit set-overrides for every user. One submit can mix removals (category A) and set-overrides (category B) for the same users. `useInFlightGuard` (161, 377-382) disables the fieldset and buttons and shows `isLoading` while `onSubmit` runs (422-453).
- UI store `UI/src/store/projectBudgets.ts`: `clearMemberOverride` (283-299, `DELETE v1/admin/project-budgets/{id}/members/{uid}/override`, toast unless `silent`). `bulkOverrideMemberAllocations` (262-281, `POST …/member-overrides/bulk` with `{ items }`, never toasts, rethrows). Both toggle the shared `loading` flag.
- UI types `UI/src/types/entity/projectBudget.ts:76-98`: `BulkMemberOverrideItem extends MemberAllocationOverridePayload` (amounts required) plus `budget_id`, `user_id`. `BulkMemberOverrideResult {budget_id,user_id,status:'ok'|'failed',code?,message?}`, `BulkMemberOverrideResponse {results,budgets}`.
- BE single clear `BE/src/codemie/service/budget/project_budget_service.py:1834-1922` `clear_member_override`, per call:
  1. repo clear (sets `equal`, reason `None`; amounts untouched; `BE/src/codemie/repository/project_budget_repository.py:843-864`). On `None` it returns 404, telling "budget not found" apart from "member not found".
  2. `get_project_budget`; `_resolve_shared_child_budget_amounts` (460-474); `shared_project_budget_amounts` driven by `SettingsService.get_enforce_member_spend_limits`; `_ensure_shared_child_budget` upsert (476-495).
  3. If `override_budget_id`: `budget_repository.detach_budget` + **`provider.delete_override_budget`** (one provider call per member, 1875-1877).
  4. Routing to shared child, `EQUAL` (1878-1886).
  5. **`_sync_member_allocation`**: one `provider.sync_member_allocation` call per member (546-572, at 1887). Then `_persist_child_budget_provider_state`.
  6. **`rebalance_project_budget`** (1899).
  7. `MEMBER_ALLOCATION_OVERRIDE_CLEARED` activity event (`attributes={"user_id"}`) and `member_allocation_override_cleared` log.
- BE route `BE/src/codemie/rest_api/routers/project_budget_router.py:481-501`: per request: permission check, service, commit, reload, full `ProjectBudgetResponse`.
- BE rebalance `project_budget_service.py:1584-1629`: `_resync_member_allocations` (1350-1410) recomputes every active allocation via `_equal_amounts_with_fixed_overrides` and sends **one batched `provider.sync_member_allocations`** per budget (1397). Then resolution-cache invalidation and a `PROJECT_BUDGET_REBALANCED` event.
- BE provider protocol `BE/src/codemie/service/budget/provider.py:326-349`: `sync_member_allocation` (single), `sync_member_allocations` (batch), `delete_override_budget` (single only; no batch variant found).

**Purpose B: batch processing with one rebalance per budget and per-item results (exists for set-overrides only)**
- BE route `project_budget_router.py:292-341`:
  - Permission per distinct budget (an unknown budget becomes per-item 404; any other error, including 403, fails the whole request).
  - Service on pending items, one `session.commit()`.
  - Results in input order; `budgets` = reloaded responses for budgets with ≥1 ok item.
- BE runner `BE/src/codemie/service/budget/bulk_member_override.py:59-258` `BulkMemberOverrideRunner`, via `project_budget_service.bulk_override_member_allocations` (1825-1832):
  - `check` (111-142): groups by budget; `_screen_items` (65-82) validates amounts (400) and membership (404). `_validate_fixed_overrides` (84-109) simulates the new FIXED set on copies; a sum error fails all passing items of that budget (400). No writes.
  - `run` (233-258): `_write_override` per item (144-184) → flush → `_recheck_budget` per budget on reloaded rows (186-194, raises 400) → `rebalance_project_budget` once per budget → `_record_override` event+log per item (196-231) → `status="ok"`.
  - Exceptions in write, recheck or rebalance are not caught per item; they fail the whole request.
- Models `BE/src/codemie/rest_api/models/project_budget.py:115-145`:
  - `BulkMemberOverrideItem`: amounts required, `ge=0`, no defaults; reason ≤500.
  - `BulkMemberOverrideRequest`: 1..1000 items.
  - `BulkMemberOverrideResult`: serializer drops null `code`/`message`.

**Other touched code**
- UI single-member flow `UI/src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:794-823` `handleOverrideMember`: also loops `clearMemberOverride` / `overrideMemberAllocation` sequentially per category (comment 797), fed by `MemberAllocationOverrideModal.tsx:32,236` (`removeOverride`).

### Decisions Already in the Code
- Set-override batching chose a separate POST route with its own item model rather than extending PATCH. Recorded: `BE/docs/superpowers/tasks/2026-10-26-bulk-budget-override-batch/spec.md:11-21`.
- Bulk clear was an explicit non-goal of EPMCDME-16071: "No bulk clear or reset of overrides." (`spec.md:74`; `technical-analysis.md:129` there).
- Recheck before any provider call: reason recorded at `spec.md:40`. Phase 3 syncs LiteLLM before the router commits, so a later budget's failure would leave LiteLLM ahead of a rolled-back DB.
- Partial failure convention: HTTP 200 with per-item `failed` + `code` + `message`. The all-failed case returns 200 with empty `budgets` (router test `test_bulk_all_failed_returns_200_empty_budgets`, `BE/tests/codemie/rest_api/routers/test_project_budget_router.py:1333`).
- Bulk-set writes do not call the provider per item. Only `rebalance` (batched) talks to the provider. Single clear calls the provider per member (delete override budget + member sync) **before** its rebalance.
- UI sends removals only for currently `fixed` members (`BulkBudgetOverrideModal.tsx:353`), so members already on project allocation produce no request.
- Activity events: one per item (`MEMBER_ALLOCATION_OVERRIDDEN` / `…_OVERRIDE_CLEARED`) plus one `PROJECT_BUDGET_REBALANCED` per rebalance. `ActivityEventCreate` (`BE/src/codemie/service/activity/activity_models.py:208-241`) has **no `correlation_id` field**.

### Task Statements Checked Against the Code
- "removals sent in a sequential for loop … ~lines 251-270": **holds** (`ProjectMembersBulkActions.tsx:264-273`).
- "actual requests are DELETE": **holds** (`projectBudgets.ts:288`).
- "comment says the batch endpoint only sets overrides": **holds** (264-265).
- "`clear_member_override` … calls `rebalance_project_budget` on every call — the 3–5 s per member": rebalance per call **holds** (1899). It is not the only per-member cost: each clear also makes one or two single provider calls (1877, 1887). Timing itself is **unverified** (no measurement in reach).
- "`BulkMemberOverrideItem` has only amounts + reason, no way to clear": **holds** (`project_budget.py:115-120`).
- "backend commit 66ed87f0e9 / runner + service + models": **holds** for code locations. Commit hash not checked.
- "activity events/correlation_id (EPMCDME-17522)": **contradicted / not present on this branch**. `git log --grep=17522` in BE returns nothing. No `correlation_id` in activity models or budget service. Would be settled by the EPMCDME-17522 branch/MR if it exists elsewhere.
- AC7 "non-project-admins cannot use the action": **holds** today.
  - UI hides bulk actions without `canManageProject` (`ProjectMembersBulkActions.tsx:92,204`). `canManageBudgets = showBudgets && (isMaintainer || canManageProject)` (`ProjectMembersManager.tsx:420,427`).
  - BE `_can_manage_project_budget_members` = maintainer or project admin (`project_budget_router.py:209-221`). Maintainers are also allowed.
- AC6 "shows progress or completion feedback": modal busy state and completion toasts exist (see Purpose A). No per-item progress exists.
- Intended fix "UI — drop the sequential loop" **keeps** `clearMemberOverride` and the DELETE route in place for other consumers (next section).

### Consumers of Changed Contracts
- `POST /member-overrides/bulk` and the `BulkMemberOverride*` models:
  - UI store (`projectBudgets.ts:262-281`) and its test (`UI/src/store/__tests__/projectBudgets.bulkOverride.test.ts`).
  - UI types (`projectBudget.ts:82-98`).
  - BE router/service/runner.
  - BE tests: `test_project_budget_router.py:33-46,1173-1369`; `test_project_budget_router_schema.py:69-125` (pins required amounts, 1..1000, ge=0); `test_project_budget_service_bulk_override.py`.
  - OpenAPI baseline `BE/tests/codemie/rest_api/router_guards/baselines/openapi.json:44267`.
  - No SDK or docs consumer (searched `repos/codemie-sdk`, `repos/docs`, `repos/codemie-test-harness`).
- `DELETE /{budget_id}/members/{user_id}/override` / `clearMemberOverride`:
  - UI `ProjectMembersManager.tsx:801` (single-member modal); UI bulk path (`ProjectMembersBulkActions.tsx:269`).
  - Test harness `repos/codemie-test-harness/codemie_test_harness/tests/utils/admin_project_budget_utils.py:52-54,84`.
  - Baseline `openapi.json:44590`.
- `clear_member_override` (service): BE route 492. Tests: `test_project_budget_service_lifecycle.py:511-858`, `test_budget_service_activity.py:937-1007`, `test_project_budget_router_additional.py:94-140`, `test_project_budget_router.py:873`.
- `BulkBudgetOverrideUpdate` type: `ProjectMembersBulkActions.tsx` and `BulkBudgetOverrideModal.test.tsx:403-423`.

### Architecture and Layers Affected
- UI: page component (`ProjectMembersBulkActions`), Valtio store (`projectBudgets`), entity types.
- BE: REST router (`project_budget_router`), Pydantic request/response models, service (`ProjectBudgetService`, `BulkMemberOverrideRunner`), repository (`project_member_budget_assignment_repository`), budget provider (LiteLLM via `get_active_provider`), activity events.

### Integration Points
- BE → enforcement provider: per-member `delete_override_budget` / `sync_member_allocation`; batched `sync_member_allocations` in rebalance.
- BE → resolution cache invalidation in rebalance (`_invalidate_resolution_cache_for_project`, 1603-1604).
- UI → BE: REST only; refresh after action via `onBudgetsChanged`.

### Patterns and Conventions
- BE bulk flow: router does permission and missing-budget screening; service delegates to the runner class; indexed items `(index, item)`; `_failed_result(item, code, message)`; one commit in the router.
- UI store methods: `skipErrorHandling: true`, `parsedError.message` fallback, optional `silent` flag.
- UI bulk handler aggregates failures into a `Set` of user ids so a user failing in several categories is listed once (test at `ProjectMembersBulkActions.test.tsx:261-274`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- UI `.ai-run/guides/` present. Relevant: `development/api-integration.md`, `patterns/state-management.md`, `testing/testing-patterns.md`, `development/performance-patterns.md` ("Batch store mutations", :129). None covers bulk budget requests specifically.
- BE `.ai-run/guides/` present: `api/endpoint-conventions.md`, `api/rest-api-patterns.md`, `testing/testing-api-patterns.md`, `testing/testing-service-patterns.md`, `development/logging-patterns.md`, `development/performance-patterns.md`. No bulk/partial-result guidance found by search.

### Architectural Decisions
- `BE/docs/superpowers/tasks/2026-10-26-bulk-budget-override-batch/{spec,plan,technical-analysis}.md`: four-phase design (check, write, one rebalance per budget, audit), the recheck rationale, baseline regeneration with the new route listed ahead of `/{budget_id}` (`spec.md:64`), and the bulk-clear non-goal.
- `BE/docs/superpowers/tasks/2026-11-18-gate-bulk-budget-tests/story.md:14`: the bulk HTTP test helper must enable the budget-management feature.
- OpenAPI guard `BE/tests/codemie/rest_api/router_guards/test_openapi_snapshot.py` compares the full schema as exact text (`@pytest.mark.enterprise`). Regenerate only manually: `poetry run python -m tests.codemie.rest_api.router_guards.regenerate_baselines` (also writes `route_precedence.json`).

### Derived Conventions
- Bulk endpoints live under a literal segment (`/member-overrides/bulk`) registered before `/{budget_id}` routes (router 292 vs 344).

---

## 4. Testing Landscape

### Existing Coverage
- UI `…/__tests__/ProjectMembersBulkActions.test.tsx`:
  - The modal is mocked; `submit-mixed-updates` is at 56-69.
  - **`'clears removeOverride updates one by one and batches the rest'` (197-213) asserts the sequential `clearMemberOverride` behaviour.**
  - Also covers partial/all failure toasts, a rejected call, and no updates.
- UI `…/__tests__/BulkBudgetOverrideModal.test.tsx:403-423`: "Use project allocation" emits removals only for fixed members.
- UI `src/store/__tests__/projectBudgets.bulkOverride.test.ts`: URL, body, rethrow.
- BE: router bulk tests (`test_project_budget_router.py:1173-1369`), schema (`test_project_budget_router_schema.py:69-125`), runner/service (`test_project_budget_service_bulk_override.py`, `_bulk_harness` 249-306), clear (lifecycle 511-858; activity 937-1007; router_additional 94-140; repo 620-641).

### Testing Framework and Patterns
- UI: Vitest + Testing Library. `vi.spyOn(projectBudgetsStore, …)`, child components mocked with stand-ins.
- BE: pytest + pytest-asyncio. `AsyncMock` session, `patch.object(service, …)`, runner-module patches for repository, activity insert and provider factory. Router tests call handlers directly with `maintainer_user()` / `project_admin_user([...])`, plus one HTTP client test (1369).

### Coverage Gaps
- No test for clearing overrides in a batch (it does not exist).
- No performance or timing test for AC2/AC3 in either repo.
- `ProjectMembersManager.handleOverrideMember` sequential path: no dedicated test found by name search.

---

## 5. Configuration and Environment

### Environment Variables
- None specific to this flow. The member spend-limit enforcement setting comes from `SettingsService.get_enforce_member_spend_limits(project_name)` and changes the amounts written by clear.

### Configuration Files
- `BE/tests/codemie/rest_api/router_guards/baselines/openapi.json`, `route_precedence.json`: contract snapshots.

### Feature Flags and Deployment Concerns
- `_require_budgeting_enabled()` is a no-op (`project_budget_router.py:227-229`). UI gates budgets with `showBudgets` / budget-management flag.
- UI and BE deploy separately. The UI calls the bulk endpoint today with set-only items.

---

## 6. Risk Indicators

- Per-member provider calls in single clear (`delete_override_budget` at 1877, `sync_member_allocation` at 1887) are separate from the rebalance. Speculative: a bulk clear that keeps them per item stays linear in provider round trips (AC2/AC3). The protocol has no batch delete (`provider.py:345`). Rebalance already batch-syncs every member it recomputes (1397).
- Runner write, recheck and rebalance failures abort the whole request rather than producing per-item results (`bulk_member_override.py:243-252`). This matters for AC5 if clear-specific failures happen in the write phase (e.g. a provider delete error).
- `BulkMemberOverrideItem` amounts are required with no default, and schema tests pin this (`test_project_budget_router_schema.py:69-92`). An item-level clear flag collides with that contract and with the UI type `BulkMemberOverrideItem extends MemberAllocationOverridePayload`. A separate endpoint adds a route, models and baseline entries. Both change `openapi.json` (exact-text guard, enterprise-marked).
- `check` validates the projected FIXED set on copies (`_validate_fixed_overrides`). Mixed set+clear items for the same budget, or the same user in one request, have no defined semantics today.
- Event semantics: clear emits `MEMBER_ALLOCATION_OVERRIDE_CLEARED` per member. `correlation_id` (EPMCDME-17522) is absent on this branch, so nothing exists to tie per-item events to one bulk request.
- Prior non-goal: EPMCDME-16071 `spec.md:74` excluded bulk clear. That is a recorded scope decision, not a technical constraint.
- `clearMemberOverride` and the DELETE route stay in use (single-member modal `ProjectMembersManager.tsx:801`, test harness `admin_project_budget_utils.py:52`). The single-member modal keeps its own sequential loop (see Existing Implementations, Other touched code).
- UI test `ProjectMembersBulkActions.test.tsx:197-213` encodes the current sequential behaviour.

---

## 7. Summary for Complexity Assessment

The change spans two repos. In the UI, the touched code is the bulk submit handler in `ProjectMembersBulkActions.tsx` (removal loop at 264-273), the store method and types for the bulk endpoint, and one existing test that asserts the sequential loop. The modal already produces removal updates only for `fixed` members, and the handler already aggregates per-user failures from bulk results, so the reporting UI exists. In the backend, the touched code is the bulk route (`project_budget_router.py:292-341`), the `BulkMemberOverride*` models, the `BulkMemberOverrideRunner` (check / write / recheck / one rebalance per budget / audit), and `clear_member_override` (1834-1922), whose per-member steps are not yet in the runner.

The novelty is moderate. The batching pattern, the per-item result contract and the test harnesses all exist from EPMCDME-16071. Clear differs from set in what it writes: shared child budget upsert, enforcement-dependent amounts, override child detach, and a provider delete plus a member sync per member. It also emits a different event. The provider exposes no batch delete. The design choice between an item flag and a separate endpoint rests on these facts: required amount fields pinned by schema tests, a UI type that extends the amount payload, a runner whose check phase simulates FIXED amounts, and an exact-text OpenAPI baseline that changes either way. `correlation_id` from EPMCDME-17522 does not exist on this branch.

Test coverage is good around the existing pieces: runner, router, schema and clear lifecycle/activity on the backend; bulk actions, modal and store on the UI. Nothing covers batch clearing or timing. Key risks: per-item provider calls keeping latency linear, whole-request aborts on write-phase errors (AC5), mixed set/clear semantics within one budget, and the OpenAPI baseline regeneration (an enterprise-marked guard).

---

## 8. External References

None named by the task as an external source of truth. The backend worktree is a named repository and was researched directly. `EPMCDME-17522` was looked up in backend history and code and not found (see Section 2, Task Statements).

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- **Error handling: never raises.** HTTP 404 (`_is_not_found_error`, line 86, checks `exc.response.status_code == 404`) → debug log `reason=already_absent`. Any other exception → warning `override_budget_delete_failed`, swallowed. `LiteLLMAPIClient.post` calls `raise_for_status()` (`codemie-enterprise/src/codemie_enterprise/litellm/client.py:147`), so HTTP errors reach this handler.
- Otherwise `run_member_sync_call(service.sync_project_member_budget_assignment, ...)` (line 1388) on the single-member executor (`LITELLM_PROJECT_MEMBER_SINGLE_SYNC_WORKERS`, default 8, `src/codemie/configs/config.py:976`). Exceptions from the enterprise call **propagate** (no try/except here).
- Enterprise side (`codemie-enterprise/src/codemie_enterprise/litellm/service.py:624`): with `effective_budget_id`, does `get_budget_info` (1 HTTP), `ensure_project_member_budget` (create/update budget), then `assign_project_member_budget` (customer reassignment) — about 3 LiteLLM calls per member; returns None if the budget could not be ensured.
- Otherwise one strict lookup `service.get_budget_info_map_strict(budget_ids=unique_ids)` (enterprise `service.py:172`, single `POST /budget/info`); on failure → warning, fallback to `_run_ordered`.
- Uses the batch executor (`LITELLM_PROJECT_MEMBER_SYNC_WORKERS`, default 8, `config.py:972`; `src/codemie/enterprise/litellm/project_member_sync_executor.py:64`).
- **Error handling: never raises per item.** Outcome type is `MemberSyncOutcome = BudgetProviderMemberState | Exception` (`provider.py:83`); exceptions are stored as that item's outcome.
- Single integration boundary: core code calls the adapter only through `get_active_provider()` (`provider_registry.py:59`); registration at `src/codemie/rest_api/main.py:373-376` (`LiteLLMBudgetEnforcementProvider(litellm_service)`), only when enterprise LiteLLM is available.
- Delete of override/child budgets is best-effort: logged, never raised (adapter line 1549-1559). Callers wrap it in try/except anyway (`project_budget_service.py:1980-1987`).
- Batch sync returns per-item outcomes rather than raising; the caller `_resync_member_allocations` additionally maps a whole-call exception to `[exc] * len(prepared)` (`project_budget_service.py:1396-1399`).
- Pinned version: codemie pins `codemie-enterprise = 2.3.50` (`pyproject.toml:57`, `poetry.lock:1718-1719`), installed as `repos/codemie/.venv/Lib/site-packages/codemie_enterprise-2.3.50.dist-info`. The local `repos/codemie-enterprise` checkout (`main`, `3312df9`) declares `2.3.49` in its `pyproject.toml`, but its `litellm/service.py` and `litellm/client.py` are byte-identical to the installed 2.3.50 copies.
- `delete_override_budget`: `project_budget_service.py:1877` (clear override, no try/except around it, relies on adapter swallowing), `:1981` (project budget delete, wrapped).
- `sync_member_allocation`: `project_budget_service.py:556` (`_sync_member_allocation`), `:1675`; `budget_service.py:1819`; `enterprise/litellm/project_member_runtime_sync.py:261, 359`.
- `sync_member_allocations`: `project_budget_service.py:650`, `:1397` (`_resync_member_allocations`, used by `rebalance_project_budget` at `:1593` and update at `:1543`).
- `delete_member_allocation`: `project_budget_service.py:1935`; `service/project/project_assignment_service.py:232`.
- Module constant `PROJECT_KEY_ALIAS_PREFIX`: imported by `project_budget_service.py:33`; mirrored in `settings_transfer_service.py:46`.
