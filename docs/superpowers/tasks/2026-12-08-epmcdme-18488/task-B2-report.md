STATUS: DONE
commit: 6d6978f
repo: BE
test_command: cd C:/Users/KostiantynPshenychny/Documents/epm-cdme/worktrees/codemie-EPMCDME-18488 && PYTHONPATH=src /c/Users/KostiantynPshenychny/Documents/epm-cdme/repos/codemie/.venv/Scripts/python.exe -m pytest tests/codemie/service/budget/test_override_delete_limiter.py -q
changed: src/codemie/service/budget/override_delete_limiter.py, tests/codemie/service/budget/test_override_delete_limiter.py

## Files
- src/codemie/service/budget/override_delete_limiter.py — run_override_delete_in_slot caps concurrent override deletes per loop
- tests/codemie/service/budget/test_override_delete_limiter.py — covers concurrency cap and slot release after failure

## Renames
- none

## Reused
- provision_limiter.py pattern — src/codemie/service/budget — per-loop semaphore, ensure_future, done-callback release, shield
- config.LITELLM_PROJECT_MEMBER_SYNC_WORKERS — codemie.configs — same source as project_member_sync_executor.py:68, read at semaphore creation

## Tests
- RED: collection ImportError, cannot import override_delete_limiter
- GREEN: 2 passed, EXIT=0; ruff check and format clean

## Standards applied
- Mirror existing limiter, separate semaphore dict from provisioning — brief
- No new comments beyond module docstring — shared context

## Concerns
- Semaphore is cached per loop at first use, so a later config change does not resize it on the same loop (same as provision_limiter).
