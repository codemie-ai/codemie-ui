STATUS: DONE
commit: 2330dc6
repo: BE
test_command: cd <BE> && PYTHONPATH=src /c/Users/KostiantynPshenychny/Documents/epm-cdme/repos/codemie/.venv/Scripts/python.exe -m pytest tests/codemie/service/budget/test_project_budget_service_bulk_clear.py tests/codemie/service/budget/test_project_budget_service_lifecycle.py tests/codemie/service/budget/test_budget_service_activity.py tests/codemie/rest_api/routers/test_project_budget_router_additional.py tests/codemie/service/budget/test_project_budget_service_bulk_override.py -q
changed: src/codemie/service/budget/project_budget_service.py, tests/codemie/service/budget/test_project_budget_service_bulk_clear.py

## Files
- src/codemie/service/budget/project_budget_service.py — adds SharedChildForClear/ClearedOverride, write/record clear steps, sync_failures collector
- tests/codemie/service/budget/test_project_budget_service_bulk_clear.py — covers sync-failure collection and the DB-only clear write step

## Renames
- none (clear_member_override keeps its signature; call sites unchanged)

## Reused
- _resolve_shared_child_budget_amounts, _ensure_shared_child_budget, shared_project_budget_amounts — project_budget_service.py / budget_models.py — same shared-child rule the single clear already used
- _log_resync_member_failure + _mark_member_sync_failed — project_budget_service.py — wrapped in new _fail_resync_member so all three failure sites record the same way

## Tests
- RED: 4 failed, 1 passed (TypeError unexpected kwarg sync_failures; no attribute SharedChildForClear / _write_cleared_override); the no-collector guard passed as expected
- GREEN: brief's set 97 passed; whole tests/codemie/service/budget plus router-additional 512 passed; ruff check and format clean

## Standards applied
- Test-first, RED then GREEN — superpowers:test-driven-development
- Surgical change, existing clear tests unedited — AGENTS.md Behavioral Defaults / implementer-context
- No new comments beyond short docstrings — implementer-context comments rule

## Concerns
- Added two private helpers not in the interface block: _shared_child_for_clear (builds SharedChildForClear when shared is None) and _fail_resync_member (log + mark FAILED + record). Interface names and signatures are exactly as declared.
- sync_failures is recorded at all three _mark_member_sync_failed sites in the resync path (prepare exception, batched outcome exception, persist exception), since each leaves the member FAILED.
- In clear_member_override, get_active_provider() and delete_override_budget now run after the DB routing write (same uncommitted transaction, as the brief anticipated).
