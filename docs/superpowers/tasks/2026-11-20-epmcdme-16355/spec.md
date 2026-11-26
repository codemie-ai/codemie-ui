# EPMCDME-16355 — One module for the sandbox artifact link format

## Why

The `sandbox:/v1/files/<id>` link format is handled in several places, and they disagree with each other. The pattern, the id alphabet, the `?share_token=` query and id decoding are spread over `artifactLink.ts`, `sharedFileGrants.ts`, two `decodeFileName` helpers (one throws on a bad id, the other returns `[]`), a second pattern in `ChatAiGeneratedFiles.tsx:24`, two ad-hoc query strips and a `/v1/files/` slice. Every new caller has to choose one of them, and each choice behaves differently. This task gives the UI one leaf module, as the backend already has one (`codemie/.../file_service/sandbox_links.py`).

## What changes

A new leaf module, `src/utils/sandboxFileLink.ts`, owns everything below. It imports nothing from `src/components/markdown/*`, which avoids the `artifactLink` ↔ `Markdown.utils` ↔ `sharedFileGrants` cycle.

- **Paths and link pattern.** `FILES_PATH = '/v1/files/'` and `SANDBOX_FILE_PREFIX = 'sandbox:' + FILES_PATH`. The sandbox regex (moved from `sharedFileGrants.ts:27-29`) and the `](`-anchored inline-link regex are both built from one token class whose terminators are the backend's: whitespace `) ] > " '` and backtick. `?` is not a terminator. No `/g` regex object is exported for `.test()` or `.exec()`.
- **Share-token split.** One function that splits an id into its bare id and its query, used wherever code does `split('?')[0]` today, the strict check included.
- **Shape check.** The validation half of `getArtifactFile` (`artifactLink.ts:114-127`), with its rules unchanged: `SAFE_FILE_ID_PATTERN`, not all dots, no `PATH_ESCAPE_PATTERN`, at most one query, and that query matching `SHARE_TOKEN_QUERY`. It accepts every UUID id and every base64 id.
- **One segment walker.** One code-point walker over a decoded id, which counts lengths the way backend `StringSerializer.deserialize` does (`artifactLink.ts:89-99`). Two policies sit on top of it:
  - **Strict:** `decodeArtifactId` = walker + padding check + fatal UTF-8 + exactly 3 parts. Returns `null` on any failure.
  - **Lenient:** the only `decodeFileName` = walker + legacy `_` fallback. It never throws. It returns `[]` when base64 decoding fails, and otherwise always exactly three strings `[mimeType, owner, name]`: a missing part is `''`, and parts past the third are dropped.

**Which one to call** (repeated as the module's header comment): ids that come from model or message text (chip, disarm check, generated-files list) go through the shape check and the strict decoder. Ids the product stored itself (uploads, editor mentions, icons, download) go through the lenient decoder. Every path that carries a share token parses it with the split and the shape check.

`artifactLink.ts` keeps what belongs to rendering (`filesPrefix`, `getArtifactLink`, `isDisarmedLink`, `hasSeamRenderedLink`, the chip token) and imports the rules from the module. `sharedFileGrants.ts` keeps the grant map.

### Call sites migrated (every site found)

| Site | Today | After |
|---|---|---|
| `quillModules.ts:174` | throws on bad id | name `decoded[2]` falsy (incl. `[]`) → mention skipped |
| `getFileNameFromUrl.ts:19-33` | own `/v1/files/` const, try/catch → `null` | slices at `FILES_PATH`, no share-token split (as today); non-empty result → name `decoded[2]` (may be `''`, as today); `[]` → `null` |
| `useFileUpload.tsx:68-78` | try/catch → raw value | name `decoded[2] \|\| fileInput` |
| `iconUrl.ts:28-33` | try/catch → `null` | non-empty result → name `decoded[2]`; `[]` → `null` |
| `files.ts:24,118-144` | own `/v1/files/` const, helpers decoder, `stripFileTokenQuery`, no check | `FILES_PATH`; split + shape check, then the existing UUID / decode / stream branches |
| `sharedFileGrants.ts:42-51` | grant used unchecked | shared pattern; a granted value is used only when it passes the shape check and its bare id equals the token, otherwise the bare token stays |
| `MarkdownTokens.tsx:88` | inline `split('?')[0]` | shared split |
| `ChatAiGeneratedFiles.tsx:24,36-39` | own regex, stops at `?` | shared inline-link regex; an inline id counts only when `getArtifactFile` accepts the match, compared by its bare id |

`utils.decodeFileName`, `helpers.decodeFileName` and `stripFileTokenQuery` are deleted.

## Acceptance criteria

1. One module owns the paths, link pattern, shape check, share-token split and both decode policies. Each consumer uses what it needs from it: the chip and the generated-files list use the shape check and the strict decoder; `resolveSandboxFileUrls` uses the pattern, the split and the shape check; `downloadFile` uses the split, the shape check and the lenient decoder.
2. Exactly one `decodeFileName` exists in `src/`. It never throws, returns `[]` when it cannot decode, and otherwise always returns three strings. Unit tests cover non-base64, empty, current format, legacy with 3+ parts and legacy with fewer than 3 parts.
3. Every site in the table uses the module. Apart from AC4, AC5, AC6 and AC10, behavior is unchanged. Mock paths and mock return values move to the `[mimeType, owner, name]` array. Each mocked-throw case (`getFileNameFromUrl.test.ts`, `workflowSchema.test.ts`, `useFileUpload.test.tsx`) is rewritten to return `[]` and asserts the same fallback. `getFileNameFromUrl`, `createFileMetadata` (including `'README'`), `decodeIconName` and the Quill mention decoding each get cases that run the real decoder on `btoa`-built ids. `helpers.test.ts:129-131` changes from a short array to the padded three-string result.
4. Legacy-format files show their original name (the part before its first `_`) in editor mentions, the upload list and the icon picker. As a consequence, a legacy icon token whose name starts with `workflow-icons/` is accepted by `workflowSchema.ts:38` and `LogoUploadPanel.tsx:65`. Downloads keep using that name, as today.
5. A Quill file mention with an undecodable id or an empty name is skipped, with no exception.
6. Names outside the basic plane (such as emoji) decode as the backend encodes them, in both policies. A test encodes `['text/plain','u','😀.txt']` the way the backend serializer does and decodes it with both.
7. The module's regex terminators match `SANDBOX_FILE_RE` (`sandbox_links.py:31`). A test pins each terminator (whitespace `) ] > " '`, backtick) and checks that a `?share_token=` query stays inside the match.
8. The generated-files list hides a file only when its inline link renders as a chip. Tests cover links with and without `?share_token=`, and `](sandbox:/v1/files/ID'x)` keeps the file listed.
9. `downloadFile` sends the same request URL as today for UUID ids, base64 ids and ids with `?share_token=`.
10. `downloadFile` sends no request for an id that fails the shape check and reports it through its existing error toast. `resolveSandboxFileUrls` ignores a granted value that fails the shape check.

## Non-goals

- Support for future file id versions, until the backend defines one.
- Rejecting on the download path anything the shape check accepts, in particular plain UUID ids.
- Changing the strict check's rules, or loosening it to the lenient decoder.
- Changing how grants are stored or set by the shared-chat flow.
- Changes to the backend.

## Decisions

- Keep the legacy name everywhere over dropping it — the decoder has to pick one legacy behavior — user
- Strict check and lenient decoder side by side in one module over merging them into one decoder — the chip must keep rejecting invented ids — user
- Skip a malformed Quill mention quietly over showing the raw id — AC2 removes the throw — user
- The download and shared-link paths run the chip's shape check on the id and share token over only splitting the token — Scenario 3; UUID ids stay allowed — user, answers AR-7
- Move the `ChatAiGeneratedFiles` pattern into the module over leaving it as a non-goal — AC4 scope — user
- Migrate every site found over only the ones the task names — the 7-vs-5 count — user
- The lenient decoder returns `[]` or exactly three strings over the raw variable-length `helpers` array — short results left the name `undefined` at four callers
- One code-point walker under both policies over two independent walkers — one port of the backend format
- A legacy `workflow-icons/` token becomes a valid stored icon over special-casing it to stay rejected — it follows from keeping the legacy name everywhere
- A leaf module in `src/utils/` over extending `artifactLink.ts` — avoids the import cycle with `Markdown.utils.ts`
- The generated-files check keeps its `](` link anchor over matching bare `sandbox:` mentions — keeps the hidden set unchanged
- The inline set takes only links the strict check accepts over every pattern match — a disarmed link must not hide its file
- `getFileNameFromUrl` does not split the share token before decoding over splitting it — keeps today's `null` for URLs with a query

## Assumptions and risks

- Assumption: no id that downloads today fails the shape check. The check accepts both UUID and base64 ids, and the backend rejects anything outside that alphabet. AC9 and AC10 check this.
- Assumption: `downloadFile`'s existing error toast is the right place to report a rejected id. The plan confirms the current error path.
- The emoji mismatch between the old walkers (AC6) was found by reading the code, not by running it.
- Stored `icon_url` values were not sampled. Legacy or relative `/v1/files/` icons may now validate differently (AC4).
