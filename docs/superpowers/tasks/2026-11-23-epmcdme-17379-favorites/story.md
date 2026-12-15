---
schema_version: 1
id: hosted-apps-favorites
mode: single
repository: .
---

# Hosted Apps Favorites — Story

**Date**: 2026-11-17
**Status**: Approved
**Architecture review**: intent, 2026-11-17, bbc4a45107e9
**Ticket**: —

---

## Context

- Assistants, workflows and skills share one favorites store: each user's preferences hold a list of favorite IDs per entity type. A shared star button toggles a favorite by saving the whole favorites document back. The shared Favorites page and the per-section "Favorites" tabs list them.
- Hosted apps have no favorites at all: no star on the card or details page, no Favorites page section, no docs. In the catalog a user sees only apps they can read: their own, their project's, the marketplace, shared ones and named grants. Only active apps are listed, and a suspended app is visible only to the people who manage it.
- Hosted apps are access-sensitive (private, granted, suspended, purged), so a favorites list must not show apps the user can no longer read.

---

## Complexity

**Size**: L (22/36) · **Recommended flow**: sdlc-standard

Access-aware listing of hosted apps across backend, UI and docs. The user chose not to split the story; it is delivered as one story in three repositories, in the landing order under Constraints.

---

## Story

**As a** CodeMie user who works with several hosted apps, **I want** to mark hosted apps as favorites and find them on my Favorites page **so that** I can get back to the apps I use most without searching the catalog.

---

## Background

Users already favorite assistants, workflows and skills and open them from one Favorites page. Hosted apps are a growing catalog with no such shortcut, so users have to search or browse tabs every time.

---

## Acceptance Criteria

- [ ] AC1: Given a user who can see a hosted app in the Applications catalog, when they click the star on its card, then the app is added to their favorites and the star shows as active on the card and on the app's details page.
- [ ] AC2: Given a user viewing a hosted app's details page, when they click the star, then the favorite state toggles, and the card in the catalog shows the same state after a reload.
- [ ] AC3: Given a user with favorited hosted apps, when they open the Favorites page, then a "Hosted apps" section lists those apps as cards, consistent with the catalog cards, and the list can be paged.
- [ ] AC4: Given a hosted app in the user's favorites, when they un-star it on the card, details page or Favorites page, then the existing removal confirmation is shown, and on confirm the app disappears from the Favorites list.
- [ ] AC5 (negative): Given a favorited hosted app that the user can no longer read (access revoked, made private, deleted or purged, or suspended when the user does not manage it), when they open the Favorites page, then the app is not listed and nothing reveals that it exists.
- [ ] AC6 (edge): Given a favorited hosted app that is suspended and still readable by the user because they manage it (its creator, a project admin or a platform admin), when they open the Favorites page, then it is listed with the same "Suspended" mark the catalog shows.
- [ ] AC7 (negative): Given a user who is not the owner of a preferences record and not an admin, when they request another user's hosted app favorites, then access is denied, as for other favorites today.
- [ ] AC8: Given existing favorites for assistants, workflows and skills, when hosted app favorites are added and used, then the existing favorites are unchanged and still listed and toggled as before.
- [ ] AC9 (feature flags): Given the hosted applications feature is disabled, when the user opens the Favorites page, then no "Hosted apps" section appears and no star is shown for hosted apps. The existing favorites flags keep gating the Favorites page as today. When hosting is disabled or not ready, the hosted favorites list API answers 403 FEATURE_DISABLED, like other hosted endpoints, while assistant, workflow and skill favorites keep working. The Applications → Favorites tab follows the same rule: it is hidden, and its route redirects to /apps, when either favorites flag is off, the account is external, or hosting reports no view capability.
- [ ] AC10: Given the user guide and FAQ pages about favorites, when this story ships, then they describe favoriting hosted apps, and the feature-configuration doc no longer says favorites cover only assistants, skills and workflows. The user guide also describes the Favorites tab under Applications.

---

## Out of Scope

- NG1: ~~A "Favorites" filter or tab inside the Applications catalog.~~ Superseded by D-PO (below): the Applications → Favorites tab is built in this story.
- NG2: Automatically cleaning up favorites that point to deleted or purged apps (they are only hidden).
- NG3: Favorites for other entity types (datasources, integrations and others).
- NG4: Pinning hosted apps, the way assistants can be pinned.
- NG5: Test-harness (API/e2e) coverage. The harness has no favorites or hosted-apps suites today.
- NG6: Keeping both changes when a user edits favorites in two tabs at once. Hosted app favorites behave like other favorites today, where the later change wins (known limitation).

---

## Decisions

- D-PO: Is there a Favorites tab inside Applications? → Yes. The PO review ordered it, and it is built (`applicationsRoutes.ts`, `router.tsx`). It lists the same favorites as the Hosted apps tab on the Favorites page — PO review
- Follow-up: a type-driven favorites mechanism (generic toggle, star-state and paging hooks driven by one description per favoritable type, one shared filter bar) is deferred. Owner and ticket: to be assigned.

- D1: Where do hosted app favorites appear? → A star on the hosted card and on the details page, plus a "Hosted apps" section on the shared Favorites page — user
- D2: What does the user see when a favorited hosted app becomes unavailable? → Unreadable or deleted apps are hidden without revealing they exist. Suspended apps the user can still see show the catalog's "Suspended" mark — user
- D3: Is the hosted favorites list ordered the same way as other favorites? → Yes, most recently updated first — proposed by PO: keeps it consistent with existing favorites lists (technical-analysis.md §2 Purpose B)
- D4: Which feature flags gate it? → The existing favorites flags plus the hosted applications flag; no new flag — proposed by PO: both mechanisms are already flag-gated (technical-analysis.md §5)
- D5: When an admin opens another user's hosted favorites, whose access does the filter use? → The target user's, so the admin sees exactly what that user sees and nothing beyond it — proposed by PO: matches who can already view another user's favorites today: the user themself or an admin (technical-analysis.md §2)
- D6: Who sees a suspended app in favorites? → Only the people who manage it (its creator, a project admin or a platform admin), with the "Suspended" mark. For everyone else it is hidden. — user (architecture review AR-1)
- D7: What does the hosted favorites API return when hosting is off? → 403 FEATURE_DISABLED, like other hosted endpoints — user (architecture review AR-2)
- D8: Concurrent edits from two tabs → today's behaviour is accepted, and the later change wins — user

---

## Constraints

- Landing order: backend (`codemie`) before UI (`codemie-ui`), because the UI depends on the backend accepting hosted app favorites. Docs (`docs`) ship with or after the UI. Source: technical-analysis.md §2 "Decisions Already in the Code"; no landing-order rule found in `AGENTS.md`.
- Owner approvals: none found in `AGENTS.md` / `CLAUDE.md`.
- End-to-end check: favorite a hosted app on its card, see it on the Favorites page, revoke access, and confirm it disappears.

---

## Sources

- `codemie/.claude/worktrees/hosted-apps-favorites-95c543` · repository (affected)
- `codemie-ui/.claude/worktrees/hosted-apps-favorites-922a60` · repository (affected)
- `docs/.claude/worktrees/hosted-apps-favorites-9849ae` · repository (affected, documentation only)
- `codemie-test-harness/.claude/worktrees/hosted-apps-favorites-12d4ea` · repository (not affected)

---

## Open Questions

- None
