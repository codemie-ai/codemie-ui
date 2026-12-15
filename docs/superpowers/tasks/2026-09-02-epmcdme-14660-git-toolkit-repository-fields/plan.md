# EPMCDME-14660: Git Toolkit Repository Fields Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an assistant author point the Git toolkit at a repository URL (+ optional branch) directly on the toolkit, pass those values through the assistant create/update DTO unchanged, and show in the assistant details which repository the Git tools currently act on (toolkit repo wins over a Code data source when both exist).

**Architecture:** Pure frontend change across six existing layers: types → hook-based toolkit state → form UI → DTO transform → unsaved-changes comparison → read-only details view. No new API endpoints; the backend contract is developed in parallel on `EPMCDME-14461` (backend repo `codemie`, branch `EPMCDME-14461_git-toolkit-repo-direct-settings-be`) and this ticket sends/reads a matching shape through the existing assistant create/update DTO. The details-view "active repository" section is fully greenfield (no existing display to extend) and needs one new integration point: resolving a Code data source's `.link` by id, since the assistant payload's `AssistantContext` doesn't carry it directly.

**Tech Stack:** React 19, TypeScript, react-hook-form (not used for the toolkits sub-tree — see Global Constraints), Valtio (`dataSourceStore`), Vitest + React Testing Library.

## Global Constraints

- **Wire shape confirmed against the backend (`EPMCDME-14461`)**: the Git toolkit's `repository_url`/`branch` are **not** flat fields on the toolkit entry — the backend's `ToolKitDetails.toolkit_config: Optional[dict]` and `GitToolkitConfig` (`src/codemie/service/tools/toolkit_settings_service.py`) require them nested: `{ "toolkit_config": { "repository_url": "...", "branch": "..." } }`. FE types (`AssistantToolkit`/`ToolKitDetails`) mirror this with a `toolkit_config?: GitToolkitConfig` field (`GitToolkitConfig = { repository_url?: string; branch?: string }`). An earlier flat-field version of this plan was corrected after checking out the backend branch directly and reading `toolkit_settings_service.py` / its test file — the backend never falls back from flat fields, so a flat FE payload would silently register zero Git tools (see `get_git_tools_from_toolkit_url`'s `if git_cfg.repository_url is None: return []`).
- The toolkits array (`AssistantForm.tsx`'s `toolkits` state) is plain `useState`, not react-hook-form-managed. New fields follow the existing `useToolkitSelection` updater pattern (`updateToolkitSetting`, etc.), not an RHF `Controller`.
- Normalize repository URLs (trim, strip trailing slash, empty string → absent/undefined) at exactly two boundaries: the DTO transform (`transformAssistantToCreateDTO`) and the saved-vs-form comparison (`normalizeToolkitsForComparison`). Do not normalize on every keystroke in the input — the raw value is kept in form state. The backend also normalizes server-side (`_normalize_git_toolkit_config` in its `assistant.py` router) — the FE normalization is belt-and-suspenders, not a substitute.
- Any new prop added to `Toolkit.tsx` must be optional — `ExternalToolsSection.tsx` and existing `Toolkit` tests construct minimal prop sets and must not break.
- Out of scope — do not implement: backend model/provider-detection/credential resolution, the rename-warning confirm/decline flow (ticket 2), URL validation/error text (ticket 3), multi-repo support, agent-chosen repository, Azure DevOps without a data source, credential-free public repos.
- Repo commit convention: `EPMCDME-14660: Capital sentence` (see `.ai-run/guides/standards/git-workflow.md`); one logical change per commit.

---

### Task 1: Extend toolkit types and add the `updateGitToolkitRepositorySettings` state updater

**Files:**
- Modified: `src/types/entity/assistant.ts` (`AssistantToolkit`, `ToolKitDetails`, new `GitToolkitConfig` interface)
- Modified: `src/hooks/useToolkitSelection.ts` (added updater + included in returned object)
- Test: `src/hooks/__tests__/useToolkitSelection.test.ts`

**Interfaces:**
- Produces: `GitToolkitConfig { repository_url?: string; branch?: string }`; `AssistantToolkit.toolkit_config?: GitToolkitConfig`, `ToolKitDetails.toolkit_config?: GitToolkitConfig`; `useToolkitSelection(...).updateGitToolkitRepositorySettings(toolkit: AssistantToolkit, repository_url?: string, branch?: string): void` — writes `{ toolkit_config: { repository_url, branch } }` on the matching toolkit.

- [x] **Step 1: Write the failing test**

`describe('updateGitToolkitRepositorySettings', ...)` in `src/hooks/__tests__/useToolkitSelection.test.ts` asserts `onToolkitsChange` is called with `toolkit_config: { repository_url, branch }` on the matching toolkit, that calling with `branch` undefined overwrites the previous branch, and that nothing happens when the toolkit hasn't been added to the assistant.

- [x] **Step 2: Run test to verify it fails**

FAILED with `result.current.updateGitToolkitRepositorySettings is not a function`, then (after the later `toolkit_config` correction) with a flat-field shape mismatch — both confirmed RED before their fix.

- [x] **Step 3: Extend the types**

```ts
// Matches the backend's GitToolkitConfig (src/codemie/service/tools/toolkit_settings_service.py) —
// the Git toolkit reads repository_url/branch from this nested object, never from flat fields.
export interface GitToolkitConfig {
  repository_url?: string
  branch?: string
}

export interface AssistantToolkit {
  toolkit: ToolkitType
  tools: Tool[]
  auto_credentials_lookup?: boolean
  label: string
  settings_config: boolean
  settings?: Setting | null
  is_external: boolean
  toolkit_config?: GitToolkitConfig
}
```

```ts
export interface ToolKitDetails {
  toolkit: string
  tools: ToolDetails[]
  label?: string
  settings_config?: boolean
  settings?: any
  is_external?: boolean
  toolkit_config?: GitToolkitConfig
}
```

- [x] **Step 4: Add the updater to the hook**

```ts
const updateGitToolkitRepositorySettings = useCallback(
  (toolkit: AssistantToolkit, repository_url?: string, branch?: string) => {
    const existingToolkit = selectedToolkits.find((tk) => tk.toolkit === toolkit.toolkit)

    if (existingToolkit) {
      onToolkitsChange(
        selectedToolkits.map((tk) =>
          tk.toolkit === toolkit.toolkit
            ? { ...tk, toolkit_config: { repository_url, branch } }
            : tk
        )
      )
    }
  },
  [selectedToolkits, onToolkitsChange]
)
```

Added to the hook's returned object alongside the other updaters.

- [x] **Step 5: Run test to verify it passes**

PASS (34/34 in the file).

- [x] **Step 6: Commit**

Committed as `EPMCDME-14660: Add updateGitToolkitRepositorySettings to useToolkitSelection and repository_url/branch fields to toolkit types`, later corrected by the `toolkit_config` nesting commit (Task 8 below).

---

### Task 2: Add the `normalizeRepositoryUrl` helper

**Files:**
- Modified: `src/utils/toolkit.ts`
- Test: `src/utils/__tests__/toolkit.test.ts`

**Interfaces:**
- Produces: `normalizeRepositoryUrl(url?: string | null): string | undefined` — trims, strips one trailing slash, treats an empty result as `undefined`. Used by Task 3 (DTO mapping) and Task 4 (comparison normalization), unchanged by the later `toolkit_config` nesting (it normalizes a URL string regardless of where that string lives in the containing object).

- [x] **Step 1: Write the failing test**

`describe('normalizeRepositoryUrl', ...)` in `src/utils/__tests__/toolkit.test.ts` covers: trims whitespace, strips a single trailing slash, treats empty/whitespace-only/undefined/null as `undefined`, leaves a URL with no trailing slash unchanged.

- [x] **Step 2: Run test to verify it fails**

FAILED with `normalizeRepositoryUrl is not a function`.

- [x] **Step 3: Implement the helper**

```ts
export const normalizeRepositoryUrl = (url?: string | null): string | undefined => {
  const trimmed = url?.trim().replace(/\/$/, '')
  return trimmed || undefined
}
```

- [x] **Step 4: Run test to verify it passes**

PASS (7/7 in the file).

- [x] **Step 5: Commit**

Committed as `EPMCDME-14660: Add normalizeRepositoryUrl helper`.

---

### Task 3: DTO mapping — send `toolkit_config` on the Git toolkit, normalized

**Files:**
- Modified: `src/store/utils/assistants.ts` (`transformAssistantToCreateDTO`, toolkits map)
- Test: `src/store/utils/__tests__/assistants.test.ts`

**Interfaces:**
- Consumes: `normalizeRepositoryUrl` from Task 2 (`@/utils/toolkit`).
- Produces: `transformAssistantToCreateDTO(...).toolkits[].toolkit_config`, normalized and nested — `undefined` when the input toolkit has no `toolkit_config` at all, otherwise `{ repository_url: normalizeRepositoryUrl(...), branch: trimmedOrUndefined }`.

- [x] **Step 1: Write the failing test**

`describe('toolkit_config (repository_url/branch)', ...)` in `src/store/utils/__tests__/assistants.test.ts`: sends a trimmed/slash-stripped `toolkit_config` when the source toolkit has one; omits `toolkit_config` entirely when the source toolkit has none; normalizes `repository_url`/`branch` to `undefined` when empty or whitespace-only.

- [x] **Step 2: Run test to verify it fails**

FAILED — `dto.toolkits?.[0].toolkit_config` was `undefined` when the test expected a populated object (initial flat-field version failed the same way against a flat expectation, before the `toolkit_config` correction).

- [x] **Step 3: Implement the DTO mapping**

```ts
import { normalizeRepositoryUrl } from '@/utils/toolkit'
```

```ts
toolkits: assistant.toolkits
  ?.filter((tk) => tk.toolkit !== 'MCP')
  .map((toolkit) => ({
    toolkit: toolkit.toolkit,
    tools: toolkit.tools?.map((tool) => ({
      name: tool.name,
      label: tool.label,
      settings_config: tool.settings_config,
      settings: tool.settings,
      auto_credentials_lookup: tool.auto_credentials_lookup,
      description: tool.description,
      user_description: tool.user_description,
    })),
    label: toolkit.label,
    settings_config: toolkit.settings_config,
    settings: toolkit.settings,
    auto_credentials_lookup: toolkit.auto_credentials_lookup,
    is_external: toolkit.is_external,
    toolkit_config: toolkit.toolkit_config
      ? {
          repository_url: normalizeRepositoryUrl(toolkit.toolkit_config.repository_url),
          branch: toolkit.toolkit_config.branch?.trim() || undefined,
        }
      : undefined,
  })),
```

- [x] **Step 4: Run test to verify it passes**

PASS (14/14 in the file).

- [x] **Step 5: Commit**

Committed as `EPMCDME-14660: Pass normalized repository_url/branch through assistant create DTO`, later corrected by the `toolkit_config` nesting commit (Task 8 below).

---

### Task 4: Comparison normalization — legacy toolkits must not look "changed"

**Files:**
- Modified: `src/pages/assistants/utils/normalizeToolkitsForComparison.ts`
- Test: `src/pages/assistants/utils/__tests__/normalizeToolkitsForComparison.test.ts` (new file — no dedicated test file existed for this module before this ticket)

**Interfaces:**
- Consumes: `normalizeRepositoryUrl` from Task 2 (`@/utils/toolkit`).
- Produces: `normalizeToolkitsForComparison(toolkits)[].toolkit_config`, always present as `{ repository_url: normalizeRepositoryUrl(...), branch: trimmedOrUndefined }` (never omitted, so a legacy toolkit with no `toolkit_config` and one with an empty-string `toolkit_config` normalize to the identical shape) — so `compareFormData` treats equivalent URLs (and legacy toolkits) as unchanged.

This is the regression-risk item: without it, a legacy Git toolkit with no `toolkit_config` compared against itself after a round-trip through the form would falsely register as "changed," triggering a spurious unsaved-changes prompt for every existing data-source-only assistant.

- [x] **Step 1: Write the failing test**

`describe('normalizeToolkitsForComparison', ...)` in the new test file: normalizes `toolkit_config.repository_url` the same way as the DTO mapper (trim + strip trailing slash); trims `toolkit_config.branch`; treats a legacy toolkit with no `toolkit_config` as equal (via `toEqual`) to one with empty-string `toolkit_config` values.

- [x] **Step 2: Run test to verify it fails**

FAILED — normalized output had no `toolkit_config` key at all (initial flat-field version asserted flat `repository_url`/`branch`, before the `toolkit_config` correction).

- [x] **Step 3: Implement the normalization**

```ts
import { normalizeRepositoryUrl } from '@/utils/toolkit'
```

```ts
export const normalizeToolkitsForComparison = (toolkits: AssistantToolkit[]) => {
  return toolkits.map((toolkit) => ({
    toolkit: toolkit.toolkit,
    settings: normalizeSettingValue(toolkit.settings),
    toolkit_config: {
      repository_url: normalizeRepositoryUrl(toolkit.toolkit_config?.repository_url),
      branch: toolkit.toolkit_config?.branch?.trim() || undefined,
    },
    tools:
      toolkit.tools?.map((tool) => ({
        ...tool,
        description: normalizeStringField(tool.description),
        user_description: normalizeStringField(tool.user_description),
        settings: normalizeSettingValue(tool.settings),
      })) ?? [],
  }))
}
```

`toolkit_config` is always emitted as an object (never `undefined`) so a toolkit with no config and one with an empty-string config produce structurally identical comparison shapes — `toEqual` needs both sides to be the same type, not just "both falsy."

- [x] **Step 4: Run test to verify it passes**

PASS (3/3 in the file).

- [x] **Step 5: Commit**

Committed as `EPMCDME-14660: Normalize toolkit repository_url/branch for form-dirty comparison`, later corrected by the `toolkit_config` nesting commit (Task 8 below).

---

### Task 5: Repository URL + Branch fields in the Git toolkit's form UI

**Files:**
- Modified: `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx` (props interface, right-column block)
- Modified: `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx` (`toolkitRenderProps`)
- Test: `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolkitGitRepository.test.tsx` (new file)

**Interfaces:**
- Consumes: `updateGitToolkitRepositorySettings` from Task 1 (`useToolkitSelection`), `TOOLKITS` from `@/constants/assistants`.
- Produces: `Toolkit` renders "Repository URL" and "Branch" inputs when `toolkit.toolkit === TOOLKITS.Git`, reading/pre-populating from `selectedToolkit.toolkit_config?.repository_url` / `.branch`; calls `updateGitToolkitRepositorySettings(toolkit, repository_url, branch)` (flat args — the hook does the nesting) on change.

- [x] **Step 1: Write the failing test**

`ToolkitGitRepository.test.tsx` follows the exact `baseProps`/`vi.mock` pattern in `ToolkitAutoLookup.test.tsx`: shows both fields when the Git toolkit is selected, even with no integration pinned; hides them for a non-Git toolkit; hides them when the Git toolkit hasn't been added to the assistant; pre-populates from `selectedToolkit.toolkit_config`; calls `updateGitToolkitRepositorySettings` with the new URL + existing branch on URL change and vice versa on branch change.

- [x] **Step 2: Run test to verify it fails**

FAILED — `Unable to find a label with the text of: Repository URL` (initial run), then a flat-field value mismatch after the `toolkit_config` correction, both confirmed RED before their fix.

- [x] **Step 3: Add the fields to `Toolkit.tsx`**

Imports added: `Input` from `@/components/form/Input`, `TOOLKITS` from `@/constants/assistants`. `ToolkitProps` extended with an optional `updateGitToolkitRepositorySettings?: (toolkit, repository_url?, branch?) => void`, destructured in the component signature. The Git-only block sits as a sibling after the `IntegrationSelector`'s wrapper `<div>`, still inside the existing `toolkit.settings_config && selectedToolkit && !toolkit.is_external` conditional (so the fields are gated on the toolkit being addable/added at all, never on a pinned integration):

```tsx
{toolkit.toolkit === TOOLKITS.Git && (
  <div className="flex flex-col gap-3 mt-4">
    <Input
      label="Repository URL"
      placeholder="https://github.com/org/repo"
      value={selectedToolkit.toolkit_config?.repository_url || ''}
      onChange={(e) =>
        updateGitToolkitRepositorySettings?.(toolkit, e.target.value, selectedToolkit.toolkit_config?.branch)
      }
    />
    <Input
      label="Branch"
      placeholder="main"
      value={selectedToolkit.toolkit_config?.branch || ''}
      onChange={(e) =>
        updateGitToolkitRepositorySettings?.(
          toolkit,
          selectedToolkit.toolkit_config?.repository_url,
          e.target.value
        )
      }
    />
  </div>
)}
```

- [x] **Step 4: Wire `updateGitToolkitRepositorySettings` through `ToolsConfiguration.tsx`**

Added to the `useToolkitSelection` destructure, to `toolkitRenderProps`, and to its `useMemo` dependency array.

- [x] **Step 5: Run test to verify it passes**

PASS (6/6 in the file).

- [x] **Step 6: Run the existing Toolkit test suite to confirm no regression**

PASS — full `Toolkits/` directory (17 files / 70 tests at the time), confirming the new optional prop didn't break `ExternalToolsSection.tsx`'s narrower prop set.

- [x] **Step 7: Commit**

Committed as `EPMCDME-14660: Add Repository URL and Branch fields to the Git toolkit form`, later corrected by the `toolkit_config` nesting commit (Task 8 below).

---

### Task 6: Active-repository display in assistant details

**Files:**
- Created: `src/pages/assistants/components/AssistantDetails/components/GitRepositoryDetails.tsx`
- Modified: `src/pages/assistants/components/AssistantDetails/components/AssistantDetailsMainSections.tsx`
- Test: `src/pages/assistants/components/AssistantDetails/components/__tests__/GitRepositoryDetails.test.tsx` (new file)

**Interfaces:**
- Consumes: `DetailsProperty` (`@/components/details/DetailsProperty`), `TOOLKITS` (`@/constants/assistants`), `ContextType` (`@/types/entity/assistant`), `dataSourceStore.findDatasourceID` / `dataSourceStore.getIndexDetails` (`@/store/dataSources`).
- Produces: `<GitRepositoryDetails assistant={assistant} />` — renders nothing if the assistant has no Git toolkit or no resolvable repository; otherwise shows the active repository URL (+ branch), preferring the toolkit's own `toolkit_config.repository_url`/`.branch` over a Code data source's `link`/`branch`.

- [x] **Step 1: Write the failing test**

`GitRepositoryDetails.test.tsx`: renders nothing with no Git toolkit; shows `toolkit_config.repository_url`/`.branch` when configured, without calling the data-source lookup; falls back to the Code data source link/branch when the toolkit has no `toolkit_config.repository_url`; prefers the toolkit repository over the data source when both are present; renders nothing when neither is available. `afterEach` clears mocks (`vi.clearAllMocks()`) in addition to `cleanup()` — the mocked `dataSourceStore` functions are module-level `vi.fn()`s whose call history otherwise bleeds across tests in the same file.

- [x] **Step 2: Run test to verify it fails**

FAILED — `Failed to resolve import "../GitRepositoryDetails"` (initial run, file didn't exist yet); after the `toolkit_config` correction, two tests failed because the component still read flat `repository_url`, so it incorrectly fell through to the data-source lookup.

- [x] **Step 3: Create `GitRepositoryDetails.tsx`**

```tsx
import { useEffect, useState } from 'react'

import DetailsProperty from '@/components/details/DetailsProperty'
import { TOOLKITS } from '@/constants/assistants'
import { dataSourceStore } from '@/store/dataSources'
import { Assistant, ContextType } from '@/types/entity/assistant'

interface GitRepositoryDetailsProps {
  assistant: Assistant
}

const GitRepositoryDetails = ({ assistant }: GitRepositoryDetailsProps) => {
  const gitToolkit = assistant.toolkits?.find((tk) => tk.toolkit === TOOLKITS.Git)
  const codeContext = assistant.context?.find((c) => c.context_type === ContextType.CODE)

  const [dataSourceRepo, setDataSourceRepo] = useState<{
    link?: string | null
    branch?: string | null
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    setDataSourceRepo(null)

    if (
      !gitToolkit ||
      gitToolkit.toolkit_config?.repository_url ||
      !codeContext ||
      !assistant.project
    ) {
      return () => {}
    }

    const resolve = async () => {
      try {
        const found = await dataSourceStore.findDatasourceID(
          codeContext.name,
          codeContext.context_type,
          assistant.project
        )
        if (!found?.id) return

        const details = await dataSourceStore.getIndexDetails(found.id)
        if (!cancelled) setDataSourceRepo({ link: details.link, branch: details.branch })
      } catch {
        if (!cancelled) setDataSourceRepo(null)
      }
    }

    resolve()

    return () => {
      cancelled = true
    }
  }, [gitToolkit, codeContext, assistant.project])

  if (!gitToolkit) return null

  const repositoryUrl = gitToolkit.toolkit_config?.repository_url || dataSourceRepo?.link
  const branch = gitToolkit.toolkit_config?.repository_url
    ? gitToolkit.toolkit_config?.branch
    : dataSourceRepo?.branch

  if (!repositoryUrl) return null

  return (
    <div>
      <h5 className="font-bold text-sm">Active Git repository:</h5>
      <DetailsProperty label="Repository" value={repositoryUrl} />
      <DetailsProperty label="Branch" value={branch} />
    </div>
  )
}

export default GitRepositoryDetails
```

The `!assistant.project` guard and the `try/catch` around the async lookup were added during code review (Task 7, findings CR-001/CR-002 — an unguarded `assistant.project` produced a literal `project_name=undefined` query string, and the lookup had no error handling, causing an unhandled promise rejection on a transient failure).

- [x] **Step 4: Wire it into `AssistantDetailsMainSections.tsx`**

Import added; `<GitRepositoryDetails assistant={assistant} />` rendered after the prompt-variables block, before the user-mapping section.

- [x] **Step 5: Run test to verify it passes**

PASS (5/5 in the file).

- [x] **Step 6: Run the full AssistantDetails test suite to confirm no regression**

PASS — full `AssistantDetails/` directory (7 files / 51 tests at the time).

- [x] **Step 7: Commit**

Committed as `EPMCDME-14660: Show the active Git repository in assistant details`, later corrected by the `toolkit_config` nesting commit (Task 8 below).

---

### Task 7: Full-suite verification and manual smoke check

**Files:** none (verification only)

- [x] **Step 1: Run the full unit test suite**

PASS — 473/474 files, 4968/4969 tests. One pre-existing, unrelated failure (`scripts/license_headers/__tests__/check_license_headers.test.js`, a `vm.Script` `SyntaxError`) confirmed via `git log` to predate this branch — not caused by this change. User explicitly chose to proceed with it documented rather than investigate/fix (out of scope for this ticket).

- [x] **Step 2: Type-check**

PASS — no errors.

- [x] **Step 3: Lint**

PASS — no errors (one pre-existing "React version not specified" warning, unrelated).

- [ ] **Step 4: Manual smoke check in the browser**

Not performed — no browser tool was available in the session. Verified instead via the automated suite above plus a successful `vite build`. Still owed before merge.

- [x] **Step 5: Full 3-lens code review**

Ran blind/edge-case/acceptance lenses against the diff. All 8 acceptance criteria passed. Three major findings (CR-001 unhandled promise rejection, CR-002 unguarded `assistant.project`, CR-003 vacuous "renders nothing" test assertions) were fixed and verified via a `code-review.check` round → `approve`. See `code-review-final.json` / `code-review-check.json`.

- [x] **Step 6: QA gates**

Lint/typecheck/secrets/integration tests pass; unit tests have the one pre-existing unrelated failure noted in Step 1. See `qa-report.md`.

- [x] **Step 7: Actual complexity assessment**

19/36 — Size M. See `actual-complexity.json`.

---

### Task 8: Fix the wire-contract mismatch — nest `repository_url`/`branch` under `toolkit_config`

**Files:**
- Modified: `src/types/entity/assistant.ts`, `src/hooks/useToolkitSelection.ts`, `src/store/utils/assistants.ts`, `src/pages/assistants/utils/normalizeToolkitsForComparison.ts`, `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx`, `src/pages/assistants/components/AssistantDetails/components/GitRepositoryDetails.tsx`, and each file's test.

**Context:** After Stage 9 handoff, the user asked to check compatibility with the backend branch. Checking out `codemie` (backend repo) on `EPMCDME-14461_git-toolkit-repo-direct-settings-be` and reading `src/codemie/rest_api/models/assistant.py` / `src/codemie/service/tools/toolkit_settings_service.py` / their tests showed the backend reads `repository_url`/`branch` from a nested `toolkit_config: Optional[dict]` field via a `GitToolkitConfig` pydantic model — never from flat fields, with no backward-compat fallback. Tasks 1–6 as originally implemented used flat fields, which would have silently registered zero Git tools against the real backend (`get_git_tools_from_toolkit_url` returns `[]` with a warning when `toolkit_config` is absent).

**Interfaces:**
- Produces: the same interfaces described in Tasks 1, 3, 4, 5, 6 above — this task's snippets *are* the corrected, final versions of that earlier code. No new public interface beyond the `GitToolkitConfig` type introduced in Task 1's corrected snippet.

- [x] **Step 1–6: TDD each file back to green against the nested shape**

For each of the six files: updated the test fixtures to use `toolkit_config: { repository_url, branch }`, confirmed RED against the still-flat implementation, then updated the implementation to read/write the nested shape, confirmed GREEN. Order: hook test/impl → DTO mapper test/impl → comparison-normalizer test/impl → form UI test/impl → details-view test/impl.

- [x] **Step 7: Full regression sweep**

PASS — `src/hooks`, `src/store/utils`, `src/pages/assistants` (74 files / 737 tests); `npm run typecheck` clean.

- [x] **Step 8: Commit**

Committed as `EPMCDME-14660: Nest repository_url/branch under toolkit_config to match the backend GitToolkitConfig contract`.

---

### Task 9: Address code-review feedback — avoid redundant array scan in `updateGitToolkitRepositorySettings`

**Files:**
- Modified: `src/hooks/useToolkitSelection.ts` (`updateGitToolkitRepositorySettings`)

**Context:** After Stage 9 handoff, a human reviewer flagged the `find()` + `map()` pair in `updateGitToolkitRepositorySettings` as redundant: "We already found the toolkit. Isn't it better to update and then call `onToolkitsChange(selectedToolkits)`." The original implementation (Task 1, Step 4) traversed `selectedToolkits` twice — once via `.find()` to check existence, then again via `.map()` re-deriving the same match with a duplicate `tk.toolkit === toolkit.toolkit` check to build the replacement array.

**Interfaces:**
- No signature change — `updateGitToolkitRepositorySettings(toolkit: AssistantToolkit, repository_url?: string, branch?: string): void` behaves identically. Only the internal implementation shown in Task 1's Step 4 snippet is superseded by this task.

- [x] **Step 1: Confirm existing tests still cover the behavior**

The `describe('updateGitToolkitRepositorySettings', ...)` suite in `src/hooks/__tests__/useToolkitSelection.test.ts` (3 tests: sets `toolkit_config`, overwrites `branch` to `undefined`, no-ops when the toolkit isn't in `selectedToolkits`) already exercises this function end-to-end via `onToolkitsChange` call assertions. No new test needed — the existing suite is the regression guard for this internal refactor.

- [x] **Step 2: Rewrite the implementation**

```ts
const updateGitToolkitRepositorySettings = useCallback(
  (toolkit: AssistantToolkit, repository_url?: string, branch?: string) => {
    const existingIndex = selectedToolkits.findIndex((tk) => tk.toolkit === toolkit.toolkit)

    if (existingIndex !== -1) {
      const updatedToolkits = [...selectedToolkits]
      updatedToolkits[existingIndex] = {
        ...updatedToolkits[existingIndex],
        toolkit_config: { repository_url, branch },
      }
      onToolkitsChange(updatedToolkits)
    }
  },
  [selectedToolkits, onToolkitsChange]
)
```

`findIndex` replaces `find` so the match only needs to be located once; the replacement array is built by spreading `selectedToolkits` and overwriting the one known slot, instead of mapping the whole array with a second identity check. Still immutable — neither the original array nor the original toolkit object is mutated, so no React/Valtio state hazards.

- [x] **Step 3: Run test to verify it passes**

PASS (34/34 in `useToolkitSelection.test.ts`).

- [x] **Step 4: Type-check**

PASS — no errors in the changed file (scoped `tsc --noEmit`).

- [x] **Step 5: Commit**

Committed as `EPMCDME-14660: Avoid redundant array scan in updateGitToolkitRepositorySettings`.
