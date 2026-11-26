---
schema_version: 1
id: project-admin-budget-management
mode: single
repository: codemie-ui
children: []
---

# Project Admin Enforcement Switch with Confirmation — Story

**Status**: Approved
**Architecture review**: intent, 2026-11-19, 4bef18b300b2
**Ticket**: EPMCDME-14332
**Source**: Jira EPMCDME-14332 description (approved SDLC story), copied into the run on 2026-11-21

---

## Context

- The ticket's original "current state" is out of date. Since it was written, EPMCDME-13959, EPMCDME-13962, EPMCDME-15234 and EPMCDME-16071 gave project admins: editing the platform / CLI / premium-models split of their own project's budget, setting and clearing individual member limits, and bulk member limits. Maintainer-only actions (create, delete, change total, reset, rebalance) stay maintainer-only, and audit records the acting user on all of these.
- Project admins can already switch member limit enforcement for their own project through the API. The change is saved, member limits are re-applied, and the change is audited, the same as for a maintainer.
- The project edit form shows the enforcement switch to maintainers only. Project admins do not see it.
- No role gets an explanation or a confirmation step when enforcement is turned ON or OFF. The switch applies on save without a warning.
- The enforcement switch sits in the project edit form together with name, description and cost center. The form resends the current value of the switch on every save.

---

## Complexity

**Size**: S (13/36) · **Recommended flow**: sdlc-light

One UI component (project edit form) plus small caller wiring and tests in `codemie-ui`; the API already allows the change, and the existing confirmation dialog pattern is reused.

---

## Story

**As a** project admin, **I want** to turn member limit enforcement on or off for my project from the project screen, and to understand the effect before it applies, **so that** I can react to my team's needs without waiting for a maintainer and without blocking or unblocking people by accident.

---

## Background

Project admins already manage how their project's budget is split and which members get fixed limits. The last missing piece is the enforcement switch: the API allows it, but the screen hides it, so project admins still have to ask a maintainer. Turning enforcement on or off changes who gets blocked, right away, and nobody — maintainer or project admin — is told this before it happens.

---

## Acceptance Criteria

- [ ] AC1: Given a project admin opens the edit form of a project they administer, or a global admin opens the edit form of any project, when budget management is enabled, then the member limit enforcement switch is visible and can be changed, the same as for a maintainer.
- [ ] AC2: Given a maintainer, global admin or project admin turns enforcement OFF and saves, when the change is about to apply, then an explanation is shown first: members are no longer capped one by one and can draw on the full project budget; the project budget cap still applies; spend is still tracked per member; members with their own fixed limit stay capped. The change applies only after the user confirms.
- [ ] AC3: Given a maintainer, global admin or project admin turns enforcement ON and saves, when the change is about to apply, then an explanation is shown first: each member is capped at their own limit — their share of the project budget, or their fixed limit if they have one; members already over their limit are blocked right away. The change applies only after the user confirms.
- [ ] AC4: Given the user confirms the explanation, when the save completes, then the new enforcement setting is stored, member limits are re-applied, and the change is recorded in the audit log with the acting user, the same as a maintainer's change today.
- [ ] AC5: Given the explanation is shown, when the user cancels, then nothing is saved, member limits are not re-applied, and the edit form stays open with the switch back at its stored value.
- [ ] AC6 (negative): Given a maintainer, global admin or project admin saves the project edit form without changing the enforcement switch, when the save completes, then no enforcement explanation is shown.
- [ ] AC7 (negative): Given a user who is not a maintainer, not a global admin and not an admin of this project, when they view or edit the project, then the enforcement switch is not offered, and a direct attempt to change it is rejected with a permission error and changes nothing.

---

## Out of Scope

- NG1: Distribution editing, member limits (single and bulk), maintainer-only budget actions and their audit — already delivered by EPMCDME-13959, EPMCDME-13962, EPMCDME-15234, EPMCDME-16071.
- NG2: Showing how many or which members will be blocked when enforcement turns ON.
- NG3: Any change to what enforcement does (who is capped, how limits are calculated, re-sync behaviour).
- NG4: Per-category or per-member enforcement switches; a maintainer lock on the switch.
- NG5: Notifications or approval flow for enforcement changes.
- NG6: Global budgets and the platform-wide budgets screen.

---

## Decisions

- D1: Should the ON explanation show how many members will be blocked right away? → No; a general warning that members over their share are blocked right away — user
- D2: Which items of the original ticket stay? → Only the enforcement switch for project admins and the confirmation explanation; the rest is already delivered and dropped — user
- D4: What does Cancel on the explanation do to other edits in the same form? → Nothing is saved; the form stays open with the switch back at its stored value, so the user can save the other edits without the enforcement change — proposed by PO: architecture review (AR-2)
- D5: Should global admins who are not maintainers see the switch and its explanation on screen? → Yes, the same as project admins; the screen matches what the API already allows — user
- D3: Where the switch and the explanation live on screen, and the exact wording → left to developers, keeping the meaning of AC2 and AC3 — proposed by PO: business questions only

---

## Open Questions

- None

---

## Constraints

- Repository: `codemie-ui` changes the screen. `codemie` already accepts the enforcement change from project admins; its role checks are reused, not changed (technical-analysis.md §2, Purpose B).
- Landing order and owner approvals: not found in workspace `CLAUDE.md`.
