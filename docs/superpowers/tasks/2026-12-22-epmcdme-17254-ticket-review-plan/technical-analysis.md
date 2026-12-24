# Technical Research

**Task**: categories usage skills icons admin (EPMCDME-17254 review)
**Generated**: 2026-12-22
**Research path**: filesystem

---

## 1. Original Context

Review Jira story EPMCDME-17254 against codemie-ui; find what is missed, what extra stories/sub-tasks to create, and a plan. Requirements: `docs/superpowers/tasks/2026-12-22-epmcdme-17254-ticket-review-plan/ticket.md` (AC1-AC4, skills AC-19..AC-25, open questions, comments, children 18039/18040/18064/18546/18547/19224/19225/19178). Branch EPMCDME-17254_skills-platform-categories.

---

## 2. Codebase Findings

### Existing Implementations
Purpose: one usage count per category across 4 kinds x 2 scopes (8 counters).
- `src/pages/settings/administration/utils/usageEntities.ts:76` — `USAGE_ENTITIES`, single source for count keys, icons, drill-down destinations, delete/edit copy (`joinUsageEntityNames`, line 151). Icons: assistants `assistant-alt`/`marketplace-assistant`; workflows `workflow`/`marketplace-workflow`; hosted `applications`/`marketplace-applications`; skills `lightning`/`marketplace-skill` (commits 7866a9f3a, e211c50ba, b3f2f0053). All 8 svg files have distinct content hashes; no byte-duplicate icons.
- `utils/categoryUsage.ts:30` — `getCategoryUsage`: `available` only if all 8 counts are numbers; `total` sums all 8.
- `CategoriesManagementPage.tsx:242-283` — Usage cell: "Usage unavailable" when counts missing, "-" at total 0, else two rows (project, marketplace) each `grid-cols-4` (line 263) = 4x2. Tooltip `"<Project|Marketplace> <name>"`, aria-label `Open N ... in <category>`. Hosted counters render as plain values when `canViewHosted` is false (line 267).
- Delete guard: `canDeleteCategory` (line 122) uses total incl. skills and requires `available` and no load failure; tooltip names all four kinds (line 292). Delete confirm only opens for unused rows (line 143).
- Edit warning: `components/CategoryModal.tsx:128` — shows when `getCategoryUsage(category).total > 0`, names the four kinds.
- Drill-down: `openUsageList` (line 221) — `setFilters(filterKey, {categories:[id]})` for assistants/workflows/skills (overwrites that scope's saved filter with only the category = AC-25 "only the category filter"); hosted uses `?category=` query. Skills destinations `SKILLS_PROJECT`/`SKILLS_MARKETPLACE` with `SKILL_INDEX_SCOPES`.
- Skills side (all on this branch, `git diff main`): `src/store/skills.ts:403` `fetchSkillCategories` calls `v1/skills/categories` (shape `{value,label}`), cached in `skillsStore.skillCategories`; `categories.ts:43` refreshes assistant and skill category lists after create/update/delete; `pages/skills/hooks/useSkillCategories.ts`, `utils/skillCategories.ts` (`keepKnownSkillCategoryIds` drops ids not in loaded list), `SkillForm.tsx`, `SkillCategorySelector.tsx`, `PublishToMarketplaceModal.tsx`, `SkillsFilters.tsx`/`useSkillsFilters.ts` (filter from platform list, drops stale saved ids), `SkillDetails.tsx` (names), `useRefineSkillRecommendations.ts` (AI picks filtered to known ids). `types/entity/category.ts` gains the skill counts.
- Other touched code: `src/utils/categoryFilters.ts`, `store/utils/parseApiResponse.ts`.

### Decisions Already in the Code
- Grid: 4 columns x 2 rows, project row on top (decisions.jsonl for 19225: OD-1 4x2, OD-2 project on top, OD-3 lightning for both). Later overridden in part: marketplace skill now has its own star icon (OD-3 superseded). Ihor's 3x2 suggestion (2026-12-17) was not adopted; no recorded rejection reason in the ticket.
- Skill categories are still fetched from the legacy-named endpoint `v1/skills/categories` (store/skills.ts:406), while categories CRUD uses `v1/assistants/categories` (categories.ts:91+). Whether the skills endpoint returns the platform list is a backend contract the UI trusts; mock `setupTests.tsx:285` returns `[]`.
- All usage copy is hardcoded English strings (no i18n layer found in this area).
- Usage unavailable (18040 AC6): handled — "Usage unavailable" text, Delete disabled, alert banner on load failure.

### Task Statements Checked Against the Code
- AC-19 (platform list, unknown id rejected): UI side holds (selector/validation uses platform list, stale ids dropped); server rejection is backend-only, unverified here.
- AC-20 (migration of old skill categories): backend; unverified. UI only strips unknown ids when the list is loaded.
- AC-21/22 (counts in response, counters with labels/tooltips): holds (`Category` type + grid + tests).
- AC-23 (skills-only category: delete refused, names skills): holds in UI (test at integration.test.tsx:508). Delete refusal message from backend naming skills is not UI-rendered by custom code; generic API error toast path.
- AC-24 (Skills list category filter): holds (`SkillsFilters.tsx`).
- AC-25 (click-through): holds, test at line 637 and `categoryDrilldownRequests.integration.test.tsx`.
- Comment "other cases where icons are duplicated … same pattern": all 8 files differ, but project icons for skills (`lightning.svg`) is the generic app-wide "admin/skills" glyph reused in `tabs.tsx:17`, `ProjectResourceCounters.tsx:21`, `MCPResourceCounters.tsx:19`, `ChatPromptSkillsButton.tsx` — not a duplicate within the row, so holds. Whether any other pair is visually confusable (assistant-alt vs marketplace-assistant etc.) cannot be judged from files; needs a screenshot check.
- Ihor 3x2 vs 4x2: contradicted/open — code is 4x2 (grid-cols-4). 3x2 with 8 counters does not fit (6 slots); the mockup image is not available in the repo.

### Consumers of Changed Contracts
- `Category` counts: `getCategoryUsage` -> grid, delete guard, `CategoryModal` warning; tests `categoryUsage.node.test.ts`, `CategoryModal.test.tsx`, page integration tests.
- `skillsStore.skillCategories`: skills form, publish modal, filters, details, refine hook, `categories.ts` refresh.
- Old fixed skill list: no `SKILL_CATEGORIES`-style constant remains (grep of SKILL_CATEGOR*/SkillCategory* found only `MAX_SKILL_CATEGORIES=3` and type `SkillCategoryDefinition`). `SkillCategoryBadge` is only used by the MCP column renderer (`utils/columnRenderers.tsx:70`) — misnamed, not skill-category related.

### Architecture and Layers Affected
Admin page (components/utils), Valtio stores (`categories`, `skills`), Skills pages (form, filters, publish, details), types, saved-filter util.

### Integration Points
Backend 19224 (codemie !5190, draft) supplies skill counts and `v1/skills/categories`; routes `SKILLS_PROJECT/MARKETPLACE`; hosted capability gate.

### Patterns and Conventions
Data-driven `USAGE_ENTITIES` table; AC-numbered integration tests; `.ai-run/guides` rules (tests only on request, ticket key in commits).

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (AGENTS.md routes). Planning artifacts for 19225 in `docs/superpowers/tasks/2026-12-17-EPMCDME-19225-skill-categories-ui/` (technical-analysis, plan, decisions.jsonl, code-review-final.json).

### Architectural Decisions
See Section 2 grid/icon decisions (decisions.jsonl).

### Derived Conventions
Counts and copy derive from one table so a new kind cannot be missed.

---

## 4. Testing Landscape

### Existing Coverage
`CategoriesManagementPage.integration.test.tsx` (24 tests incl. eight counters, skills-only delete, 4-col rows, plain hosted counters, unavailable usage); `categoryDrilldownRequests.integration.test.tsx`; `categoryUsage.node.test.ts`; `CategoryModal.test.tsx`; skills: `SkillCategorySelector`, `SkillForm.categories`, `PublishToMarketplaceModal(.reopen)`, `SkillDetails`, `SkillsFilters`, `useSkillCategories`, `useSkillsFilters`, `useRefineSkillRecommendations`, `skillCategories`, store `skills.node`, `categories.node`, `categoryFilters`.

### Testing Framework and Patterns
Vitest + Testing Library, `test.projects` in vite.config.ts.

### Coverage Gaps
- No test asserts the marketplace-skill icon is distinct from project-skill (icon identity) — latest 3 commits are SVG-only.
- No test for the CategoryModal edit warning when only skills use the category (check `CategoryModal.test.tsx` diff is minimal: 6 lines).
- No test for the suspended-hosted-app case (backend semantics).

---

## 5. Configuration and Environment

### Environment Variables
None relevant.

### Configuration Files
`setupTests.tsx:285` mocks `v1/skills/categories`.

### Feature Flags and Deployment Concerns
`FEATURE_FLAGS.HOSTED_APPLICATIONS` + `hostedCapabilities.view` gate hosted drill-down. Categories admin page itself sits behind the Enterprise Edition flag (`features:enterpriseEdition`).

**Dirty file `src/store/appInfo.ts`**: uncommitted change in `fetchConfigs` (lines ~359-363) force-sets `features:enterpriseEdition` enabled, commented "LOCAL-ONLY ... Do not commit." It is a local aid to reach the categories page and must not be staged. It is also not listed as gitignored; risk of accidental commit.

---

## 6. Risk Indicators

- `src/store/appInfo.ts` carries a forced Enterprise Edition override; accidental commit would enable EE for everyone.
- Grid conflict: 4x2 (code, approved in 19225 spec) vs 3x2 (Ihor 2026-12-17, ticket text says it "works with Skills"); 8 counters do not fit 3x2. Needs an explicit decision recorded on the ticket.
- Skill categories still come from `v1/skills/categories`; correctness of AC-19/AC-20 depends on backend 19224 (draft) — cannot be verified from UI.
- Open product questions unanswered in code: private skills counting/blocking delete; unmapped old skill categories (AC-20); suspended hosted app blocks delete while deleted does not (Sara's AC6 question, still "Open question").
- Delete refusal naming skills (AC-23) relies on backend message; UI shows generic error path.
- Icon duplication review ("other cases") has no recorded outcome; only skills star was done. Project-skill glyph `lightning.svg` is the app-wide generic icon.
- Bug 19178 (assistant duplicate category) is Ready for dev, not on this branch.
- Process: Fast Track, demo video for part 2 must be redone for the star icon/new commits, ticket status must be moved; MRs !2517 draft / !5190 draft.
- Speculative: any switch to 3x2 would rework the grid test at integration.test.tsx:561 and layout in the 34%-wide column.

---

## 7. Summary for Complexity Assessment

The UI for all eight counters, delete guard, edit warning, unavailable state, click-through and skill picker/filter/publish changes exists on the branch (51 files vs main, mostly tests). Remaining gaps are mostly non-code or backend: grid decision, open QA/product questions, icon review outcome, demo, status, and removing the local EE hack.

Test posture is strong for admin page (AC-numbered) and decent for skills; gaps are icon identity and modal warning for skills-only category.

---

## 8. External References

None named by the task (ticket.md read as the requirements).
