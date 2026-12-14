STATUS: DONE_WITH_CONCERNS
commit: 17bd790
repo: BE
test_command: cd C:/Users/KostiantynPshenychny/Documents/epm-cdme/worktrees/codemie-EPMCDME-18488 && PYTHONPATH=src /c/Users/KostiantynPshenychny/Documents/epm-cdme/repos/codemie/.venv/Scripts/python.exe -m pytest tests/codemie/service/budget/test_project_budget_service_bulk_clear.py tests/codemie/service/budget/test_project_budget_service_bulk_override.py -q
changed: src/codemie/rest_api/models/project_budget.py, src/codemie/service/budget/bulk_member_override.py, src/codemie/service/budget/project_budget_service.py, tests/codemie/service/budget/test_project_budget_service_bulk_clear.py

## Files
- src/codemie/rest_api/models/project_budget.py — adds BulkMemberOverrideClearItem and BulkMemberOverrideClearRequest (1..1000 items).
- src/codemie/service/budget/bulk_member_override.py — shared screen_budget_items, ScreenedBudget, MemberItem protocol, BulkMemberOverrideClearRunner.
- src/codemie/service/budget/project_budget_service.py — adds bulk_clear_member_overrides delegating to the clear runner.
- tests/codemie/service/budget/test_project_budget_service_bulk_clear.py — 8 clear-runner tests added after B1's tests, B1 untouched.

## Renames
- BulkMemberOverrideRunner._screen_items → folded into module function screen_budget_items — only call site (check) updated.
- _failed_result(item: BulkMemberOverrideItem) → _failed_result(item: MemberItem) — signature retyped, call sites unchanged.

## Reused
- _write_cleared_override / _record_cleared_override — project_budget_service.py (B1) — DB-only write and event/log step for each clear.
- rebalance_project_budget(sync_failures=) — project_budget_service.py (B1) — one batched sync per budget; reports which members failed.
- run_override_delete_in_slot — override_delete_limiter.py (B2) — caps concurrent provider override deletes.
- get_active_provider — provider_registry.py — same factory the single clear uses; imported into the runner module.

## Tests
- RED: first run had an ImportError (clear models missing); after adding the models, 8 runner tests failed because bulk_clear_member_overrides and the runner did not exist; B1's 5 still passed.
- GREEN: bulk_clear + bulk_override files 28 passed (EXIT=0); tests/codemie/service/budget plus router schema tests 533 passed; ruff check and format clean; pre-commit passed on commit.

## Standards applied
- Set path still screens 400 before 404; bulk_override tests pass unedited — brief / shared context AC8-AC9.
- No new comments beyond short docstrings; ruff lint/format clean — implementer context comment rule, BE quality gates.
- One commit with ticket subject and the required trailer; staged files named one by one — implementer context.

## Concerns
- If _write_cleared_override raises after screening (a member removed concurrently), the whole request fails. The bulk set runner behaves the same way.
- A repeated pair is reported ok as soon as it is seen (per the brief), so a duplicate of a member who later gets 502 still says ok.
- The commit message file commit-msg-B3.local.txt was left in TASK_DIR (untracked, .local).
