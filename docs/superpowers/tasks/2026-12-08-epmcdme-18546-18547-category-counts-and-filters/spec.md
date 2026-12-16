# Spec: category usage counts open their lists; category filters stay current

Tickets: EPMCDME-18546, EPMCDME-18547 (parent EPMCDME-17254). Fixed on the existing branch and MR !2408 (EPMCDME-18040). Size: L.

## Why

QA found two gaps on the categories admin page (`src/pages/settings/administration/CategoriesManagementPage.tsx`):

1. Only the two assistant counts open a list. The four workflow and hosted-app counts are plain numbers (story decision D5, reversed by QA).
2. Creating, renaming or deleting a category does not reach the category filters on Assistants, Workflows and Hosted apps. They read `assistantsStore.assistantCategories`, which `categoriesStore` (`src/store/categories.ts:127-190`) never touches, so a deleted category stays selectable until reload. A deleted id saved in a filter also stays applied.

## Approach

Chosen: one shared click helper on the page, plus a sync step in `categoriesStore`, plus read-time cleanup of saved ids.
Rejected: copying the assistant handlers four more times (the task forbids it); patching `assistantCategories` in place (re-fetch is authoritative and covers the other writers); purging known localStorage keys on delete (per-scope, per-user keys cannot be enumerated, and another admin's delete would be missed).

### 18546: clickable counts

- One helper takes entity (assistants, workflows, hosted), scope (project, marketplace) and category id. It replaces `handleProjectClick`, `handleMarketplaceClick` and the four `PLAIN_COUNT_CLASSES` spans (`:46-48,158-174,198-252`). All six counts are native buttons with the assistant button classes, tooltip text, focus and keyboard behaviour. A count of 0 stays clickable, as for assistants.
- Assistants and workflows: `setFilters('<entity>.<scope>', {categories:[id]})` then `router.push({name})`. Workflows project goes to `workflows-all`; marketplace goes to `workflows-marketplace`.
- Hosted lists read only the URL, so hosted counts push `hosted-applications-project|marketplace` with `query: {category: id}`. The project count also sends `is_global=false`.
- `is_global=false` is a new hosted URL filter accepted only by the project tab (`hostedCollections.ts:71-113,146-153`). Only the value `false` is read; it is sent as `is_global=false`; it has no filter-bar control; Apply (`HostedCatalogFilters.tsx:181-196`) keeps it; it counts as an applied filter for `hasHostedFilters` and the empty state. Without it in the URL the Project tab is unchanged.
- A workflow list may be shorter than its count (legacy autonomous workflows); this is not an error.

### 18547: filters follow the categories

- After a successful create, update or delete, `categoriesStore` re-fetches `assistantsStore.getAssistantCategories()` (no import cycle: `assistants.ts` does not import `categories.ts`). A failed re-fetch does not fail the create, update or delete the user just made.
- The module-level `request` in `useHostedCategories.tsx:25` is cleared on every sync, so it never serves the old list, including after the last category is deleted (empty list returns the resolved promise today, `:54`).
- Unknown ids are dropped at read time, only once a category fetch has succeeded (an empty list that was never loaded must not wipe ids):
  - assistants and workflows: saved `categories` values not in the list are removed from the saved filter (same pattern as the MCP cleanup, `useAssistantFilters.ts:107-118`, `WorkflowsFilters.tsx:227-239`), and the workflows list is re-queried;
  - hosted: `?category=` ids not in the list are removed from the URL (replace).
- A hosted `INVALID_FILTER` (422) is shown as "category no longer exists", not as a generic load failure.

## Acceptance criteria

1. Each of the six counts is a button; clicking it opens the matching list pre-filtered to that category.
2. Assistant and workflow counts open `assistants-project`/`-marketplace` and `workflows-all`/`-marketplace` with `categories:[id]` saved for `<entity>.<scope>`.
3. Hosted counts open `/apps/project` and `/apps/marketplace` with `?category=<id>`; the project one also has `is_global=false`, and the request carries `scope=project&is_global=false&category=<id>`.
4. `/apps/project?category=<id>` without `is_global` sends no `is_global`. Applying filters from the bar on a drill-down URL keeps `is_global=false`.
5. Count buttons keep the assistant look and keyboard behaviour; a 0 count still navigates.
6. After create, rename or delete on the admin page, the category filters on Assistants, Workflows and Hosted apps show the current list with no reload; the hosted shared request is not served stale.
7. A deleted id saved in assistants or workflows filters, or in the hosted URL, is dropped once categories are loaded and is not applied; before the load nothing is dropped.
8. A hosted 422 INVALID_FILTER shows "category no longer exists".
9. Tests cover each of the above, including a new `categoriesStore` test; the D5 test (`CategoriesManagementPage.integration.test.tsx:143-171`) is replaced. Lint, type-check and affected tests pass, run one gate at a time.
10. The MR !2408 description adds both sub-bugs, what changed, how it was verified, and "must not merge before MR !5009".

## Decisions

- Project hosted drill-down uses a hidden URL filter mapping to `is_global=false`, kept on Apply, over a fixed `is_global=false` on the Project tab; the normal Project tab is unchanged — user
- The project workflow count opens `workflows-all` over `workflows-my` — user
- Sync categories by re-fetching `assistantsStore.getAssistantCategories` after create, update and delete, over patching the list in place — user
- Clear the hosted module-level request on every sync, over leaving it to the "reload when empty" rule — user
- Drop unknown ids at read time, skipped until categories have loaded, over purging storage keys on delete — user
- Hosted `INVALID_FILTER` is treated as "category no longer exists" — user
- Workflow and hosted drill-downs pass filters the way their lists already read them (localStorage plus route name; URL query), over forcing one transport
- A failed re-fetch after a successful category change is swallowed, over reporting the whole change as failed
- Hosted ids are cleaned from the URL with replace, so no extra history entry is added

## Non-goals

- Changing the normal Project tab, the Marketplace tab, or any list behaviour when `is_global` is absent.
- Skill categories (`skillsStore`) and any other category list.
- Backend changes, or making counts and lists match for legacy autonomous workflows.
- Changing `useInitialDataFetch` loading or the `workflows-my` and favorites routes.
- Rebasing, new branches or MRs, or touching `.codemie/codemie-cli.config.json` and `docs/superpowers/tasks/2026-12-07-epmcdme-17960/`.

## Assumptions and risks

- Backend facts come from MR !5009 (unmerged, not in this repo) and are unverified here: `scope=project&is_global=false` equals the project count; absent `is_global` keeps old behaviour; a deleted category gives 422 INVALID_FILTER on hosted and an empty 200 on workflows; deleted hosted apps are excluded from lists.
- The frontend has no code-specific `INVALID_FILTER` handling (`hostedErrorMessage` uses the message text), so detecting it depends on the real response shape.
- "Categories loaded" needs a signal the store lacks today (an empty list cannot tell "not loaded" from "none exist").
- The task says the list is "loaded once"; several screens already re-fetch on mount (`AssistantFilters.tsx:333`, `WorkflowsFilters.tsx:178-184`), so the stale window differs per screen. The sync fixes all of them.
- `WorkflowsFilters.test.tsx` mocks `valtio`, the stores and `@/utils/filters`; new tests there must extend those mocks.
