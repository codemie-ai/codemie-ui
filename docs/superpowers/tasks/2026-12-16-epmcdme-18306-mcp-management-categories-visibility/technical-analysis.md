# Technical Research

**Task**: MCP management table badges (columnRenderers StatusBadge SkillCategoryBadge DataSourceStatus codemie-ui)
**Generated**: 2026-12-16
**Research path**: filesystem
Repo: `C:\Projects\CodeMie\codemie-ui`, working tree = origin/main 3551bac57. Paths below are relative to it.

---

## 1. Original Context

Jira bug EPMCDME-18306, Frontend only: "MCP management: Categories, Visibility (Public/Private) and Status (Active/Inactive) badges are styled differently from the same badges on other pages such as Datasources."
Page: Settings > Administration > MCP management, servers table.
Expected: same badge styles/shared components as other list pages.
- Status column like the Datasources status tag (DataSourceStatus: pill with coloured dot, uppercase 10px semibold, fully rounded).
- Categories use the standard category badge (SkillCategoryBadge).
- Visibility shown the same way as on Datasources.

Actual: the columnRenderers module draws its own rectangular badges (px-2 py-1 rounded text-xs border + per-value colours): categories in-progress blue, Public interrupted, Active success.

AC: (1) Categories, Visibility, Status use shared badge components (or the same classes) as Datasources and other list pages; (2) Active/Inactive and Public/Private look the same as equivalent states on Datasources in light and dark themes; (3) no ad-hoc badge classes remain in MCP column renderers for these three columns.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A: status pill (Active/Inactive)**
- `src/pages/settings/administration/utils/columnRenderers.tsx:85-95` `is_active`. Plain `<span className="px-2 py-1 rounded text-xs border ...">`. Active uses `bg-success-secondary text-success-primary border-success-primary`. Inactive uses `bg-not-started-quaternary text-not-started-primary border-border-subtle`. No dot, no uppercase, no role.
- `src/pages/dataSources/components/DataSourceStatus.tsx:41-50`. Pill classes: `inline-flex gap-1.5 uppercase text-[10px] border-1 rounded-full h-[17px] font-semibold px-2`, plus a 7x7 dot div. Colours come from `getDataSourceStatusInfo` (`src/pages/dataSources/utils/dataSourceStatus.ts:44-95`). The input is `DataSourceStatusItem`, a Pick of index fields (completed, error, is_fetching, is_queued, index_type...). It only yields Queued/Fetching/Processing/Completed/Error. No Active/Inactive, so it cannot take an MCP item. Consumers: `DataSourcesPage.tsx:154`, `DataSourceDetails.tsx:437`, announcer hook, tests. It has no `role`/`aria-label` (the announcer hook `useDataSourceStatusAnnouncer` is used instead).
- **Two files resolve to the `StatusBadge` name.**
  - `src/components/StatusBadge.tsx` (older file, tracked, last touched 2026-09-22 `232c81647`): `FC<{status,text,showDot}>`, `role="status"`, `aria-label={text}`. Classes: `rounded-full uppercase font-bold text-[10px] h-[17px] leading-[17px] border`, 7px dot, same colour map.
  - `src/components/StatusBadge/StatusBadge.tsx` (+ `index.ts`, `__tests__/StatusBadge.test.tsx`): adds a `className` prop and uses `text-xs-1` and `border-1 border-0.5`. The `xs-1` size is `.625rem` = 10px (`tailwind.config.ts:596`), so it is the same size as `text-[10px]`.
  - Imports differ. `'@/components/StatusBadge'` is used by 15+ files. The bare specifier is probably resolved to the file `StatusBadge.tsx` (extension before directory index, which is the default Vite/TS behaviour; I did not run the build to confirm). `'@/components/StatusBadge/StatusBadge'` is used by 13+ files (schedulers, UsersManagementPage, ProjectMembersManager, aws agentCore...) and reaches the directory version. The admin `UsersManagementPage.tsx:29` uses the directory version.
- Colour map for both: Success = `bg-success-secondary text-success-primary border-success-primary` (identical to MCP Active today). NotStarted = `bg-not-started-tertiary text-not-started-primary border-border-subtle`. MCP Inactive uses `-quaternary`, not `-tertiary`.
- `MCPServerDetails.tsx:144-155` (side panel): dot + capitalised "Active/Inactive" text, a third style. Not in AC scope.

**Purpose B: Visibility (Public/Private)**
- `columnRenderers.tsx:73-83` `is_public`. Public uses interrupted (`bg-interrupted-tertiary text-interrupted-primary border-interrupted-secondary`). Private uses the same not-started-quaternary as Inactive.
- **No Public/Private pill exists on Datasources.** The "Shared" column (`DataSourcesPage.tsx:140` label, `:152`) is `<div className="text-right">{visibility(item.project_space_visible)}</div>`. Plain text, per the PO.
- Other Public/Private renderings: skills use text labels only. `getVisibilityLabel` is in `pages/skills/utils/skillUtils.ts:127-131` and filter options are in `SkillsFilters.tsx:43,49`. `SidebarSubassistants.tsx:41` has a 'Private' label. No other table renders a Public/Private pill. Searched `Public|Private|Inactive|Active` string literals in src (non-test).
- Only other "Active" pill: `applications/hosted/HostedVersionList.tsx:152` `<Tag tone="live">Active</Tag>`. A local Tag component, not the shared one.

**Purpose C: category chips**
- `columnRenderers.tsx:54-65`: blue in-progress chips, `px-2 py-1 rounded text-xs`.
- `src/components/SkillCategoryBadge.tsx:25-37`: `inline-flex items-center px-2 py-1.5 rounded-lg text-xs font-semibold bg-surface-base-secondary border border-border-secondary`, props `{category, className}`. **Imported nowhere** (the only matches in src are its own file). It is not Datasources-related either: DataSources has no category badge. So the ticket's "standard category badge" is a dead component.
- `MCPMarketplaceCard.tsx:53-66`: its own `CategoryBadges` (`px-2 py-0.5 text-xs rounded border` + `getCategoryColor` from `@/utils/mcp`). `MCPServerCard.tsx` also uses `getCategoryColor`/`CategoryBadges` (the grep matched both files). Details panel `MCPServerDetails` has its own category chips (not re-read here).
- `src/components/Badge/Badge.tsx`: variants neutral/accent, `rounded px-1.5 py-0.5 text-[10px] font-semibold`. Neutral = `bg-surface-base-secondary text-text-primary`. Not coloured, no dot.

**Fit per column (facts only):**
- Status: StatusBadge accepts `status` + `text` and renders a pill with a dot. The Success and NotStarted maps exist. DataSourceStatus cannot be reused as is (see above).
- Visibility: no existing Datasources visual to copy. StatusBadge has Pending (interrupted colours, same as current Public) and NotStarted (same family as current Private). `showDot={false}` exists for "traits, not live states" (comment in the older `StatusBadge.tsx:34`; the directory version has `showDot` too).
- Categories: SkillCategoryBadge is the only neutral standalone chip. Alternatives are `Badge` or keeping `getCategoryColor`.

**Exact style differences, DataSourceStatus vs StatusBadge:**

| Aspect | DataSourceStatus | StatusBadge (directory) | StatusBadge (older file) |
|---|---|---|---|
| Font size | text-[10px] | text-xs-1 (0.625rem = 10px) | text-[10px] |
| Weight | font-semibold | font-bold | font-bold |
| Border | border-1 | border-1 and border-0.5 | border |
| Height | h-[17px], leading-[13px] on the label | h-[17px], leading-[17px] | same as directory |
| Wrap | text-nowrap on the label | whitespace-nowrap | whitespace-nowrap |
| a11y | none | role=status, aria-label | role=status, aria-label |

So the size is the same, but the weight differs (semibold vs bold). A DataSourceStatus-identical look needs a className override such as `font-semibold` (the directory version accepts `className`). The older file has no `className`.

### Decisions Already in the Code
- Colour semantic tokens (`*-tertiary/-primary/-secondary`) are shared between `StatusBadge` and `dataSourceStatus.ts`. Success and NotStarted use identical tokens in both, so there are no separate dark-theme class variants in these components.
- `StatusBadge` has `role="status"` on each instance. The WorkflowExecutionsTable and WorkflowExecutionsListItem a11y tests mock StatusBadge to avoid this noise. A table with a page of rows becomes many live regions. Datasources deliberately avoids that with one announcer hook (`DataSourcesPage.tsx:67`). Other tables that render StatusBadge per row: `WorkflowExecutionsTable.tsx`, `schedulerCellRenderers.tsx`, `AwsAgentCoreRuntimesListPage.tsx`.
- The admin table already uses `StatusBadge` in `UsersManagementPage.tsx:29` and `ModelConfigurationTable.tsx`.

### Task Statements Checked Against the Code
- "columnRenderers draws own rectangular badges... px-2 py-1 rounded text-xs border": holds (`columnRenderers.tsx:59,75,87`). Categories use in-progress: holds. Public uses interrupted: holds. Active uses success: holds.
- "DataSourceStatus pill, uppercase 10px semibold, fully rounded": holds (`DataSourceStatus.tsx:44`).
- "Categories use the standard category badge (SkillCategoryBadge)": partly contradicted. The component exists but nothing imports it, and Datasources has no categories.
- "Visibility shown the same way as on Datasources": contradicted. Datasources shows plain text Yes/No in the "Shared" column (`DataSourcesPage.tsx:152`), not a Public/Private pill. AC2 "look the same as equivalent states on Datasources" has no Public/Private reference. Unverified: which visual is intended (no design in reach).
- "DataSourceStatus ... takes datasource index fields, no Active/Inactive": holds.
- "generic StatusBadge exists (pill+dot, uppercase, font-bold text-xs-1, enum StatusType)": holds for the directory version. A second, older file with `text-[10px]` also exists (see above).
- "MCPMarketplaceCard has its own CategoryBadges": holds (`:53`). The details chips were not read.

### Consumers of Changed Contracts
- `createColumnRenderers` is consumed by `MCPManagementPage.tsx:39` only, plus `utils/__tests__/columnRenderers.test.tsx`. The renderer keys `categories`, `is_public`, `is_active` are matched to the `columnDefinitions` keys (`MCPManagementPage.tsx:50,70,75`).
- Nothing outside the file imports the three renderers. Changing the shared `StatusBadge`/`SkillCategoryBadge` itself would affect the 28+ importers listed above. Using them unchanged affects only the MCP table.

### Architecture and Layers Affected
Presentation only: `pages/settings/administration/utils/columnRenderers.tsx`, with shared `components/` (StatusBadge, SkillCategoryBadge) as candidate sources. No store/API/type change (`MCPConfig.is_public`, `.is_active`, `.categories`).

### Integration Points
`MCPManagementPage.tsx` passes `columnDefinitions` and the renderers to the table. `MCPConfig` is from `@/types/entity/mcp`.

### Patterns and Conventions
Renderers return JSX per key. `cn` from `@/utils/utils`. License header on each file.

---

## 3. Documentation Findings
No design doc for badges was found. The wiki page `codemie-platform-wiki/knowledge/capabilities/mcp-servers.md` has nothing on UI badges (per the PO; not re-read). No `.ai-run/guides/` was checked beyond the conventions above.

## 4. Testing Landscape
- `utils/__tests__/columnRenderers.test.tsx` covers only `assignments` (lines 42-61). It has no assertion on categories/is_public/is_active text or classes (grep for badge/Public/Active/class matched nothing).
- MCPManagementPage tests (`__tests__/MCPManagementPage.{search,listState,sort,canClone}.test.tsx`, `AdminTablesPagination.integration.test.tsx`): grep for Public/Private/Inactive/Active/toHaveClass/role status found no badge assertions. The only hit is the 'Categories' column label (`AdminTablesPagination.integration.test.tsx:203`). The Inactive text assertion risk is low, but a role-status addition could change `getByRole('status')` queries. I did not read those files in full.
- `StatusBadge/__tests__/StatusBadge.test.tsx` and `DataSourceStatus.test.tsx` exist for the shared components.
- Gap: no tests for the three MCP badge renderers.
- Framework: vitest + Testing Library.

## 5. Configuration and Environment
No env vars or flags. Dark theme: colours are semantic tokens in `tailwind.config.ts`, with no `dark:` variants on any of these components (I did not trace the token definitions).
Table widths: `MCPManagementPage.tsx:47-76`, `headClassNames` = Name 20%, Categories 15%, Description 16%, Assignments 24%, Visibility 10%, Status 10%, Actions 5% (sum 100%). Not dependent on badge markup. A 17px, nowrap uppercase pill ("INACTIVE" / "PRIVATE" with dot, ~70-80px) in a 10% column is a layout question I did not measure. Categories wrap with `flex flex-wrap gap-1` today, and StatusBadge/SkillCategoryBadge are `whitespace-nowrap`/`inline-flex`, so a wrapper that keeps `flex-wrap` matters.

---

## 6. Risk Indicators
- Visibility has no Datasources reference visual, so AC2 for Public/Private is underspecified (needs a decision, see section 2).
- Two `StatusBadge` implementations coexist (`components/StatusBadge.tsx` and `components/StatusBadge/`). Which one `'@/components/StatusBadge'` resolves to should be confirmed, because the directory one has `className` and the older one does not.
- `SkillCategoryBadge` is unused (never rendered in the app), so its look has no in-app precedent and `rounded-lg`/`py-1.5` differs from the other chips.
- StatusBadge is `font-bold`, DataSourceStatus is `font-semibold`: an exact match needs a className override.
- `role="status"` per row would make N live regions on a paginated table (Datasources avoids this).
- Unmerged branch `origin/EPMCDME-15540_sorting-mcp-servers-by-name` (last commit cf8c53900, 2026-12-15) changes `MCPManagementPage.tsx` (+7/-21) only. It does not touch columnRenderers. Merge-conflict risk is low, limited to the page file. `origin/EPMCDME-16492_mcp-usage-count` shows a diff against main in `columnRenderers.tsx` (5 lines) and its test (+63), but its diff is computed with a three-dot compare, so it may already be in main. I did not verify. No unmerged branch was found that touches StatusBadge or SkillCategoryBadge (checked branches matching mcp|badge, via `git log`).
- Speculative: because the Categories "standard badge" has no in-app consumer, the choice of badge for categories may alter more than one look (consistency with `MCPMarketplaceCard`/`MCPServerDetails` chips, which stay different).

## 7. Summary for Complexity Assessment
The change is frontend-only and presentational. It affects one renderer file (three renderers, about 40 lines) in `pages/settings/administration/utils/columnRenderers.tsx`, with the page's column definitions unaffected by markup. No store, API or type change was found as needed.

Shared components exist for Status (`StatusBadge`, which supports the success/not-started colours already used by MCP Active/Inactive) and Categories (`SkillCategoryBadge`, which is currently unused). Visibility has no Datasources pill to reuse, because the Datasources column is plain text. DataSourceStatus cannot take MCP data. Two StatusBadge files and the semibold/bold gap are the main unclear points.

Test posture: no existing test asserts these badges or classes, so nothing breaks, and the new tests are new work. One unmerged MCP branch touches the page file only.

## 8. External References
None named by the task. The wiki page `C:\Projects\CodeMie\codemie-platform-wiki\knowledge\capabilities\mcp-servers.md` was offered as optional context. It was not read in this pass; the PO states it has nothing on UI badges.
