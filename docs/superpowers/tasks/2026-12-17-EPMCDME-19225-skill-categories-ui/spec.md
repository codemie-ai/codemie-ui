# EPMCDME-19225: skill counters on the categories page and platform categories in Skills

UI half of EPMCDME-17254 (codemie-ui). Size L. The backend is a separate run and is not on main; the UI is built and tested against the contract below, mocked.

## Intent

An admin sees how many skills use a category, per scope, and cannot delete a category skills still use. Users pick, filter by and read skill categories from the platform category list that assistants, workflows and hosted apps already use.

## Contract (fixed, not ours to change)

- Category responses gain `marketplaceSkillCount` and `projectSkillCount`.
- `GET /v1/skills/categories` keeps `[{value, label}]`; `value` is the platform category id, `label` its name.
- Skill requests, responses and the `categories` filter carry platform category ids, at most 3 per skill.
- Private skills are counted by the backend as project skills and block delete. The UI has no special case.
- Questions for the backend run (not answered on main): do stored skill categories, AI refine, AI generate and published categories all carry ids; what does `GET /v1/skills?filters=` return for an unknown category id; does `GET /v1/skills/categories` return the same ids as `GET /v1/assistants/categories`. The backend run owns migrating skills stored with old values.

## Acceptance criteria

1. (AC-19) The skill form and publish modal pickers offer exactly the platform categories, show names, store ids, limit 3. The form seed, the publish seed, AI refine and AI generate keep only ids in the loaded platform list; the limit and the at-least-one check count only those; the AI marker is set only when at least one id is applied. When the list has not loaded, nothing is dropped.
2. (AC-22) The Usage column shows a project and a marketplace skill counter per category. Every counter has a tooltip and an accessible label that say what is counted ("Project skills", "Marketplace skills", `Open N project skills in <category>`). There are no visible row headers.
3. (AC-23) A category with only skill counts shows as used (not "-"), and Delete is unavailable. The Delete tooltip and the edit-modal warning name skills.
4. (AC-24) The Skills list category filter is built from the platform categories, in project, marketplace and favorites scopes.
5. (AC-25) The project skill count opens `skills-project` and the marketplace count opens `skills-marketplace`. Each opens with only `categories: [id]` saved for `skills.project` / `skills.marketplace`, replacing any filter saved before.
6. Skill details fetch the list on mount and show nothing for Categories until it settles. They show the section only when at least one id resolved, with names, and never "No categories assigned" for a skill that has ids. An unresolved id is not rendered.
7. A saved or URL Skills category id is removed (that field only, URL and storage) only when a fresh list also lacks it. A failed or non-array load removes nothing. After the cleanup the list request carries no removed id.
8. The Usage cell does not clip or overlap at a narrow width with three-digit counts on all eight counters (browser check). The layout wraps or sizes by the table; it does not depend only on a hand-tuned `w-[30%]`.
9. Tests cover each criterion, including a skills-only category, both links with another filter already saved, a 200 body with no array, a startup cache already loaded when the filters mount, and details in the pending, failed and partly unresolved states. Six-count fixtures move to eight counts. Tests assert the tooltip and accessible label of each counter, project and marketplace.

## Approach

- Admin page: write the usage entity list once (a `USAGE_ENTITIES` table: entity, name, project and marketplace count key, icons, route, filter key). `Category` (`src/types/entity/category.ts`), `getCategoryUsage` (`categoryUsage.ts:18-57`: counts, `available`, `total`), the cell and the two copy strings derive from it, so a count cannot be added to one list and missed in `available`. Reuse `UsageCount` and `openUsageList` (`CategoriesManagementPage.tsx:114-140,267-278`); whole-object `setFilters` (`filters.ts:220-234`) gives "only the category filter". Add `SKILLS_PROJECT = 'skills-project'` and `SKILLS_MARKETPLACE = 'skills-marketplace'` to `constants/routes.ts`; use them, not `SKILLS_ALL`.
- Shared category helpers: `refreshCategories` and `keepConfirmedCategoryIds` (`utils/categoryFilters.ts:43,64`) take an optional source `{list, refresh}`, defaulting to assistants, so the three current callers and their mocks are unchanged. The in-flight sharing is per source.
- Skills source: a fetch of `v1/skills/categories` that throws on failure and on a body that is not an array. `getSkillCategories` (`store/skills.ts:391-413`) wraps it and keeps swallowing errors for the pickers. The source's list maps `{value}` to `{id}`.
- Admin refresh: `refreshAssistantCategories` (`store/categories.ts:41-47`) also re-reads the skills list, so create, rename and delete reach both caches; a failure is logged, as today.
- Stale ids: in `useSkillsFilters` (it owns `filterState` and the key), an effect runs `keepConfirmedCategoryIds` with the skills source, then `removeFilterValues` (`filters.ts:244-266`), then `setFilterState(getSavedFilters())`, so the list request follows. `SkillsFilters.tsx` keeps only the options. Whether the first request must wait for the check depends on the backend's answer for an unknown id.
- One hook (e.g. `useSkillCategories`) returns options and status (pending, ready, failed) from the mount fetch. Details, the form and publish seeds, AI refine and AI generate (`SkillForm.tsx:182-188`) use it with one helper that keeps only known ids.
- Only the newest Skills list response is applied (request-id guard in the list load), since the cleanup can start a second request.

## Decisions

- 4 columns x 2 rows, scope on the row axis, over 3 columns x 2 rows plus skills on a third row. Two rows instead of today's three; the cost is width in the `w-[30%]` column, and the implementer may rebalance Usage against Description (criterion 8) — user.
- Project row on top, marketplace below, over marketplace on top as the brief proposed. This keeps today's order — user.
- `lightning.svg` for both skill counters, told apart by tooltip and accessible label only, over waiting for a marketplace skill icon. The icon is one constant, so Ihor's icon is a one-line swap — user.
- No visible row headers "Project" / "Marketplace" in the Usage grid, over adding them. The mockup has none and the column is narrow — user.
- Keep "all counts present" as the availability rule, with skill counts included, over treating missing skill counts as 0. Delete safety wins; backend merges first.
- Give the shared category helpers an optional source, over a Skills-only copy of the cleanup — user.
- Drop a saved id only when a fresh list also lacks it, over trusting the cached list — user.
- Add the skills list to the admin refresh, over leaving it stale until reload — user.
- Run the cleanup in `useSkillsFilters`, over the filters component, so the list request follows.
- Omit unresolved ids in details and hide the section until at least one resolves, over showing ids or "No categories assigned".
- Drill-down through saved filters plus `router.push`, over `FILTERS_ONLY_PARAM` links, as the assistant and workflow counters do.
- Skill counters are always clickable, with no feature-flag gate; none exists on the skills routes (`router.tsx:262-298`).
- Leave the unused `SkillCategoryBadge` untouched; any future user must pass an id plus the list.

## Non-goals

- Who may manage categories.
- Any backend change or change to the contract.
- Special handling of private skills.
- Migrating skills stored with old category values (owned by the backend run).
- A new marketplace skill icon, and showing categories on `SkillCard`.
- Changing the assistant, workflow or hosted-app behavior of the shared helpers.

## Risks

- Older backend: "Usage unavailable" and Delete disabled until the backend merges.
- If stored skills or AI output carry non-ids, they are filtered out of the picker and not applied; the backend answer decides how common that is.
- `SkillsFilters.test.tsx` and `useSkillsFilters.test.ts` use narrow module mocks; they gain the new imports (`removeFilterValues`, the shared helper).
- With no visible row headers and the same `lightning.svg` on both skill rows, the project/marketplace distinction rests on row order, tooltip and aria-label. Tests must assert the labels per counter.
