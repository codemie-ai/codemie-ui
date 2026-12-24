import { fileURLToPath } from 'node:url'

import {
  configDefaults,
  defineConfig,
  mergeConfig,
  type TestProjectInlineConfiguration,
} from 'vitest/config'
import type { InlineConfig } from 'vitest/node'

import { lazyPagesPlugin } from './src/tests/vitest/lazyPagesPlugin.ts'
import { sharedConfig } from './vite.config.ts'

const TEST_TIMEOUT_MS = 30_000

const isCI = Boolean(process.env.CI || process.env.KUBERNETES_SERVICE_HOST)

// Vitest loads this file again for every project, the message should appear once.
const logState = globalThis as { isCILogged?: boolean }
if (isCI && !logState.isCILogged) {
  logState.isCILogged = true
  console.log('CI environment detected: tests run with limited workers and memory')
}

process.env.TZ = 'UTC'

const project = (
  options: TestProjectInlineConfiguration['test'],
  plugins: TestProjectInlineConfiguration['plugins'] = []
): TestProjectInlineConfiguration => ({
  plugins,
  // A beforeEach that imports a store cold pays the same coverage overhead as a test, hence hookTimeout.
  test: {
    isolate: false,
    testTimeout: TEST_TIMEOUT_MS,
    hookTimeout: TEST_TIMEOUT_MS,
    ...options,
  },
  server: { ws: false, hmr: false },
})

const setupFiles = (entry: 'unit' | 'integration') => [
  './src/tests/setup/resetBetweenFiles.ts',
  `./src/tests/setup/${entry}.ts`,
]

const federationStub = fileURLToPath(
  new URL('./src/tests/vitest/federationStub.ts', import.meta.url)
)

const testConfig: InlineConfig = {
  // groupOrder: finish all files of one project before the next one starts. A worker restarts when its next
  // file is from another project, and then has to load React and everything else again.
  projects: [
    project({
      name: 'jsdom',
      environment: 'jsdom',
      include: ['**/__tests__/**/*.{test,spec}.?(c|m)[jt]s?(x)'],
      exclude: [
        ...configDefaults.exclude,
        '.claude/**',
        '**/__tests__/**/*.integration.test.*',
        '**/__tests__/**/*.node.test.*',
      ],
      setupFiles: setupFiles('unit'),
      sequence: { groupOrder: 1 },
    }),
    project({
      name: 'node',
      environment: 'node',
      include: ['**/__tests__/**/*.node.test.?(c|m)[jt]s?(x)'],
      exclude: [...configDefaults.exclude, '.claude/**'],
      setupFiles: setupFiles('unit'),
      sequence: { groupOrder: 2 },
    }),
    project(
      {
        name: 'integration',
        environment: './src/tests/vitest/integrationEnvironment.ts',
        include: ['**/__tests__/**/*.integration.test.?(c|m)[jt]s?(x)'],
        exclude: [...configDefaults.exclude, '.claude/**'],
        setupFiles: setupFiles('integration'),
        sequence: { groupOrder: 3 },
      },
      [lazyPagesPlugin()]
    ),
  ],
  globals: true,
  retry: 1,
  silent: 'passed-only',
  // The CI pod gets only a share of its machine, but Vitest sees all CPU cores there and would start dozens of
  // workers.
  maxWorkers: isCI ? 3 : '50%',
  // Memory limit per worker, so that 3 workers fit into the 3 GB of the CI pod. A pod that needs more is
  // killed (exit code 137).
  execArgv: isCI ? ['--max-old-space-size=576'] : [],
  fsModuleCache: true,
  fakeTimers: {
    // What vi.useFakeTimers() replaces. The Vitest default also has requestAnimationFrame and performance,
    // which some tests replace themselves.
    toFake: [
      'setTimeout',
      'clearTimeout',
      'setInterval',
      'clearInterval',
      'setImmediate',
      'clearImmediate',
      'Date',
    ],
  },
  coverage: {
    provider: 'v8',
    processingConcurrency: 2,
    reporter: ['text-summary', 'lcovonly', 'html'],
    // Also report the files that no test imports.
    include: ['src/**/*.{ts,tsx}'],
    exclude: [
      'src/tests/**',
      '**/*.d.ts',
      '**/__tests__/**',
      '**/assets/**',
      '**/*config.ts',
      '**/*.cjs',
      '**/main.ts',
      '**/api.ts',
    ],
  },
  sequence: {
    // Start all afterEach hooks of a level at the same time. The cleanup in the setup files relies on it.
    hooks: 'parallel',
    // Load the setup files one after another: resetBetweenFiles.ts clears all loaded modules, so it must
    // finish before the next one loads.
    setupFiles: 'list',
    // Random file order, so that a file that needs something from the file before it fails early.
    shuffle: { files: true },
  },
}

export default defineConfig((env) =>
  mergeConfig(sharedConfig(env), {
    resolve: { alias: { 'virtual:__federation__': federationStub } },
    test: testConfig,
  })
)
