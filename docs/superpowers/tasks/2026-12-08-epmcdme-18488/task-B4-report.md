STATUS: DONE_WITH_CONCERNS
commit: b43e19e
repo: BE
test_command: cd C:/Users/KostiantynPshenychny/Documents/epm-cdme/worktrees/codemie-EPMCDME-18488 && PYTHONPATH=src /c/Users/KostiantynPshenychny/Documents/epm-cdme/repos/codemie/.venv/Scripts/python.exe -m pytest tests/codemie/rest_api/routers/test_project_budget_router.py tests/codemie/rest_api/routers/test_project_budget_router_schema.py tests/codemie/rest_api/router_guards/test_openapi_snapshot.py -q  (on Windows needs the shims in Concerns)
changed: src/codemie/rest_api/routers/project_budget_router.py, tests/codemie/rest_api/router_guards/baselines/openapi.json, tests/codemie/rest_api/routers/test_project_budget_router.py, tests/codemie/rest_api/routers/test_project_budget_router_schema.py

## Files
- src/codemie/rest_api/routers/project_budget_router.py — shared _run_bulk_member_items helper; new bulk DELETE handler after the POST.
- tests/codemie/rest_api/router_guards/baselines/openapi.json — adds DELETE operation and the two clear schemas.
- tests/codemie/rest_api/routers/test_project_budget_router.py — four added bulk clear tests (403, per-item 404, order, HTTP DELETE).
- tests/codemie/rest_api/routers/test_project_budget_router_schema.py — three added clear request validation tests.

## Renames
- none

## Reused
- B3 models and ProjectBudgetService.bulk_clear_member_overrides — project_budget.py / project_budget_service.py — consumed as-is.
- Existing bulk test helpers (_bulk_ok, _bulk_failed, _bulk_project_lookup, _bulk_budget_lookup) — router test file — same fixtures as POST tests.

## Tests
- RED: the interrupted implementer's Step 1 tests (checked, complete, additions only) failed at collection: cannot import bulk_clear_member_overrides.
- GREEN: both router test files 119 passed; router_guards/test_openapi_snapshot.py 1 passed; ruff check and format clean.

## Standards applied
- Baselines regenerated via the module command, never hand-edited — brief Step 4.
- No new comments; POST handler behaviour unchanged, its tests untouched — shared context.

## Concerns
- route_precedence.json did not change: regeneration produced no new overlapping-pair entry for the DELETE route, so it is not in the commit. The openapi.json diff is exactly the DELETE operation plus BulkMemberOverrideClearItem and BulkMemberOverrideClearRequest, nothing else.
- This Windows host cannot import the app or run the guard probe as-is (os.register_at_fork and fcntl missing, probe subprocess env lacks SYSTEMROOT/USERNAME). I ran everything through throwaway shims outside the repo (.tmp/EPMCDME-18488/runpt.py, runmod.py, shim/sitecustomize.py); no repo file was changed for this. Under that runner, router_guards/test_baseline.py::test_matching_live_object_passes fails because the test writes its temp baseline with write_text (CRLF on Windows); it is unrelated to this change. Linux CI should be unaffected.
