---
schema_version: 1
id: recovered-run-token-ui
parent: recovered-run-needs-user-token
repository: codemie-ui
depends_on: [recovered-run-token-backend]
---
# Screens show a run that waits for the user's sign-in token and offer resume — UI

**Date**: 2026-12-02
**Status**: Draft
**Ticket**: EPMCDME-18241
**Parent**: EPMCDME-18224 (decisions D1–D7 apply)
**Parent story file**: ../../story.md

---

## Context

- Repository: `codemie-ui`. The parent story has the full background.
- Reads the cause contract from the backend spec.
- Depends on the backend child: the backend records why the run stopped; this story reads it. SDK PR #75 of S1 adds the status in the SDK.
- Lands in S1: a sub-MR into the UI branch EPMCDME-16767_workflow-recovery-pod-loss (MR !2293), not into main after S1.
- AC10 of the parent: only the user who started the run may resume it from "Authentication required". The screens must not offer the action to others, or must show the refusal.
- AC9 of the parent: after an MCP stop the run now waits; the following steps no longer run. The screens must offer resume after the user signs in to the MCP server.
- The status "Authentication required" is a final status in the UI today (`constants/workflows.ts`). It is not "running" and not "chat active". The workflow details page reads the stop payload as an MCP sign-in request. The chat resume action shows only when the chat has an "interrupted" marker, which this status does not set.
- In short: the status is final in the UI today; the details page reads the stop payload as an MCP sign-in request; the chat resume action depends on an "interrupted" marker.
- The UI lists come from shared config, so one change of the status sets may change several screens.

---

## Complexity

**Size**: M (17/36) · **Recommended flow**: sdlc-standard

UI only: status sets and two screens read the stop cause; shared config may move other screens.

---

## Story

**As a** user who started a workflow that calls services with my sign-in token, **I want** the chat and the workflow page to show that my run waits for me and to offer a resume action, **so that** I can continue the run with one click.

---

## Acceptance Criteria

- [ ] AC1: Given a run is in "Authentication required" because of a missing token, when the user opens the run in the chat or on the workflow page, then both screens show that the run waits for the user and offer a resume action. The screen does not show a sign-in prompt for an MCP server. The screen tells the two causes apart by the cause that the backend stop records. (Parent AC2: UI part.)
- [ ] AC2: Given such a run waits, when the user uses the resume action, then the screen sends the resume request with the user's session and shows the run as running again. (Parent AC3: UI part. The backend continues the run from the same step.)
- [ ] AC3: Given the user does not resume, when time passes, then the screens do not change the run and do not resume it by themselves. (Parent AC8: UI part.)
- [ ] AC4: Given a run is in "Authentication required" because of an MCP sign-in request, when the user opens it, then the screens show it as today (sign-in prompt for the MCP server). Existing tests stay green.

**E2E-1 (after both land)**: a recovered run needs the token -> stops in Authentication required -> chat and workflow page show waiting and resume -> the user resumes -> the run continues from the same step and ends with its normal status.

---

## Out of Scope

- NG1: Cron and webhook triggers.
- NG2: Storing or refreshing the user's sign-in token.
- NG3: Changes to OAuth integrations and MCP authentication through the token store.
- Backend changes and the SDK (dependencies).

---

## Decisions

- D2: Which status does the run get? → The existing "Authentication required" status, no new status — user (brief).
- D3: How does the user continue? → Manual resume with the user's current token — user (brief).
- D4: Where does the run wait? → Without a time limit — proposed by PO.
- D5: Cron and webhook triggers → Out of scope — user (brief).

---

## Open Questions

- Does the recovery record of a run that stopped in "Authentication required" stay claimable for a manual resume? This is closed in the backend child by a run. If the resume is refused, AC2 here fails. The person who takes the story closes this by a run.
- After the stop, does the saved checkpoint hold the stopped step as the next step? This is closed in the backend child by a run. It changes what the screen can promise after resume. The person who takes the story closes this by a run.
