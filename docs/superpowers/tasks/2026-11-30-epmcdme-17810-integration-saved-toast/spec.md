# EPMCDME-17810: Integration saved toast stops covering row actions

## Problem

After a Git integration is saved, the green "Integration saved" toast appears top-right and overlaps the
"More options" button on the first row of the integrations list (`IntegrationRowActionsCell.tsx:54-93`).
The toast text has two lines because of "You are back on the same view." (`IntegrationsList.tsx:172`).
Toastify also defaults to `stopOnFocus: true` (`src/utils/toaster.ts:54`), so hovering the toast pauses its
3000 ms dismissal timer indefinitely and blocks the row actions underneath.

## Intent

The saved toast should be shorter and should dismiss on schedule, so the row actions stay usable right
after a save. Other toasts keep their current behavior.

## Approach

Two small, additive changes in `codemie-ui` only:

1. `src/utils/toaster.ts`: `success()` accepts an optional `stopOnFocus` alongside `action`. It is applied
   after the `defaultOpts` spread on both Toastify paths (no-action at `:194`, action at `:205`), so it
   overrides the default only when a caller passes it. `defaultOpts` is not edited.
2. `IntegrationsList.tsx` `reportSavedRow`: the row-visible message drops "You are back on the same view."
   and the non-action saved calls pass `{ stopOnFocus: false }`.

Alternatives considered and ruled out:
- Change `defaultOpts.stopOnFocus` to false. Rejected: it changes every success, info, warning and error
  toast, which the ticket forbids.
- Change toast position or container CSS offsets. Rejected: out of scope by the ticket.
- Keep the text and enlarge the toast width. Rejected: the ticket asks for a shorter message.

## Decisions

- Override `stopOnFocus` per call in `success()` after the `defaultOpts` spread, in both branches, over editing `defaultOpts`. Keeps the default for all other toasts.
- Apply `{ stopOnFocus: false }` to the three non-action saved calls (row visible at `:172`, no filter hides it at `:187`, filters hide it without action at `:198`) over only the `:172` call. The Jira comment recorded in `/tmp/epm17810.out` scopes the change to the non-action saved toast, and the three calls are that toast.
- Leave the action variant (`:201`) without the option over adding it. It is built with `duration: -1`, so the timer never starts and the option would have no effect.
- Keep the "Your filters hide it" line at `:198` and `:201` unchanged over shortening it. The ticket names only the "You are back on the same view." text.
- Delete `/tmp/epm17810.out` over leaving it, as the ticket's cleanup step asks. It is outside the repository, so no repository change results.
- Update the single-argument assertions in `IntegrationsList.integration.test.tsx` (L577-579, L639-641, L652) to the new text and the `{ stopOnFocus: false }` argument over leaving them failing. Same change set.
- Add no new unit test for `toaster.ts`. The existing suite mocks `toaster`, and the ticket's regression test lives in another repository.

## Acceptance criteria

1. `SuccessOptions` has an optional `stopOnFocus?: boolean`, and `success()` passes it to Toastify after the `defaultOpts` spread on both the action and no-action paths.
2. When `stopOnFocus` is not passed, `success()` behaves exactly as before (`defaultOpts.stopOnFocus` stays `true`).
3. `defaultOpts`, `successOpts`, the positioning and the CSS are unchanged.
4. The row-visible saved toast text is `Integration saved` with no second line of "You are back on the same view.".
5. The three non-action saved calls in `reportSavedRow` pass `{ stopOnFocus: false }`; the action call is unchanged.
6. Other `toaster.success`, `info`, `warning` and `error` call sites are unchanged.
7. `IntegrationsList.integration.test.tsx` assertions match the new text and the new call shape, and pass.
8. TypeScript compiles, and the repository's lint and unit test gates pass (run one at a time, reporting each).
9. `/tmp/epm17810.out` no longer exists.

## Non-goals

- No change to `codemie-test-harness` or any repository other than `codemie-ui`. The Playwright test `test_saved_toast_goes_away_while_the_pointer_is_on_the_row_actions` is updated in the companion PR https://github.com/codemie-ai/codemie-test-harness/pull/184 (strict `xfail` removed). That PR is ready but its merge is held until this UI fix is deployed to PROD and the OSS release, because the test is marked `prod_regression` and `oss_standalone`.
- No change to the default `stopOnFocus` behavior, or to `defaultOpts`.
- No change to toast positioning, `ToastContainer` offsets or global CSS.
- No change to the "created" or "deleted" toasts. Deletion uses `toaster.info` (`IntegrationsList.tsx:302`) and is out of scope.
- No change to the action variant's auto-dismiss behavior (WCAG 2.2.1 comment at `toaster.ts:202-204`).
- No change to the screen-reader announcer behavior beyond the text it mirrors.

## Constraints

- Follow the existing `toaster.ts` option-spread style.
- Keep the message in the `<header><br><content>` form that `prepareText` expects; with one line, no `<br>` is needed.

## Open risks

- Layout overlap is not measured. Shortening the text reduces toast height, but the toast still sits at the same top-right offset, so it may still touch the first row's "More options" button. Verify in the running app.
- The Playwright regression test is in another repository and is not run here; it will fail until its ticket updates it.
- The existing unit tests and lint gates have not been run against this change.
