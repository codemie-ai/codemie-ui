# EPMCDME-17254 backend review (codemie, branch EPMCDME-17254_skills-platform-categories)

Scope: 18 commits vs main (19224 skills, 19178 dup category), plus 18039 already merged. Read-only review; tests were not run.
Paths below are under `C:\Users\Serhii_Kashchishyn\codemie-dev\codemie`.

## Findings

| Requirement | Status | Evidence |
|---|---|---|
| AC1 / AC-21 counts per kind marketplace + project | Done | `src/codemie/repository/category_usage.py:35-77` (`CategoryUsage`, `as_counts`). Marketplace = `is_global` for assistants, workflows, hosted apps; `visibility == PUBLIC` for skills (`:111-117`). Project = everything else, so private and NULL are project. |
| AC3 one shared helper, three consumers agree | Done | Admin list `repository/category_repository.py:43`, per-category stats `service/assistant/category_service.py:338`, delete guard `:300`. All call `count_category_usage`. The guard names come from the same `_in_use` rule (`category_usage.py:211`). Create/update/get responses use `get_category_stats` (`routers/category.py:124,161,202`). |
| AC2 deleted hosted apps excluded | Done | `live_only=True` for hosted apps, applied as `deleted_at IS NULL` (`category_usage.py:93-95`, `:113`). DB check ties `lifecycle_state='active'` to `deleted_at IS NULL` (`models/hosted_application.py:78`). |
| AC5 duplicates counted once | Done | `.distinct()` on (item_id, category_id) (`category_usage.py:140-148`). Test: `test_category_usage.py::test_an_item_tagged_twice_with_one_category_counts_once`. |
| AC-19 skills validate against platform categories | Done | `SkillService.create` uses `require_valid_category_ids` (`service/skill_service.py:572`), update (`:684`), publish (`:1366`). Unknown id gives 422 "Invalid category IDs" (`category_service.py:113-141`). Duplicates are collapsed, the max of 3 counts distinct ids (`models/skill.py:93-98`). |
| AC-20 migration of existing skills | Done, see risks | `src/external/alembic/versions/d3f6b8a2c150_skills_use_platform_categories.py`. The old `SkillCategory` enum on main had 26 values. The mapping covers all 26 (8 explicit, 18 by `_`->`-`, `:70-103`). Unknown or garbage values go to `other`. Ids already on the platform list are kept. A target is found by id, then by name, then inserted. `talent-acquisition` and `other` are always ensured. Rows whose `categories` is not an array are skipped. Templates are re-applied at startup via `preconfigured_skills.py` `_resolve_template_categories`. The skill templates in `config/templates/skill/*.yaml` already use platform ids. |
| AC-23 delete guard names skills, includes private | Done | Skills source has `live_only=False`, no visibility filter, so private skills block delete (`category_usage.py:119-122`, `category_service.py:277`). 409 "Cannot delete category" with details `Cannot delete category with N assigned skills (name1, name2)`. Up to 10 names per kind (`_MAX_NAMES`), multiple kinds joined with " and ". |
| AC-24 / AC-25 skills list filters by platform category id | Done | `GET /v1/skills?filters={"categories":["<id>",...]}` (`routers/skill.py:278,312`). `SkillRepository._apply_skill_filters` uses `categories @> ["id"]` ORed (`skill_repository.py:298-301`). Unknown ids match nothing and are not rejected (`:167-202`). |
| AC-24 category dropdown source | Done | `GET /v1/skills/categories` now returns `[{value: <category id>, label: <name>}]` from the platform list (`routers/skill.py:338-350`). |
| (5) suspended vs deleted hosted apps | Not documented | Only `deleted_at` is checked. A suspended app (`security_state='suspended'`) still has `deleted_at` NULL, so it counts and blocks delete. A deleted app does not. I found no doc, comment or test stating this is intended (no "suspend" hit in the category tests). It is consistent across list, stats and guard (AC3 holds). It needs a PO decision recorded in the code or ticket. |
| (6) EPMCDME-19178 dup assistant category | Done on branch | `models/assistant.py:1167-1176` `_check_categories` now stores `validate_category_ids(...)`, which de-dupes with `dict.fromkeys` (`category_service.py:111`). Callers also store the de-duped result: `management.py:472`, `_sub_assistants.py:147`, `marketplace.py`. `_reject_unreviewed_sub_assistant_changes` compares de-duped lists. Commits 7f104ffd3f and 053057c77e. |
| Response schema | Done | `CategoryResponse` (`models/category.py:82-102`) adds `marketplaceSkillCount` and `projectSkillCount`, and `totalUsageCount` now includes skills. Existing fields: `marketplaceAssistantsCount`, `projectAssistantsCount`, `marketplaceWorkflowCount`, `projectWorkflowCount`, `marketplaceHostedAppCount`, `projectHostedAppCount` (the first two names should be checked against the file). UI `src/types/entity/category.ts:26-27` uses `projectSkillCount?` and `marketplaceSkillCount?`, which matches. |
| OpenAPI baseline | Done | `tests/codemie/rest_api/router_guards/baselines/openapi.json` updated (commit 52157368c0). |

## Gaps and risks (ranked)

1. **Skill API contract change that affects the UI.** `categories` in skill list, detail, create and update is now `list[str]` of category ids, no longer enum values. `GET /v1/skills/categories` still returns `{value, label}`, but `value` is now an id. Any UI code keyed on old enum strings (`SkillCategoryBadge`, `SkillCategorySelector`, `SkillForm`, `PublishToMarketplaceModal`, `useRefineSkillRecommendations`) must use ids. Old-enum values in saved links or filters are not rejected, they return an empty list (`routers/skill.py:171`).
2. **One-way migration with a hard deploy constraint.** Downgrade is a no-op, and the old release cannot run alongside the new one (docstring `:23`). Several old values collapse (testing, code_review -> quality-assurance; development -> engineering), so the original value is lost. There is no backup or rollback script. The migration is idempotent: a second run finds ids already on the list. A skill left with `[]` stays `[]`.
3. **Suspended hosted app blocks delete (undocumented).** See finding 5 above. Needs a decision, a comment and a test. The QA open question is still unanswered.
4. **Delete guard has a race.** It counts, then deletes without a row lock (`category_service.py:318-319`, the code says so). A skill assigned between the count and the delete leaves a dangling id. There is no FK. The risk is low, but it is the same pattern the open question about private skills was meant to avoid.
5. **Skill names leak across owners.** The 409 message lists names of other users' private skills to the admin. This may be wanted (the AC says "names the skills"), but confirm it against privacy expectations.
6. **IaC export format change.** The skill exporter now writes category names, sorted, instead of enum values (`exporters/skill.py`). The golden file is updated. I did not find an importer or apply path for skill categories in the changed files, so confirm that round-trip import (apply) resolves names back to ids for skills.
7. **Performance.** Four grouped queries per call (one per kind), index-assisted by the GIN `?|` filter. `ix_skill_categories` is GIN on `categories` (`models/skill.py:580`). The `?|` filter is covered by a shape test, but I saw no Postgres-backed test of the whole count query with real rows (duplicates, deleted apps, private skills). The unit file `test_category_usage.py` mostly checks SQL shape and mocks. Only `test_workflow_category_lists_postgres.py` and the migration test use real Postgres.
8. **Other paths that create skills.** Import (`skill_service.py:931`) sets `categories=[]`. Assistant-to-skill conversion (`:1272`) is for responses only. Neither bypasses validation in a harmful way. The skill generator now offers the platform list (`skill_generator_service.py`). I found nothing else using the old enum in `src` (the enum is removed, commit cc8c466dfb).
9. **SDK / CLI.** I did not inspect the SDK or CLI repos. Their skill models probably still use the old enum or strings, so skill create and filter calls from SDK/CLI with old values will now fail with 422 (create) or return empty (list). Category support in SDK/CodeMie Code is out of scope in the ticket, but skill breakage is a side effect and should be checked.
10. **Migration seed coupling.** The migration copies a 20-entry id/name seed. It must stay in step with `config/categories/assistant-categories.yaml`. If an admin renamed a default category, the by-name lookup misses and the migration inserts a second row with the default id (only if that id is also absent). Edge case, low risk.
11. **"Talent Acquisition" and "Other" are always created**, even on installs where no skill used them. This is intended, but visible to admins as new categories.

## Query parameters the UI must send

- Skill list (project): `GET /v1/skills?filters={"scope":"project","categories":["<id>"]}` (or `visibility`/`project` as before).
- Skill list (marketplace): `GET /v1/skills?filters={"scope":"marketplace","categories":["<id>"]}`.
- "Only the category filter applied" (AC-25): send just `categories` plus the scope. The default sort for marketplace is `assistants_count`.
- Skill form and filter dropdown: `GET /v1/skills/categories` -> `value` = category id, `label` = name. Or reuse `GET /v1/assistants/categories` and use the same ids.
- Admin project skill count includes private skills (non-public). The project list for a global admin includes them; a non-admin only sees their own, so the counter can exceed the list for non-admins (admin page is admin-only, so OK).

## Proposed extra stories for BE

1. Decide and document suspended hosted app behavior in the delete guard (comment, one test, ticket note), or exclude suspended apps. Small.
2. Postgres-backed test of `count_category_usage` / delete guard with real rows: private skill, deleted app, suspended app, duplicate ids, JSON null. Small.
3. Lock the category row (`SELECT ... FOR UPDATE`) or add a post-delete check in the delete guard to close the race. Small.
4. Verify SDK / CLI skill models and CodeMie Code against the new id-based skill `categories`, and add compatibility handling (accept old enum values on filter and create, mapped to ids) if they are in use. Medium.
5. Migration safety: a pre-migration backup note in release notes plus a dry-run count in the log (how many skills moved, how many fell back to `other`). Small.
6. Verify the IaC apply path for skills resolves category names to ids. Small.
