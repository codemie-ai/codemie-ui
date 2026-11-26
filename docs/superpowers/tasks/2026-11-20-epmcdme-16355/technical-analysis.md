# Technical Research

**Task**: sandbox artifact-link decodeFileName share-token
**Generated**: 2026-11-20
**Research path**: codegraph

---

## 1. Original Context

EPMCDME-16355 — Unify the sandbox artifact link format in one UI module.
Workspace context: Docker compose runs from ~/codemie-dev/. Back-end in ../codemie/, UI in ../codemie-ui/ (this repo), MCP-Connect ../codemie-mcp-connect-service/, plugins ../codemie-pugins, docs ../docs-1/.

## Description
Found during code review of codemie-ui MR !1945 (EPMCDME-14735), thread U4. The artifact link format - the `sandbox:/v1/files/<id>` pattern, the file id alphabet, the `share_token` query shape, and the file id decoding - is spread across `src/components/markdown/artifactLink.ts`, `src/utils/sharedFileGrants.ts`, and two `decodeFileName` helpers that disagree on failure behavior: `src/utils/utils.ts` throws on a malformed id, while `src/utils/helpers.ts` returns `[]`. These helpers have 7 call sites (quill editor modules, assistant setup `getFileNameFromUrl`, `useFileUpload`, files store, artifact chip). The regex terminators were aligned with the backend `SANDBOX_FILE_RE` in !1945; the rest of the inconsistency was pre-existing on `main` and intentionally kept out of !1945 to limit risk.
This task consolidates that logic into a single, consistent module to eliminate duplicated/divergent parsing logic and the inconsistent failure contract across call sites.

## Preconditions
- MR !1945 (EPMCDME-14735) has aligned the regex terminators with backend `SANDBOX_FILE_RE`.
- The 7 existing call sites are identified and unchanged in current behavior.

## Scenarios of Use
1. A developer needs to parse a `sandbox:/v1/files/<id>` link anywhere in the UI and gets a single, well-defined module to call.
2. A component needs to decode a file id from a link; it calls the single remaining `decodeFileName` and always receives a safe result (never a thrown exception) on malformed input.
3. The share-grant resolver and the download path both validate and parse `share_token` using the same shared logic as the artifact chip.

## Affected Areas
src/components/markdown/artifactLink.ts; src/utils/sharedFileGrants.ts; src/utils/utils.ts (decodeFileName); src/utils/helpers.ts (decodeFileName); Quill editor modules; Assistant setup getFileNameFromUrl; useFileUpload; Files store; Artifact chip component

## Acceptance Criteria
1. A single module owns the sandbox link regex, id validation, `share_token` parsing, and decoding; this module is used by the artifact chip, the share-grant resolver, and the download path.
2. Only one `decodeFileName` implementation remains across the codebase, and it never throws on malformed input (returns a safe/empty result instead).
3. All 7 existing call sites are migrated to use the unified module, with no behavior change - covered by existing and new unit tests.
4. The regex terminators in the unified module match `file_service/sandbox_links.py` on the backend (codemie repo, ../codemie/).

## Out of Scope
- Support for future file id versions, until the backend defines one.

---

## 2. Codebase Findings

### Existing Implementations

**Purpose A — recognise a `sandbox:/v1/files/<id>` reference in text**
- `SANDBOX_FILE_PREFIX` / `SANDBOX_FILE_REGEXP` — `src/utils/sharedFileGrants.ts:27,29`; module-private. Regex `/sandbox:\/v1\/files\/[^\s)\]>"'`]+/g`, terminators identical to backend. Used only by `resolveSandboxFileUrls` (`:46`), which rewrites each match to `${baseUrl}/v1/files/<resolveSharedFileToken(token)>`. Consumer: `getMarkdownTokens` (`src/components/markdown/Markdown.utils.ts:113`), the only caller.
- `INLINE_ARTIFACT_LINK` — `src/pages/chat/components/ChatHistory/ChatAiMessage/ChatAiGeneratedFiles.tsx:24`, `/\]\(sandbox:\/v1\/files\/([^\s)?]+)/g`. A second sandbox pattern, not named by the task: matches only markdown link form `](sandbox:...`, terminators `\s ) ?` (differs from backend: stops at `?`, does not stop at `] > " ' \``). Used to skip files whose chip is already rendered inline.
- `filesPrefix()` — `src/components/markdown/artifactLink.ts:107`, `${api.BASE_URL}/v1/files/`: post-rewrite prefix used by `getArtifactLink` (`:146`) and `isDisarmedLink` (`:162`).
- `FILE_URL_SEGMENT = '/v1/files/'` + `extractFileId` — `src/pages/assistants/.../AssistantSetup/utils/getFileNameFromUrl.ts:19,30`; slices everything after the segment, query not stripped.

**Purpose B — validate a file id and its `share_token` query**
- `getArtifactFile(rawId)` — `artifactLink.ts:114`. Rules: at most one `?`; query must match `SHARE_TOKEN_QUERY = /^share_token=[A-Za-z0-9]+$/` (`:50`); bare id must match `SAFE_FILE_ID_PATTERN = /^[A-Za-z0-9+/=._~-]+$/` (`:41`), not all dots, and not `PATH_ESCAPE_PATTERN` (`:46`, leading `/` or `../`); then must decode via `decodeArtifactId` to exactly 3 parts and a non-empty `artifactFileName`. Returns `{fileId: rawId (query kept), fileName, mimeType, isTurnArtifact}` or `null`. Consumers: `getArtifactLink` → `renderArtifactToken` (`src/components/markdown/MarkdownTokens.tsx:77`), `isDisarmedLink`, `hasSeamRenderedLink` (`artifactLink.ts:185`), `ChatAiGeneratedFiles.tsx:39`.
- `stripFileTokenQuery` — `src/utils/utils.ts:255`, `fileName.split('?')[0]`; no validation of the query. Consumers: `src/store/files.ts:120` (download path), `src/hooks/useFileUpload.tsx:74`.
- Inline `artifact.fileId.split('?')[0]` — `MarkdownTokens.tsx:88`, a third query strip, comparing against listed ids.
- `filesStore.downloadFile` (`src/store/files.ts:118`) does no id/query validation of its own: UUID test (`:119`) on stripped id, else decode, else stream. Raw `fileUrl` (query kept) is concatenated into `v1/files/${fileUrl}`.

**Purpose C — share grant resolution**
- `sharedFileUrls` map + `setSharedFileGrants` / `clearSharedFileGrants` / `resolveSharedFileToken` — `sharedFileGrants.ts:31-43`. Map lookup only; no shape check of the granted value. Consumers: `resolveSandboxFileUrls`, `ChatAiGeneratedFiles.tsx:39`, `ChatUserMessage` (codegraph call edge), shared-chat store (`src/store/__tests__/chats.getSharedChat.test.ts:71-88`).

**Purpose D — decode an encoded file id into `[mimeType, owner, name]`** (three decoders, not two)
- `utils.decodeFileName` — `src/utils/utils.ts:257`. Returns object `{mimeType, user, originalFileName}`. `atob` throws on non-base64 (the only real throw; the `'Invalid data format'` throw at `:276` is unreachable because `FILENAME_SEPARATOR_REGEXP` already matched digits). Non-fatal `TextDecoder`. Legacy `_`-format returns `originalFileName: ''` (`:271`) — legacy name dropped. No count check; no padding check.
- `helpers.decodeFileName` — `src/utils/helpers.ts:231`. Returns `string[]`; `[]` on `atob` failure; legacy format returns the full `split('_')` (`:248`, so legacy name kept as `[2]`); switches to legacy midway if a later segment lacks a head. Any part count.
- `decodeArtifactId` — `artifactLink.ts:74`. Returns tuple or `null`; requires `length % 4 === 0`, fatal UTF-8 decode, no-leading-zero head (`SEGMENT_HEAD` `:66`), code-point lengths, exactly 3 parts; legacy accepted only when it splits into exactly 3. Docstring (`:70-73`) records it as deliberately stricter than `helpers.decodeFileName`.

### Decisions Already in the Code
- Id is a trust boundary, rejected not repaired — `artifactLink.ts:34-40` (reason: EPMCDME-12556, base64 alphabet from backend `artifact_storage.py:67`).
- Strict decoder mirrors backend `StringSerializer.deserialize` so a model-invented token gives no chip rather than a 400 — `artifactLink.ts:68-73`; alternative (lenient `helpers.decodeFileName`) explicitly rejected there.
- `fileId` keeps the `?share_token=` verbatim so `downloadFile` sends it — `artifactLink.ts:38-40`, `files.ts:124,132,143`.
- Backend leaves `file_names` and message text holding bare tokens; UI resolves through the grant map — `sharedFileGrants.ts:15-25`.
- Regex terminators mirrored from backend — comment at `sharedFileGrants.ts:28`.
- Download name and chip label share `artifactFileName` — `files.ts:137-139`, `src/utils/api.ts:100`.
- Callers of the throwing decoder each wrap it in `try/catch` locally: `useFileUpload.tsx:72-78` (fallback to raw value + `console.log`), `getFileNameFromUrl.ts:21-28` (→ `null`), `iconUrl.ts:28-33` (→ `null`). `quillModules.ts:174` does not wrap (`decodeFileName(fileName) ?? []` — the `?? []` never fires on a throw).
- Convention: pure predicates in `src/components/markdown/*` / `src/utils/*` with co-located `__tests__/`; Apache licence header on every file.

### Task Statements Checked Against the Code
- "spread across artifactLink.ts, sharedFileGrants.ts and two decodeFileName helpers" — holds, but incomplete: also `ChatAiGeneratedFiles.tsx:24` (own sandbox regex), `utils.stripFileTokenQuery`, `MarkdownTokens.tsx:88`, `getFileNameFromUrl.ts:19`, and a third decoder `decodeArtifactId`.
- "`utils.ts` throws on a malformed id, `helpers.ts` returns `[]`" — holds (`utils.ts:260` atob; `helpers.ts:238-240`). They also differ in return shape (object vs array) and legacy handling (`utils.ts:271` name `''` vs `helpers.ts:248` name kept).
- "7 call sites (quill, getFileNameFromUrl, useFileUpload, files store, artifact chip)" — counted in code: production `decodeFileName` callers are 5 — `quillModules.ts:174`, `getFileNameFromUrl.ts:23`, `useFileUpload.tsx:74`, `iconUrl.ts:29` (not named by the task), `files.ts:128`. The artifact chip uses `decodeArtifactId`, not `decodeFileName`. How the task reaches 7 is not visible in code.
- "regex terminators aligned with backend in !1945" — holds for `sharedFileGrants.ts:29` vs `sandbox_links.py:31`; does not hold for `ChatAiGeneratedFiles.tsx:24`.
- AC2 "never throws, returns safe/empty" — keeps `decodeArtifactId` (null-returning, stricter) in place alongside, unless the spec folds it; it is consumed by `getArtifactFile` (chip, disarm, generated files).
- AC3 "no behavior change" — contradicted at the edges by the decoders' differing outputs: replacing either decoder with the other changes legacy-name results (`files.ts:128` relies on legacy name at `[2]`; `utils` returns `''`) and makes `quillModules.ts:174` stop throwing on a malformed `fileName`.
- AC4 backend file — holds: resolved, see Section 8.

### Consumers of Changed Contracts
Searched `decodeFileName|stripFileTokenQuery|decodeArtifactId|getArtifactFile|share_token|sandbox:/v1` across `src/`.
- `utils.decodeFileName` (object shape): `quillModules.ts:174` (destructures `originalFileName`), `getFileNameFromUrl.ts:23`, `useFileUpload.tsx:72-74` (`ReturnType<typeof decodeFileName>` typed), `iconUrl.ts:29` → `decodeIconName` → `getFileNameFromUrl.ts:47`, `LogoUploadPanel.tsx:65,75`, `workflowSchema.ts:38`, `iconUrl.ts:66`.
- `helpers.decodeFileName` (array shape): `files.ts:128`.
- `stripFileTokenQuery`: `files.ts:120`, `useFileUpload.tsx:74`.
- `getArtifactFile` / `decodeArtifactId`: `artifactLink.ts:128,153,167`, `ChatAiGeneratedFiles.tsx:39`.
- `resolveSandboxFileUrls`: `Markdown.utils.ts:113`. `resolveSharedFileToken`: `ChatAiGeneratedFiles.tsx:39`, `ChatUserMessage.tsx`.
- Test mocks keyed on module path `@/utils/utils` exporting `decodeFileName`/`stripFileTokenQuery`: `src/hooks/__tests__/useFileUpload.test.tsx:44-53`, `getFileNameFromUrl.test.ts:23`, `src/pages/workflows/components/__tests__/workflowSchema.test.ts:24` — they break if the export moves.

### Architecture and Layers Affected
- Utilities: `src/utils/utils.ts`, `src/utils/helpers.ts`, `src/utils/sharedFileGrants.ts`, `src/utils/iconUrl.ts`, `src/utils/api.ts` (`artifactFileName`).
- Markdown render seam: `src/components/markdown/artifactLink.ts`, `Markdown.utils.ts`, `MarkdownTokens.tsx`.
- Store: `src/store/files.ts` (`downloadFile`).
- Hooks/components: `src/hooks/useFileUpload.tsx`, `src/components/Editor/quillModules.ts`, `ChatAiGeneratedFiles.tsx`, assistant-setup `getFileNameFromUrl.ts`.

### Integration Points
- Backend `SANDBOX_FILE_RE` (`../codemie/src/codemie/service/file_service/sandbox_links.py:31`) and share endpoint `shared_file_urls`.
- `artifactLink.ts` imports `api` and `Markdown.utils` (`MarkdownToken`, `TOKEN_TYPES`); `Markdown.utils.ts` imports `sharedFileGrants` — a module merging both must avoid an import cycle with `Markdown.utils.ts`.
- `iconUrl.ts` imports `filesStore`; `files.ts` imports `helpers` and `utils`.

### Patterns and Conventions
Pure functions, module-level regex constants with a one-line why-comment, `null`/empty for unusable input at the render seam, co-located Vitest `__tests__`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/development/security-patterns.md` (trust-boundary/URL handling), `.ai-run/guides/testing/testing-patterns.md`, `.ai-run/guides/architecture/architecture.md` per AGENTS.md routing. Not read in detail.

### Architectural Decisions
Inline only: `artifactLink.ts:16-50,68-73`, `sharedFileGrants.ts:15-28`, `api.ts:90-99`, backend `sandbox_links.py:16-20` (leaf module, single pattern by design).

### Derived Conventions
Backend already has the "one pattern, one collector" leaf module the task describes for the UI.

---

## 4. Testing Landscape

### Existing Coverage
- `src/components/markdown/__tests__/artifactLink.test.ts` — `getArtifactFile` query/alphabet/traversal cases (`:211-250`), `decodeArtifactId` (`:305-345`), `isTurnArtifact`.
- `src/components/markdown/__tests__/MarkdownTokens.artifactChip.test.tsx`, `Markdown.artifactLinks.test.ts` — chip rendering, grants, download call with `?share_token=`.
- `src/pages/chat/.../__tests__/ChatAiMessage.artifactLinks.integration.test.tsx` — inline vs listed files.
- `src/utils/__tests__/sharedFileGrants.test.ts` — grant map and rewrite, backtick termination.
- `src/utils/__tests__/helpers.test.ts:102-133` — `helpers.decodeFileName` (`[]` on invalid, legacy array, new format).
- `src/utils/__tests__/utils.test.ts:62-72` — `stripFileTokenQuery`. No direct test of `utils.decodeFileName`.
- `src/store/__tests__/files.test.ts:80-92` — download with share_token (UUID and base64).
- `src/hooks/__tests__/useFileUpload.test.tsx:542-566`, `getFileNameFromUrl.test.ts`, `workflowSchema.test.ts` — mock `decodeFileName`, incl. throw fallback.
- `src/store/__tests__/chats.getSharedChat.test.ts:70-88` — grants set from shared chat.

### Testing Framework and Patterns
Vitest (`vite.config.ts` test.projects), `vi.mock('@/utils/utils', ...)` module mocks, `btoa`-built ids.

### Coverage Gaps
- `quillModules.ts` `extractFileItems` decoding: no test (only `quillModules.font.integration.test.ts`).
- `utils.decodeFileName` itself: only mocked, never exercised directly.
- `iconUrl.decodeIconName`: covered only indirectly via mocks.
- `ChatAiGeneratedFiles` `INLINE_ARTIFACT_LINK` terminators vs backend: no test.

---

## 5. Configuration and Environment

### Environment Variables
None specific; `api.BASE_URL` builds the rewritten prefix.

### Configuration Files
None found for this domain.

### Feature Flags and Deployment Concerns
None found.

---

## 6. Risk Indicators

- Three decoders with three contracts (object/throw, array/`[]`, tuple/`null`) and different legacy behaviour (`utils.ts:271` drops the legacy name; `helpers.ts:248` keeps it; `artifactLink.ts:101` requires exactly 3). AC3 "no behavior change" cannot hold for every caller under one implementation — see Task Statements.
- `quillModules.ts:174` currently throws on a malformed `fileName`; a non-throwing decoder changes that path (crash → skip).
- `iconUrl.ts:29` is a fifth `decodeFileName` consumer the task does not name, feeding `LogoUploadPanel` and `workflowSchema` validation.
- `ChatAiGeneratedFiles.tsx:24` holds a second sandbox regex whose terminators differ from backend `SANDBOX_FILE_RE`; AC4 scope may or may not include it.
- `decodeArtifactId` is stricter on purpose (`artifactLink.ts:68-73`); a statement keeping "one decodeFileName" keeps this decoder in place too — see Task Statements.
- Three test files mock `@/utils/utils` for `decodeFileName`/`stripFileTokenQuery`; moving the export breaks them.
- Import-cycle risk: `artifactLink.ts` ↔ `Markdown.utils.ts` ↔ `sharedFileGrants.ts`.
- `files.downloadFile` validates nothing on the id/query today; AC1 brings it under the shared validator — Speculative: rejecting ids there could change download behaviour for UUID ids (`files.ts:119`) which `SAFE_FILE_ID_PATTERN` admits but `decodeArtifactId` rejects.
- Task's "7 call sites" count does not match the 5 production `decodeFileName` callers found.

---

## 7. Summary for Complexity Assessment

The change sits in the utilities and markdown-render-seam layers, with ripple into one store (`files.ts`), one hook (`useFileUpload.tsx`), the Quill editor modules, the assistant-setup URL helper and `iconUrl.ts`. Logic to merge lives in `artifactLink.ts` (strict validator and decoder), `sharedFileGrants.ts` (sandbox regex and grant map), `utils.ts` (`decodeFileName`, `stripFileTokenQuery`), `helpers.ts` (`decodeFileName`), plus two unnamed duplicates (`ChatAiGeneratedFiles.tsx:24` regex, `MarkdownTokens.tsx:88` query strip). Roughly 10 source files and 6-8 test files are in the surface.

Nothing is novel: the strict, null-returning model already exists in `decodeArtifactId`/`getArtifactFile`, and the backend has the equivalent leaf module. The difficulty is semantic, not structural: three decoders disagree on return shape, failure mode, and legacy `_`-format names, so "one decoder, no behavior change" requires per-caller choices that the code does not settle.

Coverage is good around the artifact chip, grants and download, thin around the decoders' real behaviour (`utils.decodeFileName` is only ever mocked; Quill file mentions untested). Key risks: legacy-name divergence at `files.ts:128`, quill throw path, the unnamed `iconUrl` consumer, module-path mocks in tests, and an import cycle between the markdown seam and grant module.

---

## 8. External References

- `../codemie/src/codemie/service/file_service/sandbox_links.py` — resolved (`/home/aliaksei_chumakou/codemie-dev/codemie/src/codemie/service/file_service/sandbox_links.py`). Facts:
  - `SANDBOX_FILE_PREFIX = "sandbox:/v1/files/"` (`:28`)
  - `SANDBOX_FILE_RE = re.compile(r"sandbox:/v1/files/[^\s)\]>\"'`]+")` (`:31`) — terminators: whitespace, `)`, `]`, `>`, `"`, `'`, backtick. `?` is not a terminator (share query stays in the match).
  - `_tokens_in` strips the prefix from each match (`:34-37`); `collect_message_file_tokens` gathers `file_names` plus inline tokens, and the share endpoint grants and the file endpoint authorizes against that same set (`:40-53`).
  - Module is a leaf (imports nothing from `codemie`) by design (`:16-20`).

## Facts Added by Review

Researched for the names the spec relies on, after the analysis above was written. Read like the facts layer; where a line here contradicts one above, this one was read later.

- Consumers (non-test): `ChatAiMessage.tsx:22` (the only caller passing `listedArtifactIds`, `:328`), `AgentWorkspaceBrowserPopup.tsx:26`, `ThoughtMessage.tsx:21`, `EditOutputForm.tsx:22`, `KataDetailView.tsx:38`, `StepByStepNavigator.tsx:22`, `TermsAndConditionsPage.tsx:18`, `WorkflowStateOutput.tsx:21`, `ContinueWithInputPopup.tsx:21`, and recursively `MarkdownTokens.tsx:20,68` (nested ```md block re-enters `Markdown` with `listedArtifactIds`).
- On this task's path: it contains no sandbox/file-id/share_token/decodeFileName logic. It runs only on HTML for tokens that are NOT rendered as artifact chips. Its default scheme policy strips a `sandbox:` href (test `Markdown.artifactLinks.test.ts:50-59`, "default scheme deny") — that is why `isDisarmedLink` exists in `MarkdownTokens.tsx:147`.
- Consumers: `Markdown.utils.ts:22,119` (`markdown2html`), `MarkdownTokens.tsx:26,126,132,188` (inline, block and table HTML). Tests: `__tests__/Markdown.sanitize.test.tsx`, `__tests__/Markdown.artifactLinks.test.ts`, `__tests__/Markdown.imageAllowList.integration.test.tsx`. Comment cross-ref in `BlockedImageBadge.tsx:40-41` (className drift test).
- No selector for sandbox links, artifact chips, `File`, or blocked-image badges; nothing in it references file ids or link formats. Its `a` rule applies to any `<a>` that survives sanitization; the `File` chip is a component, not an `<a>`, and gets its classes inline (`MarkdownTokens.tsx:100`). `li > span { block }` affects the `<span>` fallbacks `MarkdownTokens` emits for disarmed/unlisted links inside list items.
- Consumer: `Markdown.tsx:16` only.
- Consumers: `Thought.tsx:18`, `ThoughtMessage.tsx:22`, `WorkflowStateOutput.tsx:22`. Mocked in `ChatAiMessage.toolConfirmation.test.tsx:68`, `ChatAiMessage.valtio.integration.test.tsx:80`, `WorkflowStateOutput.test.tsx:101`. Own test: `__tests__/TextBlock.test.tsx`.
- `ListToken.tsx` (`:48`): renders `ol`/`ul`, each `ListItem` (`:27`) recurses into `MarkdownTokens` with `listedArtifactIds` threaded (`:39,43,55`). This is how artifact links inside list items reach `renderArtifactToken`. No link logic of its own. Consumer: `MarkdownTokens.tsx:21,200`.
- `TableBlock`: receives already-sanitized HTML (`MarkdownTokens.tsx:186-190`, `html={sanitizeHtmlWithImageAllowList(Parser.parse([token], options))}`) plus `raw`. Table cells are not recursed, so a sandbox link inside a table never goes through `renderArtifactToken`; it goes through the sanitizer as an `<a>`.
- `MermaidDiagram`: renders ```mermaid code (`MarkdownTokens.tsx:65`). Not on the link path.
- Sandbox URL rewriting happens on the markdown **source** before lexing (`Markdown.utils.ts:113`); image allow-listing happens on the **HTML** after `marked` (`Markdown.sanitize.ts:127-132` doc comment). Two different stages.
- Artifact links render as the `File` chip (authenticated download via filesStore) instead of `<a>` (`MarkdownTokens.tsx:74-76`).
- The LLM sanitizer is a separate DOMPurify instance so the global `DOMPurify` keeps default behaviour (`Markdown.sanitize.ts:16-23`). `markdown2html` uses global `DOMPurify.sanitize` on input, then the LLM sanitizer on output (`Markdown.utils.ts:119-121`); it does not call `resolveSandboxFileUrls`.
- Bare-id comparison strips everything after `?` (`MarkdownTokens.tsx:88`), a second, local form of share_token handling.
- "migrate all call sites" — of the five named files, none contains a sandbox regex, file-id validation, share_token parsing or `decodeFileName` call. The nearest call site is `Markdown.utils.ts:113` (`resolveSandboxFileUrls`) and `MarkdownTokens.tsx:88` (`split('?')[0]`). Holds that these five are consumers, not call sites.
- `MarkdownProps.listedArtifactIds` — set only by `ChatAiMessage.tsx:328`; threaded through `MarkdownTokens` and `ListToken`.
