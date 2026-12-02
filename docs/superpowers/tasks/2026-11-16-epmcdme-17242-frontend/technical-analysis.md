# Technical Research

**Task**: hosted-applications launch view-session content-gateway activity-events usage analytics dashboard marketplace
**Generated**: 2026-11-13
**Research path**: filesystem

Workspace root: `/Users/yanaasadchaya/Projects/epam/airun`
- `codemie` (backend): `.../codemie/.claude/worktrees/infallible-margulis-51ff71`, HEAD `4a6a085160`, status **affected**
- `codemie-ui` (frontend): `.../codemie-ui`, researched at `origin/main` `c30bd6125` only (local checkout is on another branch), status **affected** if a dashboard is shown; nothing in it computes usage today

---

## 1. Original Context

"Не хватает аналитики по открытию и использованию hosted apps" — there is no analytics on how often hosted applications (uploaded static HTML/ZIP web apps, shared, published to marketplace, opened inside CodeMie via launch ticket + content gateway on a separate origin) are opened and used. Need to understand what is recorded today (activity events for grants/share links, view sessions, the existing /v1/hosted-applications/usage route, launch, gateway), and what existing analytics infrastructure could be reused (src/codemie/service/analytics/, CLI analytics module and its guides .ai-run/guides/integration/cli-analytics-*.md, analytics dashboards in UI). Audience could be app owners, project admins, platform admins.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: "How many times, and by whom, was this app opened?" (owner / project admin / platform admin)**
- **Launch audit row** — `codemie:src/codemie/service/hosted_applications/launch.py:187-201`. Every `POST /v1/hosted-applications/{id}/launch` (`rest_api/routers/hosted_applications.py:387`) inserts a `hosted_application_operations` row: `action="app.launch"`, `actor_id`=principal, `app_id`, `target_id`=version id, `audit_details={"purpose": "owner_preview"|"published_view", "authentication_kind"}`, `created_at`. Includes manager Preview and viewer Open; excludes failed launches (row added inside the same transaction, only on success). No `project` column on the row (project via join to `hosted_applications.project`).
  - Index `hosted_application_operation_audit (app_id, created_at DESC, id DESC) WHERE state='completed'` and `hosted_application_operation_created (created_at)` — `rest_api/models/hosted_application.py:461-471`.
  - Retention: deleted after 180 days (`service/hosted_applications/retention.py:113`, `:341-347`); all operations of a purged app deleted (`retention.py:373`).
  - Readers: none for analytics. Only reader of the table is idempotency replay `repository/hosted_applications/repository.py:192-200` (by actor/action/target/key). No route exposes launch rows. Distance: raw per-launch facts exist; no aggregation, API, or UI.
  - Documented as "the audit trail of successful mutations and every launch (Open and manager Preview)" — `docs/hosted-applications/architecture.md:192`, `:491-493`.
- **View sessions** — `launch.py:294-322` (`consume`) creates `kind="view_session"` rows (`principal_id`, `app_id`, `version_id`, `purpose`, `created_at`, `expires_at` ≤ 15 min, DB check `rest_api/models/hosted_application.py:530`); tickets ≤ 30 s. Expired rows deleted ~5 s after expiry (`retention.py:308-316`); version/app deletion removes them (`retention.py:241`, `maintenance.py:266`). Distance: transient credentials, not a history; cannot answer "how long was the app used".
- **OTel request metrics** — `service/hosted_applications/observability.py:121-176` (`HostedRequestMonitoring`): `hosted_applications_content_requests`, `_content_bytes`, `_content_seconds`, `_content_denials`, labelled only `status`, `route` (`bootstrap`=`/_platform/launch` vs `asset`), `result`; emitted from `hosted_apps_gateway/content.py:481`. Module docstring (`observability.py:15`): "No identities, URLs, filenames or artifact data become labels." Distance: platform-wide totals only; no per-app or per-user breakdown.
- **Sibling pattern (assistants/skills/katas usage)** — `repository/assistants/assistant_user_interaction_repository.py:128` `record_usage`, `:173` `get_unique_users_count`; feeds `unique_users_count` on assistant models (`rest_api/models/assistant.py:604,779`); same for skills (`service/skill_service.py:1277`) and katas. Hosted apps have no equivalent: `projections.py` has no count/usage field.

**Purpose B: "Who has access / how was it shared?"**
- Activity events `hosted_application.grant.added/removed` (`service/hosted_applications/grant_descriptor.py:78-81`) and `hosted_application.share_link.created/revoked` (`share_link_descriptor.py:69-71`), domain/entity `hosted_application` (`service/activity/activity_models.py:36,48`). Read by `GET /v1/admin/activity-events` (`rest_api/routers/activity_events_router.py`, `maintainer_access_only`) and UI `src/store/activityEvents.ts` / settings administration. Distance: sharing lifecycle, not opens. Opening a share link (`catalog.py:662`, `share_link_service.aopen`) creates a link grant; whether it emits a grant event was not confirmed.

**Purpose C: storage usage (the existing `/usage` route)**
- `GET /v1/hosted-applications/usage` (`hosted_applications.py:149-163`) returns the caller's quota: `byte_limit`, `available_bytes`, `stored_bytes`, `reserved_bytes`. Consumer: UI `src/store/hostedApplications.ts:166-176` `loadUsage`, shown in `src/pages/applications/hosted/HostedArtifactUpload.tsx:86-90`. Not open/usage analytics.

**Purpose D: platform analytics surfaces that could show it**
- ES-backed `AnalyticsService` (`service/analytics/analytics_service.py:46`) over `codemie_metrics_logs*` (`metric_names.py`), fed by `BaseMonitoringService.send_count_metric` → `send_log_metric` (`service/monitoring/base_monitoring_service.py:159-183`); role scoping via `ProjectAccessContext` (`access_filter.py`: plain user = own data, project admin = all in project, admin = all). Hosted apps emit nothing to it (no `send_count_metric`/`MonitoringService` in `service/hosted_applications/` or `hosted_apps_gateway/`).
- CLI analytics: PostgreSQL in own schema `codemie_analytics`, own Alembic env, ports in `repository/cli_analytics/`, rollup jobs `service/analytics/cli_analytics_jobs.py`, routes `/v1/analytics/cli-analytics/*` (`.ai-run/guides/integration/cli-analytics-storage.md:1-22`). Specific to OTel CLI telemetry.
- UI analytics page `codemie-ui:src/pages/analytics/AnalyticsPage.tsx` with tabs (insights, leaderboard, usageAttribution, cliAnalytics, custom dashboards), flag-gated tabs (`:112-119`), CLI tab limited to admins/maintainers/auditors (`:57`).

### Decisions Already in the Code
- Launch is audited per event in the hosted DB, not via ES metrics — `launch.py:187`; alternative `send_count_metric`; reason: none found beyond "every launch is audited" (`architecture.md:493`).
- OTel metrics deliberately carry no identity/app labels — `observability.py:15`, `:121-128`.
- Per-user request/launch counters in Redis were removed — `architecture.md:786-797` ("Earlier versions counted requests, launches, searches, uploads and served bytes per user in Redis… no product requirement asked for").
- Cards never launch; only explicit Open or Preview launches (`architecture.md:491-493`) — so `app.launch` count = explicit opens, not card impressions.
- A launch is one ticket per open; re-opening a page issues a new launch (UI `HostedApplicationViewer.tsx:201-237`), view session ≤ 15 min. No heartbeat/duration signal exists anywhere.
- Data shape: launch rows keyed per event, indexed by `(app_id, created_at)`; a per-project or platform-wide aggregation needs a join to `hosted_applications.project` and a scan by `created_at`; audit rows age out at 180 days.
- Hosted feature uses its own 10-connection DB pool (`architecture.md:786-797`) — analytics reads would share it unless routed elsewhere.

### Task Statements Checked Against the Code
- "there is no analytics on how often hosted applications are opened" — **holds** for any read surface; **partly contradicted** for data: every successful launch is stored (`launch.py:187-201`), 180-day retention.
- "activity events for grants/share links" — **holds** (`grant_descriptor.py:80-81`, `share_link_descriptor.py:70-71`); they record sharing, not opens.
- "view sessions" — **holds**, but rows are deleted seconds after 15-min expiry (`retention.py:308-316`); not a usage history.
- "the existing /v1/hosted-applications/usage route" — **holds**; it reports storage quota only (`hosted_applications.py:149-163`).
- "gateway" — **holds**; gateway emits only label-free OTel counters (`content.py:481`).
- "reuse src/codemie/service/analytics/" — **unverified fit**: that service reads Elasticsearch metrics; hosted apps write none today.
- "reuse CLI analytics module" — CLI analytics is PostgreSQL rollups specific to OTel CLI ingestion (`cli-analytics-storage.md`); no hosted-app hook exists.

### Consumers of Changed Contracts
None changed yet (research only). Contracts a change would touch, and their current consumers:
- `hosted_application_operations` — writers: `launch.py`, `repository.py`, `maintenance.py`, `retention.py`, `retry.py`, `worker.py`; readers: `repository.py:192` (idempotency), `retention.py:297,341` (expiry). Migration `src/external/alembic/versions/e3b7c1a95d42_add_hosted_applications.py`.
- `MetricName` enum (`metric_names.py`) — consumed by every analytics handler and `tests/.../test_metric_names.py`.
- `HostedRequestMonitoring` — consumer `content.py:481`, `tests/codemie/service/hosted_applications/test_observability.py`.

### Architecture and Layers Affected
- Service: `service/hosted_applications/launch.py`, `retention.py`, `observability.py`; `service/analytics/*` (if ES path); `service/activity/*`.
- Repository/model: `repository/hosted_applications/repository.py`, `rest_api/models/hosted_application.py`.
- API: `rest_api/routers/hosted_applications.py`, `rest_api/routers/analytics/*`.
- Gateway: `hosted_apps_gateway/content.py`.
- UI: `codemie-ui:src/pages/applications/hosted/*` (details/overview), `src/pages/analytics/*`, `src/store/hostedApplications.ts`.

### Integration Points
- PostgreSQL (hosted tables, hosted pool); Elasticsearch `codemie_metrics_logs*`; OTel meter `codemie-business-metrics`; activity_events table.
- Access rule for who may read an app/manage it: `core/hosted_applications/access.py` (`readable`/`manageable`, used at `launch.py:47-49`).

### Patterns and Conventions
- Hosted mutations run in `repository.transaction(*identity, write=True)`; audit via `Operation` rows.
- Analytics handlers: `MetricsElasticRepository` + `AnalyticsQueryPipeline` + `ProjectAccessContext` scoping.
- Router replies via `reply(...)`; dependencies `hosted_actor`, `runtime`, `mutation`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `docs/hosted-applications/architecture.md` (60 KB): data model, launch sequence (`:306-320`), audit (`:192`), rationale for no rate counters (`:786`).
- `.ai-run/guides/integration/cli-analytics-storage.md`, `cli-analytics-events.md`: CLI-only storage and event contract.
- No `.ai-run/guides/` entry dedicated to hosted applications.

### Architectural Decisions
- "Only an explicit Open or a manager's Preview launches an application, and every launch is audited" (`architecture.md:493`).
- Removal of Redis per-user counters (`architecture.md:786-797`).

### Derived Conventions
- Per-entity usage counters for marketplace siblings use `*_user_interaction` tables with `record_usage`/`get_unique_users_count`.

---

## 4. Testing Landscape

### Existing Coverage
- `tests/codemie/service/hosted_applications/test_launch.py`, `test_launch_preflight.py`, `test_observability.py`, `test_retention.py`, `test_query_plans.py`, `test_embedded_gateway.py`, `test_share_links_pg.py`.
- `tests/codemie/service/activity/*`, `tests/codemie/service/analytics/*` (access filter, metric names, query pipeline, CLI jobs).
- UI: `src/pages/applications/hosted/__tests__/*`, `src/store/__tests__/hostedApplications.integration.test.ts`.

### Testing Framework and Patterns
- pytest; hosted conftest + `storage_fakes.py`; `test_query_plans.py` checks plans against indexes. UI: Vitest integration tests.

### Coverage Gaps
- No test asserts the content of the `app.launch` audit row as a usage source; no reader of launch rows exists to test.

---

## 5. Configuration and Environment

### Environment Variables
- `HOSTED_APPS_CONTENT_DOMAIN`, `HOSTED_APPS_CREDENTIAL_SECRET`, `HOSTED_APPS_STORAGE_*` (`configs/config.py:98-112`). Audit retention is a constructor default (`audit_days=180`, `retention.py:113`), not an env var.
- CLI analytics `CLI_ANALYTICS_*` (separate DB/pool; guide table).

### Configuration Files
- `src/codemie/configs/config.py`.

### Feature Flags and Deployment Concerns
- Customer-config feature `features:hostedApplications` turns hosted apps on (`config.py:99`); UI analytics tabs are flag-gated (`AnalyticsPage.tsx:112-119`).

---

## 6. Risk Indicators

- Launch rows are the only durable open record; they expire at 180 days and are deleted on purge (`retention.py:341-347,373`) — long-range history is bounded by that.
- `app.launch` mixes owner Preview and viewer Open; distinction lives only in `audit_details.purpose` JSONB.
- No "time in app" signal exists: view sessions are ≤15 min and deleted after expiry; gateway metrics are label-free by design (`observability.py:15`).
- Reading operations for dashboards would run on the hosted 10-connection pool unless routed elsewhere (`architecture.md:786-797`).
- Two analytics stacks (ES `AnalyticsService` vs CLI PostgreSQL) — hosted apps feed neither today.
- The Redis-counter removal decision (`architecture.md:786`) is an existing statement against per-user counters in the hot path.
- Role scoping must match the hosted access rule (`core/hosted_applications/access.py`), which differs from `ProjectAccessContext` (grants/links, `is_global`).
- Speculative: an owner-facing view would surface in `codemie-ui:src/pages/applications/hosted/HostedApplicationDetails.tsx`/`HostedApplicationOverview.tsx`; an admin view in `src/pages/analytics/`.

---

## 7. Summary for Complexity Assessment

Hosted apps already store one durable fact per successful open: an `app.launch` row in `hosted_application_operations` (actor, app, version, purpose, timestamp), indexed by `(app_id, created_at)` and by `created_at`, retained 180 days. Nothing reads these rows for analytics: no API, aggregation or UI. The other signals the task names are not usage history. View sessions are 15-minute credentials, deleted after they expire. Activity events record grants and share links, not opens. `/hosted-applications/usage` reports the storage quota. Gateway OTel counters carry no app or user labels, on purpose.

The likely surface is the hosted service and repository layers, the hosted router or the analytics routers, and two UI areas: the hosted app details page and the analytics page. The reusable infrastructure is split. `AnalyticsService` reads Elasticsearch metrics, and hosted apps write none. CLI analytics is a PostgreSQL rollup stack built for CLI OTel ingest. Assistants, skills and katas have a simple per-entity unique-users pattern (`*_user_interaction`) that hosted apps lack. Nothing has been built yet for showing open counts to each audience.

Test coverage of launch, retention, observability and query plans is good. There are no tests for any usage reader, because none exists. Key risks: preview and view opens are mixed in one action. History is bounded at 180 days. No duration signal exists. Reads would compete for the hosted DB pool. Role scoping differs between the hosted access rule and analytics `ProjectAccessContext`. A recorded decision against per-user counters in the hot path also applies.

---

## 8. External References

None named by the task outside the selected repositories. The in-repo sources it named were read: `src/codemie/service/analytics/`, `.ai-run/guides/integration/cli-analytics-storage.md` (head and settings), `cli-analytics-events.md` (headings), `codemie-ui` analytics pages on `origin/main`.

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- **`per_page`** — backend query-param name, no single definition. Analytics type `PaginatedQueryParams` (`src/types/analytics.ts:86-93`): `page?` (0-indexed), `per_page?`; extends `AnalyticsQueryParams` (`:77`, open index signature + `time_period`, `start_date`, `end_date`, `users`, `projects`). `analyticsStore.fetchTabularData(type, params?: AnalyticsPaginatedRequestParams)` (`src/store/analytics.ts:102`). `PROJECT_MEMBER_SPENDING_PAGE_SIZE = 1000` (`:127`, "per_page le=1000"). Assistants list reads/writes `page` (1-based in URL) and `per_page` (default 12) in the URL (`AssistantsListPage.tsx:48,160-189`). No `per_page` use in hosted-application files.
- **`StatusLabel`** (`src/pages/assistants/components/AssistantList/AssistantCard/StatusLabel.tsx`) — memoized; props `assistant`, `isShared?`, `isOwned?`, `isProjectMember?`. Status order: `is_global` → GLOBAL, else shared/owned/not-shared. GLOBAL renders `DiagramSvg`, `formatMetricCount(count)` + " use"/" uses", Tooltip + aria-label with `formatExactCount(count)` + "total use(s)"; `count = Number(unique_users_count ?? 0)`. No hosted-app branch. Only consumer: `AssistantCard.tsx:306` (used by `AssistantGrid.tsx`, `FavoritesPage.tsx`). Helpers `formatExactCount`, `formatMetricCount`, `formatCompactCount` in `@/utils/helpers`. `SkillStatusLabel` is separate.
- **`AssistantDetailsProfile`** (`src/pages/assistants/components/AssistantDetails/components/AssistantDetailsProfile.tsx`) — shows usage line only when `unique_users_count !== undefined && is_global`: `DiagramSvg`, `formatCompactCount(count)`, " total use" (=== 1) or " total uses" (`:88-94`). `Assistant.unique_users_count?: string | number` (`src/types/entity/assistant.ts:135`). Consumers: `AssistantDetails.tsx:77`, `AssistantDetailsEmbedded.tsx:46`, `RemoteAssistantDetails.tsx:53`.
- **`AnalyticsDashboard`** — enum `src/types/analytics.ts:21-27` (`insights`, `cliInsights`, `leaderboard`, `cliAnalytics`, `usageAttribution`; aliased `AnalyticsDashboardType` in `AnalyticsPage.tsx`; also used in `src/utils/getAnalyticsMemberLink.ts`). Component `src/pages/analytics/components/AnalyticsDashboard.tsx` props: `activeTab`, `filters`, `isLeaderboardEnabled`, `isCustomizationEnabled`, `isCliAnalyticsEnabled`, `isUsageAttributionEnabled`. Tab order: Insights, CLI Insights, AI Attribution (flag), Leaderboard (flag), Usage Attribution (flag), custom dashboards. Tab change sets `tab` search param. `Tabs` (`src/components/Tabs/Tabs.tsx`) renders nothing in the panel when `activeTab` matches no tab id. Gating in `AnalyticsPage.tsx`: leaderboard (admin/auditor + flag), CLI analytics (admin/project admin + flag), usage attribution (admin/maintainer/auditor + flag), customization flag; `tab` defaults to `insights`. Mounted by `src/router.tsx` `analyticsRoutes` (~`:879`, 5 routes). Test: `src/pages/analytics/__tests__/AnalyticsPage.test.tsx`.
