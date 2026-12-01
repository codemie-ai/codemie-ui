# Technical Research

**Task**: assistant mcp-server secrets mask (EPMCDME-18036, UI part only)
**Generated**: 2026-11-30
**Research path**: filesystem

---

## 1. Original Context

Task: "Review https://jiraeu.epam.com/browse/EPMCDME-18036 and implement UI part only". Ticket: "[G0] Assistant responses return inline MCP server secrets (headers, env, auth token) unmasked" (Bug, Critical). Scope = codemie-ui part ONLY; backend is delivered separately and is NOT to be touched.

Backend contract being delivered separately (the UI must work with it):
- API responses (assistant detail by id/slug, default list, versions, version compare, nested_assistants) now return every MCP secret as the mask `********` (platform constant SENSITIVE_VALUE_MASK; the UI has the same constant). Masked values: every non-empty value of config.headers and config.env, config.auth_token, string values under credential keys (client_secret) of config.auth_config, and every non-empty value of credential_values of the server's `settings` and `mcp_connect_auth_token` integrations. Keys/header names stay visible. The integrations list also masks credential values with its own ten-star mask `**********`, which also counts as masked on write.
- On update (PUT /v1/assistants/<id>), masked values sent back keep the stored value only if the server's destination is unchanged (config.url, config.command, config.args, mcp_connect_url, top-level command/arguments, use_custom_config, mcp_config_id, integration_alias, ids of settings/mcp_connect_auth_token, non-secret auth_config values, clear-text env values). Otherwise backend returns 400 with a message naming the server and each field to re-enter (e.g. headers.Authorization). Create/clone (POST /v1/assistants) with any masked secret -> 400 naming server and field.
- MCPServerCheckRequest (POST /v1/assistants/mcp/test) gets an optional `assistant_id`: with it the backend checks WRITE and fills masked values from the stored server of the same name (if destination unchanged); without it, a masked value -> 400 naming the field. Same for POST /v1/assistants/mcp_tools (the server editor's "Select Tools" step): optional `assistant_id`, same rules.
- User-visible UI changes per ticket: secret values in the MCP JSON config and in Credential Review show as `********`; changing an MCP server's URL/command/args/MCP-Connect URL/integration/catalog ref/OAuth URLs/clear-text env value asks for its secrets again (backend 400); clone of an assistant with MCP secrets asks the user to fill them in (backend 400); the MCP test and "Select Tools" step of a saved assistant keep working once the UI sends assistant_id.

UI acceptance criteria to implement (codemie-ui):
- AC18: Given a saved assistant, when the user presses Test on one of its MCP servers or opens the "Select Tools" step of its server editor, then the UI sends `assistant_id`, and the test or tool list runs with the stored secrets without the user re-entering them.
- AC19: Given create, clone, update or test fails with 400 because of a masked secret, then the UI shows the backend message naming the server and field.
- AC20: Given the user opens an assistant and saves without touching the MCP config or the environment-variables section, then the UI sends the masked values back unchanged and the save succeeds.
Also keep in mind the Out-of-scope: skills and workflows (they have their own tickets), encryption at rest, hiding MCP config from view-only users, toolkit credentials. Skills/workflows UI that share MCP components must not regress.

Research questions specific to this task: where the assistant MCP server editor/form, the MCP test call, the mcp_tools ("Select Tools") call, assistant create/update/clone/save flows and their error toast handling live; which existing code (e.g. SENSITIVE_VALUE_MASK handling for prompt variables, env-vars section, Credential Review) already deals with masked values and could mangle `********` before save (e.g. filtering, re-encoding, JSON-config editor round-tripping, differing-from-initial checks); how API 400 detail messages are surfaced today; whether the same MCP components are shared with skills/workflows (so assistant_id must be optional there); and existing tests next to these files.

---

## 2. Codebase Findings

Stack: React 18 + TypeScript, Vite, Valtio stores, react-hook-form + Yup, Vitest. Branch `EPMCDME-18036-ui` has no source changes yet (only `.codemie/codemie-cli.config.json` modified).

MCP dir (`MCP/` below) = `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit`.

### Existing Implementations

**Purpose A: send `assistant_id` on MCP Test and "Select Tools" (AC18)**
- `src/store/assistants.ts:967` `testMCP(mcpServer)` posts `v1/assistants/mcp/test` with body `{ mcp_server: mcpServer }`; default error handling (no `skipErrorHandling`), so `api` toasts the backend error itself. Typed at `:194`.
- `src/store/assistants.ts:526` `getMcpTools(mcpServer)` posts `v1/assistants/mcp_tools` with the flat server as body (not wrapped), `skipErrorHandling: true`. Typed at `:128`.
- No `assistant_id` is sent anywhere today (searched `assistant_id` in these two methods and callers).
- Callers of `testMCP`: `MCP/MCPToolkitTest.tsx:60` (`runTest`, inside `MCPToolkitTestProvider`; prop `mcpServer: MCPServerRequest`). `MCPToolkitTestProvider`/`MCPToolkitTest` are used by:
  - `MCP/MCPServerCard.tsx:167` (compact list card, `<MCPToolkitTest inline mcpServer>`),
  - `MCP/MCPServerDetail.tsx:66` (detail pane, `<MCPToolkitTestProvider mcpServer={server}>`) — both test a saved server from the in-memory `mcpServers` list,
  - `MCP/MCPToolkitForm/MCPServerConfigStep.tsx:176` (editor step 1, test of the typed form, `serverConfig` = `requestServer`).
- Caller of `getMcpTools`: `MCP/MCPToolkitForm/MCPToolsSelectionStep.tsx:124` (`fetchTools`, props `mcpServer: MCPServerRequest`; re-run on auth retry `:147` and Reload/Retry buttons). Rendered only from `MCP/MCPToolkitForm/index.tsx:212` with `requestServer`.
- Request body construction: `MCP/MCPToolkitForm/index.tsx:91` `requestServer` = `buildServerConfig(...)` (`MCPToolkitForm/formHelpers.ts:21`) + `mcp_config_id` + `settings` (stored setting object, or inline typed settings in "new" env-var mode, `buildInlineMcpSettings` `formHelpers.ts:66`). `MCPServerRequest` type: `src/types/entity/mcp.ts:133`.
- Where the saved assistant's id is available: `AssistantFormContext` (`AssistantForm.tsx:214`, value built at `:530` = `{isEditing,isChatConfig,assistant,project,goBack}`). It is read by `ToolsConfiguration.tsx:107` (only `project`, `isChatConfig`). The MCP components (`MCPToolkit`, `MCPServerCard`, `MCPServerDetail`, `MCPToolkitForm`, `MCPToolkitTest`) take no assistant id prop and do not read the context today (searched `AssistantFormContext` under `Toolkits/`: only `ToolsConfiguration.tsx`).
- Assistant id per host form: `EditAssistantPage` passes the fetched assistant (has `id`); `ChatConfigAssistantForm.tsx:136` passes `selectedAssistant` (has `id`); `NewAssistantPage` clone passes a template with `id: ''` (`NewAssistantPage.tsx:~85`, `buildTemplate`) and the source id only goes into `createAssistant(values, skip, sourceAssistantId)` (`:handleSubmit`); "from template" also has `id: ''`.

**Purpose B: assistant save (create / clone / update) and how 400s surface (AC19, AC20)**
- Payload: `src/store/utils/assistants.ts:38` `transformAssistantToCreateDTO` passes `mcp_servers: assistant.mcp_servers` straight through (no filtering/transform of config, settings, headers, env). Form state: `AssistantForm.tsx:262` `useState(assistant?.mcp_servers)`, `:364` `mcp_servers: mcpServers` in `prepareFormData`.
- Create/clone: `src/store/assistants.ts:784` `createAssistant` uses `api.post('v1/assistants', ...)` WITHOUT `skipErrorHandling`, so `api` shows the backend message+details toast (`src/utils/api.ts:574` `handleError` -> `formatErrorMessage` `:145`). Its `catch` (`:797`) returns `error.message ?? 'Failed to create assistant'`; the rejected value is a `Response` clone with `.parsedError` (`api.ts:525`), so `.message` is undefined and the returned `error`/`message` are the generic `Failed to create assistant`. `AssistantForm.tsx:~432` then does `toaster.error(result.error)` and `setFormSubmitError(result.message ?? result.error)`: a second generic toast and a generic inline form error alongside the backend toast. No tests for `createAssistant` error path found (`src/store/__tests__/assistants.test.ts` covers `updateAssistant` only).
- Update: `src/store/assistants.ts:882` `updateAssistant` uses `skipErrorHandling: true`; catch builds `error: formatErrorMessage({error: parsedError})` (toast HTML: `message<br> details`) and `message` = `message. details` (inline plain text), `:915-935`. Covered by `src/store/__tests__/assistants.test.ts:518-572`. Chat-config path uses the same `updateAssistant` (`ChatConfigAssistantForm.tsx:77,109`).
- Submit wiring: `AssistantForm.tsx:~428-437` `handleFormSubmit` -> `useMissingIntegrationsModal` (`src/pages/assistants/hooks/useMissingIntegrationsModal.ts:77-168`, `onError` -> `toaster.error` + `setFormSubmitError`).
- Test/tools 400 surfacing: Test: global `api` toast only (`MCPToolkitTest.tsx` catch sets FAILED status; no own message for a non-auth error). Tools: `MCPToolsSelectionStep.tsx:140-143` builds `${parsedError.message}\n${parsedError.details}` into an `InfoWarning` (skipErrorHandling true so no global toast).

**Purpose C: masked values must survive the load -> edit -> save round trip (AC20)**
- JSON config editor: `MCP/MCPToolkitForm/useMCPForm.ts:30` `configJson = JSON.stringify(mcpServer.config)`; `formatJson` (`MCP/validators.ts:~57`, also debounced in `MCPConfigSection.tsx`) only re-indents; `parseConfigJson` (`validators.ts:~70`) is a plain `JSON.parse`. No filtering/re-encoding of string values; `********` round-trips as a plain string. On invalid JSON `parseConfigJson` returns `{}`.
- `buildServerConfig` (`formHelpers.ts:21`): keeps `config` only if `use_custom_config || !mcpConfigId`, else sets `config = undefined`; copies `name, description, mcp_connect_url, tools_tokens_size_limit, use_custom_config, mcp_config_id`; does NOT copy top-level `command`/`arguments` (form fields exist, `formSchema.ts`), which survive via the merge `{...ms, ...mcpServer}` in `MCPToolkit.tsx:126-135`.
- `settings` (env-vars integration): editor keeps the loaded `Setting` object as is (`useEnvVarMode.ts:~65` `setSettings(mcpServer.settings)`); saved back unchanged (`submitHelpers.ts` `settings: finalSettings`). Typed "new"-mode values start empty (`manualEnvVarValues` `{}`), never seeded from stored values; they are written to a user setting only for marketplace servers with required env vars (`formHelpers.ts:81` `createOrUpdateMcpSetting`).
- Dirty check: `src/pages/assistants/utils/compareFormData.ts:70,89` + `normalizeMcpServersForComparison.ts` compares initial vs current `mcp_servers` by `isEqual` with `settings` reduced to id; unchanged masked values compare equal to themselves.
- Display of `settings.credential_values`: `src/utils/assistants.tsx:262-270` shows keys only.
- No other code reads `mcp_servers[].config.headers/env/auth_token`: searched `mcp_servers` across `src` (hits: stores, types, skills, workflows, `AssistantDetailsSidebarSections.tsx`, marketplace admin review pane `EntityReviewPane.tsx`, `src/utils/assistants.tsx`, `src/utils/workflows.ts`).

**Purpose D: existing handling of masked values elsewhere (precedent)**
- `SENSITIVE_VALUE_MASK = '********'` at `src/constants/index.ts:161`. Used only for prompt variables: `AssistantPromptVariables.tsx:150` (display of sensitive vars), `AssistantPromptVariableForm.tsx:80` (`isMasked = isSensitive && default_value === MASK`, keeps stored value when unchanged).
- `MASKED_VALUE = '**********'` (ten stars) at `src/constants/settings.ts:23`; used by `RecordInput.tsx:125,134` (disables masked field), `OAuthTestAction.tsx:82`, `DetaSourceDetailsProvider.tsx:61`, `IndexProviderForm.tsx:116`, `useCreateIndex.ts:587`. Not used in any MCP component.
- "Credential Review": `src/pages/assistants/components/InlineCredentialsContent/InlineCredentialsContent.tsx:120` (heading), consumed by `PublishToMarketplaceModal.tsx:391` and `PublishWorkflowToMarketplaceModal.tsx:172`; its `InlineCredential` type carries `mcp_server`, `env_vars` (names) and `integration_alias`, no values. No code in it handles mask strings.

**Other touched code**: `src/types/entity/mcp.ts` (`MCPServerConfig` `:25`, `MCPServerDetails`, `MCPServerRequest` `:133`), `src/types/entity/setting.ts:32` (`credential_values: {key,value}[]`).

### Decisions Already in the Code
- Convention: MCP components receive data by props and do not read `AssistantFormContext`; `ToolsConfiguration` is the only reader under `Toolkits/` (`ToolsConfiguration.tsx:107`). The context already carries `assistant` for the assistant forms (`AssistantForm.tsx:530`).
- Convention for 400 surfacing in stores: `parsedError` on rejected Response; `updateAssistant` is the model (`skipErrorHandling` + `formatErrorMessage` for toast, `message. details` inline). `createAssistant` and `testMCP` use the default global toast instead. Reason: none found.
- Test request wraps the server (`{mcp_server}`), tools request does not (flat body). Reason: none found (follows backend request models).
- Two mask constants coexist (8 stars prompt variables, 10 stars integrations). No shared helper.
- A cloned/template assistant is built with `id: ''` and cleared `settings: null` only on toolkits, not on `mcp_servers` (`NewAssistantPage.tsx` `buildTemplate`: `mcp_servers: assistant.mcp_servers ?? []`).

### Task Statements Checked Against the Code
- "UI has the same constant (SENSITIVE_VALUE_MASK)": holds, `src/constants/index.ts:161` = `'********'`.
- "Integrations list masks with `**********`": holds as a UI constant, `src/constants/settings.ts:23` `MASKED_VALUE`; the backend side is unverified (no backend in this repo).
- "Saves without touching MCP config send masked values back unchanged" (AC20): holds for the editor and payload path (no code filters or re-encodes them; sections above). Keeps in place: `compareFormData` equality on `mcp_servers`.
- "Test and Select Tools of a saved assistant need `assistant_id`": holds that neither sends it today (`assistants.ts:526,967`).
- "400 messages naming server and field are shown" (AC19): update holds (toast + inline); test holds via global toast (Test) and `InfoWarning` (tools); create/clone is contradicted for the inline/second toast (generic text, see Purpose B), while the global `api` toast already shows the backend text.
- "Skills/workflows share the MCP components": holds, see Consumers below.
- Backend request/response shapes and the field placement of `assistant_id` in the flat `mcp_tools` body: unverified (outside this repo; Jira/backend contract not readable).

### Consumers of Changed Contracts
- `assistantsStore.testMCP(mcpServer)`: `MCPToolkitTest.tsx:60` only (reached from `MCPServerCard.tsx:167`, `MCPServerDetail.tsx:66`, `MCPServerConfigStep.tsx:176`). Mocked in tests: `__tests__/MCPAuthPromptWiring.test.tsx:72`, `__tests__/MCPToolkitFormInlineEnv.test.tsx:63` (assertions are `toHaveBeenCalled`/`CalledTimes` only, `:192,337,346`).
- `assistantsStore.getMcpTools(mcpServer)`: `MCPToolsSelectionStep.tsx:124` only. Mocked in the same two test files (`:71`, `:62`).
- MCP UI tree hosts, each providing `AssistantFormContext` (or not):
  - Assistant form (`AssistantForm.tsx:695`): context has `assistant`.
  - Skills: `SkillForm.tsx:368` provides `{project, isChatConfig}` only (no `assistant`); also `useSkillForm.tsx`, `skillValidation.ts`, `SkillDetails.tsx` use `mcp_servers`.
  - Workflows: `ToolSelector.tsx:210,238`, `VirtualAssistantForm.tsx:485`, `ScriptToolAccessEditor.tsx:157` (MCP hidden there, `showMcpServers={false}`): `{project, isChatConfig: true}` only (no `assistant`).
  - Chat config: `ChatConfigAssistantForm.tsx:136` renders `AssistantForm` (has assistant).
  - Admin MCP catalog `settings/administration/components/MCPServerDetails.tsx` and `MCPManagementPage.tsx`: use `MCPServerDetails`/catalog types only; do not use the assistant test/tools calls (searched `testMCP|getMcpTools`).
- `transformAssistantToCreateDTO` consumers: `assistants.ts:664` (marketplace publish check), `:790` (create), `:888` (update); all pass `mcp_servers` through.
- `createAssistant` result shape `{error, message, assistantId}` consumed by `useMissingIntegrationsModal.ts:77-168` and `AssistantForm.tsx` `handleFormSubmit`.
- `SENSITIVE_VALUE_MASK` consumers: only the two prompt-variable files above.

### Architecture and Layers Affected
Store (`src/store/assistants.ts`, `store/utils/assistants.ts`), page components (`AssistantForm`, `NewAssistantPage`, `EditAssistantPage`), MCP toolkit components under `Toolkits/MCPToolkit`, types (`entity/mcp.ts`), shared context (`AssistantFormContext`).

### Integration Points
Backend `POST /v1/assistants`, `PUT /v1/assistants/{id}`, `POST /v1/assistants/mcp/test`, `POST /v1/assistants/mcp_tools`; `api` util error pipeline (`src/utils/api.ts`); `useMCPAuthPrompt` auth-retry loop reuses `runTest`/`fetchTools` (`MCPToolkitTest.tsx:96`, `MCPToolsSelectionStep.tsx:147`).

### Patterns and Conventions
Valtio store methods in one object (`assistantsStore`), components read via `useSnapshot`; Yup + react-hook-form for MCP form; new tests live in the sibling `__tests__/` dirs with `vi.hoisted` mocks of `@/store`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (index, patterns/state-management, development/api-integration, testing/testing-patterns, quality-gates, security/development security-patterns). Not read in depth; task is a data-flow change, conventions were derived from code. `AGENTS.md`: tests only when explicitly requested; no commit unless asked; gates run one at a time.

### Architectural Decisions
None recorded for masked values. Prior task analyses in `docs/superpowers/tasks/` (e.g. `2026-10-05-epmcdme-15541-mcp-test-capability`) describe the backend `/assistants/mcp/test` as stateless.

### Derived Conventions
See Section 2 "Decisions" and "Patterns".

---

## 4. Testing Landscape

### Existing Coverage
- `MCP/__tests__/`: `MCPToolkitFormInlineEnv.test.tsx` (test + tools fetch with typed env values, mocks `@/store` `assistantsStore.testMCP/getMcpTools`), `MCPAuthPromptWiring.test.tsx`, `MCPServerConfigStep.test.tsx`, `MCPConfigSection.test.tsx`, `MCPServerDetail.test.tsx`, `MCPServerDetail.accessibility.test.tsx`, `MCPToolkit.test.tsx`, `formHelpers.test.ts`, `useEnvVarMode.test.ts`, plus card/list/empty-state tests.
- `src/store/__tests__/assistants.test.ts`: `updateAssistant` error mapping (`:209`, `:518`), no `testMCP`, `getMcpTools` or `createAssistant` cases.
- `AssistantForm/__tests__/AssistantForm.test.tsx`, `src/pages/assistants/hooks/__tests__/useMissingIntegrationsModal.test.ts`, `InlineCredentialsContent/__tests__/`.

### Testing Framework and Patterns
Vitest (`vite.config.ts` `test.projects`: unit and integration), React Testing Library; `vi.hoisted` + `vi.mock('@/store')`, `vi.mock('valtio')` with `useSnapshot: (s)=>s`, `Popup`/`Checker` mocked.

### Coverage Gaps
No test of the request body of `testMCP`/`getMcpTools`; no test for `createAssistant` error return; none for masked-value round trip of MCP config or `compareFormData` with masks.

---

## 5. Configuration and Environment

### Environment Variables
None found for this area.

### Configuration Files
None governing masking. MCP feature toggle `useMcpEnabled` (`ToolsConfiguration.tsx:~110`) gates the MCP section.

### Feature Flags and Deployment Concerns
`useMcpEnabled` only. No deployment manifests reference the area.

---

## 6. Risk Indicators

- Create/clone returns generic `Failed to create assistant` for inline error and a second toast (`assistants.ts:797-805`, `AssistantForm.tsx:~432`); AC19 for create/clone depends on this (see Purpose B).
- Speculative: the MCP components get the assistant id only through `AssistantFormContext`; skills and workflows hosts supply a context without `assistant`, and clone/template supply `id: ''`, so an empty id must not become `assistant_id`.
- Speculative: `getMcpTools` posts a flat body and `testMCP` a wrapped body, so `assistant_id` placement differs per call; the exact field placement is unverified against the backend.
- Speculative: `MCPServerCard`/`MCPServerDetail` Test of a saved server and the editor's Test/Select Tools in a not-yet-saved server edit share `MCPToolkitTestProvider`, whose `useCallback` deps are `[mcpServer, testMCP]` (`MCPToolkitTest.tsx:84`).
- Existing mechanism kept in place: `SENSITIVE_VALUE_MASK` prompt-variable handling (`AssistantPromptVariableForm.tsx:80`) and `MASKED_VALUE` (`RecordInput.tsx`) stay separate from MCP; two different masks coexist.
- `buildServerConfig` drops top-level `command`/`arguments` from the editor output (kept only via merge in `MCPToolkit.tsx:131`); a first-time server created in the editor does not carry them.
- Marketplace/clone paths (`NewAssistantPage` `buildTemplate`, marketplace `EntityReviewPane.tsx`) keep `mcp_servers` unmodified, so masked values reach `POST /v1/assistants` verbatim.
- Test gaps listed in Section 4; `createAssistant` and request-body assertions have no coverage.
- Shared components (`ToolsConfiguration`, `MCPToolkit*`) are used by skills, workflows, chat config: signature changes need optional props.

---

## 7. Summary for Complexity Assessment

The change sits in the frontend store (`assistantsStore.testMCP`, `getMcpTools`, `createAssistant`), the MCP toolkit components (`MCPToolkitTest`, `MCPToolsSelectionStep`, plus the three hosts that render the test button) and the assistant form context. The JSON config editor, env-vars integration selector, `transformAssistantToCreateDTO` and `compareFormData` already pass the mcp_servers data through untouched, so the masked values round-trip with no existing code mangling them (AC20 holds in the code as it stands). Roughly 6-8 source files are in the surface, plus tests.

Technical novelty is low: no new patterns, no config, no migrations. The closest precedent is the prompt-variable mask check (`AssistantPromptVariableForm.tsx:80`). The MCP components currently take no assistant id and do not read `AssistantFormContext`; the form context already holds the assistant for assistant forms, absent for skills and workflows, and `id: ''` for clone.

Test posture: MCP component tests exist and mock `assistantsStore`, with loose call assertions. The store test file covers `updateAssistant` errors but not `createAssistant`, `testMCP` or `getMcpTools`. Main risks: the generic create/clone error text (AC19), unverified `assistant_id` placement in the flat `mcp_tools` body, and not regressing skills/workflows that share the components.

---

## 8. External References

- Jira `https://jiraeu.epam.com/browse/EPMCDME-18036`: not a filesystem path, not fetched in this research. The backend contract was taken from `task_context` Section 1 (quoted there). Anything not stated there (exact `assistant_id` field placement for `mcp_tools`, exact 400 response body) is unverified.
