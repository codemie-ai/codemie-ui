# Technical Research

**Task**: hosted-apps nginx html spa-fallback (EPMCDME-20182)
**Generated**: 2026-12-28
**Research path**: filesystem

---

## 1. Original Context

Jira EPMCDME-20182 "Hosted apps: direct load of a page address ending in .html returns nginx 404". Opening a hosted app page address ending in .html directly (new tab/reload) shows a white nginx 404 instead of the SPA viewer. Cause: codemie-ui/nginx.conf lines ~34-37, the `location ~* \.(html)$` rule has no fallback to the SPA and takes precedence over the general rule at lines ~10-14. Suggested fix: add `try_files $uri /index.html` to the .html rule (keeping no-store caching), or exclude /apps/ paths from it. Acceptance criteria: (1) hosted app page address ending in .html, opened in new tab or reloaded, opens the viewer on that page; (2) same for missing.html and for a user without access is handled by the SPA, not nginx 404; (3) no-store caching behavior of the .html rule is kept; (4) AC-2, AC-7 (TC-003), AC-9 (TC-005), AC-10 (TC-006), AC-8 (TC-009) pass and their xfail marks are removed (find these tests/xfail marks in the repo if they exist; may be in another repo). Separate note (not in scope): after "home" link the start page shows /view/index.html instead of /view (HostedApplicationViewer.tsx:209), "possibly intended". Affected: hosted app page addresses (EPMCDME-18539). Note: AGENTS.md says changing nginx.conf requires asking first and no gate validates it.

---

## 2. Codebase Findings

### Existing Implementations

Purpose A: a hosted-app page address ending in `.html` (e.g. `/apps/<id>/view/index.html`) must reach the SPA viewer on direct load.
- `nginx.conf:10-14` `location /` with `try_files $uri $uri/ /index.html` — the SPA fallback for every path. Used by the shipped image (`Dockerfile:24`, `multistage.Dockerfile:40`).
- `nginx.conf:34-37` `location ~* \.(html)$` — root + `add_header Cache-Control "no-store"`, no `try_files`. A regex location outranks the prefix `/`, so any `*.html` URI is served from disk only; absent file gives nginx 404. This is the only mechanism that makes `.html` paths skip the SPA fallback. It also gives `index.html` (and the app shell) no-store caching.
- `nginx.conf:45-48` `error_page 500 502 503 504 /50x.html` + `location = /50x.html` — an exact-match location, so it is unaffected by the regex rule (exact match wins). Internal redirect target, depends on `/50x.html` existing in the web root.
- `deploy-templates/templates/configmap.yaml:27-83` — a second, duplicated nginx config rendered by Helm when `nginxConfig.enabled`; carries the identical `location /` (line 39-43) and `location ~* \.(html)$` (line 51-54) rules with the same defect. When enabled it supplies `default.conf` for the deployment instead of the image's file.
- `nginx.local-test.conf:41-43` — UI-test mode config (Dockerfile.test:56): only `location /` with `try_files`, no `.html` rule, so `.html` addresses already fall back to the SPA there. It differs from production on this point (a test run against it cannot reproduce the 404).
- SPA side: `src/router.tsx:601-606` route `/apps/:id/view/*` and `614-615` `/apps/:id/preview/:versionId/*` both render `HostedApplicationViewer`; the page after `view/` is read from the address (`hostedPageFromAddress`, `src/utils/hostedApplicationWindows.ts:195`). `hostedViewerRoute` (`:167-184`) writes the address as `route + path` (including `index.html`), unless a dot-segment/`#/`/viewer param forces `?path=` form. So a `.html` page address is a normal route the SPA already handles; only nginx intercepts it.
- Out-of-scope note: `HostedApplicationViewer.tsx:209` `const at = reported === startPath.current ? null : reported` then `history.replaceState(... hostedViewerAddress(route, at))` (`:211`); the start page is learned from the first report (`:203-208`), stored per tab (`readStartPage`/`rememberStartPage`). Consumers of `startPath`: `:181`, `:204-209`.

Other touched code: none beyond the above.

### Decisions Already in the Code
- `.html` is no-store at `nginx.conf:34-37`, none found recorded reason (inferred: the SPA shell must not be cached). `/config.js` (`:17-20`) uses the same header; `brand.css` and `/brand/` use `no-cache` (`:24-32`, comment gives reason).
- Location precedence: regex `~*` location beats prefix `/`; this is the mechanism behind the 404. `add_header` is per-location, so the `/` location sends no `Cache-Control`.
- Hosted app address convention: app page follows route (`router.tsx:603`), with `?path=` as legacy/fallback form (`hostedApplicationWindows.ts:167-184`).
- Two copies of the nginx config (file and Helm template) are maintained by hand; no generation link found.
- AGENTS.md "Ask first": changing `nginx.conf`; `.ai-run/guides/security/README.md:67` and `security/images.md:105`: nothing in the working tree validates it, rebuild and exercise the served app.

### Task Statements Checked Against the Code
- "nginx.conf lines ~34-37 `.html` rule has no fallback and takes precedence over lines ~10-14": holds (`nginx.conf:34-37`, `:10-14`).
- "add `try_files $uri /index.html` to the .html rule (keeping no-store)": the rule has `root` at `:35`; `try_files` would sit in the same block. Keeps the `.html` location in place; consumers: `/index.html` served via this rule (no-store), `/50x.html` (exact location, separate). Unverified in practice: no nginx run in reach to confirm `add_header` is emitted on the fallback (nginx applies location `add_header` after an internal redirect to the same location; the target `/index.html` re-matches the same regex location, so the header applies) .
- "or exclude /apps/ paths from it": would leave the rule for non-`/apps/` `.html` paths unchanged (still 404 on missing); the `/` rule's `add_header`-less response for `/apps/...html` would not carry no-store.
- "AGENTS.md says changing nginx.conf requires asking first, no gate validates it": holds (AGENTS.md Boundaries; `security/README.md:67`).
- "Affects only nginx.conf": contradicted in part — the identical rule exists in `deploy-templates/templates/configmap.yaml:51-54`.
- "AC-2, TC-003, TC-005, TC-006, TC-009 and their xfail marks": unverified. Searched `src/` for `xfail` and `EPMCDME-18539` (no hits) and the repo-level docs for TC-ids (hits only in unrelated task docs). The tests are likely in another repository (xfail is not a vitest term).
- "start page shows /view/index.html instead of /view (`HostedApplicationViewer.tsx:209`)": holds for the code path as read: `at` is null only when the reported path equals the learned `startPath`; a launch with an explicit page (`launchAt.path` non-null at `:175`) never learns the start page (`:204`), so the address keeps the page. Not in scope.

### Consumers of Changed Contracts
Contract: response of nginx for any URI ending `.html`.
- Browser loads of `/apps/<id>/view/<page>.html` and `/preview/<versionId>/<page>.html`, produced by `hostedViewerAddress` (`hostedApplicationWindows.ts:187`) via `history.replaceState` (`HostedApplicationViewer.tsx:211`) and the share/open-window code in the same util.
- `/50x.html` error page (`nginx.conf:45-48`): exact location; not routed through the regex rule.
- Hosted app content itself is not served by nginx here (iframe content comes from the backend via the `/api` path, ingress-terminated; `nginx.local-test.conf:19-21`). Searched `src` for other `.html` literals: only tests/UI copy mention `index.html`.
- Any real file `*.html` in `dist/` (e.g. `/index.html`, `/50x.html` if shipped): still found by `$uri` first.
- Helm ConfigMap copy (`configmap.yaml:51-54`): same contract in clusters using `nginxConfig.enabled`.

### Architecture and Layers Affected
Infrastructure/web-server layer (nginx config, Helm template). SPA router and viewer need no change for the main issue.

### Integration Points
Dockerfile / multistage.Dockerfile copy `nginx.conf` into `/etc/nginx/conf.d/default.conf`; Helm ConfigMap may override it; ingress routes `/api` elsewhere.

### Patterns and Conventions
Per-location `root` and `add_header Cache-Control`; comments above locations. Config headers and `server_tokens` guidance: `.ai-run/guides/development/security-patterns.md:162-169`.

---

## 3. Documentation Findings

### Guides and Architecture Docs
`.ai-run/guides/security/README.md:67` and `security/images.md:105` on nginx.conf (unvalidated, rebuild and exercise). `security-patterns.md:162-169` on headers. No guide covers SPA fallback or hosted-app addresses.

### Architectural Decisions
None found for the `.html` rule.

### Derived Conventions
Config changes mirrored in the Helm template by hand (identical blocks).

---

## 4. Testing Landscape

### Existing Coverage
- `src/pages/applications/hosted/__tests__/HostedApplicationViewer.test.tsx:515-568` posts `path: '/index.html'` location messages (SPA-side address following).
- No test reads `nginx.conf`, `nginx.local-test.conf` or the Helm template (searched `src` for `nginx`: node tests exist for other config such as `brandShell.node.test.ts` reading `index.html`, a possible pattern for a config-text test).

### Testing Framework and Patterns
Vitest, `*.node.test.ts` for file-reading tests, jsdom for components (`vitest.config.ts` projects).

### Coverage Gaps
nginx routing behavior has no automated test in this repo; the xfail tests named by the ticket were not found here (likely another repo, an e2e suite).

---

## 5. Configuration and Environment

### Environment Variables
None related.

### Configuration Files
`nginx.conf` (shipped), `deploy-templates/templates/configmap.yaml` (Helm override, `nginxConfig.enabled`, `nginxConfig.ipv6`), `nginx.local-test.conf` (uitest, port 5173).

### Feature Flags and Deployment Concerns
`nginxConfig.enabled` Helm value decides which config is live. Base images: `Dockerfile` nginx 1.30, `multistage.Dockerfile` nginx 1.28 (`security/images.md:58`).

---

## 6. Risk Indicators

- Defect is duplicated in `deploy-templates/templates/configmap.yaml:51-54`; the task names only `nginx.conf`. Statement kept in place: task says the fix lives in nginx.conf (see Task Statements).
- No validation gate for nginx.conf (`security/README.md:67`); AGENTS.md requires asking first.
- `nginx.local-test.conf` has no `.html` rule, so UI-test mode cannot reproduce the 404 nor verify the fix.
- Speculative: a `try_files ... /index.html` in a location whose regex also matches `/index.html` may loop or re-enter that location; needs a run against a real nginx.
- Speculative: missing real `.html` files under any path (not only `/apps/`) would stop returning 404 if the rule is changed globally.
- Tests/xfail marks named in AC-4 not found in this repo; scope of that criterion unresolved.

---

## 7. Summary for Complexity Assessment

The change surface is infrastructure only: the `location ~* \.(html)$` block in `nginx.conf:34-37`, with an identical copy in the Helm ConfigMap (`configmap.yaml:51-54`). The SPA already routes `/apps/:id/view/*` and `/preview/...` to `HostedApplicationViewer` and writes `.html` page addresses itself; only nginx intercepts them because a regex location beats `location /`.

No novel patterns. The test posture is thin: no automated check covers nginx config in this repo and no gate validates it; the local-test nginx config lacks the `.html` rule, so it cannot reproduce the bug. The xfail tests in the acceptance criteria were not found here. Main risks: the duplicate Helm copy, nginx re-match behavior of the fallback inside the same regex location, and AGENTS.md's ask-first rule for nginx.conf.

---

## 8. External References

None named by the task as paths. The test ids (AC-2, TC-003, TC-005, TC-006, TC-009) and EPMCDME-18539 refer to something not located in this repository (searched `src/` and repo docs).
