# EPMCDME-19176 Hide Actor ID on the Audit tab Implementation Plan

**Goal:** Audit tab Values column no longer shows the Actor ID row; the Activity events page keeps it.

**Architecture:** Pure presentation util `getAdditionalAttributeRows` (sole caller `ProjectAuditSection.tsx:169`). `getEventAttributeRows` is not touched.

**Conventions:** Commit per task using the repository's existing convention (subject starts with `EPMCDME-19176: `, lower-case after the colon; never `--no-verify`; never stage `.env` or `docs/`). No push, no MR, no Jira writes.

## Acceptance criteria

- Audit Values has no Actor ID row.
- Who still shows name and email (`getEventActorLabel`, unchanged).
- Other Values rows unchanged; events without actor unchanged.
- Activity events page still shows Actor ID (`ActivityEventsPage.test.tsx:172`, `activityEventPresentation.test.tsx:105`, `:264` stay green).

## Task 1: Failing test for the Audit output

Test-first: yes — `getAdditionalAttributeRows({...event, actor_id: 'user-42'})` must not contain an `Actor ID` row; fails now because the row `{label:'Actor ID', value:'user-42'}` is returned (`activityEventPresentation.tsx:224`).

**Files:**
- Test: `src/utils/__tests__/activityEventPresentation.test.tsx:259-268`

- [ ] Inside `describe('getAdditionalAttributeRows')`, add one `it` after line 262, reusing the local `event` fixture with `actor_id: 'user-42'`. Assert the result still equals `[{ label: 'Note', value: 'hello' }]`. Match the file's existing comment language and style.
- [ ] Run only this file, confirm it fails because the Actor ID row is present (not for an import or syntax error), and quote the failure. Commit the test per convention (e.g. `EPMCDME-19176: add failing test for audit actor id row`) only if the repo's flow allows a red commit. Otherwise commit with Task 2.

## Task 2: Remove the actor_id push from the Audit builder

Test-first: no — covered by the failing test from Task 1.

**Files:**
- Modify: `src/utils/activityEventPresentation.tsx:224`

- [ ] Delete only the `actor_id` push in `getAdditionalAttributeRows` (line ~224). Leave `getEventAttributeRows` (line ~235) and the `actor_id?` type field intact. Run `activityEventPresentation.test.tsx`, `ActivityEventsPage.test.tsx` and `ProjectAuditSection.test.tsx`. All must pass. Commit per convention (e.g. `EPMCDME-19176: hide actor id in audit values`).

## Task 3: Audit component assertion (optional)

Test-first: yes — rendering an audit event with `actor_id` and a named actor: Values has no `Actor ID` text. It fails before Task 2 and passes after, so apply it before Task 2 if included.

**Files:**
- Test: `src/pages/settings/administration/projectsManagement/__tests__/ProjectAuditSection.test.tsx`

- [ ] Add one test in the existing event-rendering style, with an event carrying `actor_id`, `actor_name` and `actor_email`. Assert that `Actor ID` is absent and that the Who cell shows "name (email)". Reuse the file's existing fixtures and mocks. Skip this task if the fixture setup needs more than a few lines. Task 1 already covers the contract.

## Negative-constraint pass

- No refactoring, no other production files, no new dependencies: only Task 2 touches production, one line.
- `getEventAttributeRows` / Activity page must stay: not modified. Guarded by `activityEventPresentation.test.tsx:105`, `:264` and `ActivityEventsPage.test.tsx:172`.
- Strict TDD: Task 1 shows red before Task 2.
- No push, MR, Jira or `.env`/`docs/` staging: none planned.
