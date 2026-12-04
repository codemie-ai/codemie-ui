# EPMCDME-15095 — Toolkit Governance Admin UI

## Story

As a platform admin or maintainer, I want the tools picker I already know, moved to admin
settings and turned into an approval surface, so that I can curate the approved list with the
same tree my teams build with, and they see what is allowed instead of meeting it as a rejected
save or a tool that quietly stopped working.

## Background

Adapt, do not rebuild. `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx`
already renders the toolkit tree shared by the assistant form, the skill form, and the workflow
editor's tool selector. This story adds a governance mode to that component, mounts it on a new
admin settings page, and makes the same component's ordinary selection mode honour the resulting
policy — so there is exactly one implementation of "is this tool allowed."

Backend is already implemented (separate repo, branch `EPMCDME-15095_toolkit-governance-policy`).
The full handoff is at `frontend-handoff-toolkit-governance.md` (repo root) and is the ground truth
for API shapes, error formats, and enforcement points referenced throughout this spec.

## Load-bearing assumption (must be confirmed with backend before/during implementation)

The handoff documents save-time enforcement (`POST/PUT` on assistants/skills/workflows) and
run-time filtering (chat/execution), but does **not** explicitly state that `GET v1/assistants/tools`
— the catalog endpoint every builder already calls to populate the toolkit tree — is itself
filtered against the approved-toolkits policy for the requesting session. This spec assumes it is:
**catalog filtering happens server-side, and the frontend applies no independent policy fetch or
filtering in ordinary selection mode.** This assumption was made explicitly during brainstorming
because the alternative — the frontend reading the approved list directly — is not viable: the
policy read endpoint (`GET /v1/toolkit-management/policy`) is `admin_access_only` per the handoff,
so an ordinary builder role cannot call it. If the catalog endpoint does not filter server-side,
AC5/AC6 cannot be met by this frontend alone and the backend contract needs revisiting.

## Naming: "Toolkit management"

User-facing naming was changed from "Toolkit Governance" to **Toolkit management** (commit
`3cb5cbafd`). This applies to the flag value, route, tab label, page title/toasts, and the policy
endpoint path the store calls. Internal identifiers (`FEATURE_FLAGS.TOOLKIT_GOVERNANCE`,
`useToolkitGovernanceEnabled`, `toolkitGovernanceStore`, `ToolkitGovernancePage`, file names) are
unchanged. The backend branch name and handoff filename keep their original "governance" wording.

- Flag: `features:toolkitManagement`
- Route: `/settings/administration/toolkit-management`
- Tab and page title: "Toolkit management"
- Policy endpoint: `v1/toolkit-management/policy` (confirm the final path with backend; the
  handoff still documents `v1/toolkit-governance/policy`)

## Feature flag

- `features:toolkitManagement`, read via the existing customer-config mechanism (`GET v1/config`).
- Off by default. Off means zero behavior change anywhere in this frontend (no new admin tab, no
  filtering, no new UI on any builder).
- Pattern to mirror: `features:schedulersView` (constant + named hook + named non-reactive
  wrapper), not the incomplete `features:webSearch` pattern.
  - `FEATURE_FLAGS.TOOLKIT_GOVERNANCE = 'features:toolkitManagement'` in `src/constants/featureFlags.ts`
  - `useToolkitGovernanceEnabled()` in `src/hooks/useFeatureFlags.ts`
  - `isToolkitGovernanceEnabled()` in `src/utils/featureFlags.ts` (non-reactive, needed inside the
    plain-function `getNavigationTabs()`/`buildAdministrationChildren()` in `tabs.tsx`)

## Design

### 1. Governance mode on the shared `ToolsConfiguration` component

Single semantic prop, per this repo's own component-patterns convention (prefer one mode prop
over parallel per-feature booleans):

- `ToolsConfiguration` gains `mode?: 'select' | 'governance'`, default `'select'` — existing
  callers (`AssistantForm`, `SkillForm`, `ToolSelector`, `VirtualAssistantForm`) are unaffected.
- When `mode === 'governance'`:
  - `showMcpServers` is forced off and a new `showExternalTools?: boolean` prop (default `true`)
    is set to `false`, hiding `McpServersSection` and `ExternalToolsSection` entirely. Governance
    only curates the built-in toolkit catalog (per Out of Scope: MCP governance and provider
    toolkits belong to other stories).
  - `showNewIntegrationPopup` becomes optional on the props interface (default no-op), so the
    governance page does not need to synthesize a callback for a surface it never shows.
  - A derived `hideCredentialAffordances` boolean is added to the existing `toolkitRenderProps`
    object (already threaded `ToolsConfiguration` → `AvailableToolsSection` → `Toolkit`, no new
    prop-drilling layer). In `Toolkit.tsx`, `showIntegration` and the right-hand "Integrations"
    column both additionally require `!hideCredentialAffordances`.
- **Non-collapsible accordion**: in governance mode every toolkit group is always expanded.
  `Accordion` gains `collapsible?: boolean` (default `true`); when `false` it forces the first
  tab open, ignores tab-change events, drops the chevron, the hover opacity, and uses
  `cursor-default` on the header. `AvailableToolsSection` takes and forwards a `collapsible` prop
  (default `true`), and `ToolsConfiguration` passes `collapsible={!isGovernanceMode}`. Select-mode
  callers keep today's collapsible behaviour.
- Selection state reuses the existing `AssistantToolkit[]` shape and `useToolkitSelection`'s
  `toggleMultiTool`/`toggleAllTools` unchanged — "approve" is mechanically identical to "select."
  This is what gives AC5 ("approve specific tools within a toolkit," "shown under its own
  toolkit") for free: the tree already renders tools nested under their own toolkit with no
  cross-toolkit name merging.

### 2. New admin page, store, types

- **Types** — `src/types/entity/toolkitGovernance.ts`:
  ```ts
  interface ApprovedToolkitEntry { toolkit: string; tools: string[] | null }
  interface ToolkitGovernancePolicy { approved_toolkits: ApprovedToolkitEntry[] }
  ```
- **Store** — `src/store/toolkitGovernance.ts`, modeled on `customerConfigurationStore`:
  `proxy({ policy: ToolkitGovernancePolicy | null, loading, error })` with `fetchPolicy()`
  (`GET v1/toolkit-management/policy`) and `savePolicy(policy)` (`PUT v1/toolkit-management/policy`,
  called with `skipErrorHandling: true` — see Error Handling below).
- **Page** — `src/pages/settings/administration/ToolkitGovernancePage.tsx`, modeled directly on
  `CustomerConfigurationPage.tsx`:
  - `canEdit = (user?.isAdmin ?? false) || (user?.isMaintainer ?? false)`, via `useSnapshot(userStore)`.
  - `if (!canEdit) return null` before any policy content renders, plus a `useEffect` that
    `toaster.error`s and navigates away — matching `CustomerConfigurationPage` exactly. This means
    a non-admin/non-maintainer role (including auditor, project admin, or an unauthenticated
    visitor who somehow reaches the mounted route) never sees policy content even momentarily; the
    redirect is a side effect, not a gate the content render depends on.
  - `SettingsLayout` wrapper, Save button in `rightContent`.
  - Local conversion between `ToolkitGovernancePolicy` and `AssistantToolkit[]` (what
    `ToolsConfiguration` consumes):
    - Catalog toolkit has a matching `approved_toolkits` entry with `tools: null`/`[]` → all of
      that toolkit's catalog tools are selected (fully approved).
    - Matching entry with a `tools` array → only those tools are selected (narrowed).
    - No matching entry → toolkit is not selected (not approved).
  - Reverse conversion on save: fully-selected toolkit → `{ toolkit, tools: null }`;
    partially-selected → `{ toolkit, tools: [...] }`; unselected → omitted from the array entirely.
  - **Empty-policy display**: `approved_toolkits: []` (the true default, meaning "no
    restriction — everything allowed") renders with **nothing pre-checked**, plus an inline
    banner: *"No restrictions configured — every built-in toolkit is currently allowed. Approve
    toolkits below to start restricting access."* Pre-checking every catalog toolkit instead would
    change semantics on the next save: an explicit list naming everything approved today does not
    auto-include a toolkit the catalog gains tomorrow, whereas the true empty-list state does.
- **Routing** (`src/router.tsx`): new route at `/settings/administration/toolkit-management`
  inside `settingsRoutes`, wrapped in `<FeatureGuard featureFlags={FEATURE_FLAGS.TOOLKIT_GOVERNANCE}>`
  (throws a 404-shaped error, caught by the router's ErrorBoundary, when the flag is off — this is
  what makes "navigating to its route directly" fail per AC1/AC3 when the flag is off). A route-id
  constant is added to `src/constants/routes.ts` alongside existing administration routes.
- **Tab registration** (`src/pages/settings/tabs.tsx`): added to **both** branches of
  `buildAdministrationChildren`:
  - The admin branch's conditional-spread list, gated on `isToolkitGovernanceEnabled()`.
  - The maintainer branch's explicit hardcoded list — matching the existing
    `customerConfigurationTab` precedent and its own inline comment ("the write guard admits
    maintainers too, so the tab must reach them"). This directly targets a risk the technical
    analysis flagged: a naive implementation adding the tab only to the admin branch would
    silently fail AC2 for maintainers.

### 3. Ordinary selection mode — enforcement and the blocked-tool indicator

Given the load-bearing assumption above (catalog filtering happens server-side), ordinary
selection mode needs **no new fetch and no new client-side filtering** — `ToolsConfiguration`
renders whatever `GET v1/assistants/tools` returns, exactly as it does today. This satisfies
AC5/AC6 as a consequence of the assumed backend behavior, not new frontend logic.

AC8 needs real frontend work, however. If the catalog is filtered, a toolkit/tool an assistant
**already has saved** that has since become unapproved will not appear in the fetched catalog at
all — it would silently vanish from the tree instead of showing as blocked, which is exactly what
AC8 prohibits ("rather than the tool silently missing from the tree"). To fix this, in selection
mode only (never in governance mode, which always shows the full unfiltered catalog), the fetched
catalog is reconciled against the currently-selected toolkits/tools passed into the component:

- A selected toolkit absent from the catalog → synthesized into the render list, tagged
  `isBlocked: true`, reason `"Toolkit '<toolkit>' is not approved by platform policy."`
- A selected tool whose toolkit *is* present in the catalog but the tool itself is not → synthesized
  into that toolkit's tool list, tagged `isBlocked: true`, reason `"Tool '<tool>' in toolkit
  '<toolkit>' is not approved by platform policy."`
- These reason strings are reconstructed client-side to match the backend's own deterministic
  message templates (confirmed verbatim in the handoff) — no extra API call is needed to obtain
  the reason.
- `Toolkit.tsx`/`ToolkitHeader.tsx` render a small "Blocked by policy" badge with a tooltip
  carrying the reason, next to a blocked entry. The checkbox stays interactive (still checked,
  since it remains part of the saved configuration) — unchecking it is the fix path. Attempting to
  save without removing it hits the save-time-enforcement toast (AC7) as a backstop.

**AC8 scope note**: AC8's own wording ("opens it," "missing from the tree") refers to the
assistant/skill/workflow edit page's toolkit tree, not a chat conversation. The backend handoff
separately documents a `toolkit_governance_warnings` chat-metadata mechanism ("mirroring the
existing `mcp_auth_warnings` pattern") for run-time tool dropping during a chat turn — but no AC in
this story names it, no `mcp_auth_warnings`-style renderer exists anywhere in this frontend to
extend (confirmed via exhaustive case-insensitive search, including after a `main` merge into this
branch), and the ticket's own Out of Scope list excludes "chat add-ons." This story does **not**
implement the chat-metadata warnings surface; AC8 is satisfied entirely by the edit-page blocked
badge described above.

### 4. Error handling (three distinct backend shapes)

- **Save-time enforcement** (AC7 — assistant/skill/workflow save rejected because it includes an
  unapproved toolkit/tool): shape is `{ error: { message, details: null, help: null } }`, which is
  exactly `src/utils/api.ts`'s built-in `ErrorBody` shape. The existing automatic toast
  (`handleError`/`formatErrorMessage`) fires at every save call site with **no new code** — the
  `message` already names the specific toolkit/tool and policy reason per the handoff's exact
  templates. The skill-YAML malformed-`toolkits` `400 "Invalid skill format"` error uses this same
  wrapped shape, so it is covered by the same mechanism.
- **Policy PUT validation errors** (the governance page's own save failing catalog validation —
  duplicate/unknown toolkit, unknown tool): shape is `{ code, message, details, help }` with **no**
  `error` wrapper. This matches neither `api.ts`'s automatic handler nor the workflow editor's
  `processBackendError` — passed through unhandled it would collapse to the generic "Oops!
  Something went wrong." `toolkitGovernanceStore.savePolicy()` calls `api.put` with
  `skipErrorHandling: true`; the page's own catch block parses `{ code, message, details, help }`
  directly and toasts `message` plus `details` (e.g. *"Unknown toolkit: 'foo' is not a known
  built-in toolkit"*), satisfying AC7's sibling requirement for the governance page itself.

### 5. Save-time policy errors modal (client-side pre-check)

Backend save-time enforcement (Section 4) rejects with one flat message at a time, so an author
with several blocked items would fix and retry repeatedly. The frontend therefore runs a
client-side pre-check before the real save and lists every violation in one modal. It reuses the
same `reconcileBlockedToolkits` reconciliation that powers the inline "Blocked by policy" badges
(Section 3), so it needs no extra API call and shares the load-bearing assumption (catalog is
filtered server-side). The backend rejection toast stays as the backstop.

- **`PolicyErrorsModal`** (`src/components/PolicyErrorsModal/PolicyErrorsModal.tsx`): `Popup`
  titled "Policy Errors" listing each blocked item as `<toolkit label> — <tool label>` (or just
  the toolkit label) with its reason. Footer: **Cancel** and **Remove Blocked & Save**. Props:
  `visible`, `blockedItems`, `onCancel`, `onConfirm`, `isSubmitting?`, `canAutoFix?` (default
  `true`). When `canAutoFix` is `false`, "Remove Blocked & Save" is hidden, an explanatory
  paragraph is shown, and items with `fixable === false` show "Remove this node manually to save."
- **`reconcileBlockedToolkits.ts`** gains `PolicyBlockedItem` (`toolkitId`, `toolkitLabel`,
  `toolName?`, `toolLabel?`, `reason`, `fixable?`), `collectBlockedPolicyItems(blockedReasons,
  selectedToolkits)` (a toolkit-level block supersedes that toolkit's per-tool entries), and
  `stripBlockedToolkits(toolkits, blockedItems)` (drops blocked toolkits/tools and any internal
  toolkit left with no tools; external toolkits pass through).
- **`usePolicyErrorsModal`** (`src/hooks/usePolicyErrorsModal.ts`), for flat `toolkits` arrays
  (assistant form, skill form): `resolvePolicyErrors(values)` returns a promise that resolves
  immediately with `values` when disabled or nothing is blocked; otherwise it opens the modal and
  resolves with `null` on cancel or with the values minus blocked items on "Remove Blocked & Save".
  Options: `internalCatalog`, `enabled`. Only non-external toolkits are checked.
- **Wiring**: `AssistantForm` and `SkillForm` await `resolvePolicyErrors` in their submit path
  and abort on `null`.
- **Workflow editor**: a workflow keeps tools in two places, so it gets its own pieces.
  - `reconcileWorkflowPolicy.ts` (`src/pages/workflows/utils/`): `collectWorkflowBlockedItems`
    returns `fixable` items (tools inside an assistant actor's `tools`, safe to strip) and
    `unfixable` items (standalone Tool nodes, which states reference by `tool_id`, so removing
    one could orphan the graph). `stripFixableBlockedItems` removes the fixable ones and writes
    the sanitized toolkits back to the flat `tools` shape. MCP-backed tool nodes are skipped.
  - `WorkflowPolicyMeta` (sibling `GET /workflows/id/{id}` `tools`/`assistants` fields) resolves
    the real toolkit name of tools saved before `toolkit` existed in the config shape.
  - `useWorkflowPolicyErrorsModal` (`src/pages/workflows/hooks/`): same contract as
    `usePolicyErrorsModal` but over a `WorkflowConfiguration`; adds `canAutoFix` to its state
    (`false` when any unfixable item exists), lists unfixable items first, and "Remove Blocked &
    Save" is a no-op while `canAutoFix` is `false`.
  - `WorkflowForm` loads the toolkit catalog eagerly when the flag is on (so the check has a
    catalog by the time Save is clicked), and enables the check only once the catalog has loaded
    (an empty catalog would make every tool look blocked). It deserializes the YAML, runs
    `resolveWorkflowPolicyErrors`, aborts on `null`, and re-serializes when the config changed.
  - To support this, `toolkit` is added to the workflow `AssistantTool` / tool-config types, and
    `ConfigPanel`, `AssistantTab`, `ToolTab`, `ToolForm` and `VirtualAssistantForm` persist the
    toolkit name; `src/utils/workflows.ts` (`getToolkitsFromConfiguration`) uses it to resolve
    tools to their toolkit. `reconcileBlockedToolkits.ts` was adjusted to cooperate.
- Flag off → the hooks are `enabled: false` and the modal never renders.

## Out of Scope (confirmed, unchanged from the ticket)

- Any backend store, resolution, or enforcement (already delivered per the handoff).
- A second toolkit tree component — this story only adapts the existing shared one.
- MCP governance surfaces (separate MCP UI story).
- Provider toolkits, plugin tools, and chat add-ons.
- The `toolkit_governance_warnings` chat-metadata banner (see AC8 scope note above) — no AC in
  this story requires it, and it is greenfield UI work with no precedent to build on.
- Client-side policy-based filtering for ordinary builder roles as an independent frontend
  mechanism — this relies on the load-bearing assumption that the catalog endpoint itself is
  filtered server-side (see above), since the policy-read endpoint is admin/maintainer-only.

## Acceptance Criteria mapping

| AC | Covered by |
|---|---|
| 1. Flag off → tab absent, builders unchanged | `FeatureGuard` on the route + conditional tab registration; `mode` defaults preserve today's behavior everywhere else |
| 2. Flag on, admin/maintainer → same tree, approval mode | Section 1 (governance mode) + Section 2 (page) |
| 3. Flag on, non-admin/non-maintainer → tab absent, route unreachable | Tab gating (role) + page's `canEdit` gate (`return null` before content, redirect as side effect) |
| 4. Approve + save → stored, takes effect without redeploy, reopens as saved | Store `fetchPolicy`/`savePolicy` against the live policy endpoint; no build/deploy step involved |
| 5. Narrow a toolkit to specific tools; same-named tool shown under its own toolkit | Reused `AssistantToolkit[]` selection shape, unchanged per-toolkit tree structure |
| 6. Unapproved toolkit/tool not offered for selection | Assumed server-side catalog filtering (see load-bearing assumption) |
| 7. Save rejected by policy → backend-reported reason shown | Section 4 (two distinct error-shape handlers) |
| 7a. Several blocked items at save → all listed before the request | Section 5 (`PolicyErrorsModal` + `usePolicyErrorsModal` / `useWorkflowPolicyErrorsModal`) |
| 8. Blocked tool on an existing assistant → visible with reason, not silently missing | Section 3 (catalog/selection reconciliation + blocked badge) |

## Testing plan

- New unit tests for `ToolsConfiguration.tsx` (governance mode) and `Toolkit.tsx` (credential
  suppression, blocked badge) — first dedicated tests either file has had; inline fixtures per
  existing repo convention (no shared fixture module exists or is being introduced).
- `ToolkitGovernancePage.test.tsx`, structured after `CustomerConfigurationPage.test.tsx`: render,
  empty-policy state, save success, save validation-error toast, permission redirect.
- A role × flag tab-visibility test following the `tabs.customerConfiguration.test.tsx` /
  `tabs.auditor.test.tsx` pattern (calls `getNavigationTabs()` directly, mocks
  `@/utils/featureFlags` wholesale).
- `toolkitGovernance.ts` store unit tests: fetch success/error, save success/error branches.
- `Accordion` tests for `collapsible={false}` (always open, no chevron, header click is inert).
- `PolicyErrorsModal`, `usePolicyErrorsModal`, `useWorkflowPolicyErrorsModal`,
  `reconcileBlockedToolkits` (`collectBlockedPolicyItems`, `stripBlockedToolkits`) and
  `reconcileWorkflowPolicy` unit tests; `WorkflowForm` tests for the save gate (cancel aborts,
  remove-and-save re-serializes, unfixable hides the confirm button, flag off skips).
- Extend `NewAssistantPage.integration.test.tsx` / `EditAssistantPage.integration.test.tsx` with a
  blocked-tool fixture case covering the AC8 badge.
