# EPMCDME-16078 — Design: service accounts in a project (budgets & analytics for project managers)

## Problem

Project managers need to see the service accounts (Keycloak CLIENT_IDs, e.g. `api-scor-gits` in project `SCOR-GITS`) used in the projects they manage, along with their budget settings and usage/spend. Users who do not manage the project must not see them.

Out of scope: linking a service account to a project (done by Support/admin), dedicated per-account budgets (accounts sit on the project budget), new roles or permissions.

## What already exists

A service account is an ordinary CodeMie user with `user_type = 'service_account'` and an ordinary project membership (`user_projects`). So:

| Need | Existing capability |
|---|---|
| List project members | Members tab → `GET /v1/admin/users?filters={"projects":[P]}`; filter `user_type` already supported |
| Budget settings + spend | Members tab "Budget Allocations" column ← `GET /v1/analytics/project-member-spending` (project-admin scoped; `$0` rows for no usage; works without LiteLLM) |
| Usage analytics | Analytics page `/analytics?projects=P&users=<ids>`, row-scoped by `AccessFilter` (project admin sees all users of projects they administer) |
| Deny non-managers (budgets/analytics) | `is_application_admin(project)` checks on budget and analytics endpoints |

Gaps:
1. The UI cannot distinguish service accounts (`UserType = 'regular' | 'external'`); there is no way to isolate them or open analytics for them as a group.
2. `GET /v1/admin/users` requires only sign-in: any user can list another project's members, including its service accounts (conflicts with AC4/AC5).

## Design

### UI — "Account type" filter on the Members tab

```
[Search] [Role ▾] [Budget usage ▾] [Account type ▾]
                              [✕ 2 selected | Bulk Actions ▾]
                                             ├ View analytics ↗
                                             ├ Change Role
                                             ├ Override budgets
                                             ├ ───────────
                                             └ Unassign from Project
│☑ api-scor-gits [Service account] │ Platform $12 / $300 │ ⋮ View analytics
│☑ api-other     [Service account] │ CLI       $0 / $600 │
```

- **"Account type" multi-select** (Regular User, Service Account) in the filter row, styled like Project Role / Budget usage. Nothing selected (default) or both selected → every account, i.e. current behaviour. Only Service Account → server-side `user_type: 'service_account'`. Only Regular User → client-side exclusion of service accounts via the fetch-all path, so pagination/total/select-all stay correct. Clear All resets it.
- **Badge** "Service account" label on matching rows.
- **Budgets/spend** unchanged: existing Budget Allocations column (shown to project admins / maintainers as today).
- **Analytics** stay on the Analytics page (the Members tab is a membership list, not a dashboard):
  - row menu "View analytics" (existing) → project + that account;
  - **Bulk Actions → "View analytics"** (new, first item) → project + all selected members. A manager can select several service accounts (or mix them with users) and compare them on one Analytics page.
  - Same gating as the existing row action: enterprise edition, caller can manage the project (bulk bar is already shown only then), disabled until project budgets are loaded (they define the analytics period).
  - Opens in the same tab like the row action; selection is not cleared.
- **Empty states**: accounts without usage show `$0.00`.

### Backend — users list authorization

`GET /v1/admin/users`: callers who are not admin, maintainer or auditor get **403** when `filters.projects` names a project they are not a member of.
- Membership (not admin) keeps the Members tab working for every project member — no regression.
- Requests without a `projects` filter (email autocomplete in "Add user") keep working; per-row project names remain filtered by existing visibility rules.

## Acceptance criteria mapping

| AC | Covered by |
|---|---|
| 1 PM views service accounts of their project | "Account type" filter + badge |
| 2 PM views usage/spend analytics | Budget Allocations column + "View analytics" link-out (single row and bulk selection) |
| 3 Data scoped to selected project | `projects=[P]` on list, spend and analytics calls |
| 4 No access to other projects' accounts | Users-list 403 for foreign projects; existing scoping on budgets/analytics |
| 5 Non-PMs cannot access budgets/analytics | Existing `is_application_admin` checks; budget column/link gated |
| 6 No budget / no usage handled | `$0` rows, `None` limits |
| 7 No regression | default view = current list; Budgets tab untouched; autocomplete unaffected |

## Risks / notes
- Keycloak `applications` → project membership is written only at an account's first login; later linking uses "Add User to Project".
- Bulk "View analytics" puts every selected user id in the URL (repeated `users=id1&users=id2&…`). "Select all" across pages can produce a very long URL, hence the cap below.
- Locally (no LiteLLM / Elasticsearch) spend shows `$0` and analytics are empty — expected.
- Other callers of `GET /v1/admin/users` with a `projects` filter must be checked during implementation (known: Members tab, Users management page — the latter is admin/maintainer/auditor only).
- **Selection cap (decided)**: bulk "View analytics" is disabled above `MAX_BULK_ANALYTICS_USERS` (100) selected members, with an info icon next to the item whose tooltip says "Select less than or equal to 100 members to view analytics". The cap is a known product limit, so it is explained up front rather than reported as an error after a click. 100 members ≈ 4.3 KB of URL if ids are UUIDs; not yet measured against the real proxy limit.
