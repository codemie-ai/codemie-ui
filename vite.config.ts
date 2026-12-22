import { fileURLToPath, URL } from 'node:url'

import {
  type ConfigEnv,
  defineConfig,
  loadEnv,
  mergeConfig,
  type UserConfig,
  withFilter,
} from 'vite'
import react from '@vitejs/plugin-react'
import { prismjsPlugin } from 'vite-plugin-prismjs'
import svgr from 'vite-plugin-svgr'
import federation from '@originjs/vite-plugin-federation'
import { keycloakify } from 'keycloakify/vite-plugin'
import browserslistToEsbuild from 'browserslist-to-esbuild'

import path from 'path'

const isKeycloak = process.env.VITE_ENTRY === 'keycloakify'

/** Everything except the plugins that only the dev server and builds need. */
export const sharedConfig = ({ mode }: ConfigEnv): UserConfig => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      react({ include: /\.(jsx|tsx)$/ }),
      svgr(),
      // Only for files that use Prism: without the filter this plugin parses and prints every file again.
      withFilter(prismjsPlugin({ languages: 'all' }), {
        transform: { code: /prismjs/ },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '~bootstrap-icons': path.resolve(import.meta.dirname, 'node_modules/bootstrap-icons'),
        '~fonts': path.resolve(import.meta.dirname, 'src/assets/fonts/'),
        '~images': path.resolve(import.meta.dirname, 'src/assets/images/'),
      },
    },
    base: env.VITE_SUFFIX || '/',
    experimental: {
      // The federation plugin doesn't support bundled dev, the app would stay blank
      bundledDev: false,
    },
    build: {
      // Vite doesn't read "browserslist" from package.json itself
      target: browserslistToEsbuild(),
      rolldownOptions: {
        input: isKeycloak ? 'index-keycloak.html' : 'index.html',
      },
    },
    server: {
      host: true,
      proxy: {
        '/api': {
          target: env.VITE_DEV_PROXY_TARGET || 'http://localhost:8080',
          changeOrigin: true,
          rewrite: (p) => p.replace(/^\/api/, ''),
        },
      },
      watch: {
        ignored: ['**/__tests__/**/*.{test,spec}.?(c|m)[jt]s?(x)', '**/coverage/**'],
      },
    },
  }
}

export default defineConfig((env) =>
  mergeConfig(
    sharedConfig(env),
    defineConfig({
      plugins: [
        // keycloakify always reads dist/index.html
        isKeycloak && {
          name: 'rename-keycloak-html',
          enforce: 'post',
          generateBundle(_options: unknown, bundle: Record<string, { fileName: string }>) {
            const entry = bundle['index-keycloak.html']
            if (entry) entry.fileName = 'index.html'
          },
        },
        federation({
          name: 'codemie-ui-host',
          remotes: {
            // Must equal an application slug that the backend returns
            'angular-upgrade-app': '',
          },
        }),
        keycloakify({
          // 'codemie' must match VENDOR_DEFAULT_THEME_NAME, 'codemie-base' is the parent of customer themes
          themeName: ['codemie', 'codemie-base'],
          themeVersion: '1.0.0',
          accountThemeImplementation: 'none',
          keycloakVersionTargets: {
            '22-to-25': false,
            'all-other-versions': 'keycloak-theme-codemie.jar',
          },
          environmentVariables: [
            { name: 'KC_ENTRA_TENANT_ID', default: '' },
            { name: 'KC_ENTRA_CLIENT_ID', default: '' },
            { name: 'KC_ENTRA_CLIENT_SECRET', default: '' },
          ],
          startKeycloakOptions: {
            port: 8888,
          },
        }),
      ],
    })
  )
)
