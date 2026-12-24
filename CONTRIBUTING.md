# Contributing to CodeMie UI

Changes to this repository are merged on EPAM GitLab, `gitbud.epam.com/epm-cdme/codemie-ui`. Every merge request (MR)
to `main` passes the same gates before a Maintainer merges it. This guide lists them in the order you meet them: what
each one checks, how to pass it, and how to check it before you push.

By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## The gates at a glance

Last checked against live MRs: 2026-12-09. When a gate changes, update this table and open the matching
change to `codemie/CONTRIBUTING.md` at the same time, each MR linking the other.

The first three rows run on your machine only (local), in the order you meet them: the commit hook at each commit,
the local checks before you push, the pre-push hook at the push. The rest run on GitLab after you push, for an MR to
`main`. There `wait-ci-init` starts first; KRCI, the compliance bot and autoreview then run in parallel, each
reporting its own status. In KRCI, `mr-title-validate` runs first: when it fails, the pipeline stops there and no build
or test runs.

| Gate | What it checks | How to pass | Check before push |
|---|---|---|---|
| Commit hook, local (`pre-commit`) | Prettier, Biome and typecheck on staged files (lint-staged), licence headers, secrets scan | Fix what the hook reports | Section 3 |
| Local checks, local | The local equivalents of the KRCI tasks | Run them after `git fetch origin main`, before the push | Section 4 |
| Pre-push hook, local | Opt-in: coverage, integration tests and Sonar (`CODEMIE_PREPUSH_ENABLED=true`) | Fix what the hook reports | Section 3 |
| GitLab pipeline (`wait-ci-init`, MRs to `main`), first after the push | `ci-pipeline` and `compliance-report` are registered on the MR's latest pipeline within 14 minutes | Push again or comment `/recheck` when it timed out (for example outside KRCI hours) | Section 7 |
| MR title (KRCI `mr-title-validate`, the first KRCI task) | The title matches `^((EPMCDME\|AMNAAIRN)-(?!0+)\d+:\s[A-Z][a-z]*.*\|Generate release notes for version \d+\.\d+\.\d+\|Revert "(EPMCDME\|AMNAAIRN)-(?!0+)\d+:\s[A-Z][a-z]*.*")$`, the pattern the task prints: `EPMCDME-<n>: Capital sentence` (the form to use; an `AMNAAIRN-<n>` key passes too; the number does not start with 0), the release-notes title `Generate release notes for version <x>.<y>.<z>`, or the revert of a ticket title, `Revert "EPMCDME-<n>: Capital sentence"` as git writes it. No line over 300 characters. When it fails, the pipeline stops | Start the title with the ticket key, a colon, a space and a capital letter. A `Draft:` title fails until the MR is ready | Compare the title with the pattern |
| KRCI review pipeline (`ci-pipeline`) | Secrets, build (install, typecheck, lint, tests, build), Sonar, `helm-lint` (the chart in `deploy-templates`), `helm-docs` (`deploy-templates/README.md` matches what `helm-docs` generates from the chart), Dockerfile, image builds | Make the local checks in section 4 pass. After a chart change, run `helm-docs --chart-search-root deploy-templates` and commit the regenerated `deploy-templates/README.md` | Section 4 |
| Ticket key in the title (compliance 1.1) | The title starts with a Jira key | Start the title with the ticket key | The title |
| Ticket matches the change (compliance 1.2) | A model compares the ticket with the diff | One ticket per change; its summary and description say what the MR does | Read the ticket next to your diff |
| Ticket type (compliance 2.1) | The ticket's issue type is an allowed one (section 2) | Use a ticket of an allowed type | The ticket in Jira |
| Ticket status (compliance 2.2) | The ticket's status is an allowed one (section 2) | In Progress while you work, Ready for Review when you ask for review | The ticket in Jira |
| Ticket assignee (compliance 2.3) | The ticket has an assignee | Assign it to yourself | The ticket in Jira |
| Review record (compliance 3.1) | The MR adds an approving code review record | Commit `code-review-final.json` (decision `approve`) or `code-review.md`; `code-review-check.json` if the final review did not approve | `git diff --name-only --diff-filter=A origin/main...HEAD` |
| Test-harness run (compliance 4.1) | The MR description has the harness summary | Run `npm run test-harness`, paste the summary as a code block under `## Test harness` | The description file |
| All tests passed (compliance 4.2) | The pasted run has no unexplained failure | Fix failures, or explain each under `### Failed tests` with evidence that main fails the same way | The description file |
| Screenshots (compliance 5.1) | Screenshots of user-visible changes, or a reason why there are none | Attach screenshots under `Verified locally`, or write `N/A` and the reason | The description file |
| Autoreview (`ai-review`) | Runs in shadow mode here: the status is always success | Its findings still arrive as threads; answer them | The `ai-review` status on the MR |
| Threads | Every discussion thread is resolved | Answer each thread: push the fix or explain | The MR page |
| Sanity pipeline (`sanity-pipeline`), when requested | A regression run against a deployment of the MR. Requested for an MR that touches dependencies, the Dockerfile or security-relevant code; once requested, it blocks the merge until it passes | Ask a reviewer in the MR description to post `/sanity` (section 6, step 5); the reviewer posts it as an MR comment | The MR description asks for it |
| Merge | A Maintainer merges, fast-forward with squash; a Low or Medium risk MR may be set to merge when its pipeline succeeds (section 8) | Keep the branch rebased on main; ask the reviewing Maintainer to merge | The MR page |

Where these rules come from: the compliance bot's reports on MRs (its source is not public), the KRCI pipeline reports
on MRs, the project's merge settings in GitLab, and `.husky/` in this repository.

## Where to read more

| Source | What it answers |
|---|---|
| [CodeMie documentation](https://docs.codemie.ai/) (source: [codemie-ai/docs](https://github.com/codemie-ai/docs)) | How a feature works for users today, and where its page is |
| [Jira Ticket Creation Template & Rules](https://kb.epam.com/pages/viewpage.action?pageId=2311461950) | How a ticket is written |
| [codemie-onboarding README, Development Workflow](https://gitbud.epam.com/epm-cdme/codemie-onboarding/-/blob/main/README.md#development-workflow) | Ticket lifecycle, code freeze, the test harness, when documentation is due |
| Contributors FAQ and the CodeMie Contributors Assistant, both linked under Useful Links in the codemie-onboarding README | Access, environments, anything else |
| `AGENTS.md` and the `.ai-run/guides/` files it lists | How code is written here, for people and agents |

## 1. Access and local setup

1. **Repository access.** Ask the [CodeMie Contributors Assistant](https://codemie.lab.epam.com/#/assistants/codemie-onboarding-for-developers/start)
   for access, naming the repositories (for example codemie, codemie-ui). Clone the repository itself; MRs come from
   branches in it, not from forks.
2. **GitLab CLI.** Install `glab` and log in with a personal access token in your own terminal:
   `glab auth login --hostname gitbud.epam.com`. Never paste a token into a chat or a file in the repository.
3. **Jira.** An account on [jiraeu.epam.com](https://jiraeu.epam.com) that can see the EPMCDME project. No token is
   needed.
4. **Local stack.** VPN, a container engine, the DIAL key and the installer are described in the
   [codemie-onboarding README](https://gitbud.epam.com/epm-cdme/codemie-onboarding). In this repository:

   ```bash
   npm install                 # also installs the husky pre-commit and pre-push hooks
   npm run dev                 # serves the UI on port 5173; it needs a running backend (see README)
   ```

5. **Test harness.** `npm run test-harness` runs against whatever serves port 5173 and needs a running backend and
   `~/.codemie/test-harness.json` (codemie-onboarding README, "Running autotests").

## 2. Jira ticket

Every change has one EPMCDME ticket.

- To find work, use the contributor tasks filter (Jira filter 196403) or ask in the CodeMie Network Teams channel.
- To create a ticket, use the Jira UI or the `codemie-jira-assistant` skill. Give it an allowed type, a summary and
  description of the change, and acceptance criteria you can test.
- Assign it to yourself and move it to In Progress before the first push.

The compliance bot checks these ticket rules (items 1.1 and 2.1-2.3). No script checks them before the push: check the
ticket in Jira yourself.

- The ticket key starts the MR title. Branch names and commit subjects follow the same key by convention (section 3);
  the bot does not check them.
- Issue type: Story, Task, Bug, Sub-task, Sub-bug or Improvement.
- Status: In Progress, Ready for Review or Ready for Merge. A Done, Closed or Resolved ticket is never reopened: put
  the change under an open ticket.
- The ticket has an assignee.

**Plan before you code.** Write down, for each acceptance criterion, what changes, in which repository and the test that
proves it, with the error, empty and loading states as rows of their own; name the existing component, hook or store
you reuse; list who uses any API shape, route or store field you change; and list the companion MRs (codemie,
codemie-sdk) and the documentation change. Keep the plan out of the repository.

## 3. Branch and commits

- Branch from a fresh main: `git fetch origin main && git switch -c EPMCDME-<n>_short-description origin/main`.
- Commit subjects: `EPMCDME-<n>: Capital sentence` in the imperative (`Add`, not `Added`), with a non-zero ticket
  number. No hook checks them in this repository; check each subject yourself.
- The MR is squashed on merge, so its title becomes the commit on main.
- Never commit or push with `--no-verify` or `HUSKY=0`. If a hook fails, fix what it reports.

What the hooks run:

| Hook | Runs |
|---|---|
| pre-commit | `lint-staged` (prettier, `biome check --write`, `tsc --noEmit`, licence headers on staged files), cognitive complexity of the staged files (info only), `npm run license-headers:check`, `npm run secrets:check` (needs Docker or Podman) |
| pre-push | with `CODEMIE_PREPUSH_ENABLED=true` (shell or `.env.local`): `npm run sonar-local` |

**Size and split.** One MR per repository and per group of acceptance criteria. Above about 1,000 changed lines of code
(lock files, generated files such as `src/types/generated/`, and the `docs/superpowers/tasks/` run files do not
count), split the change into MRs that each pass on their own, unless a Maintainer agrees to the size first. To count:
`git diff --shortstat origin/main...HEAD -- . ':!package-lock.json' ':!src/types/generated' ':!docs/superpowers/tasks'`.

## 4. Local checks: what CI runs

The KRCI review pipeline runs on every push to an MR that targets main. Run the local equivalents first:

| Local command | CI task | Notes |
|---|---|---|
| `npm run check:pre-commit` | build | generated marketplace types up to date, typecheck, lint |
| `npm run test:unit:slnt` | build | `jsdom` and `node` tests |
| `npm run test:integration:slnt` | build | integration tests (Component, Store, API) |
| `npm run license-headers:check` | build | `npm run license-headers:fix` adds missing headers |
| `npm run build` | build | typecheck and production build |
| `npm run secrets:check` | gitleaks-scan | needs Docker or Podman |
| `npm run sonar-local` | sonar | needs SonarQube access; runs the coverage suites first |

More detail: `.ai-run/guides/quality-gates.md`.

**Sonar findings that only CI shows.** Two Sonar rules fail new code most: cognitive complexity above 15 in one
function (`typescript:S3776`) and the same string literal repeated three or more times in one file (`typescript:S1192`).
The commit hook lists the functions above 15 in the files you stage (an info, it never blocks); Biome has no rule for
repeated literals. Split a long function into named helpers, and put a repeated literal in a constant, before you push.
`npm run sonar-local` shows every rule when you have SonarQube access.

**A test that fails without a code reason.** Vitest reruns a failed test once (`retry: 1` in `vitest.config.ts`),
locally and in CI; the run fails when the rerun fails too. Run the test again on its own and on main. When it fails on
main too, report it in the MR description with that evidence (`.ai-run/guides/testing/local-verification.md`, Triage
Of Failures); when it fails only on your branch, your change broke it: fix it. A test that times out only in CI under
coverage: raise `TEST_TIMEOUT_MS` in `vitest.config.ts` (`.ai-run/guides/testing/testing-patterns.md`,
Tests Failing in CI but Passing Locally). Never add retries or sleeps to make a test pass.

## 5. Review record and test-harness evidence

**Review record (compliance 3.1).** The compliance bot looks for an approving review record among the files the MR
adds: `code-review-final.json` with decision `approve`, or `code-review.md`, or `code-review-check.json` when the final
review did not approve. The [SDLC Factory](https://gitbud.epam.com/epm-cdme/codemie-public-skills) plugin for Claude
Code writes these files. Install it once:

```text
/plugin marketplace add obra/superpowers
/plugin install superpowers
/plugin marketplace add https://gitbud.epam.com/epm-cdme/codemie-public-skills.git
/plugin install sdlc-factory@sdlc-factory
```

| Command | Use it for | Writes the record to |
|---|---|---|
| `/sdlc-factory:code-review` | reviewing a branch you wrote yourself | `docs/superpowers/reviews/<date>-<slug>/` |
| `/sdlc-light EPMCDME-<n>` | a small, clear change (1-3 files); runs without stopping | `docs/superpowers/tasks/<date>-<slug>/` |
| `/sdlc-standard EPMCDME-<n>` | a larger change where you approve each step | `docs/superpowers/tasks/<date>-<slug>/` |
| `/sdlc-autonomous EPMCDME-<n>` | a well-scoped ticket with few interruptions | `docs/superpowers/tasks/<date>-<slug>/` |

Commit the record with your change. Before you mark the MR ready, run `/sdlc-factory:code-review` on the branch (or
let a `/sdlc-*` flow review it) and fix what it finds; if you change code after the review, run it again. This
repository ignores `docs/superpowers/reviews/`: copy that review's `code-review-final.json` to
`docs/superpowers/tasks/<date>-<slug>/` and commit it there. That review writes no check record, so its decision must
be `approve`: fix the findings and run it again until it is. The `/sdlc-*` flows write their records,
`code-review-check.json` included, to `docs/superpowers/tasks/` directly.

**Guide updates (not a gate).** After a structural change (a new store, an architecture refactor, a library that
changes patterns), run `/sdlc-factory:knowledge-harvester` before merging so `.ai-run/guides/` stays current. Regular
feature work does not need it.

**Test-harness evidence (compliance 4.1, 4.2).** Start `npm run dev` from your branch with a running backend, then run
`npm run test-harness`. Paste the terminal summary into the MR description as described in section 6. Screenshots of
the run are not accepted there.

**Screenshots (compliance 5.1).** For every user-visible change, attach screenshots of each changed state (before and
after) under `Verified locally`. If the diff cannot change the UI, write `N/A` and the reason.

## 6. Open the MR

1. Fill in the template `.gitlab/merge_request_templates/Default.md` in a file outside the repository. Keep the
   `## Test harness` heading and its code block; explain failed tests under `### Failed tests`; put screenshots under
   `Verified locally`.
2. Push and create the MR as Draft:

   ```bash
   git push -u origin HEAD
   glab mr create --draft --target-branch main --remove-source-branch \
     --title "EPMCDME-<n>: Capital sentence" --description "$(cat <file>)"
   ```

   Run it from Git Bash: Windows PowerShell joins the lines of `$(cat <file>)` into one and drops double quotes.
   The GitLab UI uses the same template; its last line makes the MR a Draft.
3. When the work is complete (and any companion MRs in codemie or codemie-sdk exist), mark it ready
   (`glab mr update <iid> --ready`), then comment `/recheck` as a plain MR comment, so the pipeline re-runs on the
   title without `Draft:`.
4. Move the ticket to Ready for Review and tell the team (CodeMie Network Teams channel, or the
   `codemie-contributor-review-notify` plugin from codemie-onboarding).
5. If the MR touches dependencies, the Dockerfile or security-relevant code, ask a reviewer in the description to post
   `/sanity`.

## 7. CI, compliance and autoreview

Statuses on the head commit of an MR to `main`. An MR to another branch (a stacked MR) runs only the `no-op` job of
`.gitlab-ci.yml`, so a missing `wait-ci-init` job or a missing status of this table is expected there.

| Status | Set by | Blocks merge | What to do when it fails |
|---|---|---|---|
| `wait-ci-init` (GitLab pipeline job, MRs to `main`) | `.gitlab-ci.yml` in this repository | yes: this is the "green pipeline" GitLab requires | It waits up to 14 minutes for `ci-pipeline` and `compliance-report` to be registered on the same pipeline, then passes. It fails on timeout (KRCI or the compliance bot did not start, for example outside KRCI hours) or when a newer commit was pushed; its log says which. Push again or comment `/recheck`, and use the latest pipeline |
| `ci-pipeline` | KRCI review pipeline | yes | The pipeline note on the MR names the failed task and shows its log. Fix and push, or comment `/recheck` |
| `compliance-report` | compliance bot | yes | Its note lists each item with a reason. Fix the ticket, title, description or record; it re-runs on a title or description edit, or on `/compliance-report` |
| `ai-review` | autoreview | no (shadow mode) | Always success here. Its findings are threads: fix and push, or reply with your reason; every thread must be resolved before merge |
| `SonarQube` | Sonar | yes, through the `sonar` task | The Sonar note lists new issues and coverage on new code |
| `sanity-pipeline` | `/sanity` from a reviewer | when requested | Regression run against a deployment of the MR |

- KRCI runs 07:00-21:00 UTC. A push or `/recheck` outside those hours waits until the morning.
- `/compliance-report` is a plain MR comment too, like `/recheck`, not a reply in a thread.
- The labels `skip-compliance-check` and `no-ai-review` are set only by Maintainers, after agreement.
- An MR with no activity for 7 days gets an auto-close warning; any comment or push restarts the countdown.
- A bot note may point to another open MR for the same ticket that changes the same files: agree with its author who
  goes first.

## 8. Review and merge

- Only Maintainers merge into main; an author may only set auto-merge, as below. The project merges fast-forward with
  squash, and requires a green pipeline and all threads resolved.
- Answer every thread: push the fix, or reply with your reason.
- If GitLab asks for a rebase, use the Rebase button, or `git fetch origin main && git rebase origin/main`, then
  `git push --force-with-lease`. After the Rebase button, run `git pull --rebase` before you push again.
  The pipelines run again after a rebase.
- GitLab requires no approval count here; a Maintainer's review is the gate. When a Maintainer has reviewed the MR
  and every thread is resolved, ask them to merge it, or to set "merge when pipeline succeeds" while the pipeline is
  still running.
- **Auto-merge.** Allowed only when the MR's risk tier is Low or Medium, a Maintainer other than the author approved
  it, and no thread is unresolved. The tier is the Maintainer's `risk::low|medium|high` label (the highest, when there
  are several), else the tier autoreview proposes in its note line `### Risk tier at <sha>: proposed <Tier>` when that
  line names the current head. Set "merge when pipeline succeeds" pinned to the approved head, if GitLab lets you:
  `glab api --method PUT "projects/:id/merge_requests/<iid>/merge" -f merge_when_pipeline_succeeds=true -f sha=<head sha>`.
  High tier (auth, migrations, budgets, deploy), or no tier: a Maintainer other than the author approves the MR first,
  then a Maintainer merges it.

## Code standards

- TypeScript with strict types on all functions.
- Tailwind CSS only, no custom CSS or inline styles; `cn()` for conditional classes.
- Valtio for global state; components never call APIs directly.
- React Hook Form and Yup for forms; the custom fetch wrapper in `src/utils/api.ts`, not Axios or raw `fetch`.
- The `Popup` component for modals, not PrimeReact `Dialog`.
- Components under 300 lines; single quotes; no magic strings or numbers.
- Reuse before you write: search `src/` for an existing component, hook, util or constant first
  (`.ai-run/guides/components/reusable-components.md`, `.ai-run/guides/patterns/custom-hooks.md`).
- Keep old routes, query parameters and stored client state working, and the UI working with the backend before and
  after its change (`.ai-run/guides/architecture/architecture.md`, Backward Compatibility).

## Reporting issues

Report bugs and feature requests as EPMCDME tickets in Jira, with steps to reproduce, expected and actual behaviour,
and your environment.
