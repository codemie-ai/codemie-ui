# Single-Agent Code Review

## decision
**request-changes**

## confidence
**high**

## findings

### [high] New/clone/template assistants can be treated as saved assistants

**Evidence:** `src/pages/assistants/utils/checkForRenameConflict.ts:64-76` only rejects a falsy assistant object; it does not require a persisted ID. `src/pages/assistants/NewAssistantPage.tsx:86-113` deliberately builds clone/template assistants with `id: ''`, then passes that object to `AssistantForm` at `:198-205`. A clone/template with selected Git tools and a changed repository URL therefore enters Case B, calls the preview endpoint, and can block a create flow even though the spec requires new assistants to skip preview. The form test at `src/pages/assistants/components/AssistantForm/__tests__/AssistantForm.test.tsx:284-299` covers only `assistant={undefined}`, not the production `id: ''` shape.

**Required fix:** gate detection on a non-empty persisted assistant ID (or pass no saved assistant for create/clone/template flows), and add a production-shaped regression test.

### [low] Added design artifact documents an invalid preview API call

**Evidence:** `docs/superpowers/specs/2026-09-03-epmcdme-14672-git-tools-rename-warning-design.md:89-96` shows `.post('/v1/assistants/git/rename-preview', { skipErrorHandling: true }, { pairs })`, but `src/utils/api.ts:154-155` defines the second argument as the request body and the third as options. This contradicts the approved task spec and the implemented store call at `src/store/assistants.ts:1070-1074`, and would send the wrong payload if copied.

**Required fix:** correct or remove the stale added design snippet so the tracked design documentation matches the approved request contract.

## strengths

- Detection covers repository URL change, Code-data-source → repository, repository → Code-data-source, selected Git tools, and the specified trim/trailing-slash/`.git`/case normalization.
- API work stays behind the existing store/API boundary, maps the snake-case response, and fails open with the repository toaster behavior.
- The hook filters unchanged pairs, prevents concurrent checks, and clears pending/in-flight state on accept and decline.
- The submit check precedes the established missing-integration flow; focused tests cover accept, decline/restoration, retry, and missing-integration continuation.
- No new dependency, route, HTML sink, redirect, secret, or cross-window security surface was introduced.

## verification gaps

- No real backend endpoint contract test or browser-level verification of the rendered modal in edit/chat/clone/template flows; current store/form tests mock the endpoint and use synthetic form fixtures.
- No rename-specific integration suite; the full integration project passed but does not exercise this feature.
- Commands run after `npm ci`: `npm run typecheck` passed; `npm run lint` passed; focused unit run passed **4 files / 24 tests**; `npm run test:integration` passed **40 files / 500 tests, 1 skipped**. Vitest emitted the sandbox `WebSocket listen EPERM` warning and existing fixture stderr; no test failure resulted. `npm ci` completed dependency installation, although Husky's prepare step could not lock `.git/config` in the sandbox.

single-agent fallback; nested fan-out unavailable
