# EPMCDME-18488: Batch "Use project allocation" in the bulk Budget Override flow

## Why

Choosing *Use project allocation* for many selected members takes 1–2 minutes. The UI sends one DELETE per fixed member, one after another (`codemie-ui` `ProjectMembersBulkActions.tsx:264-273`). Each backend clear makes two provider calls and then rebalances the whole budget (`codemie` `project_budget_service.py:1874-1899`). Setting overrides was already batched in EPMCDME-16071 (`POST /v1/admin/project-budgets/member-overrides/bulk`). Clearing them was left out.

## What

**Backend (`codemie`)**: new handler `DELETE /v1/admin/project-budgets/member-overrides/bulk`, on the same path as the existing POST. Request and response:

```
DELETE body:  BulkMemberOverrideClearRequest { "items": [ BulkMemberOverrideClearItem { "budget_id": str, "user_id": str } ] }   # 1..1000 items
200 response: same shape as the bulk POST: { "results": [BulkMemberOverrideResult], "budgets": [ProjectBudgetResponse] }
```

This is the first DELETE route with a request body in the backend. FastAPI accepts a body on DELETE, nginx forwards it, and the UI helper `api.delete(url, body, options)` sends one.

It behaves like the bulk POST (`project_budget_router.py:292-341`, `bulk_member_override.py:59-258`):
- permission is checked once per distinct budget;
- an unknown budget, or a user who is not a member, becomes a per-member `failed` 404 result, and the other members are still processed;
- one commit;
- results come back in input order, and `budgets` holds the reloaded budgets that had at least one `ok` item.

The per-budget permission screening, unknown-budget 404s, input ordering and budget reload (`project_budget_router.py:300-341`) move into one private router helper. The POST and DELETE handlers both call it, so the permission rule has one home.

**Shared clear steps.** Two steps are extracted from `clear_member_override` (`project_budget_service.py:1834-1922`):
- a database-only write: lines 1842-1886, without the provider calls at 1877 and 1887;
- the event-and-log step: lines 1900-1921.

The single clear calls both steps around its unchanged provider calls and rebalance, so its behaviour, route and tests stay the same.

The clear run is a sibling runner class, `BulkMemberOverrideClearRunner`, in `bulk_member_override.py`. It shares two things with `BulkMemberOverrideRunner`:
- the group, load and membership screening (117-131), moved to a module function;
- `_failed_result`, retyped to accept anything that has `budget_id` and `user_id`.

Each run:
1. For each item, the shared database-only write: clear the override (equal mode, reason removed), detach the override child budget, and route the member to the shared child budget. The shared child budget is upserted once per budget, with the single clear's amount rules (enforcement setting, `shared_project_budget_amounts`).
2. One `rebalance_project_budget` per touched budget. This also sends the one batched provider sync for each budget (`project_budget_service.py:1397`). There is no per-member `sync_member_allocation`. A member whose allocation ends the rebalance with `sync_status` FAILED (`project_budget_service.py:1318-1321, 1396-1399`) gets a `failed` result: code 502, with the provider's message.
3. After every rebalance has succeeded, delete the LiteLLM override budgets of the `ok` members only. At most `LITELLM_PROJECT_MEMBER_SYNC_WORKERS` deletes run at once, through a slot helper beside `provision_limiter.py` that is separate from the provisioning slots. The deletes run inside the service call, before the router's commit. If that commit then fails, the members stay FIXED in the database and the next rebalance recreates their override budgets (`project_budget_service.py:1297-1308`). `delete_override_budget` is best-effort and never raises (`budget_provider_adapter.py:1529-1559`), so a failed delete does not fail a member.
4. The shared event-and-log step runs for every member whose database write committed, including those reported 502.

A repeated `(budget_id, user_id)` pair in one request is processed in order: the first is applied, and the second is reported `ok` with no further write or event.

**Set path.** `_write_override` and `_record_override` in the bulk set runner (`bulk_member_override.py:154-231`) are copies of the single set (`project_budget_service.py:1765-1822`). They become shared steps the same way, but only where the plan confirms the two copies are the same code today. Where they differ, they stay apart.

**UI (`codemie-ui`)**:
- Add a new store method `bulkClearMemberOverrides(items)` to `src/store/projectBudgets.ts`. It is modelled on `bulkOverrideMemberAllocations` (262-281): it never shows a toast and rethrows errors. It calls `api.delete(url, { items }, { skipErrorHandling: true })`, with the options as the **third** argument.
  - It sends items in chunks of at most 1000, one after another, and merges the results and budgets.
  - The path `v1/admin/project-budgets/member-overrides/bulk` lives in one constant that both bulk methods use.
- Add `BulkMemberOverrideClearItem` (`{ budget_id, user_id }`) to `src/types/entity/projectBudget.ts`, with the same name as on the backend. `BulkMemberOverrideItem` stays unchanged.
- In `ProjectMembersBulkActions.tsx`, build the removal list as `BulkMemberOverrideClearItem[]` and send it in one `bulkClearMemberOverrides` call. Remove the sequential loop and the comment at 264-265.
  - The set and clear calls run in parallel when their budget ids do not overlap. Otherwise the clear runs first, then the set.
  - Failed results and a rejected call go into the same `failedUserIds` set.
  - The existing toasts and the `finishBudgetAction` refresh stay as they are.

## Acceptance criteria

1. *Use project allocation* sends no request per member. The clears in one save go in one bulk DELETE call for every 1000 clears.
2. Clearing members finishes in under 10 s under these test conditions:
   - the enterprise LiteLLM provider is active and member spend limits are enforced;
   - the project is seeded with at least 40 fixed members;
   - one save clears all three categories.

   The time of one rebalance is recorded from the same run.
3. The backend runs one rebalance per touched budget and makes no per-member provider sync, whatever the number of members. Override-budget deletes run concurrently, up to the `LITELLM_PROJECT_MEMBER_SYNC_WORKERS` cap.
4. Every selected fixed member ends in equal mode, routed to the shared child budget, and the members table shows the refreshed allocations.
5. A failed member comes back as a `failed` result with `code` and `message`, the other members are applied, and the toast names the failed users. This includes a provider sync that ends FAILED during the rebalance: that member gets 502, and their override budget is not deleted.
6. The modal stays in its busy state during the call and shows a completion toast when it ends.
7. Only maintainers and admins of the project can run it. The UI hides the action from anyone else (`ProjectMembersBulkActions.tsx:92,204`), and the API rejects them (`project_budget_router.py:209-221`).
8. The bulk POST contract, its schema tests and the `BulkMemberOverrideItem` UI type are unchanged.
9. The single clear and the bulk set behave as before, and their existing tests pass unchanged.

## Non-goals

- Changing the contract of the single-member `DELETE /{budget_id}/members/{user_id}/override` route, removing it, or changing the UI's `clearMemberOverride`.
- Changing the single-member modal's per-category loop (`ProjectMembersManager.tsx:794-823`).
- Adding a batch delete to the provider protocol or to the LiteLLM adapter.
- Linking one request's per-member events with `correlation_id` (EPMCDME-17522 is not on this branch).
- Per-member progress display.
- A UI fallback to per-member DELETEs when the bulk DELETE is missing.
- Fixing the existing `api.delete` calls in `projectBudgets.ts` (around lines 181, 288 and 429) that pass `{ skipErrorHandling: true }` as the body instead of as options. This is a known existing issue, mentioned here only.

## Decisions

- A separate DELETE handler on `/member-overrides/bulk`, rather than a clear flag on the bulk POST items. This decides how clears reach the backend. — user
- A JSON body `{ items: [{ budget_id, user_id }] }` with 1..1000 items, rather than query parameters. This decides the request shape. — user
- Responses use the bulk POST's result and budgets shape, rather than a new response model. — user
- The single and bulk clear share a database-write step and an event-and-log step extracted from `clear_member_override`, rather than the bulk runner keeping its own copy. — user, answers AR-1
- The bulk set and single set share their write and audit steps where the code is the same today, rather than staying as two copies.
- One router helper does permission screening and the budget reload for both bulk handlers, rather than each handler having its own copy.
- The clear runner is a sibling class sharing the screening function, rather than a mode flag on `BulkMemberOverrideRunner`.
- Members are synced to the provider by the one batched rebalance sync, rather than one `sync_member_allocation` per member.
- A member whose rebalance sync ends FAILED is reported `failed` (502) and keeps their override budget, rather than being reported `ok`.
- LiteLLM override budgets are deleted after all rebalances, rather than one by one before re-routing.
- At most `LITELLM_PROJECT_MEMBER_SYNC_WORKERS` deletes run at once, through a slot helper beside `provision_limiter.py`, rather than an unnamed cap or an ad-hoc semaphore.
- The deletes run before the commit, with the next rebalance repairing a failed commit, rather than after the commit.
- The existing single provider delete is reused, rather than adding a batch delete to the provider protocol.
- A clear for a member already on project allocation is reported `ok`, rather than `failed`.
- A repeated pair in one request is processed in order, with the second reported `ok` and no write, rather than the whole request being rejected.
- A missing member or budget gets a per-member 404 and the rest are processed, mirroring the bulk POST.
- Permission follows the bulk POST (maintainer or project admin, per budget), rather than admins only.
- The UI store sends clears in sequential chunks of 1000, rather than letting a larger save fail as a whole.
- The UI sends the set and clear calls in parallel only when their budgets do not overlap, rather than always in parallel. Otherwise it clears first, then sets.
- Clear types use the same names in both repos, and the bulk URL is one store constant, rather than per-call names and literals.
- Feedback stays as the busy state plus completion toasts, rather than a progress indicator.
- After the save, the UI refreshes with `onBudgetsChanged`, rather than reading `budgets` from the response.
- AC2 is verified by a timing run under the named conditions, and AC3 by unit tests asserting one rebalance per budget and the delete cap, rather than by an automated timing test.

## Risks and assumptions

- The time grows with project size and the number of categories cleared, not with the number of selected members. One rebalance re-syncs every active member of its budget, and the rebalances of several budgets run one after another.
- The cost of one rebalance at the reporter's project size has not been measured. That project's size, which sets the AC2 test data, is unknown. The ticket's 3–5 s per member is unverified.
- A rebalance error still fails the whole request, as it does for the bulk POST. LiteLLM can then be ahead of the rolled-back database for budgets synced earlier. No override budgets are deleted in that case.
- A member reported 502 is equal in the database, but their LiteLLM override budget is left in place. A retry does not delete it, because the override is already detached. Their routing heals at their next runtime request.
- What LiteLLM enforces for a customer whose budget was deleted has not been checked.
- The backend must deploy before the UI. The OpenAPI and `route_precedence.json` baselines must be regenerated by hand (`regenerate_baselines`), and the guard that checks them runs only in enterprise test runs.
