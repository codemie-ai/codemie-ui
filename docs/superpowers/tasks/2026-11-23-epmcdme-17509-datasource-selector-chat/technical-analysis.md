# Technical Research

**Task**: chat datasource context-selector
**Generated**: 2026-11-23
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-17509 (frontend sub-task of story EPMCDME-5060) "UI: Datasource Selector in Chat". Story: as a user chatting with an assistant, I want a dropdown in the chat to choose which datasources the assistant works with. Backend (EPMCDME-17508) lands first: the chat request gets optional `context_override: string[]` (datasource ids); send ONLY when selection is non-empty, else omit; selection REPLACES the assistant's own datasources; rejection is HTTP 422 with a message -> show in chat.

Acceptance criteria:
- AC1: In a chat with an assistant, the chat configuration has a datasource dropdown.
- AC2: It lists every datasource the user may use in the project of the chat's assistant (project-only).
- AC3: Search narrows the list; multiple ticked datasources are all kept.
- AC4: Reopening the dropdown shows selected ones at top (shared MultiSelect.tsx ~line 338 already sorts selected first; check paginated-search edge case where a selected item is not in loaded results).
- AC5: Nothing selected -> UI shows a "Default" badge naming the assistant's own datasources (not pre-selected entries); request carries no datasource field.
- AC6: Tagging a different assistant -> selection cleared immediately (before sending), toast tells the user it was reset.
- AC7: Second assistant tagged -> dropdown unavailable; each assistant uses its own datasources. If the second is removed before sending, dropdown returns with empty selection (Default); earlier selection not restored.
- AC8: Sending carries the selection; same selection still shown for next message in that chat; stored per chat in browser following chatStorageUtils.ts.
- AC9: Selection cleared -> next request has no datasource field.
- AC10: Backend rejection (422) -> user sees the error in the chat.
- AC11: Shared ContextSelector (src/pages/assistants/components/AssistantForm/components/ContextSelector.tsx; consumers: AssistantForm, workflow VirtualAssistantForm.tsx, GuardrailAssignmentEntitySelector.tsx + useGuardrailAssignmentOptions) must behave as before (search, multiselect, pagination). With `paginated`, options come from dataSourceStore.getDataSourceOptions({project?, query?}).
Out of scope: backend field/authorization; choosing "no datasource"; changing datasources saved in an assistant; workflows/agent-to-agent; server-side persistence of selection.
Plan: re-implement on current main (old branch not available); reuse ContextSelector in chat configuration (paginated, withID, no header/add button); read chat page, chat configuration hook, chatStorageUtils.ts, chatGeneration.ts request dispatch.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: choose a per-chat set of items in the chat configuration panel (sibling: Skills).
- `src/pages/chat/components/ChatConfiguration/ChatConfiguration.tsx:37` - panel; renders `ChatConfigLlmSelector`, `ChatConfigSkillsSelector` (gated by `assistantFeatures.skills`), `ChatConfigImageGeneration`, `ChatConfigHideToolOutputs`, then `ChatConfigAssistants` (lines 86-97). Features come from `useAssistantFeatures(currentChat.assistantData)`.
- `src/pages/chat/components/ChatConfiguration/ChatConfigSkillsSelector.tsx:32` - skills dropdown: `MultiSelect` with `useChatConfigSkills` search; keeps selected skills missing from loaded results by appending them (`hiddenOptions`, lines 52-57). Reads/writes `selectedSkills`/`setSelectedSkills` from `useChatContext`.
- `src/pages/chat/hooks/useChatConfiguration.tsx:84` - owns state `selectedSkills`, `dynamicToolsConfig`, `hideToolOutputs`; setters persist via `saveChatSkills/saveChatTools/saveChatHideToolOutputs` keyed by `currentChat.id` + `userStore.user.userId` (lines 100-134). Effect on `currentChat.id` (178-210) loads stored values: tools and skills only `if currentChat.history.length`; pending skills stored under chat id `''` are moved to the new chat id (195-199); hideToolOutputs always loaded; no chat -> reset.
- `src/pages/chat/hooks/useChatContext.tsx:20` - `ChatContextValue = UseChatConfigReturn & {isSharedPage, canAttachFiles}`; provided in `src/pages/chat/ChatPage.tsx:156,170,288`. 24 consumers of `useChatContext` (chat prompt, messages, config panel, shared page).
- `src/utils/chatStorageUtils.ts:20-137` - convention: key consts + `chatXKey(chatId)`, `saveChatX` (removes the key when value empty; `toaster.error` on put failure), `removeChatStorage` (skills, tools only; lines 83-87), `sweepOrphanedChatKeys` (skills, tools, hide-tool-outputs prefixes; 101-137). Tests: `src/utils/__tests__/chatStorageUtils.test.ts`.
- `src/store/chats.ts:44,597-600` - imports `chatSkillsKey`, `removeChatStorage`, `sweepOrphanedChatKeys`; clears the `''` pending-skills key when starting a new chat; `getChats` calls the sweep (line 354).

Purpose B: pick datasources.
- `ContextSelector` `src/pages/assistants/components/AssistantForm/components/ContextSelector.tsx:97`. Props: `value: {id?,name,context_type}[]`, `onChange(objects[])`, `project`, `withID`, `paginated`, `hideHeader`, `hideAddButton`, `display`, `placeholder`, `initialOptions`, `singleValue`, `disabled`. Rules it applies:
  - Returns `null` unless one of feature flags KNOWLEDGE_BASES / DATASOURCES / CODE_INDEXING is on (267-284).
  - `project = props.project || AssistantFormContext.project` (163); refetches on `[project, initialOptions]` (218-225).
  - `paginated`: `dataSourceStore.getDataSourceOptions({project?, query?})` (182-192), maps to `{id (if withID), name: repo_name, context_type}`; `onFilter` triggers a server refetch per search term (327-334). Not paginated: `assistantsStore.getAssistantContext(project, withID)` and the MultiSelect filters locally.
  - `value` is filtered to items present in the currently loaded `contextOptions` (`updateFilteredValues`, 211-229) before becoming the MultiSelect value (243-247).
  - `handleChange` rebuilds `onChange` objects only from `contextOptions` (260-264).
  - Does not pass `onScrollBottom`/`serverSideFilter`/`preserveOptionOrder` to `MultiSelect` (321-353).
  - Header (title, info boxes, "Create" button + `EditIndexPopup`) only when `!hideHeader`; add button needs `!hideAddButton`.
- `dataStore.getDataSourceOptions` `src/store/dataSources.ts:800` - `GET v1/index?page=0&filters={...filters,name:query}&per_page=10000&sort_key&sort_order`; returns `result.data || []`; throws bare `Error()` on non-200. Despite the name `paginated`, one request fetches up to 10000 items, no page advance.
- Shared `MultiSelect` `src/components/form/MultiSelect/MultiSelect.tsx:338-348` - sorts options by label; selected-at-top uses `selectedSnapshot`, refreshed only while the panel is closed (332-336); when `onScrollBottom` or `preserveOptionOrder` is set, order is untouched.
- Datasource context of the assistant (for the "Default" badge): `AssistantData.context?: string[]` names, `src/types/entity/conversation.ts:210-221`, filled in `chatGeneration.updateCurrentChatAssistants` from `assistant.context.map(c => c.name)` (`src/store/chatGeneration.ts:1177-1194`). Full `Assistant.context: AssistantContext[]` and `Assistant.project` (`src/types/entity/assistant.ts:138-140`) via `assistantsStore.getAssistant(id)`. `AssistantData` has no project field; `Conversation` has `project?`/`projectId?` (`conversation.ts:245-246`) - the chat's project, not stated to equal the assistant's.

Purpose C: request carries the selection / omits it.
- `createChatGeneration` `src/store/chatGeneration.ts:832-935` builds `ChatRequest`; skills pattern: `skill_ids: skillIds?.length ? skillIds : undefined` (894). `ChatRequest` `src/types/chatGeneration.ts:95-127` has no datasource field; `ChatGenerationOptions` (~line 158) carries `skillIds`.
- `_prepareRequestData` (1836-1883): for non-workflow chats sends `{...data, a2uiSupportedCatalogs}` as the body to `v1/assistants/{entityId}/model` (spreads `data`, so any added key goes out verbatim); workflow chats build a separate body; resume builds a separate body.
- Callers of `createChatGeneration` passing `skillIds`: `ChatPrompt.tsx:230-238` (new message, `assistantId = mention[0] ?? currentChat.assistantIds[0] ?? defaultAssistant.id`), `ChatUserMessage.tsx:135-143` (edit/resend; `assistantId = mention[0] ?? assistantIds[0]`). First message of a new chat: `createChatGeneration` creates the chat then recurses (852-867), after which `saveChatTools` is called for the new id.

Purpose D: show backend rejection in chat.
- `_sendRequest` (1725-1801) catches `api.stream` failures -> `_handleRequestError` (1885): response text = `_handleGenerationStreamError(error)` (2264-2279: `DEFAULT_ERROR_MESSAGE` + `message: details` + `help`, from `{error:{...}}`, flat, Error, or `{error:'code'}` shapes) written to `historyItem.response`; only A2UI turns get a toast instead. So a 422 already lands in the chat message if the body has `message`/`details`/`help`; a FastAPI-style `{detail: ...}` shape is not among the handled fields (what the 422 body looks like is not in reach).

Purpose E: detect tagging of another assistant before send.
- Mentions are parsed only at submit: `getAssistantMentions(messageRaw)` in `ChatPrompt.tsx:205` and `ChatUserMessage.tsx:120`. `ChatPrompt` holds `prompt` state via `Editor onChange={setPrompt}` (line 320), so `messageRaw` is available on every edit. `currentChat.assistantIds[0]` is the active assistant; `updateCurrentChatAssistants` unshifts a newly used assistant into `assistantIds`/`assistantData` after a send (chatGeneration.ts:1177-1208), and resets both lists when `history.length === 1`. No code reacts to a mention before send today.

Other touched code: `src/pages/chat/components/ChatPrompt/ChatPromptSkillsButton.tsx` (skills in the prompt toolbar, uses `useChatContext`), `src/pages/chat/hooks/useAssistantFeatures.ts` (per-assistant-type feature flags; no datasource feature yet), `src/store/chatGeneration.ts:1374-1378` (separate error toast path).

### Decisions Already in the Code
- Per-chat client settings are held in `useChatConfiguration` React state, persisted per `userId_<key>-<chatId>` via `chatStorageUtils`; loaded in an effect on `currentChat.id` (`useChatConfiguration.tsx:178-210`). Convention to follow (AC8).
- Skills/tools are loaded only when `currentChat.history.length` > 0; a new chat's skills are written under chat id `''` and migrated on chat creation (195-199), cleared on `startNewChat` (`chats.ts:597-600`). Tools for a new chat are saved in `createChatGeneration` (859). No reason recorded.
- Empty value removes the storage key (`saveChatSkills`, `saveChatTools` skips default) - matches AC9.
- Request omits empty values: `skill_ids: skillIds?.length ? skillIds : undefined` (chatGeneration.ts:894) - matches "send only when non-empty".
- Backend key names are snake_case on the wire (`skill_ids`, `enable_web_search`), camelCase for UI-only fields. Task names `context_override`.
- Stored form of selected skills is `{value,label,description}` options (`ChatConfigSkillsSelector.tsx:26`), validated at load (`isValidSkillOption`, `useChatConfiguration.tsx:48`). `ContextSelector` stores `{id,name,context_type}` objects keyed by `id` when `withID`. Task needs ids only for the request, names for display.
- Data stored in a direction not matching the need: the `ContextSelector` `value` is dropped to those in currently loaded options (`updateFilteredValues`, 211-216); with `paginated` search the loaded set shrinks to the search result, so a selected item outside it leaves `selectedValues`; `onChange` is rebuilt from `contextOptions` only (260-264). Existing skills selector avoids this by appending selected items to options (`hiddenOptions`). Whether PrimeReact's value-merging on filtered view keeps hidden selections is not exercised by existing tests found.
- `MultiSelect` moves selected to the top only from the panel-closed snapshot (332-348) - AC4 holds for items present in options.
- Dropdown availability is driven by feature maps (`useAssistantFeatures`) and `ContextSelector` feature flags; no hook exposes "number of tagged assistants".

### Task Statements Checked Against the Code
- "MultiSelect.tsx ~line 338 already sorts selected first" - holds (338-348; snapshot refreshed on close; skipped with `onScrollBottom`/`preserveOptionOrder`, which ContextSelector does not pass).
- "paginated-search edge case where a selected item is not in loaded results" - confirmed: ContextSelector drops such values from `selectedValues` (211-247) and from `onChange` payloads (260-264). Its other consumers do the same today.
- "With `paginated`, options come from `getDataSourceOptions({project?, query?})`" - holds (ContextSelector.tsx:182-192; store 800-822).
- "ContextSelector consumers: AssistantForm, VirtualAssistantForm, GuardrailAssignmentEntitySelector + useGuardrailAssignmentOptions" - partly: `AssistantForm.tsx` and `VirtualAssistantForm.tsx:466` render it; `GuardrailAssignmentEntitySelector.tsx:143-147` renders it with `withID` + `paginated`; `useGuardrailAssignmentOptions.tsx:66` calls `getDataSourceOptions({project})` directly (not the component). Other callers of `getDataSourceOptions`: `useResourceOptions.ts:66` (integrations). Also `ContextChip.tsx` (imported by ContextSelector) and tests `ContextSelector.announcement.test.tsx`, `AssistantForm.test.tsx`, `VirtualAssistantForm.integration.test.tsx`.
- "Lists every datasource the user may use in the project" - `getDataSourceOptions({project})` returns whatever `v1/index` returns for that project filter and the user; no client-side status filter in the store (the ContextSelector header text says only fully indexed repos are selectable, but nothing in the code filters by status). The project passed is not set by the chat: `ContextSelector` falls back to `AssistantFormContext.project`, a chat page has none, so `project` must come from the prop.
- "project of the chat's assistant" - `AssistantData` lacks project; `Assistant.project` needs `assistantsStore.getAssistant` (cached usage in `ChatConfigAssistants.tsx:44`) or `currentChat.project` is a candidate source; contradicts nothing, unverified which equals the assistant's project.
- "Default badge naming the assistant's own datasources" - names exist as `assistantData[].context` (strings) - holds.
- "Reuse ContextSelector, no header/add button" - `hideHeader` removes header and the add button/popup (`shouldShowAddButton` requires `!hideHeader`) - holds. Component still returns null when all three feature flags are off.
- "Backend 422 -> shown in chat" - keeps an existing mechanism in place: `_handleRequestError` writes `_handleGenerationStreamError` text into the message (consumers: every chat send, tool-call resume path uses a different handler `_settleResume`). Body shape of 422 unverified (backend 17508 not in reach).
- "Tagging a different assistant -> selection cleared immediately (before sending)" - contradicted as current behavior: mentions are only read at submit (ChatPrompt.tsx:205, ChatUserMessage.tsx:120); `assistantIds` changes after send.
- "Stored per chat following chatStorageUtils.ts" - holds as convention (see Decisions); `removeChatStorage` and `sweepOrphanedChatKeys` enumerate keys explicitly so a new key is not covered by them today.
- "Second assistant tagged -> dropdown unavailable" - no existing signal; `assistantIds` holds assistants already used in the chat, mentions in the editor are the only live signal.
- "workflows/agent-to-agent out of scope" - workflow chats use their own body in `_prepareRequestData` (1857-1882) and `useChatConfiguration` closes the config panel for them (178-186); A2A assistants are `AssistantType.A2A` (`useAssistantFeatures.ts:40`).

### Consumers of Changed Contracts
- `ContextSelector` (if its props/behavior change): `AssistantForm.tsx`, `VirtualAssistantForm.tsx:466`, `GuardrailAssignmentEntitySelector.tsx:143`; tests `ContextSelector.announcement.test.tsx`, `AssistantForm.test.tsx`, `VirtualAssistantForm.integration.test.tsx`. Behavior depending on `value` filtering to loaded options: all three consumers.
- `ChatRequest` / `ChatGenerationOptions` (new field): constructed in `createChatGeneration` (chatGeneration.ts:877); body spread verbatim in `_prepareRequestData` (1853); tests `src/store/__tests__/chatGeneration.test.ts`, `useChatConfiguration.skillsPersistence.integration.test.ts`; callers passing `skillIds`: `ChatPrompt.tsx:236`, `ChatUserMessage.tsx:142`. Other `createChatGeneration` callers not searched individually beyond these.
- `UseChatConfigReturn` / `ChatContextValue` (new state): `ChatPage.tsx:170`; 24 `useChatContext` consumers; tests mocking the context value (e.g. `ChatPrompt.*.test.tsx`, `ChatConfiguration.test.tsx`) construct their own value objects.
- `chatStorageUtils` key set: `removeChatStorage` (called from chat deletion paths), `sweepOrphanedChatKeys` (`chats.ts:354`), `isChatKey` check in the sweep (131-135).
- `useAssistantFeatures`: `ChatPage`, `ChatPrompt`, `AssistantActions`, `ChatHeader`, `ChatConfiguration`; test `useAssistantFeatures.test.ts`.

### Architecture and Layers Affected
- Chat page UI: `ChatConfiguration` panel (new section), `ChatPrompt` / `ChatUserMessage` (submit paths).
- Chat state hook: `useChatConfiguration` + `ChatContext`.
- Persistence util: `chatStorageUtils`.
- Store layer: `chatGenerationStore.createChatGeneration`, `_prepareRequestData`; `dataSourceStore.getDataSourceOptions`; `assistantsStore.getAssistant`.
- Shared assistants component: `ContextSelector`.
- Types: `src/types/chatGeneration.ts`.

### Integration Points
- `v1/index` (datasource list), `v1/assistants/{id}/model` (chat request, streaming via `api.stream`).
- `chatsStore.currentChat` (valtio) <-> `useChatConfiguration` effect keyed on `currentChat.id`.
- `assistantsStore.getAssistant` for assistant details.

### Patterns and Conventions
- Valtio stores with `useSnapshot`; React state in hooks; `useChatContext` for panel/prompt sharing.
- Selectors in the panel: label `text-xs text-text-quaternary mb-2`, `InfoBox` hint (see `ChatConfigSkillsSelector.tsx:88-120`).
- Toasts via `toaster` (`@/utils/toaster`): e.g. `toaster.info` for model unavailable (`ChatPromptLlmSelector.tsx:271`).
- Licence header on every file; tests beside code in `__tests__`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists (architecture, components, patterns/state-management, development/api-integration, testing/testing-patterns, styling, accessibility). Not read in detail; AGENTS.md says tests are written only when the user asks, and requires loading the P0 guide first.

### Architectural Decisions
None found beyond inline comments (see Decisions Already in the Code). Jira ticket text was not fetched.

### Derived Conventions
See Patterns and Conventions.

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/chat/hooks/__tests__/useChatConfiguration.{newChatGuard,skillShapeGuard,skillsPersistence.integration}.test.ts`
- `src/pages/chat/components/ChatConfiguration/__tests__/ChatConfiguration.test.tsx` (+ Assistants, LlmSelector, AssistantForm, AssistantCard)
- `src/store/__tests__/chatGeneration.test.ts`; `src/utils/__tests__/chatStorageUtils.test.ts`; `src/store/__tests__/dataSources.test.ts`
- `src/pages/chat/components/ChatPrompt/__tests__/ChatPrompt*.test.tsx`; `src/pages/chat/hooks/__tests__/useAssistantFeatures.test.ts`
- ContextSelector: `ContextSelector.announcement.test.tsx`; via consumers `AssistantForm.test.tsx`, `VirtualAssistantForm.integration.test.tsx`
- MultiSelect: `MultiSelect.test.tsx`, `.popup.test.tsx`, `.a11y.test.tsx`

### Testing Framework and Patterns
Vitest (`vite.config.ts` `test.projects`) with Testing Library; stores mocked per test. Version not read.

### Coverage Gaps
- No test found for `ChatConfigSkillsSelector` itself (not in the listing), for mention-driven reset before send, or for ContextSelector with `paginated` plus selected value outside results.
- No tests found for `GuardrailAssignmentEntitySelector` / `useGuardrailAssignmentOptions` by name.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
`vite.config.ts` (test projects); no config governing datasources in chat.

### Feature Flags and Deployment Concerns
`FEATURE_FLAGS.KNOWLEDGE_BASES`, `DATASOURCES`, `CODE_INDEXING` gate `ContextSelector` rendering (ContextSelector.tsx:267-284); `skills` flag gates the skills selector via `useFeatureFlag('skills')`.

---

## 6. Risk Indicators

- `ContextSelector` drops selected values not in the currently loaded (search-filtered) options and rebuilds `onChange` from loaded options only (ContextSelector.tsx:211-264); with `paginated` search this affects AC3/AC4 and it is shared by 3 consumers (AC11).
- ContextSelector renders `null` when all three datasource feature flags are off; the chat dropdown would silently disappear for those users.
- Project source is ambiguous: `AssistantFormContext.project` is empty on the chat page; `AssistantData` has no project; chat `project` vs assistant `project` not shown equal.
- Mentions are only parsed at submit; no existing live signal for AC6/AC7 (reset before send, dropdown availability). `assistantIds` updates after send.
- Two send paths (`ChatPrompt.tsx:230`, `ChatUserMessage.tsx:135` edit/resend) both construct options; both read from context.
- Keeping the storage convention: `removeChatStorage` and `sweepOrphanedChatKeys` enumerate keys explicitly, a new key is not cleaned unless added there; new-chat flow stores pending skills under chat id `''` and clears it in `chats.ts:597`.
- Existing skills load only when `history.length` > 0 (`useChatConfiguration.tsx:200`); same-pattern new key would inherit that timing.
- Existing error mechanism (`_handleRequestError` / `_handleGenerationStreamError`) is kept in place for the 422 (AC10); 422 body shape unverified.
- "Default" names come from `assistantData[].context` strings, set at the time the assistant was added to the chat (chatGeneration.ts:1189); may be stale if the assistant changed later.
- `getDataSourceOptions` fetches up to 10000 items per call; large projects send big payloads per keystroke.
- No `ChatConfigSkillsSelector` tests; guides not read in depth.
- Speculative: `ContextChip`/`display` options and a "Default" badge may need changes to props of the shared component; any change to it touches AC11 consumers.

---

## 7. Summary for Complexity Assessment

The change spans the chat page UI (configuration panel section, two send paths), the chat state hook and context (`useChatConfiguration`, `ChatContext`, 24 context consumers), per-chat persistence in `chatStorageUtils` (and its cleanup/sweep helpers), the request builder in `chatGenerationStore` plus `ChatRequest` types, and a read of the shared `ContextSelector`. A close sibling exists (Skills: panel selector, hook state, per-chat storage, request field omitted when empty), so most structure has a pattern in the repo; the chat error path already writes a rejected request's message into the chat.

Novel areas: no code detects an @-mention before send (AC6/AC7), the chat page has no project context for `ContextSelector`, and `ContextSelector` has a documented-by-reading edge where selected items outside search results fall out of `value` and `onChange`. `ContextSelector` has three consumers with limited direct tests, so touching it carries regression exposure (AC11).

Test coverage around the chat configuration, request builder and storage utils is solid; the `paginated` ContextSelector path and mention-driven behavior have no tests found. Key risks: shared component behavior, project resolution, unverified 422 body shape, new storage key coverage in cleanup and sweep helpers.

---

## 8. External References

None named by the task (Jira tickets EPMCDME-17509 / 17508 / 5060 are mentioned by key only; not fetched, no path or URL given).

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- Field: `src/codemie/core/models.py:768` on `AssistantChatRequest` (class at ~:674): `context_override: list[str] | None = Field(default=None, ...)`. Wire name `contextOverride` and `context_override` both accepted (`ConfiguredModel`: camel alias, populate_by_name). `[]` is kept as `[]` by the model. No length cap. Description: ids replace the assistant's datasources for this request; any datasource the user can read incl. other projects; empty/absent = assistant's own. Consumers: `ToolkitService.add_context_tools` (`toolkit_service.py:~1302`), `assistant_factory.py:144`.
- Validation: `ToolkitService._resolve_context_override` (`toolkit_service.py:1268`) delegates to `resolve_context_override` in new `src/codemie/service/tools/context_override.py:24`. Rules: dedupe via `dict.fromkeys` (first-seen order kept); per id `IndexInfo.find_by_id(id)`; if None or `not Ability(user).can(Action.READ, index)` -> `ExtendedHTTPException(code=422, message=f"Invalid datasource: {index_id}")`. Unknown and not-readable give the identical 422 (no existence leak). Stops at the FIRST bad id (only that id named). Scope: any datasource the user can READ per Ability, including other projects; no restriction to the assistant's project. Index ids are `IndexInfo` ids.
- Sub-assistants: `assistant_factory.py:144` `self.request.model_copy(update={"context_override": None})` when building a sub-assistant; root request keeps the field. Test: `tests/codemie/service/tools/test_assistant_factory_context_override.py`.
- File-system toolkit ignores the override (comment `toolkit_service.py:~206`, "Decision AR-1": keeps assistant's own CODE datasource; follow-up for owners). `ToolExecutionService` not changed. Resume after tool-approval pause (`tool_call_resume.py:200-217`) does not restore `context_override` (spec AR-3, open risk, unchanged).
- Errors via `ExtendedHTTPException` (`core/exceptions.py:44`), not FastAPI `HTTPException`/`{detail}`.
