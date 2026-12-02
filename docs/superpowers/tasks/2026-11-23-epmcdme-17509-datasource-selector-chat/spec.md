# EPMCDME-17509 UI: Datasource Selector in Chat

## Goal
A user chatting with a single assistant can pick datasources in chat configuration. The selection replaces the assistant's own datasources for each request. Release precondition: backend EPMCDME-17508 is deployed on the target environment before this ships. There is no feature flag and no code guard. Release order is the control; whoever releases checks the backend version first.

## Behavior
- Chat configuration gets a datasource section, a sibling of Skills in `ChatConfiguration.tsx:86-97`. It reuses `ContextSelector` with `paginated`, `withID` and `hideHeader`, with no `project` prop, so the list is account-wide (AC1, D-6).
- The list is every completed datasource the user can access, across projects, from `dataSourceStore.getDataSourceOptions({status: COMPLETED, query})` with no `project` filter. This matches the Skills list (`GET /v1/skills`) and is the same in the toolbar modal and the panel. No client-side filtering beyond what the API returns (AC2, superseded by `plan.md` D-6).
- Search narrows the list. All ticked items stay selected, including ones outside the current search result (AC3).
- Reopening shows selected items first through the existing `MultiSelect` snapshot sort. A test covers it, including a selected item missing from the search result (AC4).
- Empty selection: a "Default" badge lists the assistant's own datasource names. The badge entries are not selected. Ticking anything replaces them (AC5).
- Tagging a different assistant than the active one clears the selection as soon as the tag is typed, before sending. This is a mention-driven reset, not a user edit. A toast says the selection was reset, once per transition (AC6).
- Tagging a second assistant hides the dropdown and clears the selection. If the tag is removed before sending, the dropdown returns with an empty selection (Default), and the old selection is not restored (AC7).
- A send carries `context_override: string[]` (ids) only when the selection is non-empty. Otherwise the key is omitted. The UI never sends an empty list (AC8, AC9).
- The selection stays shown for later messages in the chat. It is stored per chat and per user in the browser through `chatStorageUtils.ts` (AC8).
- A backend 422 appears in the chat message through the existing `_handleRequestError` path, with no change to it. The backend sends `{"error":{"message","details","help"}}` as an ordinary HTTP error before any stream starts, e.g. message "Invalid datasource: <id>". `api.stream` throws that body (`api.ts:275-299`) and `_handleGenerationStreamError` reads `error.message`, `details` and `help` (`chatGeneration.ts:2264-2279`). The message follows the default error text (AC10).
- `ContextSelector` behaves as before for the assistant form, `VirtualAssistantForm` and `GuardrailAssignmentEntitySelector` (AC11).
- The datasource section in Configuration and the toolbar "Datasources" button are not shown when the user has no accessible completed datasource anywhere (AC12). The check is unfiltered: the modal's search never hides them. Details in Design notes, "Availability (AC12)".
- Recovery from a stale or rejected selection (SAC-1): nothing is cleared silently, and a failed send keeps the selection. Every stored entry shows as ticked in the list even when it is no longer loaded, so the user can untick it. A "Clear" action in the section resets to Default. The backend names only the first bad id, so a second send can name another.
- Edit and resend (SAC-2): the selection applies only when the assistant that receives the message is the chat's active assistant. Otherwise the field is omitted. A resend uses the current selection, not the one from the original send.
- Toolbar control (SAC-3): a "Datasources" button right of "Skills" in the prompt toolbar opens a Skills-style modal (search, checkbox list, Clear All, `Cancel` and `Confirm (N)` in the footer). Ticks, unticks and Clear All change a local draft only. Confirm writes the draft to the shared selection and closes the modal; Cancel, the close control and the backdrop discard it. The panel field, the toolbar badge and the next request change only on Confirm. An empty selection is stored as Default (`null`, never `[]`). The button follows the panel's visibility rules exactly (feature flags, workflow chat, multi-assistant chat, another assistant tagged) and is disabled while a response is in progress. Details: `plan-toolbar-addendum.md`.

## Selection sync rule
- **Toolbar modal stages, the panel applies live.** Once a selection is committed, a change in one control shows in the other (ticket R2, AC13).
- **Toolbar modal** (`ChatDatasourcesSelector.tsx`): on open it copies the active selection into a local draft. Tick, untick and Clear All change the draft only. `Confirm (N)` calls `onChange(draft)` once (the button stores an empty draft as `null`) and closes. `Cancel`, the close control and the backdrop discard the draft and leave the store and the panel untouched. A reopen starts from the active selection again. Same pattern as `ChatSkillsSelector`.
- **Right panel** (`ChatConfigContextSelector.tsx`): each change and Clear calls `setContextOverride` at once. The panel is not staged.
- Both views read the same `contextOverride` value, so the badge, the panel and the next request always agree. An empty selection is stored as `null` (Default).
- The mention-driven reset (tagging another assistant, AC6 and AC7) is a separate rule and also applies at once.
- Decision: `plan.md` Decision log, D-3 and D-5.

## Design notes
- **ContextSelector.** Add one opt-in prop, for example `keepSelectedOutsideOptions`. When set, it adds `value` entries missing from the loaded options to the displayed options, so they show as ticked and can be unticked, and merges them into `onChange` payloads, as `ChatConfigSkillsSelector` does with `hiddenOptions`. Today `filteredValues` drops them (`ContextSelector.tsx:211-229`, `249-265`). With the prop, search is debounced (about 250 ms) and a stale response is ignored. Without the prop the code path is unchanged.
- **Active assistant.** One resolver returns the assistant that receives the message: `mention[0] ?? currentChat.assistantIds[0] ?? defaultAssistant.id`. The live signal, the project lookup, the Default badge and both send paths (`ChatPrompt.tsx:230`, `ChatUserMessage.tsx:135`) use it. The selection is sent only when the resolved assistant equals the chat's active assistant (SAC-2).
- **Feature flags.** `ContextSelector` returns null when the KNOWLEDGE_BASES, DATASOURCES and CODE_INDEXING flags are all off. The chat section is then simply absent. This matches the rest of the app.
- **Availability (AC12).** `useChatContextOverrideTarget` owns `isAvailable`, which both controls read. It is true only when the feature flags are on, the chat is not a workflow, the chat has one assistant with no tag, the active assistant has loaded, and an unfiltered check returned at least one row: `getDataSourceOptions({status: COMPLETED}, 0, 1)`, with no `project` and no search query, so the controls show whenever the user has any accessible datasource (D-6). The check reruns when the controls become enabled, not on a project change. While the check is pending, or when it fails, both controls stay hidden. When the check finds no datasources, the toolbar button (`resetSelectionWhenEmpty`) clears any stored selection and shows a notice, so no invisible selection is sent. A failed check keeps the stored selection, because nothing is known.
- **Project.** The hook still returns the assistant's `project`, but neither chat control uses it for the list or the check (D-6). Other `ContextSelector` callers keep their project scoping.
- **Live mention signal.** `ChatPrompt` derives the mentions from its `prompt` state with `getAssistantMentions` on every edit. It publishes only a primitive through `ChatContext`: `'none' | 'other' | 'multiple'` (other = one distinct mention that is not the active assistant; multiple = two or more distinct mentions). State is set only when the value changes. The hook clears the selection and shows the toast on the transition into `other` (AC6), and clears it and hides the dropdown on `multiple` (AC7). The submit-time parsing stays as it is.
- **State and storage.** New state in `useChatConfiguration` stores `{id, name, context_type}` objects, validated on load; a malformed stored value is dropped. A new `chatContextOverrideKey` follows the `saveChatX` pattern: an empty value removes the key. The selection of a new chat is held under chat id `''` and moved to the new chat id inside `createChatGeneration`, next to the tools save, so a failed first send does not strand it. It is cleared on `startNewChat`. The key is added to `removeChatStorage` and `sweepOrphanedChatKeys`.
- **Request.** Add `contextOverride?: string[]` to `ChatGenerationOptions`. `createChatGeneration` maps it to `context_override: ids?.length ? ids : undefined` on `ChatRequest` (`chatGeneration.ts:894`), the same way as `skill_ids`. The wire name is `context_override`: it is the backend field name, and the nearest neighbours (`skill_ids`, `enable_web_search`, `file_names`) are snake_case, while older fields (`conversationId`, `llmModel`) are camelCase. The backend accepts both spellings. `_prepareRequestData` spreads the data unchanged (`chatGeneration.ts:1853`). Workflow chats and the resume body are untouched.
- **Default names.** The badge lives in the datasource section. Names come from `assistantsStore.getAssistant(activeId).context`, the same lookup that gives the project, with `assistantData[].context` as the fallback while the assistant is not loaded.

## Decisions
- Default shown as a badge over pre-selected entries — user
- ~~Project-only datasource list over all accessible datasources~~ — superseded 2026-11-27: account-wide list in both chat controls, like Skills (`plan.md` D-6) — user
- Per-chat browser storage over server persistence — user
- Dropdown returns with an empty selection after the second assistant is removed, earlier selection not restored — user
- UI never sends an empty `context_override` — user
- Re-implement on current main over reviving the old branch — user
- Project taken from the chat assistant (`Assistant.project`) over `currentChat.project`, because AC2 says "project of the chat's assistant"
- Opt-in prop on the shared `ContextSelector` over changing its default behavior or building a separate chat selector, so the three other consumers stay untouched
- Hidden selector when datasource feature flags are off over showing a disabled one
- Ticket AC12: both controls hidden while the unfiltered one-row check is pending, failed or empty, over showing an empty list — user, 2026-11-27 (`plan.md` D-4)
- Hide on a failed check, and wait for the assistant to load before showing the controls — user, 2026-11-27 (`plan.md` D-4)
- Stored selection cleared with a notice only when the check finds zero datasources, the notice firing once even with both controls mounted, and kept on a failed check — user, 2026-11-27 (`plan.md` D-4)
- Mention signal published from `ChatPrompt` through chat context over parsing mentions only at submit
- Mention signal published as a three-value primitive over the mention array
- Default names read from `getAssistant(id).context` with `assistantData[].context` as fallback over the snapshot alone, so edits to the assistant show
- Backend ordering handled as a release precondition over a feature flag or a hide-until-ready guard
- 422 handled by the existing `_handleRequestError` path unchanged over widening it, since the verified body shape is already covered
- Failed or stale selection kept, with unticking and a "Clear" action, over clearing it automatically after a 422
- Resend uses the current selection and sends it only to the active assistant over replaying the original send's selection
- Wire name `context_override` over `contextOverride`, matching `skill_ids` and the backend field
- Toolbar modal stages a draft with `Cancel` and `Confirm (N)`, like `ChatSkillsSelector`; the right panel stays live. This supersedes live-apply in the modal (`plan.md` D-2, D-5) — user, 2026-11-27
- Both chat datasource lists and the availability check are account-wide, with no `project` filter, over the assistant's project (`plan.md` D-6) — user, 2026-11-27
- Toolbar modal is one scrollable list with server-side search, no page controls, because the list endpoint returns no total — user
- Panel and toolbar share one hook, `useChatContextOverrideTarget`, for the active assistant, project, default names and visibility over duplicating the rules

## Non-goals
- Backend field, authorization and tool loop (story NG).
- Choosing "no datasource".
- Changing datasources saved in an assistant.
- Workflows and agent-to-agent chats.
- Server-side persistence or cross-device sharing of the selection.
- Changing the existing error formatting in `_handleGenerationStreamError`.
- Reworking `getDataSourceOptions` fetching (10000 items per call).

## Assumptions and risks
- Backend behavior read from the 17508 branch (`technical-analysis.md`, "Facts Added by Review"): a per-id READ check, so the backend authorises each id. It accepts any readable datasource, including other projects, and the chat UI now lists all accessible datasources, so the two agree. Unknown and unreadable ids give the same 422. The error comes from `ExtendedHTTPException`, not a `{detail}` body.
- Backend limits the UI does not hide: the file-system toolkit ignores the override and keeps the assistant's own CODE datasource; sub-assistants do not receive it; a resume after a tool-approval pause does not restore it; a virtual-assistant path turns the field into a 500. The owners are the 17508 team.
- If 17508 is not on the environment, the backend ignores or rejects the field. The release precondition is the only control.
- The paginated search issue also shows up in the three existing consumers. Only the new opt-in prop fixes it, and only for chat.
- The `getDataSourceOptions` call (10000 items) gains a fourth caller. Whether logout clears per-user chat keys is unverified.
- The availability check adds one one-row request per control mount (the panel and the toolbar button), each time the controls become enabled.
- The account-wide list can be long and mixes projects; the 10000-item fetch is unchanged.
- The tests named in `technical-analysis.md` (`ContextSelector.announcement`, `AssistantForm`, `VirtualAssistantForm.integration`) must still pass unchanged. Add tests for the opt-in prop, the mention transitions, storage cleanup, the request omission, the edit/resend rule and an unlisted stored entry.
