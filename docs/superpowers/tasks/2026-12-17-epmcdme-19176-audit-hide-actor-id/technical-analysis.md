# Technical Research

**Task**: project audit values actor
**Generated**: 2026-12-17
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-19176 (Bug) — Project Audit tab: Actor ID is shown in the Values column, duplicating the Who column.

Ticket description: The Audit tab on the project details page shows the actor's Actor ID in the Values column. The Who column already shows the actor's name and email, so the Actor ID is a duplicate and adds no information. The Actor ID should be removed from the Values column. Related: EPMCDME-17817 (closed); the team decided to hide this value.

Acceptance criteria:
1. The Values column for audit events does not show the Actor ID.
2. The Who column still shows the actor's name and email.
3. Other Values entries (field-level changes, Domain when it differs from Area, and other non-technical attributes) are unchanged.
4. Events without an actor are displayed as before.

Known facts and scope: The Actor ID row for the Audit tab is added in getAdditionalAttributeRows in src/utils/activityEventPresentation.tsx. The same row in getEventAttributeRows is used by the Activity events page and MUST stay. Planned change: remove only the actor_id push from getAdditionalAttributeRows. No refactoring, no other files, no new dependencies. The existing ActivityEventsPage test that checks actor_id in the expanded row must stay green.

---

## 2. Codebase Findings

### Existing Implementations
Purpose: show the actor's Actor ID on the Audit tab (Values) and on the Activity events page.
- `src/utils/activityEventPresentation.tsx:224` — `getAdditionalAttributeRows` pushes `{ label: 'Actor ID', value: event.actor_id }` when `event.actor_id` is set, after the attribute rows. It excludes `updated_fields`, `SERVICE_ATTRIBUTE_KEYS` (`correlation_id`, `currency`), `previous_*`/`new_*` keys of updated fields, and `budget_category` when a category row exists (lines 213-220). Sole caller: `ProjectAuditSection.tsx:169` (`getAuditAttributeRows`, lines 168-180). That function relabels rows with `formatAuditFieldLabel` and prepends a `Domain` row unless the domain is redundant with the Area (`DOMAIN_AREAS`). The Audit Who column uses `getEventActorLabel` (`activityEventPresentation.tsx:59`) -> "name (email)", else name or email, else "system". It does not depend on the Actor ID row.
- `src/utils/activityEventPresentation.tsx:235` — `getEventAttributeRows` has the same push. It does not filter any keys. Sole production caller: `ActivityEventsPage.tsx:103` (`renderExpandedRow`, lines 102-118). That function renders each row as `label: value`, keyed by label.
- Shared type `PresentableActivityEvent` (`activityEventPresentation.tsx:28`) carries `actor_id?`. It is used by both paths.

### Decisions Already in the Code
- Audit and Activity events use separate row builders. The Audit builder already hides plumbing keys (`SERVICE_ATTRIBUTE_KEYS`, comment at line 99: "hidden from the Audit output only"). `activityEventPresentation.test.tsx:264` pins that `getEventAttributeRows` stays unchanged. Convention: the Audit output is trimmed, the Activity output is not.

### Task Statements Checked Against the Code
- "Actor ID row for the Audit tab is added in getAdditionalAttributeRows" — holds (`activityEventPresentation.tsx:224`).
- "Same row in getEventAttributeRows is used by the Activity events page and must stay" — holds (`:235`, `ActivityEventsPage.tsx:103`). Keeps that mechanism in place; its consumers are the ActivityEventsPage expanded row and the tests listed in section 4.
- "Remove only the actor_id push from getAdditionalAttributeRows; no other files" — holds. There is one caller, and `actor_id` stays on the type and in the other function.
- "Existing ActivityEventsPage test checking actor_id must stay green" — holds. `ActivityEventsPage.test.tsx:172-190` asserts `a1` in the expanded row through `getEventAttributeRows`.

### Consumers of Changed Contracts
Contract: the return value of `getAdditionalAttributeRows` (searched by name across `src`).
- `ProjectAuditSection.tsx:169` — the only production consumer. It maps rows, so it does not depend on an Actor ID row being present.
- `activityEventPresentation.test.tsx:261` and `:285` — expectations on this function. Neither passes `actor_id`, so neither asserts the Actor ID row.
- No other consumers found.

### Architecture and Layers Affected
Utility/presentation layer (`src/utils`) only. The UI components stay unchanged.

### Integration Points
`ProjectDetailsPage` -> `ProjectAuditSection` -> `getAuditAttributeRows` -> `getAdditionalAttributeRows`.

### Patterns and Conventions
Pure functions covered by table-style unit tests.

---

## 3. Documentation Findings

### Guides and Architecture Docs
No audit-specific guides found (`.ai-run/guides/**/*audit*` has no matches). Conventions come from the code.

### Architectural Decisions
The comment at `activityEventPresentation.tsx:99` records Audit-only hiding of plumbing keys. No ADR found.

### Derived Conventions
As in section 2.

---

## 4. Testing Landscape

### Existing Coverage
- `src/utils/__tests__/activityEventPresentation.test.tsx` — `getEventAttributeRows` cases, including the `actor_id` push (`:105-111`, expects `[{label:'Actor ID', value:'user-42'}]`); `getAdditionalAttributeRows` describe (`:246-268`) and `:285`. No test covers `actor_id` for `getAdditionalAttributeRows`.
- `src/pages/settings/administration/projectsManagement/__tests__/ProjectAuditSection.test.tsx` — the `actor_id` matches (`:187`, `:516`, `:552`, `:565`) are the actor filter params. No assertion on an Actor ID row in Values was found.
- `src/pages/settings/administration/__tests__/ActivityEventsPage.test.tsx:172-190` — expanded row shows `a1`. `ActivityEventsPage.dateFormat.test.tsx` also exists.

### Testing Framework and Patterns
Vitest and Testing Library (`render`, `screen`, `userEvent`). The presentation tests use a shared `base` event fixture.

### Coverage Gaps
No test pins the absence or presence of the Actor ID row for the Audit output.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
None relevant.

### Feature Flags and Deployment Concerns
None found.

---

## 6. Risk Indicators

- Existing mechanism kept in place: `getEventAttributeRows` Actor ID push (`activityEventPresentation.tsx:235`) for the Activity events page. See section 2, Task Statements.
- Speculative: the duplicated push in two functions means the change touches one of two similar lines. Tests at `activityEventPresentation.test.tsx:105` and `ActivityEventsPage.test.tsx:172` guard the other one.
- No existing test covers the Audit Actor ID case. A new test would be needed to show the failing state under TDD (Speculative).
- Low risk: one consumer, no types or API changes.

---

## 7. Summary for Complexity Assessment

The change touches the utility layer: one line in `src/utils/activityEventPresentation.tsx` (`getAdditionalAttributeRows`, line 224). It has a single consumer, `ProjectAuditSection.tsx:169`, so the change surface is one production file.

There is no novelty. The code is a pure function with a sibling function that must stay as it is. Existing tests cover both builders. They already pin that `getEventAttributeRows` is unchanged, and the ActivityEventsPage test guards the Activity page. No test currently asserts the Audit Actor ID behaviour, so a test is needed to drive the fix.

Key risk: accidentally removing the push from `getEventAttributeRows`. Both pushes are identical in form, so the check is that tests `activityEventPresentation.test.tsx:105` and `ActivityEventsPage.test.tsx:172` stay green.

---

## 8. External References

None named by the task.
