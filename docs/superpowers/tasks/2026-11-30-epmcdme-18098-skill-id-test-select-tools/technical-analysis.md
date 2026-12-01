# Technical Research

**Task**: skill mcp form test tools skill_id
**Generated**: 2026-11-30
**Research path**: filesystem

---

## 1. Original Context

task_context (verbatim task): Review https://jiraeu.epam.com/browse/EPMCDME-18098 and implement UI part: send skill_id from the skill form's Test and Select Tools calls. Backend part is available in the codemie (sibling repo) current branch if needed

Ticket EPMCDME-18098 body (fetched): "[G0] Skill responses return inline MCP server secrets (headers, env, auth token) unmasked". Backend masks every non-empty config.headers value, config.env value and config.auth_token with SENSITIVE_VALUE_MASK in every skill response (GET /v1/skills/<id> etc.). On update, a masked value keeps the stored value of the same server name+key, only when config.url, config.command, config.args and mcp_connect_url are unchanged; otherwise 400. Create/import with a masked value -> 400. Ticket says to check: "How the UI edits the MCP servers of a skill, and whether it sends the mask back unchanged." Depends on EPMCDME-18036 (same fix for assistants; UI side of that already done on this repo: commits d3bdd29be 'Send assistant_id for MCP test and tools, show backend create errors' and a58da4589 — use them as the pattern). The UI part of this ticket: the skill form's MCP "Test" call and "Select Tools" (tools listing) call must send skill_id (when editing an existing skill) so the backend can resolve masked values from the stored skill, the way assistant_id is sent for assistants. The sibling backend repo is at /Users/bohdan_maliar/Projects/codemie-dev/codemie (current branch) — find how the backend MCP test / tools endpoints accept skill_id (request models, routers) and what exactly they expect.
feature_area: skill mcp form test tools skill_id

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: "Test and Select Tools on a saved entity's MCP server must carry the owner id so the backend can restore masked secrets."
- Backend (sibling repo, branch EPMCDME-18098, commit b358befa0a):
  - `codemie/src/codemie/rest_api/models/assistant.py:~472` `MCPServerCheckRequest { mcp_server, assistant_id: str|None, skill_id: str|None }` — body of `POST /v1/assistants/mcp/test`.
  - `codemie/src/codemie/rest_api/routers/assistant/generation.py:~205` `check_mcp_server` calls `resolve_mcp_server_for_call(request.mcp_server, request.assistant_id, user, request.skill_id)`.
  - `codemie/src/codemie/rest_api/routers/assistant/toolkits.py:~140` `get_mcp_tools`: `POST /v1/assistants/mcp_tools`, body = flat `MCPServerDetails`, `assistant_id` and `skill_id` are **optional Query params**.
  - `codemie/src/codemie/rest_api/routers/utils.py:~131-190` `resolve_mcp_server_for_call`: both ids -> 400 "Specify either assistant_id or skill_id, not both"; neither -> any masked field -> 400; `skill_id` -> `Skill.find_by_id` (404 if missing), requires WRITE on the skill (403 otherwise), then `restore_masked_secrets` against `skill.mcp_servers` (changed url/command/args/mcp_connect_url -> 400, stored value never echoed). Result is used for the call only, nothing persisted.
  - Backend tests: `codemie/tests/codemie/rest_api/routers/test_assistant_mcp_check.py`, `test_assistant_mcp_tools.py` (uses `?skill_id=skill-1`), `test_resolve_mcp_server_for_call.py`.
- UI, assistant side (the pattern, already done):
  - `src/store/assistants.ts:128,194,529-534,988-995` — `getMcpTools(mcpServer, assistantId?)` appends `?assistant_id=<encoded>` to `v1/assistants/mcp_tools`; `testMCP(mcpServer, assistantId?)` posts `{ mcp_server, ...(assistantId ? { assistant_id } : {}) }` to `v1/assistants/mcp/test`.
  - `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/useSavedAssistantId.ts:20` — reads `assistant?.id || undefined` from `AssistantFormContext` (`''` on clone/template -> undefined).
  - `.../MCPToolkit/MCPToolkitTest.tsx:51,63,87` — `MCPToolkitTestProvider` (the only caller of `testMCP`; used by `MCPServerDetail.tsx:66` and the MCP form's test button) passes the id; `assistantId` in `useCallback` deps.
  - `.../MCPToolkit/MCPToolkitForm/MCPToolsSelectionStep.tsx:63,127,~190` — only caller of `getMcpTools`; `fetchTools` takes the id; a mount `useEffect` re-fetches on `[assistantId]` change.
- UI, skill side (current state; nothing sends `skill_id`):
  - `src/pages/skills/components/SkillForm.tsx:106,150,~340-382` — watches `mcp_servers`, renders `ToolsConfiguration` (`showMcpServers`) wrapped in `AssistantFormContext.Provider value={{ project, isChatConfig: isCompactView }}` (`:~143`, memo `assistantFormContextValue`). **No `assistant` and no skill id in that context; `SkillForm` props carry no skill id** (props: form, onSubmit, companionFiles, bundleFolders, ... isCompactView).
  - `src/pages/skills/components/EditSkillForm.tsx:~35-110` — has `skill: Skill` (`skill.id`, `src/types/entity/skill.ts:65-66`), builds `useSkillForm(skill)` and renders `<SkillForm ... />` without passing the id.
  - `src/pages/skills/NewSkillPage.tsx:~167` and `src/components/CreateSkillPopup.tsx:~233` — render `<SkillForm>` for unsaved skills (no id exists).
  - `src/pages/skills/hooks/useSkillForm.tsx:~61-110,~165-205` — form defaultValues copy `initialData.mcp_servers` as returned by the backend (masked values stay in form state); `onSubmit` for edit sends `mcp_servers: data.mcp_servers` to `skillsStore.updateSkill(initialData.id, ...)` unchanged (mask sent back, which the backend update path restores: `codemie/src/codemie/service/skill_service.py:~713`).
  - Context type: `src/pages/assistants/components/AssistantForm/AssistantFormContext.ts:19` `{ isEditing?, isChatConfig?, assistant?: Assistant, project, goBack? }`.

Other touched code: `src/types/entity/mcp.ts` (`MCPServerRequest` / `MCPServerDetails`), `ToolsConfiguration.tsx:107,287` (reads context `project`/`isChatConfig`, renders `McpServersSection` -> `MCPToolkit` -> `MCPServerDetail` / `MCPToolkitForm`).

### Decisions Already in the Code
- Convention: the MCP leaf components take the owner id from React context via one hook, not props (`useSavedAssistantId.ts`; plan `docs/superpowers/tasks/2026-11-30-mcp-secrets-mask-ui/plan.md` records "no props change; skills/workflows (context without `assistant`) send nothing"). Alternative: props down `ToolsConfiguration -> McpServersSection -> MCPToolkit -> ...`; reason recorded: avoid changing shared props.
- Convention: id sent only when non-empty (`assistantId ? {...} : {}`); empty string treated as unsaved.
- Convention: transport placement mirrors the backend — body field for `/mcp/test`, query param for `/mcp_tools` (comment in `assistants.ts:~527`).
- Backend decision: `skill_id` and `assistant_id` are mutually exclusive (400 when both). Skill form context currently has no `assistant`, so the existing hook yields `undefined` there.
- Store ownership: both calls live in `assistantsStore` (`src/store/assistants.ts`); `src/store/mcp.ts` and `src/store/skills.ts` have no MCP test/tools calls (grep).

### Task Statements Checked Against the Code
- "UI side of EPMCDME-18036 already done: commits d3bdd29be, a58da4589" — holds (code above present on branch).
- "skill form's Test and Select Tools calls must send skill_id when editing an existing skill" — holds as current gap: `grep skill_id` in `src/pages/skills`, `src/store/assistants.ts` MCP methods finds none; both calls go through the assistant-side store methods.
- "backend accepts skill_id like assistant_id" — holds, with transport as above (body for test, query for tools). Statement unverified only as to deployed backend version (sibling branch is local).
- "on update the UI sends the mask back unchanged" — holds: `useSkillForm.tsx:~179` sends form `mcp_servers` as loaded; no code strips or edits masked values. Editing a server in the MCP form keeps the masked values in the object that Test/Select Tools post (same as assistants).
- "Create/import with masked value -> 400": create form sends whatever is in `mcp_servers`; `createSkill` error display not examined (not in task scope; the assistant-side create error work was in `assistants.ts`, no skill equivalent found in d3bdd29be).

### Consumers of Changed Contracts
- `assistantsStore.testMCP` / `getMcpTools` (optional extra param if extended): callers are only `MCPToolkitTest.tsx:63` and `MCPToolsSelectionStep.tsx:127` (grep across `src`, non-test). Test-side references: `MCPAuthPromptWiring.test.tsx`, `MCPServerDetail*.test.tsx` mock `MCPToolkitTestProvider`/store.
- `AssistantFormContext` (if a skill id were added to it): providers — `AssistantForm.tsx:682`, `SkillForm.tsx:368`, `ToolSelector.tsx:210,238`, `VirtualAssistantForm.tsx:485`, `ScriptToolAccessEditor.tsx:157`; readers — `AssistantSelector.tsx:168`, `ContextSelector.tsx:132`, `LLMSelector.tsx:140`, `SystemPrompt.tsx:61`, `SystemPromptCurrentTab.tsx:67`, `ToolsConfiguration.tsx:107`, `useSavedAssistantId.ts:21`. Workflow providers pass `{ project, isChatConfig: true }` only.
- `SkillForm` (if a prop is added): `EditSkillForm.tsx:93`, `NewSkillPage.tsx:167`, `CreateSkillPopup.tsx:233`.
- MCP components inside `ToolsConfiguration` are also rendered in workflow/chat-config editors (`ToolSelector.tsx`, `VirtualAssistantForm.tsx`); their bodies must stay unchanged (no id).

### Architecture and Layers Affected
Store (`assistants.ts`), MCP toolkit UI components under `pages/assistants/.../Toolkits/MCPToolkit`, skill form (`pages/skills`), shared form context.

### Integration Points
`POST v1/assistants/mcp/test`, `POST v1/assistants/mcp_tools` (backend routers above); `api` client with `skipErrorHandling: true`.

### Patterns and Conventions
Valtio store methods with optional trailing param; context hook for ids; `useCallback` deps include the id; mount effect re-fetches on id change (comment "Runs on mount and again if the saved assistant id arrives or changes after mount").

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (state-management, component-patterns, api-integration, testing). Not read in depth; AGENTS.md rules: tests only on explicit request; git ops only on request; Valtio store pattern.

### Architectural Decisions
Prior plan `docs/superpowers/tasks/2026-11-30-mcp-secrets-mask-ui/plan.md` (EPMCDME-18036) lists skills as out of scope for that ticket and fixes the context-hook approach.

### Derived Conventions
See Decisions above.

---

## 4. Testing Landscape

### Existing Coverage
`src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/__tests__/` (MCPToolkit, MCPServerDetail, MCPAuthPromptWiring, MCPServerConfigStep, etc.); `src/pages/skills/components/__tests__/EditSkillForm.test.tsx` (renders EditSkillForm with mocks), `src/pages/skills/__tests__/NewSkillPage.test.tsx`.

### Testing Framework and Patterns
Vitest + Testing Library (`vite.config.ts` `test.projects`); component mocks via `vi.mock`.

### Coverage Gaps
No test asserts `assistant_id` on `testMCP`/`getMcpTools` (grep of tests found none); none for `skill_id`. The 18036 plan also added no tests.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
None relevant.

### Feature Flags and Deployment Concerns
MCP section gated by `useMcpEnabled()` in `ToolsConfiguration.tsx:~110`.

---

## 6. Risk Indicators

- Speculative: the skill id has no existing path to the MCP leaf components (not in context, not in `SkillForm` props); any route touches either `AssistantFormContext` (7 readers, 5 providers) or `SkillForm` props (3 callers) — see Consumers.
- `useSavedAssistantId` and the store methods are assistant-named; sending both ids yields backend 400, so a skill host must not also populate `assistant` in context.
- Speculative: `skill_id` for skills must be absent on `NewSkillPage` / `CreateSkillPopup` (no saved skill); backend would 404 on a bogus id and 403 for non-writers.
- Workflow/chat-config hosts share these components; their request bodies must remain unchanged.
- No tests cover id propagation; project rule forbids adding tests unless requested.
- Backend verified only from the local sibling branch (EPMCDME-18098), not a deployed environment.

---

## 7. Summary for Complexity Assessment

Small, UI-only change that mirrors the already-merged EPMCDME-18036 pattern. Backend contract is confirmed in the sibling repo: `POST /v1/assistants/mcp/test` takes `skill_id` as a body field next to `mcp_server`; `POST /v1/assistants/mcp_tools` takes it as a query param with the flat server body; the two ids are mutually exclusive and the skill requires WRITE access. Layers: store (two methods in `assistants.ts`), the two MCP components that call them (`MCPToolkitTest.tsx`, `MCPToolsSelectionStep.tsx`), and the skill form plumbing (`SkillForm` / `EditSkillForm` / possibly `AssistantFormContext`) to make the saved skill id reachable.

The only non-mechanical part is how the skill id reaches the MCP leaf components, since today the skill form's context carries only `project` and `isChatConfig`. Shared consumers (workflow editors, assistant form) must keep sending nothing. Test posture: MCP toolkit components have tests but none cover id propagation; skills form has light render tests. No config, migration or backend change.

---

## 8. External References

- Jira EPMCDME-18098: body supplied inline in task_context; not fetched separately.
- Sibling backend `/Users/bohdan_maliar/Projects/codemie-dev/codemie` (resolved, branch EPMCDME-18098, commit b358befa0a "Accept skill_id on MCP server test and tools-list"): facts quoted in Section 2 (models/assistant.py `MCPServerCheckRequest`, routers/assistant/generation.py, routers/assistant/toolkits.py, routers/utils.py `resolve_mcp_server_for_call`; tests under `tests/codemie/rest_api/routers/`).
- Prior UI pattern commits d3bdd29be and a58da4589 (resolved in this repo; d3bdd29be diff read).
