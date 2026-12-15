# Design: Thread repository_url/branch through workflow tool & virtual-assistant nodes (EPMCDME-14835)

## Problem

`EPMCDME-14461`/`EPMCDME-14463` let a regular assistant's GIT toolkit carry `toolkit_config: { repository_url, branch }` and get Git tools without a Code data source (FE: `EPMCDME-14345-git-tools-without-a-data-source`). The backend counterpart for workflows, `EPMCDME-14835` (branch `EPMCDME-14835-git-tools-with-direct-repo-url-workflows` in `codemie`, already merged-ready), adds flat `repository_url`/`branch` fields to `WorkflowTool` and `WorkflowAssistantTool` and threads them through tool resolution and save-time validation. That backend spec explicitly excluded FE work.

In `codemie-ui`, the workflow editor's tool-node and virtual-assistant-node pickers already reuse the assistant's shared `ToolsConfiguration` → `Toolkit.tsx` component, so the Repository URL / Branch inputs already render and populate `toolkit.toolkit_config` in the picker's selection state (`AssistantToolkit[]`). Nothing carries that state through to the saved workflow: the two functions that flatten the picker's selection into the persisted config drop `toolkit_config` entirely.

## Solution

Add flat `repository_url`/`branch` fields (matching the backend's flat shape, not nested) to the two output types, and populate them in the two flatten sites, normalizing the URL the same way the assistant path already does.

### 1. Types

- `src/types/workflowEditor/configuration.ts` — `ToolConfiguration`: add `repository_url?: string`, `branch?: string`.
- `src/types/workflowEditor/base.ts` — `AssistantTool`: add `repository_url?: string`, `branch?: string`.

### 2. Tool-node save path — `src/pages/workflows/editor/configPanels/ToolTab.tsx`

`extractToolFromToolkits(toolkits)` (~line 66) currently returns only `{ tool, integration_alias }` from `toolkits[0]`. Extend it to also read `toolkits[0].toolkit_config?.repository_url` / `.branch`, passing the URL through the existing `normalizeRepositoryUrl` (`src/utils/toolkit.ts`). Spread the result onto `finalToolConfig` (~line 172-186).

### 3. Virtual-assistant save path — `src/pages/workflows/editor/configPanels/AssistantTab.tsx`

The `tools: virtualAssistantValues.toolkits?.flatMap(...)` block (~line 227-233) maps each tool to `{ name, integration_alias }`. Extend the mapped object to also include `repository_url`/`branch` sourced from `tk.toolkit_config`, normalized the same way.

### 4. Serialization

No change needed. `src/utils/workflowEditor/serialization/serializer.ts` dumps the config objects to YAML generically (no per-field allowlist), so once the fields exist on the objects above they flow through automatically.

## Acceptance criteria

- Saving a workflow tool-action node whose selected toolkit is Git and has a Repository URL (and optionally a Branch) set persists `repository_url`/`branch` flat on that tool's saved config.
- Saving a workflow virtual-assistant node with the same Git toolkit configuration persists `repository_url`/`branch` flat on the corresponding entry in the virtual assistant's `tools`.
- A non-Git toolkit, or a Git toolkit with no repository URL set, produces no `repository_url`/`branch` on the saved config (fields omitted, not empty strings).
- An empty/whitespace-only Repository URL normalizes to `undefined`, consistent with `normalizeRepositoryUrl`'s existing behavior on the assistant path.
- Existing workflows without these fields continue to load, edit, and save without error (fields are optional/additive).

## Non-goals

- No save-time validation UX in the workflow editor beyond what the backend already returns (the backend's new URL/provider validation on `create_workflow`/`update_workflow` is out of scope here — this ticket only threads the fields through).
- No rename-warning parity with the assistant-side `EPMCDME-14672` (warn-before-Git-tool-rename) behavior for workflow nodes.
- No changes to workflow YAML serialization/deserialization logic (already generic).
- No changes to the assistant-side Git toolkit UI, which is unmodified and simply reused.

## Testing

Unit tests colocated with `ToolTab.tsx` and `AssistantTab.tsx` (or their existing test files) covering:
- Git toolkit with `repository_url` + `branch` set → both flow into the saved tool config / virtual-assistant tool entry.
- Non-Git toolkit → fields absent.
- Git toolkit with no `toolkit_config` → fields absent.
- Whitespace-only URL → normalizes to `undefined`.
