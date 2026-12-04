# EPMCDME-16891 Implementation Plan

**Goal:** Reopening a default-mode (Global) catalog stdio MCP server in an Assistant advances past Next; validation and display read the same catalog value.

**Approach (spec Plan B):** in Global mode `configJson` is seeded from the loaded catalog entry, so the validator and the read-only field read one value. No new store, no second validator input, and seeding lives in one place (`useMCPForm`).

**Conventions:** Commit per task using the repository's existing convention (ticket key EPMCDME-16891). Do not run whole-suite gates; the calling flow owns them. Dir `MCPToolkit/` = `src/pages/assistants/components/AssistantForm/components/Toolkits/MCPToolkit/`. Tests follow `.ai-run/guides/testing/testing-patterns.md`.

**Negative-constraint pass:** no change to codemie, SDKs or the catalog admin UI (no task touches them; T1 stops instead if a backend cause shows). The `url: null` echo is not stripped from display or storage (T4 seeds `JSON.stringify(catalogConfig)` unchanged). Validation message wording and the null-or-blank-url-means-absent rule are untouched (`formSchema.ts`, `validators.ts` get no edits). No second validator input (the schema stays as is). Save payload unchanged (T2 guards `buildServerConfig`). Workflow/skill forms get no tests of their own (shared fix only). No e2e.

---

### Task 1: Reproduce-first capture and shared fixtures

**Files:** create `MCPToolkit/__tests__/mcpFixtures.ts` (the only fixtures file).

- Check for a reachable environment: `curl -sS -m 5 -o /dev/null -w '%{http_code}' http://localhost:5173`, then find the API base and auth in `vite.config.ts` and `.env*`. Use curl against the API only when a base URL and credentials are already available. Do not open a browser and do not store credentials anywhere.
- Capture one `mcp_servers` entry from `GET assistants/id/{id}` for a saved Assistant holding a default-mode catalog stdio server, and the matching `GET v1/mcp-configs/{id}` entry. Redact tokens, user ids and hostnames beyond the sample.
- Export from `mcpFixtures.ts`: the captured Assistant entry, the catalog entry (spec A11 shape: `command:"uvx"`, `url:null`, `args`, `env`, `type:"stdio"`), and derived variants (catalog with neither field, catalog with both, add-from-marketplace server as built at `MCPToolkit.tsx:167-178`).
- **Stop and return `needs_input`, writing no fix and no fixtures, when** no environment or credentials are reachable, **or** the captured entry's `config` is populated or enriched (not null/absent), **or** the null `url` echo itself looks like the cause. A backend cause means the spec and plan are re-gated before any backend work.

Test-first: no — fixture capture only; no behaviour changes.

### Task 2: Guard tests that pass on current code (A2, A3, A7, A8-custom)

**Files:** create `MCPToolkit/__tests__/formSchema.test.ts`; extend `MCPToolkit/__tests__/formHelpers.test.ts` (near `:55-67`).

- `formSchema.test.ts` runs the real `createFormSchema` with the fixtures. Custom mode: neither field fails, both fields fail, command only, url only, and `{command, url:null}` pass (A2, A8 custom). `isCatalogRef: true` skips the command/url and streamable-http tests (A3).
- `formHelpers.test.ts`: `buildServerConfig` for a default-mode catalog reference (`useCustomConfig:false`, `mcp_config_id`) yields no `config` and `use_custom_config:false` (A7).

Test-first: no — these characterise behaviour that already holds and must keep holding; they pass on pre-fix code, which the commit message body records.

### Task 3: RED regression tests through the real form (A1, A3, A4, A5, A6, A8, A9; T5)

**Files:** create `MCPToolkit/__tests__/MCPReopenRegression.test.tsx`.

- Render the real `MCPToolkitForm` (`MCPToolkitForm/index.tsx`), so the real `useMCPForm` seeding, real `createFormSchema`, real `MCPServerConfigStep` and real `MCPConfigSection` all run. Mock only the edges: `@/components/Popup` (as `MCPToolkitFormInlineEnv.test.tsx:87`), `MCPToolkitTest`, `MCPEnvVarsSection`, `MCPToolsSelectionStep` (testid so "Next advanced" is observable), `useEnvVarMode` (validate returns true) and `@/store/mcp` (`getCachedConfig`/`getConfig` return the catalog fixture, or a pending/rejecting promise). Props only, so the tests survive the fix unchanged.
- Cases: Global reopen with `config` null and with `config` absent, Next advances and no config error (A1, T1); add-shaped server and Global reopen of the same catalog config give the same result, and a both-fields catalog entry blocks in both (A4, A8); Custom with an invalid typed copy then switched to Global validates the catalog value (A5); Custom, field cleared, catalog copy written back (contains `url:null`), Next advances (A6); restricted `isCatalogRef` with config absent still advances (A3); loading blocks Next with no config error, load failure shows "Failed to load global configuration" and blocks, a neither-field catalog entry shows the existing message and blocks, and switching to Custom is the exit (A9).
- Run these on the unfixed code first. Expected RED: the Global-reopen, A4, A5 and A9 cases. A3 and A6 pass. Record the per-test result in the commit message body. If the A1 case does not fail on unfixed code, stop and return `needs_input` (mechanism not reproduced).

Test-first: yes — failing test: Global reopen of a catalog stdio server with `config: null` shows the command/url error and does not advance on pre-fix code.

### Task 4: Seed `configJson` from the catalog entry in one place and gate Next

**Files:** create `MCPToolkit/MCPToolkitForm/useCatalogConfig.ts`; modify `MCPToolkit/MCPToolkitForm/useMCPForm.ts:53-85`, `MCPToolkit/MCPToolkitForm/index.tsx:72-78,188-210`, `MCPToolkit/MCPToolkitForm/MCPServerConfigStep.tsx:78-90`; extend `MCPToolkit/__tests__/MCPServerConfigStep.test.tsx`.

- `useCatalogConfig(mcpConfigId)` is the existing fetch from `MCPServerConfigStep.tsx:92-119` moved out, returning `{ catalogConfig, status }` with status `idle | loading | loaded | error`. The initial state is derived synchronously from `mcpStore.getCachedConfig`, so Next cannot slip through before the first effect.
- `useMCPForm` calls it. Add one effect, declared after the reset effect at `:74-78` and with `mcpServer` in its deps so the reset cannot leave `'{}'`. When `mcp_config_id` is set, the config is read-only (`isCatalogRef`, or `useCustomConfig` false via `form.watch`) and status is `loaded`: `setValue('configJson', JSON.stringify(catalogConfig ?? {}, null, 2), { shouldValidate: true })`. When Custom mode is on and the field is empty, `{}` or blank, seed the same value (this replaces `MCPConfigSection.tsx:80-85`). Return `catalogConfigLoading`, `catalogConfigError` (`'Failed to load global configuration'` on error) and `nextBlocked`. `nextBlocked` is true only for non-restricted Global mode (`!isCatalogRef`) while status is `loading` or `error`, so restricted mode behaves as before (A3).
- `index.tsx` passes `nextBlocked` to `MCPServerConfigStep`; its `handleNext` returns before `triggerValidation()` when `nextBlocked`. Step unit test: Next with `nextBlocked` calls neither `triggerValidation` nor `onNext`.
- The Custom to Global toggle behaves as it falls out: Global overwrites `configJson` with the catalog value (A5), so a typed Custom copy is not kept. Say so in the commit body.

Test-first: yes — failing test: the Task 3 Global-reopen, A4 (Global), A5 and A9 cases fail on pre-fix code and pass after this task; the step `nextBlocked` test fails until the prop exists.

### Task 5: Remove the duplicate fetch, seeding and display override

**Files:** modify `MCPToolkit/MCPToolkitForm/MCPServerConfigStep.tsx:92-141`, `MCPToolkit/MCPConfigSection.tsx:42-85,137-141`; update `MCPToolkit/__tests__/MCPConfigSection.test.tsx:106-129` and `MCPToolkit/__tests__/MCPServerConfigStep.test.tsx`.

- Step: delete the local `catalogConfig*` state and effect; take `catalogConfigLoading` and `catalogConfigError` as props from `index.tsx` and pass them on; keep `hasCatalogReference` (`:121`).
- Section: drop the `catalogConfig` prop, the seeding effect and the `JSON.stringify(catalogConfig)` override; the field always shows `field.value`, so display and validation read one value.
- Update the tests that pass `catalogConfig` or rely on the override (`MCPConfigSection.test.tsx:114-129` becomes "shows the seeded `configJson` read-only").

Test-first: yes — failing test: `MCPServerConfigStep` never calls `mcpStore.getCachedConfig`/`getConfig` itself (fails while the local fetch exists); the Task 2 and Task 3 suites stay green.
