---
schema_version: 1
id: workflow-recovery-statuses-ui
parent: workflow-recovery-statuses
repository: codemie-ui
depends_on: [workflow-recovery-statuses-backend]
---
# Execution statuses RECOVERING and NEEDS_TRIAGE — UI — Story

**Date**: 2026-11-02
**Status**: Approved
**Ticket**: EPMCDME-16722
**Parent**: ../../story.md

---

## Context

- Design source: the spec of 2026-10-26 (`FR-20261015-001-recoverable-workflow-execution-spec.md`, cited as a whole). The spec fixes the design; this story does not change it. Parent: `../../story.md` (decisions D1–D16 apply).
- The UI keeps status in a string type, a constants map with a final-status list, and a badge map. AUTHENTICATION_REQUIRED is the precedent in all three.
- The UI has no execution-status filter control. The final-status list decides polling and the Abort button.
- Existing tests run over the final-status list, so a change to that list changes test cases (D11: the list is not changed).

---

## Complexity

**Size**: S (12/36) · **Recommended flow**: sdlc-light

Three UI files with an AUTHENTICATION_REQUIRED precedent, plus a check of every badge-map reader.

---

## Story

**As a** platform operator, **I want** the UI to know the execution statuses RECOVERING and NEEDS_TRIAGE and to show a badge for each, **so that** I can see which execution waits for recovery or for my decision.

---

## Background

The UI shows execution status in the executions list and in the execution info popup, with a badge from one badge map. A status missing in that map gives an empty badge.

---

## Acceptance Criteria

- [ ] Given an execution with the status RECOVERING (or NEEDS_TRIAGE), when the workflow executions list and the execution info popup show it, then each shows a status badge, not an empty one.
- [ ] Given the UI source, when the type check runs, then the execution status type and the status constants include RECOVERING and NEEDS_TRIAGE, and the existing statuses and badges are unchanged.
- [ ] Given an execution with the status RECOVERING or NEEDS_TRIAGE, when the UI decides about polling and the Abort button, then it behaves as for a running execution, because the final-status list is not changed.
- [ ] Given an execution with any of the existing statuses, when the UI shows it, then its badge and behaviour are unchanged.

---

## Out of Scope

- Who sets the statuses and when (the later recovery tasks, EPMCDME-16783 takeover to EPMCDME-16811 NEEDS_TRIAGE operator actions); operator actions (EPMCDME-16811 NEEDS_TRIAGE operator actions).
- The feature flag `features:workflowRecovery` (a later story adds it, D10).
- A new execution-status filter control.
- The UI final-status decision (polling, Abort button) for the new statuses belongs to EPMCDME-16811 NEEDS_TRIAGE operator actions (D14).

---

## Decisions

- D11: Badges and types only; the final-status list is not changed; no new filter control — user (parent D11)
- D12: Style follows precedent: RECOVERING like INTERRUPTED ('pending'), NEEDS_TRIAGE like AUTHENTICATION_REQUIRED ('warning') — proposed by PO (parent D12)
- D14: EPMCDME-16811 NEEDS_TRIAGE operator actions decides the final-status question — user (parent D14)
- D9: String values equal the names — user (parent D9)
- D-UI1 (2026-11-06, during implementation): The scope is wider than D11. In workflow chat, both statuses are running-like, like In Progress: the chat polls them and shows the turn as active. The final-status list stays unchanged. EPMCDME-16811 still owns the later triage changes. Recorded in plan.md — user
- D-UI2 (2026-11-06, code review): D-UI1 changes some paths that In Progress also uses: the latest turn per execution decides liveness, and a workflow stream closed without a final event keeps its partial text and goes to polling. These are intended fixes, and the MR description lists them. All other behaviour of the existing statuses stays unchanged (AC4) — user
- D-UI3 (2026-11-09, qa-gates): The UI harness gives 89 passed, 2 failed. Both failures (Stop tests that expect Continue in an assistant chat) also fail on clean origin/main 42b7dfbb0, because main commit c2844b496 (EPMCDME-16464) limits Continue to workflow chats. They are waived for this MR: the MR description explains them and the branch leaves for review — user

---

## Open Questions

- None
