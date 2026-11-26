# Technical Research

**Task**: tabs navigation projectsManagement styling
**Generated**: 2026-11-24
**Research path**: filesystem

---

## 1. Original Context

EPMCDME-17133 (Bug): Project management tabs (Overview, Members, Models, Budgets, Integrations) in src/pages/settings/administration/projectsManagement/ProjectDetailsNavigation.tsx have inconsistent styling vs other tab navigation (reference: Marketplace management, which uses the shared components/Tabs/Tab.tsx). Acceptance criteria: (1) all project management tabs follow the established tab styling used elsewhere; (2) selected and keyboard-focused states visually consistent with Marketplace management or equivalent app tabs; (3) keyboard focus remains visible with no unintended extra bottom line; (4) mouse and keyboard navigation still work.
Existing branch already added `p-1` to the tablist container (`flex gap-1 overflow-x-auto p-1`) to stop focus outline clipping. QA (Sara Bacina, RUN-2026-11-24-001) found: on a selected AND focused tab the bottom edge is 3px thick (the lighter-blue selected `after:` marker sits on top of the darker 2px focus outline, two tones in one thicker band) in light and dark themes. Passed: outline not clipped, states similar to Marketplace, mouse/Enter/Space work.
MR !2335 review (Dmytro Bondarenko): `p-1` fixes clipping but tab buttons keep own styling; selected marker is an `after:` bar inside the button (`after:bottom-0 after:left-2 after:right-2 after:h-0.5 after:bg-border-accent`), so selected+focused tab shows outline plus a separate line along the bottom. Strip still differs from shared `components/Tabs/Tab.tsx` used by Marketplace management: there inactive tabs use `text-text-primary` and selected has full-width `border-b-2 border-text-primary` underline; here inactive use `text-text-quaternary` and marker is inset accent bar. New padding lifts tabs 4px above nav's bottom border so the selected marker no longer sits on the divider.
Goal: make ProjectDetailsNavigation use/align with the shared Tab component (or its styling), keep roles/keyboard behavior, fix focus/selected double line, selected marker sits on the divider. Research: how Tab.tsx / Marketplace management tabs are built, how ProjectDetailsNavigation is built, other usages, existing tests for both, focus-visible conventions.

---

## 2. Codebase Findings

### Existing Implementations

Purpose: show a selectable tab strip with selected/focus states.
- `src/components/Tabs/Tab.tsx:29-57` (`TabsButton`) — shared tab button. Not exported with a standalone-friendly API: props are `tab: Tab<TabId>` (needs `element`), `isActive`, `handleClick`, `className`, `isSmall`, `isEmbedded`. Renders `<button role="tab" type="button" aria-selected>`. Classes: `pt-2 pb-4 px-2 flex gap-2 justify-center items-center text-text-primary text-sm border-b-2 border-transparent hover:border-text-secondary`; active adds `border-text-primary hover:border-text-primary font-semibold cursor-default`. Adds `max-lg:whitespace-nowrap max-lg:shrink-0`. No `focus-visible:` classes and no `outline-none` — focus ring is the browser/UA default.
- `src/components/Tabs/Tabs.tsx:49-105` (`Tabs`) — wrapper. Tablist: `role="tablist" flex items-stretch border-b border-border-specific-panel-outline mb-4 max-lg:overflow-x-auto` plus `headerClassName`. Always renders a `role="tabpanel"` div (`key={activeTab}`) with `activeTab`'s `element`. Supports controlled `activeTab` + `onChange`; `showTabs` only if `tabs.length > 1` or `alwaysShowTabs`. Tab type has `id,label,element,icon,className,testId`. Exported via `src/components/Tabs/index.ts`.
- `src/pages/settings/administration/marketplaceManagement/MarketplaceManagementLayout.tsx:64-75,131+` — Marketplace reference. Uses `Tabs` controlled from the URL, `onChange` navigates, every tab's content is the same `<Outlet />`. Comment records why: the earlier bespoke NavLink row inherited the browser's link underline and focus ring.
- `src/pages/settings/administration/projectsManagement/ProjectDetailsNavigation.tsx:63-96` — the bug target. `<nav aria-label="Project sections" class="sticky top-0 z-20 -mx-6 shrink-0 border-b border-border-structural bg-surface-base-primary px-6">` wrapping `<div role="tablist" class="flex gap-1 overflow-x-auto p-1">` of `<button role="tab" aria-selected>`. Button classes: `relative shrink-0 px-3 py-3 text-sm transition-colors`; active `text-text-primary font-medium after:absolute after:bottom-0 after:left-2 after:right-2 after:h-0.5 after:rounded-full after:bg-border-accent`; inactive `text-text-quaternary hover:text-text-primary`. Click does `router.push({ name: tab.route, params: { projectName } })`. No `data-testid`, no tabpanel, no `aria-controls`, no `focus-visible` classes (focus ring is UA default). Also exports `ProjectDetailsTab` enum, `PROJECT_DETAILS_TABS` (id,label,route), `getProjectDetailsTab(routeName)`, which `ProjectDetailsPage.tsx:48-51,95` imports.
- Differences vs shared: border colour token `border-structural` (nav) vs `border-specific-panel-outline` (Tabs); nav is sticky, bleeds `-mx-6`, has own bg; label colour `text-quaternary` vs `text-primary`; weight `font-medium` vs `font-semibold`; padding `px-3 py-3` vs `pt-2 pb-4 px-2`; selected marker inset `after:` bar vs full-width `border-b-2` on the button; `p-1` on strip (from this branch) vs none.
- Other `Tabs` consumers (same strip, so any change to `Tab.tsx`/`Tabs.tsx` reaches them): `EditOutputForm`, `GuardrailAssignmentPopup`, `VersionedField`, `WorkflowStateOutput`, `WorkflowExecutionTransitionsPopup`, `workflows/editor/ConfigPanel`, `workflows/components/ViewWorkflow`, `AssistantMultiSelectField`, `AssistantDetailsDrawer`, `MarketplaceManagementLayout`, `analytics/AnalyticsDashboard`, `AnalysisSettingsDialog`, `HedgingConfig`; type `Tab` also used in `workflows/editor/constants.ts`, `CliAnalyticsTab`. `TabsMenu` (`src/components/TabsMenu/TabsMenu`, used in `DataSourceDetails`) is a separate component, not inspected.

Other touched code: `src/pages/settings/administration/ProjectDetailsPage.tsx:250-258` renders `<ProjectDetailsNavigation projectName activeTab visibleTabs />` as the first child of `tabContent`; sections below are conditionally rendered by `activeTab` (not by the nav). The only consumer of the nav is this page.

### Decisions Already in the Code
- Shared strip decision: Marketplace management moved to `Tabs` specifically to drop the default underline/focus ring (`MarketplaceManagementLayout.tsx:64-71`); route-driven activeTab with `onChange` navigation is the established pattern for URL-backed tabs.
- Selected indicator convention in shared `Tab.tsx`: `border-b-2` on the button itself, so it coincides with the strip's `border-b`; no separate marker element.
- Focus convention: shared `Tab.tsx` has none (UA default ring). Elsewhere explicit `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:ring-inset` (`components/Accordion/Accordion.tsx:69`, asserted in `Accordion/__tests__/Accordion.test.tsx:49-51`); `focus-visible:ring-border-focus` in `SkipLink.tsx:34`. No global `:focus-visible` rule found in `src/**/*.{css,scss}` (only `a2ui/theme.css` scoped rules and `main.scss` `outline: none` on specific selectors).
- Keyboard model: all tab buttons are individually tabbable; no roving tabindex or arrow-key handling in either `Tab.tsx` or the nav. Enter/Space work via native button.
- Source of the "darker 2px outline" seen by QA: not found as an explicit class in either component; consistent with UA default focus ring (unverified in a browser).

### Task Statements Checked Against the Code
- "Marketplace management uses shared components/Tabs/Tab.tsx": holds (`MarketplaceManagementLayout.tsx:20`, `Tabs`→`TabsButton`).
- "inactive `text-text-primary`, selected full-width `border-b-2 border-text-primary`": holds (`Tab.tsx:45-46`).
- "here inactive `text-text-quaternary`, marker inset accent bar `after:left-2 after:right-2 after:h-0.5 after:bg-border-accent`": holds (`ProjectDetailsNavigation.tsx:84-85`).
- "`p-1` on tablist": holds (line 72). "New padding lifts tabs 4px above nav bottom border": consistent with `p-1` inside a `border-b` nav (no explicit pb on nav); nav has `px-6` only.
- "Keep roles/keyboard behaviour": holds today — `role=tablist/tab`, `aria-selected`; page test asserts `aria-selected` on Members (`ProjectDetailsPage.test.tsx:171`) and tab identity preserved across navigation (`:310-320`).
- "Goal: use the shared Tab component": keeps in place the nav's `ProjectDetailsTab`/`PROJECT_DETAILS_TABS`/`getProjectDetailsTab` exports (consumer: `ProjectDetailsPage.tsx:48-51,95`) and the page's own conditional content rendering. Note that `Tabs` couples tab strip to its own `element` + `tabpanel`; `TabsButton` (default export of `Tab.tsx`) requires a `Tab` object including `element`.

### Consumers of Changed Contracts
- `ProjectDetailsNavigation` default export and props `{projectName, activeTab, visibleTabs}`: sole consumer `ProjectDetailsPage.tsx:254`.
- `ProjectDetailsTab`, `PROJECT_DETAILS_TABS`, `getProjectDetailsTab`: imported by `ProjectDetailsPage.tsx` (lines 48-51); `PROJECT_DETAILS_TABS` has no other consumer found in `src`.
- `components/Tabs/Tab.tsx` / `Tabs.tsx` classes: the 13+ consumers listed above, each of which would receive any change made to the shared files. Tests mocking `@/components/Tabs/Tabs` (`ConfigPanel.test`, `YamlPanel*.test`, `AnalyticsDashboard*.test`) and `@/components/Tabs` (`WorkflowStateOutput.test`) bypass real markup.
- Searched `src/**/*.{ts,tsx}`; no consumers in other file types.

### Architecture and Layers Affected
Page-level component (`pages/settings/administration/projectsManagement`), shared UI component (`components/Tabs`), Tailwind tokens.

### Integration Points
`useVueRouter` (`@/hooks/useVueRouter`) for `router.push({name, params})`; route constants in `@/constants/routes`; `ProjectDetailsPage` supplies `visibleTabs` (permission-filtered).

### Patterns and Conventions
Tailwind utility classes with `cn` (`@/utils/utils`); semantic colour tokens (`text-text-*`, `border-border-*`); Apache license header on files.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/` exists per AGENTS.md (components/component-patterns.md, styling/styling-guide.md, patterns/accessibility-patterns.md); not opened in this run (scoped to code). `CHANGELOG` not checked.

### Architectural Decisions
Only the inline comment in `MarketplaceManagementLayout.tsx:64-71` and the exported-contract comment at `ProjectDetailsNavigation.tsx:25-28` ("A new project-level area is one entry here, one route in router.tsx and one branch in ProjectDetailsPage").

### Derived Conventions
Route-backed tabs drive the shared `Tabs` via `activeTab` + `onChange`; focus rings are written explicitly with `focus-visible:ring-*` in newer components.

---

## 4. Testing Landscape

### Existing Coverage
- `src/components/Tabs/__tests__/Tabs.test.tsx` — ARIA: tablist role, `aria-selected` true/false, uncontrolled switching.
- `src/pages/settings/administration/__tests__/ProjectDetailsPage.test.tsx:171,310-320` — role `tab` queries and `aria-selected` via the real nav (page-level).
- No dedicated test for `ProjectDetailsNavigation` found (glob `**/__tests__/*Navigation*` under projectsManagement: none). No Marketplace layout tab test checked.

### Testing Framework and Patterns
Vitest + Testing Library + `user-event` (`vitest` imports; `vite.config.ts` `test.projects` per AGENTS.md). Class assertions are used for focus styles (`Accordion.test.tsx:49-51`).

### Coverage Gaps
No test of class names/styling or keyboard focus for either tab strip; no test of the nav's click → `router.push` args in isolation.

---

## 5. Configuration and Environment

### Environment Variables
None found relevant.

### Configuration Files
Tailwind theme tokens (`border-border-accent`, `border-border-structural`, `border-border-specific-panel-outline`, `border-text-primary`) are in use; the Tailwind config file was not opened.

### Feature Flags and Deployment Concerns
None found in the tab components. (`ProjectDetailsPage` has chargeback/cost-center flags that only affect `visibleTabs`/content.)

---

## 6. Risk Indicators

- Shared `Tab.tsx`/`Tabs.tsx` has 13+ consumers; edits to it (e.g. adding focus-visible classes) change all of them. See Consumers of Changed Contracts.
- Speculative: `TabsButton` is bound to the `Tab` shape with `element` and `Tabs` always renders a `tabpanel`; ProjectDetailsPage renders content outside the nav, so reuse is not a drop-in (`Tabs.tsx:100`). Facts only; the choice is the spec's.
- The selected/focus double band and the 4px lift both originate in `ProjectDetailsNavigation.tsx:72,84` (`p-1` + inset `after:` bar); the nav's `border-b` (line 70) differs in token from `Tabs`' `border-b`.
- Nav is `sticky top-0 z-20 -mx-6 px-6 bg-surface-base-primary`; shared strip has none of that, so sticky/bleed behaviour is local and would be retained or lost depending on the approach.
- Focus ring source is the UA default in both components (no explicit class); cross-browser appearance cannot be verified from the code.
- `p-1` on the tablist also adds `overflow-x-auto` scroll clipping context (`overflow-x-auto` forces overflow-y to clip), which is what caused the original outline clipping.
- Existing page test queries tabs by role/name only, so a markup change keeps it passing as long as roles and names persist; no style assertions would catch regressions.
- `.ai-run/guides/` were not read; conventions on accessibility may add requirements.

---

## 7. Summary for Complexity Assessment

The change is confined to one page-level component (`ProjectDetailsNavigation.tsx`, sole consumer `ProjectDetailsPage.tsx`) and possibly the shared `components/Tabs` pair, which 13+ places use. The nav currently hand-rolls its tab strip with an inset `after:` selected bar, `text-text-quaternary` inactive labels, `p-1` on the tablist, and a different border token than the shared `Tabs` used by Marketplace management; neither strip defines explicit focus-visible styles.

No novel patterns are involved: Tailwind classes, native buttons with `role="tab"`. The shared `Tabs` couples the strip to per-tab `element` content and a `tabpanel`, whereas the project nav drives route navigation and renders content in the page; Marketplace shows an existing route-driven usage. Test coverage: shared `Tabs` has ARIA tests; the nav is only covered indirectly by `ProjectDetailsPage.test.tsx` (role/aria-selected); no visual or focus assertions exist anywhere for tabs.

Key risks: blast radius if the shared component is edited, sticky/bleed layout specific to the nav, and unverifiable visual outcome (focus ring + selected line) without a browser check.

---

## 8. External References

None named by the task (MR !2335 and QA run RUN-2026-11-24-001 are quoted in the task text; not fetched).
