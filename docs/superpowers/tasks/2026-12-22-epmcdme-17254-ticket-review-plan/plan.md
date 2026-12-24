# EPMCDME-17254 Review and Delivery Closeout Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Close the gaps between Jira EPMCDME-17254 and the code on branch EPMCDME-17254_skills-platform-categories (UI and BE), track the missing Stories/sub-tasks in this file (decision 2026-12-22: NOT created in Jira), and finish the small UI code work left.

> ## MISSED / FOLLOW-UP ITEMS (tracked here, not in Jira)
>
> Everything in the ticket is implemented on the branch. These are the items the ticket missed. Details are in "Proposed follow-up Stories" below.
>
> | # | Follow-up | Repo | Needs |
> |---|---|---|---|
> | 1 | ~~Grid layout 4x2 vs Ihor's 3x2~~ **DECIDED 2026-12-22: keep 4x2** (8 counters do not fit 3x2); Task 4 dropped. Record on ticket | UI | note on ticket |
> | 2 | Icon-duplication review of all 8 counters (Oleh 2026-12-21) | UI | review + record |
> | 3 | UI tests: icon identity, skills-only Edit warning | UI | **code, Tasks 2-3** |
> | 4 | Suspended vs deleted hosted app blocks category delete | BE | PO decision + test |
> | 5 | Private skills block delete; old skill category mapping | BE/PO | written confirmation |
> | 6 | Real-Postgres test of `count_category_usage` / delete guard | BE | code |
> | 7 | Delete race (no row lock) | BE | code |
> | 8 | SDK/CLI impact of skill categories now being ids | SDK, CLI | check |
> | 9 | IaC skill categories import side | BE | check |
> | 10 | Migration is one-way (release note) | BE | note |
> | 11 | Process: demo video with star, Fast Track, ticket status, un-draft !2517/!5190, merge BE first | both | process |
>
> **Never commit** the local `src/store/appInfo.ts` Enterprise Edition override.

**Architecture:** Review plus closeout. Almost all ticket scope is already implemented; remaining work is decisions, backend follow-ups, process, and two UI tests. Commit per task using the repository's existing convention (ticket key on every commit). Do not commit or push unless the user asks; write or run tests only when the user asks.

**Spec:** `ticket.md`, `technical-analysis.md`, `backend-analysis.md` in this directory.

## Acceptance criteria

- [ ] Every ticket AC (AC1-AC4, AC-19..AC-25) has a recorded UI and BE status in the gap table below.
- [ ] Each gap that is not code on this branch has a proposed Jira Story/sub-task (title, repo, type, AC).
- [ ] Grid layout decision (4x2 vs 3x2) is recorded on the ticket.
- [ ] Icon-duplication review for all 8 counters has a recorded outcome (Oleh, 2026-12-21).
- [ ] Icon identity and the skills-only edit warning are covered by UI tests.
- [ ] `src/store/appInfo.ts` Enterprise Edition override is never committed.
- [ ] MRs !5190 (BE 19224) merges before !2517 (UI 19225); both un-drafted; new demo video attached; ticket status moved.

## Gap table (ticket vs code)

| Req | UI (codemie-ui) | BE (codemie) | Gap |
|---|---|---|---|
| AC1 counts per kind and scope | Done (8 counters, `USAGE_ENTITIES`) | Done (`category_usage.py`) | none |
| AC2 deleted hosted apps excluded | n/a, counts from API | Done (`deleted_at IS NULL`) | suspended-app behavior undocumented |
| AC3 list/stats/guard agree | Done (`canDeleteCategory`) | Done (shared helper) | no real-Postgres test of the count |
| AC4 labels name what is counted | Done (tooltip, aria-label) | n/a | icon-duplication review outcome not recorded |
| AC-19 platform list, unknown id rejected | Done (selector, stale ids dropped) | Done (422 on unknown id) | SDK/CLI callers using old enum now get 422 |
| AC-20 old categories migrated | n/a | Done, one-way migration, unknowns go to `other` | downgrade no-op; no dry-run count; product confirmation of mapping |
| AC-21 counts in responses | Done (`Category` type) | Done (`CategoryResponse`) | none |
| AC-22 skill counters, labels | Done; star icon for marketplace skill | n/a | grid 4x2 vs Ihor's 3x2 unresolved |
| AC-23 skills-only delete refused, names skills | Done (guard, test at integration.test.tsx:508); message is generic API error path | Done (409 names up to 10 skills) | no UI test for skills-only Edit warning; private-skill names visible to admin; delete race (no row lock) |
| AC-24 Skills category filter | Done (`SkillsFilters.tsx`) | Done (`GET /v1/skills/categories`) | none |
| AC-25 click-through, category filter only | Done (tests at :637 and drilldown test) | Done (`categories @> [id]`) | none |
| Open Q: private skills count/block | n/a | Counted and block delete | product confirmation not recorded |
| Open Q: unmapped old skill categories | n/a | Mapped (26 values), unknown to `other`, `talent-acquisition`/`other` always created | product confirmation not recorded |
| 19178 assistant duplicate category | not on UI branch | Done on branch | ticket still Ready for dev; move status |
| IaC export | n/a | Exporter writes names | import/apply side unverified |

## Proposed follow-up Stories / sub-tasks (not created in Jira)

| # | Title | Repo | Type | Short AC |
|---|---|---|---|---|
| 1 | Decide categories grid layout: 4x2 vs 3x2 | UI | Sub-task (decision) | Given 8 counters do not fit 3x2 (6 slots), decision and reason recorded on ticket; if 3x2 chosen, rows and test updated (Task 4) |
| 2 | Icon-duplication review of all 8 usage counters | UI | Sub-task | Screenshot of all 8 reviewed with Oleh; outcome (no change / change list) recorded on ticket |
| 3 | UI tests: counter icon identity and skills-only Edit warning | UI | Sub-task | Tasks 2 and 3 below pass |
| 4 | Suspended vs deleted hosted app in category delete guard | BE | Story | PO decision recorded; code comment and one test state it; answers Sara's AC6 question |
| 5 | Confirm private skills block delete and old-category mapping with product | BE/PO | Sub-task | Written answer to both open questions on ticket; admin seeing private skill names accepted or changed |
| 6 | Real-Postgres test of `count_category_usage` and delete guard | BE | Sub-task | Rows for private skill, deleted app, suspended app, duplicate ids, JSON null give expected counts |
| 7 | Close delete race in category delete guard | BE | Sub-task | Category row locked (`SELECT ... FOR UPDATE`) or post-delete check; test for concurrent assign |
| 8 | SDK/CLI skill category impact check | SDK, CLI | Story | Skill create/filter with old enum values verified; compatibility mapping or documented break. Skill breakage only; category support in SDK/CodeMie Code stays out of scope per ticket |
| 9 | IaC skill categories import (apply) side | BE | Sub-task | Round-trip export then apply resolves names to ids |
| 10 | Migration safety note | BE | Sub-task | Release note: one-way, old release cannot run alongside; migration logs moved and fallback-to-`other` counts |
| 11 | Process closeout | both | Sub-task | New demo video with star icon attached; Fast Track workflow followed; ticket and 19178 status moved; !2517 and !5190 un-drafted; merge BE 19224 (!5190) before UI 19225 (!2517) |

## Implementation tasks (codemie-ui, this branch)

Order: 1, 2, 3, then 4 only if decision 1 says 3x2.

### Task 1: Keep the local Enterprise Edition override out of commits

**Files:**
- Modify: `src/store/appInfo.ts:359-363` (local-only change, never staged)

Test-first: no — local aid, nothing to test; verification is that staged files exclude it.

- [ ] Before each commit, run `git status` and stage files by explicit path; confirm `src/store/appInfo.ts` is absent from `git diff --cached --name-only`. Before pushing or un-drafting !2517, revert the override with `git checkout -- src/store/appInfo.ts` after `git status` and a stash check.

### Task 2: Icon identity test for the 8 usage counters

**Files:**
- Test: `src/pages/settings/administration/utils/usageEntities.node.test.ts` (Create; follow `categoryUsage.node.test.ts` conventions)

**Interfaces:**
- Consumes: `USAGE_ENTITIES` from `usageEntities.ts:76` (icon per kind and scope).

Test-first: yes — asserts the eight project/marketplace icon names are all distinct; fails if `marketplace-skill` is replaced with `lightning` again.

- [ ] Write the test: flatten the icon of each kind and scope from `USAGE_ENTITIES`, assert `new Set(icons).size === 8`, and assert marketplace skill icon is `marketplace-skill` and differs from the project skill icon.
- [ ] Run it (only when the user asks for tests) and confirm it passes against the current code; temporarily point marketplace skill at `lightning` to see it fail, then restore.

### Task 3: Skills-only category Edit warning test

**Files:**
- Test: `src/pages/settings/administration/components/CategoryModal.test.tsx` (Modify; add one case near the existing warning cases)

**Interfaces:**
- Consumes: `getCategoryUsage(category).total` used at `CategoryModal.tsx:128`.

Test-first: yes — a category with only `projectSkillCount: 2` (all other counts 0) shows the in-use warning naming skills; fails if the warning ignored skill counts.

- [ ] Add the case: render the modal in edit mode with the skills-only category, assert the warning text is present and mentions skills.
- [ ] Run it (only when asked) and confirm pass.

### Task 4: Grid change to 3x2 (DROPPED: decision is to keep 4x2)

**Files:**
- Modify: `src/pages/settings/administration/CategoriesManagementPage.tsx:263` (`grid-cols-4`)
- Test: `src/pages/settings/administration/CategoriesManagementPage.integration.test.tsx:561` (Modify the 4-column row test)

Test-first: yes — updated layout test expects the new column count and fails on the current `grid-cols-4`.

- [ ] Do this only if decision 1 chooses 3x2; 8 counters need a different arrangement than 6 slots (for example 3 columns by 3 rows), so settle that with Ihor/Oleh before editing. Otherwise record "4x2 kept" on the ticket and skip.

## Negative-constraint pass

- Ticket Out of Scope: "Changing who may manage categories or the shared list" - no task touches permissions. "Category support in the SDK and CodeMie Code" - story 8 checks only skill create/filter breakage, not category support.
- Fast Track / repo rules: no `git commit`/`push` blocks, no tests run unless asked; Task 1 and story 11 honor "never commit the EE override".
- Whole-suite gates, browser verification, code review: not planned as tasks (owned by the calling flow); the demo video is a closeout item in story 11, not an implementation task.
- Arch-review plan_notes: file absent.
