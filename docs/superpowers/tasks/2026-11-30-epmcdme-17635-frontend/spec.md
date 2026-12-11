# EPMCDME-17635: Model retirement UI (codemie-ui)

## Goal

An admin can retire a Deprecated chat model from the Models management page, pick the Enabled model its assets move to, and see the result. Retired models show as read-only rows. Backend (MR !5017) is done; contract: `POST v1/admin/llm/{base_name}/retire` with `{ target_model }`, response `data: {assistants_updated, workflows_updated, workflows_skipped, ...}`.

## Behavior

1. **Status.** `ModelStatus` (`src/types/entity/configuration.ts:22`) gains `'retired'`. Badge, status descriptions, the page summary line and the status filter list all cover Retired. The status selector never offers Retired.
2. **Visibility.** Retired rows appear in the default table view (no filter needed). `indexModels` in `src/store/adminModels.ts` filters on the catalog `enabled` flag, not status, and the backend returns `enabled: true` for Retired models, so it keeps them; no change needed. A store test asserts a retired item from the API is kept and mapped.
3. **Read-only.** `isModelStatusEditable` (`utils/modelsSettingsDraft.ts`) excludes Retired. Retired rows have no selector (badge only), cannot be bulk-selected, are not in the draft, and offer no actions. After any reload, rows that are no longer selectable are dropped from the bulk selection, so a row selected before it was retired is not sent in a later bulk action.
4. **Row actions menu.** New actions column with a "..." menu (pattern: `ProviderActions.tsx`). "Retire model" shows only when `modelType === 'chat'`, `status === 'deprecated'` and `routerType` unset. No applicable action means no menu rendered. Column widths are rebalanced.
5. **Draft interaction.** "Retire model" is rendered disabled while the row has an unsaved draft edit (`changedModelNames`), and while the page is loading or saving.
6. **Retire popup.** Target dropdown lists only non-router chat models that are Enabled on the server and also Enabled in the draft, excluding the source. Any model in `changedModelNames` whose draft status is not enabled is excluded, so Apply changes cannot later disable a model that migrated assets sit on. Confirm is disabled until a target is chosen. While the call runs, show progress and disable confirm and cancel. When the source has `supportsImageGeneration` and the chosen target does not, show a warning that affected assistants fall back to the platform default image model. No other capability warnings.
7. **Result.** On success the popup shows assistants migrated, workflows migrated and workflows skipped (not the configurations count). On failure the popup alone shows the server error (`details`, else `message`, else status text) and the row stays Deprecated; no toast is raised, so the error is not shown twice. After a 404 or 409 the table is reloaded, since it is stale.
8. **Reload.** Retire is immediate and outside the draft flow. After a successful retire, and after a 404 or 409, the catalog reloads from the server. The draft is built once on mount, so other rows' unsaved edits and the global default selection survive the reload.
9. **Store.** One new store method wrapping the retire call with `skipErrorHandling: true` (as the global-default calls do, `src/store/adminModels.ts:191,207`), so the global error toast does not fire (`src/utils/api.ts:522`) and the popup owns error display. A result type goes in `types/entity/adminModel.ts`.
10. **User-facing selectors (AC10).** Verify that the chat LLM selector, assistant-form `LLMSelector.tsx` and data-source `modelOptions.tsx` do not offer a `retired` model. Where one filters only on `'deprecated'`, make it also exclude `retired` (defensive, no behavior change today). Models catalog page is untouched.

## Acceptance criteria

- AC1-AC10 of the ticket, as refined above.
- Tests: menu visibility rules, target list contents (including exclusion of a model whose draft status is not enabled), disabled confirm, success counts, error path leaves row Deprecated, table reload after 404 and after 409, failed retire does not call `toaster.error`, Retired row read-only and filterable, Retired row dropped from bulk selection after reload, Retire disabled with a draft edit, other rows' drafts survive reload, image-generation warning shown only in the source-yes/target-no case, store retire method (success and error), store keeps and maps a retired item.
- `npm run check:pre-commit` passes; gates run one at a time.

## Non-goals

- Bulk retirement, reverting a Retired model.
- Any backend change; the old `/retire` and `/retire/bulk` endpoints are not used.
- Retiring embedding or speech-to-text models; routers.
- Multimodal, tools or other capability-mismatch warnings.
- Notifications, project-level overrides, autorouting.
- Changes to the Models catalog page or its stub handlers.
- Offering Retired in the status selector or bulk actions.
