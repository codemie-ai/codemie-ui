# QA Strategy

**Last assessed**: 2026-06-08

## Test Frameworks

| Framework | Type | Config file | Test directories |
|---|---|---|---|
| Vitest 5 + React Testing Library 16.3 | unit (`jsdom`, `node` projects) | `vitest.config.ts` (`test.projects`) | `src/**/__tests__/` |
| Vitest 5 + React Testing Library 16.3 | integration | `vitest.config.ts` (`test.projects`), `src/tests/vitest/integrationEnvironment.ts` | `src/**/__tests__/` |
| pytest 8.4.1 + pytest-playwright | API + UI E2E | `../codemie-sdk/test-harness/pyproject.toml` | `../codemie-sdk/test-harness/codemie_test_harness/tests/` |

## Test Types in Use

### Unit and Integration Tests (current repo)

[testing-patterns.md](testing-patterns.md) owns these: which level a behaviour needs, file names, setup, mocking, commands.

### API + UI End-to-End Tests (external repo)

- **Location**: `../codemie-sdk/test-harness/codemie_test_harness/tests/`
- **Framework**: pytest 8.4.1 + pytest-playwright + pytest-reportportal
- **Run command** (from `../codemie-sdk/test-harness/`):

  ```bash
  codemie-test-harness run smoke       # 5–10 min, quick API + UI
  codemie-test-harness run sanity      # ~2 min, CI/CD sanity
  codemie-test-harness run api         # 30–45 min, full API regression
  codemie-test-harness run ui          # 20–30 min, full Playwright UI
  pytest -n 8 -m "sanity" --reruns 2   # direct pytest invocation
  pytest -n 4 -m "ui" --reruns 2
  ```

- **Markers**: `sanity` | `smoke` | `api` | `ui` | `enterprise` | `skill` | `budget` | `user`
- **Test domains by count**: workflow (75), ui/Playwright (43), assistant (39), budgets (15), vendor (10), integrations (6), skill (5), llm (5), search (4), user (3), projects (2), conversations (2), e2e/analytics/webhook/etc (1 each)
- **Architecture**: `CodeMieClient` SDK fixture → real API calls against a live environment. UI tests use Playwright with page objects in `tests/ui/pageobject/`. `CredentialsManager` resolves credentials from `.env` → AWS Parameter Store.
- **Result reporting**: pytest-reportportal (ReportPortal)

## Coverage Targets

- **Line coverage target**: not configured
- **Branch coverage target**: not configured
- **Coverage command**: `npm run test:coverage`
- **Provider**: V8 (`@vitest/coverage-v8`)
- **Scope**: `jsdom` and `node` projects only; `integration` runs in a second pass without coverage
- **Reporters**: `text-summary` (console), `lcovonly` (Sonar), `html` (per-file details in `coverage/index.html`)
- **Coverage includes**: `src/**/*.{ts,tsx}`, untested files reported at 0 %
- **Coverage excludes**: `src/tests/**`, `**/*.d.ts`, `**/__tests__/**`, `**/assets/**`, `**/*config.ts`, `**/*.cjs`, `**/main.ts`, `**/api.ts`

## Finding what is untested

Derive it; never read it from a document. A committed coverage snapshot is wrong
within weeks and reads as authoritative while it is wrong — that is why no such
file exists here.

```bash
# What coverage actually says: totals in the console, files in coverage/index.html
npm run test:coverage

# How many test files exist, and how many are integration
git ls-files | grep -cE '__tests__/.*\.(test|spec)\.tsx?$'
git ls-files | grep -c 'integration.test'

# Product areas with no test at all
for d in $(git ls-files 'src/pages/*' | awk -F/ 'NF>2{print $3}' | sort -u); do
  [ "$(git ls-files "src/pages/$d/*" | grep -cE '\.(test|spec)\.tsx?$')" = 0 ] && echo "$d"
done

# Stores with no test
comm -23 \
  <(git ls-files 'src/store/' | grep -v __tests__ | xargs -n1 basename | sort -u) \
  <(git ls-files 'src/store/' | grep __tests__ | xargs -n1 basename | sed 's/\.test\././' | sort -u)

# What changed under test recently
git log --oneline -15 -- 'src/**/__tests__/**'
```

**No coverage threshold is configured**, so a regression inside an already-tested
area does not fail CI. Treat a green run as "the tests that exist passed", not as
a coverage guarantee.

## Conventions

### External repo (pytest)

- **Test file naming**: `test_<feature>_<scenario>.py`
- **Test function naming**: `test_<action>_<subject>_<condition>`
- **Fixtures**: session-scoped `client`, `default_llm`, `*_utils` wrappers; function-scoped for JIRA/Confluence integrations
- **Credentials**: always via `CredentialsManager.get_parameter("KEY_NAME")`, never `os.getenv()` directly
- **Parallel execution**: `pytest -n N`; tests requiring sequential execution carry `not_for_parallel_run` marker

## Anti-Patterns (observed in the external repo)

| Bad | Better | Why |
|---|---|---|
| `os.getenv()` directly in harness tests | `CredentialsManager.get_parameter("KEY")` | Credentials may come from AWS Parameter Store, not env |
| `except Exception: pass` in test/page-object code | Only catch with a concrete recovery action | Silent catches hide product defects — test passes, feature is broken |

## External Sources

### Test Case Management
- **System**: none
- **Adapter**: not configured

### QA Documentation
- **System**: none
- **Adapter**: not configured
- **Paths**: n/a

### External Test Repositories
- `../codemie-sdk/test-harness` — pytest + Playwright regression suite covering API, UI, workflow, assistant, and integrations against a live environment. Always a sibling directory of this repo.
