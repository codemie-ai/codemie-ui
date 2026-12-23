---
schema_version: 1
id: cohorts-cohorts-ui
parent: cohort-management
repository: codemie-ui
depends_on: [cohorts-cohort-api]
---
# Cohorts Management Page — Story

**Date**: 2026-12-15
**Status**: Approved
**Ticket**: EPMCDME-19242 (https://jiraeu.epam.com/browse/EPMCDME-19242)
**Parent**: ../../story.md
**Feature**: cohorts

---

## Context

- Project Management is the pattern: a filterable list, and a details page with tabs. User Management is the pattern for choosing users, with its filter bar and selection counter.
- Admin pages live under settings administration with a tab, a route and a page title; the UI has a mock backend that lets the page be built before the API exists.
- No cohort page or data exists in the UI.
- The UI already has a select component; the filters reuse it, adding search and multi-select where it lacks them.
- The parent story's ticket carries the mockup (`mockup.html`) of these screens.

---

## Complexity

**Size**: L (22/36) · **Recommended flow**: sdlc-standard

Four-plus components: cohort list page, details page with three tabs, New cohort page with server-paged user table and select-all-matching, assign-models popup, plus store, filters hook, routes and feature guard. Multi-select filters with search and predefined cohorts were added after this size was set; not re-scored.

---

## Story

**As a** platform admin, **I want** a Cohorts management page that lists the predefined cohorts the data implies, lets me create custom cohorts from users and filters, and lets me assign them allowed models, **so that** I can limit model access for large groups without configuring each user.

---

## Background

The page is drawn as a mockup (see the parent's mockup), then built like Project Management against the admin API from cohorts-cohort-api.

---

## Acceptance Criteria

- [ ] AC1: Given a platform admin, when they open the admin area, then a sidebar entry "Cohorts management" is available and opens a page laid out like the Projects list with a type filter, the four attribute filters and pagination; each filter takes several values and has a search box.
- [ ] AC2: Given the list, then each row shows name (a link), type (Predefined or Custom), country, job title, primary skill, job title group (common value or "Mixed"), members badge and models or "No restriction"; with no cohorts an empty state offers New cohort.
- [ ] AC16: Given Enrichment data, then predefined cohorts are already in the list (for example all Ukraine, all delivery managers, each track), built from the values the data holds and not from a fixed list; their rows have no Delete cohort, and their Overview says the members follow Enrichment automatically.
- [ ] AC17: Given the list, then custom cohorts sit beside the predefined ones as an extra option, and the type filter shows either kind or both.
- [ ] AC3: Given the list, when the admin clicks New cohort, then a create page opens with a name field and the users table, one page at a time (25, 50, 100) with the total.
- [ ] AC4: Given the create page, when the admin searches or sets Country, Job title and Primary skill filters, each with one or more values chosen through a search box (for example Armenia and Belarus), then the table and total update with a loading state, showing users who match any chosen value of a filter and all the filters; Clear All appears only while a filter is active.
- [ ] AC5: Given users ticked one by one, then the counter shows "N selected" and ticks stay across pages; the header checkbox ticks the current page only.
- [ ] AC6: Given a ticked page with more matching users, when the admin chooses "Select all N users", then the counter shows N selected; unticking a row lowers it by one; changing a filter resets this selection to 0 and keeps hand-ticked users.
- [ ] AC7: Given the Create button, then it shows the resulting count and is disabled without a name or users; a duplicate name shows an error; after Create the admin sees a confirmation that the cohort is being created and returns to the list.
- [ ] AC7a: Given a cohort being created, then its row shows a "Creating" status, pending attributes and member count, Assign models and View are limited until it is ready, and when ready the status clears and the admin is told; a failed creation shows "Failed" with the reason, a blank member count and no Assign models; Creating and Failed cohorts can be deleted; readiness and failure are announced by a message that is not stored.
- [ ] AC8: Given a row, when the admin opens its actions menu, then it offers View and Assign models, and Delete cohort (with a confirmation) for a custom cohort only.
- [ ] AC9: Given Assign models in the row menu, then a popup with the model table (search, provider, premium only, selected only) opens pre-filled for that cohort; saving an empty list is blocked and a failed save keeps the previous assignment with an error.
- [ ] AC10: Given a cohort name or View, then a details page opens with tabs Overview, Members and Models.
- [ ] AC11: Given Overview, then it shows the type, attributes, member count and the rules (platform, then cohort, then project; intersection across cohorts) with a worked example.
- [ ] AC12: Given Members, then a read-only list is shown, paged with a total and searchable.
- [ ] AC13: Given Models, then the admin can Edit, Save and Clear the list inline; Clear shows "No restriction".
- [ ] AC14: Given a user who is not a platform admin, then the page is not shown and direct access is refused.
- [ ] AC15: Given a load error, then an error with Retry is shown.

---

## Out of Scope

- NG1: Storage, API and enforcement (children cohorts-cohort-api and cohorts-cohort-enforcement).
- NG2: Budgets; editing a custom cohort's members after creation; renaming; hiding, deleting or editing predefined cohorts.
- NG3: Access for project admins or other roles.

---

## Decisions

- D1: Look → list like Projects, details page with Overview, Members, Models (parent D6) — user
- D2: Choosing users → ticking like User Management, or independent Country, Job title, Primary skill filters with AND, plus Select all N (parent D8) — user
- D3: The browser sends filters and exceptions, not a list of users (parent D11) — user concern; design proposed by PO
- D4: Access → platform admins only (parent D5) — user
- D5: Two kinds of cohort, predefined from Enrichment and custom as an extra option (parent D17–D20) — user; live membership and identity proposed by PO
- D6: Filters take several values with search, reusing the existing select component (parent D21) — user
- D7: Sidebar label → "Cohorts management" (parent D22) — user

---

## Constraints

- Depends on cohorts-cohort-api for the contract (reference only); until it lands, the page can be built against sample data.
- The member list and the users table show personal data; platform admins only.

---

## Open Questions

- None
