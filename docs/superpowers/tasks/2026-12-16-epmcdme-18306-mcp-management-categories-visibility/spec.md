# EPMCDME-18306 MCP management table: shared badges — Spec

## Problem

The MCP management table draws Categories, Visibility and Status with ad-hoc rectangular badges in `src/pages/settings/administration/utils/columnRenderers.tsx` (categories 54-65, `is_public` 73-83, `is_active` 85-95). They differ from the pills on Datasources and other admin tables. Frontend only: no store, API or type change.

## Approach

Replace the three renderers' markup with shared components. Keys `categories`, `is_public`, `is_active` and the column definitions in `MCPManagementPage.tsx:50,70,75` stay as they are.

- **Status**: `StatusBadge` from `@/components/StatusBadge/StatusBadge` (the directory copy, which accepts `className`). Active uses the Success status, Inactive uses NotStarted. A `font-semibold` override matches the Datasources tag, which is semibold where StatusBadge is bold. The dot is shown. The label text stays Active/Inactive. (story AC1, AC4)
- **Visibility**: the same `StatusBadge` without a dot. Public uses Warning (the amber `aborted-*` palette; Pending is the cyan `interrupted-*` palette and is not amber), Private uses NotStarted, with the same semibold override. Labels "Public"/"Private", uppercase through the shared pill. (story AC2)
- **Categories**: `SkillCategoryBadge` (`src/components/SkillCategoryBadge.tsx`) per category, inside a wrapper that keeps `flex flex-wrap gap-1`. An empty or missing list renders an empty cell with no wrapper spacing or placeholder. (story AC3, AC6)
- **Live regions**: `StatusBadge` carries `role="status"` on each instance, which would make one live region per row. Add one optional property to the directory `StatusBadge` that switches the role off. The default is unchanged and the name and mechanism are left to the implementer. The visible text must stay readable to a screen reader, and `aria-label` must not be removed in a way that hides it. The MCP cells use this property. (story AC7)
- **Layout**: pills stay on one line (`whitespace-nowrap` is already in StatusBadge). The implementer checks that "INACTIVE" and "PRIVATE" fit in the 10% columns without overflow. No width change is allowed. (story AC8)
- **Reviewer evidence**: the MR carries light and dark theme screenshots of the table, with the category badge next to the pills. (story D6)

## Acceptance criteria

1. Status shows Active as a rounded pill with a green dot and uppercase 10px semibold text, and Inactive as the same pill in neutral colours. (story AC1)
2. Visibility shows Public as a dotless amber pill and Private as a dotless neutral pill. (story AC2)
3. Each category uses the shared category badge, wraps inside the column, and no in-progress blue chip styling remains. (story AC3)
4. Colours, shape, size and weight of Active/Inactive match the Datasources Completed/neutral tags in light and dark themes. (story AC4)
5. The three renderers contain no ad-hoc badge classes (own padding, radius, border or colour). The only classes left are the layout wrapper and the weight override. (story AC5)
6. A server without categories gives an empty cell. (story AC6)
7. The MCP pills do not create a live region per row, and their text stays readable. (story AC7)
8. The longest values stay on one line without overflow. (story AC8)
9. New unit tests cover Active/Inactive, Public/Private, categories (several and none), and the new StatusBadge property (default role is kept, and the property removes it). The existing MCP management tests still pass. (story AC9)

## Non-goals

- Changing the look or behaviour of `StatusBadge`, `SkillCategoryBadge` or `DataSourceStatus`, or merging the two StatusBadge copies. The one additive optional property is the only shared-component change. (story NG1)
- The category chips in `MCPMarketplaceCard`/`MCPServerCard` and the Active/Inactive text in `MCPServerDetails`. (story NG2)
- Adding a Public/Private pill to Datasources or other pages. (story NG3)
- Column order, widths, sorting or data in the MCP table. (story NG4)

## Decisions

- Visibility as a shared dotless pill (Public amber, Private neutral) over plain text, since Datasources has no Public/Private visual. D1 — user
- Reuse the shared StatusBadge for Status over the DataSourceStatus tag, which only knows indexing states, with a semibold override. D2
- Use `SkillCategoryBadge` for categories over `Badge` or keeping `getCategoryColor`, because the ticket names it. D3
- Use the directory StatusBadge copy imported by its full path over the older `components/StatusBadge.tsx`, which has no `className`. D4
- Add one optional StatusBadge property to switch off the live-region role over one live region per row, or an announcer hook. D4
- Take the category badge look as it is, with screenshots in the MR, over aligning the marketplace and details chips. D6
- Datasources Status column as the reference for AC4, with no reference for Public/Private. D5

## Risks and assumptions

- Assumption: the bare `@/components/StatusBadge` resolves to the older file, which is unverified (analysis section 2). The spec avoids it by using the full path.
- `SkillCategoryBadge` has no in-app precedent and uses `rounded-lg py-1.5`, so it may look different from the pills. The screenshots are the check.
- Pill fit in the 10% columns is unmeasured.
- Category rows may be taller than before, and `MCPManagementPage` tests may query `role=status`. The implementer checks both.
