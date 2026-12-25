# Technical Research

**Task**: `codeminions admin sessions snapshots customer-configuration`
**Generated**: 2026-12-23T16:05:18Z
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-19290 — CodeMinions Basic Admin (codemie-ui scope)

Story:
As a global or project administrator, I want to find and manage CodeMinions sessions and snapshots within my authority so that I can release resources, prevent unwanted work from resuming and verify what actually stopped.

Acceptance Criteria:
- AC1: Given CodeMinions is enabled, when a Maintainer, Global Admin, Project Admin or Auditor opens Settings -> Administration -> CodeMinions, then Sessions opens by default and Snapshots is the only other tab. Maintainers and Global Admins have identical full access across all projects, including unassigned sessions. Auditors have read-only access across the same scope. Project administrators see only projects they administer.
- AC2: Given an ordinary user, an Auditor attempting a write or a project administrator outside the target scope, when they try to discover or change protected data through filters, counts, links, direct requests or mixed selections, then unauthorized data is neither disclosed nor changed. Permissions are checked again at execution. Only Maintainers and Global Admins can modify unassigned sessions or their snapshots. Project administration alone grants no access to session configuration, events or approvals, even within an administered project. Owners retain their independent access.
- AC3: Given authorized sessions, when an authorized viewer opens Sessions, then each row shows session ID, project name, CodeMinion name, initiator, status, start and update times and latest snapshot status. The viewer can combine project, initiator, CodeMinion, status, start date range and session ID filters, clear them and page through results.
- AC4: Given a session, when the viewer chooses View snapshots, then Snapshots opens filtered by that session ID. Selecting the session ID returns to its row in Sessions. Opening a filtered URL restores its tab and filters within the viewer's current permissions.
- AC5: Given sessions across pages, when an authorized operator selects individual rows, a page or all matching sessions, then the selection count and scope are explicit. Changing filters clears stale selections. Stop selected and Revoke selected apply only to confirmed eligible sessions across the selected pages.
- AC6: Given one or more eligible sessions, when an administrator confirms Stop, then active work including background work ends, compute is released and the owner may continue from a retained recovery snapshot while eligible. Stop does not wake a sleeping session or promise recovery without a usable snapshot.
- AC7: Given running, starting, sleeping or stopped sessions, when an administrator confirms Revoke, then the affected sessions permanently lose continuation rights, pending approvals close, running work including background processes terminates and no new recovery snapshot is created. Late events cannot restart revoked work. Revocation alone does not block a new session.
- AC8: Given a Maintainer or Global Admin with any filters or selection, when they choose Stop all sessions or Revoke all sessions, then confirmation explicitly covers all projects and pages regardless of filters, shows the eligible count and warns that new sessions can still start if enabled. Revoke all includes previously stopped resumable sessions. Project administrators can select all matching within their scope but cannot invoke installation-wide actions.
- AC9: Given any Stop or Revoke action, when confirmation opens, then it identifies the target or count and scope and explains irreversibility for Revoke. Cancel changes nothing. Sessions newly matching after confirmation are excluded.
- AC10: Given a partial failure or delayed shutdown, when the administrator checks the outcome, then completed, pending, skipped and failed targets are distinguishable. A revocation marker alone does not count as confirmed shutdown. Unfinished actions can be retried without repeating successful work, including after the feature is disabled by a Maintainer or Global Admin.
- AC11: Given authorized snapshots, when an authorized viewer opens Snapshots, then they can filter by project, initiator, session ID and state and see snapshot ID, session ID, project, CodeMinion, initiator, creation time, reason and state on paginated results.
- AC12: Given an individual snapshot, when an authorized operator chooses Delete, then confirmation identifies the snapshot and warns that deletion is irreversible and can prevent continuation. Cancel preserves it. A successful deletion removes its recovery option. A conflicting operation or failure is reported without showing false success.
- AC13: Given a Maintainer or Global Admin, when they open Customer Configuration, then the CodeMinions card always offers Manage sessions and snapshots and explains that switching off leaves existing work running. The link opens Sessions even with the feature off. Other configuration cards without links remain unchanged.
- AC14: Given the global flag is off, when users try to start, wake or continue CodeMinions work, then those requests are blocked. Switching off alone neither stops nor revokes existing sessions. The CodeMinions navigation entry is hidden for everyone regardless of session count.
- AC15: Given the flag is off, when a Maintainer or Global Admin follows the configuration link or a direct URL, then both tabs and their actions remain available with a disabled-state notice, including after a service restart. Project Admins and Auditors lose access even through saved URLs, previously open pages and direct requests. Re-enabling restores normal role-based access without reversing revocations.
- AC16: Given a session with a saved task, when any authorized user lists sessions, requests session details, or stops or revokes sessions individually or in bulk, then every response omits the `task` field entirely and never echoes the initial prompt in results or errors.
- AC17: Given CodeMinions is enabled, when an Auditor uses Sessions or Snapshots, then they can browse, filter and follow links across all projects, including unassigned sessions. They see operational metadata only. Stop, Revoke, retry, snapshot deletion, bulk actions and configuration changes are unavailable. Direct write requests are denied without side effects.

Out of Scope:
- NG1: Dedicated kill switch, persistent user blocks, automatic shutdown on a flag change and visibility based on running session count.
- NG2: Changes to Projects management or a project shortcut.
- NG3: Global defaults, quota and member overrides, sandbox sizing and idle settings.
- NG4: Session transcripts, event and approval inspection, acting on behalf of owners, custom reason notifications, diagnostics, dashboards and the Action audit feature.
- NG5: Bulk snapshot deletion, manual snapshot creation or restoration and retention policy changes.

Decisions:
- D1: Administrative API and Settings -> Administration -> CodeMinions with Sessions and Snapshots as drawn in `/Users/yanaasadchaya/orca/workspaces/codeminions/docs/stories/2026-12-18-basic-admin/mockup.html`. Use native CodeMie controls in implementation.
- D2: Maintainers and Global Admins can perform all actions, including Stop all and Revoke all. Project Admins can stop and revoke individually or in bulk and delete individual snapshots within their projects. Auditors have read-only access.
- D3: Disable the existing global flag to prevent starts and resumes, then explicitly revoke all sessions. Keep direct administration available to Maintainers and Global Admins only while disabled.
- D4: Support an optional internal link in configuration declarations and display it on the CodeMinions card for Maintainers and Global Admins.
- D5: Freeze confirmed targets, recheck access and distinguish pending cleanup from completion.
- D6: Omit `task` from administrative session responses for all roles. Retain the stored value internally.

Deployment note: Backend (`codemie`) and UI (`codemie-ui`) are released together; change contracts directly with no backward-compatibility shims.

Reference mockup: `/Users/yanaasadchaya/orca/workspaces/codeminions/docs/stories/2026-12-18-basic-admin/mockup.html`.

---

## 2. Codebase Findings

**Repo stack**: TypeScript + React 19 + Vite 8 + Valtio + React Router v7 (`react-router`) + PrimeReact 10 + Tailwind CSS; Vitest 5 (`jsdom`, `node`, `integration`) + Biome. Top-level dirs include `src/`, `.ai-run/`, `docs/`, `scripts/`, `mock-server/`, `biome-plugins/`.

### Existing Implementations

**Purpose: Navigate to CodeMinions administration under Settings -> Administration (AC1, AC14, AC15)**
- `src/pages/settings/tabs.tsx:78-164,166-290` — `buildAdministrationChildren` / `getNavigationTabs` build the Settings sidebar. Accepts `isAdmin`, `awsSupported`, `isMaintainer`, `isProjectAdmin`, `isAuditor`, `isPlatformAdmin`. Currently has **no** CodeMinions tab. `isProjectAdmin` is accepted (`tabs.tsx:65,170,229`) but never read inside `buildAdministrationChildren`.
- `src/pages/settings/components/SettingsLayout.tsx:43-50` — sole production caller of `getNavigationTabs`; passes `isAdmin = user?.isAdmin || user?.isMaintainer || false`, `isPlatformAdmin = user?.isAdmin ?? false`, `isMaintainer = user?.isMaintainer ?? false`, `isProjectAdmin = (user?.applicationsAdmin?.length ?? 0) > 0`, `isAuditor = user?.isAuditor ?? false`. Calls `appInfoStore.fetchCustomerConfig()` on mount (`SettingsLayout.tsx:37-39`).
- `src/constants/index.ts:92-117` — `SettingsTab` enum (no CodeMinions entry).
- `src/router.tsx:644-850` — `settingsRoutes` statically imports all Settings admin pages; no CodeMinions admin route exists.
- `src/components/Navigation/Navigation.tsx`, `NavigationAssistants.tsx`, `NavigationLink.tsx` — checked; contain **no** CodeMinions navigation entry.

**Purpose: Administer CodeMinions sessions and snapshots (list, filter, stop, revoke, delete, retry) (AC1–AC12, AC16–AC17)**
- None found for sessions or snapshots. Searched `src/` for `codeminion|code.?minion`, `v1/admin/codeminions`, `snapshot`.
- Closest existing CodeMinions API/store code (project enablement & public host groups only):
  - `src/store/codeminions.ts:30-67` — `CodeMinionsClient` and `codeminionsClient` wrapping `v1/codeminions/projects/:project`, `v1/admin/codeminions/projects`, `v1/codeminions/public-host-groups`. Uses `{ skipErrorHandling: true }` so `parsedError.details.reason` propagates. Switches to mock when `import.meta.env.VITE_CODEMINIONS_MOCK === 'true'`.
  - `src/store/codeminionsMock.ts:52-87` — `createMockCodeMinionsClient` (localStorage-backed mock for project enablement and host groups only).
  - `src/store/codeminionsAdmin.ts:38-87` — `codeminionsAdminStore` + `save(project, enabled)` for project enablement only. Consumers: `src/pages/settings/administration/projectsManagement/hooks/useCodeMinionsEnablement.ts:18` and `ProjectsManagementFull.editFlow.test.tsx:20`.
  - `src/types/entity/codeminion.ts:16-94` — types for config, project enablement, public host groups, approvals; no session/snapshot admin types.

**Purpose: Gate access by role and global `features:codeminions` flag (AC1, AC2, AC14, AC15, AC17)**
- `src/constants/featureFlags.ts:30` — `FEATURE_FLAGS.CODEMINIONS = 'features:codeminions'`.
- `src/utils/featureFlags.ts:58-60` — `isCodeMinionsEnabled()` (non-reactive; returns `false` when `!appInfoStore.isConfigFetched`).
- `src/pages/chat/hooks/useAssistantFeatures.ts:167-170` — `useCodeMinionsEnabled()` (reactive Valtio hook; lives here, **not** in `src/hooks/useFeatureFlags.ts`).
- `src/store/codeMinionsFlag.ts:28-64` — `codeMinionsEnabledNow()` / `codeMinionsEnabledWhenReady()` (remembers last value during config refetch; timeout falls back to `false`).
- `src/components/FeatureGuard.tsx:47-62` — route guard throwing 404 when flag(s) are off. Used at `src/router.tsx:208-211` for `assistants/codeminion/new`, and on Marketplace Management (`src/router.tsx:793`). Has no role exception.
- `src/components/PlatformAdminGuard.tsx:30-35` — route guard throwing 404 unless `user.isAdmin` (blocks maintainers, project admins, auditors).
- `src/pages/settings/administration/marketplaceManagement/MarketplaceManagementLayout.tsx:86-93,167` — in-component guard pattern: `canAccess = Boolean(user?.isAdmin || user?.isMaintainer)` redirects to `/settings/administration` with toast; renders `null` until allowed so child loaders do not fire.
- `src/store/user.ts:154-174` & `src/types/entity/user.ts:18-41` — `userStore.user` exposes `isAdmin`, `isMaintainer`, `isAuditor`, `applicationsAdmin` (string array of administered project names), and `projects` (`UserAssignedProject[]` with `is_project_admin`).

**Purpose: Render dynamic Customer Configuration cards with optional link (AC13, D4)**
- `src/types/entity/customerConfiguration.ts:34-41` — `SettingDeclaration` has `{ component_id, label, description, overridden, value, fields }`. No link field exists.
- `src/store/customerConfiguration.ts:25-91` — `customerConfigurationStore` (`indexSettings`, `saveSetting`, `resetSetting` against `v1/config/declarations`).
- `src/pages/settings/administration/components/SettingCard.tsx:30-103` — renders `header` (title, description, Overridden / Default badge), `SchemaForm`, and `footer` (`Save`, conditional `Reset to default`). Preserves unsaved edits via `JSON.stringify(setting.value)` comparison. Shared by:
  - `src/pages/settings/administration/CustomerConfigurationPage.tsx:151` (`canEdit = isAdmin || isMaintainer`, filters out `MARKETPLACE_CONFIG_KEYS`, refreshes both `customerConfigurationStore.indexSettings()` and `appInfoStore.refetchCustomerConfig()`).
  - `src/pages/settings/administration/marketplaceManagement/MarketplaceSettingsTab.tsx:48` (filters to `MARKETPLACE_TAB_KEYS`).

**Purpose: Reusable admin table, tabs, URL filters, cross-page selection, date range, and confirmations (AC3–AC5, AC9, AC11–AC12)**
- `src/components/Tabs/Tabs.tsx` — URL-driven tab strip pattern used by `MarketplaceManagementLayout.tsx:172-183` (with optional count badges via `TabLabel`).
- `src/components/Table/Table.tsx:231-307` & `src/components/Table/BulkActions.tsx:30-57` — table with lazy pagination, `onSelectAllChange`, `isRowSelectable`, and bulk bar.
- `src/hooks/useTableSelection.ts:32-85` — tracks `selected`, `isAllSelected`, `onSelectRow`, `onSelectAllChange(checked)` with optional `onFetchAll`. Consumers: `UsersManagementPage.tsx:144`, `useAssistantsPage.ts:143`, `useCleanupPage.ts:111`, `CostCenterProjectsManager.tsx:229`, `ProjectMembersManager.tsx:634`. Does **not** auto-clear on filter change; computes `isAllSelected = newSelection.length === totalCount`.
- `src/components/ConfirmationModal/ConfirmationModal.tsx:24-113` — supports `confirmButtonType={ButtonType.DELETE}`, `confirmTestId`/`cancelTestId`, `confirmDisabled`, `children` (e.g. `InfoWarning`).
- `src/components/form/DatePicker/DatePicker.tsx` — used for date range filters in `ActivityEventsPage.tsx:303,313`.
- `src/hooks/useSearchParams.ts:26-98` — persists URL query params in `sessionStorage` keyed by pathname (restores stored filters when URL has no query string); native `react-router` `useSearchParams` does not persist to `sessionStorage`.
- `src/pages/settings/administration/marketplaceManagement/components/TableLoadErrorBanner.tsx` — retry banner for failed table loads (reused by `CohortsManagementPage.tsx:314`).
- `src/components/InfoWarning/InfoWarning.tsx` — inline warning/info callout.

**Other touched code**
- `src/constants/routes.ts` — route ID/path constants (contains `NEW_CODEMINION`, `MARKETPLACE_MANAGEMENT_PATH`, `COHORTS_PATH`).
- `src/constants/configKeys.ts:19-57` — `CONFIG_KEYS` and `MARKETPLACE_CONFIG_KEYS`.
- `src/pages/settings/administration/CohortsManagementPage.tsx` — latest admin list page precedent (commit `337d29099`), using `Table`, `MultiSelect`, `ConfirmationModal`, `TableLoadErrorBanner`, and `useCohortsFilters`.

### Decisions Already in the Code

- **Convention — `codeminionsClient` separates chat from admin endpoints**: `src/store/codeminions.ts:26-29` and `src/store/__tests__/codeminions.node.test.ts:92-106` enforce that chat sessions use conversation endpoints and `codeminionsClient` exposes no user-facing session methods (`listSessions`, `getSession`, `stop`, etc.). Alternative: separate admin client/store vs extending `codeminionsClient` (test must be accounted for).
- **Convention — `buildAdministrationChildren` ORs `isMaintainer` into `isAdmin`**: `src/pages/settings/components/SettingsLayout.tsx:44` passes `isAdmin = user?.isAdmin || user?.isMaintainer || false`, and `src/pages/settings/tabs.tsx:148-163` falls through to returning `projectsTab` for **every** non-admin, non-auditor user (including ordinary users). No branch currently checks `ctx.isProjectAdmin`.
- **Convention — `FeatureGuard` throws 404 with no role bypass**: `src/components/FeatureGuard.tsx:59`. Alternative for AC15 (flag off keeps access for Maintainer/Global Admin while blocking Project Admin/Auditor) does not exist yet.
- **Convention — `SettingCard` is shared by two pages**: `CustomerConfigurationPage.tsx:151` and `MarketplaceSettingsTab.tsx:48`. `SettingDeclaration` has no link property (`src/types/entity/customerConfiguration.ts:34-41`).
- **Convention — `useSearchParams` (`@/hooks/useSearchParams`) persists filters per pathname in `sessionStorage`**: `src/hooks/useSearchParams.ts:43-76`. Restoring from `sessionStorage` when URL has no query params differs from AC4's requirement to restore tab/filters from the opened URL (or clear when omitted).
- **Data shape — `useTableSelection` stores row objects (`TItem[]`), not IDs + scope**: `src/hooks/useTableSelection.ts:37`. Cross-page `onFetchAll` requires loading all matching items or replacing with an ID/filter-scope model.
- **Convention — Static route imports**: `src/router.tsx` imports all pages statically (no `React.lazy`).
- **Convention — Deployment/API**: `src/store/codeminions.ts:41` uses `{ skipErrorHandling: true }` so callers inspect `parsedError.details.reason`.

### Task Statements Checked Against the Code

- **"Settings -> Administration -> CodeMinions"** (AC1, D1) — **contradicted (not present today)**: no CodeMinions tab exists in `src/pages/settings/tabs.tsx` or `src/router.tsx`. Three unit tests explicitly assert `'codeminions_enablement'` is absent (`tabs.codeminions.test.tsx:76,89`, `tabs.auditor.test.tsx:150-151`, `tabs.admin.test.tsx:73`).
- **"The CodeMinions navigation entry is hidden for everyone regardless of session count"** (AC14) — **holds** for main app navigation (`src/components/Navigation/Navigation.tsx` has none) and **currently holds** for Settings -> Administration (no tab exists yet).
- **"NG2: Changes to Projects management or a project shortcut"** — **holds**; existing per-project enablement switch in `projectsManagement/` (`useCodeMinionsEnablement.ts`) stays untouched.
- **"D4: Support an optional internal link in configuration declarations"** — **contradicted (not present today)**: `SettingDeclaration` (`src/types/entity/customerConfiguration.ts:34-41`) and `SettingCard` (`src/pages/settings/administration/components/SettingCard.tsx`) have no link field or rendering.
- **"D1: mockup.html" reference** — **holds** (file exists and read; see Section 8). Note mockup uses hash-based URL state and includes an out-of-scope `Public host groups` textarea; `codemie-ui` uses browser history query params and native controls.
- **"Backend (`codemie`) and UI (`codemie-ui`) are released together"** — **unverified** (backend repo outside this checkout; backend endpoints/schemas for admin sessions, snapshots, bulk actions, retries, and declaration `link` field must be confirmed from backend spec or checkout).
- **AC6/AC7/AC10/AC16 backend execution guarantees** (process termination, pending approvals closure, no `task` field in responses, frozen targets, permission recheck at execution) — **unverified** from `codemie-ui` alone; enforced by backend API.

### Consumers of Changed Contracts

- **`getNavigationTabs` (`src/pages/settings/tabs.tsx:166`)**:
  - `src/pages/settings/components/SettingsLayout.tsx:43` (production caller — passes `isAdmin || isMaintainer` as first arg).
  - `src/pages/settings/__tests__/tabs.admin.test.tsx:39,79,99` — mocks `@/utils/featureFlags` **without** `isCodeMinionsEnabled`.
  - `src/pages/settings/__tests__/tabs.auditor.test.tsx:38,49,57,66,76,96,146` — mocks `@/utils/featureFlags` **without** `isCodeMinionsEnabled`.
  - `src/pages/settings/__tests__/tabs.codeminions.test.tsx:59` — mocks `@/utils/featureFlags` **without** `isCodeMinionsEnabled`.
  - `src/pages/settings/__tests__/tabs.customerConfiguration.test.tsx:37` — mocks `@/utils/featureFlags` **without** `isCodeMinionsEnabled`.
  - `src/pages/settings/__tests__/tabs.test.tsx:62` — mocks `@/utils/featureFlags` **without** `isCodeMinionsEnabled`.
- **`SettingDeclaration` (`src/types/entity/customerConfiguration.ts:34`) & `SettingCard` (`src/pages/settings/administration/components/SettingCard.tsx:30`)**:
  - `src/pages/settings/administration/CustomerConfigurationPage.tsx:151`
  - `src/pages/settings/administration/marketplaceManagement/MarketplaceSettingsTab.tsx:48` (must remain unchanged without links per AC13)
  - `src/pages/settings/administration/components/__tests__/SettingCard.test.tsx`
  - `src/pages/settings/administration/__tests__/CustomerConfigurationPage.test.tsx`
  - `src/pages/settings/administration/marketplaceManagement/__tests__/MarketplaceSettingsTab.test.tsx`
  - `src/store/__tests__/customerConfiguration.node.test.ts`
- **`codeminionsClient` (`src/store/codeminions.ts:65`)**:
  - `src/store/codeminionsAdmin.ts:21`
  - `src/pages/assistants/components/AssistantForm/CodeMinion/usePublicHostGroups.ts:18`
  - `src/store/__tests__/codeminions.node.test.ts:92-106` (explicitly asserts no `listSessions`/`getSession`/`stop` properties on `codeminionsClient`).
- **`SettingsTab` (`src/constants/index.ts:92`)**:
  - Used across `src/pages/settings/tabs.tsx` and `src/router.tsx`.

### Architecture and Layers Affected

- **Types/Contracts**: `src/types/entity/customerConfiguration.ts`, `src/types/entity/codeminion.ts` (or adjacent admin types).
- **Constants**: `src/constants/index.ts` (`SettingsTab`), `src/constants/routes.ts`.
- **Stores / API Clients**: `src/store/` (admin sessions/snapshots store & API client, plus optional mock support), `src/store/customerConfiguration.ts` (consumes declarations).
- **Routing & Navigation**: `src/router.tsx`, `src/pages/settings/tabs.tsx`, `src/pages/settings/components/SettingsLayout.tsx`.
- **Pages / Components**: `src/pages/settings/administration/` (new CodeMinions admin page with Sessions & Snapshots tabs, filters, bulk actions, confirmation/result UI), `src/pages/settings/administration/components/SettingCard.tsx`, `src/pages/settings/administration/CustomerConfigurationPage.tsx`.

### Integration Points

- Backend REST APIs: existing `v1/config/declarations`, `v1/admin/codeminions/projects`; new CodeMinions admin sessions/snapshots endpoints (not yet in `codemie-ui`).
- Frontend stores: `userStore` (`isAdmin`, `isMaintainer`, `isAuditor`, `applicationsAdmin`), `appInfoStore` (`configs`, `isConfigFetched`, `refetchCustomerConfig`), `customerConfigurationStore`.
- Feature flag: `FEATURE_FLAGS.CODEMINIONS` (`features:codeminions`) read via `useCodeMinionsEnabled()` (`src/pages/chat/hooks/useAssistantFeatures.ts:167`) or `isCodeMinionsEnabled()` (`src/utils/featureFlags.ts:58`).

### Patterns and Conventions

- Import routing primitives from `'react-router'` (not `'react-router-dom'`).
- Use `SettingsLayout` for every Settings -> Administration page.
- Use `Tabs` (`@/components/Tabs/Tabs`) for in-page tab strips, `Table` (`@/components/Table`) + `BulkActions` (`@/components/Table/BulkActions`) for tabular data/selection, `ConfirmationModal` (`@/components/ConfirmationModal`) for destructive confirmations, `DatePicker` (`@/components/form/DatePicker/DatePicker`) for date ranges, and `formatDateWithPattern` (`@/utils/helpers`) for timestamps.
- Use `{ skipErrorHandling: true }` on API calls where callers render structured errors (`parsedError.details.reason`).
- Follow license header rule (`EPAM Systems, Inc.`) checked by `npm run license-headers:check`.
- Biome (`npm run lint`) and native TS typecheck (`npm run typecheck`) enforce style and types.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `.ai-run/guides/README.md` — index of guides.
- `.ai-run/guides/architecture/routing-patterns.md` — React Router v7 layout, `FeatureGuard`, `useSearchParams` Variant A vs Variant B, static imports, route ID constants.
- `.ai-run/guides/testing/testing-patterns.md` — Vitest 5 three-project setup (`node`, `jsdom`, `integration`), `isolate: false` rules, `mockAPI`, `renderPage`.
- Also available under `.ai-run/guides/`: `architecture/architecture.md`, `development/api-integration.md`, `development/date-formatting.md`, `development/error-handling-patterns.md`, `development/security-patterns.md`, `patterns/modal-patterns.md`, `patterns/state-management.md`, `patterns/accessibility-patterns.md`.

### Architectural Decisions
- No inline `NOTE:`/`HACK:`/`ADR:`/`DECISION:` markers found in inspected files.
- Comment in `src/pages/settings/administration/CustomerConfigurationPage.tsx:56-60` documents display-only exclusion of `MARKETPLACE_CONFIG_KEYS`.
- Comment in `src/pages/settings/administration/marketplaceManagement/cleanup/useCleanupPage.ts:107-110` documents why Cleanup avoids cross-page `select all`.
- Comment in `src/pages/settings/tabs.tsx:149` documents why Maintainers receive `customerConfigurationTab`.
- Comment in `src/pages/settings/components/SettingsLayout.tsx` + `tabs.admin.test.tsx` / `tabs.codeminions.test.tsx` show prior decision to keep CodeMinions project enablement inside the Project modal rather than a top-level admin tab.

### Derived Conventions
- Admin pages check `user?.isAdmin || user?.isMaintainer` directly and render `null` while redirecting unauthorized users before mount-time loaders fire.
- Integration tests use `mockAPI(method, path, body)` + `renderPage('/settings/...')` with real Valtio reactivity.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/settings/__tests__/tabs.codeminions.test.tsx`, `tabs.admin.test.tsx`, `tabs.auditor.test.tsx`, `tabs.customerConfiguration.test.tsx`, `tabs.test.tsx` — test `getNavigationTabs` and `SettingsLayout` tab visibility per role/flag.
- `src/pages/settings/administration/__tests__/CustomerConfigurationPage.test.tsx` & `src/pages/settings/administration/components/__tests__/SettingCard.test.tsx` — unit tests for Customer Configuration page and `SettingCard`.
- `src/pages/settings/administration/marketplaceManagement/__tests__/MarketplaceSettingsTab.test.tsx` — confirms Marketplace Config tab renders `SettingCard`s.
- `src/store/__tests__/customerConfiguration.node.test.ts` & `customerConfiguration.integration.test.ts` — declarations API store tests.
- `src/store/__tests__/codeminions.node.test.ts`, `codeminionsAdmin.node.test.ts`, `codeminionsMock.node.test.ts`, `codeMinionsFlag.test.ts` — CodeMinions client/store/flag tests.
- `src/pages/settings/administration/projectsManagement/__tests__/ProjectModal.codeminions.test.tsx` & `hooks/__tests__/useCodeMinionsEnablement.test.ts` — project modal enablement switch.

### Testing Framework and Patterns
- Vitest 5 with `isolate: false`; `node` (`*.node.test.ts`), `jsdom` (`*.test.ts(x)`), `integration` (`*.integration.test.tsx`).
- Global unit setup mocks `useSnapshot`, `@/utils/api`, `@/utils/storage`, `useNavigate`, `toaster`, and `SettingsLayout` (`tabs.codeminions.test.tsx` uses `vi.unmock`).
- Shared test helpers: `src/tests/renderPage.tsx`, `src/tests/mockApi.ts`, `src/tests/component-interactions/`.

### Coverage Gaps
- No tests exist for CodeMinions Sessions/Snapshots admin pages, stores, bulk selection across pages, partial-failure/retry outcome views, URL filter restoration, disabled-state role gating (`FeatureGuard` bypass for Maintainer/Global Admin), or `SettingCard` optional link rendering.

---

## 5. Configuration and Environment

### Environment Variables
- `VITE_CODEMINIONS_MOCK` (`src/store/codeminions.ts:63`) — when `'true'`, swaps `codeminionsClient` to `createMockCodeMinionsClient`.

### Configuration Files
- `package.json` — scripts: `typecheck`, `lint`, `test:unit:slnt`, `test:integration:slnt`, `license-headers:check`, `build`.
- `vitest.config.ts`, `tsconfig.json`, `biome.json`, `tailwind.config.ts`.

### Feature Flags and Deployment Concerns
- Runtime flag `features:codeminions` (`FEATURE_FLAGS.CODEMINIONS`) is fetched via `GET v1/customer-config` into `appInfoStore.configs` and managed via `v1/config/declarations`.
- `appInfoStore.isConfigFetched` starts `false` until `fetchCustomerConfig()` completes; `isCodeMinionsEnabled()` returns `false` before fetch completes.
- Backend (`codemie`) and UI (`codemie-ui`) release together per task deployment note.

---

## 6. Risk Indicators

- **Mocked `@/utils/featureFlags` breakage across 5 tab test files**: Adding a call to `isCodeMinionsEnabled()` in `src/pages/settings/tabs.tsx` will break `tabs.admin.test.tsx`, `tabs.auditor.test.tsx`, `tabs.codeminions.test.tsx`, `tabs.customerConfiguration.test.tsx`, and `tabs.test.tsx` unless their mocks export it.
- **`codeminions.node.test.ts:92-106` contract test**: Explicitly asserts `codeminionsClient` has no `listSessions`, `getSession`, `stop`, etc. properties. Speculative: either put admin session/snapshot APIs in a separate client module or intentionally update that test/contract.
- **No combined flag-off + role route guard**: `FeatureGuard` (`src/components/FeatureGuard.tsx`) unconditionally throws 404 when a flag is off; `PlatformAdminGuard` blocks maintainers. Speculative: AC15 requires a new guard (or in-page check) allowing Maintainer/Global Admin when `features:codeminions` is off while denying Project Admin and Auditor, and reacting cleanly if the flag is toggled while open or before `appInfoStore.isConfigFetched` resolves.
- **`useSearchParams` sessionStorage side effect**: `src/hooks/useSearchParams.ts` restores old `sessionStorage` filters when opening a bare URL without query params, which can conflict with AC4/AC13/AC15 (e.g., direct link expecting default/unfiltered Sessions).
- **Project Admin detection nuance**: `SettingsLayout.tsx:47` uses `(user?.applicationsAdmin?.length ?? 0) > 0`; `tabs.tsx` currently ignores `isProjectAdmin` and shows `projectsTab` to all non-admin, non-auditor users. Speculative: ensure ordinary users neither see the CodeMinions tab nor access its route, and verify how Project Admin scope maps to `applicationsAdmin` vs `projects[].is_project_admin`.
- **Cross-page selection & frozen targets**: `useTableSelection` (`src/hooks/useTableSelection.ts`) holds `TItem[]` objects, does not clear on filter change, and computes `isAllSelected` from `totalCount`. Speculative: AC5/AC8/AC9/AC10 (filter-change clear, eligible-only selection across pages, frozen target confirmation, distinguishing completed/pending/skipped/failed, retry without repeating successes) exceed what `useTableSelection` provides out of the box.
- **Existing `SettingDeclaration` / `SettingCard` lacks optional link**: Shared with `MarketplaceSettingsTab.tsx` (AC13 requires other cards remain unchanged). Speculative: also confirm AC13's internal link validation (no unsafe schemes) and role gating (Maintainer/Global Admin only).
- **Unverified backend API contracts**: Exact paths, query params, pagination envelope, error codes, bulk action response shape (completed/pending/skipped/failed + retry), `SettingDeclaration.link` schema, and `task` omission live in the `codemie` backend repo outside this checkout.
- **Statement keeping an existing mechanism in place**: `NG2` keeps `projectsManagement/` enablement switch in place (`useCodeMinionsEnablement.ts` + `codeminionsAdminStore`, see Section 2 *Task Statements Checked Against the Code*).
- **`useCodeMinionsEnabled` location**: Lives in `src/pages/chat/hooks/useAssistantFeatures.ts:167`, not `src/hooks/useFeatureFlags.ts`.

---

## 7. Summary for Complexity Assessment

This change adds a full CodeMinions Basic Admin area under `Settings -> Administration -> CodeMinions` (Sessions and Snapshots tabs) plus an optional link on `SettingDeclaration` / `SettingCard` in Customer Configuration. It spans types (`customerConfiguration.ts`, `codeminion.ts`), constants (`SettingsTab`, `routes.ts`), API client/store layer (new admin sessions/snapshots endpoints with partial-failure and retry state), routing/navigation (`router.tsx`, `tabs.tsx`, `SettingsLayout.tsx`), a new multi-tab admin UI (filters, URL restoration, cross-page selection, Stop/Revoke/Delete confirmations, Stop all/Revoke all, Auditor read-only mode, disabled-state notice), and `CustomerConfigurationPage`/`SettingCard` updates.

Technical novelty is moderate-to-high for this repo: while `Table`, `Tabs`, `BulkActions`, `ConfirmationModal`, `DatePicker`, and `SettingsLayout` already exist, several story requirements go beyond existing helpers — specifically combined flag-off + role gating (Maintainer/Global Admin retain access when disabled, Project Admin/Auditor lose it), cross-page selection with explicit scope and filter-change invalidation, frozen target confirmation, and distinguishing completed/pending/skipped/failed outcomes with idempotent retry. There is no existing CodeMinions session/snapshot admin UI or store code in `codemie-ui`.

Test coverage around the touched seams is strong (five `tabs*.test.tsx` files, `SettingCard.test.tsx`, `CustomerConfigurationPage.test.tsx`, `MarketplaceSettingsTab.test.tsx`, `codeminions*.node.test.ts`), though several existing tests encode old assumptions (no CodeMinions tab, incomplete `featureFlags` mocks, and `codeminionsClient` having no session methods). Key risk factors are the unverified `codemie` backend API contracts, avoiding regressions in `MarketplaceSettingsTab` and `tabs*.test.tsx`, handling `appInfoStore.isConfigFetched` / live flag changes cleanly, and keeping URL filter restoration free of stale `sessionStorage` state.

---

## 8. External References

- **Reference mockup**: `/Users/yanaasadchaya/orca/workspaces/codeminions/docs/stories/2026-12-18-basic-admin/mockup.html` — **resolved**.
  - Key facts extracted from markup & script:
    - Controls top bar for demo roles: `Global Admin`, `Project Admin`, `Maintainer`, `Auditor`, plus `Feature off` toggle and `Direct link`.
    - Sidebar entry under `Settings -> Administration`: `CodeMinions` (`#cm`), hidden when feature is off for non-global roles (`Project Admin`, `Auditor`).
    - When feature is off:
      - `Maintainer` / `Global Admin`: keeps access with warning banner: *"CodeMinions is disabled. New sessions and resumes are blocked. Existing sandboxes may still be running. Administrative actions remain available."*
      - `Project Admin` / `Auditor`: blocked card: *"CodeMinions is disabled. Sessions and snapshots are unavailable to this role while this feature is off."*
    - Customer Configuration card: switch `Enable CodeMinions`, caution shown when off (*"Disabling CodeMinions prevents starts and resumes. Existing sessions keep running. Use the management link below to stop or revoke them."*), and footer link `Manage sessions and snapshots →` opening Sessions even with feature off. (Mockup also draws an out-of-scope `Public host groups` textarea.)
    - Header: title `CodeMinions`, scope subtitle (`All projects`, `All projects · Read only`, or `Managed projects · ...`); for Global Admin/Maintainer on Sessions tab, header buttons `Stop all sessions` and `Revoke all sessions`.
    - Tabs: `Sessions` (default) and `Snapshots`, each showing count.
    - Sessions filters: `Project`, `Started by`, `CodeMinion`, `Status`, `Session ID`, `Started from` / `Through` date inputs, `Clear filters`.
    - Snapshots filters: `Project`, `Started by`, `CodeMinion`, `Status`, `Session ID`, `Clear filters`. (Note AC11 specifies project, initiator, session ID and state.)
    - Sessions selection bar (hidden for Auditor): `N selected`, `Select all matching (X)`, `Clear selection`, `Stop selected`, `Revoke selected`.
    - Sessions columns: checkbox (not Auditor), `Session ID`, `Project`, `CodeMinion`, `Started by`, `Status`, `Started / Updated`, `Last snapshot` (`View snapshots` link + status), `Actions` (`Stop`, `Revoke`; not Auditor).
    - Snapshots columns: `Snapshot`, `Session ID` (links back to Sessions filtered by `id`), `Project`, `CodeMinion`, `Started by`, `Status`, `Created`, `Reason`, `Actions` (`Delete`; not Auditor).
    - Confirmation modal: shows target/count + scope (`All projects · All pages · Filters ignored` for Stop all/Revoke all), irreversibility note for Revoke/Delete, warning when `Stop all`/`Revoke all` invoked while CodeMinions is enabled, `Cancel` focused by default, explicit action button (`Stop N sessions` / `Revoke N sessions` / `Delete 1 snapshot`).
    - URL state in mockup uses query params: `tab`, `project`, `agent`, `user`, `state`, `id`, `from`, `to`.

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- `SettingsTab` enum — `src/constants/index.ts:92-117` (24 string-valued members, e.g. `PROFILE`, `ADMINISTRATION`, `PROJECTS_MANAGEMENT`, `CUSTOMER_CONFIGURATION`, `MARKETPLACE_MANAGEMENT_OVERVIEW`; snake_case except the three kebab-case `MARKETPLACE_MANAGEMENT_*` values).
- Tab builder — `getNavigationTabs` / `buildAdministrationChildren` (`src/pages/settings/tabs.tsx:78-308`): imports `SettingsTab` (`tabs.tsx:20`) and assigns members as `LayoutTab.id` across 20 entries (`tabs.tsx:37,45,53,80,88,100,119,132,156,186,198,209,218,243,254,260,266,272,278,287`). Sorts `isAdmin` (`tabs.tsx:138`) and `isAuditor` (`tabs.tsx:146`) children alphabetically by `name`; fallback branch (`tabs.tsx:148-162`) is not sorted.
- Active-tab matcher & sidebar consumer — `Layout` (`src/components/Layouts/Layout/Layout.tsx:66-72`) matches the first flattened leaf tab where `currentPath?.startsWith(tab.url) && !tab.children`; renders `Not found` when no tab matches (`Layout.tsx:71-73`); passes `activeId={currentTab.id}` to `SidebarNavigation` (`src/components/SidebarNavigation/SidebarNavigation.tsx:27-43`), which calls `clearUrlFilters()` and pushes `item.url` on click.
- Router consumer — `src/router.tsx:20,800,805,816` uses `SettingsTab.MARKETPLACE_MANAGEMENT_OVERVIEW`, `_ASSISTANTS`, and `_CLEANUP` as route `id`s. No other file in `src/` imports `SettingsTab`.
- Existing CodeMinions tab tests assert absence of the older literal `'codeminions_enablement'` (not `'codeminions'`): `src/pages/settings/__tests__/tabs.codeminions.test.tsx:67-90`, `tabs.admin.test.tsx:72-74`, `tabs.auditor.test.tsx:133-152`.
- No `projectAdmin` identifier, role enum value, or `User.projectAdmin` field exists in `src/`. Project-admin membership is represented by two backend-sourced fields populated from `GET v1/user` (`src/store/user.ts:156-172,193-209`):
- `User.applicationsAdmin?: string[]` (`src/types/entity/user.ts:35`, from `apiUser.applications_admin || []`) — list of project names the user administers.
- `User.projects?: UserAssignedProject[]` (`src/types/entity/user.ts:18-23,36`) — each entry carries `is_project_admin: boolean`.
- `ProjectRole` / `ProjectRoleBE` enums (`src/types/entity/project.ts:94,100`) and `USER_ROLES` (`src/constants/user.ts:16-21`, only `'user' | 'admin'`) govern project-member assignment UI and `userStore.updateUserProjectRole` / `bulkUpdateUsersProjectRole` (`src/store/user.ts:313-320,640-674`), not current-user route/tab gating.
- `isUserProjectAdmin(user, project?, checkIfAdminOfAnyProject = false)` (`src/utils/user.ts:19-33`) — returns `true` for `user.isAdmin`, else `(user.applicationsAdmin?.length ?? 0) > 0` (when `checkIfAdminOfAnyProject`) or `user.applicationsAdmin?.includes(project) ?? false`. Does **not** check `isMaintainer` or `isAuditor`. Consumers: `src/utils/settings.ts:55` (`getCredentialUIMapping`), `src/utils/schedulerPermissions.ts:31`, `src/pages/integrations/components/SettingsForm/SettingsForm.tsx:238,641`, `src/pages/assistants/components/AssistantDetails/components/UserMapping/components/IntegrationSelector.tsx:73`.
- `canUseProjectScope(user)` (`src/utils/user.ts:39-40`) — delegates to `isUserProjectAdmin(user, undefined, true)`.
- `canViewAiAttribution(user)` (`src/utils/permissions.ts:39-40`) — `!!(user?.isAdmin || user?.isMaintainer || (user?.applicationsAdmin?.length ?? 0) > 0)` (includes `isMaintainer`, excludes `isAuditor`).
- `canAccessUsersTab(user)` / `canFilterProjectsByCostCenter(user)` (`src/utils/permissions.ts:23-24,31-32`) — `!!(user?.isAdmin || user?.isMaintainer || user?.isAuditor)` (exclude `applicationsAdmin`).
- `SettingsLayout` (`src/pages/settings/components/SettingsLayout.tsx:43-50`) calls `getNavigationTabs(user?.isAdmin || user?.isMaintainer || false, isConfigItemEnabled(configs, 'vendorIntegrationAWS'), user?.isMaintainer ?? false, (user?.applicationsAdmin?.length ?? 0) > 0, user?.isAuditor ?? false, user?.isAdmin ?? false)`. It computes `isProjectAdmin` inline rather than calling `isUserProjectAdmin` or `canViewAiAttribution`.
- `buildAdministrationChildren` (`src/pages/settings/tabs.tsx:65,78-163,229`) accepts `isProjectAdmin: boolean` on `AdminChildrenContext`, passes it in at line 229, and **never reads `ctx.isProjectAdmin`**. Today a project-admin-only user hits the fallback branch (`tabs.tsx:148-162`) and receives `projectsTab` identically to a regular user.
- `ProjectDetailsPage` (`src/pages/settings/administration/ProjectDetailsPage.tsx:81-91,117-135`) reads `currentUser?.applicationsAdmin?.includes(project?.name ?? '') ?? false`; `resolveBudgetsAccess` orders `isMaintainer` > `isAdmin || isProjectAdmin` > `'view'`.
- `ProjectMembersManager` (`src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:459-461`) defines `isProjectAdmin = !isAdmin && (currentUser?.applicationsAdmin?.includes(project.name || '') ?? false)`.
- `ProjectsManagementFull` (`src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:343-355`) checks `currentUser?.applications?.includes(project.name) && currentUser?.applicationsAdmin?.includes(project.name)` for non-admins.
- `HostedApplicationDetails` (`src/pages/applications/hosted/HostedApplicationDetails.tsx:129-139`) checks `user.projects` (`project.name === application.project && project.is_project_admin`) instead of `applicationsAdmin`.
- `userStore.getUserProjects(adminOnly)` (`src/store/user.ts:395-404`) filters `userStore.user?.projects` by `userStore.user?.applicationsAdmin?.includes(p.name)`.
- **Tab ID source**: `SettingsTab` enum in `src/constants/index.ts:92-117` is the convention for settings sidebar IDs in `src/pages/settings/tabs.tsx`; `Layout` matches active tab by URL prefix (`tab.url`), not by `id` (`Layout.tsx:66-70`). Reason: none found.
- **Role precedence in settings nav**: `SettingsLayout.tsx:44` ORs `user?.isMaintainer` into `getNavigationTabs`'s first (`isAdmin`) argument; `buildAdministrationChildren` (`tabs.tsx:104-162`) evaluates `if (ctx.isAdmin)` → `if (ctx.isAuditor)` → fallback. So `(isAdmin || isMaintainer)` > `isAuditor` > fallback. No explicit dual `isAuditor && isProjectAdmin` branch exists in `tabs.tsx`. Reason: `tabs.tsx:167` comment (`// admin or maintainer`).
- **Role precedence in project-scoped helpers**: `canViewAiAttribution` (`permissions.ts:39-40`) includes `isMaintainer` and excludes `isAuditor`; `isUserProjectAdmin` (`user.ts:19-33`) checks only `isAdmin` and `applicationsAdmin`; `resolveBudgetsAccess` (`ProjectDetailsPage.tsx:81-91`) puts `isMaintainer` above `isAdmin || isProjectAdmin`. No single shared role-resolution helper exists. Reason: none found.
- **Fallback branch in `tabs.tsx`**: `buildAdministrationChildren` (`tabs.tsx:148-162`) unconditionally includes `ctx.projectsTab` regardless of `ctx.isProjectAdmin`, so `administrationTab.children` is non-empty even for a user with no admin, maintainer, auditor, or project-admin role. Reason: none found.
- **Previous CodeMinions tab tests**: `tabs.codeminions.test.tsx:67-90`, `tabs.admin.test.tsx:72-74`, and `tabs.auditor.test.tsx:133-152` explicitly forbid `'codeminions_enablement'` (comment: "the switch lives in the project modal"). Reason: historical design before EPMCDME-19290.
- **Data form for project admin**: stored as both `applicationsAdmin: string[]` (names only) and `projects[].is_project_admin` (boolean per assigned project) on `User`. `ProjectsManagementFull.tsx:350-351` additionally requires membership in `applications`. Reason: none found.
- Spec: "`SettingsTab.CODEMINIONS` (`src/constants/index.ts:92-117`)" — does not exist yet; `SettingsTab` enum lives at `src/constants/index.ts:92-117` and holds all other settings tab IDs.
- Spec: "Role & Flag Gate ... resolving `globalAdmin` (`isAdmin || isMaintainer`) > `auditor` (`isAuditor`) > `projectAdmin` (`(applicationsAdmin?.length ?? 0) > 0`) > `none`" — `projectAdmin` is a spec-local label, not an existing enum/property; its expression `(applicationsAdmin?.length ?? 0) > 0` matches `SettingsLayout.tsx:47`, `permissions.ts:40`, and `isUserProjectAdmin(user, undefined, true)` (`user.ts:28`, except `isUserProjectAdmin` returns `true` for `isAdmin` and `false` for `isMaintainer`).
- Spec: "precedence `globalAdmin` > `auditor` > `projectAdmin` > `none` ... (`tabs.tsx:104-163`)" — **holds** for `globalAdmin` (`isAdmin || isMaintainer`) > `auditor` in `tabs.tsx:104-147`; **no** `projectAdmin` branch exists in `tabs.tsx:148-162` today.
- Spec: "ordinary users" see no `CodeMinions` tab — **holds** for a future flag/role-gated entry, though note `tabs.tsx:148-162` does not gate `projectsTab` by `ctx.isProjectAdmin`.
- `SettingsTab` (`src/constants/index.ts:92-117`):
- `getNavigationTabs` (`src/pages/settings/tabs.tsx:166-173`):
- `src/pages/settings/components/SettingsLayout.tsx:24,43-50` — only production caller.
- `src/pages/settings/__tests__/tabs.admin.test.tsx:38,77,96`
- `src/pages/settings/__tests__/tabs.auditor.test.tsx:37,48,56,65,74,93,144`
- `src/pages/settings/__tests__/tabs.codeminions.test.tsx:58` (via `SettingsLayout`)
- `src/pages/settings/__tests__/tabs.customerConfiguration.test.tsx:36`
- `src/pages/settings/__tests__/tabs.test.tsx:61`
- `src/pages/settings/components/SettingsLayout.tsx:47`
- `src/utils/user.ts:19-40` (`isUserProjectAdmin`, `canUseProjectScope`)
- `src/utils/permissions.ts:40` (`canViewAiAttribution`)
- `src/utils/settings.ts:55`, `src/utils/schedulerPermissions.ts:31`
- `src/pages/settings/administration/ProjectDetailsPage.tsx:120`
- `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:460`
- `src/pages/settings/administration/projectsManagement/ProjectsManagementFull.tsx:351`
- `src/pages/integrations/components/SettingsForm/SettingsForm.tsx:238,641`
- `src/pages/assistants/components/AssistantDetails/components/UserMapping/components/IntegrationSelector.tsx:73`
- `src/store/user.ts:398`
