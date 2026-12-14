# EPMCDME-18488 Bulk clear of member overrides Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Use project allocation" clears every selected member through one bulk DELETE per 1000 clears, with one rebalance per budget and no per-member provider sync.

**Architecture:** The backend adds `DELETE /v1/admin/project-budgets/member-overrides/bulk`, handled by a sibling `BulkMemberOverrideClearRunner` that reuses two steps extracted from `clear_member_override`. The UI store gains `bulkClearMemberOverrides`, and the bulk actions handler drops its sequential DELETE loop.

**Tech Stack:** FastAPI, Pydantic, SQLAlchemy async, pytest (backend `codemie`); React, Valtio, Vitest (UI `codemie-ui`).

**Spec:** `C:/Users/KostiantynPshenychny/Documents/epm-cdme/worktrees/codemie-ui-EPMCDME-18488/docs/superpowers/tasks/2026-12-08-epmcdme-18488/spec.md`

## Setup and conventions

- `BE` = `C:/Users/KostiantynPshenychny/Documents/epm-cdme/worktrees/codemie-EPMCDME-18488`, `UI` = `C:/Users/KostiantynPshenychny/Documents/epm-cdme/worktrees/codemie-ui-EPMCDME-18488`. Do the backend tasks (B1-B4) first.
- Backend commands: the worktree has no venv, so use the main checkout's. Run from `BE`: `PYTHONPATH=src /c/Users/KostiantynPshenychny/Documents/epm-cdme/repos/codemie/.venv/Scripts/python.exe -m pytest <files> -q`. `PYTHONPATH=src` is required. That venv's `codemie.pth` points at `repos/codemie/src`, and pytest.ini's `pythonpath = src` does not cover `python -m` module runs such as the baseline regeneration.
- UI commands: run `npm ci` once in `UI` (there is no `node_modules`; this installs exactly what the lock file pins). Then run `npx vitest run <files>` from `UI`.
- Commit per task using each repo's existing convention: `EPMCDME-18488: <summary>`.

## Global Constraints

- Bulk DELETE body: `{ "items": [{ "budget_id": str, "user_id": str }] }`, 1..1000 items. The response has the bulk POST's shape (`BulkMemberOverrideResponse`).
- The override-delete cap is `LITELLM_PROJECT_MEMBER_SYNC_WORKERS` (config.py:972, default 8). Its slots are separate from the provisioning slots.
- A member whose rebalance sync ends FAILED gets `failed`, code 502, the provider's message, and keeps their override budget.
- Unchanged (AC8, AC9): the bulk POST contract and its schema tests, the UI `BulkMemberOverrideItem` type, and the single clear and bulk set behaviour. Their existing tests pass **without edits**.
- Negative constraints (spec Non-goals plus "rather than" decisions), and what honors each:
  - Single DELETE route and `clearMemberOverride`: unchanged. B1 keeps the route and its contract.
  - `ProjectMembersManager.tsx`: no task touches it.
  - Provider protocol and adapter: no task edits them. B3 reuses `delete_override_budget`.
  - `correlation_id`, per-member progress, a UI fallback to per-member DELETEs: none added.
  - The existing `api.delete` calls at `projectBudgets.ts` ~181/288/429: left as they are.
  - No per-member `sync_member_allocation`: B3 asserts it is never called.
  - The UI keeps refreshing through `onBudgetsChanged` (U2).
- **Set-path sharing (spec "Set path"): kept apart, by decision.** The copies match: `bulk_member_override.py:144-184,196-231` vs `project_budget_service.py:1765-1793,1797-1822`. The only difference is that the single set checks the second `None` after its rebalance. Sharing still breaks AC9: the bulk-set harness patches `project_member_budget_assignment_repository`, `activity_event_repository.async_insert` and `logger` on the runner module (`tests/codemie/service/budget/test_project_budget_service_bulk_override.py:289-292`). Moving the steps into the service would bypass those patches and force edits to tests that must stay unchanged.

## Review Focus

1. A cleared member whose batched rebalance sync fails: 502 result, no override delete, event still recorded. Covered in B3.
2. A save with more than 1000 clears: sent in sequential chunks, results merged in order. Covered in U1.
3. The same budget in both the set and the clear lists: clear finishes before set starts. Covered in U2.
4. A repeated `(budget_id, user_id)` pair: second reported `ok` with no write and no event. Covered in B3.
5. A member already on project allocation (no override budget): `ok`, no provider delete. Covered in B3.

---

### Task B1 (backend): Extract shared clear steps; collect rebalance sync failures

**Files:**
- Modify: `BE/src/codemie/service/budget/project_budget_service.py:1834-1922` (`clear_member_override`), `:1584-1600` (`rebalance_project_budget`), `:1350-1441` (`_resync_member_allocations`, `_persist_resync_outcomes`), and the `except` path in `_prepare_resync_member` (`:1318-1321`).
- Test: Create `BE/tests/codemie/service/budget/test_project_budget_service_bulk_clear.py`.

**Interfaces (produces):**
```python
@dataclass(frozen=True)
class SharedChildForClear:
    budget: Budget; assignment: ProjectBudgetAssignment | None
    shared_budget: Budget; correct_max: float; correct_soft: float

@dataclass(frozen=True)
class ClearedOverride:
    allocation: ProjectMemberBudgetAssignment
    shared: SharedChildForClear
    previous_override_budget_id: str | None

async def _write_cleared_override(self, session, *, budget_id: str, user_id: str, actor_id: str,
                                  shared: SharedChildForClear | None = None) -> ClearedOverride
async def _record_cleared_override(self, session, *, budget_id: str, user_id: str,
                                   shared: SharedChildForClear, actor: User) -> None
async def rebalance_project_budget(self, session, budget_id, actor, *,
                                   sync_failures: dict[str, str] | None = None) -> Budget
```

**Test-first: yes.** First failing test: `rebalance_project_budget(..., sync_failures=collector)` puts `{user_id: str(exc)}` in `collector` for a member whose batched sync outcome is an exception.

- [ ] **Step 1:** In the new test file, write the failing tests:
  - `test_rebalance_collects_sync_failures`: the provider's `sync_member_allocations` returns an `Exception("boom")` for `u-b`. Assert `collector == {"u-b": "boom"}`.
  - `test_rebalance_without_collector_unchanged`: the same setup with no kwarg, no error.
  - `test_write_cleared_override_reuses_shared`: with `shared=` passed, `get_project_budget` and `_ensure_shared_child_budget` are not awaited.
  - `test_write_cleared_override_makes_no_provider_call`: `get_active_provider` is not called.
- [ ] **Step 2:** Run them. They fail because `sync_failures` and `_write_cleared_override` do not exist.
- [ ] **Step 3: Implement.**
  - `_write_cleared_override` holds lines 1842-1886 minus the provider delete at 1877. When `shared is None`, it builds the `SharedChildForClear` with lines 1852-1873. It keeps the 1847-1851 404 distinction.
  - `_record_cleared_override` holds lines 1900-1921 verbatim.
  - `clear_member_override` becomes: write step, then `provider.delete_override_budget` when `previous_override_budget_id` is set, then the unchanged sync / persist / rebalance (1887-1899), then the record step. The delete moving after the DB routing write has no visible effect: both happen in one uncommitted transaction, and tests assert only `assert_awaited_once_with` (lifecycle :765).
  - Thread `sync_failures` from `rebalance_project_budget` through `_resync_member_allocations` into both places that call `_mark_member_sync_failed`. Each records `sync_failures[alloc.user_id] = str(exc) or "Provider sync failed"` when the collector is not `None`.
- [ ] **Step 4:** Run the new file plus the unchanged `test_project_budget_service_lifecycle.py`, `test_budget_service_activity.py`, `tests/codemie/rest_api/routers/test_project_budget_router_additional.py` and `test_project_budget_service_bulk_override.py`. All pass.

### Task B2 (backend): Override-delete slot helper

**Files:**
- Create: `BE/src/codemie/service/budget/override_delete_limiter.py`
- Test: Create `BE/tests/codemie/service/budget/test_override_delete_limiter.py`

**Interfaces (produces):** `async def run_override_delete_in_slot(call: Coroutine[Any, Any, None]) -> None`

**Test-first: yes.** Failing test: with `LITELLM_PROJECT_MEMBER_SYNC_WORKERS` patched to 2, five gated calls never run more than 2 at once, and all five complete.

- [ ] **Step 1:** Write `test_caps_concurrency_at_sync_workers` and `test_slot_released_after_failure` (a raising call frees its slot, and the next call runs).
- [ ] **Step 2:** Run them. They fail on import.
- [ ] **Step 3:** Mirror `provision_limiter.py:30-59`: a per-loop `WeakKeyDictionary` of semaphores, kept separate from `_provision_semaphores`, and a slot held until the call finishes (`ensure_future` + done-callback release + `shield`). Size the semaphore from the same `config` object `enterprise/litellm/project_member_sync_executor.py:68` reads, when the semaphore is created.
- [ ] **Step 4:** Run the file. It passes.

### Task B3 (backend): Clear models, shared screening, clear runner, service method

**Files:**
- Modify: `BE/src/codemie/rest_api/models/project_budget.py:115-125` (add the models after `BulkMemberOverrideRequest`).
- Modify: `BE/src/codemie/service/budget/bulk_member_override.py:49-142`.
- Modify: `BE/src/codemie/service/budget/project_budget_service.py:1825-1832` (add the service method beside the bulk set method).
- Test: `BE/tests/codemie/service/budget/test_project_budget_service_bulk_clear.py` (from B1).

**Interfaces:**
- Consumes: B1 `_write_cleared_override`, `_record_cleared_override`, `rebalance_project_budget(..., sync_failures=)`; B2 `run_override_delete_in_slot`.
- Produces:
  - `BulkMemberOverrideClearItem(budget_id: str, user_id: str)` and `BulkMemberOverrideClearRequest(items: list[BulkMemberOverrideClearItem] = Field(min_length=1, max_length=1000))`.
  - `ProjectBudgetService.bulk_clear_member_overrides(session, items: list[tuple[int, BulkMemberOverrideClearItem]], actor) -> dict[int, BulkMemberOverrideResult]`, which delegates to `BulkMemberOverrideClearRunner(self).run(...)`.

**Test-first: yes.** First failing test: three fixed members in two budgets give exactly one `rebalance_project_budget` per budget and zero `provider.sync_member_allocation` calls.

- [ ] **Step 1:** Write the failing runner tests. Build a harness on the pattern of `_bulk_harness` (`test_project_budget_service_bulk_override.py:249-306`), patching `_write_cleared_override`, `_record_cleared_override` and `rebalance_project_budget` on the service, plus the provider factory. Tests:
  - `test_one_rebalance_per_budget_no_member_sync`
  - `test_unknown_budget_items_fail_404_others_ok`
  - `test_non_member_fails_404`
  - `test_sync_failed_member_gets_502_and_keeps_override_budget`: the rebalance fake fills `sync_failures={"u-b": "boom"}`. Expect the result `failed`, 502, `"boom"`; `delete_override_budget` not awaited for `u-b`'s override; `_record_cleared_override` still awaited for `u-b`.
  - `test_deletes_only_ok_members_with_override_budget`: an equal member with `previous_override_budget_id=None` gets `ok` and no delete.
  - `test_duplicate_pair_second_ok_without_write_or_event`
  - `test_deletes_run_after_all_rebalances`: check the call order.
  - `test_results_keyed_by_input_index`
- [ ] **Step 2:** Run them. They fail because the runner does not exist.
- [ ] **Step 3: Implement.**
  - Retype `_failed_result` to take a `Protocol` with `budget_id` and `user_id`.
  - Move lines 117-131 into `async def screen_budget_items(service, session, items, failed, validate_item: Callable[[Any], str | None] | None = None) -> list[ScreenedBudget]`. It groups items by budget, loads each budget (load errors become per-item `exc.code`), runs `validate_item` (failure: 400), then checks membership (failure: 404). `ScreenedBudget` is a NamedTuple of `budget_id, budget, assignment, allocations, passing`. `BulkMemberOverrideRunner.check` calls it with an amount validator that wraps `_validate_member_amounts`, so the set path keeps 400 before 404.
  - `BulkMemberOverrideClearRunner.run`:
    1. Screen with no validator. The second and later copies of a pair get `ok` at once.
    2. Per item, call `_write_cleared_override`. The first item of each budget passes `shared=None`; later items pass that budget's `shared`. Then flush.
    3. Rebalance each budget with its own `sync_failures` dict. Failed members get `failed` 502.
    4. Delete every `ok` member's `previous_override_budget_id` with `asyncio.gather` over `run_override_delete_in_slot(provider.delete_override_budget(override_budget_id=...))`, using `provider = get_active_provider()`.
    5. Call `_record_cleared_override` for every written member, and mark the rest `ok`.
  - No recheck phase: removing FIXED members cannot raise the fixed sum.
- [ ] **Step 4:** Run the new file and `test_project_budget_service_bulk_override.py` (unchanged). Both pass.

### Task B4 (backend): Shared router helper, DELETE handler, baselines

**Files:**
- Modify: `BE/src/codemie/rest_api/routers/project_budget_router.py:292-341`
- Modify: `BE/tests/codemie/rest_api/router_guards/baselines/openapi.json` and `route_precedence.json` (regenerated, not hand-edited).
- Test: `BE/tests/codemie/rest_api/routers/test_project_budget_router.py` (add after :1369) and `BE/tests/codemie/rest_api/routers/test_project_budget_router_schema.py` (add after :125).

**Interfaces:**
- Consumes: B3 models and `bulk_clear_member_overrides`.
- Produces: `DELETE /v1/admin/project-budgets/member-overrides/bulk`, with body `BulkMemberOverrideClearRequest` and response `BulkMemberOverrideResponse`.

**Test-first: yes.** First failing test: calling the new `bulk_clear_member_overrides` handler as `project_admin_user` of another project raises 403.

- [ ] **Step 1:** Write the failing tests, calling handlers directly with `maintainer_user()` / `project_admin_user([...])` like the existing bulk tests:
  - `test_bulk_clear_forbidden_for_non_admin` (403 for the whole request)
  - `test_bulk_clear_unknown_budget_is_per_item_404`
  - `test_bulk_clear_results_in_input_order_and_budgets_only_with_ok`
  - one HTTP-client test that sends `DELETE` with a JSON body. Enable the budget-management feature as the existing HTTP bulk test at :1369 does.
  - Schema tests: `BulkMemberOverrideClearRequest` rejects 0 items, 1001 items and a missing `user_id`.
- [ ] **Step 2:** Run them. They fail because the handler does not exist.
- [ ] **Step 3: Implement.**
  - Extract lines 300-341 into `async def _run_bulk_member_items(user: User, items: Sequence[BulkMemberOverrideItem | BulkMemberOverrideClearItem], apply: Callable[[AsyncSession, list[tuple[int, Any]]], Awaitable[dict[int, BulkMemberOverrideResult]]]) -> BulkMemberOverrideResponse`. Only the service call at :327 becomes `apply(session, pending)`.
  - The POST handler calls the helper with `bulk_override_member_allocations`.
  - Add `@router.delete("/member-overrides/bulk", response_model=BulkMemberOverrideResponse)` immediately after the POST handler, before the `/{budget_id}` routes. It calls `_require_budgeting_enabled()`, then the helper with `bulk_clear_member_overrides`.
- [ ] **Step 4:** From `BE`, run `PYTHONPATH=src <venv python> -m tests.codemie.rest_api.router_guards.regenerate_baselines`. The diff should add only the new DELETE operation, the two clear schemas and its route-precedence entry.
- [ ] **Step 5:** Run both router test files (the existing POST tests unchanged) and `tests/codemie/rest_api/router_guards/test_openapi_snapshot.py`. All pass.

### Task U1 (UI): Clear item type, bulk URL constant, `bulkClearMemberOverrides`

**Files:**
- Modify: `UI/src/types/entity/projectBudget.ts:76-98` (add `BulkMemberOverrideClearItem { budget_id: string; user_id: string }`; `BulkMemberOverrideItem` unchanged).
- Modify: `UI/src/store/projectBudgets.ts:262-281`
- Test: `UI/src/store/__tests__/projectBudgets.bulkOverride.test.ts`

**Interfaces (produces):** `bulkClearMemberOverrides(items: BulkMemberOverrideClearItem[]): Promise<BulkMemberOverrideResponse>`, and the module constant `MEMBER_OVERRIDES_BULK_URL = 'v1/admin/project-budgets/member-overrides/bulk'`, which both bulk methods use.

**Test-first: yes.** First failing test: `api.delete` is called with `(MEMBER_OVERRIDES_BULK_URL, { items }, { skipErrorHandling: true })`.

- [ ] **Step 1:** Write the failing tests:
  - URL, body and options as the **third** argument.
  - 2500 items: three sequential calls of 1000/1000/500 (the second starts only after the first resolves); `results` concatenated in order; `budgets` keep the last entry per `budget_id`.
  - An empty list makes no request and returns `{ results: [], budgets: [] }`.
  - A rejected chunk rethrows, sends no later chunk and shows no toast.
- [ ] **Step 2:** Run them. They fail.
- [ ] **Step 3:** Implement on the pattern of `bulkOverrideMemberAllocations`: the same `loading`/`error` handling, the `parsedError` fallback with message `'Failed to clear member overrides'`, and a sequential `for` loop over 1000-item slices (`no-await-in-loop` disabled on that line). Switch `bulkOverrideMemberAllocations` to the constant.
- [ ] **Step 4:** Run the store test file. It passes.

### Task U2 (UI): One bulk clear call in the bulk actions handler

**Files:**
- Modify: `UI/src/pages/settings/administration/components/projectsManagement/ProjectMembersBulkActions.tsx:249-285`
- Test: `UI/src/pages/settings/administration/components/projectsManagement/__tests__/ProjectMembersBulkActions.test.tsx` (replace the test at :197-213; extend the modal mock at :56-69)

**Interfaces (consumes):** U1 `bulkClearMemberOverrides`, `BulkMemberOverrideClearItem`.

**Test-first: yes.** First failing test: a mixed submit calls `bulkClearMemberOverrides` once with `[{ budget_id, user_id }, ...]` and never calls `clearMemberOverride`. This replaces "clears removeOverride updates one by one and batches the rest".

- [ ] **Step 1:** Write the failing tests:
  - the replacement above;
  - a `failed` clear result names that user in the partial-failure toast;
  - a rejected clear call marks every removal user failed;
  - disjoint budgets: both calls start before either resolves (deferred promises);
  - a shared budget id: the set call starts only after the clear resolves. Add a `submit-shared-budget-updates` stand-in button to the modal mock.
- [ ] **Step 2:** Run them. They fail.
- [ ] **Step 3: Implement.**
  - Build `removals` as `BulkMemberOverrideClearItem[]`.
  - Delete the comment and loop at :264-273.
  - Wrap the clear call and the existing set call as two local async functions that add failed results, or every item of a rejected call, to `failedUserIds`.
  - Run them with `Promise.all` when no override's `budget_id` is in the removal budget set; otherwise clear first, then set.
  - The toasts and `finishBudgetAction` stay unchanged. No fallback to `clearMemberOverride`.
- [ ] **Step 4:** Run this test file and `BulkBudgetOverrideModal.test.tsx`. Both pass.
