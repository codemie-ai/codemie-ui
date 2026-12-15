# EPMCDME-17817: Project Audit tab

## Scope
Replace the project History button and modal with a dedicated Audit tab on the project details page. Port the UX handoff commit a43a9501d8 (`git cherry-pick -n`, hand-resolve conflicts in `ProjectDetailsPage.tsx`, `router.tsx`, `constants/routes.ts`, `activityEventPresentation.tsx`; `tailwind.config.ts` also changes; `DEVELOPER_HANDOFF.md` is not committed). Frontend only, no backend changes. The existing store `src/store/projectActivityEvents.ts` is unchanged.

- New route `/settings/administration/projects/:projectName/audit`, with route constant, enum entry, `TAB_BY_ROUTE` entry and tab-list entry.
- New `ProjectAuditSection` (`projectsManagement/`). One row per event. Columns: When | Who | Area | Subject | Action | Values.
- Values is an inline list of "Field: previous -> new", with a "+N more" / "Show less" disclosure. Missing values show "Unavailable".
- Filters: Area, Action, Who, From, To (no Domain). Filtering, sorting and pagination run on the server. Request params: `category, event_type, actor_id, from, to, sort_dir, limit, offset`.
- The pagination bar shows "of N items" from a total count. This needs an optional `totalCount` on `Pagination` and an explicit opt-in prop on `Table` (working name `showTotalCount`, default off) that forwards `pagination.totalCount` to `Pagination`. Only `ProjectAuditSection` sets it. `Table.pagination.totalCount` already drives lazy select-all (`Table.tsx:289`) and is not spread into `Pagination` today (`Table.tsx:324-331`), so other tables that already pass it keep their current pager and select-all behaviour.
- Tokens `tone-success-text` and `tone-danger-text` go in `tailwind.config.ts`.
- The tab must work before and after backend 17522.
- Filter responses arrive in any order. A slower, older response must not overwrite a newer one (see AC5 and the store risk below).

## Pending confirmation decisions
1. Pending confirmation (Jira comment on EPMCDME-17817): follow the approved design as is. It deviates from the Jira column list (What changed / When / From / To / Changed by). Column rendering lives only inside `ProjectAuditSection`.
2. Pending confirmation: the Audit tab shows when `!isPersonalProject && !!project.project_instance_id && (isAdmin || isMaintainer || isProjectAdmin)`. The handoff dropped maintainer, which regressed the old History button, so it is restored. Personal projects get no tab. Auditor does not see it. The condition is one expression in one place. A direct URL to `/audit` without permission shows "You do not have access to this section."

## Required fixes on top of the handoff
- Field changes come ONLY from `updated_fields` plus `previous_<f>` / `new_<f>`. A missing previous or new value renders "Unavailable". Values are never invented.
- The service keys `correlation_id` and `currency` are defined once, as a single exported ignore-list constant in `activityEventPresentation.tsx`. `getAdditionalAttributeRows` uses it, together with the keys already consumed as changes. `ActivityEventsPage` keeps showing these keys through the unchanged shared helper.
- The event-to-row mapping lives in one function. Area and Action filter options and the Action badges derive from one event-type map, so 17523 grouping and new event types touch one place.
- `activityEventPresentation.tsx` stays backwards compatible: new exports only, and `getEventAttributeRows` and `getBudgetDifference` behave as before for `ActivityEventsPage`.
- Delete `ProjectActivityHistoryModal.tsx` and its `__tests__` file once a repo-wide grep confirms there are no other importers. The handoff notes say the modal remains for "unrelated consumers", but the analysis found none.
- `forceRerender` and the `'|'`-joined event-type values come from the handoff section. Remove them only if the section tests still pass and behaviour is unchanged. Otherwise leave them and record why in `decisions.jsonl`. `useSnapshot` returns the live store in the unit harness (`src/setupTests.unit.ts`), which is why the hack exists.
- Comments follow the language of the surrounding files.

## Acceptance criteria
1. The Audit tab is visible to admin, maintainer and project admin on a non-personal project with `project_instance_id`. It is hidden for auditor, plain user and personal projects. The header has no History button.
2. The audit table renders six columns and one row per event. The Action badge shows the changed-field count.
3. Values lists changes from `updated_fields` only. Missing previous/new values show "Unavailable". "+N more" and "Show less" toggle the hidden rows.
4. `correlation_id` and `currency` never appear in the Values or additional-attribute output of the Audit section.
5. Each filter change sends the matching server params, and the page resets to the first page. Sort toggle changes `sort_dir`. Page and per-page changes change `offset` and `limit`. When two filter requests overlap and the first resolves last, the table shows the newer result.
6. The Audit pagination bar shows "of N items" when `showTotalCount` is set and `totalCount` is provided. Existing `Pagination` and `Table` consumers render unchanged when it is not, including `Table` consumers that already pass `pagination.totalCount` for select-all: no "of N items" text appears for them and lazy select-all behaves as before.
7. Loading, error with Retry, recording-disabled, and empty (with and without active filters, with Clear filters) states render correctly.
8. `ActivityEventsPage` and the existing presentation tests pass unchanged.
9. Tests (written failing first where behaviour is new or fixed):
   - `ProjectDetailsPage.test.tsx`
   - `getEventChangeRows` unit tests: multiple fields, missing previous/new, no `updated_fields`, service keys ignored
   - `ProjectAuditSection` tests for all states above, including the out-of-order filter response case
   - `Pagination` and `Table` `totalCount` tests, including a `Table` with `pagination.totalCount` and no `showTotalCount`
10. Typecheck, lint and the focused Vitest suites pass, each gate run separately.

## Non-goals
- Grouping by `correlation_id`, `affected_member_count`, member drill-down (`/activity-events/{id}/members`), new event types MEMBER_ALLOCATION_REBALANCED / MEMBER_SPEND_RESET, and currency display (all EPMCDME-17523).
- Backend or store changes.
- A Domain filter.
- An auditor role for the tab.
- Redesigning the handoff UI.
- Changing `ActivityEventsPage` behaviour.
- Changing the pager of any existing table other than the Audit section.
- Committing `.codemie/codemie-cli.config.json` or the 17994 `actual-complexity.json`. No push or MR.

## Decisions
- Dedicated Audit tab over keeping the History modal: the tab replaces the modal.
- Handoff six-column design over the Jira column list — pending confirmation.
- Maintainer restored in the tab condition over the handoff's admin/project-admin only — pending confirmation.
- New helpers are added to `activityEventPresentation.tsx`, leaving the shared `getEventAttributeRows` unchanged, over editing the shared helper.
- The ignore-list lives in `getAdditionalAttributeRows` over changing what `ActivityEventsPage` shows.
- The service-key ignore-list is one exported constant over inline literals.
- The event-to-row mapping and the event-type map are single sources for rows, filter options and badges over per-feature copies.
- `totalCount` display is opt-in through a `Table` prop set only by the Audit section over forwarding it for every table that already passes it.
- Lazy select-all semantics of `pagination.totalCount` stay untouched over reusing the field for display everywhere.
- Remove the modal and its test over keeping dead code.
- `forceRerender` and `'|'` values removed only if behaviour-neutral over removing unconditionally.

## Open risks
- Both pending-confirmation decisions may change after designer and task-author review.
- Cherry-pick conflicts in four files; the base differs from the feature branch.
- `forceRerender` removal may break section tests because of the unit-harness `useSnapshot` quirk.
- The store may not discard stale responses on fast filter changes; not verified. If the out-of-order test fails, the guard goes in `ProjectAuditSection`, since the store is unchanged.
- The handoff browser check was not run against a live backend.
- The `updated_fields` shape is not typed on this branch. Define a narrow type in the helper.
- Event shapes after backend 17522 (grouped events) are not verified. The ignore-list is the guard.
