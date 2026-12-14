# Shared uses label on assistant and workflow cards — Story

**Date**: 2026-11-30
**Status**: Approved
**Architecture review**: intent, 2026-11-30, fe10303ef7d4
**Ticket**: EPMCDME-18070

---

## Context

- The global assistant card builds its own uses label: compact count in the line ("1.2K uses"), exact count in a hover tooltip and in the accessible label ("1,200 total uses"). The tooltip is a separate older mechanism used only here.
- The global workflow card has a different, older label: the raw uncompacted number with the wording "N total uses". It has no exact-count tooltip and no accessible label.
- A shared uses label that does what the assistant card does is used by the hosted application card. It was delivered by EPMCDME-17242, which has been squash-merged into `main`, so this work builds on `main`.
- The shared label expects a real number. The assistant count can arrive as a string, and the workflow count can be missing, so each card has to supply a number.
- The details-page header text ("N total uses", lowercase "1.2k") is a separate mechanism for the same metric and stays as it is.

---

## Complexity

**Size**: S (12/36) · **Recommended flow**: sdlc-light

Two small presentational components switch to an existing shared label, two files are deleted and a handful of tests change, with no store, API or type involvement.

---

## Story

**As a** user browsing the assistants and workflows marketplace, **I want** the uses count on global assistant and workflow cards to look and behave the same way **so that** I can read popularity at a glance and get the exact figure on hover or from a screen reader.

---

## Background

The same metric ("how many people use this") is shown three different ways across marketplace cards. Workflow cards print the full raw number with no way to see it compactly, and assistant cards carry their own tooltip logic that duplicates what the shared label now does. Moving both cards onto the shared label removes the duplicate and makes the marketplace consistent.

---

## Acceptance Criteria

- [ ] AC1: Given a global assistant with N uses, when its card renders, then it shows the shared uses label with the diagram icon and a compact "N use(s)" caption, and the assistant card no longer builds its own tooltip for that label.
- [ ] AC2: Given a global workflow with N uses, when its card renders, then it shows the shared uses label with the compact caption instead of "N total uses" (1200 shows "1.2K uses").
- [ ] AC3: Given either a global assistant card or a global workflow card, when the label renders, then the exact "N total use(s)" text (for example "1,200 total uses") is in the tooltip content and in the accessible label.
- [ ] AC4: Given a global assistant or workflow with a count of 0 or 1, when its card renders, then the caption reads "0 uses" or "1 use" and the exact text reads "0 total uses" or "1 total use".
- [ ] AC5: Given a global assistant whose count arrives as a string (for example "1"), when its card renders, then it reads "1 use" and "1 total use", the same as for the number 1.
- [ ] AC6: Given a global workflow with no use count, when its card renders, then it shows "0 uses" and no error occurs.
- [ ] AC7: Given a shared or not-shared assistant, when its card renders, then its status label looks and behaves exactly as before.
- [ ] AC8: Given a private (non-global) workflow, when its card renders, then no uses label is shown, as before, and the test for this checks the label's absence by its new compact form ("N uses" text or the status role inside the card), not by the old "total uses" text, so it fails if the label wrongly appears.
- [ ] AC9: Given the old workflow uses label and its test, when the change is complete, then both are removed and nothing in the source still refers to them.
- [ ] AC10: Given the change, when lint, type check and the affected unit and integration tests run, then they all pass. This includes a new unit test showing that a global workflow card displays the shared label.

---

## Out of Scope

- NG1: The assistant details page and the hosted application details header text ("N total uses"), which use a different format.
- NG2: Skills, MCP servers, katas and other cards, which show different metrics.
- NG3: Any backend, API, store or data-type change.
- NG4: Changes to the shared uses label itself, which is delivered by EPMCDME-17242.
- NG5: Historical task documents outside the source tree that still mention the old workflow label.

---

## Decisions

- D1: What caption does the workflow card use? → the compact "N uses" instead of "N total uses" — user (decision from the reporter, ticket EPMCDME-18070)
- D2: Where does the work build from? → originally on top of the remote branch `EPMCDME-17242_frontend`, because the shared label was not on `main` yet — user (ticket EPMCDME-18070). Superseded: EPMCDME-17242 was squash-merged into `main` (`4a49cffbe`) and this work was rebased onto `main`, so the merge request has no ordering constraint against it
- D3: Does the landing order against QA subtask EPMCDME-17924 matter? → No. This story covers EPMCDME-18070 only and records no ordering constraint with 17924 — user
- D4: Is the tooltip placement and styling change on the assistant card (from the old top-placed tooltip to the global one) and the narrower icon gap on the workflow card accepted? → yes, both are named as accepted risks in the ticket — user (ticket EPMCDME-18070)
- D5: How is the private-workflow "no label" check kept meaningful? → the existing text check for "total uses" can no longer fail once the caption is "N uses", so AC8 requires checking for the compact form instead — proposed by PO: architecture review (AR-1)

---

## Open Questions

- None
