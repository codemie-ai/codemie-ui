# Testing Patterns — CodeMie UI

> Vitest 5 + React Testing Library. Three test projects: `jsdom`, `node` and `integration`.

---

## Test Organization

### File Location

Tests live in `__tests__/` folders co-located with the source:

```
src/components/Popup/
├── Popup.tsx
└── __tests__/
    └── Popup.test.tsx

src/pages/settings/administration/
├── ProvidersManagementPage.tsx
└── __tests__/
    ├── ProvidersManagementPage.test.tsx
    └── ProvidersManagementPage.integration.test.tsx
```

### Naming Convention

| File pattern | Project | What it runs |
|---|---|---|
| `*.test.ts`, `*.test.tsx` | `jsdom` | Components, hooks and stores in jsdom, in isolation |
| `*.node.test.ts` | `node` | DOM-free logic in plain Node |
| `*.integration.test.tsx` | `integration` | Full app via `renderPage`: Component → Store → API → UI chain |

Projects config: `test.projects` in `vite.config.ts`.

A `*.node.test.ts` must not touch `window` or `document`, at import or at runtime. If the code under
test, or anything it imports, reads `window` when it loads, keep the test in `jsdom` as `*.test.ts`.

### Setup Files

- **jsdom** and **node** — load `setupTests.sharedModules.ts` + `setupTests.tsx` + `setupTests.unit.ts`
  (mocks `useSnapshot`, `@/utils/api` and `@/utils/storage`)
- **integration** — loads `setupTests.tsx` + `setupTests.integration.ts` (real Valtio and stores; only
  `fetch` is stubbed)

### Shared Workers (`isolate: false`)

`jsdom` and `node` run with `isolate: false`: a worker keeps the modules it has loaded and reuses
them for the next test file instead of importing everything again. `integration` keeps isolation on.

`src/setupTests.sharedModules.ts` makes the reuse safe:

- it invalidates loaded modules that depend on a `vi.mock` target, so a file never gets modules
  bound to the mocks of the file that loaded them first;
- after each file it resets the document (title, `head`, `body`, `<html>` and `<body>` attributes),
  switches back to real timers, and undoes `vi.stubGlobal`, `vi.stubEnv` and clipboard stubs.

Anything else carries over to the next file in the same worker. A test must not leave behind:

- module-level store state changed outside a `beforeEach` reset;
- DOM appended outside `render` (e.g. `document.body.appendChild`) without removing it;
- globals or prototypes patched by assignment and never restored — use `vi.stubGlobal` /
  `vi.spyOn`, or restore in `afterEach`.

The file relies on Vitest internals (`globalThis.__vitest_mocker__`), checked against Vitest 5.0.2.
After a Vitest upgrade, recheck it if tests start seeing another file's mocks.

`SettingsLayout` and `useVueRouter` are mocked globally in `setupTests.tsx`; do not re-mock them in individual test files.

---

## Running Tests

```bash
npm run test:unit:slnt          # jsdom + node projects
npm run test:integration:slnt   # integration project
npm test                        # all projects
npm test -- --watch             # watch mode
npm run test:coverage           # jsdom + node with coverage, then integration without
npx vitest run --project node   # one project
npm test -- ProvidersManagementPage.integration  # single file
```

- **Output**: `silent: 'passed-only'` prints console output only for failing tests. When the
  `CLAUDECODE` or `AI_AGENT` environment variable is set, Vitest switches to its quiet `agent`
  reporter; pass `--reporter=default` to see the usual output.
- **Module cache**: `fsModuleCache: true` keeps compiled modules in `node_modules/.vitest-cache`, so
  local reruns start faster. If results look stale, run `npx vitest --clearCache`.
- **Order**: test files run shuffled (`sequence.shuffle.files`); the seed is printed at the start of
  the run.
- **Coverage**: v8 provider, collected for `jsdom` and `node` only; `integration` runs without it.

---

## Unit Test Pattern (AAA)

Arrange / Act / Assert. Keep each `it` block focused on one behaviour.

```tsx
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import MyComponent from '../MyComponent'

afterEach(cleanup)

describe('MyComponent', () => {
  it('renders label text', () => {
    render(<MyComponent label='Save' />)                    // Arrange + Act
    expect(screen.getByText('Save')).toBeInTheDocument()   // Assert
  })

  it('calls onClick handler', () => {
    const handleClick = vi.fn()                            // Arrange
    render(<MyComponent onClick={handleClick} />)
    fireEvent.click(screen.getByRole('button'))            // Act
    expect(handleClick).toHaveBeenCalledTimes(1)           // Assert
  })
})
```

Key rules:
- Always call `cleanup` in `afterEach` (prevents DOM leaks between tests)
- `vi.mock()` must be at **module level** — never inside `describe` or `it`
- One assertion focus per test; use multiple `expect` calls only when they test the same behaviour

---

## Mocking Patterns

### Mock `@/utils/api` in Unit Tests

`setupTests.unit.ts` mocks the module automatically. To control return values in a test:

```tsx
import api from '@/utils/api'
vi.mock('@/utils/api')

beforeEach(() => {
  vi.mocked(api).mockResolvedValue({
    json: () => Promise.resolve([{ id: '1', name: 'AWS' }]),
  } as Response)
})
```

Place `vi.mock('@/utils/api')` at the top of the file (module level), not inside `describe`.

### Spy on Functions

```tsx
import * as storeModule from '@/store/myStore'
vi.spyOn(storeModule, 'loadItems').mockResolvedValue(undefined)
```

### Mock a Module Partially

```tsx
vi.mock('@/hooks/useFeatureFlag', () => ({
  useFeatureFlag: vi.fn(() => true),
}))
```

### Dynamic Response (No `mockAPI` Factory)

`mockAPI` does not support factory functions. For responses computed from request body use:

```tsx
vi.spyOn(global, 'fetch').mockImplementationOnce(async (url, init) => {
  const body = JSON.parse((init as RequestInit).body as string)
  return new Response(JSON.stringify({ id: body.name }), { status: 201 })
})
```

---

## Integration Test Pattern

Integration tests use **real Valtio reactivity** — store state changes trigger actual re-renders.
`global.fetch` is stubbed once in `setupTests.tsx`; `mockAPI` registers per-test intercepts.

### Core Utilities (import from `@/test-utils/integration`)

| Export | Purpose |
|---|---|
| `renderPage(path)` | Renders full app at route via `createMemoryRouter` (`src/test-utils/integration.tsx::renderPage`) |
| `mockAPI(method, url, data, statusOrParams?)` | Registers fetch mock for one test (`src/test-utils/integration.tsx::mockAPI`) |
| `navigate` | `vi.fn()` spy replacing `useNavigate` globally |

### `mockAPI` Matching Rules

| 4th argument | Matching behaviour |
|---|---|
| omitted | Prefix match: `v1/items` matches `v1/items?page=0` but not `v1/items/1` |
| HTTP status number | Prefix match + error response |
| Params object | Exact match: path equals and all specified params present |

Last `mockAPI` call for the same key wins. Registry cleared automatically in `afterEach`.

### Basic Integration Test

```tsx
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, it, expect, beforeEach } from 'vitest'
import { mockAPI, navigate, renderPage } from '@/test-utils/integration'

describe('MyPage — Integration', () => {
  beforeEach(() => {
    mockAPI('GET', 'v1/items', [{ id: '1', name: 'Item One' }])
  })

  it('loads and displays items', async () => {
    renderPage('/settings/my-page')
    await waitFor(() =>
      expect(screen.getByText('Item One')).toBeInTheDocument()
    )
  })

  it('navigates after delete', async () => {
    mockAPI('DELETE', 'v1/items/1', null)
    renderPage('/settings/my-page')
    const row = screen.getByText('Item One').closest('tr')!
    await userEvent.click(within(row).getByTestId('actions-menu'))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await userEvent.click(screen.getByTestId('confirm-button'))
    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith('/settings/items')
    )
  })
})
```

### Reactive Flow

1. Component calls store method (e.g., `store.loadItems()`)
2. Store makes fetch call → stub intercepts → returns mock data → updates proxy state
3. Real `useSnapshot` detects change → triggers React re-render
4. Test asserts on updated DOM

`useNavigate` is a spy — navigate calls are captured but do **not** update router history.
Assert with `expect(navigate).toHaveBeenCalledWith(path)` instead of checking the rendered page.

---

## Keeping Tests Fast

| DON'T | DO |
|---|---|
| Wait with a real `setTimeout` / sleep | `vi.useFakeTimers()` and advance them, or `waitFor` on the real condition |
| `vi.useFakeTimers({ shouldAdvanceTime: true })` with a default `userEvent` | `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` |
| `vi.resetModules()` and re-import `@/router` in every test | Import once at module level; reset only the state the test changes |
| Import a store from `@/store` | Import from `@/store/<name>`; the `@/store` barrel no longer exists |

---

## Query Priority

Prefer role-based queries — they verify element type AND visible label simultaneously.

| Priority | Query | When to use | Example |
|---|---|---|---|
| 1st | `getByRole` | Buttons, headings, column headers | `getByRole('button', { name: 'Add' })` |
| 2nd | `findByRole` | Same, but async (waits for element) | `findByRole('button', { name: 'Delete' })` |
| 3rd | `getByPlaceholderText` | Form inputs | `getByPlaceholderText('Category Name')` |
| 4th | `getByLabelText` | Labelled inputs | `getByLabelText('Email address')` |
| 5th | `getByText` | Table cell content, messages | `getByText('Productivity')` |
| Last | `getByTestId` | When role queries produce multiple matches | `getByTestId('confirm-button')` |

### Scoping to a Table Row

```tsx
import { within } from '@testing-library/react'
const row = screen.getByText('Item Name').closest('tr')!
await userEvent.click(within(row).getByTestId('actions-menu'))
```

---

## DO / DON'T Table

| Category | DON'T | DO |
|---|---|---|
| **Mocking** | `vi.mock()` inside `describe` or `it` | Place at module top level |
| **Cleanup** | Omit `afterEach(cleanup)` | Always call `cleanup` in `afterEach` |
| **API client** | Import Axios or raw `fetch` | Mock `@/utils/api` for unit tests |
| **Integration mock** | Use `mockRequest` (removed) | Use `mockAPI` |
| **Dynamic mock** | Pass factory to `mockAPI` | Use `vi.spyOn(global, 'fetch')` |
| **renderPage** | Pass JSX component | Pass route path string: `'/settings/providers'` |
| **Navigation assert** | Check that target page rendered | `expect(navigate).toHaveBeenCalledWith(path)` |
| **Queries** | `getByTestId` for every element | Use `getByRole` / `findByRole` first |
| **Async** | Assert immediately after action | Wrap in `waitFor(...)` |
| **Sub-resource URLs** | `v1/assistants` for `v1/assistants/1` | Use exact sub-path to avoid prefix shadowing |
| **Valtio (integration)** | `vi.unmock('valtio')` | Real valtio is used automatically |
| **SettingsLayout** | Mock in each test file | Already mocked globally in `setupTests.tsx` |

---

## Checklist: New Integration Test

- [ ] File name: `ComponentName.integration.test.tsx` inside `__tests__/`
- [ ] Imports from `@/test-utils/integration`: `mockAPI`, `navigate`, `renderPage`
- [ ] `mockAPI(...)` called **before** `renderPage(...)` with URLs matching the store file
- [ ] `renderPage('/route/path')` — string, not JSX
- [ ] Prefer `getByRole` / `findByRole` over `getByText` for interactive elements
- [ ] All async assertions wrapped in `waitFor(...)`
- [ ] Tests assert user-visible behaviour, not internal store state

---

## Common Pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| Test passes in isolation, fails in the full run or only in some file orders | State leaked from an earlier file in the same worker (`isolate: false`) | See § Tests Failing in CI but Passing Locally, step 4 |
| `ReferenceError: window is not defined` (or `document`) in a `*.node.test.ts` | The test or a module it imports reads `window` / `document` | Rename it to `*.test.ts` so it runs in `jsdom` |
| Store returns `null` instead of mocked data | Wrong URL or method in `mockAPI` | Check exact URL + method in store file |
| `v1/assistants` mock matches `v1/assistants/user` | Prefix match stops at `?`, not `/` | Use exact sub-path in `mockAPI` |
| GET with params not matching | Params object not passed as 4th arg | `mockAPI('GET', 'url', data, { page: 0 })` |
| Target page never renders after navigation | `useNavigate` is a spy, not real router | Assert `expect(navigate).toHaveBeenCalledWith(path)` |
| `NavigationMore` dropdown not found | Dropdown renders asynchronously | Use `await screen.findByRole(...)` or `waitFor` |
| "proxyState is not iterable" | SettingsLayout pulled into test | Already mocked globally — do not re-mock |
| `mockRequest` TypeScript error | Old API removed | Replace with `mockAPI` |
| `TypeError: … is not a constructor`, stderr says "The vi.fn() mock did not use 'function' or 'class'" | The code calls the mock with `new` (`ResizeObserver`, `Response`, a class from a library); Vitest 5 cannot construct an arrow-function implementation | `vi.fn(function () { return { … } })` or a `class`. Pass the implementation to `vi.fn()` itself, not `.mockImplementation()`, so `mockReset()` keeps it |
| Property `toBeInTheDocument` (or another jest-dom matcher) does not exist on type `Assertion` | jest-dom augments `Assertion<T>`; Vitest 5 declares `Assertion<R, T>`, so that augmentation does not merge | The matchers are added through Vitest's `Matchers` in `src/types/jest-dom-vitest.d.ts`; keep that file |
| A test with `vi.useFakeTimers()` stops seeing its `requestAnimationFrame` / `performance` stub | Vitest 5 fakes every timer API by default | `vite.config.ts` pins `fakeTimers.toFake` to the timers and `Date` (the Vitest 1 set). To fake more in one test: `vi.useFakeTimers({ toFake: [...] })` |
| A `vi.fn()` return value set in one test leaks into the next | `vi.restoreAllMocks()` only undoes `vi.spyOn` in Vitest 3+; `clearMocks` (default `true`) clears calls, not implementations | Reset `vi.fn()` state with `vi.resetAllMocks()` or `mock.mockReset()` |
| Assigning to `import.meta.env` does not compile | Vite 8 turns `import.meta.env` into an expression, and it never reached other modules anyway | `vi.stubEnv('VITE_X', value)` plus `vi.unstubAllEnvs()` in `afterEach` |
| A test depends on the order of `afterEach` hooks | `vite.config.ts` pins `sequence.hooks: 'parallel'` (Vitest 1 behaviour; Vitest 5 defaults to `'stack'`) | Don't depend on hook order between `setupTests*` and the test file. A request that misses `mockAPI` after the test ended never settles, so it cannot leak `null` into the next test |
| Test passes alone, crashes an unrelated *later* test with e.g. `ReferenceError: localStorage is not defined` | Page under test has a self-rescheduling `setTimeout`/`setInterval` background poll (e.g. `DataSourcesPage`'s 5s `REFRESH_TIMEOUT`); a request resolving after unmount reschedules a timer nothing clears, which fires after that test's jsdom is torn down | Track real timers created during the test and force-clear them in `afterEach` — do **not** reach for `vi.useFakeTimers()` (it also fakes `waitFor`/`userEvent`'s internal timers and trades one flake for another). Full pattern + code: integration-tester skill's `references/setup.md` → "Background Polling / Self-Rescheduling Timers" |

## Tests Failing in CI but Passing Locally

When the user reports this or pastes a CI `test:coverage` log:

1. Take the failing tests from the `FAIL` lines at the end of the log.
2. If the error is `Test timed out in …ms` (often followed on the retry by "Found multiple
   elements"), run only that file with coverage:
   `npx vitest run --coverage --project <jsdom|node|integration> <path>`.
3. Passes locally → it is coverage overhead in CI. Raise `CI_COVERAGE_TEST_TIMEOUT_MS` in
   `vite.config.ts`; do not rewrite the test.
4. Fails on an assertion and passes when run alone → likely an order-dependent leak: `jsdom` and
   `node` reuse workers across files (`isolate: false`), so an earlier file can leave state behind.
   Reproduce with the CI order in one worker, using the seed printed at the start of the CI log:
   `npx vitest run --project <jsdom|node> --sequence.seed=<n> --maxWorkers=1`. If it fails, bisect
   the files that ran before it: run the failing file with half of them, then narrow down. Fix the
   leaking file (§ Shared Workers), or extend the shared reset in `src/setupTests.sharedModules.ts`
   when the state is something any file may touch.
5. Fails locally on every run → debug it; a common cause is a mock changed with `mockReturnValue`
   inside a test instead of reset in `beforeEach`.

The worker cap (`maxWorkers` in `vite.config.ts`), the jsdom + node-only coverage pass and the timeout
are explained in `README.md` § Test workers and timeouts. Do not remove the cap to speed up a
local run; pass `--maxWorkers` on the command line instead.
