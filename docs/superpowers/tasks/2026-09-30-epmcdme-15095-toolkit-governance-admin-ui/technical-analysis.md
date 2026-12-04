# Technical Research

**Task**: toolkit governance settings admin assistants skills workflow tools
**Generated**: 2026-09-30
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-15095 Toolkit Governance Admin UI

Story
As a platform admin or maintainer,
I want the tools picker I already know, moved to admin settings and turned into an approval surface,
so that I can curate the approved list with the same tree my teams build with, and they see what is allowed instead of meeting it as a rejected save or a tool that quietly stopped working.

Background
Adapt, do not rebuild.

src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx already renders the toolkit tree, and it is already the shared component behind the assistant form (AssistantForm.tsx), the skill form (SkillForm.tsx) and the workflow editor's tool selector (ToolSelector.tsx, VirtualAssistantForm.tsx). It already takes mode props such as showInternalTools, showMcpServers, singleToolSelection and customToolkitRenderer.

This story adds a governance mode to that component — approve instead of select, with no integration or credential affordances — and mounts it on a new page under src/pages/settings/administration/, beside the existing MCPManagementPage.tsx and CustomerConfigurationPage.tsx. The tab is registered in src/pages/settings/tabs.tsx, which already composes tabs from isAdmin, isMaintainer and a feature flag, so the access gate is an existing pattern rather than new access-control code.

The same component then reads the approved list in its ordinary selection mode, which is what makes the builders honour the policy without a second implementation of "is this tool allowed".

Acceptance Criteria
[ ] Given features:toolkitGovernance is off, when I open settings as an admin or maintainer, then the toolkit governance tab is not present and every builder offers toolkits and tools exactly as it does today.
[ ] Given the flag is on and I am a platform admin or maintainer, when I open the toolkit governance page, then I see the same toolkit tree the assistant builder shows, in approval mode rather than selection mode.
[ ] Given I am neither a platform admin nor a maintainer, when the flag is on, then the toolkit governance tab is not shown to me and navigating to its route directly does not give me the page.
[ ] Given I am an admin or maintainer, when I approve toolkits and save, then the approved list is stored and my change takes effect without a redeploy; reopening the page shows my selection as saved.
[ ] Given a toolkit is approved, when I choose to narrow it, then I can approve specific tools within it, and a tool that shares its name with a tool in another toolkit is shown under its own toolkit.
[ ] Given a toolkit or tool is not approved, when I open the assistant builder, the skill form or the workflow editor, then it is not offered for selection — all three through the one shared component, with no second allowed-tool implementation.
[ ] Given a save is rejected by the toolkit policy, when the rejection is shown, then I see the reason the backend reported — which tool and which policy — rather than a generic error.
[ ] Given an assistant uses a tool that is now blocked, when its owner opens it, then they see which tool is blocked and why, rather than the tool silently missing from the tree.

Out of Scope
Any backend store, resolution or enforcement. All three are earlier stories.
A second toolkit tree component. This story adapts the existing shared one.
MCP governance surfaces. Those belong to the MCP UI story.
Provider toolkits, plugin tools and chat add-ons.

Backend API is already implemented (separate backend repo, branch EPMCDME-15095_toolkit-governance-policy). Full backend handoff doc content follows — treat it as ground truth for API shapes, error formats, and behavior this frontend story must integrate with:

---
# Frontend Hand-off: Toolkit Governance Policy (EPMCDME-15095)

## Summary
Adds a platform-wide, opt-in approved-list policy restricting which built-in toolkits/tools can be selected when saving assistants, skills, and workflows, and which tools are actually usable at chat/run time. Fully backward compatible: flag off (default) = zero behavior change anywhere.

## Feature flag
- Flag id: `features:toolkitGovernance` (dynamic-config key `CUSTOMER_CONFIG__FEATURES__TOOLKIT_GOVERNANCE`), same customer-config mechanism already used for `features:webSearch` and `features:schedulersView`.
- Single `enabled` switch. If the existing dynamic-config settings screen renders `DECLARATIONS` generically, no new UI work needed there; otherwise this declaration needs to appear alongside other feature toggles.
- Off by default. When off, `PUT/GET /v1/toolkit-governance/policy` still work (not flag-gated), but no save path or chat/run path enforces or filters anything.

## New API: policy storage (Admin/Maintainer only)
Both routes require `admin_access_only` (403 for any other role) and standard auth.
- `PUT /v1/toolkit-governance/policy`
- `GET /v1/toolkit-governance/policy`

Request/response body (full replacement on PUT — whole list sent each time, no partial/patch semantics):
```json
{
  "approved_toolkits": [
    { "toolkit": "Git", "tools": null },
    { "toolkit": "FileSystem", "tools": ["read_file", "write_file"] }
  ]
}
```
- `approved_toolkits: []` (empty list, default/no-row state) means no restriction — everything allowed. Same meaning as flag off.
- A toolkit entry with `tools: null` or `tools: []` means every tool in that toolkit is approved.
- A non-empty `approved_toolkits` list is the only state that restricts anything; a toolkit not listed at all is not approved.
- `PUT` validates every entry against the live toolkit/tool catalog (the same one the assistant tool picker uses) before writing anything:
  - duplicate toolkit entries → `400 { message: "Duplicate toolkit entry", details: "Toolkit(s) listed more than once in approved_toolkits: [...]" }`
  - unknown toolkit id → `400 { message: "Unknown toolkit", details: "'<id>' is not a known built-in toolkit" }`
  - unknown tool name inside a known toolkit → `400 { message: "Unknown tool for toolkit", details: "<toolkit>: unknown tools [...]" }`
  - these use the standard `ExtendedHTTPException` body shape: `{ code, message, details, help }`.
- Every successful `PUT` is recorded in the activity/audit log (`domain: "toolkit_governance"`, `entity_type: "toolkit_governance_policy"`, `event_type: "policy_updated"`) if there's an activity log screen that lists domains/entity types.

## Save-time enforcement (blocking, when flag is on)
When a saved selection includes a toolkit/tool that isn't approved, the save request is rejected with:
```
400
{ "error": { "message": "Toolkit '<toolkit>' is not approved by platform policy.", "details": null, "help": null } }
```
(or `"Tool '<tool>' in toolkit '<toolkit>' is not approved by platform policy."` for a tool-level rejection). Plain 400 with flat `error.message` string, NOT the `ExtendedHTTPException` shape used by the policy PUT — surface as generic validation error toast/inline message.

Enforced on:
- `POST /v1/assistants` and the assistant update endpoint — full replacement toolkit list checked (update checks final requested state, not just delta).
- Assistant marketplace/sub-assistant publish — every sub-assistant's requested toolkit settings validated before any sub-assistant in the batch is published; one rejected sub-assistant blocks the whole publish.
- Assistant rollback to a previous version.
- Skill create/update, including `toolkits` field parsed from a skill's YAML frontmatter on import (malformed `toolkits` frontmatter now returns `400 "Invalid skill format"` with a `details` message, instead of raw 500).
- Attaching a skill to an assistant (single or bulk) — re-validates the skill's stored toolkits against the CURRENT policy at attach time.
- Workflow create/update — validates every tool referenced by the workflow's own `tools` and by any sub-assistant's `tools` inside it.

## Run-time behavior (non-blocking, when flag is on)
Chat/execution does NOT hard-fail on an unapproved tool — silently drops it and continues:
- `ToolkitService.get_tools` filters the assistant's resolved toolkit/tool list against policy before building the runnable tool set for a chat turn.
- Any tool dropped this way is collected and attached to the chat request's metadata under a new key, mirroring the existing `mcp_auth_warnings` pattern the frontend should already read from chat response metadata:
  ```json
  "metadata": {
    "toolkit_governance_warnings": [
      { "toolkit": "Git", "tool": null, "reason": "Toolkit 'Git' is not approved by platform policy." },
      { "toolkit": "FileSystem", "tool": "write_file", "reason": "Tool 'write_file' in toolkit 'FileSystem' is not approved by platform policy." }
    ]
  }
  ```
  If the frontend already renders `mcp_auth_warnings` as inline chat warnings/banners, extend the same rendering to this new key (same shape: `toolkit`, `tool`, `reason`).
- Tool-hedging/tool-node execution paths (`ToolNode`, `ToolExecutionService.invoke`, `HedgingToolService`) also honor the policy so a governed tool can't be invoked even if it somehow slipped past the toolkit filter.

## Things that did NOT change
- No new fields on `Assistant`, `Skill`, or `Workflow` response models — governance is enforced server-side against the existing `toolkits`/`tools` fields already sent by the frontend.
- No changes to the assistant/skill/workflow list or detail GET responses.
- Everything above is inert with the flag off — no new empty states, warnings, or errors appear anywhere until an admin both enables the flag and saves a non-empty policy.

---

## 2. Codebase Findings

### Existing Implementations

- `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx` — the shared toolkit tree component. Fetches the full toolkit/tool catalog unconditionally on mount via `assistantsStore.getAssistantToolkits()` (`GET v1/assistants/tools`), and renders `AvailableToolsSection` (internal toolkits), `ExternalToolsSection`, `McpServersSection`. This is the exact component the story requires extending with a governance mode.

  Verbatim `ToolsConfigurationProps`:
  ```ts
  interface ToolsConfigurationProps {
    toolkits: AssistantToolkit[]
    mcpServers: MCPServerDetails[]
    onToolkitsChange: (toolkits: AssistantToolkit[]) => void
    onMcpServersChange: (mcpServers: MCPServerDetails[]) => void
    singleToolSelection?: boolean
    defaultOpenSection?: ToolkitSection            // 'tools' | 'mcp'
    showNewIntegrationPopup: (project: string, credentialType: string) => void  // REQUIRED, no default
    customToolkitRenderer?: { [toolkitType: string]: React.ComponentType<ComponentProps<typeof Toolkit>> }
    showInternalTools?: boolean   // default true
    showMcpServers?: boolean      // default true — governance mode should pass false
    isAIGenerated?: boolean
    renderHint?: () => React.ReactNode
    renderTitleExtra?: () => React.ReactNode
    description?: string
    availableToolsDescription?: string
    showWrapper?: boolean         // default true; ToolSelector uses false for popup embedding
  }
  ```
  `showNewIntegrationPopup` has no default and is required — governance mode ("no integration or credential affordances") must still supply a no-op or the type will fail to compile. There is **no existing prop to hide settings/credential affordances inside `Toolkit.tsx` itself** — governance mode will likely need either a new prop threaded through, or a `customToolkitRenderer` override for every toolkit type. Flagged as an open design question for planning.

- `src/pages/assistants/components/AssistantForm/components/Toolkits/AvailableToolsSection.tsx`, `Toolkit.tsx`, `ToolkitHeader.tsx`, `PluginToolkit.tsx`, `ToolkitsPanelLayout.tsx`, `ToolkitDetailModal.tsx` — per-toolkit render/selection widgets. `customToolkitRenderer` type is `React.ComponentType<ComponentProps<typeof Toolkit>>`.
- `src/pages/assistants/components/AssistantForm/components/Toolkits/ExternalToolsSection.tsx`, `McpServersSection.tsx` — external/MCP sections; governance mode should disable both via `showInternalTools`/`showMcpServers`.
- `src/hooks/useToolkitSelection.ts` — `toggleSingleTool`, `toggleMultiTool`, `toggleAllTools`, `updateToolkitSetting`, `updateToolSetting`, `updateToolkitAutoLookup`, `updateToolAutoLookup`. A governance mode can likely reuse `toggleMultiTool`/`toggleAllTools` directly (same `AssistantToolkit[]` state shape) and skip the `*Setting`/`*AutoLookup` handlers since governance has no credential/integration affordances.
- `src/store/assistants.ts` (~line 500-505) — `getAssistantToolkits()` (`GET v1/assistants/tools`) is the single source of the toolkit/tool catalog. The governance page drives approval selection against this same catalog — no new catalog-fetch endpoint needed, only a new endpoint for the approved-policy state itself.
- `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` — consumes `ToolsConfiguration` with local `useState` for `toolkits`/`mcpServers`; on submit sends `toolkits` (as `ToolKitDetails[]`) and `mcp_servers` as part of `CreateAssistantDto`. Defines and exports `AssistantFormContext` — `{ isEditing?, isChatConfig?, assistant?, project: string, goBack?() }`, default `{ project: '' }` — which `ToolsConfiguration` reads via `useContext` for `project`/`isChatConfig`.
- `src/pages/skills/components/SkillForm.tsx` — consumes `ToolsConfiguration` via `watch('toolkits')`/`setValue`; wraps in `AssistantFormContext.Provider` (reuses the assistant form's context rather than a new one). No dedicated test exists; `EditSkillForm.test.tsx` mocks `SkillForm` out entirely.
- `src/pages/workflows/editor/configPanels/components/ToolSelector.tsx` — `singleToolSelection={true}`, `showWrapper={false}`, staged local state committed on popup submit; two `ToolsConfiguration` instances (tools + MCP), each wrapped in `AssistantFormContext.Provider`. Untested.
- `src/pages/workflows/editor/configPanels/components/VirtualAssistantForm.tsx` — `defaultOpenSection` from workflow validation issues (`ToolkitSection` type exported from `ToolsConfiguration.tsx`); persists via react-hook-form, converted via `getToolkitsFromConfiguration`/`getMCPServersFromConfiguration` (`src/utils/workflows.ts`). Only a zod schema test exists (`VirtualAssistantForm.schema.test.ts`); the component itself is untested.
- `src/pages/settings/administration/MCPManagementPage.tsx` — structural precedent: `SettingsLayout` wrapper, `Table` + `useSnapshot(mcpStore)`, feature-flag early-return (`useMcpEnabled()` + redirect), modal/details sidebar, header action button. No page-level test exists (only a nested `MCPServerActions.accessibility.test.tsx`); `useMCPManagement.ts` hook has zero tests — a real gap.
- `src/pages/settings/administration/CustomerConfigurationPage.tsx` — **the closest precedent for a save-driven (not tabular) admin page** and the generic-DECLARATIONS-rendering screen referenced by the backend handoff. `canEdit = user?.isAdmin || user?.isMaintainer` via `useSnapshot(userStore)`; redirect + `toaster.error` if unauthorized; `useSnapshot(customerConfigurationStore)`; `handleSave`/`handleReset` wrap store calls in try/catch + `toaster`; `SettingsLayout` with `rightContent` header action. Well covered by `__tests__/CustomerConfigurationPage.test.tsx` (270 lines) — **this is the direct template to copy** for both the page implementation and its test.
- `src/pages/settings/components/SettingsLayout.tsx` — shared layout wrapper (`contentTitle`, `content`, `rightContent`) used by both precedent pages; expected reuse target for the new governance page.
- `src/pages/settings/tabs.tsx` — `getNavigationTabs(isAdmin, awsSupported, isMaintainer, isProjectAdmin, isAuditor)` builds `administrationChildren` via `buildAdministrationChildren(ctx)`. Admin branch is a flat array gated by feature-flag booleans on `ctx`, `.sort((a,b) => a.name.localeCompare(b.name))` at the end (alphabetical, not curated order). Maintainer (non-admin) branch is an explicit short hardcoded list — comment at line ~111 ("the write guard admits maintainers too, so the tab must reach them") is the precedent for the new governance tab, which must also reach maintainers explicitly.
- `src/router.tsx` (imports ~69-82, `settingsRoutes` ~479-577) — route registration convention; feature-flag-gated pages use `element: <FeatureGuard featureFlags={...}><XPage /></FeatureGuard>` (single flag or array). `FeatureGuard` (`src/components/FeatureGuard.tsx`) throws a 404-shaped error (caught by router ErrorBoundary) when the flag is off — a different UX convention from `CustomerConfigurationPage`'s client-side redirect+toast for role checks. The new route needs **both**: flag via `FeatureGuard` at the route level, role (admin/maintainer) via the `CustomerConfigurationPage`-style `useEffect`+`toaster.error`+`navigate` inside the page component.
- `src/utils/api.ts` — the single HTTP client (`api.get/post/put/patch/delete`). On non-OK response, `parseErrorBody()` expects `{ error: { message, details?, help? } }` (interface `ErrorBody`) and auto-toasts via `handleError()`/`formatErrorMessage()` unless `skipErrorHandling` is set. **This exactly matches the story's save-time 400 shape** — assistants/skills/workflows save calls get this error surfaced for free, no new UI code needed for that path.
- `src/utils/workflowEditor/helpers/backendErrorHandler.ts` — `processBackendError()`/`WorkflowValidationError`, a second parallel handler for a different `{ message, help, details }` shape (no `error` wrapper, no `code`) used specifically by the workflow editor. Demonstrates the codebase's existing "different shape needs a different handler" convention — directly relevant since the policy-PUT `{ code, message, details, help }` shape (no `error` wrapper) matches neither existing handler.
- `src/store/mcp.ts` — CRUD store precedent (list-based) — `proxy()`, `loading`/`error`, try/catch/finally, generic `error.response?.data?.message ?? error.message` fallback (not `ErrorBody`-aware).
- `src/store/customerConfiguration.ts` — CRUD store precedent for a single-object settings resource (`indexSettings`/`saveSetting`/`resetSetting`) — the closest analogue for a governance-policy GET/PUT store.
- `src/types/entity/assistant.ts` — `AssistantToolkit { toolkit, tools: Tool[], auto_credentials_lookup?, label, settings_config, settings?, is_external }`, `Tool { name, label, settings?, settings_config, description?, user_description?, serverConfig?, tool: any, isUnavailable? }` — canonical shapes `ToolsConfiguration` operates on. Also `ToolKitDetails`/`ToolDetails` (save-DTO shapes) and `MissingTool`/`MissingIntegrationByCredentialType` — an existing "why this tool doesn't work" UI pattern worth reviewing as precedent for surfacing "this tool is blocked and why" (AC8).
- No file anywhere under `src/` matches `mcp_auth_warnings`, `mcpAuthWarning`, `auth_warning`, or `authWarning` (exhaustive case-insensitive grep). **The pattern the backend handoff says to mirror does not exist in this frontend codebase.** The nearest analog is a fully-typed `MCPAuthGateServer` object (`src/types/entity/mcpAuth`, fields like `status`, `error_context`, `pending_initiate`), not a generic warnings array/metadata key. Chat message metadata handling worth inspecting further during planning: `ChatAiMessage.tsx`, `ChatSidebar.tsx`, `ChatPrompt.tsx`, `ChatUserMessage.tsx`.

### Architecture and Layers Affected

- **Presentation/pages**: `src/pages/settings/administration/*Page.tsx` (new governance admin page), `src/pages/assistants|skills|workflows/**` (toolkit-consuming forms, unchanged call sites but affected by the new "approved" filtering)
- **Shared component layer**: `src/pages/assistants/components/AssistantForm/components/Toolkits/*` (the toolkit tree itself — the component being extended)
- **Hooks**: `src/hooks/useToolkitSelection.ts`, `src/hooks/useFeatureFlags.ts` (new `useToolkitGovernanceEnabled`)
- **State (Valtio stores)**: `src/store/*.ts` — new store needed (e.g. `src/store/toolkitGovernance.ts`), alongside existing `assistants`, `mcp`, `customerConfiguration`, `appInfo`, `user`
- **HTTP client**: `src/utils/api.ts` — new `GET/PUT v1/toolkit-governance/policy` calls
- **Routing/access control**: `src/router.tsx` (+ `FeatureGuard`), `src/pages/settings/tabs.tsx` (nav composition from role + flag)
- **Types**: `src/types/entity/*.ts` — new types for the approved-policy shape

### Integration Points

- `ToolsConfiguration` → `src/hooks/useToolkitSelection.ts`, `src/store/assistants.ts` (`getAssistantToolkits`/`availableToolkits`), `src/store/settings.ts` (`settingsStore`), `src/hooks/useFeatureFlags.ts` (`useMcpEnabled`)
- `SkillForm.tsx` → `ToolsConfiguration` (cross-domain: skills depends on assistants' component)
- `ToolSelector.tsx` / `VirtualAssistantForm.tsx` (workflows) → `ToolsConfiguration` and → `AssistantForm.tsx` (for `AssistantFormContext`) — cross-domain: workflows depends on assistants
- `src/pages/settings/administration/*Page.tsx` → `SettingsLayout` and → store → `src/utils/api.ts`
- `src/router.tsx` → administration page components + `FeatureGuard` → `src/store/appInfo.ts`
- `src/pages/settings/tabs.tsx` → `src/utils/featureFlags.ts` (non-reactive checks, since `getNavigationTabs` is a plain function, not a hook) + `src/utils/enterpriseEdition.ts`
- New governance page will need `AssistantFormContext.Provider` wrapping `ToolsConfiguration`, since `ToolsConfiguration` unconditionally reads `project`/`isChatConfig` from that context — but governance is org-wide, not per-project. `showNewIntegrationPopup` is also project-scoped in this context, which conflicts with a projectless governance surface. **Open design question for planning**: what `project` value the governance page context should supply, and whether `ToolsConfiguration` needs a genuinely project-less mode.
- Chat metadata rendering (for `toolkit_governance_warnings`, AC8) has no existing mirror-able pattern (see above) — planning should budget time to inspect `ChatAiMessage.tsx` metadata handling directly, or design the warning surface fresh rather than "extend an existing renderer."

### Patterns and Conventions

- Shared, mode-driven component (`ToolsConfiguration`) reused across 4+ surfaces via boolean/callback props rather than forking — the intended pattern for governance mode too.
- `AssistantFormContext` is reused by non-assistant consumers purely to supply `{ project, isChatConfig }` — even though semantically "assistant"-named. Governance page must supply the same context shape (see open question above).
- Admin pages: `SettingsLayout` wrapper + `useSnapshot(store)` + role check (`user?.isAdmin || user?.isMaintainer`) with `useEffect` redirect + `toaster.error` for unauthorized access.
- Feature flags: central `FEATURE_FLAGS` const map (`src/constants/featureFlags.ts`) → named `use*Enabled()` (reactive, `src/hooks/useFeatureFlags.ts`) / `is*Enabled()` (non-reactive, `src/utils/featureFlags.ts`) wrapper per flag → consumed as page-level early-return (`MCPManagementPage`) or `<FeatureGuard featureFlags={...}>` route wrapper (`router.tsx`). `features:webSearch` is an inconsistent outlier (no `FEATURE_FLAGS` entry, called with a raw string literal) — the more complete `features:schedulersView` pattern (constant + named hook wrapper) is the one to mirror for `toolkitGovernance`.
- Tabs composed by role via `buildAdministrationChildren`: admin gets the full alphabetically-sorted list; maintainer gets an explicit hardcoded subset; auditor gets its own subset.
- Store convention: Valtio `proxy()` holding data + `loading`/`error` fields; each async method does try/catch/finally with `loading = false` in `finally`.
- **Error-shape handling is NOT unified** across the codebase: `api.ts`'s automatic toast expects `{ error: { message, details, help } }` (matches save-time enforcement 400 exactly — free); the workflow editor has a bespoke `processBackendError` for `{ message, help, details }` (no wrapper); **no existing handler covers `{ code, message, details, help }` (no `error` wrapper)** — the shape used by the policy-PUT validation errors. Planning must decide: `skipErrorHandling: true` + a new small parser/toaster call (analogous to `processBackendError`), or a normalization step before the response reaches `api.ts`'s generic handler.
- Route gating conventions differ by concern: feature-flag → `FeatureGuard` → 404 on disabled; role → client-side redirect + toast. The new page needs both, composed together.

---

## 3. Documentation Findings

### Guides and Architecture Docs

- `.ai-run/guides/architecture/architecture.md` — canonical layer diagram (Pages→Store→API); Extension-Points checklist (types/constants/store/pages/routes/nav/enterprise-gate/tests) maps directly onto adding the governance admin page + policy store.
- `.ai-run/guides/architecture/routing-patterns.md` — route registration convention for `src/router.tsx`; explicitly references `MCPManagementPage.tsx:17-66` as the `useNavigate` example and `AdministrationPage.tsx:25-30` (`user?.isAdmin`) as the component-level admin gate example.
- `.ai-run/guides/components/component-patterns.md` — props typing/mode-extension conventions: prefer a single semantic prop (e.g. `mode: 'assistant' | 'governance'` or `isGovernanceMode: boolean`) over many parallel per-feature props — directly applicable to adding a "governance mode" to `ToolsConfiguration.tsx`. Also documents a 300-line soft limit per component; extract a sub-component/render-helper if the governance branch grows large.
- `.ai-run/guides/patterns/state-management.md` — Valtio store template, CRUD table, filtered-store pattern. No existing store references toolkit governance (confirmed via grep, zero hits for `toolkitGovernance`/`toolkit-governance`/`toolkit_governance` in `src/`) — a new store follows the standard `loading`/`error` + async-method template.
- `.ai-run/guides/development/api-integration.md` — documents the `api.get/put` wrapper, `.json()` parsing rule, `skipErrorHandling` option, and a "Backend Semantic Contracts" section warning that empty-list-means-"no restriction" semantics (exactly this policy's `approved_toolkits: []` meaning) must be read from the backend and documented in a code comment, not assumed from the UI.
- `.ai-run/guides/development/security-patterns.md` — no governance-specific content, but confirms the two-layer public-config model (`import.meta.env`/`window._env_`) is consistent with this flag being UI-only gating with server-side enforcement.
- `.ai-run/guides/development/error-handling-patterns.md` — layer-responsibility table, store error pattern (`toaster.error` + `error` field), and a Form Validation Errors section (Yup schema, `yupResolver`, inline `errors.<field>.message`) — relevant to both the `ExtendedHTTPException`-shaped PUT validation errors (surface `details` inline, naming the offending toolkit/tool) and the plain `error.message` save-time enforcement shape (generic toast/inline per the handoff doc's own instruction).

### Architectural Decisions

- No formal ADRs found (no `ADR:`/`DECISION:` tagged content anywhere in `.ai-run/guides/` or the searched source directories).
- No `NOTE:`/`HACK:`/`TODO:` markers found in `src/pages/settings/administration/` or `src/pages/assistants/components/AssistantForm/components/Toolkits/`.
- The untracked `frontend-handoff-toolkit-governance.md` at the repo root functions as the de facto design decision record for this ticket — it is backend-authored and is the primary source of truth for API shapes and semantics (not duplicated anywhere in `.ai-run/guides/`). It is not yet a committed artifact (untracked per git status).

### Derived Conventions

- **Component mode extension**: single semantic prop over parallel per-feature props (per `component-patterns.md`).
- **Route registration**: add a new `RouteObject` inside `settingsRoutes` in `src/router.tsx` (~line 479-577), gated by `<FeatureGuard featureFlags={FEATURE_FLAGS.TOOLKIT_GOVERNANCE}>` (or an array if paired with an enterprise flag), plus in-component role gate mirroring `AdministrationPage.tsx:25-30`. Add a route-id constant to `src/constants/routes.ts`; reuse `src/pages/settings/administration/utils/goBackAdministration.ts` if back-navigation is needed.
- **Feature flag gate**: `useFeatureFlag(name)` (`src/hooks/useFeatureFlags.ts:61`) reactively, `isFeatureEnabled(name)` (`src/utils/featureFlags.ts`) non-reactively (needed inside the plain-function `getNavigationTabs` in `tabs.tsx`). Add `FEATURE_FLAGS.TOOLKIT_GOVERNANCE = 'features:toolkitGovernance'`, `useToolkitGovernanceEnabled()`, `isToolkitGovernanceEnabled()` following the `schedulersView` pattern exactly.
- **State management**: new `src/store/toolkitGovernance.ts` following the `customerConfigurationStore` single-object GET/PUT template (`loading`/`error`, async `fetchPolicy()`/`savePolicy()`, `.json()` parsing, `finally { loading = false }`).
- **API integration / error handling**: GET/PUT via `api.get`/`api.put`. Branch explicitly in the catch block: `ExtendedHTTPException` shape (`{ code, message, details, help }`, no `error` wrapper — needs a new small parser, since neither `api.ts`'s built-in handler nor `processBackendError` covers this shape) for PUT validation errors (surface `details` inline); plain `{ error: { message, details: null, help: null } }` (handled for free by `api.ts`) for save-time enforcement 400s.
- **Admin page conventions**: `src/pages/settings/administration/` has ~119 files already (MCPManagementPage, UsersManagementPage, ProvidersManagementPage, BudgetsManagementPage, CustomerConfigurationPage, etc.) — new governance page should follow the `<Feature>ManagementPage.tsx` naming + `components/`/`utils/` co-location convention.
- **Audit logging**: successful PUT is recorded under `domain: "toolkit_governance"`, `entity_type: "toolkit_governance_policy"`, `event_type: "policy_updated"` — relevant if there's an activity-log admin screen (`ActivityEventsPage` exists per test file names but was not opened in this research pass; verify during planning whether it needs to recognize the new domain/entity type or renders generically).

---

## 4. Testing Landscape

### Existing Coverage

- **No dedicated unit test exists for any of the five components central to this story**: `ToolsConfiguration.tsx`, `AssistantForm.tsx`, `SkillForm.tsx`, `ToolSelector.tsx`, `VirtualAssistantForm.tsx` (only a zod schema test for the latter).
- Toolkit selection UI is exercised only indirectly via `src/pages/assistants/__tests__/NewAssistantPage.integration.test.tsx` and `EditAssistantPage.integration.test.tsx`, using `mockAPI('GET', 'v1/assistants/tools', [createToolkitFixture()])` and asserting `toolkits` appears in the POST body. Comment confirms: "ToolsConfiguration fetches on mount."
- Sub-pieces of the Toolkits folder have solid unit coverage as sibling patterns: `Toolkits/__tests__/ToolkitAutoLookup.test.tsx` (pure presentational, hand-built props, no store/API mocking), `GitDatasourceHint.test.tsx`, `IntegrationSelectDropdown.test.tsx`, `IntegrationSelector.test.tsx`, `ToolkitSharePointIntegration.test.tsx`, and 11 files under `Toolkits/MCPToolkit/__tests__/*` (including `MCPAuthPromptWiring.test.tsx`, the closest existing analog to a "warnings/wiring" test, but built around a typed `MCPAuthGateServer` object, not a generic warnings array).
- `CustomerConfigurationPage.test.tsx` (270 lines) — well covered; mocks `useNavigate`, `toaster`, sets `userStore.user` directly via an `asUser(isAdmin, isMaintainer)` helper, seeds the store's methods as `vi.fn()`s. Covers rendering, empty state, override badges, save/validate/reset, reset-all, and an explicit permission redirect test. **This is the direct template to copy** for the new governance page's test file.
- `MCPManagementPage.tsx` has **no page-level test at all** (only `components/__tests__/MCPServerActions.accessibility.test.tsx` one level down); `useMCPManagement.ts` has zero tests.
- `src/pages/settings/__tests__/tabs.customerConfiguration.test.tsx` and `tabs.auditor.test.tsx` call `getNavigationTabs(...)` directly (no render), mock `@/utils/featureFlags` wholesale and `@/utils/enterpriseEdition`, and mock SVG icon imports — **the exact pattern to follow** for testing the new flag+role-gated tab entry.

### Testing Framework and Patterns

- Vitest (workspace mode, `vitest.workspace.ts`) + `@testing-library/react` + `@testing-library/user-event`. Two projects: `unit` (excludes `*.integration.test.*`, jsdom, mocks `@/utils/api`/`@/utils/storage`/`valtio` so `useSnapshot` is a non-reactive pass-through — unit tests must set store fields directly before `render()`) and `integration` (real fetch-mock via `mockAPI()` + `RouterProvider`, `FeatureGuard` mocked to always render children so flag enforcement is NOT tested at integration level, only in `FeatureGuard.test.tsx` itself).
- No MSW, no shared fixtures directory — every test inlines its own small factory function (e.g. `createToolkitFixture(overrides)`, `declaration(overrides)`).
- Permission state: direct store mutation `userStore.user = { isAdmin, isMaintainer } as User` (no context/provider wrapper needed, since unit-test valtio mock is non-reactive).
- Feature-flag state tested two ways: pure-function tests against `getNavigationTabs(...)` with `featureFlags` module fully mocked, or component-render tests seeding `appInfoStore.configs = [{ id: 'features:x', settings: { enabled } }]` directly.
- `src/constants/featureFlags.ts` has a matching `src/constants/__tests__/featureFlags.test.ts` asserting each constant's string value; `src/utils/featureFlags.ts` wrappers are unit-tested in `src/utils/__tests__/featureFlags.test.ts`. A new `TOOLKIT_GOVERNANCE` constant + `isToolkitGovernanceEnabled()` fits both files' existing patterns directly.

### Coverage Gaps

- `ToolsConfiguration.tsx`, `AssistantForm.tsx`, `SkillForm.tsx`, `ToolSelector.tsx`, `VirtualAssistantForm.tsx` — no dedicated unit tests exist; governance-mode-specific behavior will be entirely new test surface.
- `MCPManagementPage.tsx` / `useMCPManagement.ts` — no page/hook-level precedent to diff a new page's test structure against, beyond `CustomerConfigurationPage.test.tsx`.
- No `mcp_auth_warnings` precedent exists anywhere (test, string, or type) — the new `toolkit_governance_warnings` rendering has no direct test template either.
- `features:toolkitGovernance` does not exist yet in `src/constants/featureFlags.ts`/`src/utils/featureFlags.ts` — must be added before real-constant-based flag tests can be written (existing flag tests mock the module wholesale, so this isn't strictly blocking, but consistency requires it).
- No shared toolkit/tool mock fixture module exists under `src/test-utils` — a governance test suite will need its own inline fixture, or this is an opportunity to extract a shared one (design choice, not a strict blocker).
- No existing test file for a tab entry gated by both role AND a feature flag simultaneously (existing tab tests cover role-only or flag-only cases separately as far as located) — worth confirming during test design.

---

## 5. Configuration and Environment

### Environment Variables

- No `VITE_*` env vars exist or are needed for `toolkitGovernance` — feature flags are not build-time baked; they come exclusively from the dynamic `v1/config` API (customer-config backend). This matches the task's premise that `CUSTOMER_CONFIG__FEATURES__TOOLKIT_GOVERNANCE` is a backend-owned env var, not a frontend build-time one.
- `.env`/`.env.local` contain only unrelated build-time vars (`VITE_API_URL`, `VITE_ENV`, assistant slugs, local SSO vars) — none relate to toolkit/admin settings.

### Configuration Files

- `config.js` (repo root) — local dev run-time config; sets `window._env_` with `VITE_API_URL`, `VITE_ENV`, `VITE_APP_VERSION` only. No feature flags here.
- `deploy-templates/templates/configmap.yaml` — Helm-rendered `config.js`; same three keys plus generic `{{ .Values.extraConfig }}` passthrough (arbitrary `VITE_*` keys). No feature-flag entries.
- `deploy-templates/values.yaml` (~line 137-139) — `extraConfig: {}` with comment confirming feature flags do NOT go through this path.
- `src/store/appInfo.ts` — `appInfoStore` fetches dynamic customer/feature config via `GET v1/config` (`fetchCustomerConfig()`/`refetchCustomerConfig()`), storing `ConfigItem[]` in `configs`. This is the run-time, backend-served feature-flag source.
- `src/store/customerConfiguration.ts` — `customerConfigurationStore`; talks to `GET/PUT/DELETE v1/config/declarations`. The admin-editable "declarations" store (`indexSettings()`, `saveSetting(componentId, settings)`, `resetSetting(componentId)`).
- `src/pages/settings/administration/CustomerConfigurationPage.tsx` — **confirmed as the generic DECLARATIONS-rendering settings screen** referenced by the backend handoff. Renders each `SettingDeclaration` generically via `<SettingCard>` (no per-flag hardcoding); calls `appInfoStore.refetchCustomerConfig()` after save/reset. **Confirms: if the backend adds a toolkitGovernance declaration to `v1/config/declarations`, no new UI work is needed on this screen** — distinct from (and does not replace) the new dedicated governance admin page required by this story, which is a separate UI surface entirely.

### Feature Flags and Deployment Concerns

- Pattern for `features:webSearch` and `features:schedulersView` (to be mirrored for `toolkitGovernance`):
  1. Non-reactive check: `isFeatureEnabled(featureName)` in `src/utils/featureFlags.ts` reads `appInfoStore.configs`, looks up by `id === featureName`, returns `config?.settings?.enabled ?? false`.
  2. Reactive hook: `useFeatureFlag(featureName): [isEnabled, isLoaded]` in `src/hooks/useFeatureFlags.ts` via `useSnapshot(appInfoStore)` + `useMemo`. `schedulersView` has a named wrapper `useSchedulersViewEnabled()`; `webSearch` is called inline (inconsistent, no wrapper, no constant) — **mirror `schedulersView`, the more complete pattern**.
  3. Constant registry: `FEATURE_FLAGS.SCHEDULERS_VIEW = 'features:schedulersView'` in `src/constants/featureFlags.ts` (webSearch is NOT declared here). Add `FEATURE_FLAGS.TOOLKIT_GOVERNANCE`.
  4. Route gating: `src/router.tsx:308-314` wraps schedulersView routes with `<FeatureGuard featureFlags={FEATURE_FLAGS.SCHEDULERS_VIEW}><Outlet/></FeatureGuard>`, throwing 404 if disabled.
  5. Nav tab gating: `src/pages/settings/tabs.tsx` conditionally spreads admin tabs based on flag getters (`isMcpEnabled()`, `isCostCentersEnabled()`, etc.) inside `getNavigationTabs()`/`buildAdministrationChildren()`.
  6. Value source for all flags: `GET v1/config` → `appInfoStore.configs`, populated via `fetchCustomerConfig()`/`refetchCustomerConfig()`. Flag IDs use `features:camelCase`, mapped by backend from `CUSTOMER_CONFIG__FEATURES__*` — `features:toolkitGovernance`/`CUSTOMER_CONFIG__FEATURES__TOOLKIT_GOVERNANCE` fits this convention exactly.
- No `deploy-templates`/Dockerfile/`.env` changes are required in this repo for the flag itself — it is entirely backend-owned via `v1/config` (read) and `v1/config/declarations` (admin-editable, generically rendered). Only frontend code changes (constant, hook wrapper, route guard, nav tab entry, new page) are needed, plus whatever the backend declares.

---

## 6. Risk Indicators

- **No mirror-able `mcp_auth_warnings` pattern exists anywhere in the frontend codebase.** The backend handoff explicitly instructs the frontend to "extend the same rendering" for `toolkit_governance_warnings`, but an exhaustive grep found no such renderer, string, or metadata key. AC8 ("owner sees which tool is blocked and why") has no existing UI precedent to adapt — this needs either a fresh design or a deeper investigation of chat message metadata handling (`ChatAiMessage.tsx` and related) before implementation, not just "extend the existing pattern" as the handoff doc assumes.
- **No test coverage on any of the five core components this story touches** (`ToolsConfiguration.tsx`, `AssistantForm.tsx`, `SkillForm.tsx`, `ToolSelector.tsx`, `VirtualAssistantForm.tsx`). Any regression introduced by adding governance mode has no existing safety net beyond two integration tests that don't exercise the new mode.
- **`ToolsConfiguration` has no built-in mechanism to suppress settings/credential UI per-toolkit.** The story requires "no integration or credential affordances" in governance mode, but no existing prop hides this inside `Toolkit.tsx`. This may require a new prop threaded through several layers (`ToolsConfiguration` → `AvailableToolsSection` → `Toolkit`), which is more invasive than "just pass a mode flag."
- **`showNewIntegrationPopup` is a required prop with no default** and is inherently project-scoped (via `AssistantFormContext`). Governance is org-wide, not per-project, creating friction: the governance page must synthesize a `project` value and a no-op `showNewIntegrationPopup`, which is a workaround rather than clean support for a projectless mode. Worth flagging to product/design as a possible follow-up refactor.
- **Three incompatible backend error shapes must be handled correctly and distinctly**: (1) PUT policy validation errors `{ code, message, details, help }` (no `error` wrapper) — matches neither of the two existing frontend error handlers (`api.ts`'s `ErrorBody` parser or `processBackendError`) and needs new code; (2) save-time enforcement `{ error: { message, details: null, help: null } }` — handled for free by `api.ts`; (3) skill YAML frontmatter malformed-`toolkits` returns `400 "Invalid skill format"` with a `details` string — needs to be traced to its actual current handling path in skill import UI (not researched in this pass, flagged for planning).
- **`CustomerConfigurationPage.tsx`'s generic DECLARATIONS rendering and the new dedicated governance page are two separate, easily-conflated UI surfaces.** Confirmed the backend's "no new UI work needed if DECLARATIONS renders generically" applies only to the feature-flag *toggle* screen, not to the governance policy *editor* page itself, which is 100% new frontend work. Risk that this distinction gets blurred during planning or implementation.
- **`ActivityEventsPage`** (audit log screen, existence confirmed only via test file naming, not opened) may need to recognize the new `toolkit_governance`/`toolkit_governance_policy` domain/entity-type for the AC-adjacent audit trail — not confirmed whether it renders generically or needs code changes. Follow-up read required during planning.
- **Tab visibility to maintainers requires an explicit, easy-to-miss addition.** The maintainer branch of `buildAdministrationChildren` is a short hardcoded list, unlike the admin branch's generic conditional-spread pattern — a naive implementation might add the governance tab only to the admin branch and silently fail AC1/AC2 for maintainers.
- **No shared toolkit/tool test fixture exists** — every existing test inlines its own; a governance test suite adds yet another inline fixture unless this story also extracts a shared one (scope/complexity decision for planning).
- Requirements are otherwise detailed and concrete (full backend handoff doc with exact request/response shapes, error messages, and enforcement points) — Requirements Clarity risk is low for backend integration, but UI/UX specifics (exact approval-mode visual treatment, how "narrow a toolkit to specific tools" should look, how blocked-tool warnings should render on an assistant's own page) are not specified and will need design decisions during planning.

---

## 7. Summary for Complexity Assessment

This task touches four architectural layers: the shared component layer (`ToolsConfiguration.tsx` and its `Toolkits/` sub-component family), a new presentation-layer admin page (`src/pages/settings/administration/`), state management (a new Valtio store for the policy GET/PUT), and routing/access-control composition (`router.tsx` + `tabs.tsx`). The likely file-change surface is moderate-to-large: at minimum, `ToolsConfiguration.tsx` and 2-4 sibling Toolkits components (to add a governance mode and suppress credential affordances), one new page component plus supporting hooks/utils, one new store file, one new types file for the policy shape, additions to `FEATURE_FLAGS`/`useFeatureFlags`/`featureFlags.ts`, `router.tsx`, and `tabs.tsx` — roughly 12-18 files touched or created, before tests. Because governance mode must also be read by the *ordinary* selection mode across three existing consumers (AssistantForm, SkillForm, workflow editor), any change to `ToolsConfiguration`'s core filtering logic has a wide blast radius even though the story frames it as additive.

Technical novelty is mixed. The admin-page shell, feature-flag gating, and store CRUD pattern all have strong, well-tested precedents to copy nearly verbatim (`CustomerConfigurationPage.tsx` + its test, the `schedulersView` flag pattern, `customerConfigurationStore`). However, two aspects are genuinely novel with no existing pattern: (1) suppressing credential/settings affordances inside the shared toolkit tree — no current prop supports this, requiring new plumbing through 2-3 component layers; and (2) the `toolkit_governance_warnings` chat-metadata rendering the backend handoff explicitly assumes can "mirror `mcp_auth_warnings`" — that pattern does not exist anywhere in this codebase, so this is greenfield UI design work disguised as an extension. A third medium-novelty item is reconciling three incompatible backend error shapes, one of which (`{code, message, details, help}`, no wrapper) has no existing frontend handler.

Test coverage posture for the affected surface is poor: none of the five components central to this story (`ToolsConfiguration.tsx`, `AssistantForm.tsx`, `SkillForm.tsx`, `ToolSelector.tsx`, `VirtualAssistantForm.tsx`) have dedicated unit tests today, and `MCPManagementPage.tsx` (the closest structural sibling to the new page, alongside the well-tested `CustomerConfigurationPage.tsx`) has zero test coverage either. This means the story's implementation carries real regression risk with no existing safety net on the shared component, and a meaningful share of the story's effort should go toward new test authorship rather than purely feature code. Key risk factors for complexity scoring: the wide blast radius of changing shared-component internals across four consumers, the two genuinely novel UI surfaces (credential-affordance suppression and warnings rendering) with no precedent to adapt, the three-way error-shape reconciliation, and the near-total absence of existing tests on the component being modified.
