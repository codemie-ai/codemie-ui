# MCP Secrets Mask (UI part, EPMCDME-18036) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the assistant MCP Test and "Select Tools" calls send `assistant_id` for a saved assistant, and show the backend's masked-secret 400 message on create/clone.

**Architecture:** `assistantsStore.testMCP` / `getMcpTools` take an optional `assistantId`. The MCP components read the saved assistant's id from `AssistantFormContext` through one small hook, so no props change and skills/workflows (context without `assistant`) send nothing. `createAssistant` surfaces the backend `parsedError` the way `updateAssistant` already does.

**Tech Stack:** React 18, TypeScript, Valtio store, Vitest (not used here).

**Spec:** none; requirements inline from Jira EPMCDME-18036. Technical analysis: `technical-analysis.md` (same dir).

Commit per task using the repository's existing convention (only if the user asks for git operations).

## Acceptance criteria

- AC18: for a saved assistant, Test on an MCP server (card, detail, editor step 1) and the editor's "Select Tools" step send `assistant_id`; no secret re-entry needed.
- AC18 negative: no `assistant_id` when the assistant id is empty (clone/template) or the host has no `assistant` in context (skills, workflows).
- AC19: a 400 on create, clone, update or test shows the backend message naming server and field; create/clone no longer shows generic "Failed to create assistant" inline or as a second toast.
- AC20: opening an assistant and saving without touching MCP config/env-vars sends the masked values unchanged (verified, not changed).

## Global Constraints

- Backend is not touched. Shared props/signatures (`MCPToolkit*`, `ToolsConfiguration`, store methods) change only by adding optional parameters.
- Assumption (unverified, backend contract not readable): `assistant_id` is a top-level body field: `{ mcp_server, assistant_id }` for `v1/assistants/mcp/test`, and the flat server body plus `assistant_id` for `v1/assistants/mcp_tools`.
- Out of scope: skills, workflows, toolkit credentials, encryption, hiding MCP config from view-only users, release notes, new tests.
- Per AGENTS.md, tests are written or run only on explicit request; none are planned.

## Review Focus

- Clone / "from template" (`id: ''`): `assistant_id` must be absent, not `''`.
- Skills / workflow editors (context has no `assistant`): Test and Select Tools bodies stay identical to today.
- Auth-retry re-runs (`runTest`, `fetchTools`) must also carry `assistant_id`.
- Create 400 must produce exactly one toast with the backend text.

---

### Task 1: Store accepts optional `assistantId`

**Files:**
- Modify: `src/store/assistants.ts:128` and `:194` (type signatures), `:526-530` (`getMcpTools`), `:967-971` (`testMCP`)

**Interfaces:**
- Produces: `testMCP(mcpServer, assistantId?: string)` and `getMcpTools(mcpServer: MCPServerRequest, assistantId?: string)`.

Test-first: no — project rule: tests only when explicitly requested

- [ ] **Step 1:** Add the optional `assistantId?: string` parameter to both method types and implementations. Body for `testMCP`: `{ mcp_server: mcpServer, ...(assistantId ? { assistant_id: assistantId } : {}) }`. Body for `getMcpTools`: `{ ...mcpServer, ...(assistantId ? { assistant_id: assistantId } : {}) }`. Leave `skipErrorHandling` as is on both. Record the body-placement assumption in a one-line comment on each.

### Task 2: Send `assistant_id` from the MCP components

**Files:**
- Create: `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/useSavedAssistantId.ts`
- Modify: `.../MCPToolkit/MCPToolkitTest.tsx:43-84` (`MCPToolkitTestProvider`), `.../MCPToolkit/MCPToolkitForm/MCPToolsSelectionStep.tsx:118-150` (`fetchTools`)

**Interfaces:**
- Consumes: Task 1 signatures; `AssistantFormContext` from `AssistantForm/AssistantForm.tsx:214` (imported as `ToolsConfiguration.tsx:39` does).
- Produces: `useSavedAssistantId(): string | undefined`.

Test-first: no — project rule: tests only when explicitly requested

- [ ] **Step 1:** Create `useSavedAssistantId` (new symbol):

```ts
export const useSavedAssistantId = (): string | undefined => {
  const { assistant } = useContext(AssistantFormContext)
  return assistant?.id || undefined // '' on clone/template -> not saved yet
}
```

- [ ] **Step 2:** In `MCPToolkitTestProvider`, call the hook and pass it as the second argument of `testMCP(mcpServer, assistantId)` in `runTest`; add `assistantId` to the `useCallback` deps. This covers `MCPServerCard`, `MCPServerDetail` and `MCPServerConfigStep` with no prop changes.
- [ ] **Step 3:** In `MCPToolsSelectionStep.fetchTools`, call the hook and pass it to `assistantsStore.getMcpTools(mcpServer, assistantId)`; add `assistantId` to the deps.
- [ ] **Step 4:** Confirm by reading that the existing mocked tests (`__tests__/MCPAuthPromptWiring.test.tsx`, `MCPToolkitFormInlineEnv.test.tsx`) only assert `toHaveBeenCalled`/`CalledTimes` so they need no edit. If one fails on import of `AssistantForm`, make the smallest fix to that existing test only.
- [ ] **Step 5:** Confirm AC19 for test/tools needs no change: Test is not `skipErrorHandling`, so the global `api` toast shows the backend message; tools shows `message` + `details` in `InfoWarning` (`MCPToolsSelectionStep.tsx:145-146`).

### Task 3: Surface backend 400 on create/clone; confirm AC20

**Files:**
- Modify: `src/store/assistants.ts:794-805` (`createAssistant`)

Test-first: no — project rule: tests only when explicitly requested

- [ ] **Step 1:** Pass `{ skipErrorHandling: true }` as the third argument of `api.post('v1/assistants', ...)`, so the form's own toast is the only one (`NewAssistantPage.tsx:123` is the sole caller; `AssistantForm.tsx:484-487` already toasts `result.error` and shows `result.message` inline).
- [ ] **Step 2:** In the `catch`, mirror `updateAssistant` (`:917-933`): when `error.parsedError` exists return `error: formatErrorMessage({ error: parsedError })`, `message` = `` `${message}. ${details}` `` when `details` is a non-empty string else `message`, `assistantId: null`, plus `fieldErrors` as today; without `parsedError` keep `error.message ?? 'Failed to create assistant'`. Do not refactor `updateAssistant`.
- [ ] **Step 3 (verify only, no edit):** AC20 holds if `transformAssistantToCreateDTO` (`src/store/utils/assistants.ts:38`), `configJson`/`formatJson`/`parseConfigJson` (`MCPToolkitForm/useMCPForm.ts:30`, `MCP/validators.ts`) and `buildServerConfig` (`formHelpers.ts:21`) still pass `********` strings through unfiltered, and `settings` is saved as the loaded object (`useEnvVarMode.ts`, `submitHelpers.ts`). If any step alters string values, stop and report instead of changing it.
- [ ] **Step 4:** Update AC19 update path check: `updateAssistant` already uses `skipErrorHandling` and returns toast + inline text; leave as is.

---

negative-constraints: honored. Backend untouched (all tasks are `src/` UI only); empty id and skills/workflows send nothing (Task 2 Step 1 hook returns `undefined`, and those hosts' context has no `assistant`); shared signatures only gain optional parameters (Tasks 1-2); no test, commit, or release-notes task; round-trip code left unchanged (Task 3 Step 3); skills, workflows, toolkit credentials, view-only hiding not touched.
