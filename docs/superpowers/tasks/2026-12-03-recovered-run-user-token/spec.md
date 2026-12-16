# Spec: resume a run that waits for the user's sign-in (EPMCDME-18241, UI)

Repo `codemie-ui`. Sub-MR into `EPMCDME-16767_workflow-recovery-pod-loss`. Backend contract: section 1 and 5 of
`codemie/docs/superpowers/tasks/2026-12-02-recovered-run-token-backend/spec.md` (EPMCDME-18242, MR !5062).

## Facts from the backend (read in branch EPMCDME-18242_recovered-run-token-backend)

- The stop payload reaches the chat as text. `mark_authentication_required` writes the stop JSON to
  `execution.output` (`workflow_execution_service.py:469-499`, `:498`). `_resolve_execution_output` returns "" only
  for `ACTIVE_STATUSES` (IN_PROGRESS, RECOVERING) and otherwise returns `execution.output`
  (`history_materializer.py:131-141`, `:133-136`). The history message carries it as `message`
  (`history_materializer.py:106-108`). So for `AUTHENTICATION_REQUIRED` the chat `response` is the stop JSON.
  The live check is E2E-1, not this spec. (closes AR-1)
- The record stays claimable after the stop (real-redis test in 18242: claim after stop passes) and the checkpoint
  `next` equals the stopped step (real-executor test in 18242). Both are closed in 18242, not open here.
- An MCP stop leaves the step waiting in the checkpoint (parent AC9). Without a resume action in the UI the run
  hangs forever; so MCP resume is in this MR.

## Behavior

A run is stopped for sign-in when its status is `AUTHENTICATION_REQUIRED`. The payload is the JSON string in
`execution.output`. Its kind is `user_token` when top-level `cause === "user_token_required"`, else `mcp` (rule:
no `cause` or an unknown cause = MCP, backend spec section 1). Bad JSON counts as `mcp` too: the status alone
makes the run resumable, and the MCP flow stays as today.

- **Shared parser.** New `src/utils/workflowStopPayload.ts`: `USER_TOKEN_REQUIRED_CAUSE`,
  `parseStopPayload(output)` returning `{cause, authConfigIds}` (every `auth_config_id` of `servers[]` plus a top-level one, deduplicated) or `null` (never throws), and
  `getStopKind(status, output)` returning `'user_token' | 'mcp' | null`. The details page code at
  `WorkflowDetailsPage.tsx:58-67` reads `auth_config_id` through `parseStopPayload`. `parseMCPAuthRequiredErrorPayload`
  (`utils/mcpAuth.ts:122-129`) is not changed.
- **Status sets stay** (`constants/workflows.ts:18-49`). The status stays final and not chat-active; polling stays
  off, so no screen resumes by itself (story AC3).
- **One trigger helper**, `isResumableStop(executionStatus, stopKind)`: true when status is `AUTHENTICATION_REQUIRED`
  and `stopKind` is set. `ChatPrompt` enters `WORKFLOW_INTERRUPTED` mode when this is true for the last message of a
  workflow chat, or in today's `isInterrupted` case. This is the only rule; no second trigger.
- **Chat message field `stopKind`.** Set where `executionStatus` is set, from `getStopKind(executionStatus, response)`:
  history build (`chatHelpers.ts:208-263`), the stream-end branch and `mergeEmptyResponseTurn`
  (`store/chats.ts:94-116`), and `refreshWorkflowExecutionIds` (`store/chats.ts:533-570`, incl. the early return
  on a live stream, `:553-556`). It is a separate field because a failed resume replaces `response`. (AR-2a)
- **Reset and restore.** `resumeWorkflowExecution` (`chatGeneration.ts:1443-1488`) sets `stopKind = null` when a
  resume starts, with the status. A refused or failed request restores the previous `stopKind` and status. (AR-2b)
- **Chat note.** `ChatAiMessage` shows a short note for a resumable stop: "waiting for you to sign in" for
  `user_token`, "waiting for MCP sign-in" for `mcp`. For `user_token` it shows no MCP sign-in prompt. For `mcp` a
  live `mcpAuthPromptRows` prompt (from the stream error) is shown as today; the note does not replace it. An empty
  submit resumes through `chatGenerationStore.resumeWorkflowExecution` (no `stateId` needed).
- **Details page banner.** The resume controls need an Interrupted state node (`BaseNode.tsx:127-143`), and this run
  has none. A new small banner component shows when the status is `AUTHENTICATION_REQUIRED`, with the note by kind
  and one Resume button calling `resume()` from `useExecutionResume`. `WorkflowExecutionStateControls` is unchanged.
- **MCP sign-in and resume connect.** The details page already listens for the sign-in result of the tracked
  `auth_config_id` values (`useAuthCallbackListener({ trackedAuthConfigIds })`, `WorkflowDetailsPage.tsx:69`) and does
  nothing with it. Pass `onSuccess` there: it flips the banner text to "Signed in. Resume the run." The Resume button
  is never gated by it, because the backend re-checks the token on resume and stops again if it is missing. No
  auto-resume (story AC3). In the chat the user signs in through the existing MCP prompt or settings, and the same
  prompt-mode resume is offered; the workflow chat gets no new auth listener (`useChatAuthCallbacks.ts:47`
  returns no tracking for workflow chats, unchanged). Both screens use the same resume path as the token cause.
- **Refusal for a foreign user (403).** The backend is the only owner check. The UI shows the action to every
  reader and shows the backend refusal text.
  - Details: `api.put` toasts the backend `message` and `help` (`api.ts:520-526`). `useExecutionResume` `resume` and
    `resumeWithMessage` stop adding the fixed toast when the error has `parsedError`; the fixed text stays for others.
  - Chat: `resumeWorkflowExecution` has its own catch for the resume request (it does not reuse the tool-call resume
    argument of `_handleRequestError`). The stream call passes `errorToast: false` (`api.ts:314`). The catch shows
    one toast with the backend message and details, runs `finalizeFailedRequest` (spinner off, submit enabled),
    does not write `response`, removes the optimistic user turn when input was sent (`_removeOptimisticTurn`), and
    restores `stopKind` and status. (AR-3)
  - The toaster must render the backend text as text, not HTML (checked in the plan, with a test).

## Acceptance criteria

- AC1: With cause `user_token_required`, chat and details page show "waiting for you" and a resume action, and no MCP sign-in prompt. (story AC1)
- AC2: The resume action sends the existing resume request with the user's session. After it, the details page reloads the execution and the chat stream shows the run as running; the chat prompt leaves resume mode (`stopKind` is null). (story AC2)
- AC3: No screen resumes the run by itself; status sets and polling are unchanged. (story AC3)
- AC4: A payload without `cause` keeps the existing MCP sign-in prompt unchanged, existing tests stay green, and a Resume button is shown next to the note in the chat message. The chat prompt stays normal: a new message starts a new run. (story AC4)
- AC5: A 403 on resume shows the backend message text once, in the chat and on the details page; the run stays shown as waiting, the chat spinner stops, submit works, no generic toast appears.
- AC6: `parseStopPayload` returns `null` for null, empty, non-JSON, non-object input, and no `cause` for a payload without it.
- AC7: A turn that stops while the chat watches it live shows the resume action without a reload (stream and merge branches set `stopKind`).
- AC8: After a resume starts, the prompt does not show "waiting" beside a running status; after a refused resume it does again.
- AC9: For an MCP stop, the chat (Resume button in the message) and the details page (banner) offer a resume action. On the details page, when the window gets focus or the tab becomes visible, the page asks `/v1/mcp-auth/status` for every `mcp_config_id` of `servers[]`; an `authenticated` answer changes the banner text to "Signed in. Resume the run." and does not resume by itself.
- AC10: A hydration test builds the chat history from a fixture with the exact payload of section 1 of the backend spec (`error: authentication_required`, `cause: user_token_required`, `step_kind: provider_tool`, `node_name: step_2`) as `response` with status `AUTHENTICATION_REQUIRED`, and expects `stopKind === 'user_token'`. A second fixture of an MCP payload expects `'mcp'`. This is a requirement for the plan.

## Non-goals

- No change to status sets, polling or status styling.
- No owner check or hidden button in the UI; no new fields of `created_by` or the user id.
- No backend, SDK or test-harness change. (story NG: backend and SDK)
- No token storage or refresh. (story NG2)
- No cron or webhook triggers. (story NG1)
- No auto-resume after an MCP sign-in, and no new auth listener in workflow chats.

## Decisions

- Branch on `cause === "user_token_required"` for the token note, and treat any other `AUTHENTICATION_REQUIRED` stop as MCP, over "any stop without `servers`": the cause is the backend contract; answers where the kind is read.
- One shared `parseStopPayload` util over a second ad hoc `JSON.parse` in the chat and the page: answers how the payload is parsed.
- Chat reads the stop from the history message `response`, saved as `stopKind` on the message, over a new REST field or a second GET of the execution: answers where the chat gets the stop; the backend facts above confirm it.
- One `isResumableStop` helper as the only prompt trigger, with `stopKind` set on all four writers and reset on resume, over scattered checks: answers the lifecycle of the field (AR-2).
- Keep AUTHENTICATION_REQUIRED final and not chat-active over adding it to a running set: answers how to avoid auto-polling and changes to nine consumers.
- Details page: a separate banner with a Resume button over reusing `WorkflowExecutionStateControls`: answers the Interrupted-node/`stateId` requirement.
- Chat resume reuses the `WORKFLOW_INTERRUPTED` prompt mode for `user_token` stops only (`isContinueModeStop`). An MCP stop keeps the normal prompt and offers a Resume button in the message, because without a checkpoint (workflow recovery off) the backend answers 409 to every resume and a locked prompt would trap the user: answers how the chat offers resume. Edit Output shows only for a real interrupt (`canEditOutput`).
- MCP resume in this MR through the same helper and resume path over a follow-up story: answers scope (an MCP stop now holds the run, so no resume means a hung run). — user
- MCP sign-in success only changes the banner text and never gates or triggers the resume over auto-resume or a gated button: answers how sign-in and resume connect.
- Backend 403 as the only owner check over a UI comparison with `created_by`: answers how the owner check works (parent AC10; field names `user_id`/`id` differ between types, and the backend fails closed). — user
- Chat 403 handled in the own catch of `resumeWorkflowExecution` with `errorToast: false` over a third branch in `_handleRequestError`: answers how the refusal ends (AR-3). — user, answers AR-3
- Accept AR-2 (stopKind lifecycle and one trigger). — user, answers AR-2
- 403 text shown by the existing toast path on the details page over a custom 403 branch: answers how the refusal is shown there.

## Risks

- Time from the resume PUT to the status change decides if the details page 2 s wait shows the banner correctly; measure once in E2E-1, and if above about 2 s reload once more while the status is still `AUTHENTICATION_REQUIRED`.
- A second resume on a run that is already running: the backend answer is not read here; the UI shows the backend text.
- The real MCP stop payload carries `auth_config_id` inside each `servers[]` entry, not at the top level; `parseStopPayload` collects all of them and the details page tracks all of them (`WorkflowDetailsPage.tsx:62`). A stop with none gets no "Signed in" text change, and the Resume button still works.
- Tests to add: parser, chat hydration (AC10), live and merge branches, `ChatPrompt` mode, banner and its sign-in text, 403 in `useExecutionResume` and in the chat catch, toaster text.
