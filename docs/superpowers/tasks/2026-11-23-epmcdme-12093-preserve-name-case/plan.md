# EPMCDME-12093 Preserve datasource name case Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Datasource names (Git, SVN, Git FAQ) are sent and saved exactly as typed; integration alias case is pinned by a test.

**Architecture:** Delete the five `.toLowerCase()` calls on the name; the edit URL segment is built from `request.name`, so it then carries the stored name. UI-only; backend untouched.

**Tech Stack:** React, TypeScript, Valtio, Vitest + Testing Library.

**Spec:** none (inline requirements); research in `technical-analysis.md` in this directory.

Commit per task using the repository's existing convention: `EPMCDME-12093: <Capitalised sentence>`. No MR, no commits to main, leave the user's stash alone.

## Acceptance criteria

- [ ] Git (code, summary, chunk-summary), SVN and Git FAQ create requests carry the name exactly as typed (e.g. `My-Repo`).
- [ ] Git and SVN edit requests use the stored mixed-case name in the URL segment and body.
- [ ] A created datasource keeps its case after the list reloads (server value is shown verbatim).
- [ ] An integration alias typed with upper case is saved and listed with that case.
- [ ] Derived values (default alias slug, webhook id, credential_type) are still lowercased; other datasource types are unchanged.

## Global Constraints

- Test templates: `src/pages/dataSources/components/DataSourceForm/hooks/__tests__/useCreateIndex.xwiki.test.ts` (hook), `src/store/__tests__/dataSources.test.ts` (store), `src/pages/integrations/__tests__/NewIntegrationPage.integration.test.tsx` (alias).
- Tests are written here because the user explicitly asked to verify; run only the files touched, one gate at a time (`.ai-run/guides/quality-gates.md`).
- Known risk for handoff, out of scope: backend uniqueness is case-sensitive but ES index name / Git-SVN repo id are lowercased (`sanitize_es_index_name`), so `Foo-Repo` and `foo-repo` in one project pass the check yet share one index.

## Review Focus

- Edit of a Git/SVN row whose stored name is mixed case: PUT URL must contain the stored name unchanged (Task 1 test).
- Git FAQ edit already preserved case; create must match it (Task 2 test).
- Name with digits/underscore/hyphen and capitals (`My_Repo-2`) passes through unchanged.

---

### Task 1: Git and SVN names keep their case

**Files:**
- Modify: `src/pages/dataSources/components/DataSourceForm/hooks/useCreateIndex.ts:184` and `:542` (`name: values.name.toLowerCase()` becomes `name: values.name`; `request.name` already feeds the edit URL at `:199-201` and `:553-557`).
- Modify: `src/store/dataSources.ts:222-226` (`createApplicationGitIndex`) and `:353-357` (`createApplicationSvnIndex`): drop the redundant lowercasing; post `index` as given.
- Test: create `src/pages/dataSources/components/DataSourceForm/hooks/__tests__/useCreateIndex.nameCase.test.ts`; extend `src/store/__tests__/dataSources.test.ts`.

Test-first: yes — with mixed-case name `My-Repo`, `createIndex` calls `createApplicationGitIndex` / `createApplicationSvnIndex` with `name: 'My-Repo'` (currently `my-repo`); in edit mode `updateApplicationIndex` / `updateApplicationSvnIndex` receive `'My-Repo'` as `repoName`; store `createApplicationGitIndex` / `createApplicationSvnIndex` post body `name` is `'My-Repo'`.

- [ ] **Step 1:** Write the hook tests (mock `@/store/dataSources` like the xwiki template; cases: Git create, Git edit URL name, SVN create, SVN edit URL name, `repoIndexType` code/summary/chunk-summary passes name unchanged) and the two store tests (mock `api.post`, assert URL `v1/application/<project>/index[/svn]` and body name).
- [ ] **Step 2:** Run `npx vitest run <the two files>`; expect the new cases to FAIL on lowercase.
- [ ] **Step 3:** Make the four edits above.
- [ ] **Step 4:** Re-run the two files; expect PASS.
- [ ] **Step 5:** Commit.

### Task 2: Git FAQ create keeps the name case

**Files:**
- Modify: `useCreateIndex.ts:248` — call `dataSourceStore.createKBIndexGitFaq(request)` without the `name` override.
- Test: `useCreateIndex.nameCase.test.ts`.

Test-first: yes — Git FAQ create with name `My-Faq` calls `createKBIndexGitFaq` with `name: 'My-Faq'` (currently `my-faq`); Git FAQ edit still sends `My-Faq` to `updateKBIndex` (regression guard).

- [ ] **Step 1:** Add the two tests; run the file; expect the create case to FAIL.
- [ ] **Step 2:** Apply the edit; re-run; expect PASS. Also run `useCreateIndex.xwiki.test.ts` to confirm other types are untouched.
- [ ] **Step 3:** Commit.

### Task 3: Pin integration alias case (and the list reload case)

**Files:**
- Test: `src/pages/integrations/__tests__/NewIntegrationPage.integration.test.tsx` (reuse `fillAndSave`, `mockAPI('POST', 'v1/settings/project', {})`, the Project-save case at `:285`).

Test-first: no — characterization of existing behavior (alias is never lowercased in UI); it passes before and after this change, so no failing test exists. If it fails, stop and report: the alias lowercasing then lives somewhere the research missed.

- [ ] **Step 1:** Add a case that clears the Alias field, types `My-Alias_A1`, saves, and asserts the POST body `alias` is `'My-Alias_A1'` and `integrationsStore.savedRow?.alias` equals it.
- [ ] **Step 2:** Run that file; expect PASS. Commit.

---

## Verification handoff (not tasks; owned by the calling flow's later stages)

Browser/harness check per `.ai-run/guides/testing/local-verification.md`, if the dev stack is available, with the user's wording: (a) create Git, SVN, Git FAQ datasources with mixed-case names plus one integration alias; confirm the name keeps its case after creation and after reloading the list; (b) edit each affected type, including Git/SVN built from a mixed-case name, and confirm the save succeeds and the PUT URL carries the stored name. Record the collision risk above in the MR notes.

## Negative-constraint pass

- "Never force-lowercase names" / rejected "lowercase everywhere with helper text": Tasks 1-2 remove lowercasing; no helper text planned.
- "Do not touch derived values (default alias slug, webhook id, credential_type)": no task edits `utils/settings.ts`, `SettingsForm.tsx` or settings stores.
- "Do not touch other datasource types": only the Git/SVN/Git FAQ branches and two store methods are edited; Task 2 runs the xwiki test.
- "Do not change the backend / collision out of scope": no backend task; risk recorded under Global Constraints.
- "No MR, no commit to main, don't touch the stash": stated in the header; no task does any of these.
