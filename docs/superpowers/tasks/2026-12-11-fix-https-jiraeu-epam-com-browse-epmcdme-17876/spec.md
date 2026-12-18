# EPMCDME-17876: Make the model-override sign open the User-Level Model Override popup

## Problem

In the project members table, a user with a model override shows a sign (`renderModelOverrideCell`, `src/pages/settings/administration/projectsManagement/ProjectMembersManager.tsx:330-342`). It is a non-interactive icon, so an admin cannot see which models the override selects. The budget override cell, by contrast, opens its popup on click (`UserBudgetsCell.tsx:77-89`, wired at `ProjectMembersManager.tsx:977-979`).

The popup already exists and is mounted in the same component (`ProjectMemberModelOverrideModal`, `:1250-1299`). It is opened today only through `openModelOverrides` (`:833-847`), from the row menu "Override models" and the bulk action. It initialises from the user's override map, so it already shows the selected models.

## Behavior

- The sign becomes a real `<button type="button">` that calls `openModelOverrides([user])`, the same call the row menu makes for one user. It reuses the popup, its state, store and API unchanged.
- The click does not select or deselect the table row: the handler calls `e.stopPropagation()`, as `UserBudgetsCell.tsx:77-89` does. `Table.tsx:128,358` selects on row click for managers.
- The button keeps the existing tooltip text and carries an `aria-label` ("Open model override for <name or email>"), because the column header is empty. It is keyboard-focusable by being a native button. Visual change is limited to a hover state matching the budget cell (`hover:bg-surface-specific-dropdown-hover`) and a pointer cursor.
- The sign is shown only to admins with the feature flag on (`isUserModelOverrideEnabled`, `:423`). The click target inherits that, so no new permission check is needed.
- If the override load is not `ready`, the existing guard in `openModelOverrides` shows its error toast and does not open the popup. The sign only renders after a successful load, so this is a defensive path, not a new one.
- The popup opens in its current editable form (models, default model, Reset, Cancel, Apply). Set and edit paths from the row menu and bulk action are unchanged.

## Scope of change

One file, `ProjectMembersManager.tsx`: `renderModelOverrideCell` takes the user and an open handler (or moves inside the component), and the `modelOverride` entry in `customRenderColumns` (`:939-940`) passes them. The `customRenderColumns` `useMemo` deps already include `openModelOverrides` and `modelOverrideEnabled` (`:1047-1068`).

## Acceptance criteria

1. The model-override sign is a focusable button for an admin (project or platform admin, flag on).
2. Clicking it opens `ProjectMemberModelOverrideModal` for that user, titled with the user's name or email.
3. The popup shows the models selected for that user and the user's default model.
4. The click does not change row selection, and it matches the budget-cell interaction (click opens the popup).
5. Row menu "Override models", the bulk action, Apply and Reset keep working as before.

## Non-goals

- No new popup, no read-only popup mode, no new store, API or type.
- No change to `ProjectMemberModelOverrideModal`, `openModelOverrides` or its load-status guard.
- No change to the budget override cell or `BudgetOverrideIndicator`.
- No new sign in other tables: the analysis found only one place that renders it.
- No change to the column width, header or feature flag.
- No new tests unless requested (AGENTS.md); neither the sign nor the budget click has coverage today.

## Decisions

- Reuse the existing editable popup over a new read-only view: the ticket asks for the same popup as the budget override, and no read-only mode exists.
- Native `<button>` with `stopPropagation` over a div with `stopRowPropagationProps` (`:232`): it is the convention of the budget cell and gives keyboard access for free.
- Keep the load-status guard as is over bypassing it: an empty map would make Apply overwrite real overrides.
- Add an `aria-label` to the button over relying on the tooltip alone: the column header is empty.
- Open through `openModelOverrides([user])` over setting `modelOverrideUsers` directly: one path keeps the guard and the row-menu behavior.

## Open assumptions

- The sign opens the popup for its own row regardless of current row selection. The row menu disables "Override models" when the selection holds other users (`:1019-1025`); that rule is not applied to the sign. This is an assumption, not read from code.
