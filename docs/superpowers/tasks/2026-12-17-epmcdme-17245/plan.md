# Hosted per-person download sharing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Let sharers grant, change and see per-person download in the hosted share dialog, remind who can download when a version goes live, and show Download to grantees.

**Architecture:** Extend the one `SharePopup` with an opt-in `access` prop object (hosted on, assistants off). Hosted wrapper and store carry the new download-access calls. `hostedAccess.ts` stays the only reader of access flags.

**Tech Stack:** React, TypeScript, Valtio, Tailwind, Vitest + Testing Library.

**Spec:** `technical-analysis.md` (backend contract in Section 2 and 8) and `ticket.local.md` in this directory.

Commit per task using the repository's existing convention (ticket key EPMCDME-17245). Do not touch assistant behaviour beyond keeping its tests green.

## Acceptance criteria
- AC1: Allowing download shows a warning (full original upload of the live and every future live version, including files the live site does not serve); grant saved only after confirm; cancel changes nothing.
- AC2: Per-person change (allow/stop download, remove) applies at once; allow asks the same confirmation; each row shows view-only or view-and-download.
- AC3: Activate window and Reinstate window remind that people with download access can download the version's full original upload and list them; same for everyone who can make a version live; no extra confirmation.
- AC4: Grantee with live version sees Download in More options; live version only.
- AC5: No live version or suspended: no Download.
- AC6: No flag or cannot share: no Download, no access controls.
- AC7: Assistant sharing behaves exactly as before.
- AC8: Failed grant or download shows an error, dialog reloads real state, no partial file.

## Assumptions (not blocking)
1. `SharePopup` gets optional `access`; absent means identical to today (AC7). Extend, not fork.
2. Allow-download always goes through `ConfirmationModal`; stop-download and remove apply at once. "via link" rows show the badge and no access controls.
3. New download-access POST/DELETE; share/unshare/download-access responses return the updated `shared_with`, used as real state. Errors map `CREATOR_ALREADY_HAS_ACCESS`, `APP_SUSPENDED` and then reload state.
4. Live Download follows server `can_download_live` for non-managers; versioned download stays manager-only; no UI recompute.
5. Both Activate confirmation and Reinstate show the reminder from shared-with `can_download` people; if shared-with is refused, show the generic reminder without names and never block activation.
6. Design: per-row select/label from existing UI components and Tailwind tokens.

## Global Constraints
- Copyright header on every new file; `skipErrorHandling` plus mapped messages (`hostedErrorMessage`).
- No Download for non-live versions for non-managers; no hosted-only dialog.

## Review Focus
- Creator included in grant: `CREATOR_ALREADY_HAS_ACCESS` message shown (Task 2).
- Allow request fails after confirm: row stays view-only after reload (Task 2).
- Suspended app: allow fails with `APP_SUSPENDED` message; stop and remove still work (Task 2).
- Shared-with refused for an activator: Activate still works (Task 4).
- App with no download people: windows unchanged (Task 4).

### Task 1: Types, sharing client, store calls

**Files:**
- Modify: `src/types/entity/sharing.ts:16`
- Modify: `src/components/sharing/sharingClient.ts:22-50`
- Modify: `src/store/hostedApplications.ts:290,628`
- Test: `src/components/sharing/__tests__/sharingClient.test.ts`
- Test: `src/store/__tests__/hostedApplications.integration.test.ts`

**Interfaces:**
- Produces: `SharedWithUser.can_download?: boolean`; `SharingClient.share/unshare(ids): Promise<SharedWithUser[] | void>` (hosted returns the list, assistants unchanged); optional `SharingClient.allowDownload?(ids): Promise<SharedWithUser[]>` and `stopDownload?(ids)` hitting `POST|DELETE {id}/download-access` with `{user_ids}`, enabled only for the hosted client.

Test-first: yes — client test: `allowDownload(['u1'])` POSTs `{appPath}/{id}/download-access` with `{user_ids:['u1']}` and returns the unwrapped `shared_with`; `stopDownload` uses DELETE; assistant client exposes neither.

- [ ] Write failing tests for both clients, run, see FAIL.
- [ ] Add the field, the optional methods and the hosted wiring (reuse `createSharingClient` request helpers, `skipErrorHandling`); keep `bindSharing` dropping the current user.
- [ ] Run the two test files; expect PASS.

### Task 2: SharePopup per-person access (opt-in)

**Files:**
- Modify: `src/components/sharing/SharePopup.tsx:26-50,184-213,288`
- Modify: `src/components/sharing/SharedWithList.tsx:29-64`
- Test: `src/components/sharing/__tests__/SharePopup.test.tsx`

**Interfaces:**
- Consumes: Task 1 types.
- Produces: `SharePopupProps.access?: { allowDownload(ids: string[]): Promise<void>; stopDownload(ids: string[]): Promise<void>; confirmText: string; errorMessage(e: unknown): string }`; `SharedWithList` optional `onAccessChange?(user, allow: boolean)` rendering view-only / view-and-download select per row (none for `grant_source==='link'`).

Test-first: yes — with `access`: choosing "view and download" opens `ConfirmationModal` with the AC1 disclosure; cancel calls nothing; confirm calls `allowDownload([id])`; choosing view-only calls `stopDownload` at once; failure shows the mapped message and calls `loadSharedWith` again. Without `access`: no select rendered (AC7), existing tests unchanged.

- [ ] Write failing tests (above, including link-row and creator-error cases), run, see FAIL.
- [ ] Implement per-row select in `SharedWithList` using the existing `src/components/form/Select/Select.tsx` (pinned by user; no new custom UI primitives, no `SelectButton`/`DropdownButton`) and existing tokens; wire state, confirmation and reload-on-error in `SharePopup`; guard against stale loads using the existing load-id pattern (`:99-103`).
- [ ] Run `SharePopup.test.tsx` and `ShareAssistantPopup.test.tsx`; expect PASS.

### Task 3: Hosted wrapper wiring and copy

**Files:**
- Modify: `src/pages/applications/hosted/HostedSharePopup.tsx:34-43`
- Modify: `src/store/hostedApplications.ts` (error code messages near `:136`)
- Test: `src/pages/applications/hosted/__tests__/HostedSharePopup.test.tsx`

**Interfaces:**
- Consumes: Task 2 `access`, Task 1 client methods.
- Produces: message map for `CREATOR_ALREADY_HAS_ACCESS`, `APP_SUSPENDED` via `hostedErrorMessage`.

Test-first: yes — hosted popup passes `access`, calls `onChanged` after allow/stop, shows "view only" copy updated to mention optional download; with `canGrant` false (AC6) no access select is shown; assistant popup shows none.

- [ ] Write failing tests, run, see FAIL.
- [ ] Wire `access` only when `canGrant`; update copy at `:34` (no longer "view-only" absolute); add the two code messages.
- [ ] Run the hosted and assistant popup tests; expect PASS.

### Task 4: Download for grantees

**Files:**
- Modify: `src/pages/applications/hosted/hostedAccess.ts:57-70`
- Modify: `src/types/entity/hostedApplication.ts:101`
- Test: `src/pages/applications/hosted/__tests__/hostedAccess.test.ts`

Test-first: yes — non-manager with `can_download_live: true` gets the Download item; same app with the flag absent or suspended gets none; manager behaviour and versioned download (`HostedVersionList`) unchanged.

- [ ] Write failing tests, run, see FAIL.
- [ ] Move the live Download push out of `isManager`, keyed only on `app.can_download_live`; fix the "Managers only" doc comment.
- [ ] Run `hostedAccess.test.ts` and `HostedApplicationCard` tests; expect PASS.

### Task 5: Activation reminder in Activate and Reinstate windows

**Files:**
- Create: `src/pages/applications/hosted/DownloadReminder.tsx`
- Modify: `src/pages/applications/hosted/HostedDetailsDialogs.tsx:56-76`
- Modify: `src/pages/applications/hosted/HostedSecurityDialog.tsx:46` (reinstate only)
- Test: `src/pages/applications/hosted/__tests__/DownloadReminder.test.tsx`, `HostedSecurityDialog.test.tsx`, `HostedApplicationDetails.integration.test.tsx`

**Interfaces:**
- Produces: `DownloadReminder({ appId }: { appId: string })` loads `hostedApplicationsStore.sharing.loadSharedWith`, renders nothing when no `can_download` people, a named list plus the AC3 sentence otherwise, and the generic sentence without names when the load is refused.

Test-first: yes — Activate window with two `can_download` people lists both and still confirms with one click; no such people renders no block; refused load renders the generic text and Activate/Reinstate stay enabled; suspend mode of `HostedSecurityDialog` shows no reminder.

- [ ] Write failing tests, run, see FAIL.
- [ ] Implement the component; render it inside the Activate `ConfirmationModal` message (not Cancel) and in the Reinstate dialog.
- [ ] Run the three test files plus `version-selection-eligibility.integration.test.tsx`; expect PASS.

## Self-review
- negative-constraints: assistants unchanged (Task 2, 3 tests); no non-live download for non-managers (Task 4); no extra confirmation on activation (Task 5); no backend, links or SDK work (none planned); no partial file (existing `downloadOriginal` saves after full response, untouched).
- Reinstate sends no version choice (D4): window only gains the reminder.
