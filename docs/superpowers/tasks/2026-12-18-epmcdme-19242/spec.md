# Spec — Cohorts management admin UI (EPMCDME-19242)

**Story**: `story.md` (approved) · **Size**: L (22/36) · **Analysis**: `technical-analysis.md`

## Intent

Platform admins limit model access for large groups of users without configuring each user. They do it with
cohorts: predefined ones, derived live from Enrichment values, and custom ones built from users and filters.
This story is the UI only. It is built against the admin API on backend branch EPMCDME-19241
(`/v1/admin`, analysis §8).

## Approach

- **Shell and navigation.** A new "Cohorts management" child goes under administration in `src/pages/settings/tabs.tsx`.
  Routes go in `src/router.tsx` `settingsRoutes`: list, New cohort, and details with one route per tab
  (Overview, Members, Models), as `ProjectDetailsNavigation.tsx:36-55` does. Route ids go in `constants/routes.ts`,
  titles in `constants/pageTitles.ts`, and a `SettingsTab` value. Pages live under
  `src/pages/settings/administration/cohortsManagement/` with `components/`, `hooks/` and `__tests__/`.
- **Gating.** A new config flag `features:cohortsEnabled` gates both the sidebar child and the routes
  (`FeatureGuard`). This follows cost centers (`router.tsx:683-697`, `tabs.tsx:83-91`). Role access is the same as
  every admin page today: admin or maintainer, through `SettingsLayout.tsx:43-49`. The page adds no role check of its own.
- **Data.** A new Valtio store `src/store/cohorts.ts` uses `@/utils/api` and calls only the real contract. There is
  no sample-data mode. The list's attribute filters and the create page's filters load their options from
  `GET enrichment-values?attribute&q` through the existing searchable `MultiSelect`.
- **Selection.** A new hook, `cohortsManagement/hooks/useCohortSelection.ts`, holds the select-all scope (the
  attribute filters it was taken under, and N), the exceptions, and the hand-chosen users together with their
  country, job title, primary skill and job title group. It builds the `POST /cohorts` body
  `{filters, exceptions, chosen_ids}` from that state on Create; its state is not the request body. The backend
  resolves the body as `(users matching filters - exceptions) | chosen`, and only from attribute filters: it has no
  search field and matches nobody with no filter (backend diff `code-review.local.diff:506-514`, `:1105-1113`). So
  "Select all N users" is offered only while at least one Country, Job title or Primary skill filter is set and the
  search box is empty. Typing a search clears select-all and keeps the hand-chosen users. The count is
  N - |exceptions| + |chosen users not matching the select-all filters|. Unticking a row that matches those filters
  adds it to exceptions. Unticking any other row removes it from the chosen users. Once the cohort is Ready, its
  `member_count` is the authoritative figure. `useTableSelection` is left untouched, because its select-all loads
  every matching row (`UsersManagementPage.tsx:144-155`).
- **Models.** `ModelConfigurationTable` is reused unchanged, both in the Assign models popup (modelled on
  `ProjectMemberModelOverrideModal.tsx`) and in the Models tab. The checklist follows the project checklist's rules:
  it is built with `getChecklistModels`, and `getHiddenModelNames` is merged back on Save so hidden stored models are
  not dropped (`projectModelConfiguration.ts:34-52`). The catalog is loaded by a call in `store/cohorts.ts` that
  reports errors. `appInfoStore.getLLMModels()` is not used, because it returns `[]` on any failure
  (`store/appInfo.ts:499-517`).
- **Status.** The store holds the set of Creating cohort ids and the last status seen for each. The set is seeded from
  the `POST /cohorts` 202 response and from every list load. One watch hook, called by every Cohorts page (list,
  create, details tabs), polls `GET /cohorts/{id}` for that set with `usePolling`, only while a Cohorts page is
  mounted. On each change to Ready or Failed, the `toaster` announces it once and the current list page is reloaded,
  because the status response has no attributes or models. A 404 drops the id from the set. Nothing is stored
  beyond the session.
- **Errors.** Load failures, the model catalog included, show `TableLoadErrorBanner` with Retry. Save, delete and
  create failures show the backend message.

## Acceptance Criteria

1. Under the `features:cohortsEnabled` flag, admins and maintainers see a sidebar entry "Cohorts management". It opens a list
   laid out like Projects, with a type filter, Country, Job title, Primary skill and Job title group filters (each
   multi-value with a search box), and pagination (story AC1, D7).
2. Each row shows: name as a link, type (Predefined/Custom), country, job title, primary skill, job title group
   (the common value or "Mixed"), a members badge, and the models or "No restriction". With no cohorts, an empty
   state offers New cohort (story AC2).
3. Predefined cohorts come from the API, derived from live Enrichment values. They have no Delete cohort, and their
   Overview says that members follow Enrichment automatically (story AC16).
4. Custom cohorts are listed beside predefined ones. The type filter shows either kind or both (story AC17).
5. New cohort opens a create page with a name field and a users table, paged 25/50/100, with the total (story AC3).
6. Search plus the Country, Job title and Primary skill multi-value filters update the table and the total, with a
   loading state. Values within a filter are OR'ed and the filters are AND'ed. Clear All appears only while a filter
   is active (story AC4).
7. Ticking rows shows "N selected", and ticks persist across pages. The header checkbox ticks the current page only
   (story AC5).
8. "Select all N users" is offered only while at least one Country, Job title or Primary skill filter is set and the
   search box is empty. Choosing it sets the count to N plus the hand-ticked users outside the filters, each user
   counted once. Each untick lowers the count by one. Changing a filter, or typing a search, resets select-all and
   keeps hand-ticked users. The request sends filters, exceptions and chosen ids, never a full user list. This
   narrows the story's AC6 and D2 by user decision: admins cannot select all of a search result or of the whole
   directory.
9. Create shows the resulting count and is disabled without a name or without users. A duplicate name, or any other
   backend rejection (including a selection over the backend limit), shows its error on the create page. On success,
   the admin sees a confirmation that the cohort is being created and returns to the list (story AC7).
10. A Creating row shows a "Creating" status with pending attributes and count, and its View and Assign models are
    disabled. When it becomes Ready, the status clears and a toast tells the admin. A Failed row shows "Failed" with
    the reason, a blank member count, no Assign models and View disabled, and a toast announces the failure. Creating
    and Failed custom cohorts can be deleted. The toasts appear only while the admin is on a Cohorts page, including
    for the cohort just created when it is not on the current list page or is filtered out (story AC7a).
11. The row actions menu offers View and Assign models, plus Delete cohort with a confirmation for custom cohorts
    only (story AC8).
12. Assign models opens a popup with the model table (search, provider, premium only, selected only), pre-filled
    with the cohort's models. Saving an empty list is blocked. A failed save keeps the previous assignment and shows
    an error. Stored models the checklist hides stay in the list on Save (story AC9).
13. The cohort name or View opens a details page with Overview, Members and Models tabs (story AC10).
14. Overview shows the type, attributes and member count, the rules (platform, then cohort, then project;
    intersection across cohorts) and a worked example (story AC11).
15. Members is a read-only list, paged with a total and searchable (story AC12).
16. On Models, the admin can Edit, Save (an empty list is blocked) and Clear. Clear calls `DELETE /cohorts/{id}/models`
    and shows "No restriction" (story AC13).
17. Users who are neither admin nor maintainer do not see the entry. Direct access is refused by the backend 403,
    which the page shows as its error state (story AC14).
18. Any load error shows an error with Retry (story AC15).
19. When the list response has `orphaned` entries, a notice above the table names each orphaned attribute value and
    its models. Each entry has a Clear action with a confirmation, which calls `DELETE /cohorts/{orphan.id}/models`
    (the backend supports it, per its `clear_cohort_models` docstring) and then reloads the list.

## Non-goals

- Storage, API and enforcement (story NG1).
- Budgets. Editing a custom cohort's members after creation, renaming. Hiding, deleting or editing predefined cohorts
  (story NG2).
- Access for project admins or other roles beyond today's admin/maintainer admin area (story NG3).
- A sample-data or mock-server mode for cohorts.
- Announcing readiness outside the Cohorts pages, or storing the announcements.
- A UI-side cap on selection size.
- Changing `useTableSelection`, `ModelConfigurationTable`, `Select` or `MultiSelect`.
- Editing an orphaned assignment's models (Clear only).
- Select all over a search result, or over the whole directory with no attribute filter.

## Decisions

- Admins and maintainers get access, as on every admin page, over an admin-only role check — user
- A new `features:cohortsEnabled` flag on the sidebar child and the routes, over no flag or reusing the enrichment flag — user
- Building against the real API contract, over a switchable sample-data mode — user
- Showing the backend's over-limit rejection on Create, over a hard-coded UI cap — user
- An orphaned-assignment notice with Clear, over ignoring orphans — user
- Ready/Failed toasts only while on Cohorts pages, over app-wide polling — user
- "Select all N users" only while an attribute filter is set and the search is empty, over select-all on any table, narrowing story AC6 and D2 — user, answers AR-1
- A new cohort selection hook, over extending `useTableSelection`
- Selection state holds the select-all scope and the chosen users with their attributes, over holding the request body itself
- Unticking a row matching the select-all filters adds an exception and unticking any other row drops it from the chosen users, over one untick rule for both
- Reusing `ModelConfigurationTable` unchanged, over adapting it for cohorts
- The cohort checklist uses `getChecklistModels` and merges `getHiddenModelNames` on Save, over the raw catalog
- The model catalog loads through an error-reporting call in `store/cohorts.ts`, over `appInfoStore.getLLMModels()`
- The Creating ids are held in the store and watched by one hook on every Cohorts page, over polling the rows of the loaded list page
- Each details tab as its own route, over in-page tabs
- View disabled for Creating and Failed rows, over opening a details page that has no members yet
- The orphan Clear asks for confirmation, over clearing on a single click
- Job title group is a list filter only (not on the create page), as story AC1/AC4 state, over adding it to the create page

## Constraints

- Personal data (names, emails, Enrichment attributes) is shown only to admin-area users. Do not log or persist it.
- New source files carry the Apache licence header. Adding the sidebar child changes the sorted lists asserted in
  `src/pages/settings/__tests__/tabs*.test.tsx`.

## Assumptions and risks

- The backend must send `features:cohortsEnabled` in the app configs. Until it does, the page stays hidden.
- The backend API is not on `main` yet (branch EPMCDME-19241). The contract may shift before merge.
- The list API has no name search; the list is filtered by type and attributes only.
- Assumption, to confirm with EPMCDME-19241: a cohort's allowed models are model ids only; router ids are not offered.
- Not verified: whether the model catalog endpoint returns platform-disabled models, which decides how often the
  hidden-model merge on Save applies.
