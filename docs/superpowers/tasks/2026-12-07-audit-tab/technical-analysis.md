# Technical Research

**Task**: project audit tab activity events history
**Generated**: 2026-12-07
**Research path**: codegraph

---

## 1. Original Context

Task: EPMCDME-17817 "Move project history to an Audit tab with column-based change details"
Repo: codemie-ui. Branch EPMCDME-17817_audit-tab (based on EPMCDME-18191_budget-audit-trail).

Starting point (UX handoff already implemented): reference commit a43a9501d8 on origin/ux/EPMCDME-17817-audit-handoff (read DEVELOPER_HANDOFF.md from that commit with `git show`; do NOT checkout/merge). It is based on origin/main while our branch is based on the feature branch; to be ported via `git cherry-pick -n a43a9501d8` with manual conflict resolution in ProjectDetailsPage.tsx, router.tsx, constants/routes.ts, activityEventPresentation.tsx. DEVELOPER_HANDOFF.md is not committed.

Decisions (pending confirmation, treat as final):
1. Follow approved design: dedicated Audit tab; one row per event; six columns When | Who | Area | Subject | Action | Values; Values = inline "Field: previous -> new" list with "+N more" disclosure and "Unavailable" for missing values; filters Area / Action / Who / From / To (no Domain); server-side filtering, sorting, pagination; "of N items" in pagination bar; tone-success-text / tone-danger-text tokens; optional totalCount in Pagination/Table. Deviates from Jira column list (What changed / When / From / To / Changed by) - list in spec as "pending confirmation (Jira comment on EPMCDME-17817)".
2. Audit tab visible to: !isPersonalProject && !!project.project_instance_id && (isAdmin || isMaintainer || isProjectAdmin). Handoff dropped maintainer (regression vs old History button). No auditor. Spec: "pending confirmation". Isolate both decisions (permission in one condition; column rendering inside ProjectAuditSection only).

Required fixes on top of handoff:
1. getAdditionalAttributeRows must not show correlation_id or currency (backend 17522 / MR !5014). Explicit ignore-list. Field changes ONLY from updated_fields + previous_<f>/new_<f>. Never invent values.
2. ProjectActivityHistoryModal.tsx and its __tests__ are unused after port: verify by repo-wide grep, then remove.
3. Tests (TDD): ProjectDetailsPage.test.tsx (Audit tab for admin/maintainer/project admin; hidden for others and personal projects; no History button); getEventChangeRows unit tests; ProjectAuditSection tests (loading, error+Retry, recording disabled, empty with/without filters, filter->server params category,event_type,actor_id,from,to,sort_dir,limit,offset, sort toggle, pagination/total, +N more/Show less); Pagination/Table totalCount only when provided.
4. activityEventPresentation.tsx stays backwards compatible (shared with ActivityEventsPage).
5. Remove forceRerender hack and '|'-joined event-type values only if safe; else leave and note.

Out of scope (EPMCDME-17523): grouped rows by correlation_id, affected_member_count, member drill-down, new event types MEMBER_ALLOCATION_REBALANCED / MEMBER_SPEND_RESET, currency display. Do not block them. No backend changes.

Research focus: current ProjectDetailsPage tabs/permissions and History modal, ProjectActivityHistoryModal usages, activityEventPresentation and its consumers, routes/router, Pagination/Table components, existing tests; and what the handoff commit changes (git show a43a9501d8 --stat and diff) versus conflicts with our branch.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose: project activity history UI (to become Audit tab)**
- `src/pages/settings/administration/projectsManagement/components/ProjectActivityHistoryModal.tsx:135` — modal; only consumer is `ProjectDetailsPage.tsx:44,343` (repo-wide grep: no other import; only its own test imports it). Filters: category, domain, eventType, actorId, from, to, sortDir, perPage (default 50); expanded rows; metadata via store. Contains the `forceRerender` `useReducer` hack (lines 149, 206, 210, 218, 220, 222) with `isMountedRef`, `requestIdRef`, perPage-skip refs. Rules: `buildParams` sends null for empty filters; `offset = page*limit`.
- `.../components/__tests__/ProjectActivityHistoryModal.test.tsx` — only test of the modal (describes: total count, base, expanded filters, expanded row reset, modal layout, unmount safety). Removal candidate.
- `src/store/projectActivityEvents.ts:42` `createProjectActivityEventsStore()` — per-instance valtio proxy (events, pagination, loading, error, metadata*, `listEvents`, `loadMetadata`). GET `v1/projects/{instanceId}/activity-events` with `limit, offset, sort_dir` always; `category, domain, event_type` (arrays), `actor_id, from, to` only when set. Aborts superseded requests. Default limit 50. `pagination` already carries `totalCount` (via `mapActivityEventPagination`).
- `src/types/entity/projectActivityEvent.ts:31` `ActivityEventListItem` (id, domain, event_type, label, category, entity_*, actor_*, `attributes?: Record<string, unknown>`, created_at); `ActivityEventProjectMetadata` has `event_types`, `domains`, `categories`, `recording_enabled`.
- `src/utils/activityEventPresentation.tsx` — helpers `getEventDisplayLabel`, `getEventTargetLabel`, `getEventActorLabel`, `getEventAttributeRows` (shows ALL attributes humanized, plus Actor ID; so today correlation_id/currency would be displayed), `getBudgetDifference` (uses `text-success-primary`/`text-failed-primary`, reads `previous_<f>/new_<f>` for max_budget/soft_budget), `DATETIME_FORMAT`, `PresentableActivityEvent`. Amount keys matched by `/(^|_)(amount|budget|spend)($|_)/` -> currency; `_at|date|timestamp` -> date. Consumers: `ActivityEventsPage.tsx` (imports at line ~37) and the modal. Test: `src/utils/__tests__/activityEventPresentation.test.tsx`. No `getAdditionalAttributeRows` or `getEventChangeRows` exists on this branch (they come from the handoff).

**Purpose: tabs and permissions on project details**
- `src/pages/settings/administration/ProjectDetailsPage.tsx:59` `getVisibleTabs({isPersonalProject, canManageProject, canViewBudgets, isModelsConfigEnabled})`; tabs Overview, Members (non-personal), Models, Budgets, Integrations. `canManageProject = !personal && (isAdmin||isProjectAdmin)`; `canViewBudgets` includes isMaintainer and isAuditor. Header History button at lines 318-324 under `!isPersonalProject && project.project_instance_id && (isAdmin||isMaintainer||isProjectAdmin)` (this is the exact condition decision 2 reuses); `isHistoryOpen` state line 104; modal render lines 342-349. Tab rendering is `activeTab === X && canOpenActiveTab`; unauthorised tab shows "You do not have access to this section." (line 301).
- `projectsManagement/ProjectDetailsNavigation.tsx:17` `ProjectDetailsTab` enum, tab list (lines 34-43), `TAB_BY_ROUTE` (45-52), `getProjectDetailsTab` falls back to Overview.
- `src/constants/routes.ts:87-92` route name constants (`PROJECTS_MANAGEMENT_INTEGRATIONS` at 92 is the last tab constant). `src/router.tsx:630-663` one `RouteObject` per tab, path `/settings/administration/projects/:projectName/<tab>`, all `Component: ProjectDetailsPage` (Models wrapped in `FeatureGuard`). Audit needs the same pair of additions (route constant + route + enum + TAB_BY_ROUTE + tab list entry).

**Purpose: table + pagination with total**
- `src/components/Pagination/Pagination.tsx:28` `PaginationProps` has no `totalCount` yet (currentPage, totalPages, setPage, perPage, perPageOptions, responsive, alwaysShowPerPage, variant, data-testid). Tests: `Pagination/__tests__/Pagination.test.tsx`, `Hint.test.tsx`.
- `src/components/Table/Table.tsx:213` already has `pagination?: { page; totalPages; perPage; totalCount? }`; `totalCount` is currently used only for lazy-mode select-all (`isLazyMode = !!pagination?.totalCount && !!onSelectAllChange`, line 289). `paginationProps` built at 324-331 does NOT forward totalCount. So "optional totalCount" for the bar must not change lazy-mode semantics. Pagination rendered at 519 when `pagination && !embedded`. Tests under `Table/__tests__/`.

**Other touched code**: `ActivityEventsPage.tsx` (shares presentation helpers, has `renderCreatedAt/Actor/Entity/toPresentable`); `src/pages/settings/administration/__tests__/ProjectDetailsPage.test.tsx` (History entry-point suite at line ~702-755: roles admin, maintainer, project admin shown; auditor and plain user hidden; uses `findByRole('button', {name: /history/i})`).

### Decisions Already in the Code
- Permission for History is one inline condition in ProjectDetailsPage (line 318-320), separate from `getVisibleTabs`; maintainers and auditors are not part of `canManageProject`. Auditor excluded from History (test at ~743).
- Activity events are exempt from the user's date-format preference (`DATETIME_FORMAT`, comment line 19); alternative: user preference; reason recorded in comment.
- Store is created per component instance (`useState(() => createProjectActivityEventsStore())`) rather than module singleton, to isolate per project/modal.
- Unit-test harness: `useSnapshot` returns the live store (src/setupTests.unit.ts), the reason recorded for the `forceRerender` hack (modal lines 145-149). Removing the hack therefore depends on how the new section reads store state under tests; the modal's own tests rely on it.
- Store/read direction: `attributes` is an untyped bag; before/after values exist only as `previous_<f>`/`new_<f>` keys; the changed-field list is `updated_fields` (to be read per task fix 1). Not verified on this branch's types (no `updated_fields` typing found).

### Task Statements Checked Against the Code
- "ProjectActivityHistoryModal.tsx and its __tests__ are unused after port" — holds for this branch only after `ProjectDetailsPage` drops its import: currently used at `ProjectDetailsPage.tsx:44,343`; only other reference is its own test.
- "activityEventPresentation.tsx shared with ActivityEventsPage" — holds (`ActivityEventsPage.tsx` imports it).
- "Handoff dropped maintainer (regression vs old History button)" — holds as to the old button: current condition includes `isMaintainer`.
- "Remove '|'-joined event-type values": no `join('|')`/`split('|')` in `src/pages/settings/administration` on this branch; the modal joins deps with `,` (line 233). The `|` form is likely introduced by the handoff: unverified here.
- Handoff contents (stat/diff, DEVELOPER_HANDOFF.md, conflict set): unverified. This agent had no shell, so `git show a43a9501d8` could not be run; no file named DEVELOPER_HANDOFF.md exists in the working tree. Next stage must run `git show a43a9501d8 --stat` and `git show a43a9501d8:DEVELOPER_HANDOFF.md` (or find the path) before spec.
- "optional totalCount in Pagination/Table" — partly: Table already has `pagination.totalCount?` with a different meaning (lazy select-all); Pagination has none.
- Keeps existing mechanism in place: none found. The Audit tab replaces the History button/modal for the same purpose, so both must not coexist (no History button per test list).

### Consumers of Changed Contracts
- `activityEventPresentation` exports: `ActivityEventsPage.tsx`, the modal (removed), `utils/__tests__/activityEventPresentation.test.tsx`. Changing `getEventAttributeRows` output (e.g. dropping correlation_id/currency) affects ActivityEventsPage's expanded row too; handoff's `getAdditionalAttributeRows` as a new export avoids that.
- `ProjectDetailsTab` enum / `TAB_BY_ROUTE`: `ProjectDetailsPage.tsx`, `ProjectDetailsNavigation.tsx`; project-details navigation tests may enumerate tabs (not checked).
- `Table` `pagination.totalCount`: used by lazy select-all (`isLazyMode`), so any consumer passing totalCount with `onSelectAllChange` would now also see "of N items" if Pagination forwards it unconditionally. Consumers not enumerated (search `totalCount` across `Table` callers).
- `PaginationProps`: Table and other direct `<Pagination>` users; optional prop is non-breaking.
- Route names: `PROJECTS_MANAGEMENT_*` constants used by `ProjectDetailsNavigation`, `NewIntegrationPage`, `EditSettingPageBase`, `UserProjectSpendingTable`, `UsersManagementPage`, `SharedProjectModal` (only DETAIL/INTEGRATIONS); a new constant adds none.

### Architecture and Layers Affected
Routing (router.tsx, constants/routes.ts) -> page (ProjectDetailsPage, ProjectDetailsNavigation) -> section component (new ProjectAuditSection in `projectsManagement/`, per sibling `ProjectBudgetsSection`/`ProjectIntegrationsSection`) -> store (`projectActivityEvents.ts`, unchanged) -> shared presentation util -> shared UI (Table, Pagination).

### Integration Points
Backend `v1/projects/{instanceId}/activity-events` and `/metadata`; `project.project_instance_id` from `ProjectDetail` (optional field); `userStore` flags isAdmin/isMaintainer/isAuditor/applicationsAdmin.

### Patterns and Conventions
Sections receive `projectName`/`project` props and manage their own loading; page keeps sections mounted. Guides: loading P0 guide for components/state, `.ai-run/guides/architecture/routing-patterns.md` for adding routes.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (routing-patterns, component-patterns, state-management, testing-patterns, styling-guide). Not read in depth by this run.

### Architectural Decisions
None found beyond inline comments cited above.

### Derived Conventions
Per-tab route + Component: ProjectDetailsPage; tab visibility via `getVisibleTabs`; section-owned data loading.

---

## 4. Testing Landscape

### Existing Coverage
- `ProjectDetailsPage.test.tsx` (History suite ~702-755 must be rewritten to Audit-tab assertions; per-role user objects include isAuditor).
- `ProjectActivityHistoryModal.test.tsx` (delete with modal).
- `utils/__tests__/activityEventPresentation.test.tsx`; `Pagination/__tests__/Pagination.test.tsx`; `Table/__tests__/Table.test.tsx` and siblings; `ProjectMembersPerPageRefresh.integration.test.tsx` also renders ProjectDetailsPage.

### Testing Framework and Patterns
Vitest + Testing Library (`test.projects` in vite.config.ts); `useSnapshot` returns live store in unit harness (setupTests.unit.ts).

### Coverage Gaps
No tests for the Audit tab, `getEventChangeRows`, `getAdditionalAttributeRows`, Pagination "of N items", or route/enum additions.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
`src/router.tsx`, `src/constants/routes.ts`.

### Feature Flags and Deployment Concerns
No flag gates the history feature; Models route is guarded by `PROJECT_MODEL_OVERRIDE`; backend `recording_enabled` in metadata drives the "recording disabled" state.

---

## 6. Risk Indicators

- Handoff diff/stat and DEVELOPER_HANDOFF.md not read (no shell in this run): conflict list in ProjectDetailsPage/router/routes/presentation is unverified; run the git commands first.
- `Table.pagination.totalCount` already means lazy select-all total; forwarding it to Pagination may alter other tables (Consumers section).
- `forceRerender` exists because of the `useSnapshot` unit-harness behaviour; removing it may break section tests (modal Test describe "unmount safety").
- `getEventAttributeRows` currently exposes every attribute (incl. correlation_id, currency) to ActivityEventsPage as well; the ignore-list sits only in the new helper unless the shared one is changed (task fix 4).
- `project_instance_id` optional: Audit tab condition must handle absent id.
- Speculative: unauthorised direct URL to `/audit` falls to the "You do not have access" branch only if the tab is excluded from `visibleTabs`.
- Maintainer permission reinstated is a spec-pending decision; History suite currently asserts maintainer allowed and auditor denied.

---

## 7. Summary for Complexity Assessment

The change touches routing (router.tsx, routes constants), the project details page and navigation, one new section component plus deletion of the history modal and its large test, the shared presentation util, and the shared Pagination/Table components. The data layer (store, types, endpoint) already supports server-side filter/sort/pagination, so no store or backend change is evident; the work is UI and porting a cherry-pick from a different base.

Novelty is low: the pattern of one route + enum entry + section per tab is well established. Main uncertainty is the unseen handoff diff and the shared-component effect of totalCount (Table already uses that field for another purpose). Test posture: existing coverage of the modal and the History button is detailed and is being replaced; new tests are needed in five areas.

Key risks: unverified cherry-pick conflicts, shared Table/Pagination blast radius, the unit-harness `useSnapshot` quirk, and ActivityEventsPage compatibility with presentation changes.

---

## 8. External References

- `git show a43a9501d8` and `DEVELOPER_HANDOFF.md` on origin/ux/EPMCDME-17817-audit-handoff: unresolved in this run (no shell/git tool available); the file is not in the working tree. Facts from it (stat, six-column design, token names, helper names getEventChangeRows / getAdditionalAttributeRows) are taken from task_context only.
- Jira comment on EPMCDME-17817: not accessible; unverified.
