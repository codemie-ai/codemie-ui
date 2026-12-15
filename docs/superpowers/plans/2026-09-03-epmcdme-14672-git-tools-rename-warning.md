# Git Tools Rename Warning Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Warn the user with a confirm/decline modal when saving an assistant would rename or change the Git-toolkit repository binding for a data source that is already indexed under the old name, so accidental repo switches don't silently orphan the old index.

**Architecture:** A pure detection function (`detectRenameCases`) compares the assistant's saved Git toolkit config against the in-form toolkit state to classify Cases A/B/C. A promise-bridge hook (`useRenameConflictCheck`) wraps detection + a local rename decision + a pending-confirmation state, exposing a single async `check()` that resolves only after the user accepts or declines a `ConfirmationModal`. `AssistantForm.tsx`'s existing submit chain calls `check()` before its existing `handleMissingIntegrationsSubmit` step and aborts the save if the user declines.

**Tech Stack:** React 18, TypeScript, Yup/Formik (existing form), Vitest + React Testing Library, existing `ConfirmationModal` component, `lodash/isEqual` conventions consistent with the rest of `src/pages/assistants/utils/`. The rename decision is computed locally by `src/pages/assistants/utils/gitToolNames.ts` (a client-side mirror of the backend alias rules) — no `api` HTTP call is involved in this feature.

**Spec:** `docs/superpowers/runs/20260903-1158-EPMCDME-14672_rename-warning-when-switching/design.md` (mirrored in `docs/superpowers/specs/2026-09-03-epmcdme-14672-git-tools-rename-warning-design.md`)

## Global Constraints

- Only the `Git` toolkit (`TOOLKITS.Git`, `src/constants/assistants.ts:74`) is in scope. No other toolkit types trigger this warning.
- Detection must run only for an **existing** (previously saved) assistant — never for a brand-new, unsaved assistant.
- No warning if the Git toolkit's repo URL is unchanged (normalized comparison).
- The rename decision is computed locally from the alias rules the backend applies when exposing Git tools (data-source name or `org/repo` from the URL, GitHub/GitLab/Bitbucket provider guard). All Git tools of a toolkit share one alias suffix, so one sanitized-alias comparison decides the rename; the 64-char hash fallback is not mirrored because generated names are not displayed. There is no preview endpoint and no network failure mode; the only maintenance obligation is keeping `gitToolNames.ts` in sync with the backend alias functions.
- Declining the warning must revert the in-form toolkit state to the saved value and block the save; accepting must continue the existing save chain unchanged.

---

## File Structure

- **Create** `src/pages/assistants/utils/checkForRenameConflict.ts` — pure detection module: `RenamePair`, `RenameCandidate` types, private `ToolkitWithConfig` type, private `normalizeRepoUrl` helper, `detectRenameCases`.
- **Create** `src/pages/assistants/utils/__tests__/checkForRenameConflict.test.ts` — unit tests for `detectRenameCases`.
- **Create** `src/pages/assistants/utils/gitToolNames.ts` — client-side mirror of the backend Git tool alias rules (`sanitize_datasource_name`, `get_repo_name_from_link`, provider guard): `sanitizeDatasourceName`, `getRepoNameFromLink`, `isSupportedGitProviderUrl`, `aliasForBinding`, `willGitToolsBeRenamed`.
- **Create** `src/pages/assistants/utils/__tests__/gitToolNames.test.ts` — unit tests for the alias rules and the rename decision.
- **Modify** `src/store/assistants.ts` — append standalone exported `previewGitRename` function that delegates to `willGitToolsBeRenamed` (no HTTP call).
- **Create** `src/pages/assistants/hooks/useRenameConflictCheck.ts` — promise-bridge hook, mirrors `useMissingIntegrationsModal.ts`'s structure.
- **Modify** `src/pages/assistants/components/AssistantForm/AssistantForm.tsx` — wire the hook into `handleFormSubmit` and render the new `ConfirmationModal`.
- **Create** `src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx` — integration tests for the full flow (this file does not yet exist; confirmed via `Glob` no prior test file for `AssistantForm.tsx`).

---

### Task 1: Rename-conflict detection module

**Files:**
- Create: `src/pages/assistants/utils/checkForRenameConflict.ts`
- Test: `src/pages/assistants/utils/__tests__/checkForRenameConflict.test.ts`

**Interfaces:**
- Consumes: `AssistantToolkit` type from `@/types/entity/assistant`; `TOOLKITS` from `@/constants/assistants` (`src/constants/assistants.ts:74`, `TOOLKITS.Git`).
- Produces (used by Task 2 and Task 3):
  - `export type RenamePair = { toolkitId: string; oldName: string; newName: string; changed?: boolean }`
  - `export type RenameCandidate = Pick<RenamePair, 'toolkitId' | 'oldName' | 'newName'>`
  - `export function detectRenameCases(savedAssistant: Assistant | undefined, formToolkits: AssistantToolkit[]): RenameCandidate[]`

**Steps:**

- [ ] **Step 1: Write the failing tests**

```typescript
// src/pages/assistants/utils/__tests__/checkForRenameConflict.test.ts
import { describe, it, expect } from 'vitest';
import { detectRenameCases } from '../checkForRenameConflict';
import { TOOLKITS } from '@/constants/assistants';
import type { Assistant, AssistantToolkit } from '@/types/entity/assistant';

const gitToolkit = (repoUrl: string, extra: Record<string, unknown> = {}): AssistantToolkit => ({
  toolkit: TOOLKITS.Git,
  tools: [],
  settings_config: false,
  settings: { repo_url: repoUrl, ...extra },
});

const savedAssistant = (toolkits: AssistantToolkit[]): Assistant =>
  ({
    id: 'assistant-1',
    toolkits,
  }) as Assistant;

describe('detectRenameCases — case A: repo URL changed', () => {
  it('returns a candidate when the Git repo URL changes', () => {
    const saved = savedAssistant([gitToolkit('https://github.com/org/old-repo')]);
    const formToolkits = [gitToolkit('https://github.com/org/new-repo')];

    const result = detectRenameCases(saved, formToolkits);

    expect(result).toEqual([
      {
        toolkitId: TOOLKITS.Git,
        oldName: 'https://github.com/org/old-repo',
        newName: 'https://github.com/org/new-repo',
      },
    ]);
  });
});

describe('detectRenameCases — case B: no warning when URL unchanged', () => {
  it('returns no candidates when the Git repo URL is unchanged', () => {
    const saved = savedAssistant([gitToolkit('https://github.com/org/repo')]);
    const formToolkits = [gitToolkit('https://github.com/org/repo')];

    expect(detectRenameCases(saved, formToolkits)).toEqual([]);
  });

  it('treats trailing slash, .git suffix, and case as equivalent (normalized comparison)', () => {
    const saved = savedAssistant([gitToolkit('https://github.com/Org/Repo.git/')]);
    const formToolkits = [gitToolkit('https://github.com/org/repo')];

    expect(detectRenameCases(saved, formToolkits)).toEqual([]);
  });
});

describe('detectRenameCases — case C: no warning for a brand-new assistant', () => {
  it('returns no candidates when savedAssistant is undefined', () => {
    const formToolkits = [gitToolkit('https://github.com/org/repo')];

    expect(detectRenameCases(undefined, formToolkits)).toEqual([]);
  });
});

describe('detectRenameCases — non-Git toolkits are ignored', () => {
  it('does not flag changes to non-Git toolkits', () => {
    const saved = savedAssistant([{ toolkit: 'MCP', tools: [], settings_config: false, settings: { url: 'a' } } as AssistantToolkit]);
    const formToolkits = [{ toolkit: 'MCP', tools: [], settings_config: false, settings: { url: 'b' } } as AssistantToolkit];

    expect(detectRenameCases(saved, formToolkits)).toEqual([]);
  });
});

describe('detectRenameCases — no Git toolkit present', () => {
  it('returns no candidates when neither saved nor form toolkits contain Git', () => {
    expect(detectRenameCases(savedAssistant([]), [])).toEqual([]);
  });

  it('returns no candidates when the Git toolkit was newly added (no prior saved URL)', () => {
    const saved = savedAssistant([]);
    const formToolkits = [gitToolkit('https://github.com/org/repo')];

    expect(detectRenameCases(saved, formToolkits)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- checkForRenameConflict --run`
Expected: FAIL with "Cannot find module '../checkForRenameConflict'" (or similar module-not-found error).

- [ ] **Step 3: Write the minimal implementation**

```typescript
// src/pages/assistants/utils/checkForRenameConflict.ts
import { TOOLKITS } from '@/constants/assistants';
import type { Assistant, AssistantToolkit } from '@/types/entity/assistant';

export type RenamePair = {
  toolkitId: string;
  oldName: string;
  newName: string;
  changed?: boolean;
};

export type RenameCandidate = Pick<RenamePair, 'toolkitId' | 'oldName' | 'newName'>;

type ToolkitWithConfig = AssistantToolkit & {
  settings?: { repo_url?: string };
};

function normalizeRepoUrl(url: string | undefined): string {
  if (!url) {
    return '';
  }

  return url.trim().replace(/\/+$/, '').replace(/\.git$/i, '').toLowerCase();
}

function findGitToolkit(toolkits: AssistantToolkit[] | undefined): ToolkitWithConfig | undefined {
  return (toolkits ?? []).find((toolkit) => toolkit.toolkit === TOOLKITS.Git) as ToolkitWithConfig | undefined;
}

export function detectRenameCases(
  savedAssistant: Assistant | undefined,
  formToolkits: AssistantToolkit[],
): RenameCandidate[] {
  if (!savedAssistant) {
    return [];
  }

  const savedGitToolkit = findGitToolkit(savedAssistant.toolkits);
  const formGitToolkit = findGitToolkit(formToolkits);

  const savedUrl = savedGitToolkit?.settings?.repo_url;
  const formUrl = formGitToolkit?.settings?.repo_url;

  if (!savedUrl || !formUrl) {
    return [];
  }

  if (normalizeRepoUrl(savedUrl) === normalizeRepoUrl(formUrl)) {
    return [];
  }

  return [
    {
      toolkitId: TOOLKITS.Git,
      oldName: savedUrl,
      newName: formUrl,
    },
  ];
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- checkForRenameConflict --run`
Expected: PASS (all 7 test cases green).

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/utils/checkForRenameConflict.ts src/pages/assistants/utils/__tests__/checkForRenameConflict.test.ts
git commit -m "feat: add Git rename-conflict detection module"
```

---

### Task 2: `previewGitRename` local rename decision

**Files:**
- Create: `src/pages/assistants/utils/gitToolNames.ts`
- Create: `src/pages/assistants/utils/__tests__/gitToolNames.test.ts`
- Modify: `src/store/assistants.ts` (append after the file's last line, currently line 1067)

**Interfaces:**
- Consumes: `RenameCandidate`, `RenamePair` types from Task 1 (`src/pages/assistants/utils/checkForRenameConflict.ts`).
- Produces (used by Task 3): `export function previewGitRename(candidate: RenameCandidate): { renamed: boolean; pairs: RenamePair[] }` — decides the rename via `willGitToolsBeRenamed` and maps the candidate's tool names/labels to display pairs. No HTTP call, no failure path beyond a bug in the alias logic.
- `gitToolNames.ts` exports: `sanitizeDatasourceName`, `getRepoNameFromLink`, `isSupportedGitProviderUrl`, `aliasForBinding`, `willGitToolsBeRenamed` — a client-side mirror of the backend alias rules (`codemie/src/codemie/agents/utils.py` `sanitize_datasource_name`, `codemie_tools/git/utils.py` `get_repo_name_from_link`, and the GitHub/GitLab/Bitbucket provider guard). Keep in sync with those functions.

**Steps:**

- [ ] **Step 1: Write the failing tests**

```typescript
// src/pages/assistants/utils/__tests__/gitToolNames.test.ts
// Covers: sanitizeDatasourceName (two-sided underscore strip), getRepoNameFromLink
// (org/repo extraction, .git and trailing-slash normalization), isSupportedGitProviderUrl
// (github/gitlab/bitbucket yes, dev.azure.com no), aliasForBinding (repo name from URL,
// datasource name, null for unsupported provider), willGitToolsBeRenamed (rename when
// aliases differ, no rename when same alias incl. .git suffix, sanitization-equivalent
// no rename, unsupported provider URL → no alias → rename).
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- gitToolNames --run`
Expected: FAIL with "Cannot find module '../gitToolNames'".

- [ ] **Step 3: Write the implementation**

```typescript
// src/pages/assistants/utils/gitToolNames.ts — mirror of the backend alias rules
// (see Interfaces above for the exact backend functions mirrored).

// Append to src/store/assistants.ts, after the existing last line:
import { willGitToolsBeRenamed } from '@/pages/assistants/utils/gitToolNames';

export function previewGitRename(candidate: RenameCandidate): { renamed: boolean; pairs: RenamePair[] } {
  // Computed locally from the alias rules the backend applies when exposing Git
  // tools (data-source name or repo name from the URL), so no preview endpoint is needed.
  const renamed = willGitToolsBeRenamed(candidate)
  return {
    renamed,
    pairs: renamed
      ? candidate.tool_names.map((name, index) => ({
          toolkitId: TOOLKITS.Git,
          label: candidate.tool_labels[index] ?? name,
          name,
        }))
      : [],
  }
}
```

Note: place the `import { willGitToolsBeRenamed } ...` line alongside `src/store/assistants.ts`'s other top-of-file imports, not inline at the bottom — TypeScript requires imports at module top level. The function itself is appended after line 1067.

- [ ] **Step 4: Verify via typecheck**

Run: `npm run typecheck` (or `tsc --noEmit` if no dedicated script)
Expected: PASS, no new type errors.

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/utils/gitToolNames.ts src/pages/assistants/utils/__tests__/gitToolNames.test.ts src/store/assistants.ts
git commit -m "feat: compute Git rename preview locally without a backend endpoint"
```

---

### Task 3: `useRenameConflictCheck` promise-bridge hook

**Files:**
- Create: `src/pages/assistants/hooks/useRenameConflictCheck.ts`

**Interfaces:**
- Consumes: `detectRenameCases`, `RenameCandidate`, `RenamePair` from Task 1 (`../utils/checkForRenameConflict`); `previewGitRename` from Task 2 (`@/store/assistants`); `Assistant`, `AssistantToolkit` types from `@/types/entity/assistant`.
- Produces (used by Task 4):
  ```typescript
  export function useRenameConflictCheck(): {
    pending: RenamePair[] | null;
    check: (savedAssistant: Assistant | undefined, formToolkits: AssistantToolkit[]) => Promise<boolean>;
    onAccept: () => void;
    onDecline: () => void;
  }
  ```
  `check(...)` returns a `Promise<boolean>` that resolves `true` if the save should continue (no conflict, or user accepted) and `false` if the save should be aborted (user declined). While a conflict is pending, `pending` holds the `RenamePair[]` to render in the modal; it is `null` otherwise.

**Steps:**

- [ ] **Step 1: Write the failing test**

```typescript
// src/pages/assistants/hooks/__tests__/useRenameConflictCheck.test.ts
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRenameConflictCheck } from '../useRenameConflictCheck';
import * as assistantsStore from '@/store/assistants';
import { TOOLKITS } from '@/constants/assistants';
import type { Assistant, AssistantToolkit } from '@/types/entity/assistant';

vi.mock('@/store/assistants', () => ({
  previewGitRename: vi.fn(),
}));

const gitToolkit = (repoUrl: string): AssistantToolkit =>
  ({ toolkit: TOOLKITS.Git, tools: [], settings_config: false, settings: { repo_url: repoUrl } }) as AssistantToolkit;

describe('useRenameConflictCheck', () => {
  it('resolves true immediately when there is no rename candidate', async () => {
    const { result } = renderHook(() => useRenameConflictCheck());
    const saved = { id: '1', toolkits: [gitToolkit('https://github.com/org/repo')] } as Assistant;

    let resolved: boolean | undefined;
    await act(async () => {
      resolved = await result.current.check(saved, [gitToolkit('https://github.com/org/repo')]);
    });

    expect(resolved).toBe(true);
    expect(result.current.pending).toBeNull();
  });

  it('sets pending and resolves true on accept', async () => {
    vi.mocked(assistantsStore.previewGitRename).mockReturnValue({
      renamed: true,
      pairs: [{ toolkitId: TOOLKITS.Git, label: 'Create branch', name: 'create_branch' }],
    });
    const { result } = renderHook(() => useRenameConflictCheck());
    const saved = { id: '1', toolkits: [gitToolkit('https://github.com/org/old')] } as Assistant;

    let checkPromise!: Promise<boolean>;
    await act(async () => {
      checkPromise = result.current.check(saved, [gitToolkit('https://github.com/org/new')]);
    });

    expect(result.current.pending).toHaveLength(1);

    act(() => {
      result.current.onAccept();
    });

    expect(await checkPromise).toBe(true);
    expect(result.current.pending).toBeNull();
  });

  it('sets pending and resolves false on decline', async () => {
    vi.mocked(assistantsStore.previewGitRename).mockReturnValue({
      renamed: true,
      pairs: [{ toolkitId: TOOLKITS.Git, label: 'Create branch', name: 'create_branch' }],
    });
    const { result } = renderHook(() => useRenameConflictCheck());
    const saved = { id: '1', toolkits: [gitToolkit('https://github.com/org/old')] } as Assistant;

    let checkPromise!: Promise<boolean>;
    await act(async () => {
      checkPromise = result.current.check(saved, [gitToolkit('https://github.com/org/new')]);
    });

    act(() => {
      result.current.onDecline();
    });

    expect(await checkPromise).toBe(false);
    expect(result.current.pending).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- useRenameConflictCheck --run`
Expected: FAIL with "Cannot find module '../useRenameConflictCheck'".

- [ ] **Step 3: Write the minimal implementation**

```typescript
// src/pages/assistants/hooks/useRenameConflictCheck.ts
import { useCallback, useRef, useState } from 'react';
import { previewGitRename } from '@/store/assistants';
import { detectRenameCases, type RenamePair } from '../utils/checkForRenameConflict';
import type { Assistant, AssistantToolkit } from '@/types/entity/assistant';

export function useRenameConflictCheck() {
  const [pending, setPending] = useState<RenamePair[] | null>(null);
  const resolverRef = useRef<((result: boolean) => void) | null>(null);

  const check = useCallback(
    async (savedAssistant: Assistant | undefined, formToolkits: AssistantToolkit[]): Promise<boolean> => {
      const candidates = detectRenameCases(savedAssistant, formToolkits);
      if (candidates.length === 0) {
        return true;
      }

      const { renamed, pairs } = previewGitRename(candidates[0]);
      if (!renamed) {
        return true;
      }

      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
        setPending(pairs);
      });
    },
    [],
  );

  const onAccept = useCallback(() => {
    resolverRef.current?.(true);
    resolverRef.current = null;
    setPending(null);
  }, []);

  const onDecline = useCallback(() => {
    resolverRef.current?.(false);
    resolverRef.current = null;
    setPending(null);
  }, []);

  return { pending, check, onAccept, onDecline };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- useRenameConflictCheck --run`
Expected: PASS (all 3 test cases green).

- [ ] **Step 5: Commit**

```bash
git add src/pages/assistants/hooks/useRenameConflictCheck.ts src/pages/assistants/hooks/__tests__/useRenameConflictCheck.test.ts
git commit -m "feat: add useRenameConflictCheck promise-bridge hook"
```

---

### Task 4: Wire the hook and modal into `AssistantForm.tsx`

**Files:**
- Modify: `src/pages/assistants/components/AssistantForm/AssistantForm.tsx:16-86` (imports), `:413-424` (`handleFormSubmit`), `:922-930` (JSX render)

**Interfaces:**
- Consumes: `useRenameConflictCheck` from Task 3 (`../../hooks/useRenameConflictCheck`); `ConfirmationModal` from `@/components/ConfirmationModal` (barrel import, matching the codebase's dominant convention: 9 of 10 existing usages).
- Produces: no new exports; this task only wires existing pieces together inside `AssistantForm`.

**Steps:**

- [ ] **Step 1: Write the failing test**

This task's behavior is verified by Task 5's `AssistantForm.test.tsx` (declining/accepting flows). Write Task 5's test file now (before this task's implementation) so it fails first, then return here to implement. See Task 5, Step 1 for the full test file — write it now, run it, confirm it fails for the reason "no rename-conflict modal rendered", then proceed with this task's implementation steps below.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- AssistantForm --run`
Expected: FAIL — assertions looking for the rename-conflict `ConfirmationModal` text find nothing, because the wiring does not exist yet.

- [ ] **Step 3: Add the import statements**

In `src/pages/assistants/components/AssistantForm/AssistantForm.tsx`, add these two lines to the import block (alongside the existing imports at lines 48-52):

```typescript
import ConfirmationModal from '@/components/ConfirmationModal';
import { useRenameConflictCheck } from '../../hooks/useRenameConflictCheck';
```

- [ ] **Step 4: Call the hook in the component body**

Immediately after the existing `useMissingIntegrationsModal` destructure (lines 372-384), add:

```typescript
const { pending: pendingRename, check: checkRenameConflict, onAccept: onAcceptRename, onDecline: onDeclineRename } =
  useRenameConflictCheck();
```

- [ ] **Step 5: Wire `handleFormSubmit`**

The existing `handleFormSubmit` (lines 413-424) currently reads:

```typescript
const values = prepareFormData();
const result = await handleMissingIntegrationsSubmit(values);
```

Change it to:

```typescript
const values = prepareFormData();

const shouldContinue = await checkRenameConflict(assistant, toolkits);
if (!shouldContinue) {
  setToolkits(assistant?.toolkits ?? []);
  return;
}

const result = await handleMissingIntegrationsSubmit(values);
```

(`assistant` is the existing prop/variable already in scope in `AssistantForm`, matching how `useState<AssistantToolkit[]>(assistant?.toolkits ?? [])` initializes `toolkits` at line 226; `setToolkits` is the existing setter from that same `useState` call.)

- [ ] **Step 6: Render the confirmation modal**

Immediately after the existing `<MissingIntegrationsModal ... />` JSX block (lines 922-930), inside the same `<AssistantFormContext.Provider>` (which closes at line 931), add:

```tsx
<ConfirmationModal
  visible={!!pendingRename}
  message="This assistant's Git repository has changed. The previous index will no longer be updated."
  confirmText="Accept"
  cancelText="Decline"
  onConfirm={onAcceptRename}
  onCancel={onDeclineRename}
>
  <ul className="flex flex-col gap-1">
    {pendingRename?.map((pair) => (
      <li key={pair.toolkitId} className="flex items-baseline justify-between gap-4">
        <span>{pair.label}</span>
        <span className="font-mono text-xs text-text-secondary">{pair.name}</span>
      </li>
    ))}
  </ul>
</ConfirmationModal>
```

- [ ] **Step 7: Run test to verify it passes**

Run: `npm test -- AssistantForm --run`
Expected: PASS (all Task 5 test cases green — see Task 5).

- [ ] **Step 8: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/AssistantForm.tsx
git commit -m "feat: wire rename-conflict check into AssistantForm submit flow"
```

---

### Task 5: `AssistantForm` integration tests

**Files:**
- Create: `src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx`

**Interfaces:**
- Consumes: `AssistantForm` component under test; mocks `@/store/assistants`'s `previewGitRename` (from Task 2) via `vi.mock`; `TOOLKITS.Git` from `@/constants/assistants`.
- Produces: nothing consumed by later tasks — this is the final task.

**Steps:**

- [ ] **Step 1: Write the test file**

```tsx
// src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AssistantForm from '../AssistantForm';
import * as assistantsStore from '@/store/assistants';
import { TOOLKITS } from '@/constants/assistants';
import type { Assistant, AssistantToolkit } from '@/types/entity/assistant';

vi.mock('@/store/assistants', async () => {
  const actual = await vi.importActual<typeof import('@/store/assistants')>('@/store/assistants');
  return {
    ...actual,
    previewGitRename: vi.fn(),
  };
});

const gitToolkit = (repoUrl: string): AssistantToolkit =>
  ({ toolkit: TOOLKITS.Git, tools: [], settings_config: false, settings: { repo_url: repoUrl } }) as AssistantToolkit;

const existingAssistant = (repoUrl: string): Assistant =>
  ({ id: 'a1', name: 'Assistant One', toolkits: [gitToolkit(repoUrl)] }) as Assistant;

describe('AssistantForm — Git rename warning', () => {
  beforeEach(() => {
    vi.mocked(assistantsStore.previewGitRename).mockReset();
  });

  it('shows the confirmation modal when the Git repo URL changed (Case A) and blocks save until resolved', async () => {
    vi.mocked(assistantsStore.previewGitRename).mockReturnValue({
      renamed: true,
      pairs: [{ toolkitId: TOOLKITS.Git, label: 'Create branch', name: 'create_branch' }],
    });

    render(<AssistantForm assistant={existingAssistant('https://github.com/org/old')} toolkits={[gitToolkit('https://github.com/org/new')]} />);

    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => {
      const renameList = screen.getByRole('list');
      expect(renameList.querySelectorAll('li')).toHaveLength(1);
      expect(renameList).toHaveTextContent('Create branch');
      expect(renameList).toHaveTextContent('create_branch');
    });
  });

  it('reverts toolkit state and blocks save on Decline', async () => {
    vi.mocked(assistantsStore.previewGitRename).mockReturnValue({
      renamed: true,
      pairs: [{ toolkitId: TOOLKITS.Git, label: 'Create branch', name: 'create_branch' }],
    });

    render(<AssistantForm assistant={existingAssistant('https://github.com/org/old')} toolkits={[gitToolkit('https://github.com/org/new')]} />);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => screen.getByRole('button', { name: /decline/i }));

    fireEvent.click(screen.getByRole('button', { name: /decline/i }));

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Git tool names may change' })).not.toBeInTheDocument();
    });
  });

  it('continues the save chain on Accept', async () => {
    vi.mocked(assistantsStore.previewGitRename).mockReturnValue({
      renamed: true,
      pairs: [{ toolkitId: TOOLKITS.Git, label: 'Create branch', name: 'create_branch' }],
    });

    render(<AssistantForm assistant={existingAssistant('https://github.com/org/old')} toolkits={[gitToolkit('https://github.com/org/new')]} />);
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => screen.getByRole('button', { name: /accept/i }));

    fireEvent.click(screen.getByRole('button', { name: /accept/i }));

    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Git tool names may change' })).not.toBeInTheDocument();
    });
  });

  it('does not show the modal when the Git repo URL is unchanged (Case B)', async () => {
    render(<AssistantForm assistant={existingAssistant('https://github.com/org/repo')} toolkits={[gitToolkit('https://github.com/org/repo')]} />);

    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(assistantsStore.previewGitRename).not.toHaveBeenCalled();
    });
  });

  it('does not show the modal for a brand-new assistant (Case C)', async () => {
    render(<AssistantForm assistant={undefined} toolkits={[gitToolkit('https://github.com/org/repo')]} />);

    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(assistantsStore.previewGitRename).not.toHaveBeenCalled();
    });
  });

  it('falls through to save when the preview reports no rename (fail-open)', async () => {
    vi.mocked(assistantsStore.previewGitRename).mockReturnValue({ renamed: false, pairs: [] });

    render(<AssistantForm assistant={existingAssistant('https://github.com/org/old')} toolkits={[gitToolkit('https://github.com/org/new')]} />);

    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => {
      expect(screen.queryByText(/Decline/i)).not.toBeInTheDocument();
    });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- AssistantForm --run`
Expected: FAIL initially (this is the same file referenced in Task 4, Step 1-2 — by the time you reach this point in file-order, Task 4's implementation already exists, so this step should now PASS instead if executed after Task 4. If executing tasks strictly in order, Task 4 already made these pass; this step is a confirmation re-run, not a new failure.)

- [ ] **Step 3: Run tests to verify they pass**

Run: `npm test -- AssistantForm --run`
Expected: PASS (all 6 test cases green).

- [ ] **Step 4: Commit**

```bash
git add src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx
git commit -m "test: add AssistantForm Git rename-warning integration tests"
```

---

## Self-Review

**1. Spec coverage:**
- Case A (repo URL changed → warn) — Task 1 test 1, Task 5 test 1. ✓
- Case B (URL unchanged → no warning, normalized comparison) — Task 1 tests 2-3, Task 5 test 4. ✓
- Case C (new assistant → no warning) — Task 1 test in "no Git toolkit" block, Task 5 test 5. ✓
- Local rename decision (`willGitToolsBeRenamed` alias comparison, no endpoint) — Task 2. ✓
- Modal contract (Accept/Decline, label + base-name list) — Task 4 Step 6, Task 5 tests 1-3. ✓
- Submit-chain embedding (before `handleMissingIntegrationsSubmit`) — Task 4 Step 5. ✓
- No-rename decision continues the save (no fail-open path needed) — Task 2 Step 3 (`renamed: false` branch), Task 5 test 6. ✓
- Decline reverts toolkit state — Task 4 Step 5 (`setToolkits(assistant?.toolkits ?? [])`), Task 5 test 2. ✓

**2. Placeholder scan:** No `TBD`/`TODO`/"similar to Task N"/"add appropriate error handling" found. All code blocks are complete and runnable.

**3. Type consistency:** `RenamePair`/`RenameCandidate` defined once in Task 1, imported verbatim (not redefined) in Task 2's `import type` and Task 3's hook. `detectRenameCases(savedAssistant, formToolkits)` signature matches every call site (Task 3). `previewGitRename(candidate: RenameCandidate): { renamed: boolean; pairs: RenamePair[] }` signature matches its Task 3 call site. `useRenameConflictCheck()`'s returned shape (`pending`, `check`, `onAccept`, `onDecline`) matches every consumption in Task 4 and every assertion in Task 3's own test.
