# CodeMie UI

[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Website](https://img.shields.io/badge/website-codemie.ai-informational)](https://codemie.ai)
[![Docs](https://img.shields.io/badge/docs-docs.codemie.ai-informational)](https://docs.codemie.ai)

**The web interface for CodeMie — Platform for AI-Native Delivery, Modernization, and Business.**

Built with React and TypeScript, teams interact with AI assistants, design multi-agent workflows, manage integrations, configure knowledge bases, and monitor platform activity. Connects to the `codemie` backend via REST API.

🌐 **Website:** [codemie.ai](https://codemie.ai)
📖 **Documentation:** [docs.codemie.ai](https://docs.codemie.ai)
🖥️ **CLI tool:** [codemie-code](https://github.com/codemie-ai/codemie-code)

## Table of Contents

- [Quick Start](#quick-start)
- [What the Platform Enables](#what-the-platform-enables)
- [Technology Stack](#technology-stack)
- [Project Setup](#project-setup)
- [Development Commands](#development-commands)
- [Testing](#testing)
- [Code Quality](#code-quality)
- [AI Code Review](#ai-code-review)
- [Docker Support](#docker-support)
- [Keycloak Theme Development](#keycloak-theme-development)
- [Project Structure](#project-structure)
- [Contributing](#contributing)
- [License](#license)

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment — set VITE_API_URL to your backend
cp .env .env.local

# 3. Start development server
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## What the Platform Enables

- **AI-Native SDLC & Delivery** — AI agents covering every phase: discovery, architecture, development, testing, and deployment.
- **AI Migration & Modernization** — Legacy system and mainframe modernization powered by AI-driven code analysis and transformation.
- **AI for Business & Operations** — AI assistants for finance, HR, sales, support, and other business functions.
- Project-less New Chat uses the user's accessible model catalog in both model selectors; project-scoped chats retain their project model restrictions.

## Technology Stack

| Tool | Version | Purpose |
|------|---------|---------|
| [React](https://react.dev/) | 18.3.x | UI framework |
| [TypeScript](https://www.typescriptlang.org/) | 5.4.x | Type safety |
| [Vite](https://vitejs.dev/) | 5.x | Build tool |
| [Tailwind CSS](https://tailwindcss.com/) | 3.4.x | Styling |
| [PrimeReact](https://primereact.org/) | 10.9.x | UI components |
| [Valtio](https://github.com/pmndrs/valtio) | 2.1.x | State management |
| [React Hook Form](https://react-hook-form.com/) + [Yup](https://github.com/jquense/yup) | 7.x | Form handling |
| [Vitest](https://vitest.dev/) + [React Testing Library](https://testing-library.com/react) | — | Testing |
| [React Router](https://reactrouter.com/) | 6.x | Routing |

## Project Setup

### Prerequisites

- Node.js >= 18.0.0
- npm >= 9.0.0

### Installation

```bash
git clone <repository-url>
cd codemie-ui
npm install
```

Create a `.env` file in the root directory:

```env
VITE_API_URL=http://localhost:8080
VITE_SUFFIX=/app
```

### Environment Variables

| Variable | Default | Description |
|---|---|---|
| `VITE_API_URL` | _(required)_ | Backend API base URL |
| `VITE_SUFFIX` | `''` | URL path prefix for the app |

### Image Allow-List

Controls which external image domains are rendered in LLM/assistant markdown output. Images from domains not on the list are replaced with a "blocked" badge and no `<img>` element is created, preventing data exfiltration via image requests to attacker-controlled servers.

This is **backend customer configuration**, not a UI environment variable — it is served by `GET /v1/config` under the `allowedImageDomains` id and configured per deployment in the backend's `config/customer/customer-config.yaml`:

```yaml
- id: "allowedImageDomains"
  settings:
    enabled: true
    value: "cdn.example.com,.trusted.org"
```

- **Format:** Comma-separated list of hostnames. A leading dot (`.example.com`) allows the apex domain and all its subdomains. Each entry must have at least two labels (e.g. `example.com`, not `com`).
- **Default (empty):** All external images are blocked. Same-origin and backend-origin images are always allowed regardless of this setting.
- **Scope:** The allow-list also applies to the HTML produced by "Copy message", so a message pasted into an email client loads no blocked image either.

## Development Commands

```bash
npm run dev          # Start development server (port 5173)
npm run build        # Production build
npm run build:prod   # Production build (explicit)
npm run preview      # Preview production build locally
```

## Testing

```bash
npm test                     # Run all tests (jsdom, node, integration)
npm run test:unit            # jsdom + node projects
npm run test:integration     # Integration project only
npm test -- --watch          # Watch mode
npm run test:coverage        # jsdom + node with coverage, then integration without coverage
npm run sonar-local          # Run shared local SonarQube check
```

### Test workers and timeouts

- **In CI, 3 workers run at a time**, each with a memory limit of 576 MB (`isCI` in `vitest.config.ts`).
  Vitest sizes its pool from the host's cores, so without the cap it starts dozens of jsdom workers that
  starve each other. The memory limit keeps the run within the 3 GB of the pod. The config recognises CI
  by `CI` or `KUBERNETES_SERVICE_HOST`, because the pipeline doesn't set `CI`.
- **Locally, half of the CPU cores are used** and there is no memory limit. Override the number per run:
  `npx vitest run --maxWorkers=4`. To run with the CI limits, set `CI=true`.
- **`test:coverage` collects coverage from the `jsdom` and `node` projects only.** Integration
  tests run in a separate pass without instrumentation, which is ~3× faster.
- **Workers are reused across test files** (`isolate: false`), so tests must not leave state
  behind — see `.ai-run/guides/testing/testing-patterns.md` § Shared Workers.
- **Compiled modules are cached** in `node_modules/.vitest-cache` (`fsModuleCache`). Clear it with
  `npx vitest --clearCache` if results look stale.
- **Test timeout is 30 s**, and so is the hook timeout
  (`TEST_TIMEOUT_MS` in `vitest.config.ts`), to absorb
  coverage overhead in CI. A test that times out only in CI is not a code bug — see
  `.ai-run/guides/testing/testing-patterns.md` § Tests Failing in CI but Passing Locally.

### Sanity UI suite (CodeMie test harness)

Requires `~/.codemie/test-harness.json` and a running backend. Start `npm run dev`
first — no build is needed: the dev server runs in Vite's full bundle mode
(`experimental.bundledDev` in `vite.config.ts`), so the suite runs about as fast and
as stable against it as against a production build.

```bash
npm run test-harness   # Against whatever serves port 5173 (local or Docker dev server)
```

## Code Quality

```bash
npm run lint        # Check with Biome
npm run lint:fix    # Auto-fix issues
npm run format      # Format with Prettier
```

## Local SonarQube Scan

Use this when you want a local pre-CI SonarQube check against the same remote project that SonarLint connected mode uses:

```bash
npm run sonar-local
```

This command:
- Reads the SonarQube server URL and project key from `.sonarlint/connectedMode.json`
- Reads the current git branch and sends it as `sonar.branch.name`
- Generates coverage by running `npm run test:coverage`
- Runs `sonar-scanner` and waits for the quality gate result
- If the Sonar scan fails, prints the branch quality-gate summary, blocking hotspots, bugs/vulnerabilities, and the unresolved issue list in the same run

Requirements:
- `SONAR_TOKEN` must be set in your environment
- `node` and `npm` must be available on your `PATH`
- Install the scanner with `npm install -D @sonar/scan`
- The repository must be on a named git branch, or `SONAR_BRANCH_NAME` must be set explicitly

Behavior:
- If `SONAR_TOKEN` is missing, the command prints a clear skip message and exits successfully
- If the configured SonarQube server is unreachable, the command prints a clear skip message and exits successfully
- Test failures, invalid Sonar credentials, and Sonar quality gate failures still fail the command after printing Sonar details

This same command is also executed by the Husky pre-push hook, but only when `CODEMIE_PREPUSH_ENABLED` is `true`, `1` or `on` (case-insensitive; set it in your shell or in `.env.local`). It is off by default: the hook then prints a single skip line and lets the push through. The Husky pre-commit hook runs the staged-file checks, lists the staged functions above cognitive complexity 15 (information only, never blocks), and runs the license-header and secrets checks.

## AI Code Review

AI-assisted code review powered by Claude Code. Scans for CRITICAL and MAJOR issues, auto-fixes them, commits, pushes, and approves (or creates) the GitLab MR — fully automated.

### How to run

```
/code-reviewer
@code-reviewer
```

Or say: **"do code review"**, **"review my changes"**

Use `--interactive` for manual control over each step:

```
/code-reviewer --interactive
@code-reviewer --interactive
```

In interactive mode Claude will ask questions one at a time:
- Review depth (Quick scan or Deep review)
- Jira ticket number (`EPMCDME-XXXXX`)
- Goal source (fetch from Jira or enter manually)
- Base branch (default: `main`)

After reviewing, it will present findings and wait for your decision on each fix before applying anything.

### What it does

```
1. Reads ticket from branch name → fetches goal from Jira
2. Finds all changed files vs main
3. Scans for CRITICAL and MAJOR issues (Tailwind, Popup, API patterns, types, security)
4. Saves findings to .codemie/reviews/<TICKET>/review.md  (never committed)
5. Auto-applies all fixes
6. Creates a commit with a review marker
7. Pushes the branch
8. Approves the existing MR — or creates a new one if none exists
```

### Prerequisites: git + glab setup

Both `git` and `glab` (GitLab CLI) must be configured with a personal access token before the reviewer can push and approve MRs.

#### 1. Generate a GitLab Personal Access Token

1. Go to your GitLab profile: **User Settings → Access Tokens** (or visit `https://<your-gitlab>/profile/personal_access_tokens`)
2. Click **Add new token**
3. Set a name (e.g. `codemie-cli`), expiry date, and select scopes: `api`, `read_repository`, `write_repository`
4. Click **Create personal access token** and copy the value — it is shown only once

#### 2. Configure git

```bash
git config --global user.name "Your Name"
git config --global user.email "your@email.com"
git config --global credential.helper store
git remote set-url origin https://oauth2:<YOUR_TOKEN>@<your-gitlab-host>/<namespace>/codemie-ui.git
```

Replace `Your Name` and `your@email.com` with your actual name and GitLab email, `<YOUR_TOKEN>` with the token from step 1, and `<your-gitlab-host>/<namespace>` with your actual GitLab host and group path.

#### 3. Configure glab

```bash
glab auth login --hostname <your-gitlab-host> --token <YOUR_TOKEN>
```

Verify it works:

```bash
glab auth status
```

Once both are configured, `/code-reviewer` will push and approve MRs without any extra prompts.

---

## Docker Support

```bash
docker-compose up --build
```

### Multistage Build

Building `Dockerfile` or `multistage.Dockerfile` requires Docker Hub authentication to `dhi.io`:

```bash
docker login dhi.io
docker build . -t codemie-ui:0.12.0 -f multistage.Dockerfile
```

## Keycloak Theme Development

Building or running the Keycloak theme locally requires **Java 17+** and **Maven 3.8+**.

> Not required for regular development (`npm run dev`) or production builds (`npm run build`).

**macOS:**
```bash
brew install openjdk maven
```

**Linux (Debian/Ubuntu):**
```bash
sudo apt install default-jdk maven
```

### Local Keycloak with SSO (Azure Entra ID)

The local Keycloak instance uses `.keycloakify/realm-kc-26.template.json` with `${KC_ENTRA_*}` placeholders. The `start:keycloak` script sources `.env`, replaces the placeholders, and generates `.keycloakify/realm-kc-26.json` before starting Keycloak.

Add to your `.env`:

```env
KC_ENTRA_TENANT_ID=your-tenant-id
KC_ENTRA_CLIENT_ID=your-client-id
KC_ENTRA_CLIENT_SECRET=your-client-secret
```

To get Azure Entra ID credentials: go to [Azure Portal](https://portal.azure.com/) → Microsoft Entra ID → App registrations → New registration. Copy the Application (client) ID, Directory (tenant) ID, and create a client secret under Certificates & secrets.

```bash
source .env && npm run start:keycloak
```

### Keycloak Theme Branding

The login theme reads its brand from the `brand.*` keys in `theme.properties` of a child theme. The child theme sets `parent=codemie-base`. The keys are in the CONTRACT section of the white-label spec.

The theme has three brand states:

- `branded`: `brand.version` is `1` and all required keys are valid. The login page shows the product name, the logo and the brand CSS.
- `incomplete`: some `brand.*` keys exist, but a required key is missing or invalid. The theme shows the neutral default and writes the missing keys to the browser console.
- `unbranded`: no `brand.*` key exists. The theme shows the neutral default.

The neutral default has the heading "Welcome", no logo, no gradients, and the realm display name (or "Sign in") as page title. It never shows a vendor name.

Stand check before you merge a change to this contract:

1. Install a child theme on the local Keycloak and set it as the realm login theme and email theme.
2. Open the login page. Make sure the child `theme.properties` values reach `kcContext.properties` (the page shows the product name).
3. Send one real email (for example, a password reset). Make sure the email layout shows the brand.

## Project Structure

```
src/
├── components/       # Reusable React components
├── pages/           # Application pages (route components)
├── hooks/           # Custom React hooks
├── store/           # Valtio state management
├── utils/           # Utility functions
├── types/           # TypeScript type definitions
├── constants/       # Application constants
├── assets/          # Static assets (images, fonts, icons)
├── styles/          # Global styles
├── App.tsx          # Root component
├── main.tsx         # Application entry point
└── router.tsx       # React Router configuration
```

## Contributing

Contributions are welcome! Please read our [Contributing Guide](CONTRIBUTING.md) and [Code of Conduct](CODE_OF_CONDUCT.md) before submitting a pull request.

We use **trunk-based development** — all pull requests go directly to `main`.

**Branch naming:** `EPMCDME-XX` or `EPMCDME-XX-short-description` — use `<type>/short-description` if no ticket is available (e.g. `fix/login-redirect`)

**Commit format:** `EPMCDME-XX: Capital sentence` (enforced by CI)

## License

CodeMie UI is licensed under the [Apache License 2.0](LICENSE).
