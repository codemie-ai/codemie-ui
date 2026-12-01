# EPMCDME-18098 UI: send skill_id from the skill form's MCP Test and Select Tools

**Goal:** When editing a saved skill, the MCP server "Test" (`POST v1/assistants/mcp/test`, body `skill_id`) and "Select Tools" (`POST v1/assistants/mcp_tools`, query `skill_id`) calls carry the skill id so the backend can restore masked secrets. Mirrors the EPMCDME-18036 `assistant_id` pattern (d3bdd29be).

**Conventions:** Commit per task using the repository's existing convention (ticket key EPMCDME-18098). Do not stage `.codemie/codemie-cli.config.json`; it is unrelated and dirty.

**Carrier choice (context, not props through the MCP tree):** add an optional `skillId` to `AssistantFormContext` and read it with a hook next to `useSavedAssistantId`, exactly as the assistant id travels. The MCP leaf components sit 4 levels below `ToolsConfiguration` and are shared with workflow and chat-config hosts, so prop drilling would touch every intermediate component and all hosts. A new optional context field changes no other provider: workflow and chat-config providers omit it and keep sending neither id. The only prop added is one optional `skillId` on `SkillForm`, passed from `EditSkillForm`.

## Task 1 — Store: accept skill_id in getMcpTools and testMCP

Files: `src/store/assistants.ts` (types at `:128`, `:194-197`; impls at `:529-535`, `:988-996`)

- Add optional trailing `skillId?: string` to `getMcpTools` and `testMCP` (implementations and the store type declarations).
- `getMcpTools`: build the query from both ids, adding `assistant_id` and/or `skill_id` (each `encodeURIComponent`-encoded) only when non-empty; no query when neither. Update the contract comment.
- `testMCP`: spread `skill_id: skillId` into the body next to `mcp_server` only when truthy, like `assistant_id`.
- Callers pass at most one id, since the form context never holds both; the backend answers 400 if both arrive.

Test-first: no — project rule (AGENTS.md): tests are written only on explicit user request; none was requested, and the EPMCDME-18036 change added none.

## Task 2 — Carry the saved skill id to the MCP components

Files:
- `src/pages/assistants/components/AssistantForm/AssistantFormContext.ts:19-25` — add `skillId?: string` to the context type.
- New `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/useSavedSkillId.ts` — same license header and shape as `useSavedAssistantId.ts`:
  ```ts
  export const useSavedSkillId = (): string | undefined => {
    const { skillId } = useContext(AssistantFormContext)
    return skillId || undefined // empty -> not saved yet
  }
  ```
- `.../MCPToolkit/MCPToolkitTest.tsx:51,63,87` — read `useSavedSkillId()`, pass it as the third arg to `testMCP`, add it to the `useCallback` deps.
- `.../MCPToolkit/MCPToolkitForm/MCPToolsSelectionStep.tsx:63,127,153,195` — read `useSavedSkillId()`, pass to `getMcpTools(mcpServer, assistantId, skillId)`, add to the `fetchTools` deps and to the mount-effect deps (comment there: it refetches when the saved id arrives after mount).
- `src/pages/skills/components/SkillForm.tsx:66-78,93,140-143` — add optional prop `skillId?: string`; include it in the memoized `assistantFormContextValue` (and its deps). Leave `assistant` unset so `assistant_id` is never sent from a skill host.
- `src/pages/skills/components/EditSkillForm.tsx:93-105` — pass `skillId={skill.id}`.
- `NewSkillPage.tsx:167` and `CreateSkillPopup.tsx:233` stay unchanged: no `skillId`, so `skill_id` is absent for unsaved skills.

Test-first: no — project rule (AGENTS.md): tests only on explicit user request; none requested. Behavior is checked by the calling flow's quality gates.

## Self-review

- Requirement coverage: Test body field and Select Tools query param -> Task 1; edit-only id from `EditSkillForm` -> Task 2.
- negative-constraints:
  - "skill_id and assistant_id mutually exclusive" -> Task 2 leaves `assistant` unset in the skill context and never sets `skillId` in assistant contexts.
  - "skill_id absent for new/unsaved skills (NewSkillPage, CreateSkillPopup)" -> Task 2 leaves both callers unchanged.
  - "workflow and chat-config hosts keep sending neither id" -> their providers (`ToolSelector.tsx`, `VirtualAssistantForm.tsx`) are untouched and omit `skillId`.
  - "no tests unless requested" -> both tasks `Test-first: no`.
  - "do not stage `.codemie/codemie-cli.config.json`" -> stated in Conventions.
