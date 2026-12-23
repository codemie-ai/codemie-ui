# Technical Research

**Task**: users admin csv-export
**Generated**: 2026-12-21
**Research path**: codegraph

---

## 1. Original Context

task_context: EPMCDME-18580 [UI] Export Selected Users as CSV (Users Page) — frontend task in codemie-ui (https://jiraeu.epam.com/browse/EPMCDME-18580).
Requirements/acceptance criteria are in the approved story: C:\Users\Anton_Tomashevskyi\source\epam\docs\EPMCDME-16745\18580-sdlc-story-story.md (read it in full and treat it as the task requirements). Parent story: C:\Users\Anton_Tomashevskyi\source\epam\docs\EPMCDME-16745\16745-sdlc-story-story.md. A prior product-owner analysis exists at C:\Users\Anton_Tomashevskyi\source\epam\docs\EPMCDME-16745\18580-sdlc-analysis-technical-analysis.md — usable as a hint only; verify every claim against the code.
Backend contract (EPMCDME-18579, not merged): approved spec and plan in C:\Users\Anton_Tomashevskyi\source\epam\codemie-dev\codemie\docs\superpowers\tasks\2026-12-16-EPMCDME-18579-admin-user-csv-export\ ; implementation on branch EPMCDME-18579_admin-user-csv-export in C:\Users\Anton_Tomashevskyi\source\epam\codemie-dev\codemie — the code on that branch is the source of truth for the API contract (endpoint, request/response, headers, filename, errors, limits). Read it with git show / git -C against that branch; do not check it out or modify it.
Read the relevant .ai-run/guides/ in codemie-ui before concluding where changes belong.
feature_area: users admin csv-export

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: administrator picks users on the Users page and runs a bulk action.
- `src/pages/settings/administration/UsersManagementPage.tsx:144-179` — `useTableSelection` with `onFetchAll` = `userStore.getUsers({page:0, perPage: totalCount, filters: effectiveFilters})` (one request, all matching users, objects not ids). `selection` is passed to Table only when `isAdmin`; the `select` column is dropped for non-admins (`:489-495`). Maintainers/auditors get no selection.
- `UsersManagementPage.tsx:523-533` — Bulk Actions container hidden by CSS (`hidden: !hasSelection`); `<UsersManagementBulkActions>` rendered only `isAdmin`, props `selectedUsers`, `refresh=refreshFromFirstPage`, `onClearSelection`, `canManageBudgets`, `membershipLocked=idpLocked`. `hasBulkSelection = isAdmin && selected.length > 0` (`:70`).
- `usersManagement/components/UsersManagementBulkActions.tsx:73-99` — menu items built from `membershipLocked` (hides Assign/Unassign project) and `canManageBudgets` (adds 3 budget items); `ChangeRole` item commented out (`:75`). `if (bulkActionItems.length === 0) return null` (`:99`): with IdP lock and no budget rights the whole button is not drawn. State `activePopup` union of 6 popup keys (`:36-42`); popups rendered below, `closePopup(shouldRefresh)` refreshes and sets null.
  - Consumers: `UsersManagementPage.tsx:525`; test `usersManagement/components/__tests__/UsersManagementBulkActions.idp.test.tsx`.
- Bulk popups in `usersManagement/components/bulkPopups/` (`UnassignBudgetsPopup.tsx`: `Popup` with `header`, `submitText`, `submitDisabled={isSubmitting}`, `onSubmit`, error only `console.error`).

Purpose B: show the filters that scope "Select All".
- `usersManagement/constants.ts:18-32` — `UsersManagementFilters {search, projects[], budgets[], platform_role, is_active}`; `FILTER_INITIAL_STATE`.
- `usersManagement/hooks/useUsersManagementFilters.ts:41-59` — filters restored from saved storage (`getFilters(FILTER_ENTITY.USERS_MANAGEMENT)`) or URL seed; so saved filters narrow Select All silently. Page derives `effectiveFilters` (`UsersManagementPage.tsx:115-122`; budgets emptied unless `canViewBudgets`). `checkEmptyFilters` in `@/utils/filters` is used by `UsersManagementFilters.tsx:68` to decide emptiness. Label maps: `PLATFORM_ROLE_OPTIONS`, `STATUS_OPTIONS` are module-private in `UsersManagementFilters.tsx:35-47`; `USER_TYPE_LABELS` in `@/constants/user`.
- Not in `selected`: the page passes only `selected` users to the bulk component, not `effectiveFilters`; the filters would have to be passed down (the component currently has no filter prop).

Purpose C: download a file from an authenticated endpoint.
- `src/utils/api.ts:377-439` `api.downloadFileStream(url, type?, fileName?, onSuccessHeaders?)` — method hard-coded `'GET'` (`:389`), no body; on `!response.ok` it does `response.json()`, `this.handleError(body)`, returns `false` (no throw); any exception is caught, `toaster.error`, returns `false`. Name from `fileName` arg else `Content-Disposition` (`parseContentDispositionFilename`, `sanitizeFileName` `:55-88`); saves via `saveAs`. Consumers: `chatsStore.exportChat` (`src/store/chats.ts:942-957`, GET with query string), `src/store/files.ts`, `src/store/hostedApplications.ts`, plus others (blast radius listed 244+ callers for `userStore`; `downloadFileStream` callers not fully enumerated).
- `api.post(url, body, options)` `src/utils/api.ts:204` returns `Response` (throws failed response with `parsedError`, per `putBinary` handling at `:244-252`; handleError toast unless `skipErrorHandling`). No existing POST-with-body download helper found.
- `src/components/markdown/tokens/MermaidDiagram.tsx:81` — private `downloadFile(blob, filename)` anchor/objectURL helper (not exported).
- `src/pages/chat/components/ChatHeader/ChatHeaderDownloadConversationButton/ExportConversationPopup.tsx` — closest sibling dialog: `Popup` with `footerContent`, `Checkbox` (`@/components/form/Checkbox`), `isExporting` state, `handleClose` blocked while exporting, Export button `isLoading`/`disabled`; closes with `onHide()` after the call regardless of success (does not stay open on failure).
- `ImportUsersModal.tsx:199-205` — only existing CSV in this page area: client-built template download via data URL (`users_template.csv`). No user export/CSV download for the Users page exists.

Purpose D: dialog conventions.
- `.ai-run/guides/patterns/modal-patterns.md`: use `@/components/Popup` only; `busy` prop blocks dismissal and shows loading on default submit; `busyHint`; `submitDisabled`; `footerContent` for custom footer; extract hook if >100 lines.

Other touched code: `src/store/user.ts` (`userStore`, `getUsers`, `bulkSetBudgets`; admin bulk calls live here; tests `src/store/__tests__/user.bulkActions.test.ts`); `src/types/entity/user.ts` (`UserListItem`, `GetUsersResponse:95`).

### Decisions Already in the Code
- Bulk popups live in `usersManagement/components/bulkPopups/`, are opened by a single `activePopup` union in `UsersManagementBulkActions` (convention).
- Selection holds full `UserListItem` objects fetched in one `perPage: totalCount` request, not ids; other page (`ProjectMembersManager.tsx:530-545`) fetches in pages of 100 instead. Reason: none found. Task needs ids only (`selected.map(u => u.id)` pattern already used `UsersManagementBulkActions.tsx:94`).
- Store methods do API calls; components call store (`UnassignBudgetsPopup` -> `userStore.bulkSetBudgets`). Popups swallow errors to console in bulk popups; toast comes from `api` `handleError` unless `skipErrorHandling`.
- `downloadFileStream` is GET-only and signals failure by returning `false` after showing a toast (stored for GET exports; the task needs POST with JSON body and an error the dialog can display).
- Admin check on this page is `currentUser.isAdmin`; `isMaintainer`/`isAuditor` are independent flags (`UsersManagementPage.tsx:102-104`, `store/user.ts:154-156`). A maintainer has `isAdmin` forced true by the backend (per backend spec `user.py:119-140`), yet the page uses `isAdmin` to show selection (see Task Statements).

### Task Statements Checked Against the Code
- "Maintainers and auditors get no selection and no bulk actions" — **contradicted in part / unverified**: the page gates on `isAdmin` only (`UsersManagementPage.tsx:174,490,524`); backend spec says only `is_maintainer` forces `is_admin`, and the FE reads `is_admin` from `v1/user`. Whether a maintainer's `isAdmin` is true is a backend fact (not verifiable here); the backend export endpoint refuses maintainers and admin+auditor (spec "Access"), so an admin+auditor or maintainer with `isAdmin=true` would see the menu and get 403. AC9 wording ("not a platform administrator") vs backend "admin and not maintainer and not auditor" is a gap to check.
- "Bulk menu holds 0 to 5 items" — holds (`UsersManagementBulkActions.tsx:76-88`: 0, 2, 3, 5; 4 is impossible).
- "when it would be empty the button is not drawn at all" — holds (`:99`); keeps this early return in place — AC1 needs it changed.
- "Select All takes every user matching active filters and search; filters from earlier visit restored" — holds (`UsersManagementPage.tsx:147-153`, `useUsersManagementFilters.ts:41-59`).
- "Bulk actions open a popup with header, submit and disabled state; failed requests show a toast" — holds (`UnassignBudgetsPopup.tsx`, `api.handleError`).
- "Files are saved through an authenticated download helper that reports an error and saves nothing when response fails" — holds for `downloadFileStream` (`api.ts:395-399`) but it is GET-only; "needs a request with a body" holds.
- "No user export or CSV download exists on this page" — holds (searched `csv`, `export`, `download` in users pages).
- Mechanism kept in place: `if (bulkActionItems.length === 0) return null` (consumer: only `UsersManagementPage.tsx:525`); `downloadFileStream` GET signature (consumers: `chatsStore.exportChat`, `filesStore`, `hostedApplicationsStore`, others).
- D2 "Select All resolved to ids before dialog opens" — holds: `selected` already full objects with ids after Select All.
- AC4 ">100 users": the existing Select-All fetch uses a single `perPage: totalCount` request; whether the users endpoint accepts perPage above 100 is not verified here (`ProjectMembersManager` uses 100-per-page parallel pages).

### Consumers of Changed Contracts
- `UsersManagementBulkActions` props/early return: one caller, `UsersManagementPage.tsx:525`; test `UsersManagementBulkActions.idp.test.tsx` (asserts menu behaviour under IdP lock — a changed "empty menu" rule affects it).
- `api.downloadFileStream` if extended: callers `src/store/chats.ts:952`, `src/store/files.ts`, `src/store/hostedApplications.ts` (plus tests `src/utils/__tests__/api.test.ts`, `src/store/__tests__/files.test.ts`, hosted-application integration tests). Not searched exhaustively.
- Not changed by the task: `useTableSelection` (NG4).

### Architecture and Layers Affected
Pages (`pages/settings/administration/...`), store (`store/user.ts`), shared API client (`utils/api.ts`), types (`types/entity/user.ts`), shared Popup/Checkbox/Input components.

### Integration Points
Backend `POST /v1/admin/users/export` (per backend spec, branch implementation not read — see Section 8). `userStore` + `api` client; `appInfoStore` (IdP lock); `useTableSelection`.

### Patterns and Conventions
Valtio store methods with `api.*`; `Popup` modal (guide); colocated `__tests__`; Apache license header on files; `FC` components with default export.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (AGENTS.md routing): `patterns/modal-patterns.md` (read in part), `components/component-patterns.md`, `patterns/state-management.md`, `development/api-integration.md`, `testing/testing-patterns.md`, `testing/local-verification.md` — not all read; relevant ones to read before spec.

### Architectural Decisions
None recorded for downloads; `api.ts:374` comment documents `downloadFileStream` content-type behaviour.

### Derived Conventions
See Section 2.

---

## 4. Testing Landscape

### Existing Coverage
- `usersManagement/components/__tests__/UsersManagementBulkActions.idp.test.tsx` — menu under IdP lock.
- `administration/__tests__/UsersManagementPage.createUserButton.test.tsx`, `...userStatus.test.tsx`, `UsersManagementStatus.integration.test.tsx`, `UsersManagementSpending/ExactMember/DefaultProject.integration.test.tsx`.
- `usersManagement/hooks/__tests__/useUsersManagementFilters.test.ts`, `components/__tests__/UsersManagementFilters.test.tsx`.
- `src/store/__tests__/user.bulkActions.test.ts` — store bulk calls.
- `src/utils/__tests__/api.test.ts` — api helpers.
- Sibling for dialogs: `projectsManagement/__tests__/ImportUsersModal.test.tsx`; `ProjectMembersBulkActions.membershipLock.test.tsx`.

### Testing Framework and Patterns
Vitest (`vite.config.ts` `test.projects` per AGENTS.md) with React Testing Library; version not checked.

### Coverage Gaps
No test of the non-admin (maintainer/auditor) hiding of selection on the Users page found by name (searched names only); no test for any download from this page.

---

## 5. Configuration and Environment

### Environment Variables
None found specific to this feature. `api.BASE_URL` used by download helper.

### Configuration Files
`vite.config.ts` (tests), `biome.json` (lint), `.gitleaks.toml`.

### Feature Flags and Deployment Concerns
`useBudgetManagementEnabled` gates budget items; `appInfoStore.idpManagedEnabled` gates membership items. No flag exists for export.

---

## 6. Risk Indicators

- Backend contract not fully verified: the branch `EPMCDME-18579_admin-user-csv-export` was not readable with the tools available (no git access); only spec.md, plan.md, decisions.jsonl were read. Filename, exact error body shape and final batch/limit values must be checked with `git -C ... show` before spec.
- Existing mechanism for the same purpose kept in place: bulk menu hidden when empty (`UsersManagementBulkActions.tsx:99`) — see Task Statements.
- `downloadFileStream` is GET-only and returns `false`/toasts instead of throwing; AC7/AC8 need in-dialog error and retry. Shared by several stores (Consumers).
- Visibility gate mismatch: page uses `isAdmin`; backend refuses maintainers and admin+auditor. Spec says "non-admin sees nothing" (AC9).
- Backend spec: no id cap; Projects cell joined with plain `;` (ambiguous if name contains `;`) — UI only downloads.
- Speculative: filters summary needs filter labels that are module-private in `UsersManagementFilters.tsx`, and filters are not available to the bulk component today.
- Speculative: Select All at large totals relies on one `perPage: totalCount` call that is already the existing behaviour.
- Dialog sibling `ExportConversationPopup` closes regardless of result; copying it would contradict AC8.

---

## 7. Summary for Complexity Assessment

The change touches the Users admin page (`UsersManagementPage.tsx`, `UsersManagementBulkActions.tsx`, a new bulk popup beside `bulkPopups/`), the `userStore`, and the shared API client (`src/utils/api.ts`), because the only authenticated file downloader is GET-only. Layers: page/component, store, shared utils. File surface is roughly 4-6 files modified or added plus tests.

Nothing novel: Popup, Checkbox, bulk-popup wiring, and `saveAs`-based download exist. The novel parts are a POST-with-body download that surfaces failure to the caller, changing the empty-menu rule while keeping it for non-export cases, and passing filters down to the dialog. Test posture is good for the page and bulk menu; there are no tests for downloads from this page. Key risks are the unread backend branch, shared `downloadFileStream` consumers, and the admin/maintainer/auditor gating mismatch.

---

## 8. External References

- `C:\...\EPMCDME-16745\18580-sdlc-story-story.md` — resolved, read in full. Facts: AC1-AC10 (menu entry shown even when menu would be empty; dialog shows count, active filters/search or none, file name field, checkboxes Name/Email/User Type/Projects all checked; `.csv` appended when missing; empty name -> `users-export` plus date; Confirm disabled with no field; busy state, no second submit; failure keeps dialog open with error and retry, no file; non-admin sees no selection/bulk/export; tests listed). Decisions D1-D4. Out of scope NG1-NG5.
- Parent story and PO analysis: named, not read (hints only).
- Backend `spec.md` (resolved, read): `POST /v1/admin/users/export`; body `{user_ids: string[] (min 1, duplicates collapsed), fields: ["name","email","user_type","projects"] (min 1; unknown -> 422), extra keys forbidden}`; 200 `text/csv; charset=utf-8`, `Content-Disposition: attachment`, `Cache-Control: no-store`; columns Status first then fixed order Name, Email, User Type, Projects; rows in request id order; access `is_admin and not is_maintainer and not is_auditor` else 403; unknown ids -> 404 with `missing_user_ids` (capped at 20 plus total, per plan); empty ids/no field/unknown field 422; failures non-2xx with safe message (500); no id cap unless Task 6 sets one; whole CSV built in memory; Projects cell names joined by plain `;`.
- Backend `plan.md` and `decisions.jsonl` (resolved, read in part): `EXPORT_BATCH_SIZE = 1000` (server-side), D4 measured at 5,000 users, no cap added; a later code-review round and verification round are recorded. Whether the Content-Disposition carries a filename is not stated in the files read.
- Backend branch code `EPMCDME-18579_admin-user-csv-export`: **unresolved** (no git access in this run).
