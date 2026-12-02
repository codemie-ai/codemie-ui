---
schema: sdlc-factory/code-review@1
decision: approve
reviewed_head: fccc87ab0e30e6ec76f9b939b928cc63596292cb
---

# Code review — 2026-10-28-epmcdme-13593

**Decision:** approve (check round, confidence low)  
**Reviewed head:** `fccc87a` · **Rounds:** final + check

Full profile (blind, edge-case, verification-gap, acceptance, standards) ran across both repos (codemie BE + codemie-ui FE). 14 blocking findings raised; 8 resolved in the automated fix-up round, 6 fixed manually (CR-001/002/003/004/010/014). Check round verified all 14 resolved. Confidence low: 3 ACs pending-stage-7 and public-api risk flag.

## Open — 0

## Findings

| ID | Severity | Title | Status |
|---|---|---|---|
| CR-001 | major | No stale-in-progress escape hatch for stuck Provider index | resolved — 24 h timeout added to `try_claim_provider_reindex` |
| CR-002 | major | Null cron_expression key-presence check inconsistent with service value-check | resolved — CREATE endpoint aligned to value-check (`cron_expression is not None`) |
| CR-003 | major | Null cron_expression silently deletes existing schedule on update/reindex | resolved — explicit "Existing reindex schedule has been removed." message added |
| CR-004 | major | Reindex background task queued before scheduler update | resolved — `_update_datasource_scheduler` moved before `background_tasks.add_task` |
| CR-005 | minor | `Optional[X]` usage in creation_service.py | resolved — changed to `str \| None` |
| CR-006 | minor | Import layer inversion in reindex service | resolved — deferred import from router replaced with direct import |
| CR-007 | major | Scheduler raise leaves ghost DB state | resolved — `handle_schedule` call moved inside adapter try block |
| CR-008 | major | Cron scheduler call path untested | resolved — `test_run_with_cron_calls_scheduler_on_success` and `_when_adapter_fails` added |
| CR-009 | minor | `Optional[X]` usage in ProviderReindexResult | resolved — changed to `str \| None` |
| CR-010 | major | Failed claim logged as in-progress when index was deleted | resolved — re-fetch after failed claim distinguishes deleted vs in-progress |
| CR-011 | major | No exception handler after atomic claim success | resolved — try/except wraps service construction and run(); sets `error=True` on exception |
| CR-012 | major | `fresh_info` not reloaded after atomic claim | resolved — `IndexInfo.find_by_id` called after successful claim |
| CR-013 | major | No atomic claim guard on webhook path | resolved — `_claim_provider_reindex_or_raise` added; raises HTTP 409 on conflict |
| CR-014 | major | Missing negative test: reindex without cron should not call scheduler | resolved — `test_reindex_provider_no_cron_does_not_call_scheduler` added |

## Coverage

| Acceptance criterion | Status | Notes |
|---|---|---|
| POST /index/provider with valid cron_expression creates scheduler row and returns 200 | pass | validate_cron_expression + cron/tz forwarded to creation service; scheduler called inside run() when _cron_provided=True |
| PUT /index/provider/{id} and PUT /index/provider/{id}/reindex accept cron_expression/timezone | pass | both endpoints call validate_cron_expression when key present, then _update_datasource_scheduler after primary operation |
| POST /index/provider with invalid cron_expression returns error; no Settings row created | pending-stage-7 | validate_cron_expression called before service construction; exact HTTP status requires execution to confirm |
| Cron watcher registers Provider APScheduler job within 10 s of Settings row creation | pending-stage-7 | PROVIDER branch added to __schedule_knowledge_base_job; 10-second pickup is a runtime concern |
| reindex_provider actor reloads IndexInfo before every dispatch | pass | IndexInfo.find_by_id at actor start; test asserts find_by_id called with payload id |
| When in progress, actor logs skip and makes no DSP call | pass | try_claim_provider_reindex returning False triggers skip; test asserts service not called |
| Two concurrent invocations result in exactly one DSP call | pass | atomic single-UPDATE claim; APScheduler max_instances=1 also in place |
| SchedulerRun records start, completion, failure, and skip outcomes | pending-stage-7 | actor routes through _tracked_run_sync; SchedulerRun row creation is runtime evidence |
| Manual Provider create, update, and reindex work without change | pass | cron_expression/timezone optional with None defaults; existing callers unaffected |
| No other datasource type's scheduling or reindex behavior altered | pass | only new elif branch added in __schedule_knowledge_base_job; no existing branches modified |
| Scheduling UI (cron field) visible on Provider datasource forms | pass | INDEX_TYPES.PROVIDER removed from blockedReindexingIndexTypes; shouldShowScheduling handles provider UUIDs; integration test updated |

Standards: commit-format pass · code-quality pass · security pass
