# Hosted app .html 404 Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Direct load or reload of a hosted-app page address ending in `.html` reaches the SPA viewer instead of an nginx 404.

**Architecture:** The regex location `~* \.(html)$` outranks `location /` and serves from disk only. Add `try_files $uri /index.html;` to that block. A missing `*.html` then redirects internally to `/index.html`, which re-matches the same regex location. There the file exists, so `$uri` is served and no loop occurs. `add_header Cache-Control "no-store"` still applies to the fallback response. `/50x.html` is an exact-match location and is unaffected.

**Tech Stack:** nginx config, Helm ConfigMap template.

Commit per task using the repository's existing convention (ticket key EPMCDME-20182 on the commit).

## Acceptance criteria

- A hosted-app `.html` page address opened directly or reloaded serves the SPA shell (HTTP 200), so the viewer opens on that page.
- `missing.html` and no-access addresses are answered by the SPA, not an nginx 404.
- The `.html` rule keeps `Cache-Control: no-store`, including on the fallback response.
- Helm-rendered config behaves identically to `nginx.conf`.

## Out of scope

- The xfail tests AC-2/7/9/10/8 (TC-003/005/006/009) live outside this repo. Removing their xfail marks happens there.
- `nginx.local-test.conf` has no `.html` rule and is unchanged.
- The `HostedApplicationViewer.tsx:209` `/view/index.html` note.
- No new automated test, because nothing in the repo tests nginx config and AGENTS.md says not to write tests unasked.
- Changing `nginx.conf` is an AGENTS.md "ask first" item. The request for this task is that approval.

### Task 1: Add SPA fallback to the .html rule in both configs

Test-first: no — nginx config has no automated test harness in this repo. Verify manually in the last step.

**Files:**
- Modify: `nginx.conf:34-37`
- Modify: `deploy-templates/templates/configmap.yaml:51-54`

- [ ] **Step 1:** In both files, inside `location ~* \.(html)$`, add `try_files $uri /index.html;` between `root` and `add_header`, matching the file's indentation. Change nothing else. Do not touch `/50x.html` or the `location /` blocks.
- [ ] **Step 2 (best effort):** If nginx or docker is available, run `nginx -t` on `nginx.conf`. Serve a `dist/` with `index.html` and request `/apps/x/view/missing.html` and `/index.html`. Expect 200 with the `index.html` body and `Cache-Control: no-store` on both. If neither tool is available, state that in the handoff and rely on the reasoning above.

## Negative-constraint pass

- negative-constraints: "do not write tests", "keep change minimal", "no-store must be kept", "do not change nginx.local-test.conf", and "no HostedApplicationViewer change". Task 1 honors each: it edits two config blocks only, adds no tests, and keeps `add_header`.
