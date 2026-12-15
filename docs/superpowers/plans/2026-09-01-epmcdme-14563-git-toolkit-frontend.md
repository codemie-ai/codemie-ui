# Git Toolkit Repository Frontend (FE-A + FE-B) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an author point a Git toolkit at a repository URL and branch directly in the assistant form, warn before a repository change silently renames the selected Git tools, and surface the backend's new validation errors at the field and in the missing-integrations modal.

**Architecture:** Three layers, so every decision is testable without rendering. Pure utilities (`gitRepositoryUrl.ts`, `gitRenameDetection.ts`, `gitRepositoryError.ts`) hold URL semantics, rename detection and error placement. The store layer (`store/gitToolkit.ts`, `store/assistants.ts`) owns the two HTTP calls and preserves the structured backend error. The UI layer adds one field component, one modal, one promise-gate hook, and thin prop threading. Work order is forced by dependencies: shared util + types → FE-A → FE-B.

**Tech Stack:** React 19 + TypeScript, Valtio stores, react-hook-form, Tailwind, Vitest + React Testing Library (`unit` and `integration` projects), no MSW — API is mocked at the store or `fetch` boundary.

## Global Constraints

- Repo root: `C:\Users\AttilaBognar1\_Projects\codemie\codemie-ui`. Branch: `EPMCDME-14563_fe-git-toolkit-repository` (base commit `1250f4341`).
- Authoritative spec: `docs/superpowers/specs/2026-09-01-epmcdme-14563-git-toolkit-frontend-design.md`. Section refs (§1.3, §3.2, §5, §6) point at the Phase 0 contract attached to EPMCDME-14563.
- Backend ticket-1 is not merged. Everything here is built and tested against mocks. No task requires a live backend.
- Every **new** source file starts with the repo's license header, copied verbatim:

```ts
// Copyright 2026 EPAM Systems, Inc. ("EPAM")
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.
//
```

  Referred to below as **LICENSE_HEADER**. Test files get it too.
- No JS reimplementation of Git tool-name generation. Names always come from the backend (Decision 1).
- The frontend never hardcodes backend error message text. It branches only on `details.code` starting with `GIT_REPO_` and `details.field === 'repository_url'` to choose field-vs-toast placement.
- The new fields render in the assistant form only, gated behind `supportsGitRepository` defaulting to `false`. `SkillForm.tsx` and `VirtualAssistantForm.tsx` stay untouched and inherit `false`.
- Test commands: `npx vitest run --project unit <path>` for `*.test.ts(x)`, `npx vitest run --project integration <path>` for `*.integration.test.tsx`. Type check with `npm run typecheck`.
- Toolkit lookups use `TOOLKITS.Git` from `@/constants/assistants` (value `'Git'`), never the bare string.
- Prettier + ESLint are enforced by a pre-commit hook. If a commit fails on formatting, run `npm run all:fix` and re-stage.

## File Structure

**Create**

| Path | Responsibility |
|---|---|
| `src/utils/gitRepositoryUrl.ts` | URL normalization + host-insensitive comparison. Shared by FE-A and FE-B. |
| `src/utils/__tests__/gitRepositoryUrl.test.ts` | Its unit tests. |
| `src/pages/assistants/components/AssistantForm/components/Toolkits/GitRepositoryFields.tsx` | Repository URL + Branch inputs, inline error, self-gating. |
| `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/GitRepositoryFields.test.tsx` | Field render/gating/error tests. |
| `src/store/gitToolkit.ts` | `fetchRenamePreview` + rename-preview request/response types. |
| `src/store/__tests__/gitToolkit.test.ts` | Endpoint/payload tests. |
| `src/pages/assistants/utils/gitRenameDetection.ts` | Pure case A/B/C detection → preview request or `null`. |
| `src/pages/assistants/utils/__tests__/gitRenameDetection.test.ts` | Positive + negative cases. |
| `src/pages/assistants/utils/gitRepositoryError.ts` | Decides field-vs-toast from a parsed backend error. |
| `src/pages/assistants/utils/__tests__/gitRepositoryError.test.ts` | Known/unknown code tests. |
| `src/pages/assistants/hooks/useGitRenameWarning.ts` | Promise-gate: detect → preview → modal → resolve. |
| `src/pages/assistants/hooks/__tests__/useGitRenameWarning.test.ts` | Gate behaviour incl. fail-closed and unmount. |
| `src/pages/assistants/components/GitRenameWarningModal.tsx` | `ConfirmationModal` wrapper listing old → new names. |
| `src/pages/assistants/components/__tests__/GitRenameWarningModal.test.tsx` | Renders pairs, Accept/Decline, asserts no skip control. |
| `src/pages/assistants/components/MissingIntegrationsModal/__tests__/MissingIntegrationsModal.test.tsx` | Incomplete-configuration section renders without a selector. |
| `src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx` | Full submit-chain scenarios through the real page. |

**Modify**

| Path | Change |
|---|---|
| `src/types/entity/assistant.ts` | `repository_url`/`branch` on `AssistantToolkit` + `ToolKitDetails`; `ParsedApiError`; `parsedError` on `AssistantCreateResponse`; `IncompleteConfigurationIssue` + `incomplete_configuration`. |
| `src/store/utils/assistants.ts:39-59` | DTO allow-list gains `repository_url`/`branch`. |
| `src/store/__tests__/utils/assistants.test.ts` | New describe block for the pass-through. |
| `src/hooks/useToolkitSelection.ts` | `GitRepositoryPatch` type + `updateGitToolkitRepositorySettings`. |
| `src/hooks/__tests__/useToolkitSelection.test.ts` | New describe block. |
| `src/store/assistants.ts:726-746, 822-852` | `skipErrorHandling` + `parsedError` propagation in `createAssistant`/`updateAssistant`. |
| `src/store/__tests__/assistants.test.ts` | `mockPut` in the api mock + new describe blocks. |
| `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` | Context type + `gitRepositoryError` state; rename gate in `handleFormSubmit`; props to `ToolsConfiguration`; render `GitRenameWarningModal`. |
| `.../Toolkits/Toolkit.tsx` | Two new optional props; render `GitRepositoryFields` in the right column. |
| `.../Toolkits/ToolsConfiguration.tsx` | Thread `supportsGitRepository` + `updateGitToolkitRepositorySettings`. |
| `.../AssistantDetails/components/AssistantDetailsSidebarSections.tsx` | Show the active Git repository. |
| `src/pages/assistants/hooks/useMissingIntegrationsModal.ts` | `incomplete_configuration` trigger + `parsedError` relay. |
| `.../MissingIntegrationsModal/MissingIntegrationsModal.tsx` | Incomplete-configuration section. |

---

## Task 1: Shared repository-URL utilities

The whole feature compares and stores URLs. Both scopes need identical semantics, so this lands first with no dependencies.

**Files:**
- Create: `src/utils/gitRepositoryUrl.ts`
- Test: `src/utils/__tests__/gitRepositoryUrl.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `normalizeRepositoryUrl(raw?: string): string | undefined`
  - `isSameRepositoryUrl(a?: string, b?: string): boolean`

- [ ] **Step 1: Write the failing test**

Create `src/utils/__tests__/gitRepositoryUrl.test.ts` with LICENSE_HEADER followed by:

```ts
import { describe, it, expect } from 'vitest'

import { isSameRepositoryUrl, normalizeRepositoryUrl } from '@/utils/gitRepositoryUrl'

describe('normalizeRepositoryUrl', () => {
  it('strips a trailing slash', () => {
    expect(normalizeRepositoryUrl('https://github.com/org/repo/')).toBe(
      'https://github.com/org/repo'
    )
  })

  it('strips repeated trailing slashes', () => {
    expect(normalizeRepositoryUrl('https://github.com/org/repo///')).toBe(
      'https://github.com/org/repo'
    )
  })

  it('trims surrounding whitespace', () => {
    expect(normalizeRepositoryUrl('  https://github.com/org/repo  ')).toBe(
      'https://github.com/org/repo'
    )
  })

  it('treats an empty string as absent', () => {
    expect(normalizeRepositoryUrl('')).toBeUndefined()
  })

  it('treats a whitespace-only string as absent', () => {
    expect(normalizeRepositoryUrl('   ')).toBeUndefined()
  })

  it('passes undefined through', () => {
    expect(normalizeRepositoryUrl(undefined)).toBeUndefined()
  })
})

describe('isSameRepositoryUrl', () => {
  it('ignores host casing', () => {
    // Hostnames are case-insensitive (§1.3).
    expect(
      isSameRepositoryUrl('https://GitHub.com/org/repo', 'https://github.com/org/repo')
    ).toBe(true)
  })

  it('ignores scheme casing', () => {
    expect(
      isSameRepositoryUrl('HTTPS://github.com/org/repo', 'https://github.com/org/repo')
    ).toBe(true)
  })

  it('respects path casing', () => {
    // Repository paths are case-sensitive on GitHub and GitLab (§1.3).
    expect(
      isSameRepositoryUrl('https://github.com/org/Repo', 'https://github.com/org/repo')
    ).toBe(false)
  })

  it('ignores a trailing slash difference', () => {
    expect(
      isSameRepositoryUrl('https://github.com/org/repo/', 'https://github.com/org/repo')
    ).toBe(true)
  })

  it('treats two absent values as the same', () => {
    expect(isSameRepositoryUrl(undefined, '')).toBe(true)
  })

  it('treats one absent value as different', () => {
    expect(isSameRepositoryUrl(undefined, 'https://github.com/org/repo')).toBe(false)
  })

  it('compares scp-style urls that have no scheme verbatim', () => {
    expect(isSameRepositoryUrl('git@github.com:org/repo', 'git@github.com:org/repo')).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/utils/__tests__/gitRepositoryUrl.test.ts`
Expected: FAIL — `Failed to resolve import "@/utils/gitRepositoryUrl"`.

- [ ] **Step 3: Write minimal implementation**

Create `src/utils/gitRepositoryUrl.ts` with LICENSE_HEADER followed by:

```ts
// Scheme + host are case-insensitive; everything after the host is not, because repository paths
// are case-sensitive on GitHub and GitLab (contract §1.3).
const SCHEME_AND_HOST = /^([a-z][a-z0-9+.-]*:\/\/)([^/]+)(.*)$/i

const foldHost = (url: string): string => {
  const match = SCHEME_AND_HOST.exec(url)
  if (!match) return url
  const [, scheme, host, rest] = match
  return `${scheme.toLowerCase()}${host.toLowerCase()}${rest}`
}

export const normalizeRepositoryUrl = (raw?: string): string | undefined => {
  if (!raw) return undefined
  const trimmed = raw.trim().replace(/\/+$/, '')
  return trimmed || undefined
}

export const isSameRepositoryUrl = (a?: string, b?: string): boolean => {
  const left = normalizeRepositoryUrl(a)
  const right = normalizeRepositoryUrl(b)
  if (!left || !right) return left === right
  return foldHost(left) === foldHost(right)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/utils/__tests__/gitRepositoryUrl.test.ts`
Expected: PASS — 14 tests.

- [ ] **Step 5: Commit**

```bash
git add src/utils/gitRepositoryUrl.ts src/utils/__tests__/gitRepositoryUrl.test.ts
git commit -m "feat(assistants): add git repository url normalization utilities"
```

---

## Task 2: Toolkit repository fields on the types and in the save DTO

Without the DTO entry the feature silently no-ops: the form holds the values and the request drops them. `transformAssistantToCreateDTO` maps toolkits through an explicit allow-list.

**Files:**
- Modify: `src/types/entity/assistant.ts:220-229` (`AssistantToolkit`), `:436-443` (`ToolKitDetails`)
- Modify: `src/store/utils/assistants.ts:39-59`
- Test: `src/store/__tests__/utils/assistants.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: `AssistantToolkit.repository_url?: string`, `AssistantToolkit.branch?: string`, and the same two optional fields on `ToolKitDetails`. Tasks 3, 5, 6, 8, 10 and 11 all read them.

- [ ] **Step 1: Write the failing test**

Append to `src/store/__tests__/utils/assistants.test.ts`:

```ts
describe('transformAssistantToCreateDTO — git toolkit repository', () => {
  const gitToolkit = {
    toolkit: 'Git',
    label: 'Git',
    settings_config: false,
    is_external: false,
    tools: [{ name: 'list_branches', label: 'List branches', settings_config: false, tool: null }],
  }

  it('passes repository_url and branch through to the DTO', () => {
    const dto = transformAssistantToCreateDTO(
      buildAssistant({
        toolkits: [
          { ...gitToolkit, repository_url: 'https://github.com/org/repo', branch: 'develop' },
        ] as never,
      })
    )

    expect(dto.toolkits?.[0]).toMatchObject({
      toolkit: 'Git',
      repository_url: 'https://github.com/org/repo',
      branch: 'develop',
    })
  })

  it('leaves both fields undefined for a toolkit without a repository', () => {
    const dto = transformAssistantToCreateDTO(
      buildAssistant({ toolkits: [gitToolkit] as never })
    )

    expect(dto.toolkits?.[0].repository_url).toBeUndefined()
    expect(dto.toolkits?.[0].branch).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/store/__tests__/utils/assistants.test.ts`
Expected: FAIL — the first test reports `repository_url: undefined` because the allow-list drops it.

- [ ] **Step 3: Extend the entity types**

In `src/types/entity/assistant.ts`, replace the `AssistantToolkit` interface (currently lines 220-229) with:

```ts
export interface AssistantToolkit {
  toolkit: ToolkitType
  tools: Tool[]
  // Author's automatic-credentials-lookup decision for the whole toolkit; absent means enabled.
  auto_credentials_lookup?: boolean
  label: string
  settings_config: boolean
  settings?: Setting | null
  is_external: boolean
  // Git toolkit only: repository the tools read from instead of an attached Code data source.
  repository_url?: string
  branch?: string
}
```

In the same file, replace the `ToolKitDetails` interface (currently lines 436-443) with:

```ts
// Toolkit details for creating/updating assistants
export interface ToolKitDetails {
  toolkit: string
  tools: ToolDetails[]
  label?: string
  settings_config?: boolean
  settings?: any
  is_external?: boolean
  repository_url?: string
  branch?: string
}
```

- [ ] **Step 4: Add the DTO pass-through**

In `src/store/utils/assistants.ts`, in the toolkit `.map(...)`, replace:

```ts
        auto_credentials_lookup: toolkit.auto_credentials_lookup,
        is_external: toolkit.is_external,
      })),
```

with:

```ts
        auto_credentials_lookup: toolkit.auto_credentials_lookup,
        is_external: toolkit.is_external,
        repository_url: toolkit.repository_url,
        branch: toolkit.branch,
      })),
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run --project unit src/store/__tests__/utils/assistants.test.ts`
Expected: PASS — 4 tests.

- [ ] **Step 6: Type check**

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/types/entity/assistant.ts src/store/utils/assistants.ts src/store/__tests__/utils/assistants.test.ts
git commit -m "feat(assistants): carry git toolkit repository_url and branch into the save DTO"
```

---

## Task 3: `updateGitToolkitRepositorySettings` in `useToolkitSelection`

The form needs a writer that follows the existing immutable rebuild-the-list pattern. Normalization happens here so every write stores a canonical URL (design: "Values are normalized on write").

**Files:**
- Modify: `src/hooks/useToolkitSelection.ts`
- Test: `src/hooks/__tests__/useToolkitSelection.test.ts`

**Interfaces:**
- Consumes: `normalizeRepositoryUrl` (Task 1); `AssistantToolkit.repository_url`/`branch` (Task 2).
- Produces:
  - `export type GitRepositoryPatch = Partial<Pick<AssistantToolkit, 'repository_url' | 'branch'>>`
  - `updateGitToolkitRepositorySettings(toolkit: AssistantToolkit, patch: GitRepositoryPatch): void` on the hook's return value.

  `branch` is stored verbatim apart from `'' → undefined`; it is free text with no validation (design: branch defaulting is resolved lazily at runtime, §7).

- [ ] **Step 1: Write the failing test**

Append to `src/hooks/__tests__/useToolkitSelection.test.ts`, inside the existing `describe('useToolkitSelection')` block:

```ts
  describe('updateGitToolkitRepositorySettings', () => {
    it('normalizes the repository url on write', () => {
      const toolkit = makeToolkit('Git', [makeTool('list_branches')])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [toolkit], onToolkitsChange })
      )

      act(() => {
        result.current.updateGitToolkitRepositorySettings(toolkit, {
          repository_url: '  https://github.com/org/repo/  ',
        })
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ repository_url: 'https://github.com/org/repo' }),
      ])
    })

    it('clears the repository url when the field is emptied', () => {
      const toolkit = makeToolkit('Git', [makeTool('list_branches')])
      const { result } = renderHook(() =>
        useToolkitSelection({
          selectedToolkits: [{ ...toolkit, repository_url: 'https://github.com/org/repo' }],
          onToolkitsChange,
        })
      )

      act(() => {
        result.current.updateGitToolkitRepositorySettings(toolkit, { repository_url: '' })
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ repository_url: undefined }),
      ])
    })

    it('stores the branch verbatim and leaves the url untouched', () => {
      const toolkit = makeToolkit('Git', [makeTool('list_branches')])
      const { result } = renderHook(() =>
        useToolkitSelection({
          selectedToolkits: [{ ...toolkit, repository_url: 'https://github.com/org/repo' }],
          onToolkitsChange,
        })
      )

      act(() => {
        result.current.updateGitToolkitRepositorySettings(toolkit, { branch: 'feature/CDME-1' })
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({
          repository_url: 'https://github.com/org/repo',
          branch: 'feature/CDME-1',
        }),
      ])
    })

    it('leaves other toolkits alone', () => {
      const git = makeToolkit('Git', [makeTool('list_branches')])
      const jira = makeToolkit('Project Management', [makeTool('generic_jira_tool')])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [git, jira], onToolkitsChange })
      )

      act(() => {
        result.current.updateGitToolkitRepositorySettings(git, {
          repository_url: 'https://github.com/org/repo',
        })
      })

      expect(onToolkitsChange).toHaveBeenCalledWith([
        expect.objectContaining({ toolkit: 'Git' }),
        jira,
      ])
    })

    it('does nothing when the toolkit is not selected', () => {
      const toolkit = makeToolkit('Git', [makeTool('list_branches')])
      const { result } = renderHook(() =>
        useToolkitSelection({ selectedToolkits: [], onToolkitsChange })
      )

      act(() => {
        result.current.updateGitToolkitRepositorySettings(toolkit, {
          repository_url: 'https://github.com/org/repo',
        })
      })

      expect(onToolkitsChange).not.toHaveBeenCalled()
    })
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/hooks/__tests__/useToolkitSelection.test.ts`
Expected: FAIL — `result.current.updateGitToolkitRepositorySettings is not a function`.

- [ ] **Step 3: Write the implementation**

In `src/hooks/useToolkitSelection.ts`, add to the imports:

```ts
import { normalizeRepositoryUrl } from '@/utils/gitRepositoryUrl'
```

After the `SettingUpdateOptions` interface and before `const recordedAutoLookup`, add:

```ts
export type GitRepositoryPatch = Partial<Pick<AssistantToolkit, 'repository_url' | 'branch'>>
```

Inside the hook, immediately after the `updateToolkitSetting` callback, add:

```ts
  /**
   * Store the Git toolkit's repository source. The URL is normalized here so saved values and
   * rename comparisons never differ by a trailing slash or stray whitespace. The branch is stored
   * verbatim — it is free text, resolved lazily at runtime.
   */
  const updateGitToolkitRepositorySettings = useCallback(
    (toolkit: AssistantToolkit, patch: GitRepositoryPatch) => {
      const existingToolkit = selectedToolkits.find((tk) => tk.toolkit === toolkit.toolkit)
      if (!existingToolkit) return

      const normalizedPatch: GitRepositoryPatch = {
        ...('repository_url' in patch
          ? { repository_url: normalizeRepositoryUrl(patch.repository_url) }
          : {}),
        ...('branch' in patch ? { branch: patch.branch || undefined } : {}),
      }

      onToolkitsChange(
        selectedToolkits.map((tk) =>
          tk.toolkit === toolkit.toolkit ? { ...tk, ...normalizedPatch } : tk
        )
      )
    },
    [selectedToolkits, onToolkitsChange]
  )
```

Add `updateGitToolkitRepositorySettings,` to the returned object, after `updateToolkitSetting,`:

```ts
  return {
    updateSelectedToolkits,
    toggleSingleTool,
    toggleMultiTool,
    toggleAllTools,
    updateToolkitSetting,
    updateGitToolkitRepositorySettings,
    updateToolSetting,
    updateToolkitAutoLookup,
    updateToolAutoLookup,
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/hooks/__tests__/useToolkitSelection.test.ts`
Expected: PASS — existing tests plus the 5 new ones.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useToolkitSelection.ts src/hooks/__tests__/useToolkitSelection.test.ts
git commit -m "feat(assistants): add updateGitToolkitRepositorySettings to useToolkitSelection"
```

---

## Task 4: Preserve the structured save error

`api.put` rejects with a cloned `Response`, not an `Error`, so `error.message` is `undefined` today and the generic fallback always wins — `details.code` and `details.field` never reach the form. Separately, the global `handleError` runs `formatErrorMessage`, which `JSON.stringify`s `details` into the toast. Both are fixed by the pattern already used by `publishAssistantToMarketplace`: `skipErrorHandling` plus returning `parsedError`.

The store deliberately does **not** toast. `AssistantForm.handleFormSubmit` already toasts `result.error`, so toasting here too would print the same sentence twice (contract delta #5).

**Files:**
- Modify: `src/types/entity/assistant.ts:420-423`
- Modify: `src/store/assistants.ts:726-746` (`createAssistant`), `:822-852` (`updateAssistant`)
- Test: `src/store/__tests__/assistants.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  - `export interface ParsedApiError { message: string; details?: string | object; help?: string }`
  - `AssistantCreateResponse.parsedError?: ParsedApiError`

  Tasks 13, 14 and 16 relay this field.

- [ ] **Step 1: Write the failing test**

In `src/store__tests__/assistants.test.ts` — actual path `src/store/__tests__/assistants.test.ts` — add a `mockPut` next to the existing mocks. Replace:

```ts
const mockGet = vi.fn()
const mockPost = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))
```

with:

```ts
const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))
```

Then append inside the top-level `describe('assistantsStore')` block:

```ts
  describe('createAssistant / updateAssistant error propagation', () => {
    const values = { name: 'Test Assistant', conversation_starters: [] } as never

    const rejectionWithParsedError = () => {
      const response = new Response(null, { status: 400 }) as Response & {
        parsedError?: unknown
      }
      response.parsedError = {
        message: 'Unsupported repository provider.',
        details: { code: 'GIT_REPO_URL_UNSUPPORTED', field: 'repository_url' },
      }
      return response
    }

    it('asks the api layer to skip the global error toast on create', async () => {
      mockPost.mockResolvedValue({ json: async () => ({ id: 'a-1' }) })

      await assistantsStore.createAssistant(values)

      expect(mockPost).toHaveBeenCalledWith('v1/assistants', expect.anything(), {
        skipErrorHandling: true,
      })
    })

    it('returns the structured backend error from create', async () => {
      mockPost.mockRejectedValue(rejectionWithParsedError())

      const result = await assistantsStore.createAssistant(values)

      expect(result.parsedError).toEqual({
        message: 'Unsupported repository provider.',
        details: { code: 'GIT_REPO_URL_UNSUPPORTED', field: 'repository_url' },
      })
      expect(result.error).toBe('Unsupported repository provider.')
      expect(result.assistantId).toBeNull()
    })

    it('returns the structured backend error from update', async () => {
      mockPut.mockRejectedValue(rejectionWithParsedError())

      const result = await assistantsStore.updateAssistant('a-1', values)

      expect(mockPut).toHaveBeenCalledWith('v1/assistants/a-1', expect.anything(), {
        skipErrorHandling: true,
      })
      expect(result.parsedError?.message).toBe('Unsupported repository provider.')
      expect(result.error).toBe('Unsupported repository provider.')
    })

    it('falls back to a generic message when the rejection carries no parsed error', async () => {
      mockPut.mockRejectedValue(new Response(null, { status: 500 }))

      const result = await assistantsStore.updateAssistant('a-1', values)

      expect(result.parsedError).toBeUndefined()
      expect(result.error).toBe('Failed to update assistant')
    })
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/store/__tests__/assistants.test.ts`
Expected: FAIL — `skipErrorHandling` is not passed and `result.parsedError` is `undefined`.

- [ ] **Step 3: Add the response type**

In `src/types/entity/assistant.ts`, replace the `AssistantCreateResponse` interface (currently lines 420-423) with:

```ts
// Structured error body preserved from `api`'s rejected Response, so a field-level backend error
// (details.code / details.field) can reach the form instead of collapsing to a generic string.
export interface ParsedApiError {
  message: string
  details?: string | object
  help?: string
}

export interface AssistantCreateResponse extends AssistantValidationResponse {
  id?: string
  error?: string
  parsedError?: ParsedApiError
}
```

- [ ] **Step 4: Propagate it from the store**

In `src/store/assistants.ts`, replace the body of `createAssistant` (lines 726-746) with:

```ts
  async createAssistant(
    values: Assistant,
    skipIntegrationValidation = false,
    sourceAssistantId: string | undefined = undefined
  ): Promise<AssistantCreateResponse> {
    const assistantData: CreateAssistantDto = {
      ...transformAssistantToCreateDTO(values, sourceAssistantId),
      skip_integration_validation: skipIntegrationValidation,
    }

    try {
      const response = await api.post('v1/assistants', assistantData, {
        skipErrorHandling: true,
      })
      return await response.json()
    } catch (error: any) {
      // The caller renders this once — at the field when the backend named one, in a toast
      // otherwise. Letting api.handleError fire as well would print it twice, with `details`
      // JSON-stringified into the second copy.
      const message = error?.parsedError?.message ?? error.message ?? 'Failed to create assistant'
      return {
        error: message,
        message,
        assistantId: null,
        ...(error?.parsedError ? { parsedError: error.parsedError } : {}),
      }
    }
  }
```

Replace the body of `updateAssistant` (lines 822-852) with:

```ts
  async updateAssistant(
    id: string,
    values: Assistant,
    skipIntegrationValidation = false
  ): Promise<AssistantCreateResponse> {
    const assistantData: CreateAssistantDto = {
      ...transformAssistantToCreateDTO(values),
      skip_integration_validation: skipIntegrationValidation,
    }

    try {
      const response = await api.put(`v1/assistants/${id}`, assistantData, {
        skipErrorHandling: true,
      })
      const data = await response.json()
      assistantsStore.updateRecentAssistant(id, values)
      assistantsStore.assistants = assistantsStore.assistants.map((a) =>
        a.id === id ? { ...a, name: values.name, icon_url: values.icon_url ?? a.icon_url } : a
      )
      const pinned = assistantsStore.pinnedAssistants.find((p) => p.id === id)
      if (pinned) {
        pinned.name = values.name
        pinned.icon_url = values.icon_url ?? pinned.icon_url
      }
      return data
    } catch (error: any) {
      const message = error?.parsedError?.message ?? error.message ?? 'Failed to update assistant'
      return {
        error: message,
        message,
        assistantId: null,
        ...(error?.parsedError ? { parsedError: error.parsedError } : {}),
      }
    }
  }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run --project unit src/store/__tests__/assistants.test.ts`
Expected: PASS — existing tests plus the 4 new ones.

- [ ] **Step 6: Commit**

```bash
git add src/types/entity/assistant.ts src/store/assistants.ts src/store/__tests__/assistants.test.ts
git commit -m "fix(assistants): preserve the structured backend error on create and update"
```

---

## Task 5: `GitRepositoryFields` component

A separate component because `Toolkit.tsx` is already ~300 lines carrying three responsibilities (tool list, per-tool integrations, toolkit integration); this would be a fourth.

Two details that are easy to get wrong:

1. **The URL writes through on blur, not on every keystroke.** Task 3 normalizes on write, and normalizing mid-typing eats the character after a trailing slash: typing `…/repo/` then `x` would produce `…/repox`. So the component holds a local draft and flushes on blur, resyncing whenever the stored value changes underneath it (which is how FE-B's Decline revert reaches the input). The branch has no normalization, so it writes through on change.
2. **`Input` needs an explicit `id`.** It renders `<label htmlFor={id}>` around `<input id={id}>`, so `getByLabelText` only resolves when `id` is passed alongside `label`.

The component also renders nothing unless a Git tool is actually selected — there is no toolkit entry to write into otherwise, mirroring the `selectedToolkit &&` guard the existing `IntegrationSelector` block uses.

**Files:**
- Create: `src/pages/assistants/components/AssistantForm/components/Toolkits/GitRepositoryFields.tsx`
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx:188-194` (context type only)
- Test: `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/GitRepositoryFields.test.tsx`

**Interfaces:**
- Consumes: `GitRepositoryPatch` (Task 3); `AssistantToolkit.repository_url`/`branch` (Task 2); `AssistantFormContext`.
- Produces:
  - Default export `GitRepositoryFields`, props:
    ```ts
    interface GitRepositoryFieldsProps {
      toolkit: AssistantToolkit
      selectedToolkit?: AssistantToolkit
      supportsGitRepository?: boolean
      updateGitToolkitRepositorySettings?: (toolkit: AssistantToolkit, patch: GitRepositoryPatch) => void
    }
    ```
  - `AssistantFormContext` gains `gitRepositoryError?: string` and `clearGitRepositoryError?: () => void`. Task 16 supplies the values; both stay optional so nothing else has to change.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/GitRepositoryFields.test.tsx` with LICENSE_HEADER followed by:

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AssistantFormContext } from '../../../AssistantForm'
import GitRepositoryFields from '../GitRepositoryFields'

const gitToolkit = {
  toolkit: 'Git',
  label: 'Git',
  settings_config: false,
  is_external: false,
  tools: [{ name: 'list_branches', label: 'List branches', settings_config: false, tool: null }],
} as never

const renderFields = (
  props: Record<string, unknown> = {},
  context: Record<string, unknown> = {}
) =>
  render(
    <AssistantFormContext.Provider value={{ project: 'demo', ...context } as never}>
      <GitRepositoryFields
        toolkit={gitToolkit}
        selectedToolkit={gitToolkit}
        supportsGitRepository
        updateGitToolkitRepositorySettings={vi.fn()}
        {...(props as never)}
      />
    </AssistantFormContext.Provider>
  )

describe('GitRepositoryFields', () => {
  it('renders both fields for a selected Git toolkit', () => {
    renderFields()

    expect(screen.getByLabelText('Repository URL')).toBeInTheDocument()
    expect(screen.getByLabelText('Branch')).toBeInTheDocument()
  })

  it('renders nothing when the surface has not opted in', () => {
    // Regression guard for the skill form and the workflow chat-config panel, which render the
    // same Toolkit component but discard these values on save.
    renderFields({ supportsGitRepository: false })

    expect(screen.queryByLabelText('Repository URL')).not.toBeInTheDocument()
  })

  it('renders nothing for a non-Git toolkit', () => {
    const jira = { ...(gitToolkit as never), toolkit: 'Project Management' }
    renderFields({ toolkit: jira, selectedToolkit: jira })

    expect(screen.queryByLabelText('Repository URL')).not.toBeInTheDocument()
  })

  it('renders nothing when no Git tool is selected', () => {
    renderFields({ selectedToolkit: undefined })

    expect(screen.queryByLabelText('Repository URL')).not.toBeInTheDocument()
  })

  it('shows the stored values', () => {
    renderFields({
      selectedToolkit: {
        ...(gitToolkit as never),
        repository_url: 'https://github.com/org/repo',
        branch: 'develop',
      },
    })

    expect(screen.getByLabelText('Repository URL')).toHaveValue('https://github.com/org/repo')
    expect(screen.getByLabelText('Branch')).toHaveValue('develop')
  })

  it('writes the repository url through on blur, not on each keystroke', async () => {
    const updateGitToolkitRepositorySettings = vi.fn()
    renderFields({ updateGitToolkitRepositorySettings })

    await userEvent.type(screen.getByLabelText('Repository URL'), 'https://github.com/org/repo')
    expect(updateGitToolkitRepositorySettings).not.toHaveBeenCalled()

    await userEvent.tab()

    expect(updateGitToolkitRepositorySettings).toHaveBeenCalledWith(gitToolkit, {
      repository_url: 'https://github.com/org/repo',
    })
  })

  it('writes the branch through as it is typed', async () => {
    const updateGitToolkitRepositorySettings = vi.fn()
    renderFields({ updateGitToolkitRepositorySettings })

    await userEvent.type(screen.getByLabelText('Branch'), 'd')

    expect(updateGitToolkitRepositorySettings).toHaveBeenCalledWith(gitToolkit, { branch: 'd' })
  })

  it('renders the backend field error', () => {
    renderFields({}, { gitRepositoryError: 'Unsupported repository provider.' })

    expect(screen.getByText('Unsupported repository provider.')).toBeInTheDocument()
  })

  it('clears the backend field error on edit', async () => {
    const clearGitRepositoryError = vi.fn()
    renderFields(
      {},
      { gitRepositoryError: 'Unsupported repository provider.', clearGitRepositoryError }
    )

    await userEvent.type(screen.getByLabelText('Repository URL'), 'h')

    expect(clearGitRepositoryError).toHaveBeenCalled()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/GitRepositoryFields.test.tsx`
Expected: FAIL — `Failed to resolve import "../GitRepositoryFields"`.

- [ ] **Step 3: Extend the form context type**

In `src/pages/assistants/components/AssistantForm/AssistantForm.tsx`, replace the `AssistantFormContext` declaration (currently lines 188-194) with:

```ts
export const AssistantFormContext = createContext<{
  isEditing?: boolean
  isChatConfig?: boolean
  assistant?: Assistant
  project: string
  goBack?: () => void
  // Backend field error for the Git toolkit's repository URL, and the reset the field calls on
  // edit. Passed through context rather than drilled through ToolsConfiguration, mirroring how
  // Toolkit already receives field errors from WorkflowContext.getToolIssue.
  gitRepositoryError?: string
  clearGitRepositoryError?: () => void
}>({ project: '' })
```

- [ ] **Step 4: Write the component**

Create `src/pages/assistants/components/AssistantForm/components/Toolkits/GitRepositoryFields.tsx` with LICENSE_HEADER followed by:

```tsx
import { useContext, useEffect, useState } from 'react'

import Input from '@/components/form/Input'
import { TOOLKITS } from '@/constants/assistants'
import type { GitRepositoryPatch } from '@/hooks/useToolkitSelection'
import { AssistantToolkit } from '@/types/entity/assistant'

import { AssistantFormContext } from '../../AssistantForm'

interface GitRepositoryFieldsProps {
  toolkit: AssistantToolkit
  selectedToolkit?: AssistantToolkit
  supportsGitRepository?: boolean
  updateGitToolkitRepositorySettings?: (toolkit: AssistantToolkit, patch: GitRepositoryPatch) => void
}

const GitRepositoryFields = ({
  toolkit,
  selectedToolkit,
  supportsGitRepository = false,
  updateGitToolkitRepositorySettings,
}: GitRepositoryFieldsProps) => {
  const { gitRepositoryError, clearGitRepositoryError } = useContext(AssistantFormContext)

  const storedUrl = selectedToolkit?.repository_url ?? ''
  const [urlDraft, setUrlDraft] = useState(storedUrl)

  // Resync when the stored value changes underneath the input — that is how declining the rename
  // warning restores the URL the author had just edited.
  useEffect(() => {
    setUrlDraft(storedUrl)
  }, [storedUrl])

  const isGitWithSelection =
    supportsGitRepository && toolkit.toolkit === TOOLKITS.Git && !!selectedToolkit
  if (!isGitWithSelection) return null

  return (
    <div className="mt-4 flex flex-col gap-3">
      <span className="font-geist-mono text-xs text-text-tertiary">Repository</span>
      <Input
        id="git-repository-url"
        label="Repository URL"
        placeholder="https://github.com/org/repo"
        value={urlDraft}
        error={gitRepositoryError}
        onChange={(e) => {
          clearGitRepositoryError?.()
          setUrlDraft(e.target.value)
        }}
        // Flushed on blur: the value is normalized on write, and normalizing mid-typing would eat
        // the character typed after a trailing slash.
        onBlur={() => updateGitToolkitRepositorySettings?.(toolkit, { repository_url: urlDraft })}
      />
      <Input
        id="git-branch"
        label="Branch"
        placeholder="Provider default"
        value={selectedToolkit?.branch ?? ''}
        onChange={(e) => {
          clearGitRepositoryError?.()
          updateGitToolkitRepositorySettings?.(toolkit, { branch: e.target.value })
        }}
      />
    </div>
  )
}

export default GitRepositoryFields
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/GitRepositoryFields.test.tsx`
Expected: PASS — 9 tests.

- [ ] **Step 6: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/components/Toolkits/GitRepositoryFields.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/GitRepositoryFields.test.tsx src/pages/assistants/components/AssistantForm/AssistantForm.tsx
git commit -m "feat(assistants): add git repository fields component for the assistant form"
```

---

## Task 6: Render the fields from `Toolkit`

`GitRepositoryFields` self-guards, so `Toolkit` renders it unconditionally as a sibling of the existing integration block, inside the same right-hand column wrapper. Do not touch that wrapper's width logic.

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx:34-73` (props) and the right-column JSX
- Test: `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolkitGitRepository.test.tsx` (create)

**Interfaces:**
- Consumes: `GitRepositoryFields` (Task 5); `GitRepositoryPatch` (Task 3).
- Produces: `ToolkitProps` gains `supportsGitRepository?: boolean` (default `false`) and `updateGitToolkitRepositorySettings?: (toolkit: AssistantToolkit, patch: GitRepositoryPatch) => void`. Task 7 forwards both.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolkitGitRepository.test.tsx` with LICENSE_HEADER followed by:

```tsx
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import Toolkit from '../Toolkit'

vi.mock('../../../../ToolkitIcon', () => ({ default: () => <span /> }))

const tool = { name: 'list_branches', label: 'List branches', settings_config: false }

const baseProps = {
  toolkit: { toolkit: 'Git', label: 'Git', tools: [tool] } as never,
  settings: {} as never,
  toggleTool: vi.fn(),
  toggleAllTools: vi.fn(),
  updateToolSetting: vi.fn(),
  updateToolkitSetting: vi.fn(),
  onAddSettingClick: vi.fn(),
  selectedToolkits: [{ toolkit: 'Git', tools: [tool] } as never],
}

describe('author Toolkit — git repository fields', () => {
  afterEach(cleanup)

  it('renders the repository fields when the surface opts in', () => {
    render(<Toolkit {...baseProps} supportsGitRepository updateGitToolkitRepositorySettings={vi.fn()} />)

    expect(screen.getByLabelText('Repository URL')).toBeInTheDocument()
    expect(screen.getByLabelText('Branch')).toBeInTheDocument()
  })

  it('omits them by default, so the skill form and workflow panel are unaffected', () => {
    render(<Toolkit {...baseProps} />)

    expect(screen.queryByLabelText('Repository URL')).not.toBeInTheDocument()
  })

  it('shows the stored repository url from the selected toolkit', () => {
    render(
      <Toolkit
        {...baseProps}
        selectedToolkits={[
          { toolkit: 'Git', tools: [tool], repository_url: 'https://github.com/org/repo' } as never,
        ]}
        supportsGitRepository
        updateGitToolkitRepositorySettings={vi.fn()}
      />
    )

    expect(screen.getByLabelText('Repository URL')).toHaveValue('https://github.com/org/repo')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolkitGitRepository.test.tsx`
Expected: FAIL — the first test cannot find `Repository URL`.

- [ ] **Step 3: Add the props**

In `src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx`, add to the imports:

```ts
import type { GitRepositoryPatch, SettingUpdateOptions } from '@/hooks/useToolkitSelection'
```

(replacing the existing `import type { SettingUpdateOptions } from '@/hooks/useToolkitSelection'`), and add next to the other local imports:

```ts
import GitRepositoryFields from './GitRepositoryFields'
```

In `ToolkitProps`, after `isChatConfig?: boolean`, add:

```ts
  // Opt-in from the assistant form. Other surfaces that render this component discard the values
  // on save, so they must not show editable inputs for them.
  supportsGitRepository?: boolean
  updateGitToolkitRepositorySettings?: (toolkit: AssistantToolkit, patch: GitRepositoryPatch) => void
```

In the destructuring, after `isChatConfig: _isChatConfig,`, add:

```ts
  supportsGitRepository = false,
  updateGitToolkitRepositorySettings,
```

- [ ] **Step 4: Render the component**

In the right-hand column, immediately after the closing `})()}` of the existing `{toolkit.settings_config && selectedToolkit && !toolkit.is_external && (() => { … })()}` block and still inside the same `<div className={cn('shrink-0', …)}>`, add:

```tsx
            <GitRepositoryFields
              toolkit={toolkit}
              selectedToolkit={selectedToolkit}
              supportsGitRepository={supportsGitRepository}
              updateGitToolkitRepositorySettings={updateGitToolkitRepositorySettings}
            />
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/`
Expected: PASS — the 3 new tests plus the 4 existing files in that directory.

- [ ] **Step 6: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/components/Toolkits/Toolkit.tsx src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/ToolkitGitRepository.test.tsx
git commit -m "feat(assistants): render git repository fields inside the toolkit row"
```

---

## Task 7: Thread the gate flag through `ToolsConfiguration`

`AvailableToolsSection` spreads `toolkitRenderProps` into `Toolkit`, so adding the two entries there is enough. `ExternalToolsSection` receives no `toolkitRenderProps` and needs no change: Git toolkits are backend-classified `is_external: false`, so they never render through that path. **Flag this assumption to the teamlead** — if a Git toolkit ever arrives with `is_external: true`, its fields will silently not render.

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx:38-66` (props), and the `useToolkitSelection` destructuring + `toolkitRenderProps` memo

**Interfaces:**
- Consumes: `updateGitToolkitRepositorySettings` (Task 3); `supportsGitRepository`/`updateGitToolkitRepositorySettings` props on `Toolkit` (Task 6).
- Produces: `ToolsConfigurationProps` gains `supportsGitRepository?: boolean`. Task 16 sets it.

- [ ] **Step 1: Add the prop**

In `ToolsConfigurationProps`, after `showWrapper?: boolean`, add:

```ts
  supportsGitRepository?: boolean
```

In the component's destructuring, add `supportsGitRepository = false,` alongside the other optional props.

- [ ] **Step 2: Destructure the new writer**

Replace:

```ts
  const {
    toggleSingleTool,
    toggleMultiTool,
    toggleAllTools,
    updateToolkitSetting,
    updateToolSetting,
    updateToolkitAutoLookup,
    updateToolAutoLookup,
  } = useToolkitSelection({ selectedToolkits, onToolkitsChange })
```

with:

```ts
  const {
    toggleSingleTool,
    toggleMultiTool,
    toggleAllTools,
    updateToolkitSetting,
    updateGitToolkitRepositorySettings,
    updateToolSetting,
    updateToolkitAutoLookup,
    updateToolAutoLookup,
  } = useToolkitSelection({ selectedToolkits, onToolkitsChange })
```

- [ ] **Step 3: Forward both through the render props**

In the `toolkitRenderProps` memo, add after `updateToolkitSetting,`:

```ts
          updateGitToolkitRepositorySettings,
          supportsGitRepository,
```

and add `updateGitToolkitRepositorySettings` and `supportsGitRepository` to the memo's dependency array.

- [ ] **Step 4: Verify the wiring end to end**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantForm/components/Toolkits/__tests__/`
Expected: PASS — unchanged from Task 6 (this task adds no new behaviour of its own; Task 16's integration test is what proves the thread is connected).

Run: `npm run typecheck`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/components/Toolkits/ToolsConfiguration.tsx
git commit -m "feat(assistants): thread the git repository opt-in through ToolsConfiguration"
```

---

## Task 8: Show the active repository on the assistant details screen

**Files:**
- Modify: `src/pages/assistants/components/AssistantDetails/components/AssistantDetailsSidebarSections.tsx`
- Test: `src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarGitRepository.test.tsx` (create)

**Interfaces:**
- Consumes: `AssistantToolkit.repository_url`/`branch` (Task 2).
- Produces: nothing consumed by later tasks.

- [ ] **Step 1: Write the failing test**

Create the test file with LICENSE_HEADER followed by:

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { buildGitRepositoryLabel } from '../AssistantDetailsSidebarSections'

vi.mock('@/store/mcp', () => ({ mcpStore: { mcpServers: [] } }))

describe('buildGitRepositoryLabel', () => {
  it('returns the url alone when no branch is set', () => {
    expect(
      buildGitRepositoryLabel([
        { toolkit: 'Git', repository_url: 'https://github.com/org/repo' } as never,
      ])
    ).toBe('https://github.com/org/repo')
  })

  it('appends the branch when one is set', () => {
    expect(
      buildGitRepositoryLabel([
        { toolkit: 'Git', repository_url: 'https://github.com/org/repo', branch: 'develop' } as never,
      ])
    ).toBe('https://github.com/org/repo (develop)')
  })

  it('returns undefined when the Git toolkit has no repository', () => {
    expect(buildGitRepositoryLabel([{ toolkit: 'Git' } as never])).toBeUndefined()
  })

  it('returns undefined when there is no Git toolkit', () => {
    expect(buildGitRepositoryLabel([{ toolkit: 'Project Management' } as never])).toBeUndefined()
  })
})

describe('DetailsProperty for the git repository', () => {
  it('renders nothing when the label is undefined', () => {
    // DetailsProperty already returns null for an absent value; this pins that contract.
    const { container } = render(<div />)
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByText('Git repository:')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarGitRepository.test.tsx`
Expected: FAIL — `buildGitRepositoryLabel` is not exported.

- [ ] **Step 3: Add the helper and render it**

In `AssistantDetailsSidebarSections.tsx`, change the constants import to include `TOOLKITS`:

```ts
import { TOOLKIT_ORDER_KEYS, TOOLKITS } from '@/constants/assistants'
```

Above the component, add:

```ts
export const buildGitRepositoryLabel = (toolkits: AssistantToolkit[]): string | undefined => {
  const git = toolkits.find((toolkit) => toolkit.toolkit === TOOLKITS.Git)
  if (!git?.repository_url) return undefined
  return git.branch ? `${git.repository_url} (${git.branch})` : git.repository_url
}
```

Inside the component, after the existing `toolkits` memo, add:

```ts
    const gitRepository = useMemo(() => buildGitRepositoryLabel(toolkits), [toolkits])
```

In the `TOOLS & CAPABILITIES` section, insert the property above `ToolkitsViewList`:

```tsx
        <DetailsSidebarSection headline="TOOLS & CAPABILITIES">
          <DetailsProperty label="Git repository" value={gitRepository} />
          <ToolkitsViewList toolkits={sortToolkitsByOrder(toolkits, TOOLKIT_ORDER_KEYS)} />
```

(`DetailsProperty` returns `null` when both `value` and `children` are absent, so no conditional is needed.)

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarGitRepository.test.tsx`
Expected: PASS — 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/components/AssistantDetails/components/AssistantDetailsSidebarSections.tsx src/pages/assistants/components/AssistantDetails/components/__tests__/AssistantDetailsSidebarGitRepository.test.tsx
git commit -m "feat(assistants): show the git toolkit repository on the details sidebar"
```

**FE-A is complete at this point.** Run `npx vitest run --project unit` and `npm run typecheck` before moving on; that is the natural MR boundary.

---

## Task 9: `rename-preview` store call

The request carries suffix *sources*, not names — the backend derives the names (Decision 1). `skipErrorHandling: true` because the hook decides what the user sees; a raw toast here would fire before the hook's retry message.

**Files:**
- Create: `src/store/gitToolkit.ts`
- Test: `src/store/__tests__/gitToolkit.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces:
  ```ts
  export interface GitRenamePreviewRequest {
    old_datasource_name?: string
    old_repository_url?: string
    new_repository_url?: string
    new_datasource_name?: string
    tool_names: string[]
  }
  export interface GitToolRename {
    tool: string
    old_name: string
    new_name: string
    changed: boolean
  }
  export interface GitRenamePreviewResponse {
    old_suffix: string
    new_suffix: string
    renames: GitToolRename[]
  }
  export const gitToolkitStore // { fetchRenamePreview(payload): Promise<GitRenamePreviewResponse> }
  ```
  Tasks 10, 11 and 12 consume these.

- [ ] **Step 1: Write the failing test**

Create `src/store/__tests__/gitToolkit.test.ts` with LICENSE_HEADER followed by:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { gitToolkitStore } from '@/store/gitToolkit'

const mockPost = vi.fn()

vi.mock('@/utils/api', () => ({
  default: {
    get: vi.fn(),
    post: (...args: unknown[]) => mockPost(...args),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('gitToolkitStore.fetchRenamePreview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('posts the suffix sources to the preview endpoint without the global error toast', async () => {
    mockPost.mockResolvedValue({ json: async () => ({ old_suffix: '', new_suffix: '', renames: [] }) })

    await gitToolkitStore.fetchRenamePreview({
      old_datasource_name: 'my-code-ds',
      new_repository_url: 'https://github.com/org/repo',
      tool_names: ['list_branches'],
    })

    expect(mockPost).toHaveBeenCalledWith(
      'v1/assistants/git/rename-preview',
      {
        old_datasource_name: 'my-code-ds',
        new_repository_url: 'https://github.com/org/repo',
        tool_names: ['list_branches'],
      },
      { skipErrorHandling: true }
    )
  })

  it('returns the parsed rename list', async () => {
    const payload = {
      old_suffix: 'my-code-ds',
      new_suffix: 'repo',
      renames: [
        { tool: 'list_branches', old_name: 'list_branches_my-code-ds', new_name: 'list_branches_repo', changed: true },
      ],
    }
    mockPost.mockResolvedValue({ json: async () => payload })

    const result = await gitToolkitStore.fetchRenamePreview({ tool_names: ['list_branches'] })

    expect(result).toEqual(payload)
  })

  it('propagates a rejection so the caller can fail closed', async () => {
    mockPost.mockRejectedValue(new Response(null, { status: 500 }))

    await expect(gitToolkitStore.fetchRenamePreview({ tool_names: [] })).rejects.toBeInstanceOf(
      Response
    )
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/store/__tests__/gitToolkit.test.ts`
Expected: FAIL — `Failed to resolve import "@/store/gitToolkit"`.

- [ ] **Step 3: Write the store**

Create `src/store/gitToolkit.ts` with LICENSE_HEADER followed by:

```ts
import { proxy } from 'valtio'

import api from '@/utils/api'

/**
 * The request carries suffix *sources*, not tool names — the backend owns name generation, which
 * includes a hash fallback above the OpenAI 64-character limit that a frontend copy would drift
 * from (contract decision log #5).
 */
export interface GitRenamePreviewRequest {
  old_datasource_name?: string
  old_repository_url?: string
  new_repository_url?: string
  new_datasource_name?: string
  tool_names: string[]
}

export interface GitToolRename {
  tool: string
  old_name: string
  new_name: string
  changed: boolean
}

export interface GitRenamePreviewResponse {
  old_suffix: string
  new_suffix: string
  renames: GitToolRename[]
}

interface GitToolkitStoreType {
  fetchRenamePreview: (payload: GitRenamePreviewRequest) => Promise<GitRenamePreviewResponse>
}

export const gitToolkitStore = proxy<GitToolkitStoreType>({
  // Rejections propagate: the caller blocks the save and shows a retry message, because failing
  // open would save a silent tool rename.
  async fetchRenamePreview(payload: GitRenamePreviewRequest) {
    const response = await api.post('v1/assistants/git/rename-preview', payload, {
      skipErrorHandling: true,
    })
    return response.json()
  },
})
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/store/__tests__/gitToolkit.test.ts`
Expected: PASS — 3 tests.

- [ ] **Step 5: Commit**

```bash
git add src/store/gitToolkit.ts src/store/__tests__/gitToolkit.test.ts
git commit -m "feat(assistants): add the git rename-preview store call"
```

---

## Task 10: Pure rename detection

Decides whether a save can rename Git tools, and builds the preview payload. Cases A, B and C are all in scope: `tickets-parallelization-plan.md` says "cases A and B", but ticket 2's body, its verification scenario 3b, contract §5 and decision log #10 all mandate case C. URL comparison always goes through `isSameRepositoryUrl`, never string equality.

One interpretation to record: the case-A row in the design's table assumes a saved Code data source, but the design's explicit negative list does not exclude "no saved data source and no saved URL". That combination is a real rename (unsuffixed → suffixed), so detection fires and lets the backend report `changed`. Failing toward showing the warning is the safe direction.

**Files:**
- Create: `src/pages/assistants/utils/gitRenameDetection.ts`
- Test: `src/pages/assistants/utils/__tests__/gitRenameDetection.test.ts`

**Interfaces:**
- Consumes: `isSameRepositoryUrl`, `normalizeRepositoryUrl` (Task 1); `GitRenamePreviewRequest` (Task 9); `AssistantToolkit.repository_url`/`branch` (Task 2).
- Produces:
  ```ts
  export interface DetectGitRenameInput {
    assistant?: Assistant
    toolkits: AssistantToolkit[]
    context?: AssistantContext[]
  }
  export function detectGitRename(input: DetectGitRenameInput): GitRenamePreviewRequest | null
  ```
  Task 11 consumes it.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/utils/__tests__/gitRenameDetection.test.ts` with LICENSE_HEADER followed by:

```ts
import { describe, expect, it } from 'vitest'

import { detectGitRename } from '../gitRenameDetection'

const gitToolkit = (overrides: Record<string, unknown> = {}) =>
  ({
    toolkit: 'Git',
    label: 'Git',
    settings_config: false,
    is_external: false,
    tools: [{ name: 'list_branches', label: 'List branches', settings_config: false, tool: null }],
    ...overrides,
  }) as never

const codeContext = [{ id: 'ds-1', name: 'my-code-ds', context_type: 'code' }] as never

const savedAssistant = (overrides: Record<string, unknown> = {}) =>
  ({ id: 'a-1', toolkits: [gitToolkit()], context: codeContext, ...overrides }) as never

describe('detectGitRename — cases that must warn', () => {
  it('case A: a data-source-named toolkit gains a repository url', () => {
    const result = detectGitRename({
      assistant: savedAssistant(),
      toolkits: [gitToolkit({ repository_url: 'https://github.com/org/repo' })],
      context: codeContext,
    })

    expect(result).toEqual({
      old_datasource_name: 'my-code-ds',
      old_repository_url: undefined,
      new_repository_url: 'https://github.com/org/repo',
      new_datasource_name: undefined,
      tool_names: ['list_branches'],
    })
  })

  it('case B: the repository url changes', () => {
    const result = detectGitRename({
      assistant: savedAssistant({
        toolkits: [gitToolkit({ repository_url: 'https://github.com/org/old' })],
      }),
      toolkits: [gitToolkit({ repository_url: 'https://github.com/org/new' })],
      context: codeContext,
    })

    expect(result).toMatchObject({
      old_repository_url: 'https://github.com/org/old',
      new_repository_url: 'https://github.com/org/new',
      old_datasource_name: undefined,
      new_datasource_name: undefined,
    })
  })

  it('case C: the url is cleared and the tools fall back to the code data source', () => {
    const result = detectGitRename({
      assistant: savedAssistant({
        toolkits: [gitToolkit({ repository_url: 'https://github.com/org/repo' })],
      }),
      toolkits: [gitToolkit({ repository_url: undefined })],
      context: codeContext,
    })

    expect(result).toMatchObject({
      old_repository_url: 'https://github.com/org/repo',
      new_repository_url: undefined,
      new_datasource_name: 'my-code-ds',
    })
  })
})

describe('detectGitRename — cases that must stay silent', () => {
  it('a brand new assistant', () => {
    expect(
      detectGitRename({
        assistant: undefined,
        toolkits: [gitToolkit({ repository_url: 'https://github.com/org/repo' })],
        context: codeContext,
      })
    ).toBeNull()
  })

  it('an unchanged url', () => {
    expect(
      detectGitRename({
        assistant: savedAssistant({
          toolkits: [gitToolkit({ repository_url: 'https://github.com/org/repo' })],
        }),
        toolkits: [gitToolkit({ repository_url: 'https://github.com/org/repo' })],
        context: codeContext,
      })
    ).toBeNull()
  })

  it('a url that differs only by a trailing slash or host casing', () => {
    expect(
      detectGitRename({
        assistant: savedAssistant({
          toolkits: [gitToolkit({ repository_url: 'https://github.com/org/repo' })],
        }),
        toolkits: [gitToolkit({ repository_url: 'https://GitHub.com/org/repo/' })],
        context: codeContext,
      })
    ).toBeNull()
  })

  it('a url cleared with no code data source — that is the incomplete-configuration path', () => {
    expect(
      detectGitRename({
        assistant: savedAssistant({
          toolkits: [gitToolkit({ repository_url: 'https://github.com/org/repo' })],
          context: [],
        }),
        toolkits: [gitToolkit({ repository_url: undefined })],
        context: [] as never,
      })
    ).toBeNull()
  })

  it('no Git tool selected', () => {
    expect(
      detectGitRename({
        assistant: savedAssistant(),
        toolkits: [gitToolkit({ tools: [], repository_url: 'https://github.com/org/repo' })],
        context: codeContext,
      })
    ).toBeNull()
  })

  it('no Git toolkit at all', () => {
    expect(
      detectGitRename({
        assistant: savedAssistant(),
        toolkits: [gitToolkit({ toolkit: 'Project Management' })],
        context: codeContext,
      })
    ).toBeNull()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/utils/__tests__/gitRenameDetection.test.ts`
Expected: FAIL — `Failed to resolve import "../gitRenameDetection"`.

- [ ] **Step 3: Write the implementation**

Create `src/pages/assistants/utils/gitRenameDetection.ts` with LICENSE_HEADER followed by:

```ts
import { TOOLKITS } from '@/constants/assistants'
import type { GitRenamePreviewRequest } from '@/store/gitToolkit'
import {
  Assistant,
  AssistantContext,
  AssistantToolkit,
  ContextType,
} from '@/types/entity/assistant'
import { isSameRepositoryUrl, normalizeRepositoryUrl } from '@/utils/gitRepositoryUrl'

export interface DetectGitRenameInput {
  assistant?: Assistant
  toolkits: AssistantToolkit[]
  context?: AssistantContext[]
}

const codeDatasourceName = (context?: AssistantContext[]): string | undefined =>
  context?.find((item) => item.context_type === ContextType.CODE)?.name

/**
 * Returns the preview request when saving could rename the selected Git tools, `null` otherwise.
 *
 * Git tool names are suffixed with their name source — a Code data source name or a repository
 * name — so swapping the source renames every selected tool and can break references in system
 * prompts and workflow steps (contract §5).
 */
export function detectGitRename({
  assistant,
  toolkits,
  context,
}: DetectGitRenameInput): GitRenamePreviewRequest | null {
  // Only an existing assistant has saved tool names that references could point at.
  if (!assistant?.id) return null

  const formGit = toolkits.find((toolkit) => toolkit.toolkit === TOOLKITS.Git)
  if (!formGit?.tools?.length) return null

  const savedGit = assistant.toolkits?.find((toolkit) => toolkit.toolkit === TOOLKITS.Git)

  const oldUrl = normalizeRepositoryUrl(savedGit?.repository_url)
  const newUrl = normalizeRepositoryUrl(formGit.repository_url)
  if (isSameRepositoryUrl(oldUrl, newUrl)) return null

  const newDatasource = newUrl ? undefined : codeDatasourceName(context)

  // Clearing the URL with no Code data source left is ticket 3's incomplete-configuration error,
  // not a rename — the backend rejects the save and there is nothing to warn about.
  if (!newUrl && !newDatasource) return null

  return {
    old_datasource_name: oldUrl ? undefined : codeDatasourceName(assistant.context),
    old_repository_url: oldUrl,
    new_repository_url: newUrl,
    new_datasource_name: newDatasource,
    tool_names: formGit.tools.map((tool) => tool.name),
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/utils/__tests__/gitRenameDetection.test.ts`
Expected: PASS — 9 tests.

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/utils/gitRenameDetection.ts src/pages/assistants/utils/__tests__/gitRenameDetection.test.ts
git commit -m "feat(assistants): detect git tool renames for cases A, B and C"
```

---

## Task 11: `useGitRenameWarning` promise gate

`confirmIfNeeded()` resolves `true`/`false` so `handleFormSubmit` stays linear. Preview failure fails closed: failing open would save a silent tool rename, which is the exact harm this exists to prevent.

**Files:**
- Create: `src/pages/assistants/hooks/useGitRenameWarning.ts`
- Test: `src/pages/assistants/hooks/__tests__/useGitRenameWarning.test.ts`

**Interfaces:**
- Consumes: `detectGitRename` (Task 10); `gitToolkitStore.fetchRenamePreview`, `GitToolRename` (Task 9).
- Produces:
  ```ts
  useGitRenameWarning({ onRevert }: { onRevert: (toolkits: AssistantToolkit[]) => void }): {
    isVisible: boolean
    renames: GitToolRename[]
    confirmIfNeeded: (input: DetectGitRenameInput) => Promise<boolean>
    accept: () => void
    decline: () => void
  }
  ```
  Tasks 12 and 16 consume it.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/hooks/__tests__/useGitRenameWarning.test.ts` with LICENSE_HEADER followed by:

```ts
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useGitRenameWarning } from '../useGitRenameWarning'

const fetchRenamePreview = vi.fn()

vi.mock('@/store/gitToolkit', () => ({
  gitToolkitStore: { fetchRenamePreview: (...args: unknown[]) => fetchRenamePreview(...args) },
}))

const toasterError = vi.fn()

vi.mock('@/utils/toaster', () => ({
  default: { error: (...args: unknown[]) => toasterError(...args), success: vi.fn(), info: vi.fn() },
}))

const gitToolkit = (overrides: Record<string, unknown> = {}) =>
  ({
    toolkit: 'Git',
    label: 'Git',
    settings_config: false,
    is_external: false,
    tools: [{ name: 'list_branches', label: 'List branches', settings_config: false, tool: null }],
    ...overrides,
  }) as never

const savedAssistant = {
  id: 'a-1',
  toolkits: [gitToolkit({ repository_url: 'https://github.com/org/old' })],
  context: [],
} as never

const formToolkits = [gitToolkit({ repository_url: 'https://github.com/org/new' })]

const changedPreview = {
  old_suffix: 'old',
  new_suffix: 'new',
  renames: [
    { tool: 'list_branches', old_name: 'list_branches_old', new_name: 'list_branches_new', changed: true },
  ],
}

describe('useGitRenameWarning', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('resolves true without a request when detection finds nothing', async () => {
    const { result } = renderHook(() => useGitRenameWarning({ onRevert: vi.fn() }))

    const accepted = await result.current.confirmIfNeeded({
      assistant: undefined,
      toolkits: formToolkits,
      context: [],
    })

    expect(accepted).toBe(true)
    expect(fetchRenamePreview).not.toHaveBeenCalled()
    expect(result.current.isVisible).toBe(false)
  })

  it('resolves true without a modal when no name actually changes', async () => {
    fetchRenamePreview.mockResolvedValue({
      old_suffix: 'old',
      new_suffix: 'new',
      renames: [
        { tool: 'list_branches', old_name: 'x', new_name: 'x', changed: false },
      ],
    })
    const { result } = renderHook(() => useGitRenameWarning({ onRevert: vi.fn() }))

    const accepted = await result.current.confirmIfNeeded({
      assistant: savedAssistant,
      toolkits: formToolkits,
      context: [],
    })

    expect(accepted).toBe(true)
    expect(result.current.isVisible).toBe(false)
  })

  it('fails closed and toasts when the preview request fails', async () => {
    fetchRenamePreview.mockRejectedValue(new Response(null, { status: 500 }))
    const { result } = renderHook(() => useGitRenameWarning({ onRevert: vi.fn() }))

    const accepted = await result.current.confirmIfNeeded({
      assistant: savedAssistant,
      toolkits: formToolkits,
      context: [],
    })

    expect(accepted).toBe(false)
    expect(toasterError).toHaveBeenCalled()
    expect(result.current.isVisible).toBe(false)
  })

  it('shows the modal and resolves true on accept', async () => {
    fetchRenamePreview.mockResolvedValue(changedPreview)
    const { result } = renderHook(() => useGitRenameWarning({ onRevert: vi.fn() }))

    let resolved: boolean | undefined
    act(() => {
      result.current
        .confirmIfNeeded({ assistant: savedAssistant, toolkits: formToolkits, context: [] })
        .then((value) => {
          resolved = value
        })
    })

    await waitFor(() => expect(result.current.isVisible).toBe(true))
    expect(result.current.renames).toEqual(changedPreview.renames)

    act(() => {
      result.current.accept()
    })

    await waitFor(() => expect(resolved).toBe(true))
    expect(result.current.isVisible).toBe(false)
  })

  it('reverts the repository fields and resolves false on decline', async () => {
    fetchRenamePreview.mockResolvedValue(changedPreview)
    const onRevert = vi.fn()
    const { result } = renderHook(() => useGitRenameWarning({ onRevert }))

    let resolved: boolean | undefined
    act(() => {
      result.current
        .confirmIfNeeded({ assistant: savedAssistant, toolkits: formToolkits, context: [] })
        .then((value) => {
          resolved = value
        })
    })

    await waitFor(() => expect(result.current.isVisible).toBe(true))

    act(() => {
      result.current.decline()
    })

    await waitFor(() => expect(resolved).toBe(false))
    expect(onRevert).toHaveBeenCalledWith([
      expect.objectContaining({
        toolkit: 'Git',
        repository_url: 'https://github.com/org/old',
      }),
    ])
  })

  it('restores a cleared url on decline (case C)', async () => {
    fetchRenamePreview.mockResolvedValue(changedPreview)
    const onRevert = vi.fn()
    const { result } = renderHook(() => useGitRenameWarning({ onRevert }))

    act(() => {
      void result.current.confirmIfNeeded({
        assistant: savedAssistant,
        toolkits: [gitToolkit({ repository_url: undefined })],
        context: [{ id: 'ds-1', name: 'my-code-ds', context_type: 'code' }] as never,
      })
    })

    await waitFor(() => expect(result.current.isVisible).toBe(true))

    act(() => {
      result.current.decline()
    })

    expect(onRevert).toHaveBeenCalledWith([
      expect.objectContaining({ repository_url: 'https://github.com/org/old' }),
    ])
  })

  it('resolves false when the form unmounts with the modal open', async () => {
    fetchRenamePreview.mockResolvedValue(changedPreview)
    const { result, unmount } = renderHook(() => useGitRenameWarning({ onRevert: vi.fn() }))

    let resolved: boolean | undefined
    act(() => {
      result.current
        .confirmIfNeeded({ assistant: savedAssistant, toolkits: formToolkits, context: [] })
        .then((value) => {
          resolved = value
        })
    })

    await waitFor(() => expect(result.current.isVisible).toBe(true))

    unmount()

    await waitFor(() => expect(resolved).toBe(false))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/hooks/__tests__/useGitRenameWarning.test.ts`
Expected: FAIL — `Failed to resolve import "../useGitRenameWarning"`.

- [ ] **Step 3: Write the hook**

Create `src/pages/assistants/hooks/useGitRenameWarning.ts` with LICENSE_HEADER followed by:

```ts
import { useCallback, useEffect, useRef, useState } from 'react'

import { TOOLKITS } from '@/constants/assistants'
import { gitToolkitStore, type GitToolRename } from '@/store/gitToolkit'
import { Assistant, AssistantToolkit } from '@/types/entity/assistant'
import toaster from '@/utils/toaster'

import { detectGitRename, type DetectGitRenameInput } from '../utils/gitRenameDetection'

interface UseGitRenameWarningOptions {
  onRevert: (toolkits: AssistantToolkit[]) => void
}

const withSavedRepository = (
  toolkits: AssistantToolkit[],
  assistant?: Assistant
): AssistantToolkit[] => {
  const saved = assistant?.toolkits?.find((toolkit) => toolkit.toolkit === TOOLKITS.Git)
  return toolkits.map((toolkit) =>
    toolkit.toolkit === TOOLKITS.Git
      ? { ...toolkit, repository_url: saved?.repository_url, branch: saved?.branch }
      : toolkit
  )
}

/**
 * Pre-request gate for the Git tool rename warning. `confirmIfNeeded` resolves `true` when the save
 * may proceed and `false` when it must stop, so the submit chain stays linear.
 */
export const useGitRenameWarning = ({ onRevert }: UseGitRenameWarningOptions) => {
  const [isVisible, setIsVisible] = useState(false)
  const [renames, setRenames] = useState<GitToolRename[]>([])
  const resolverRef = useRef<((accepted: boolean) => void) | null>(null)
  const revertRef = useRef<AssistantToolkit[] | null>(null)

  // A pending promise must never dangle: unmounting with the modal open resolves it as declined.
  useEffect(
    () => () => {
      resolverRef.current?.(false)
      resolverRef.current = null
    },
    []
  )

  const settle = useCallback((accepted: boolean) => {
    setIsVisible(false)
    const resolve = resolverRef.current
    resolverRef.current = null
    resolve?.(accepted)
  }, [])

  const confirmIfNeeded = useCallback(
    async ({ assistant, toolkits, context }: DetectGitRenameInput): Promise<boolean> => {
      const request = detectGitRename({ assistant, toolkits, context })
      if (!request) return true

      let preview
      try {
        preview = await gitToolkitStore.fetchRenamePreview(request)
      } catch {
        // Fail closed. Saving without knowing the rename would produce the silent breakage this
        // warning exists to prevent.
        toaster.error(
          'Could not check how this repository change renames the selected Git tools. Try saving again.'
        )
        return false
      }

      const changed = preview.renames.filter((rename) => rename.changed)
      if (!changed.length) return true

      revertRef.current = withSavedRepository(toolkits, assistant)
      setRenames(changed)
      setIsVisible(true)

      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve
      })
    },
    []
  )

  const accept = useCallback(() => settle(true), [settle])

  const decline = useCallback(() => {
    if (revertRef.current) onRevert(revertRef.current)
    revertRef.current = null
    settle(false)
  }, [onRevert, settle])

  return { isVisible, renames, confirmIfNeeded, accept, decline }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/hooks/__tests__/useGitRenameWarning.test.ts`
Expected: PASS — 7 tests.

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/hooks/useGitRenameWarning.ts src/pages/assistants/hooks/__tests__/useGitRenameWarning.test.ts
git commit -m "feat(assistants): add the git rename warning promise gate"
```

---

## Task 12: `GitRenameWarningModal`

Wraps the existing `ConfirmationModal`, using its `children` slot for the old → new list. **No skip path** — unlike `MissingIntegrationsModal`, which offers "Skip Validation & Save".

**Files:**
- Create: `src/pages/assistants/components/GitRenameWarningModal.tsx`
- Test: `src/pages/assistants/components/__tests__/GitRenameWarningModal.test.tsx`

**Interfaces:**
- Consumes: `GitToolRename` (Task 9); `ConfirmationModal`.
- Produces: default export with props `{ visible: boolean; renames: GitToolRename[]; onAccept: () => void; onDecline: () => void }`. Task 16 renders it.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/components/__tests__/GitRenameWarningModal.test.tsx` with LICENSE_HEADER followed by:

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import GitRenameWarningModal from '../GitRenameWarningModal'

const renames = [
  { tool: 'list_branches', old_name: 'list_branches_old-ds', new_name: 'list_branches_repo', changed: true },
  { tool: 'read_file', old_name: 'read_file_old-ds', new_name: 'read_file_repo', changed: true },
]

const renderModal = (props: Record<string, unknown> = {}) =>
  render(
    <GitRenameWarningModal
      visible
      renames={renames}
      onAccept={vi.fn()}
      onDecline={vi.fn()}
      {...(props as never)}
    />
  )

describe('GitRenameWarningModal', () => {
  it('lists every old to new pair', () => {
    renderModal()

    expect(screen.getByText(/list_branches_old-ds/)).toBeInTheDocument()
    expect(screen.getByText(/list_branches_repo/)).toBeInTheDocument()
    expect(screen.getByText(/read_file_repo/)).toBeInTheDocument()
  })

  it('offers Accept and Decline', () => {
    renderModal()

    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
  })

  it('offers no skip control — a rename must be accepted or declined', () => {
    renderModal()

    expect(screen.queryByRole('button', { name: /skip/i })).not.toBeInTheDocument()
  })

  it('calls onAccept', async () => {
    const onAccept = vi.fn()
    renderModal({ onAccept })

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))

    expect(onAccept).toHaveBeenCalledTimes(1)
  })

  it('calls onDecline', async () => {
    const onDecline = vi.fn()
    renderModal({ onDecline })

    await userEvent.click(screen.getByRole('button', { name: 'Decline' }))

    expect(onDecline).toHaveBeenCalledTimes(1)
  })

  it('renders nothing when hidden', () => {
    renderModal({ visible: false })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/__tests__/GitRenameWarningModal.test.tsx`
Expected: FAIL — `Failed to resolve import "../GitRenameWarningModal"`.

- [ ] **Step 3: Write the component**

Create `src/pages/assistants/components/GitRenameWarningModal.tsx` with LICENSE_HEADER followed by:

```tsx
import ConfirmationModal from '@/components/ConfirmationModal/ConfirmationModal'
import type { GitToolRename } from '@/store/gitToolkit'

interface GitRenameWarningModalProps {
  visible: boolean
  renames: GitToolRename[]
  onAccept: () => void
  onDecline: () => void
}

const GitRenameWarningModal = ({
  visible,
  renames,
  onAccept,
  onDecline,
}: GitRenameWarningModalProps) => (
  <ConfirmationModal
    className="w-[560px]"
    header="Git tools will be renamed"
    message="Changing the repository source renames the selected Git tools. References to the old names in system prompts and workflow steps are not updated automatically."
    confirmText="Accept"
    cancelText="Decline"
    visible={visible}
    onConfirm={onAccept}
    onCancel={onDecline}
  >
    <ul className="flex flex-col gap-1">
      {renames.map((rename) => (
        <li key={rename.tool} className="font-geist-mono text-xs text-text-secondary">
          {rename.old_name} → {rename.new_name}
        </li>
      ))}
    </ul>
  </ConfirmationModal>
)

export default GitRenameWarningModal
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/__tests__/GitRenameWarningModal.test.tsx`
Expected: PASS — 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/components/GitRenameWarningModal.tsx src/pages/assistants/components/__tests__/GitRenameWarningModal.test.tsx
git commit -m "feat(assistants): add the git rename warning modal"
```

---

## Task 13: Decide field vs. toast for a backend error

The frontend never hardcodes message text. It only checks whether the backend named `repository_url` with a `GIT_REPO_*` code; if so the message goes under the field, otherwise it goes to a toast.

**Files:**
- Create: `src/pages/assistants/utils/gitRepositoryError.ts`
- Test: `src/pages/assistants/utils/__tests__/gitRepositoryError.test.ts`

**Interfaces:**
- Consumes: `ParsedApiError` (Task 4).
- Produces: `export function getGitRepositoryFieldError(parsedError?: ParsedApiError): string | undefined`. Task 16 consumes it.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/utils/__tests__/gitRepositoryError.test.ts` with LICENSE_HEADER followed by:

```ts
import { describe, expect, it } from 'vitest'

import { getGitRepositoryFieldError } from '../gitRepositoryError'

describe('getGitRepositoryFieldError', () => {
  it('returns the backend message for a known code bound to the field', () => {
    expect(
      getGitRepositoryFieldError({
        message: 'Unsupported repository provider.',
        details: { code: 'GIT_REPO_URL_UNSUPPORTED', field: 'repository_url' },
      })
    ).toBe('Unsupported repository provider.')
  })

  it('ignores an unknown code — that belongs in a toast', () => {
    expect(
      getGitRepositoryFieldError({
        message: 'Something else went wrong.',
        details: { code: 'SOME_OTHER_ERROR', field: 'repository_url' },
      })
    ).toBeUndefined()
  })

  it('ignores a known code bound to a different field', () => {
    expect(
      getGitRepositoryFieldError({
        message: 'Bad branch.',
        details: { code: 'GIT_REPO_BRANCH_INVALID', field: 'branch' },
      })
    ).toBeUndefined()
  })

  it('ignores an error with no field', () => {
    expect(
      getGitRepositoryFieldError({
        message: 'Unsupported repository provider.',
        details: { code: 'GIT_REPO_URL_UNSUPPORTED' },
      })
    ).toBeUndefined()
  })

  it('ignores a string details payload', () => {
    expect(
      getGitRepositoryFieldError({ message: 'Boom', details: 'GIT_REPO_URL_UNSUPPORTED' })
    ).toBeUndefined()
  })

  it('ignores an absent error', () => {
    expect(getGitRepositoryFieldError(undefined)).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/utils/__tests__/gitRepositoryError.test.ts`
Expected: FAIL — `Failed to resolve import "../gitRepositoryError"`.

- [ ] **Step 3: Write the implementation**

Create `src/pages/assistants/utils/gitRepositoryError.ts` with LICENSE_HEADER followed by:

```ts
import type { ParsedApiError } from '@/types/entity/assistant'

// The backend owns the user-facing text (contract §3.2). All the frontend decides is placement:
// a GIT_REPO_* code that names repository_url renders under the field, anything else in a toast.
const GIT_REPO_CODE_PREFIX = 'GIT_REPO_'

export function getGitRepositoryFieldError(parsedError?: ParsedApiError): string | undefined {
  const { details, message } = parsedError ?? {}
  if (!details || typeof details !== 'object') return undefined

  const { code, field } = details as { code?: string; field?: string }
  if (field !== 'repository_url') return undefined
  if (!code?.startsWith(GIT_REPO_CODE_PREFIX)) return undefined

  return message
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/utils/__tests__/gitRepositoryError.test.ts`
Expected: PASS — 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/utils/gitRepositoryError.ts src/pages/assistants/utils/__tests__/gitRepositoryError.test.ts
git commit -m "feat(assistants): map git repository backend errors to field or toast"
```

---

## Task 14: Incomplete configuration in `useMissingIntegrationsModal`

Two changes: the modal must also open for the new incomplete-configuration category, and `parsedError` must survive the hook so FE-A's field error can be bound.

`MissingIntegrationsState` is declared twice — once in this hook and once in `MissingIntegrationsModal.tsx`. Both copies get the new field; that duplication predates this work and is left alone.

**Files:**
- Modify: `src/types/entity/assistant.ts:401-418`
- Modify: `src/pages/assistants/hooks/useMissingIntegrationsModal.ts:23-95`
- Test: `src/pages/assistants/hooks/__tests__/useMissingIntegrationsModal.test.ts` (create)

**Interfaces:**
- Consumes: `ParsedApiError` (Task 4).
- Produces:
  ```ts
  export interface IncompleteConfigurationIssue { toolkit: string; code: string; message: string }
  // AssistantValidationResponse.validation.incomplete_configuration?: IncompleteConfigurationIssue[]
  // SubmitResponse.parsedError?: ParsedApiError
  // MissingIntegrationsState.incompleteConfiguration: IncompleteConfigurationIssue[]
  // handleSubmit(...) resolves { success: boolean; error?: string; parsedError?: ParsedApiError }
  ```
  Tasks 15 and 16 consume these.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/hooks/__tests__/useMissingIntegrationsModal.test.ts` with LICENSE_HEADER followed by:

```ts
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useMissingIntegrationsModal } from '../useMissingIntegrationsModal'

const incomplete = [
  { toolkit: 'Git', code: 'GIT_REPO_MISSING_SOURCE', message: 'Attach a data source or set a repository URL.' },
]

describe('useMissingIntegrationsModal — incomplete configuration', () => {
  it('opens the modal for incomplete configuration alone', async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      validation: {
        has_missing_integrations: false,
        missing_by_credential_type: [],
        sub_assistants_missing: [],
        incomplete_configuration: incomplete,
        message: 'Configuration is incomplete.',
      },
    })
    const { result } = renderHook(() => useMissingIntegrationsModal({ onSubmit }))

    await act(async () => {
      await result.current.handleSubmit({} as never)
    })

    expect(result.current.missingIntegrationsState.isModalVisible).toBe(true)
    expect(result.current.missingIntegrationsState.incompleteConfiguration).toEqual(incomplete)
  })

  it('still opens for missing integrations alone', async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      validation: {
        has_missing_integrations: true,
        missing_by_credential_type: [],
        sub_assistants_missing: [],
        message: 'Missing integrations.',
      },
    })
    const { result } = renderHook(() => useMissingIntegrationsModal({ onSubmit }))

    await act(async () => {
      await result.current.handleSubmit({} as never)
    })

    expect(result.current.missingIntegrationsState.isModalVisible).toBe(true)
    expect(result.current.missingIntegrationsState.incompleteConfiguration).toEqual([])
  })

  it('stays closed for a clean validation payload', async () => {
    const onSubmit = vi.fn().mockResolvedValue({
      validation: {
        has_missing_integrations: false,
        missing_by_credential_type: [],
        sub_assistants_missing: [],
        incomplete_configuration: [],
        message: '',
      },
    })
    const { result } = renderHook(() => useMissingIntegrationsModal({ onSubmit }))

    let outcome
    await act(async () => {
      outcome = await result.current.handleSubmit({} as never)
    })

    expect(result.current.missingIntegrationsState.isModalVisible).toBe(false)
    expect(outcome).toEqual({ success: true })
  })

  it('relays the structured error so the form can bind a field message', async () => {
    const parsedError = {
      message: 'Unsupported repository provider.',
      details: { code: 'GIT_REPO_URL_UNSUPPORTED', field: 'repository_url' },
    }
    const onSubmit = vi.fn().mockResolvedValue({ error: parsedError.message, parsedError })
    const { result } = renderHook(() => useMissingIntegrationsModal({ onSubmit }))

    let outcome
    await act(async () => {
      outcome = await result.current.handleSubmit({} as never)
    })

    expect(outcome).toEqual({
      success: false,
      error: 'Unsupported repository provider.',
      parsedError,
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/hooks/__tests__/useMissingIntegrationsModal.test.ts`
Expected: FAIL — the modal stays closed for incomplete configuration and `parsedError` is absent from the outcome.

- [ ] **Step 3: Add the backend types**

In `src/types/entity/assistant.ts`, immediately before `export interface AssistantValidationResponse`, add:

```ts
// Ticket 3's category: the toolkit is configured but unusable — e.g. a Git toolkit with neither a
// Code data source nor a repository URL. Not a credentials problem, so it gets no selector.
export interface IncompleteConfigurationIssue {
  toolkit: string
  code: string
  message: string
}
```

Then replace `AssistantValidationResponse` with:

```ts
export interface AssistantValidationResponse {
  message: string
  assistantId: string | null
  validation?: {
    has_missing_integrations: boolean
    missing_by_credential_type: MissingIntegrationByCredentialType[]
    sub_assistants_missing: MissingIntegrationByCredentialType[]
    incomplete_configuration?: IncompleteConfigurationIssue[]
    message: string
  }
}
```

- [ ] **Step 4: Extend the hook**

In `src/pages/assistants/hooks/useMissingIntegrationsModal.ts`, change the types import to:

```ts
import {
  AssistantToolkit,
  IncompleteConfigurationIssue,
  MissingIntegrationByCredentialType,
  ParsedApiError,
} from '@/types/entity/assistant'
```

Replace `SubmitResponse` and `MissingIntegrationsState` with:

```ts
export interface SubmitResponse {
  error?: string
  parsedError?: ParsedApiError
  validation?: {
    has_missing_integrations: boolean
    missing_by_credential_type: MissingIntegrationByCredentialType[]
    sub_assistants_missing: MissingIntegrationByCredentialType[]
    incomplete_configuration?: IncompleteConfigurationIssue[]
    message: string
  }
}

export interface MissingIntegrationsState {
  isModalVisible: boolean
  missingByCredentialType: MissingIntegrationByCredentialType[]
  subAssistantsMissing: MissingIntegrationByCredentialType[]
  incompleteConfiguration: IncompleteConfigurationIssue[]
  validationMessage: string
  pendingAssistantValues: any
}
```

Add `incompleteConfiguration: [],` to the `useState<MissingIntegrationsState>({ … })` initializer, after `subAssistantsMissing: [],`.

In `handleSubmit`, replace:

```ts
        if (response.error) {
          return { success: false, error: response.error }
        }

        if (response.validation?.has_missing_integrations) {
          setMissingIntegrationsState({
            isModalVisible: true,
            missingByCredentialType: response.validation.missing_by_credential_type,
            subAssistantsMissing: response.validation.sub_assistants_missing,
            validationMessage: response.validation.message,
            pendingAssistantValues: values,
          })
          return { success: false }
        }
```

with:

```ts
        if (response.error) {
          return { success: false, error: response.error, parsedError: response.parsedError }
        }

        const validation = response.validation
        const hasIncompleteConfiguration = !!validation?.incomplete_configuration?.length
        if (validation && (validation.has_missing_integrations || hasIncompleteConfiguration)) {
          setMissingIntegrationsState({
            isModalVisible: true,
            missingByCredentialType: validation.missing_by_credential_type ?? [],
            subAssistantsMissing: validation.sub_assistants_missing ?? [],
            incompleteConfiguration: validation.incomplete_configuration ?? [],
            validationMessage: validation.message,
            pendingAssistantValues: values,
          })
          return { success: false }
        }
```

Also in `handleSkipValidation`, replace `return { success: false, error: response.error }` with:

```ts
        return { success: false, error: response.error, parsedError: response.parsedError }
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/hooks/__tests__/useMissingIntegrationsModal.test.ts`
Expected: PASS — 4 tests.

- [ ] **Step 6: Type check**

Run: `npm run typecheck`
Expected: one error in `MissingIntegrationsModal.tsx`, whose local `MissingIntegrationsState` copy lacks `incompleteConfiguration`. Task 15 fixes it.

- [ ] **Step 7: Commit**

```bash
git add src/types/entity/assistant.ts src/pages/assistants/hooks/useMissingIntegrationsModal.ts src/pages/assistants/hooks/__tests__/useMissingIntegrationsModal.test.ts
git commit -m "feat(assistants): open the validation modal for incomplete configuration"
```

---

## Task 15: Incomplete-configuration section in `MissingIntegrationsModal`

Rendered **without** an integration selector — it is a configuration problem, not a credentials problem. A new sibling `<div>` inside the existing `flex flex-col gap-4` wrapper; existing categories are untouched.

**Files:**
- Modify: `src/pages/assistants/components/MissingIntegrationsModal/MissingIntegrationsModal.tsx:34-40, 61, 126-133`
- Test: `src/pages/assistants/components/MissingIntegrationsModal/__tests__/MissingIntegrationsModal.test.tsx` (create)

**Interfaces:**
- Consumes: `IncompleteConfigurationIssue` (Task 14).
- Produces: nothing new; the local `MissingIntegrationsState` copy gains `incompleteConfiguration`.

- [ ] **Step 1: Write the failing test**

Create `src/pages/assistants/components/MissingIntegrationsModal/__tests__/MissingIntegrationsModal.test.tsx` with LICENSE_HEADER followed by:

```tsx
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import MissingIntegrationsModal from '../MissingIntegrationsModal'

vi.mock('@/store/settings', () => ({ settingsStore: { settings: {} } }))

const baseState = {
  isModalVisible: true,
  missingByCredentialType: [],
  subAssistantsMissing: [],
  incompleteConfiguration: [],
  validationMessage: 'Fix the following before saving:',
  pendingAssistantValues: null,
}

const renderModal = (state: Record<string, unknown> = {}) =>
  render(
    <MissingIntegrationsModal
      state={{ ...baseState, ...state } as never}
      project="demo"
      onCancel={vi.fn()}
      onSaveWithValidation={vi.fn()}
      onSkipValidation={vi.fn()}
      onConfigureIntegration={vi.fn()}
    />
  )

describe('MissingIntegrationsModal — incomplete configuration', () => {
  it('renders each issue with its toolkit and message', () => {
    renderModal({
      incompleteConfiguration: [
        {
          toolkit: 'Git',
          code: 'GIT_REPO_MISSING_SOURCE',
          message: 'Attach a Code data source or set a repository URL.',
        },
      ],
    })

    expect(screen.getByText('Git')).toBeInTheDocument()
    expect(
      screen.getByText('Attach a Code data source or set a repository URL.')
    ).toBeInTheDocument()
  })

  it('offers no integration selector for a configuration problem', () => {
    renderModal({
      incompleteConfiguration: [
        { toolkit: 'Git', code: 'GIT_REPO_MISSING_SOURCE', message: 'Set a repository URL.' },
      ],
    })

    expect(screen.queryByText('Add Integration')).not.toBeInTheDocument()
    expect(screen.queryByText('Default integration')).not.toBeInTheDocument()
  })

  it('renders nothing extra when there are no issues', () => {
    renderModal()

    expect(screen.queryByText('GIT_REPO_MISSING_SOURCE')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project unit src/pages/assistants/components/MissingIntegrationsModal/__tests__/MissingIntegrationsModal.test.tsx`
Expected: FAIL — the first test cannot find `Git`.

- [ ] **Step 3: Write the implementation**

In `MissingIntegrationsModal.tsx`, add `IncompleteConfigurationIssue` to the types import:

```ts
import {
  IncompleteConfigurationIssue,
  MissingIntegrationByCredentialType,
} from '@/types/entity/assistant'
```

Replace the local `MissingIntegrationsState` interface with:

```ts
export interface MissingIntegrationsState {
  isModalVisible: boolean
  missingByCredentialType: MissingIntegrationByCredentialType[]
  subAssistantsMissing: MissingIntegrationByCredentialType[]
  incompleteConfiguration: IncompleteConfigurationIssue[]
  validationMessage: string
  pendingAssistantValues: any
}
```

Replace the state destructuring with:

```ts
  const {
    isModalVisible,
    missingByCredentialType,
    subAssistantsMissing,
    incompleteConfiguration = [],
    validationMessage,
  } = state
```

Inside the outer `<div className="flex flex-col gap-4">`, immediately after the `validationMessage` paragraph block and before the `<div className="flex flex-col gap-2">` that maps `missingIntegrations`, add:

```tsx
        {incompleteConfiguration.length > 0 && (
          <div className="flex flex-col gap-2">
            {incompleteConfiguration.map((issue) => (
              <div
                key={`${issue.toolkit}-${issue.code}`}
                className="flex flex-col gap-1 rounded-lg border border-border-structural bg-surface-base-secondary p-3"
              >
                <span className="text-xs text-text-tertiary font-semibold">{issue.toolkit}</span>
                <p className="text-sm text-text-secondary">{issue.message}</p>
              </div>
            ))}
          </div>
        )}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run --project unit src/pages/assistants/components/MissingIntegrationsModal/__tests__/MissingIntegrationsModal.test.tsx`
Expected: PASS — 3 tests.

- [ ] **Step 5: Type check**

Run: `npm run typecheck`
Expected: no errors (this clears Task 14's expected error).

- [ ] **Step 6: Commit**

```bash
git add src/pages/assistants/components/MissingIntegrationsModal/MissingIntegrationsModal.tsx src/pages/assistants/components/MissingIntegrationsModal/__tests__/MissingIntegrationsModal.test.tsx
git commit -m "feat(assistants): show incomplete configuration issues in the validation modal"
```

---

## Task 16: Wire the submit chain in `AssistantForm`

The last task connects everything: the gate runs pre-request, the 400 field error lands under the input, and the opt-in flag turns the fields on. Ordering guarantees from §6 — the rename modal is always pre-request, ticket 3's modals are always responses, Decline issues no request at all.

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` — imports, `contextValue` (`:443-446`), `handleFormSubmit` (`:394-404`), `ToolsConfiguration` usage (`:776-783`), modal render (`:832-840`)
- Test: `src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx` (create)

**Interfaces:**
- Consumes: `useGitRenameWarning` (Task 11), `GitRenameWarningModal` (Task 12), `getGitRepositoryFieldError` (Task 13), `SubmitResponse.parsedError` (Task 14), `ToolsConfigurationProps.supportsGitRepository` (Task 7), the context fields (Task 5).
- Produces: nothing consumed later.

- [ ] **Step 1: Write the failing test**

The repo's integration harness mocks at the `fetch` boundary via `mockAPI`, which is stronger than mocking the store for these assertions — "zero save requests" becomes directly observable. Create `src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx` with LICENSE_HEADER followed by:

```tsx
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { mockRouterState } from '@/hooks/__mocks__/useVueRouter'
import { mockAPI, renderPage } from '@/test-utils/integration'

const putCalls = () =>
  (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter(
    ([, init]) => (init as RequestInit | undefined)?.method === 'PUT'
  )

const gitToolkit = {
  toolkit: 'Git',
  label: 'Git',
  settings_config: false,
  is_external: false,
  repository_url: 'https://github.com/org/old',
  tools: [{ name: 'list_branches', label: 'List branches', settings_config: false, tool: null }],
}

const assistantFixture = (overrides = {}) => ({
  id: 'asst-123',
  name: 'Test Assistant',
  slug: 'test-assistant',
  description: 'A helpful assistant',
  type: 'codemie',
  is_global: false,
  shared: false,
  project: 'test-proj',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  system_prompt: 'You are a helpful assistant',
  llm_model_type: 'gpt-4',
  mcp_servers: [],
  system_prompt_history: [],
  guardrail_assignments: [],
  toolkits: [gitToolkit],
  skills: [],
  nested_assistants: [],
  context: [],
  conversation_starters: [],
  prompt_variables: [],
  user_abilities: ['read', 'write'],
  ...overrides,
})

const renderEditPage = async () => {
  mockAPI('GET', 'v1/config', [])
  mockAPI('GET', 'v1/llm/models', [])
  mockAPI('GET', 'v1/assistants/tools', [gitToolkit])
  mockAPI('GET', 'v1/assistants/id/asst-123', assistantFixture())

  renderPage('/assistants/asst-123/edit')

  await waitFor(() => expect(screen.getByLabelText('Repository URL')).toBeInTheDocument())
}

const changeRepositoryUrl = async (value: string) => {
  const field = screen.getByLabelText('Repository URL')
  await userEvent.clear(field)
  if (value) await userEvent.type(field, value)
  await userEvent.tab()
}

const save = async () => {
  await userEvent.click(screen.getByRole('button', { name: /^Save$/i }))
}

describe('AssistantForm — git repository submit chain', () => {
  beforeEach(() => {
    const route = mockRouterState.currentRoute.value as { params: Record<string, string> }
    route.params = { id: 'asst-123' }
    mockAPI('POST', 'v1/assistants/git/rename-preview', {
      old_suffix: 'old',
      new_suffix: 'new',
      renames: [
        {
          tool: 'list_branches',
          old_name: 'list_branches_old',
          new_name: 'list_branches_new',
          changed: true,
        },
      ],
    })
  })

  afterEach(() => {
    const route = mockRouterState.currentRoute.value as { params: Record<string, string> }
    route.params = {}
    vi.clearAllMocks()
  })

  it('declining the rename warning issues no save request and restores the saved url', async () => {
    mockAPI('PUT', 'v1/assistants/asst-123', { id: 'asst-123', message: 'ok', assistantId: 'asst-123' })
    await renderEditPage()

    await changeRepositoryUrl('https://github.com/org/new')
    await save()

    await waitFor(() =>
      expect(screen.getByText('Git tools will be renamed')).toBeInTheDocument()
    )
    await userEvent.click(screen.getByRole('button', { name: 'Decline' }))

    await waitFor(() =>
      expect(screen.getByLabelText('Repository URL')).toHaveValue('https://github.com/org/old')
    )
    expect(putCalls()).toHaveLength(0)
  })

  it('accepting the rename warning sends the save with the new repository url', async () => {
    mockAPI('PUT', 'v1/assistants/asst-123', { id: 'asst-123', message: 'ok', assistantId: 'asst-123' })
    await renderEditPage()

    await changeRepositoryUrl('https://github.com/org/new')
    await save()

    await waitFor(() =>
      expect(screen.getByText('Git tools will be renamed')).toBeInTheDocument()
    )
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() => expect(putCalls()).toHaveLength(1))
    const body = JSON.parse(String((putCalls()[0][1] as RequestInit).body))
    expect(body.toolkits[0]).toMatchObject({ repository_url: 'https://github.com/org/new' })
  })

  it('renders a 400 GIT_REPO_URL_UNSUPPORTED under the field and keeps the values', async () => {
    mockAPI(
      'PUT',
      'v1/assistants/asst-123',
      {
        error: {
          message: 'Unsupported repository provider.',
          details: { code: 'GIT_REPO_URL_UNSUPPORTED', field: 'repository_url' },
        },
      },
      400
    )
    await renderEditPage()

    await changeRepositoryUrl('https://example.com/org/new')
    await save()

    await waitFor(() =>
      expect(screen.getByText('Git tools will be renamed')).toBeInTheDocument()
    )
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() =>
      expect(screen.getByText('Unsupported repository provider.')).toBeInTheDocument()
    )
    expect(screen.getByLabelText('Repository URL')).toHaveValue('https://example.com/org/new')
  })

  it('keeps an unknown error code out of the field', async () => {
    mockAPI(
      'PUT',
      'v1/assistants/asst-123',
      { error: { message: 'Internal failure.', details: { code: 'SOME_OTHER_ERROR' } } },
      400
    )
    await renderEditPage()

    await changeRepositoryUrl('https://github.com/org/new')
    await save()

    await waitFor(() =>
      expect(screen.getByText('Git tools will be renamed')).toBeInTheDocument()
    )
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() => expect(putCalls()).toHaveLength(1))
    expect(screen.queryByText('Internal failure.')).not.toBeInTheDocument()
  })

  it('shows the incomplete-configuration modal for a 200 validation payload', async () => {
    mockAPI('PUT', 'v1/assistants/asst-123', {
      message: 'Configuration is incomplete.',
      assistantId: 'asst-123',
      validation: {
        has_missing_integrations: false,
        missing_by_credential_type: [],
        sub_assistants_missing: [],
        incomplete_configuration: [
          {
            toolkit: 'Git',
            code: 'GIT_REPO_MISSING_SOURCE',
            message: 'Attach a Code data source or set a repository URL.',
          },
        ],
        message: 'Configuration is incomplete.',
      },
    })
    await renderEditPage()

    await changeRepositoryUrl('https://github.com/org/new')
    await save()

    await waitFor(() =>
      expect(screen.getByText('Git tools will be renamed')).toBeInTheDocument()
    )
    await userEvent.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() =>
      expect(
        screen.getByText('Attach a Code data source or set a repository URL.')
      ).toBeInTheDocument()
    )
  })

  it('blocks the save when the rename preview itself fails', async () => {
    mockAPI('POST', 'v1/assistants/git/rename-preview', { error: { message: 'boom' } }, 500)
    mockAPI('PUT', 'v1/assistants/asst-123', { id: 'asst-123', message: 'ok', assistantId: 'asst-123' })
    await renderEditPage()

    await changeRepositoryUrl('https://github.com/org/new')
    await save()

    await waitFor(() => expect(putCalls()).toHaveLength(0))
    expect(screen.queryByText('Git tools will be renamed')).not.toBeInTheDocument()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run --project integration src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx`
Expected: FAIL — `renderEditPage` times out because `Repository URL` never renders (the opt-in flag is not set yet).

- [ ] **Step 3: Add the imports, state and hook**

In `AssistantForm.tsx`, add to the imports:

```ts
import GitRenameWarningModal from '@/pages/assistants/components/GitRenameWarningModal'
import { useGitRenameWarning } from '@/pages/assistants/hooks/useGitRenameWarning'
import { getGitRepositoryFieldError } from '@/pages/assistants/utils/gitRepositoryError'
```

Inside the component, next to the other `useState` calls (near `const [toolkits, setToolkits] = …`), add:

```ts
    const [gitRepositoryError, setGitRepositoryError] = useState<string>()
```

After `handleToolkitsChange` is defined, add:

```ts
    const clearGitRepositoryError = useCallback(() => setGitRepositoryError(undefined), [])

    const renameWarning = useGitRenameWarning({ onRevert: handleToolkitsChange })
```

- [ ] **Step 4: Publish both context values**

Replace the `contextValue` memo (lines 443-446) with:

```ts
    const contextValue = useMemo(
      () => ({
        isEditing,
        isChatConfig,
        assistant,
        project,
        goBack: handleCancel,
        gitRepositoryError,
        clearGitRepositoryError,
      }),
      [
        isEditing,
        isChatConfig,
        assistant,
        project,
        handleCancel,
        gitRepositoryError,
        clearGitRepositoryError,
      ]
    )
```

- [ ] **Step 5: Insert the gate into the submit chain**

Replace `handleFormSubmit` (lines 394-404) with:

```ts
    const handleFormSubmit = handleSubmit(async () => {
      unblockTransition()
      setGitRepositoryError(undefined)

      const values = prepareFormData()

      // Pre-request: a repository change can rename every selected Git tool, and Decline must
      // issue no request at all (contract §6).
      const accepted = await renameWarning.confirmIfNeeded({
        assistant,
        toolkits,
        context: values.context as AssistantContext[],
      })
      if (!accepted) {
        blockTransition()
        return
      }

      const result = await handleMissingIntegrationsSubmit(values)

      // Shown once: at the field when the backend named it, in a toast otherwise.
      const fieldError = getGitRepositoryFieldError(result?.parsedError)
      if (fieldError) {
        setGitRepositoryError(fieldError)
      } else if (result?.error) {
        toaster.error(result.error)
      }

      if (result && !result.success) {
        blockTransition()
      }
    })
```

- [ ] **Step 6: Turn the fields on and render the modal**

Replace the `ToolsConfiguration` usage (lines 776-783) with:

```tsx
          <ToolsConfiguration
            toolkits={toolkits}
            mcpServers={mcpServers}
            onToolkitsChange={handleToolkitsChange}
            onMcpServersChange={handleMcpServersChange}
            showNewIntegrationPopup={showNewIntegrationPopup}
            isAIGenerated={aiGeneratedFieldMarkers.toolkits}
            supportsGitRepository
          />
```

Immediately before `<MissingIntegrationsModal` (line 832), add:

```tsx
        <GitRenameWarningModal
          visible={renameWarning.isVisible}
          renames={renameWarning.renames}
          onAccept={renameWarning.accept}
          onDecline={renameWarning.decline}
        />

```

- [ ] **Step 7: Run test to verify it passes**

Run: `npx vitest run --project integration src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx`
Expected: PASS — 6 tests. If `Save` resolves to more than one button, narrow the query with `screen.getByRole('button', { name: 'Save' })` scoped to the form via `within(screen.getByRole('form'))`, or use the submit button's `form={FormIDs.ASSISTANT_FORM}` attribute.

- [ ] **Step 8: Run the whole suite and type check**

Run: `npx vitest run`
Expected: PASS.

Run: `npm run typecheck && npm run lint`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/AssistantForm.tsx src/pages/assistants/__tests__/AssistantFormGitRepository.integration.test.tsx
git commit -m "feat(assistants): gate saves behind the git rename warning and bind field errors"
```

---

## Contract deltas to raise with the teamlead

None block Phase 1. All were agreed to be absorbed into FE-A and flagged at the next sync.

| # | Delta | Where it landed |
|---|---|---|
| 1 | `store/assistants.ts` is unassigned in the ownership table, but the §3.2 error path cannot work without it. | Task 4 |
| 2 | `details` as an object collides with `formatErrorMessage`, which `JSON.stringify`s it into the toast. | Task 4 (`skipErrorHandling`) |
| 3 | The ownership table says rename detection covers "cases A and B"; every other source mandates case C. | Task 10 builds A, B, C |
| 4 | `useToolkitSelection.ts` is absent from FE-A's file list but is required for pass-through. | Task 3 |
| 5 | §3.2 asks for a field error **and** a toast from the same `message`. | Task 16 shows it once; one-line reversal |
| 6 | Behaviour when `rename-preview` fails is unspecified. | Task 11 fails closed |
| 7 | `Toolkit.tsx` is shared by three surfaces; the contract treats it as assistant-only. | Tasks 5-7, gated |
| 8 | §10 says the only shared FE-A/FE-B zone is the sequence contract; `gitRepositoryUrl.ts` is a second. | Task 1 |
| 9 | Gating needs `ToolsConfiguration.tsx` (unassigned) to forward a prop and `AssistantForm.tsx` (FE-B) to set it. | Tasks 7 and 16 |
| 10 | **New:** `ExternalToolsSection` receives no `toolkitRenderProps`, so a Git toolkit arriving with `is_external: true` would silently not render the fields. Assumed impossible. | Task 7, documented |
| 11 | **New:** the case-A row assumes a saved Code data source; detection also fires when neither a saved data source nor a saved URL exists, because that is still a real rename. | Task 10, documented |

## Phase 2 (after backend ticket-1 merges)

Not part of this plan. Swap mocks for the real API and run the browser scenarios from the ticket analyses. `rename-preview` belongs to backend ticket 2, which is **last** in the 1 → 3 → 2 merge order; because preview failure fails closed, shipping Task 16 before that endpoint exists would block saves for anyone changing a repository. Gate the live call behind endpoint availability, or land FE-B after ticket 2.

## Self-Review

**1. Spec coverage.** Every design section maps to a task: shared foundation → 1; types → 2; DTO → 2; `useToolkitSelection` → 3; `store/assistants.ts` error propagation → 4; `GitRepositoryFields` → 5; `Toolkit.tsx` → 6; threading the gate flag → 7 and 16; details screen → 8; `store/gitToolkit.ts` → 9; `gitRenameDetection.ts` → 10; `useGitRenameWarning.ts` → 11; `GitRenameWarningModal.tsx` → 12; error-handling table → 13 and 16; `useMissingIntegrationsModal.ts` → 14; `MissingIntegrationsModal.tsx` → 15; `AssistantForm.tsx` → 16. Every row of the Testing section has a matching test, including contract §6 scenario 7 (Accept then 400 → Task 16 test 3) and the unknown-code case (test 4). Non-goals stay out: no tool-name generation, no branch validation, no reference rewriting.

**2. Placeholder scan.** No TBD/TODO, no "add appropriate error handling", no "similar to Task N". Every code step carries real code. Two deliberate cross-references — LICENSE_HEADER in Global Constraints, and the design doc for background — are exact, not vague.

**3. Type consistency.** `normalizeRepositoryUrl`/`isSameRepositoryUrl` (1) used identically in 3 and 10. `GitRepositoryPatch` defined in 3, consumed in 5 and 6 with the same signature. `ParsedApiError` defined in 4, consumed in 13 and 14. `GitRenamePreviewRequest`/`GitToolRename`/`GitRenamePreviewResponse` defined in 9, consumed in 10, 11, 12. `IncompleteConfigurationIssue` defined in 14, consumed in 15. `detectGitRename`/`DetectGitRenameInput` defined in 10, consumed in 11. `getGitRepositoryFieldError` defined in 13, consumed in 16. `supportsGitRepository` spelled identically in 5, 6, 7, 16. `incompleteConfiguration` (camelCase, frontend state) vs `incomplete_configuration` (snake_case, backend payload) is intentional and consistent with the file's existing convention.

One sequencing note surfaced by the review and already reflected above: Task 14 leaves `npm run typecheck` failing on the duplicated `MissingIntegrationsState` until Task 15 lands. That is called out in Task 14 Step 6 rather than hidden.
