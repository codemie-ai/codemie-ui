# EPMCDME-16891 - Reopening a saved stdio MCP server in an Assistant fails command/url validation

Scope: codemie-ui first; backend (codemie repo) only if the capture below proves a backend cause, and then re-gated before any backend edit. Status: second rewrite after the spec gate answered request-changes. Q3 is resolved by the capture during implementation.

## Problem

An author adds a stdio MCP server (`command`, no `url`) from the catalog in default (Global) mode and saves the Assistant. Reopening the server and pressing Next shows "Configuration must include exactly one of "command" or "url" (not both)" and the author cannot proceed.

Mechanism (derived from code, NOT confirmed; analysis sections 2 and 8; see Q3):
- A Global-mode server is saved by reference (`mcp_config_id`, `use_custom_config:false`, no config; `formHelpers.ts:49-53`). The backend read is expected to return `config: null`.
- On reopen the form seeds `configJson` with `'{}'` (`useMCPForm.ts:37`). `commandOrUrlXorValidator` (`validators.ts:30-42`) rejects `'{}'` (neither field) but accepts `{command, url:null}`.
- The screen shows another value: the disabled catalog overlay (`MCPConfigSection.tsx:137-141`). The author sees a valid config and is blocked by a hidden one.
- The user's field report: the shown config has `command` present and `url: null`. That value alone passes the validator, so it cannot be what fails. This fits the shown value being the catalog overlay and the failing value being a different one, but the real Assistant GET entry has not been seen.

## Before implementation (required, performed during implementation)

Reproduce first, as the implementer's first step. Capture the real Assistant `GET` `mcp_servers` entry for a saved default-mode catalog stdio server from a running environment, if one is available to the implementer. Seed the regression tests from it.

The implementer stops and returns `needs_input` (the run asks the user), writing no fix, when either:
- no running environment is available to capture from; or
- the captured entry differs from the mechanism above (for example it carries a populated or enriched config instead of null or absent, or the null `url` echo itself is the cause).

If the capture proves a backend cause, the backend is no longer out of scope; see Non-goals. The spec and plan are re-gated before any backend edit.

## Acceptance criteria

Ticket criteria, verbatim (T):
- T1. A saved stdio MCP configuration with a non-null `command` and an automatically added null `url` can be reopened and advanced through the Assistant edit flow.
- T2. The edit flow does not reintroduce a null `url` in a way that blocks a valid stdio configuration.
- T3. Adding and editing the same valid MCP configuration apply consistent `command`/`url` validation.
- T4. A configuration with both a usable `command` and a usable `url` remains invalid.
- T5. Regression tests cover the catalog-save -> Assistant-add -> Assistant-edit sequence above. The catalog-save step is represented by the catalog GET fixture, not exercised (no e2e).

Added, each testable:
- A1. Global-mode reopen of a catalog stdio server (Assistant read returning `config` null or absent; catalog entry `{type:"stdio", command:"uvx", args, env, url:null}` loaded): Next advances with no configuration error, whatever the hidden form value is.
- A2. Custom mode unchanged: neither field and both fields still fail; command only, url only, and command with `url:null` pass.
- A3. Restricted mode (`isMCPRestrictedMode`) unchanged: command/url and streamable-http checks stay skipped for catalog references (`formSchema.ts:28`).
- A4. Add and Global reopen agree (sharpens T3): the same catalog config gets the same validation result when seeded by add-from-catalog (`MCPToolkit.tsx:173`) and when reached by reopen. Fails on pre-fix code for the reopen case.
- A5. In Global mode, validation sees exactly the displayed catalog value, never `'{}'` and never a stale Custom copy. Tests: no state with a non-empty displayed catalog config and an error caused by `'{}'`; Custom with an invalid typed copy, switched back to Global, validates the catalog value.
- A6. Custom mode, author clears the field: the catalog copy is written back (`MCPConfigSection.tsx:80-85`), contains `url:null`, and Next passes. Guard test for T2; T2 already holds on current code and must keep holding.
- A7. Save payload for a default-mode catalog reference is unchanged: `mcp_config_id`, `use_custom_config:false`, no `config` (`buildServerConfig`).
- A8. A config with both a usable `command` and a usable `url` is invalid in add, in Custom edit and in Global reopen (the displayed catalog value).
- A9. Next behaviour in Global-mode reopen, proposal for the user to confirm at the next gate:
  - Catalog entry loading: Next does not pass and shows no config error until the entry is loaded.
  - Load failure: the existing "Failed to load global configuration" state (`MCPServerConfigStep.tsx:114`) is shown and Next does not pass. Custom mode remains the exit.
  - Invalid catalog entry (neither or both command/url): the existing validation message is shown under the field and Next does not pass. Custom mode (editable copy) is the exit. No new message wording.
- A11. Regression tests (T5) are seeded from the captured Assistant GET entry (Before implementation) and from the catalog GET fixture. Recorded shape of the shown catalog config, from the user's field report: `{"command":"uvx","url":null,"args":["mcp-atlassian"],"headers":{},"env":{"JIRA_URL":"https://jiraeu.epam.com"},"type":"stdio","auth_token":null,"single_usage":false,"tools":null,"audience":null,"auth_config":null,"allow_issuer_prefix_match":false,"allow_user_context":true}`. Fixtures live in one file. Tests fail on the pre-fix code (shown by running them there) and run the real schema and real `useMCPForm` seeding, in default, custom and restricted modes.
- A12. Workflow and skill forms reuse `MCPToolkit` (`VirtualAssistantForm.tsx:486-488`, `SkillForm.tsx:369-371`) and are covered by the shared fix. No separate tests for them.

A10 was withdrawn with the skip-the-check plan; ids are not renumbered.

## Open questions

- Q3. Mechanism unconfirmed; resolved by the capture in "Before implementation", not by the user pasting a response. The user reported the shown config (A11) and that "config is populated", but not the Assistant GET response. The implementer captures one `mcp_servers` entry from the GET of a saved Assistant with a default-mode catalog stdio server. If none can be captured, or it differs from the mechanism, the implementer returns `needs_input` and the run asks the user. If the entry carries a populated config, A1, A5 and A11 are re-based.

## Mismatches to confirm

- (a) The architecture-review brief cites a story (AC1-AC7, D1-D6, NG1-NG4) that is not on the ticket and not available. This spec uses the ticket's numbering.
- (c) The ticket blames `url: null`. The code shows `{command, url:null}` passes; the failing value is expected to be a hidden one.
- (d) codemie-code has no checkout here, so its not-affected verdict is unknown.
- (b) is conditional: the backend (codemie) is out of scope unless the capture proves a backend cause (see Non-goals).

## Non-goals

- No change in codemie (backend) UNLESS the capture proves a backend cause (for example the Assistant read returns a populated or enriched config). In that case the spec and plan are re-gated before any backend edit, and the plan's backend work is a conditional, separately gated task. Otherwise the null `url` echo of the catalog response stays, and no XOR is added to the catalog model.
- No change to codemie-sdk, codemie-code or the catalog admin UI (`MCPServerModal`). Invalid catalog entries (neither or both command/url) are still not blocked at catalog save; they are caught on Next (A9) and at runtime (logged, `access_control.py:431-444`).
- No stripping of `url: null` from the display or from stored data. If the capture proves the null `url` echo is the backend's cause, that is flagged for a user decision, not decided here.
- No change to the validation message wording, or to the rule that null or blank `url` means absent.
- No new store and no second validator input; the validated value for a read-only catalog configuration is the displayed catalog value.
- No change to what is saved for a default-mode reference (A7).
- No separate tests for workflow and skill forms.
- No e2e test in codemie-test-harness.

## Decisions

- codemie-ui first; backend only if the capture proves a backend cause, re-gated before editing - user.
- Backend null `url` echo left unchanged, over omitting nulls on the response, unless the capture proves it is the cause; then it goes to the user as a decision.
- Reproduce-first capture is done by the implementer during implementation, with `needs_input` when no environment is available or the shape differs, over waiting for the user to paste the response - user.
- Next validates the config shown on screen for a reopened default-mode catalog server, over skipping the check as restricted mode does - user, answers AR-1.
- Validation and display read one value for a read-only catalog configuration, over feeding the validator a second input from step-local state.
- Next while the catalog entry loads or fails to load does not pass, over letting it pass or showing a config error - proposal, not yet confirmed.
- An invalid catalog entry blocks Next with the existing message and Custom mode as the exit, over skipping the check for it - proposal, not yet confirmed.
- Invalid catalog entries stay unblocked at catalog save, over adding validation in the backend or admin UI.
- Workflow and skill forms covered by the shared fix with no separate tests, over separate tests or out of scope - user.
- T2 kept verbatim and as a guard test (A6), over rewording it - user.
- Ticket criteria T1 to T5 kept verbatim, with testable criteria beside them, over rewording them.
- The mechanism is stated as unconfirmed, with a reproduce-first step, over presenting it as established.
- Regression tests use shapes captured from the real GET and run the real schema and seeding, over mocking `useMCPForm` as the existing tests do.

## Open risks

- Unconfirmed mechanism (Q3): if the Assistant GET carries a populated config, the cause is elsewhere and A1, A5 and A11 change.
- The capture needs a running environment the implementer can reach; without one the run stops and asks the user.
- `complexity-assessment.json` (S 14, UI-only) is stale if the backend branch is taken; size and plan would need reassessing at the re-gate.
- A9 behaviours are a proposal until the next gate.
- Global reopen with an invalid catalog entry leaves a disabled field; Custom mode is the only exit, and catalog save still accepts such entries.
- Seeding of catalog JSON exists in two places (`useMCPForm.ts:37`, `MCPConfigSection.tsx:80-85`) and the catalog value lives in step-local state (`MCPServerConfigStep.tsx:92`); the plan must make one value feed both display and validation.
- The UI-only sequence test does not exercise backend serialisation; it depends on the captured samples.
