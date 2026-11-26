# EPMCDME-16355 Sandbox File Link Module Implementation Plan

**Goal:** One leaf module, `src/utils/sandboxFileLink.ts`, owns the sandbox link format. Every site in the spec's table uses it.
**Spec:** `docs/superpowers/tasks/2026-11-20-epmcdme-16355/spec.md`. Read it with this plan. Its call-site table defines each mapping.
**Tech:** TypeScript, Vitest (co-located `__tests__/`), Apache licence header on new files.
Commit per task using the repository's existing convention.

## Global Constraints
- The module imports nothing from `src/components/markdown/*`.
- No exported `/g` RegExp object. Export factories that return a fresh instance each call.
- Terminators: whitespace `) ] > " '` and backtick. `?` is not a terminator.
- Strict rules are moved verbatim (`artifactLink.ts:41,46,50,66,74-105`) and not changed.

## Review Focus
- Plain imported names (`my report.pdf`) on the download path: rejected with a toast and no request. `README` passes the shape check (T5).
- Emoji names: both policies must decode the backend fixture identically (T1).
- A disarmed inline link (`ID'x`) must not hide its file from the generated list (T4).
- A malformed share grant must not reach the URL (T3).
- 1- and 2-part legacy results must never leave the name `undefined` (T1, T6, T7).

---

### T1: Create the `sandboxFileLink` module
**Files:** Create `src/utils/sandboxFileLink.ts` and `src/utils/__tests__/sandboxFileLink.test.ts`.
**Produces:**
```ts
export const FILES_PATH = '/v1/files/'
export const SANDBOX_FILE_PREFIX = `sandbox:${FILES_PATH}`
export const sandboxFileRegExp: () => RegExp        // /sandbox:\/v1\/files\/<TOKEN>/g
export const inlineSandboxLinkRegExp: () => RegExp  // /\]\(sandbox:\/v1\/files\/(<TOKEN>)/g
export const splitShareToken: (id: string) => { bareId: string; query: string | null }
export const isSafeFileId: (id: string) => boolean  // shape check (validation half of getArtifactFile)
export const decodeArtifactId: (bareId: string) => [string, string, string] | null  // strict
export const decodeFileName: (id: string) => string[] // lenient: [] or exactly 3 strings
```
- Both regexes are built from one token-class source string: `[^\s)\]>"'\`]+`.
- `walkSegments(data): string[] | null` stays private. It walks code points with `SEGMENT_HEAD` (the logic at `artifactLink.ts:87-99`).
- Strict: padding check, then fatal UTF-8, then the walker, or a legacy split when there is no head. Exactly 3 parts, otherwise `null`.
- Lenient: `atob` and non-fatal UTF-8; `[]` if decoding fails. When there is no head at the start, or the walker returns `null`, use `split('_')`. Pad with `''` to 3 parts and truncate to 3.
- The header comment states the spec's "Which one to call" rule.

- [ ] Step 1: Write the failing tests:
  - **AC7:** each terminator ends the match; `?share_token=abc` stays inside the match; two calls return distinct RegExp objects.
  - **Split:** `'A?share_token=x'` returns `{bareId:'A', query:'share_token=x'}`. `''` returns `{bareId:'', query:null}`.
  - **Shape check:** accepts a UUID, base64, and `README`. Rejects `my report.pdf`, `..`, `/x`, `../x`, `A?x=1`, and `A?share_token=a?b`.
  - **AC2:** non-base64 and `''` return `[]`. Current format returns 3 strings. Legacy `a_b_c_d` returns `['a','b','c']`. Legacy `a_b` returns `['a','b','']`.
  - **AC6:** `OX5pbWFnZS9wbmcxMH51c2VyQHguY29tMTJ+cmVwb3J0IPCfmIAucG5n` gives `['image/png','user@x.com','report 😀.png']` under both decoders.
  - Move the `decodeArtifactId` cases from `artifactLink.test.ts:305-345` into this file.
- [ ] Step 2: Run `npx vitest run src/utils/__tests__/sandboxFileLink.test.ts`. Expect FAIL (the module is missing).
- [ ] Step 3: Implement the module.
- [ ] Step 4: Re-run. Expect PASS.

Test-first: yes — the terminator, split, shape-check, lenient and emoji cases fail until the module exists.

### T2: Point `artifactLink` and `MarkdownTokens` at the module
**Files:** Modify `src/components/markdown/artifactLink.ts:41-105,114-120` and `src/components/markdown/MarkdownTokens.tsx:88`.
- `getArtifactFile` calls `splitShareToken`, `isSafeFileId` and `decodeArtifactId` from the module. Delete the moved constants and the local `decodeArtifactId`.
- `MarkdownTokens.tsx:88` uses `splitShareToken(...).bareId`.
- Keep `filesPrefix`, `getArtifactLink`, `isDisarmedLink` and `hasSeamRenderedLink`.
- [ ] Step 1: Apply the change. Run `npx vitest run src/components/markdown` and expect PASS.

Test-first: no — this is a refactor with unchanged rules; the existing `artifactLink.test.ts` and chip tests pin it.

### T3: Validate share grants in `sharedFileGrants`
**Files:** Modify `src/utils/sharedFileGrants.ts:27-51` and `src/utils/__tests__/sharedFileGrants.test.ts`.
- Use `sandboxFileRegExp()` and `SANDBOX_FILE_PREFIX` from the module.
- `resolveSharedFileToken(token)` returns the granted value only when `isSafeFileId(granted)` is true and `splitShareToken(granted).bareId === token`. Otherwise it returns `token`.
- `set` and `clear` are unchanged.
- [ ] Step 1: Write the failing tests:
  - Grant `ID?share_token=a-b` resolves to `ID`.
  - Grant `OTHER?share_token=abc` for `ID` resolves to `ID`.
  - A valid grant still resolves to the granted value.
  - `resolveSandboxFileUrls` leaves the bare token for a bad grant.
- [ ] Step 2: Run the test file. Expect FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Re-run. Expect PASS.

Test-first: yes — a malformed or mismatched grant is used verbatim today.

### T4: Use the shared pattern in `ChatAiGeneratedFiles`
**Files:** Modify `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiGeneratedFiles.tsx:22-39` and `ChatAiMessage.artifactLinks.integration.test.tsx` (in the same folder's `__tests__/`, or the nearest existing generated-files test).
- `inlineTokens` is built from `content.matchAll(inlineSandboxLinkRegExp())`.
- A match counts only when `getArtifactFile(m[1])` accepts it. Store `splitShareToken(file.fileId).bareId`.
- Delete `INLINE_ARTIFACT_LINK`.
- [ ] Step 1: Write the failing tests:
  - `](sandbox:/v1/files/ID?share_token=abc)` hides `ID`.
  - `](sandbox:/v1/files/ID)` hides `ID`.
  - `](sandbox:/v1/files/ID'x)` keeps `ID` listed.
- [ ] Step 2: Run. Expect the share-token case to FAIL today, because the current pattern stops at `?` and captures `ID`. Confirm which case fails and record it.
- [ ] Step 3: Implement.
- [ ] Step 4: Re-run. Expect PASS.

Test-first: yes — the `ID'x` and share-token cases pin AC8.

### T5: Validate ids on the `downloadFile` path
**Files:** Modify `src/store/files.ts:19-24,118-144,161-165` and `src/store/__tests__/files.test.ts`.
- `FILE_URL_SEGMENT` becomes `FILES_PATH`.
- `downloadFile` runs `isSafeFileId(fileUrl)` first. When the check fails, call `toaster.error('Cannot download file: invalid file reference')` and `return`, the same way `uploadFiles` uses `toaster` (`:80`). `downloadFile` has no try/catch.
- After the check, `bareId = splitShareToken(fileUrl).bareId`. Then run the existing UUID, `decodeFileName(bareId)[2]`, and stream branches. The URL is still `v1/files/${fileUrl}`.
- [ ] Step 1: Write the failing tests. Mock `toaster`.
  - `downloadFile('my report.pdf')`: no `api.get` or `downloadFileStream` call, and `toaster.error` is called once.
  - `downloadFile('README')`: passes the shape check and sends `v1/files/README` (pins today's behaviour).
  - Keep the existing UUID, base64 and `?share_token=` URL assertions (AC9).
- [ ] Step 2: Run. Expect FAIL on the `my report.pdf` case.
- [ ] Step 3: Implement.
- [ ] Step 4: Re-run. Expect PASS.

Test-first: yes — `my report.pdf` sends a request today and shows no toast.

### T6: Migrate `useFileUpload` and the Quill mentions
**Files:** Modify `src/hooks/useFileUpload.tsx:21,68-78`, `src/components/Editor/quillModules.ts:21,174`, and `src/hooks/__tests__/useFileUpload.test.tsx:20,44-53,542-566`. Add a Quill test file under `src/components/Editor/__tests__/`.
- `useFileUpload`: `decoded = decodeFileName(splitShareToken(fileInput).bareId)`. The name is `decoded[2] || fileInput`. Remove the try/catch.
- Quill: skip the mention when `decodeFileName(fileName)[2]` is falsy.
- Mocks move to `@/utils/sandboxFileLink` and return arrays. Rewrite the mocked throw as `[]` with the same raw-value fallback.
- [ ] Step 1: Write the failing tests with the real decoder on `btoa`-built ids:
  - `createFileMetadata('README')` has name `'README'` and does not throw.
  - Current-format and legacy names are shown.
  - The Quill `extractFileItems` case skips undecodable or empty-name ids without an exception and keeps valid ones (AC5).
- [ ] Step 2: Run. Expect FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Re-run. Expect PASS.

Test-first: yes — the Quill mention throws today and the `README` legacy name is wrong.

### T7: Migrate `getFileNameFromUrl` and `iconUrl`
**Files:**
- `src/pages/assistants/components/AssistantForm/components/AssistantSetup/utils/getFileNameFromUrl.ts:17-33`
- `src/utils/iconUrl.ts:17,28-33`
- `getFileNameFromUrl.test.ts`
- `src/pages/workflows/components/__tests__/workflowSchema.test.ts`
- an `iconUrl` test (`src/utils/__tests__/iconUrl.test.ts`; create it if missing)

Changes:
- `getFileNameFromUrl`: slice at `FILES_PATH`, with no share-token split. When the decoder returns a non-empty result, the name is `decoded[2]` (`''` allowed). `[]` maps to `null`.
- `iconUrl`: non-empty maps to `decoded[2]`; `[]` maps to `null`.
- Both files drop their try/catch.
- Mocks move to the module path and return arrays. Mocked throws become `[]` with the same `null` fallback.
- [ ] Step 1: Write the failing tests with the real decoder:
  - Current format, legacy with 3 parts, legacy with fewer than 3 parts, and non-base64.
  - `decodeIconName` on a legacy `workflow-icons/x` token is accepted (AC4).
- [ ] Step 2: Run. Expect FAIL.
- [ ] Step 3: Implement.
- [ ] Step 4: Re-run. Expect PASS.

Test-first: yes — legacy names come out `''` today.

### T8: Delete the old decoders
**Files:** Modify `src/utils/utils.ts:251-285`, `src/utils/helpers.ts:221-259`, `src/utils/__tests__/utils.test.ts:62-72`, `src/utils/__tests__/helpers.test.ts:102-133`, and the `artifactLink.ts:68-73` docstring.
- Delete `utils.decodeFileName`, `stripFileTokenQuery`, `helpers.decodeFileName` and their `FILENAME_*` constants.
- Move the helpers decoder cases into `sandboxFileLink.test.ts`. The case at `:129-131` now expects the padded 3-string result.
- [ ] Step 1: Apply the change. `rg "decodeFileName|stripFileTokenQuery" src` must show only module exports and imports. Run `npx vitest run src/utils`. Expect PASS.

Test-first: no — this is deletion only; T1 holds the moved cases.
