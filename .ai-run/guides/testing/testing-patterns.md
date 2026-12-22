# Testing Patterns — CodeMie UI

> Vitest 5 + React Testing Library. Three test projects: `jsdom`, `node` and `integration`.

---

## Choose the Level First

Use the cheapest level that would still fail if the behaviour broke. The level decides the cost of a test far more
than anything inside it.

| Level | File pattern (project) | Use it for | Per test\* | Example |
|---|---|---|---|---|
| Logic | `*.node.test.ts` (`node`) | Calculations, parsing, mapping, validation, permissions | 1 ms | `src/utils/__tests__/creatorDisplay.node.test.ts` |
| Component or hook, mocked data | `*.test.ts(x)` (`jsdom`) | What it renders for given props or store values, its callbacks | 13 ms | `src/components/details/DetailsCopyField/__tests__/DetailsCopyField.test.tsx` |
| Component with real store | `*.integration.test.tsx` (`integration`) with `render(<X />)` | Store → UI updates, requests, loading and error states of one part | 55 ms | `src/components/appLevel/__tests__/Banner.integration.test.tsx` |
| Whole page | `*.integration.test.tsx` (`integration`) with `renderPage('/path')` | A user flow across routing, layout, stores and API | 176 ms | `src/pages/schedulers/__tests__/EditSchedulerPage.integration.test.tsx` |

\* Average of one CI run. The ratio matters, not the exact number.

- **Many cases belong to the logic level.** If a component test needs a table of inputs, move the rule into a plain
  function and test that. Keep one component test that proves the function is wired in.
- **A page test covers a flow once**, not every variant of a filter, a validation rule or a label. What a lower level
  already proves is not asserted again.
- **Updates from a store need an integration test.** The unit projects mock `useSnapshot`, so a component that forgets
  to subscribe to its store still passes there.
- **Don't move a test to node only for speed.** The gain comes from not rendering, not from the environment.

A node test has no `window` or `document`, not even while a module loads. `@/utils/api` reads `window` when it loads, so
code that imports it needs its own `vi.mock('@/utils/api', () => …)` with a factory that doesn't load the real module. If
anything else in the import chain needs the DOM, name the file `*.test.ts`.

## Test Organization

### File Location

Tests live in `__tests__/` folders next to the source:

```
src/pages/settings/administration/
├── ProvidersManagementPage.tsx
└── __tests__/
    ├── ProvidersManagementPage.test.tsx
    └── ProvidersManagementPage.integration.test.tsx
```

### Test Infrastructure

Everything that tests share lives in `src/tests/`:

| Path | What is there |
|---|---|
| `renderPage.tsx`, `mockApi.ts`, `component-interactions/`, … | Helpers that test files import |
| `fixtures/` | Captured API responses |
| `setup/` | What runs before every test file |
| `vitest/` | The modules that `vitest.config.ts` in the repo root uses |

Every project loads two setup files:

1. `setup/resetBetweenFiles.ts`: a clean start for each file (§ Shared Workers);
2. its entry, which imports `setup/shared.ts` (console, browser globals and locale, `fetch`, module mocks,
   performance patches, Testing Library) and adds what only this project needs:
   - `setup/unit.ts` for **jsdom** and **node**: mocks `useSnapshot`, `@/utils/api` and `@/utils/storage`;
   - `setup/integration.ts` for **integration**: real Valtio and stores, only `fetch` is stubbed; longer
     `waitFor` timeout, `FeatureGuard` always open, `appInfoStore` configs reset after each test.

Don't repeat in a test file what this already does: removing rendered components after each test (no
`afterEach(cleanup)`), clearing the calls of all mocks, and mocking `fetch`, `useNavigate`, `useVueRouter`, `toaster`,
`SettingsLayout` and `file-saver` (`setup/moduleMocks.tsx`, `setup/network.ts`).

Between two tests of the **same file** these stay: store state, `localStorage`, `vi.stubGlobal` / `vi.stubEnv`, fake timers
and values set with `mockReturnValue`. Reset what your test changes.

### Shared Workers (`isolate: false`)

All three projects run with `isolate: false`: a worker process is reused for the next test file, so
packages from `node_modules` (React, PrimeReact, jsdom) load once per worker, not once per file.

`src/tests/setup/resetBetweenFiles.ts` is the first setup file of every project and gives each file a clean
start:

- before a file, it drops all loaded app modules and mocks, so stores, contexts and `vi.mock` calls of
  an earlier file are gone;
- after a file, it waits for imports that are still running, switches back to real timers, undoes `vi.stubGlobal`, `vi.stubEnv` and clipboard
  stubs, and resets the document (title, `head`, `body`, `<html>` and `<body>` attributes), the URL
  and `sessionStorage`;
- it also clears jsdom's remembered selector results and fails the file if it left a router open
  (`src/tests/setup/globalCleanup.ts`). Both would keep every earlier copy of the app in memory.

Anything else carries over to the next file in the same worker. A test must not leave behind:

- an open router: `renderPage` and the app's own router are closed for you; after `createMemoryRouter(...)` call
  `onTestFinished(() => router.dispose())`;
- a chat stream that keeps typing: call `finishStreamsAfterEach()` (`src/store/__tests__/fixtures/streams.ts`);
- other timers, observers or listeners on `window` and `document`. `npx vitest run --detectAsyncLeaks <path>`
  lists timers that a file left running;
- state inside a package from `node_modules` (for example a changed `luxon` or PrimeReact setting);
- globals or prototypes patched by assignment and never restored — use `vi.stubGlobal` /
  `vi.spyOn`, or restore in `afterEach`;
- listeners on other objects that still run after the file ends.

Setup modules run again for every file in the same worker. One that patches a global must keep the original
on `globalThis`, otherwise it wraps its own patch from the previous file.

The setup also skips work that tests don't need (`src/tests/setup/performancePatches.ts`):

- PrimeReact writes the same CSS into its `<style>` elements on every mount; an unchanged text is skipped,
  so jsdom doesn't parse it again;
- computed styles, which role queries read for many elements, are reused until the document changes.

The setup relies on Vitest internals (`globalThis.__vitest_mocker__`), checked against Vitest 5.0.2.
After a Vitest upgrade, recheck it if tests start seeing another file's mocks.

`sequence` in `vitest.config.ts` shuffles files within a project but keeps projects apart (`groupOrder`).
A worker is reused only for the next file of the same project, so mixing projects restarts workers all
the time.

---

## Running Tests

```bash
npm run test:unit:slnt          # jsdom + node projects
npm run test:integration:slnt   # integration project
npm test                        # all projects
npm test -- --watch             # watch mode
npm run test:coverage           # jsdom + node with coverage, then integration without coverage
npx vitest run --project node   # one project
npm test -- ProvidersManagementPage.integration  # single file
```

- **Output**: `silent: 'passed-only'` prints console output only for failing tests. When the
  `CLAUDECODE` or `AI_AGENT` environment variable is set, Vitest switches to its quiet `agent`
  reporter; pass `--reporter=default` to see the usual output.
- **Module cache**: `fsModuleCache: true` keeps compiled modules in `node_modules/.vitest-cache`, so
  local reruns start faster. If results look stale, run `npx vitest --clearCache`.
- **Order**: test files run shuffled within each project; the seed is printed at the start of the run.
  Repeat an order with `--sequence.seed=<seed>`.
- **Coverage**: v8 provider, collected for `jsdom` and `node` only; `integration` runs without it.

---

## What Makes a Test Worth Having

- **Test what a user or caller notices:** text, state, requests, returned values. Not internal state, not which internal
  function was called.
- **One behaviour per test**, and the name says what is expected. For a bug fix, write the test first and see it fail.
- **Follow an action to its end.** For a save: the request with the user's values *and* what the page shows then.
- **Cover the errors that users can hit**, at least one per flow that calls the API.
- **Skip what can't break on its own:** static labels, Tailwind classes, a constant's value.
- **Use `it.each`** when only inputs and results differ, with literal expected values.

---

## Unit Test Pattern (AAA)

Arrange / Act / Assert. Keep each `it` block focused on one behaviour.

```tsx
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import MyComponent from '../MyComponent'

describe('MyComponent', () => {
  it('calls onClick when the button is clicked', () => {
    const handleClick = vi.fn() // Arrange
    render(<MyComponent label="Save" onClick={handleClick} />)

    fireEvent.click(screen.getByRole('button', { name: 'Save' })) // Act

    expect(handleClick).toHaveBeenCalledTimes(1) // Assert
  })
})
```

A logic test needs no rendering, one table covers all cases:

```ts
it.each([
  [undefined, '—'],
  ['  Jane Doe  ', 'Jane Doe'],
])('formats %p as %p', (name, expected) => {
  expect(formatCreatorDisplay(name)).toBe(expected)
})
```

---

## Mocking Patterns

- `vi.mock()` stands at the top level of the file, never inside `describe` or `it`.
- **Mock what is expensive and not under test:** editors, charts, big child components.

### `@/utils/api` in Unit Tests

`src/tests/setup/unit.ts` already mocks the module. Set only the answer the test needs:

```tsx
import api from '@/utils/api'

beforeEach(() => {
  vi.mocked(api.get).mockResolvedValue({
    json: () => Promise.resolve([{ id: '1', name: 'AWS' }]),
  } as Response)
})
```

### A Function or a Whole Module

```tsx
vi.spyOn(myStore, 'loadItems').mockResolvedValue(undefined)

vi.mock('@/hooks/useFeatureFlag', () => ({
  useFeatureFlag: vi.fn(() => true),
}))
```

### Response That Depends on the Request (Integration Tests)

`mockAPI` returns fixed data only:

```tsx
vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (_url, init) => {
  const body = JSON.parse(init?.body as string)
  return new Response(JSON.stringify({ id: body.name }), { status: 201 })
})
```

---

## Integration Test Pattern

Integration tests use **real Valtio reactivity** — store state changes trigger actual re-renders.
`global.fetch` is stubbed once in `src/tests/setup/network.ts`; `mockAPI` registers per-test intercepts.

### Core Utilities

| Export | Purpose |
|---|---|
| `renderPage(path)` from `@/tests/renderPage` | Renders full app at route via `createMemoryRouter`. The page loads on first use, so wait for it (`findBy*` / `waitFor`) before the first assertion |
| `mockAPI(method, url, data, statusOrParams?)` from `@/tests/mockApi` | Registers fetch mock for one test |
| `navigate` from `@/tests/mockApi` | `vi.fn()` spy replacing `useNavigate` globally |

`@/tests/renderPage` loads the router, so import it only in tests that call `renderPage`.

### `mockAPI` Matching Rules

| 4th argument | Matching behaviour |
|---|---|
| omitted | The whole path must match, the query string is ignored: `v1/items` answers `v1/items?page=0`, not `v1/items/1` |
| HTTP status number | Same match, answers with that status |
| Params object | Path must match and the request must have these params; it may have more |

- One entry per method and path: a second call replaces the first, even with other params. To answer page 2, register it
  right before the click that loads it.
- A request that nobody registered gets `null`. A wrong path therefore shows up as an empty page, not as an error.
- Entries are cleared after each test. Register them before `renderPage`.

### Basic Integration Test

```tsx
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'

import { mockAPI, navigate } from '@/tests/mockApi'
import { renderPage } from '@/tests/renderPage'

describe('MyPage - Integration', () => {
  beforeEach(() => {
    mockAPI('GET', 'v1/items', [{ id: '1', name: 'Item One' }])
  })

  it('creates an item and returns to the list', async () => {
    const user = userEvent.setup()
    mockAPI('POST', 'v1/items', { id: '2' })
    renderPage('/settings/items/new')

    await user.click(await screen.findByPlaceholderText('Name'))
    await user.paste('Item Two')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/settings/items'))
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('v1/items'),
      expect.objectContaining({ method: 'POST', body: expect.stringContaining('Item Two') })
    )
  })
})
```

### Reactive Flow

1. The component calls a store method (e.g. `store.loadItems()`).
2. The store calls `fetch` → the stub returns the mock data → the store updates its state.
3. The real `useSnapshot` notices the change and renders again.
4. The test asserts on the updated page.

`useNavigate` and `useVueRouter` only record the call, the page doesn't change. Assert on `navigate`, or on
`mockRouterState.push` from `@/hooks/__mocks__/useVueRouter`.

### Checklist: New Integration Test

- [ ] A cheaper level is not enough (§ Choose the Level First)
- [ ] File name `ComponentName.integration.test.tsx` inside `__tests__/`
- [ ] `mockAPI(...)` before `renderPage('/route/path')`, with paths copied from the store file
- [ ] The first query waits for the page (`findBy*` / `waitFor`)
- [ ] `getByRole` / `findByRole` for interactive elements
- [ ] Asserts what the user sees or what is sent, not internal store state

---

## Keeping Tests Fast

| DON'T | DO |
|---|---|
| Wait with a real `setTimeout` / sleep, also after a debounce | `findBy*` or `waitFor` on the result; they return as soon as it is there. Fake timers only for waits over about a second |
| Plain `vi.useFakeTimers()` with `userEvent`, `waitFor` or `findBy*`: they hang | `fireEvent` and `act(() => vi.advanceTimersByTime(ms))`, or `vi.useFakeTimers({ shouldAdvanceTime: true })` with `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })` |
| Open the page again for every step of a flow | One render, assert the steps of the flow in one test |
| `vi.resetModules()` and re-import `@/router` in every test | Import once at module level; reset only the state the test changes |
| Open PrimeReact dropdowns, multi-selects, autocompletes and menus by hand | Use the helpers in `src/tests/component-interactions/` |
| `expect(await screen.findByText(...)).toBeInTheDocument()` on a page whose store keeps the previous test's data | `await waitFor(() => expect(screen.getByText(...)).toBeInTheDocument())`; `findBy*` can return the stale node that the reload then replaces |
| List fixtures larger than one page (every card mounts tooltips and popups) | Size them to `per_page`, unless the test needs more (client-side paging) |
| `user.type(field, 'long text')` when keystrokes are not under test (20–60 ms per character on large forms) | `await user.click(field)` then `await user.paste('long text')` (or `user.clear` first). Keep `user.type` for key handlers, per-character filtering or special keys like `{enter}` |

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

When several rows have the same button, search inside the row: `within(row).getByRole(…)`.

---

## Common Pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| Test passes in isolation, fails in the full run or only in some file orders | State leaked from an earlier file in the same worker (`isolate: false`) | See § Tests Failing in CI but Passing Locally, step 4 |
| `ReferenceError: window is not defined` (or `document`) in a `*.node.test.ts` | The test or a module it imports reads `window` / `document`, often `@/utils/api` | See § Choose the Level First |
| Store returns `null` instead of mocked data | Wrong path or method in `mockAPI`, or params that the request doesn't have | Compare with the request in the store file |
| `TypeError: … is not a constructor`, stderr says "The vi.fn() mock did not use 'function' or 'class'" | The code calls the mock with `new` (`ResizeObserver`, `Response`, a class from a library); Vitest 5 cannot construct an arrow-function implementation | `vi.fn(function () { return { … } })` or a `class`. Pass the implementation to `vi.fn()` itself, not `.mockImplementation()`, so `mockReset()` keeps it |
| Property `toBeInTheDocument` (or another jest-dom matcher) does not exist on type `Assertion` | jest-dom augments `Assertion<T>`; Vitest 5 declares `Assertion<R, T>`, so that augmentation does not merge | The matchers are added through Vitest's `Matchers` in `src/types/jest-dom-vitest.d.ts`; keep that file |
| A test with `vi.useFakeTimers()` stops seeing its `requestAnimationFrame` / `performance` stub | Vitest 5 fakes every timer API by default | `vitest.config.ts` pins `fakeTimers.toFake` to the timers and `Date` (the Vitest 1 set). To fake more in one test: `vi.useFakeTimers({ toFake: [...] })` |
| A `vi.fn()` return value set in one test leaks into the next | `vi.restoreAllMocks()` only undoes `vi.spyOn` in Vitest 3+; `clearMocks` (default `true`) clears calls, not implementations | Reset `vi.fn()` state with `vi.resetAllMocks()` or `mock.mockReset()` |
| Assigning to `import.meta.env` does not compile | Vite 8 turns `import.meta.env` into an expression, and it never reached other modules anyway | `vi.stubEnv('VITE_X', value)` plus `vi.unstubAllEnvs()` in `afterEach` |
| A test depends on the order of `afterEach` hooks | `vitest.config.ts` pins `sequence.hooks: 'parallel'` (Vitest 1 behaviour; Vitest 5 defaults to `'stack'`) | Don't depend on hook order between the setup files and the test file. A request that misses `mockAPI` after the test ended never settles, so it cannot leak `null` into the next test |
| Test passes alone, crashes an unrelated *later* test with e.g. `ReferenceError: localStorage is not defined` | Page under test has a self-rescheduling `setTimeout`/`setInterval` background poll (e.g. `DataSourcesPage`'s 5s `REFRESH_TIMEOUT`); a request resolving after unmount reschedules a timer nothing clears, which fires after that test's jsdom is torn down | Track real timers created during the test and force-clear them in `afterEach` — do **not** reach for `vi.useFakeTimers()` (it also fakes `waitFor`/`userEvent`'s internal timers and trades one flake for another). Full pattern + code: integration-tester skill's `references/setup.md` → "Background Polling / Self-Rescheduling Timers" |

## Tests Failing in CI but Passing Locally

When the user reports this or pastes a CI `test:coverage` log:

1. Take the failing tests from the `FAIL` lines at the end of the log.
2. If the error is `Test timed out in …ms` (often followed on the retry by "Found multiple
   elements"), run only that file with coverage:
   `npx vitest run --coverage --project <jsdom|node|integration> <path>`.
3. Passes locally → it is coverage overhead in CI. First look for a test that does too much
   (§ Keeping Tests Fast), only then raise `TEST_TIMEOUT_MS` in `vitest.config.ts`.
4. Fails on an assertion and passes when run alone → likely an order-dependent leak: workers are
   reused across files (`isolate: false`), so an earlier file can leave state behind.
   Reproduce with the CI order in one worker, using the seed printed at the start of the CI log:
   `npx vitest run --project <jsdom|node|integration> --sequence.seed=<n> --maxWorkers=1`. If it fails, bisect
   the files that ran before it: run the failing file with half of them, then narrow down. Fix the
   leaking file (§ Shared Workers), or extend the shared reset in `src/tests/setup/resetBetweenFiles.ts`
   when the state is something any file may touch.
5. Fails locally on every run → debug it; a common cause is a mock changed with `mockReturnValue`
   inside a test instead of reset in `beforeEach`.
6. `Worker exited unexpectedly` with `SIGABRT` → a worker ran out of memory (`heap out of memory` stands further up in
   the log). No test is marked as failed, only the `Test Files` count is too low. The file named is the one that was
   running, not necessarily the one that leaks. A local run has no memory limit, so set `CI=true` and add
   `--logHeapUsage`: the leak starts where memory keeps rising.
7. Exit code 137 → all workers together needed more than the pod's 3 GB. Search the same way.
8. `This test file left … router(s) open` → close the router (§ Shared Workers).
9. `Unhandled Rejection` although all tests pass → often a timer from an earlier file that fires during the named one.
   Run the related test files with `--detectAsyncLeaks` and close what they leave open in `afterEach`.

The CI limits (`isCI` in `vitest.config.ts`), the jsdom + node-only coverage pass and the timeout
are explained in `README.md` § Test workers and timeouts.
