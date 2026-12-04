# Technical Research

**Task**: EPMCDME-16891 - mcp assistant catalog config validation
**Generated**: 2026-11-19
**Research path**: filesystem (read-only; nothing run, so every mechanism below is derived from code, not reproduced)
**Workspace**: /home/zbigniew/codemie-dev (not a git repo). Checked: codemie-ui, codemie, codemie-sdk, codemie-mcp-connect-service, codemie-onboarding, codemie-test-harness. No codemie-code checkout exists.
**Baseline**: prior analysis 2026-11-17 (`.jira-attachments/EPMCDME-16891/sdlc-analysis-technical-analysis.md`), brief and complexity file read; each cited location was re-checked (Section 2, "Baseline re-verification").

---

## 1. Original Context

Source: `/home/zbigniew/codemie-dev/.jira-attachments/EPMCDME-16891/_description.txt` (read in full). Verbatim essentials:

EPMCDME-16891 (Bug) - "Editing a saved stdio MCP server in an Assistant fails validation because `url: null` is added automatically." A Jira MCP server configured with `command` can be saved in the MCP catalog and added to an Assistant. When reopened for editing from the Assistant, the automatically added null `url` causes validation to reject it; the user cannot remove the field because it is added again.
Preconditions: user can manage the MCP catalog and edit an Assistant; a `JIRA_PERSONAL_TOKEN` required environment parameter can be defined for the catalog server (no token value needed).
Config used: `{"type":"stdio","command":"uvx","args":["mcp-atlassian"],"env":{"JIRA_URL":"https://jiraeu.epam.com"}}`.
Steps: (1) On MCPs catalog management define the server above. (2) Define `JIRA_PERSONAL_TOKEN` as required env parameter, save; the saved configuration gains additional fields including `"url": null`. (3) Add the server to an Assistant and save: accepted. (4) Reopen the Assistant, MCP Servers configuration, edit the server. (5) Click Next.
Expected: the previously accepted stdio configuration remains valid when reopened; an automatically added null `url` does not conflict with `command`; user can proceed.
Actual: validation shows "Configuration must include exactly one of "command" or "url" (not both)" beneath Configuration (JSON format); `"url": null` is added again when removed.
Affected areas: MCP catalog configuration save and subsequent display; Assistant MCP server edit flow; configuration JSON validation and handling of null optional fields.
Acceptance criteria: (1) saved stdio config with non-null `command` and an automatically added null `url` can be reopened and advanced through the Assistant edit flow; (2) the edit flow does not reintroduce a null `url` in a way that blocks a valid stdio config; (3) adding and editing the same valid MCP configuration apply consistent command/url validation; (4) a configuration with both a usable `command` and a usable `url` remains invalid; (5) regression tests cover the catalog-save -> Assistant-add -> Assistant-edit sequence.
(Screenshot `image-2026-11-11-16-53-35-444.png` not available.)

---

## 2. Codebase Findings

### Repository verdicts

| Repo | Verdict | Evidence |
|---|---|---|
| codemie-ui | affected | Only place the ticket message exists: `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/formSchema.ts:30-34` (`MCPToolkit/` below). Validator, seeding and read-only display are in the same directory. |
| codemie | affected as origin of `url: null`; not in the failure path | `url: null` is produced by `MCPServerConfigData` defaults and returned by the catalog GET. The Assistant read returns `config: null` for a global-mode server, so the failing value never comes from the backend (see "Why Add passes, Edit fails"). |
| codemie-sdk | not_affected | Python `MCPServerConfig`/`MCPServerConfigData` accept `url: None`, no XOR validator. Node `MCPServerConfigSchema` already accepts null and treats null as absent (`sdk/codemie-nodejs/src/schemas/assistant.ts:20-45`). |
| codemie-mcp-connect-service | not_affected | No hit for the message, `mcp_servers` or `mcp_config_id`. |
| codemie-onboarding | not_affected | Only docs mention `mcp_servers` (`codemie-video/.../impl.md`, `codemie-backend/OLD_CORE_README.md`). |
| codemie-test-harness | not_affected (possible home for an e2e test; out of this analysis) | `tests/ui/assistants/test_assistant_mcp_servers.py` covers add-from-catalog via UI; no re-open-and-edit test of a catalog server found. |
| codemie-code | unknown | No checkout in the workspace; the baseline's not_affected verdict cannot be re-verified. |

### Existing Implementations

Purpose A - the catalog stores and shows a stdio config (command, no url):
- `codemie/src/codemie/rest_api/models/mcp_config.py:104-168` `MCPServerConfigData`: `url: str | None = None` (:135); also defaults `args=[]`, `headers={}`, `env={}`, `type/auth_token/tools/audience/auth_config=None`, `single_usage=False`, `allow_issuer_prefix_match=False`, `allow_user_context=True` (:137-168). Only validator is the `command` allow-list (:112-133). No command/url rule.
- Persistence: column `config` = `PydanticType(MCPServerConfigData)` (:227-231). Write: `process_bind_param` does a full `value.model_dump()` when given a model (`rest_api/models/base.py:286-293`); a plain dict is stored as is. Read: `process_result_value` does `model_validate` (`base.py:281-284`), so defaults (`url: None`) are re-filled on every load whatever was stored.
- Create: `service/mcp_config_service.py:261-338` passes `request.config` (a model, full dump with `url: null`). Update: `:556-630` stores `request.model_dump(exclude_unset=True)` entries (`:599`), so a stored dict carries `url: null` only if the client sent it; the response re-fills it anyway.
- Response: `MCPConfigResponse.config: MCPServerConfigData | None` (`mcp_config.py:363-383`), built in `_to_response` (`mcp_config_service.py:867-877`, `MCPConfigResponse(**mcp_config.model_dump())`). No `exclude_none` / `response_model_exclude*` in `service/mcp_config_service.py` or `rest_api/routers/*mcp*`. Catalog GET therefore always returns `url: null` for a stdio entry.
- Required env var: `MCPVariableDefinition` (:88-93) lives in a separate column `required_env_vars` (:155-159) and request field (`MCPConfigCreateRequest`). It is not part of `config`; setting `JIRA_PERSONAL_TOKEN` does not change the stored `config` shape.
- Catalog admin UI: `codemie-ui/src/pages/settings/administration/components/MCPServerModal/modalHelpers.ts:38` `JSON.stringify(server.config, null, 2)` (shows `url: null`), submit `:43` `JSON.parse`; schema `.../administration/components/mcpServerValidation.ts:41-52` checks JSON syntax only.

Purpose B - the Assistant MCP form accepts a valid stdio config (command XOR url):
- UI validator (ticket message): `MCPToolkit/validators.ts:30-42` `commandOrUrlXorValidator` - blank string passes; `hasCommand`/`hasUrl` are truthy-and-non-blank tests, so `url: null` counts as absent; returns `(hasCommand && !hasUrl) || (!hasCommand && hasUrl)`. Results: `{command:'uvx', url:null}` passes; `{}` returns undefined (falsy, so yup 1.6.1 reports the error); both usable fails. Registered only when `!isCatalogRef` at `formSchema.ts:28-40`, message at `:32`, sibling `streamableHttpValidator` (`validators.ts:44-58`) at `:35-39`; applied to `configJson` (`:58`).
- Backend validator for Assistant payload: `codemie/src/codemie/rest_api/models/assistant.py:176-...` `MCPServerDetails.config: Optional[MCPServerConfig]` (:197) -> `service/mcp/models.py:322-331` `_ensure_command_xor_url` (null url = absent; messages "Exactly one of 'command' or 'url' must be provided (not both)." :328 and "One of 'command' or 'url' must be provided." :330). `_normalize_empty_config` (`assistant.py:185-190`) turns `config: {}` into `None`, so an empty config is not validated server-side. The backend never validates a global-mode edit (config is None).
- Third place, Node SDK: `codemie-sdk/sdk/codemie-nodejs/src/schemas/assistant.ts:23-45` null-tolerant keys plus refine `hasUrl !== hasCommand`, message "Either 'url' or 'command' must be provided in config, but not both"; comment :20-22 states the API echoes `url: null` for stdio.

Purpose C - the Assistant form seeds and displays its JSON field:
- ADD from catalog: `MCPToolkit.tsx:154-184` `handleSelectFromMarketplace`: restricted branch (:157-166) sets only `mcp_config_id`, `use_custom_config:false`; non-restricted branch (:167-179) copies `config: config.config` (:173, includes `url: null`), `use_custom_config:false`. `useMCPForm.ts:37` seeds `configJson = JSON.stringify(config)`; validator passes.
- SAVE: `MCPToolkitForm/formHelpers.ts:23-58` `buildServerConfig`: `useCustomConfig = isCatalogRef ? false : values.useCustomConfig` (:45); when `useCustomConfig || !mcpConfigId` config is kept, else `mcpServer.config = undefined` (:49-53). `undefined` is dropped from the JSON body, so the backend receives `mcp_config_id` + `use_custom_config:false` and no config.
- Backend store/read: `MCPAccessControlService.sanitize_for_save` (`service/mcp/access_control.py:327-331`, called at `rest_api/routers/assistant/management.py:333,517`) only validates; nothing fills `config`. `Assistant.mcp_servers` is `PydanticListType(MCPServerDetails)` (`assistant.py:762-764`). GET `/assistants/id/{id}` (`rest_api/routers/assistant/catalog.py:275-285`, `_build_assistant_detail_response` :224-272) enriches abilities, toolkits, nested assistants, skills; it does not touch `mcp_servers` and ends with `jsonable_encoder(assistant)` (no exclude_none). Result: the stored global-mode server comes back as `"config": null`, `use_custom_config:false`, `mcp_config_id:<id>`. Catalog config is resolved only at runtime (`access_control.py:410-444`, `resolve_catalog_config`; `toolkit_service.py:443,1661`; docstring `toolkit_service.py:433-436` states global-mode servers "arrive with config=None").
- EDIT (reopen): `MCPToolkit.tsx:314-317` (list view) and `:375-378` (detail modal) set `selectedMcpServer` from the loaded entry and open `MCPToolkitForm`; `MCPToolkitForm/index.tsx:57-61` -> `useMCPForm.ts:32-41` `getInitialValues`: `configJson: mcpServer?.config ? JSON.stringify(mcpServer.config) : '{}'` (:37), `useCustomConfig: mcpServer?.use_custom_config ?? false` (:40). A `useEffect` re-resets on `mcpServer` change (:74-78) and `formatJson` skips `'{}'` (`validators.ts:62`).
- NEXT: `MCPServerConfigStep.tsx:78-90` `handleNext` calls `trigger` (passed at `index.tsx:206`, whole yup schema, `mode:'all'` `useMCPForm.ts:64-68`) and returns on failure. `:96-119` fetches the catalog entry (`mcpStore.getCachedConfig/getConfig`) into local `catalogConfig`.
- DISPLAY: `MCPConfigSection.tsx:77` `isReadOnly = hasCatalogReference && (isCatalogRef || !useCustomConfig)`; `:134-135` `readonly`+`disabled`; `:137-141` read-only VALUE is `JSON.stringify(catalogConfig, null, 2)`, not the form value; `:80-85` effect copies the catalog JSON (with `url: null`) into `configJson` whenever `useCustomConfig && hasCatalogReference && catalogConfig` and the form value is empty/`{}`/blank.
- Shared by workflow and skill forms: `ToolsConfiguration.tsx:287` -> `McpServersSection.tsx` -> `MCPToolkit`; mounted in `VirtualAssistantForm.tsx:486-488` and `SkillForm.tsx:369-371`. Workflow reopen passes `config` through unchanged (`utils/workflows.ts:158-181`, `AssistantTab.tsx:227-231` spreads `...server`), skill form passes `initialData.mcp_servers`. Same seed, same schema (derived).

### Why Add passes, Edit fails (derived from code; not run)
- Add: form value = catalog config string (command + `url: null`); validator true.
- Edit, Global mode: API returns `config: null` -> form value `'{}'` -> validator evaluates it (non-blank), finds neither command nor url -> falsy -> message `formSchema.ts:32` under the field.
- What the user sees is the disabled overlay of `catalogConfig` (`MCPConfigSection.tsx:137-141`) which contains `url: null`; it cannot be edited, which matches "cannot remove it". In Custom mode, clearing the field makes the form value empty and the effect `:80-85` writes the catalog JSON (with `url: null`) back, which matches "added again"; Custom mode with that content passes the validator.
- Required env var set at catalog save does not alter this (separate `required_env_vars`; `config` unchanged).

### Decisions Already in the Code
- Null or blank `url` means absent in all three XOR implementations (`validators.ts:36`, `service/mcp/models.py:323-324`, Node `assistant.ts:42`): the cross-layer convention.
- Catalog model has no XOR (`mcp_config.py:104-168`); Assistant payload model and UI do. Reason: none found.
- UI validates the form value (`configJson`, `formSchema.ts:58`) while the read-only field displays another source (`catalogConfig`). Reason: none found.
- Global-mode catalog servers are stored by reference without config (`formHelpers.ts:49-53`), and the read returns no config (`catalog.py:224-272`); runtime resolves it (`access_control.py:410-444`). Reason: docstring `toolkit_service.py:433-436` acknowledges it.
- Restricted mode (`isMCPRestrictedMode`, `MCPToolkit.tsx:67`; `isCatalogRef` :224) skips the XOR and streamable-http tests (`formSchema.ts:28`).
- Backend defaults fill `url: null` on every catalog read (`base.py:281-284`), a deliberate-looking shape that the Node SDK documents (`assistant.ts:20-22`). Alternative (omit nulls on response): not present.

### Task Statements Checked Against the Code
- Saved catalog config gains `url: null` at catalog save: holds (`mcp_config.py:135`, `base.py:286-293`, response :373; on update only if sent, but response always has it).
- Add to Assistant and save is accepted: holds (validator passes; backend receives no config, `formHelpers.ts:49-53`).
- Reopening adds `url: null` automatically: holds for what is displayed (`MCPConfigSection.tsx:139` overlay of catalog response); the UI code never assigns null.
- Validation rejects with the quoted message: holds (`formSchema.ts:32`, double quotes as in the ticket).
- "The null url conflicts with command": contradicted by `validators.ts:36-37` (null url passes) and `models.py:323-324`.
- "User cannot remove the field because it is added again": holds for Global (disabled field) and for Custom (effect `MCPConfigSection.tsx:80-85`), but neither makes the validation fail.
- AC2: holds today (UI never writes null; null ignored by validator). AC4: holds today (`validators.ts:36-37`, `models.py:326-328`). AC3: same validator function; inputs differ (catalog string vs `'{}'`). AC5: no such test exists (Section 4).
- The preconditions (user permissions, screenshot): unverified, no recorded sample in reach; one GET of a saved Assistant would settle the `config: null` shape.

### Consumers of Changed Contracts
- `commandOrUrlXorValidator`/`streamableHttpValidator`: only `formSchema.ts:18,33,38`.
- `createFormSchema`: `useMCPForm.ts:22,60` only. `getInitialValues`: private to `useMCPForm.ts`.
- `buildServerConfig`: `MCPToolkitForm/index.tsx:86`, `__tests__/formHelpers.test.ts`.
- `MCPServerConfig` UI type `types/entity/mcp.ts:10-20` has `url?: string` (null not modelled); `MCPServerDetails.config` :117, `use_custom_config` :129.
- `MCPServerConfigData` (backend catalog model): `mcp_config_service.py` (create/update/clone/`_to_response`), `access_control.py:431`, Python SDK `models/mcp_config.py:8-24`, catalog admin UI `modalHelpers.ts:38`, marketplace add `MCPToolkit.tsx:173`, `MCPServerConfigStep.tsx:102,111`.
- `MCPToolkit` consumers (assistant, workflow virtual assistant, skill): see Purpose C.

### Architecture and Layers Affected
UI form layer (schema/validators, seeding hook, read-only config section, step component) in `MCPToolkit/`. Backend: catalog Pydantic models/response, assistant payload model and read router (read-only context).

### Integration Points
UI -> `v1/mcp-configs/{id}` (`store/mcp.ts` `getConfig`) and assistant create/update/GET; backend catalog -> UI marketplace add and read-only overlay.

### Patterns and Conventions
yup + react-hook-form (`yupResolver`, `mode:'all'`); vitest + RTL with module mocks; backend pydantic v2 `model_validator(mode="after")`, pytest `match=`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`codemie-ui/.ai-run/guides/` exists (architecture, components, development, testing, standards, patterns); no MCP-specific guide (grep "mcp" hits only generic guides). `codemie/.ai-run` exists; not read in depth. `docs/` at workspace root holds `codemie` and `superpowers`.

### Architectural Decisions
None found (no ADR or NOTE/DECISION marker in `MCPToolkit/` or `mcp_config.py`). Only recorded rationale: `toolkit_service.py:433-436` docstring on global-mode `config=None`; `access_control.py:101-104` note referencing EPMCDME-16490.

### Derived Conventions
Global mode = reference only; Custom mode = independent copy (tooltip `MCPConfigSection.tsx:107`).

---

## 4. Testing Landscape

### Existing Coverage
codemie-ui, `MCPToolkit/__tests__/`: `formHelpers.test.ts` (`buildServerConfig`, incl. catalog-ref drops config :55-67), `MCPConfigSection.test.tsx` (hint text :101-104, catalog-ref read-only and display :106-129; no validator, no initial value, no Global-mode non-catalog-ref case), `MCPServerConfigStep.test.tsx` (mocks `MCPConfigSection` :30, `MCPToolkitTest` :23), `MCPToolkitFormInlineEnv.test.tsx` (mocks `useMCPForm` :100, so the real schema is not exercised), plus list/detail/marketplace/env tests. Admin modal: `MCPServerModal/__tests__/{modalHelpers.test.ts,useMCPServerModal.test.ts,MCPServerModal.clone.test.tsx}`.
codemie: `tests/codemie/service/mcp/test_models.py:311-379` (XOR both :351,361; neither/blank :373-379), `tests/unit/service/mcp/test_access_control.py:362-` (`resolve_catalog_config`; uses `MCPServerConfigData(command="uvx", args=[...])`, so `url=None` passes implicitly, not asserted), `tests/codemie/rest_api/routers/test_mcp_config.py` (clone), `tests/codemie/service/test_mcp_config_service_*.py`, `tests/codemie/service/mcp/test_toolkit_service_three_state.py`, `tests/codemie/rest_api/routers/test_assistant.py` (`mcp_servers: []` only :548,621).
codemie-sdk: `codemie-python/tests/test_mcp_configs_service.py`, `test_workflow_definition.py`, `test_export_model_fields.py`; Node `tests/unit/schemas/assistant.schema.test.ts:204-215` (XOR refine, both case).

### Testing Framework and Patterns
UI: vitest 5.0.2, RTL, `vi.mock` of children; yup 1.6.1, react-hook-form 7.56.4. Backend: pytest, `pytest.raises(match=...)`, `patch(_FIND_BY_ID)`.

### Coverage Gaps
- No test of `commandOrUrlXorValidator`, `createFormSchema`, or real `useMCPForm` seeding (`'{}'` for config-less server) in any mode.
- No test of Next (`trigger`) on a reopened Global-mode catalog server; both step and form tests mock the relevant pieces.
- No test spanning catalog save -> Assistant add -> Assistant edit in any repo.
- No backend test asserting the catalog response carries `url: null`, nor that Assistant GET returns `config: null` for a global-mode server.

---

## 5. Configuration and Environment

### Environment Variables
None specific. `JIRA_PERSONAL_TOKEN` is catalog `required_env_vars` data (`mcp_config.py:88-93`), not environment config.

### Configuration Files
`MCP_CUSTOM_SERVERS_DISABLED_CONFIG_ID = 'mcpCustomServersDisabled'` (`codemie-ui/src/constants/mcp.ts`), read via `isMCPRestrictedMode` (`utils/mcpMode.ts`); backend counterpart `customer_config.is_component_enabled("mcpCustomServersDisabled")` (`access_control.py:257`).

### Feature Flags and Deployment Concerns
Restricted vs unrestricted MCP mode changes add-seeding (`MCPToolkit.tsx:157-179`), `isCatalogRef` (:224) and validation (`formSchema.ts:28`). No migrations or deployment manifests involved in the found path.

---

## 6. Risk Indicators

- Mechanism derived, not reproduced: confirm with one GET of a saved Assistant (global-mode catalog stdio server, required env var set at catalog save) returning `config: null`, then a real reopen.
- Displayed value (`catalogConfig` overlay, `MCPConfigSection.tsx:137-141`) and validated value (`configJson`) come from different sources; seeding of catalog JSON exists in two places (initial values `useMCPForm.ts:37` and effect `MCPConfigSection.tsx:80-85`).
- Backend catalog response shape (`url: null`, other defaults) is consumed by the catalog admin UI, marketplace add, Python SDK and Node SDK (the latter documents the null echo); any change there is cross-repo.
- Catalog model has no XOR (`mcp_config.py:104-168`): a catalog entry with neither or both fields saves and fails later in the UI form or at runtime (`access_control.py:431-444` logs and returns None). Keeps this existing mechanism in place if a task statement excludes catalog-save validation.
- Restricted mode skips the XOR test; tests need both modes.
- Workflow and skill forms reuse `MCPToolkit` with the same seed, so the same failure is expected there (derived); the ticket scopes only Assistants.
- Speculative: backend change is not needed to fix the reported failure (the failing value originates in UI seeding); backend becomes involved only if the null `url` echo itself is changed.
- Speculative: a UI-only sequence test with a mocked store does not exercise backend serialisation; it needs recorded response samples for `GET /v1/mcp-configs/{id}` and `GET /assistants/id/{id}`.
- Test gap: no template test for the validator/schema/seeding path.

---

## 7. Summary for Complexity Assessment

The ticket message exists only in the codemie-ui Assistant MCP form schema. Re-verification supports the baseline's mechanism: a global-mode catalog server is saved by reference without config, the Assistant GET returns `config: null` (no enrichment, no `exclude_none`), the form seeds `'{}'` for it (`useMCPForm.ts:37`), and `commandOrUrlXorValidator` rejects `'{}'` while accepting `{command, url:null}`. The visible `url: null` is the disabled catalog overlay, which the backend produces by `MCPServerConfigData` defaults on every catalog read. The backend is the origin of `url: null` but not of the failure; it is accepted by every XOR implementation (UI, backend model, Node SDK).

Change surface per the code: UI form seeding/validation/display in `MCPToolkit/` (4 files: `useMCPForm.ts`, `formSchema.ts`/`validators.ts`, `MCPConfigSection.tsx`, possibly `MCPServerConfigStep.tsx`) and new tests there; the backend is optional context with existing model and access-control tests, no migration, no new package. User scope decision: codemie-ui and codemie both in scope; complexity file (UI-only, S 14/36) predates it.

Test posture: broad component tests but none for the validator, schema, real seeding, or the three-step sequence; backend has XOR model tests and `resolve_catalog_config` tests but no catalog-response or Assistant-read shape tests. Key risks: unreproduced mechanism, two seed locations, restricted vs unrestricted mode, shared backend response shape, same component reused by workflow and skill forms.

---

## 8. External References

None named by the task. The only referenced artifact (screenshot `image-2026-11-11-16-53-35-444.png`) was not available.

### Baseline re-verification (current checkouts)

Confirmed (same location): `formSchema.ts:28-40,32,58`; `validators.ts:30-42,36-37`; `useMCPForm.ts:32-41,37,64-68,22,60`; `MCPConfigSection.tsx:77,79-85,107,134-135,137-141`; `MCPServerConfigStep.tsx:78-90,96-119`; `MCPToolkit.tsx:154-184,67,224,157-179`; `modalHelpers.ts:38,43`; `mcpServerValidation.ts:41-52` (path is `settings/administration/components/`, not under `MCPServerModal/components/`); `types/entity/mcp.ts:117,129`; `index.tsx:86`; `mcp_config.py:104-168,112-133,135,135-157,227-231,363-383,373,88-93`; `base.py:243`; `access_control.py:431`; `test_models.py:351,361`; Python SDK `assistant.py:81`; Node SDK `assistant.ts:23`.
Moved: `buildServerConfig` `formHelpers.ts:22-57` -> `23-58` and `:48-52` -> `49-53`; `MCPToolkit.tsx:172` -> `173`; UI `MCPServerConfig` type `mcp.ts:24-34` -> `10-20`; `models.py:320-329` -> `322-331` (message :327 -> :328); `models.py:219` (url) -> `220`; `assistant.py:174-198` -> `176-` and `_normalize_empty_config` `182-187` -> `185-190`; `_to_response` `:873-883` -> `867-`; `get_by_id` `:436` -> `437`; `MCPToolkitForm/index.tsx:52-107` -> hook use `:57-61`, `serverConfig` `:84-87`.
Not found / did not re-verify: edit entry `MCPToolkit.tsx:126-142` (edit is at `:314-317,375-378`); `VirtualAssistantForm.tsx:267` and `SkillForm.tsx:151` as MCPToolkit mounts (actual `:486-488`, `:369-371`); `toolkit_service.py:479,690,1637` as resolve callers (actual `:443,1661`); Python SDK `assistant.py:992-1049` (file has 930 lines; `MCPServerDetails` is `:141`); `MCPConfigSection.test.tsx` "7 url/command/XOR hits" (only the hint test :101-104 matches); `codemie-code` search (no checkout).
Contradicted: Node SDK "only a pass-through, nothing validates" (`assistant.ts:38-45` has an XOR refine, null-tolerant); "no tests reference `useMCPForm`" (mocked in `MCPToolkitFormInlineEnv.test.tsx:100`, schema still unexercised).
Settled from code that the baseline left open: Assistant GET returns `config: null` for global mode; required env var does not change `config`; `MCPConfigSection.test.tsx` has no validator/initial-value coverage; workflow and skill forms reuse the component and seed the same way (derived).

### Discrepancies between ticket and prior artifacts

- (a) The brief cites AC1-AC7, D1-D6, NG1-NG4 of a story that is not on the ticket and not among the attachments (only the brief's paraphrase is available). The ticket has 5 ACs. Brief "AC5" limits "neither" rejection to custom mode; ticket AC5 is the regression-test criterion (the brief's AC6 matches it). Ticket AC4 (both usable stays invalid) holds in code today.
- (b) The ticket blames the null `url`; this re-verification supports the baseline: `{command, url:null}` passes `commandOrUrlXorValidator` (`validators.ts:36-37`) and `_ensure_command_xor_url` (`models.py:323-324`); the failing value is the form value `'{}'` seeded for a config-less global-mode server (`useMCPForm.ts:37`, `formHelpers.ts:49-53`). Still code-derived, not run.
- (c) The baseline lists codemie-code (and a `C:/code/codemie-dev` workspace); no such checkout exists here, so its not_affected verdict is unverified (unknown).
- (d) Scope: baseline = codemie and codemie-ui affected, SDK and codemie-code not; brief D2 = "one repo", NG1 null url unchanged, NG4 no CLI/SDK; complexity file = codemie-ui only, S 14/36. The user has since put both codemie-ui and codemie in scope; the code shows the failure path is entirely in codemie-ui.
- Also: baseline's Node SDK statement is contradicted; several baseline line citations drifted (list above); the baseline says the message uses single quotes in one place (Section 1 of the baseline) while the code and ticket use double quotes (`formSchema.ts:32`).
