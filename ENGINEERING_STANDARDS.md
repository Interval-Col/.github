# 🏗️ Engineering Standards — Interval-Col

This document defines the official engineering standards for all primary projects under the Interval-Col GitHub organization, especially as adopted by and standardized in [biuman-reports](https://github.com/Interval-Col/biuman-reports), [lab-qc](https://github.com/Interval-Col/lab-qc), and [finance-lch](https://github.com/Interval-Col/finance-lch) (a primary adopter).

> **Companion guide (recommendation, not enforced):** [Agent Chat Hygiene](AGENT-CHAT-HYGIENE.md) · [español](AGENT-CHAT-HYGIENE.es.md) — keeping Claude Code sessions cheap and durable: one chat per task, save durable knowledge to the repo/memory, and when to `/compact` / `/clear` / delete.

---

## 🚀 Stack & Architecture

### **Backend (Python)**
- FastAPI
- Pydantic v2
- SQLAlchemy
- pytest for testing
- Directory structure:
  ```
  backend/
    app/
      core/
      features/
      main.py
      ...
    tests/
    scripts/
    Dockerfile
    pyproject.toml (preferred) or requirements.txt
  ```
- Pin Python version ≥ 3.11
- `.env.example` with all required config variables
- Apps on the shared `nucleus_db` cluster follow the **[DB tenant contract](db-tenant-contract.md)** (RFC 0015): migrate-as-deploy-step, no startup DDL, TLS `verify-full`, URL-encoded DSN, `/health` + `/ready` — machine-checked by the reusable `db-tenant-check` workflow.
- Apps with a self-serve roles/capabilities module follow the **[auth contract](auth-contract.md)** (RFC 0016): local authz (IAM = identity only), the `require_capability` gate, the seven `/auth/admin/*` endpoints, deploy-step seeding (never on startup), a runtime role registry, and FE↔BE capability sync — machine-checked by the reusable `auth-contract-check` workflow.

### **Frontend (Nuxt 4, Vue 3, TypeScript)**
- Nuxt 4 as framework. **The rendering mode depends on who the app is for:**
  - **Internal Pháros apps** (staff-only, behind the SSO, no SEO surface) **render
    client-side as a whole** — a SPA:

    ```ts
    routeRules: { '/**': { ssr: false } }
    ```

    Their pages are auth-gated and load their data client-side, so SSR would only
    render an empty skeleton, add hydration risk, and leave nothing to show while
    the session resolves. A SPA can: it **adopts the registry's loading splash**
    (`brands/pharos_brand/registry/app/spa-loading-template.html`, synced with
    `sync-pharos-registry.sh --add spa-loading-template.html`), which Nuxt paints
    before any JS loads and removes on mount. Nuxt only uses that template when
    the app is client-rendered — under SSR it is silently ignored.
    Reference implementation: `finance-lch/frontend/nuxt.config.ts`.
  - **Public and patient-facing surfaces** (`public-web`, RFC 0014) keep **SSR by
    default**. Opt a single route out with `routeRules`:

    ```ts
    routeRules: { '/etiquetas': { ssr: false } }
    ```

  ⚠️ **`definePageMeta({ ssr: false })` does nothing in Nuxt 4** — `ssr` is not
  a `definePageMeta` key. A page "opted out" that way still renders on the
  server. `routeRules` is the Nuxt-native mechanism, per route or for `/**`.

  Either way, shared code stays SSR-safe (`import.meta.client` /
  `import.meta.server`, never `typeof window`): a SPA's server still runs Nitro.
- Vue 3, Vite, Pinia, Tailwind v4, TypeScript
- Pin Node version in `package.json` and/or `.nvmrc`
- **Dependencies declare a version range, never a dist-tag.** `"vue": "^3.5.35"`, not
  `"vue": "latest"` (nor `next`, `*` or `x`). A dist-tag is not a version: the lockfile
  holds it only until someone runs `pnpm add` or the lockfile is rewritten, and then the
  package manager resolves «the newest one today», a new **major** included, with nobody
  having asked for it. The Nuxt starter template ships `"vue": "latest"` and
  `"vue-router": "latest"`, so every app born from it inherits the trap.
  - To fix it, write `^<the version the lockfile already installs>` and update the
    lockfile's `specifier` to match. Nothing installed changes.
  - CI installs with `pnpm install --frozen-lockfile`, so a `package.json` and a lockfile
    that disagree fail the build instead of installing something else.
  - Upgrading is a deliberate PR («sube Vue a …»), never a side effect of adding another
    package.
  - Measured by the reusable `npm-version-tags-check` (`scripts/npm_version_tags_check.py`).
    It runs in warning mode until **2026-11-30**; from that date each caller passes
    `enforce: true` and it becomes a required check. `peerDependencies` are exempt, because
    a library may accept `*`.
- **A deployable web app is Nuxt, and loads nothing from a third party at runtime.** A
  hand-written HTML page served as the app is not the standard, however small: it skips the
  registry tokens, the shared components and the build that pins every dependency. Scripts,
  stylesheets and fonts come from the app's own origin (bundled by the build or served by its
  own backend), never from a CDN URL that no lockfile pins and no review sees.
  - Measured by the reusable `web-app-conformance` (`scripts/web_app_conformance.py`): a
    tracked `nuxt.config.*` exists in a folder named `frontend`, each `app/main.py` sits under a
    folder named `backend` (at the root or nested in a monorepo), and no `.html`, `.vue` or
    `nuxt.config.*` references an absolute `http(s)://` script, stylesheet or font. `docs/` is skipped; a line with
    `conformance-allow: <reason>` is skipped; a caller passes `ignore` for paths that are not
    served. Warning mode until **2026-12-31**; from that date each caller passes
    `enforce: true` and it becomes a required check.
  - The rules that bind a Pháros app come from what the app *is*, not only from the RFCs
    whose `target-repos` happen to name its repo: a repo born after those RFCs inherits none
    of them unless its `AGENTS.md` lists them.
- `.env.example` in `frontend/`
- Directory structure:
  ```
  frontend/
    ...
    Dockerfile
    ...
  ```

---

## 📝 Branching, Commits, and CI/CD

| Practice           | Standard                                                            |
|--------------------|---------------------------------------------------------------------|
| Branch model       | **GitFlow-lite**: `main` ← `develop` ← `<type>/<slug>`              |
| Default Branch     | `main` (PR required, 1 reviewer, green CI, merge-commit)            |
| Integration Branch | `develop` (direct push allowed; CI still required)                  |
| Feature Branches   | `<type>/<short-kebab-slug>` — types: `feat`, `fix`, `refactor`, `test`, `chore`, `docs`, `hotfix`, `ci` |
| Commit & PR title  | [Conventional Commits](https://www.conventionalcommits.org/) — enforced on **both** |
| Merge mode         | **Merge commit** everywhere; auto-delete merged branches            |
| CI/CD              | GitHub Actions in `.github/workflows/`; push-to-`develop` deploys dev server, push-to-`main` deploys prod (the PR review IS the deploy approval) |
| Releases           | Semver tag (`v1.2.3`) + GitHub Release per prod deploy, auto-drafted notes |
| Hotfix             | `hotfix/*` off `main` → PR to `main` → merge `main` forward into `develop` |

> **Full operational policy**, including branch-protection settings,
> required CI checks, the hook set, CODEOWNERS, stale-branch
> automation, three-environment topology, and per-repo bootstrap
> checklist: see **[`BRANCHING-AND-DEPLOY.md`](BRANCHING-AND-DEPLOY.md)**.
> That doc is the source of truth for the per-setting choices; this
> table is the elevator pitch.

> **Solo-maintainer note.** The org standard for a single Code Owner is: required
> approvals **0** — green CI, not a human approval, is what gates a merge — with
> `enforce_admins` **on** so the rules bind admins too. Approvals go to 1 when a
> second reviewer joins. Detail:
> [`BRANCHING-AND-DEPLOY.md`](BRANCHING-AND-DEPLOY.md) → `main` branch protection.
>
> ⚠️ **That is the standard, not a guarantee about a given repo.** Settings drift,
> and several repos do not match it today. Before assuming how a merge is gated,
> read the repo:
> `gh api repos/Interval-Col/<repo>/branches/<branch>/protection`.

### 🧬 No orphan code — anything that runs is in a repo

| Rule | Standard |
|---|---|
| **A branch is a backup, not a commitment** | Pushing a branch **never** requires an open decision to be resolved first. A pending decision gates **merging**, **deploying**, and **creating a new repo** — it never gates **versioning**. If you are waiting on a decision, push a `wip/<slug>` branch and keep working. |
| **Arrival = repo + runtime** | The mirror of RFC 0009's *"Retirement = repo + runtime"*. Nothing runs in the estate whose source is not in a repo: a service arriving needs **both** surfaces, exactly as a service retiring needs both removed. |
| **No authoring on a host** | A server is where code **runs**, never where it is **written**. The moment a task turns from *configuring a tool* into *authoring a file*, the file needs a repo — even if it is "temporary", even if it is one file. |
| **Interim home** | No repo decided yet? The code goes to a `wip/` branch of the **repo that will consume it**, or of the closest owning repo. A folder can be extracted into its own repo later **with history** (`git subtree split`) — the org has done it (`pharos-llm-proxy` ← `finance-lch`). Starting versioned is never the expensive choice. |
| **Provenance is the test** | A running container whose image was built **on the host** rather than pulled from the org registry is orphan code by definition. Image provenance, not good intentions, is what makes this auditable. |

> **Why this is a standard and not advice.** The failure mode is silent and it
> compounds. A gated decision stalls the repo; the work continues because the
> work is urgent; the artefact grows one reasonable file at a time; and **no CI
> check can ever see it**, because every gate in this org — secret scan, lint,
> tenant check, code owners — runs on pull requests. Code that never reached a PR
> is invisible **by construction**, so the only copy of a load-bearing service can
> sit on one unbacked disk with nothing anywhere reporting a problem. The stalled
> tasks *are* the alarm, and a stalled task looks exactly like orderly progress.

> **Tenant identity travels with the repo.** One repo = one nucleus-db tenant:
> the manifest in [`db-tenant-contract.md`](db-tenant-contract.md) takes a single
> `app:` and a single set of owned `schemas:`, applied by that app's one migrate
> one-shot under that app's role. So **"does this need its own repo?" and "does
> this own its own schema and role?" are the same question asked twice.** A
> component that must own a schema separately — its own owner role, its own
> privilege split — is its own tenant, and therefore its own repo. Deciding the
> schema first and the repo later, or the reverse, is how the two answers end up
> contradicting each other.

---

## 🤖 Tooling, Lint, Format

### Python Backend

- **Linter:** [Ruff](https://beta.ruff.rs/docs/)
- **Formatter:** [Black](https://black.readthedocs.io/en/stable/)
- **Test runner:** pytest
- **Type checks:** pyright (required in CI)

### Frontend

- **Linter:** ESLint
- **Formatter:** Prettier
- **Test runner:** Vitest or Jest
- **Style:** Tailwind v4

#### Design-system CI gates (Nuxt + shadcn-vue projects)

The org package manager is **pnpm**. In addition to ESLint, every
Nuxt + shadcn-vue project (srcDir `app/`) chains four design-system
gates into `pnpm lint-check`. Each gate enforces a rule that ESLint
can't catch and that has historically drifted across PRs. The
governing rule, stated once here: **semantic tokens over raw
color/markup, and scoped `<style>` only in `app/components/` — never
in `app/pages/` or `app/layouts/`** (those use Tailwind utilities and
shadcn-vue primitives). The semantic-token source of truth is
[`brands/pharos_brand/registry/tokens.css`](brands/pharos_brand/registry/tokens.css).

| Gate | What it forbids | Where to add it |
|---|---|---|
| `check-no-scoped-pages.mjs` | `<style scoped>` blocks in `app/pages/**` and `app/layouts/**` (Tailwind utilities required; scoped `<style>` allowed only in `app/components/**`) | `frontend/scripts/` |
| `check-no-raw-html.mjs` | raw `<button>`, `<table>`, `<input>`, `<select>`, `<textarea>` in pages/layouts (shadcn-vue primitives required) | `frontend/scripts/` |
| `check-no-hex-colors.mjs` | hex literals (`#abc`, `#abcdef`) outside `app/assets/css/` (semantic tokens required) | `frontend/scripts/` |
| `check-no-palette-colors.mjs` | Tailwind palette utilities (`text-green-600`, `bg-amber-100`, …) outside `app/components/ui/` (semantic tokens required) | `frontend/scripts/` |

**Wiring.** In `frontend/package.json`, chain all four:

```json
{
  "scripts": {
    "lint-check": "eslint . --max-warnings 0 && node scripts/check-no-scoped-pages.mjs && node scripts/check-no-raw-html.mjs && node scripts/check-no-hex-colors.mjs && node scripts/check-no-palette-colors.mjs"
  }
}
```

The chained `&&` is intentional: a single failure blocks the merge,
and each gate's output appears in CI logs without being short-
circuited. Ordering matters — ESLint runs first because it has the
broadest false-positive surface; the design-system gates run after
so their output isn't masked by a separate ESLint failure (a real
incident in lab-qc Phase 5).

**Reference implementation.** Copy verbatim from
[`lab-qc/frontend/scripts/`](https://github.com/Interval-Col/lab-qc/tree/main/frontend/scripts).
Keep the file headers — they document the rule, the allowlist
philosophy, and the migration mapping table.

**Allowlists are intentional.** Each gate exposes a small, in-file
ALLOWLIST that grandfathers pre-shadcn pages and documented exceptions
(reka-ui combobox slots, `<input type="file">`). Each allowlist entry
must reference the migration plan (typically
`lab-qc/docs/HARMONIZATION.md`) that will retire it. New violations
go through code review — they cannot be added to the allowlist
without explicit reviewer attention because the file is reviewed.

**Escape-hatch comments.**
- `// lint-allow-hex` — exempts the line from `check-no-hex-colors`
- `// lint-allow-palette` — exempts the line AND the following non-
  blank lines (block scope) from `check-no-palette-colors`

Use sparingly. Both serve cases like the audit-log action-color map
where the design genuinely needs raw palette differentiation across
more categories than the semantic token set enumerates.

---

## 🔠 Cross-platform path safety

Mac developers + Linux CI is a mixed-FS environment. macOS APFS is
case-insensitive by default; Git is case-sensitive. **Never commit
two files whose paths differ only in case** (e.g. `Order.ts` and
`order.ts` in the same folder). On Linux they coexist; on macOS the
filesystem can hold only one of the pair, leaving the other
permanently "modified" in `git status` because the disk content can
never match both blobs simultaneously. Recovery from a Mac is
expensive (see the biuman-lis runbook linked below); prevention is
cheap.

### Required in every repo

1. **Pre-commit hook** rejecting any commit that introduces a
   case-collision pair — the enforcement everywhere (including this
   docs-only repo) is the upstream
   [`pre-commit-hooks`](https://github.com/pre-commit/pre-commit-hooks)
   `check-case-conflict` hook. In **code repos** this is additionally
   backed by a case-collision **CI check**; reference implementation:
   [`biuman-lis/scripts/check-case-collisions.sh`](https://github.com/Interval-Col/biuman-lis/blob/main/scripts/check-case-collisions.sh).
   The detection is a one-liner:
   ```bash
   git ls-tree -r HEAD | awk '{print $4}' \
     | awk '{print tolower($0), $0}' | sort \
     | awk '{ if ($1==prev) { print "case-collision:", lastpath, "vs", $2; bad=1 } prev=$1; lastpath=$2 } END { exit bad }'
   ```
2. **Repo-level convention**: pick one casing style per folder
   (`PascalCase.ts` for components, `camelCase.ts` for utilities,
   `kebab-case.vue` for pages — whatever the repo settles on) and
   keep it consistent. Mixed casing within a folder is the
   precondition for collisions.

### If a collision lands on `main` anyway

Fix from a case-sensitive system (Linux container, WSL, or a
case-sensitive APFS volume on Mac) — `git rm --cached <dead-path>`
on the dead casing, commit, push. Trying to fix it from a vanilla
Mac requires the index-mirror dance documented in the biuman-lis
[`CONTRIBUTING.md`](https://github.com/Interval-Col/biuman-lis/blob/main/CONTRIBUTING.md)
case-collision runbook because `git stash` and `git reset --hard`
oscillate the dirty status without ever clearing it.

---

## 🛡️ Security & Config

- No secrets/config in source; use `.env.example` for all config.
- All `.env` files listed in `.gitignore`.
- Python/node versions pinned.
- Separate `Dockerfile` for BE and FE.
- Root-level `docker-compose.yml` or `compose.yaml`.
- **Lab work in Claude Code goes on the organization's account, whose managed telemetry is on** (from the switch-on date in `pharos-analitica` plan 7.9). Only sessions signed in with the organization's account are measured (the settings live in claude.ai); personal accounts are neither measured nor restricted. The managed settings send per-person, per-day counts (sessions, active time, tokens, cost, commits, PRs, lines) and never prompt text, tool inputs or files; they are in [`pharos-analitica/docs/equipo/telemetria-claude.md`](https://github.com/Interval-Col/pharos-analitica/blob/develop/docs/equipo/telemetria-claude.md). Do not override or remove them.

### 🗝️ Secrets & vaults

**Bitwarden is the org vault.** All shared infrastructure credentials
(DB passwords, deploy-user SSH keys, host fingerprints, third-party
API keys used at deploy time) live in Bitwarden. 1Password is **not**
used at the org level — any older docs that mention it are historical.

**Collection layout — by environment, not by app:**

| Collection | Holds |
|---|---|
| `staging` | every service's staging credentials (e.g. `nucleus-db/nucleus_admin`, `nucleus-db/finance_user`) |
| `prod` | every service's prod credentials, same item-naming convention |
| `dev` | shared dev-only secrets (rare — most dev creds are per-developer) |

**Why per-environment, not per-app:** lets us tighten prod-only access
to a smaller subset of people without restructuring the vault, and
every item's env is implicit in its parent collection so you cannot
accidentally save a prod password under a staging name.

**Item naming inside a collection:** `<service>/<role>` — e.g.
`nucleus-db/nucleus_admin`, `nucleus-db/finance_user`,
`staging-vm/deploy`. Match the role name used in the DB / system,
not a friendly label.

**Access:** `staging` and `prod` vault access is restricted to
@gczuluaga only (sole, as of 2026-06-15). Other devs request a
credential through the caretaker; they don't
get blanket vault access. Document any access change in the relevant
RFC's Decisions log.

**GitHub Actions secrets are downstream of Bitwarden.** Bitwarden is
the source of truth; GH secrets are *copies* needed at deploy time.
Prefer **org-level GitHub secrets** (Interval-Col org settings → Secrets
and variables → Actions → New organization secret) so the rotation
story is one place per credential. Per-repo secrets are acceptable
only when the secret is genuinely repo-scoped. When a credential
rotates: update Bitwarden first, then the org-level secret, then any
repo-level overrides.

**The shared CI/CD credentials are org-level — repos *reference*, never recreate.**
`AWS_OIDC_ROLE_ARN`, `AWS_REGION`, `AWS_REGISTRY`, the `DEV_*`/`PROD_*` host triples
(`*_HOST` / `*_USER` / `*_KEY`), and `BUILDER_*` are **org-level GitHub secrets inherited
by every repo** — the `AWS_OIDC_ROLE_ARN` role trusts `repo:Interval-Col/*` with `repository/*`
ECR perms, so a migrated repo needs **no new IAM**. Its workflow simply `secrets.*`-references
them; **do not create per-repo copies.** Only **app-specific, per-environment** values (service
ports, GraphQL/SSO endpoints, licenses, SMB/host paths) are set per-repo, scoped to the repo's
GitHub Environments. ⚠️ Environment **required-reviewers are *not* available on our plan** for
private repos (`422`) — gate prod deploys with an in-workflow flag (e.g. `<APP>_PROD_DEPLOY_ENABLED`,
default off), not environment protection. Seeding a migrated repo's per-env values: see
`Interval-Col/operations` → `runbooks/ci-cd-secrets-seeding.md` (Docker → Bitwarden → GitHub, no value echoed).

### SSO auth debugging — "User not found" can mean LOCKED

The SSO (`sso-backend`, `POST /auth/v1/session/login`) returns a misleading `"User not found"` (status flips 404/422) when an account is **rate-limited / locked** by a login burst (~3 failed logins → exponential ~5 min × attempt) — *not only* for a genuinely-unknown user, and the *same* error also covers a wrong password. Rules for any service authing to this SSO:

1. On a login `404` / "User not found", **suspect lockout first** — prove the creds with a single browser/one-shot login (a `200` resets the counter) **before** changing any secret.
2. **Never bulk-retry logins** — manual loops trip *and* sustain the lock (shared `failed_login_attempts`).
3. **Cache the token and pace the caller** — a cached token + scheduler cadence is the safe steady state.
4. SSO clients **SHOULD ship a login circuit-breaker** — negative-cache failed logins + exponential backoff past the lock window. Reference implementation: `cobol-migration/services/etl/auth.py`.

See `operations/incidents/2026-06-sso-lockout-user-not-found.md`.

---

## 🗄️ Database writes — a write that touches no row is not an error

Every mainstream driver we use (`sqlx`, `asyncpg`, SQLAlchemy Core) treats an
`UPDATE`/`DELETE` whose `WHERE` matches **nothing** as a perfectly successful call. It
returns `rows_affected = 0` and the code carries on as if it had written.

That is the quietest failure mode a service can have, and it has the shape that costs
most: **the endpoint answers `200`, and the damage surfaces on a later call, in another
route, with an unrelated message.** Whoever debugs it starts from the wrong place.

1. **A write that MUST touch exactly one row checks that it did**, and fails loudly when
   it didn't. This is not defensive coding — it is the difference between a bug that
   reports itself and one found by a user weeks later.
2. **Fail loudly at the write**, not by letting the next read discover the absence.
3. **Add the check in its own change**, separate from the fix that motivated it.
   Turning silent no-ops into hard errors on a live path is itself a behaviour change:
   if something was quietly broken, you want to learn that from one deploy, not two
   mixed together.

### 🪤 And the trap that produces this in the first place

The `WHERE` stops matching when two columns that **used to hold the same value** drift
apart. That happens most often right after an additive migration:

> A migration adds a column whose value **duplicates** an existing one — backfilled equal
> so nothing breaks on deploy, which is the correct and careful thing to do. But while the
> two agree, **nothing distinguishes code that reads the wrong one.** Then the new column
> gets a `DEFAULT` (a random id, a timestamp), the first row written after the migration
> has them different, and every reader of the wrong column silently stops matching.

The gap between «migration shipped» and «first divergent row» can be days, and by then
the offending code is long deployed and green.

⇒ **Whoever adds a column that duplicates the meaning of another one either migrates its
readers in the same change, or leaves a guard that turns red.** If neither fits, ship the
new column **without a `DEFAULT`**: failing on insert is better than diverging unnoticed.

⚠️ String-built queries (`sqlx::query_as`, raw SQL in any language) are **not** verified
against the schema at compile time. `cargo build`, `clippy` and the unit suite all pass
over a query that can never match a row. A text-level guard that pins which column a
lookup is allowed to use costs minutes and catches exactly this class.

---

## 👤 Data a person manages enters through the app — never seeded by a deploy or a job

Some data has an **owner who is a person**: the lab's professionals, a clinic's schedule
templates, a catalog that customer service maintains. That data enters **through the app's
own screen**, on demand, by whoever administers it — never as a list loaded by a deploy, a
migration or a `workflow_dispatch` job.

- **Why.** A list seeded by a deploy has no owner after the deploy. The next professional
  who joins needs an engineer, a secret and a job run, while the screen that already does
  it sits unused. And the app only proves it can manage its own data if that is the only
  way the data gets in.
- **The org rule is not the reason to write a job.** «Production data changes only through
  a reviewed deploy step or CI job, never by hand» is about **derived or structural
  corrections**: a backfill, a recomputed column, a data migration that follows a schema
  change. It does not turn person-managed data into a job's input.
- **If the screen does not exist yet,** build the screen. Do not seed the data while
  waiting for it.
- **What this does NOT forbid: the defaults an app needs to boot.** The auth contract
  requires the default role→capability mapping to be seeded by an idempotent deploy-step
  one-shot (**[C5](auth-contract.md)**), and that stays: it seeds only a role with zero
  rows, so it never overwrites what an admin changed. Seeding a system default once, so
  the app can start and someone can log in to manage it, is fine. What is not fine is
  using a deploy or a job as the **way records keep entering**: the people on a roster,
  the entries of a business catalog, any list whose next row will come from a person.

*(German, 2026-10-24 — admission-patient#656 had added a job to load the lab
professionals; it never ran and was retired in favour of the Profesionales screen,
admission-patient#668.)*

## 🧊 Cache only where the measured volume asks for it

A cache is **state that can go stale**, so it has to pay for itself. Read reference data
(a catalog of document types, a list of offices) from its owner **on every use**, and add
an in-process cache only where the call sits on a **hot path**: a list endpoint, a
per-row lookup, something that runs on every request.

- **The same rule can give two different answers, and that is not an inconsistency.**
  In 2026-10, biuman-lis caches the users-api document-type catalog because the same list
  feeds every order listing. Admisiones does not, because it reads that catalog only to
  check a home visit, a few times a day. What **must** be identical between apps is the
  *behaviour* (how a value is translated and compared), not whether they cache.
- **When you add one:** cache only good responses (never an empty list or an error), and
  after a failure wait a bounded time before retrying, so an outage does not make every
  call pay the timeout.
- **Write down why** next to the cache or next to its absence. Otherwise the next person
  «harmonises» the two apps and undoes a correct decision.

*(German, 2026-10-24 — admission-patient#659 and biuman-lis#560.)*

## 🟢 A green signal has to be ASSERTED — never inferred from the absence of a red one

Three defects landed in one week in September 2026, in three unrelated parts of the estate.
They looked like three bugs. They were one:

| What was green | What it actually proved |
|---|---|
| The shared health beacon read **any `2xx`** as healthy | A `302` to an HTML login page was being counted as health (`.github#241`) |
| The `same-origin` CI gate verified a **function** returned the right base URL | Nothing about whether the running system used it — an env var overrode it in production and the gate stayed green (`pharos-lis#491`) |
| A feature declared `parentId` in the type; readiness gates passed | The gestures never implemented it: one arrow click left the data on the floor, still green (`pharos-lis#515`) |

In every case **nothing failed, and "nothing failed" was read as "it works."** That inference
is never valid. A check that cannot distinguish *working* from *never wired* is not measuring
the thing it is named after.

1. **Name the positive fact, then assert that fact.** Not "the request didn't throw" —
   *the body parsed as JSON and carries `status`*. Not "the helper returns `/lab-qc/api`" —
   *the client the app actually constructs points at its own origin*.
2. **Fail closed.** When the evidence is missing, absent or unreadable, the verdict is
   **not healthy / drifted / unverified** — never the benign one. The benign verdict is the
   expensive one to get wrong, because nobody investigates it.
3. **A check must be able to fail.** Before trusting a new gate, break the thing it guards
   and watch it go red. If it can't, it is decoration. One mutation, once, at the end.
4. **Declaring a capability is not implementing it.** A field in a type, a flag in a config
   or a row in a table asserts nothing about behaviour. The assertion is a test that exercises
   the behaviour and fails without it.

⚠️ The same applies to reporting. "CI passed" is a claim about a run, not about the change;
say which checks, on which commit, and say plainly what was **not** exercised. A report that
lists only green ticks hides exactly the part a reader needs.

---

## 🔗 An integration between two services is not done until a real call crosses it

> **Resumen (ES).** Una integración entre dos servicios no está terminada hasta que una
> llamada **real** la cruza en dev. Cada lado probando contra un simulacro del otro deja
> pasar justo los fallos de la costura.

In October 2026 the chain Pháros LIS → v3 `/entrega/report.pdf` failed three times in a row
in dev, and **all three passed both CI suites green** (`public-web#1322`, `pharos-lis#615`,
`pharos-lis#616`, `admission-patient#573`):

| Tumble | What each side believed | What was true |
|---|---|---|
| 1 | The gate publishes on `10.10.1.8:8443` | That port belonged to `public-proxy` |
| 2 | The field `documento` takes the national ID | v3's subject is the LIS patient **code** (`Patient.id`) |
| 3 | A patient code looks like `PT-TEST-002` | The real code is 12 chars built from name fragments and **carries internal spaces**; v3 validated it with an ID-number pattern → 422 |

Each repo tested against an **invented version of the other**, prettier than reality. So:

1. **The consumer tests against the provider's published contract.** Keep a snapshot of the
   provider's request schema (from its OpenAPI) in the consumer's tests, and validate the body
   the *real* client builds against it. Regenerate the snapshot in the same change that adapts
   the client. Model: `pharos-lis` `lab-qc/backend/tests/test_results_portal_contract.py`.
2. **Synthetic fixtures carry the MEASURED shape of real identifiers** — length, character
   classes, internal spaces, padding — never a tidy placeholder. Measure the shape as a mask
   (`9`/`A`), never the value, and use the repo's synthetic markers so the PHI gate stays green.
3. **One real call in dev before it is called done.** The plan task that wires two services
   has a Done-when that **declares, before running it, the expected result** of a real call
   in dev (the status and the observable behavior, e.g. «200 and a PDF that opens with its
   key»), then records the call, the environment and what actually came back. An error
   response does not satisfy it: a `422` recorded faithfully is a finding, not the evidence.
   Green CI on both sides is not that evidence either.
   **When:** after the merge to `develop` (that is what deploys to dev) and **before the
   promote to `main`**. `develop` reaches no patient; the promote is the gate this rule
   guards. To try something before merging, a lane that allows it can deploy a branch to dev
   by hand, but it overwrites dev for everyone, so announce it and redeploy `develop` after.
4. **A field is named for what it carries.** `documento` that carries a code is a trap for the
   next caller, person or agent. Rename it (accept the old name as an alias while callers move).
5. **Errors at the seam stay distinguishable — to the people who diagnose them.** "Not
   found", "not allowed", "malformed" and "the upstream is down" must be told apart in the
   **logs, internal error codes or traces** of each side, so the next failure is not
   diagnosed as the previous one. The **wire response may stay identical** where security
   requires it: an authorization-gated resource that answers the same opaque `404` for
   "missing" and "not yours" is doing its job (lab-qc's Histórico does exactly that, on
   purpose, to prevent enumeration). Distinguish where you diagnose, not where an attacker
   reads.

---

## 📐 An accepted RFC that constrains code ships with its conformance gate

An accepted RFC that says "code must (not) do X" is enforced by **two** things:

1. **The rule in the repo's agent file**, so whoever edits (a person or an agent) sees it
   before writing. See RFC 0039, §D4.
2. **A gate in the repo's lint**, so what slips through is caught.

Neither one alone is enough.

**Why (measured 2026-10-17, admission-patient):**
- RFC 0013 (BFF: the browser only talks to its own backend and the SSO) was decided on
  2026-07-02. It lived only in one person's notes: the repo's `CLAUDE.md` never mentioned it.
- On 2026-07-24 an agent-assisted commit **revived** a browser → lab-test-api call, and
  several authors kept adding direct calls after that.
- When it was measured there were **77** violating uses (#153, #605, #606).

**The convention:**

| | |
|---|---|
| **Name** | `scripts/check-rfc-<NNNN>-<what>.<ext>`, one script per rule, with the RFC number in the name so `ls scripts/` shows what is enforced. |
| **Grandfathered sites** | A **shrink-only baseline** next to it (`scripts/check-rfc-<NNNN>-<what>.baseline.json`) that records **each site**: at least per file and key, never one total per key. Compare each entry, not a sum. Otherwise removing an old violation in one file and adding a new one in another leaves the total unchanged and the gate green: that trades old debt for new. The gate fails when any entry goes **up** or a new one appears. It also fails when an entry goes **down** until the baseline is lowered, or the freed slot is open for a new violation. Its `--update` must refuse to raise anything; raising is a hand edit, visible in review. A swap inside the same file is still a blind spot of per-file counts: say so in the header, or key the sites by a stable signature (path + normalized line). |
| **Where it runs** | Inside the lint that **CI runs as a required check** (`lint-check` in the CI job). Pre-commit may call it too, but only as an extra: hooks are optional to install and `--no-verify` skips them, so a pre-commit-only gate leaves GitHub with no verdict. A gate nobody invokes reports nothing (RFC 0029). |
| **Its error** | Cites the RFC by number and link, says what to do instead, and points to the rule in the agent file. |
| **Its header** | States what it counts, what it does NOT see (a lexical gate has blind spots: say which), and the measurement it was built on. |

**Before merging it,** run one adversarial pass whose job is to get a new violation past it
with a green result. The first such pass on #606 found two blocking bypasses: a relative path
to another service on the same domain, and an alias of the config key.

Reference implementation: `admission-patient/scripts/check-rfc-0013-llamadas-directas.mjs`.
⚠️ It still compares one total per key, the trade this convention forbids: `admission-patient#612`.
Copy its shape, not its baseline comparison, until that issue closes.

Gates live **per repo**, because they read each repo's code. What is shared is this shape.

---

## 🔬 Marking a view as «en verificación» (Pháros apps)

A Pháros view that is **deployed but not yet released** under `PROT-SW-001` looks
exactly like a released one unless it is marked. `PROT-SW-001` §6 is explicit that such
a functionality «puede estar **desplegada y en uso en paralelo**, pero **no** se retira
su predecesora» — the mark is that state, on screen: a banner, a subtle canvas wash, and
a dot/chip in the nav and breadcrumb so it is visible *before* entering the view.

**This applies to every Pháros app**, not just the one it shipped in.

### To mark a new view

Hand this to whoever (or whatever) does the work — it is complete as written:

```
Marca la vista <RUTA> como «en verificación» (PROT-SW-001).
Responsable: <NOMBRE COMPLETO> · <CARGO>. Revisar antes de: <YYYY-MM-DD>.

Dos pasos:
1. Agrega la entrada en app/verification.manifest.ts — el responsable va EN LÍNEA,
   nunca factorizado a una constante compartida.
2. Envuelve la vista en su página, SIN re-indentar el cuerpo:
   <ViewVerification :v="verificationFor($route.path)">…</ViewVerification>

Verifica con: pnpm lint-check
```

Removing the mark is the same two files in reverse: delete the manifest entry **and**
the wrapper. The gate requires both, so a `grep` always tells the truth about which
views are marked.

### The three inputs an agent must never invent

| Input | Why it is a human's to give |
|---|---|
| **Which view** | A domain call — Quality and Medical Direction, not engineering. |
| **`responsable`** | Full name + role, **never a `@handle`** (`SOP-000` §4). It is who the person at the bench would actually ask. |
| **`revisarAntes`** | Quality's date. Past due **fails the build**, on purpose. |

The `check-view-verification.mjs` gate catches all three if they are wrong — but the
point is not to get there. And note the asymmetry: **`liberada` renders nothing at all.**
The absence of the mark *is* the released state; a green "verificado" seal would be an
attestation nobody removes once it stops being true.

### First time in an app

One-off, then never again:

```bash
scripts/sync-pharos-registry.sh --add components/ViewVerification.vue \
  --add components/ViewVerificationMark.vue <app-fe-dir> [repo-root]
```

The vocabulary, the manifest bridge and the manifest **seed** follow automatically as
declared companions. Two things the sync deliberately cannot do for you:

- **Mount `<ViewVerificationMark>` in `app/layouts/default.vue`** — app-owned scaffold
  the sync never touches. Without it there is a banner *inside* the view but no warning
  *before* entering. Check 8 of the gate fails until you do.
- **Add `node scripts/check-view-verification.mjs`** to the `lint-check` script.

⚠️ `app/verification.manifest.ts` is a **seed, not a contract**: it carries
`pharos-registry:keep`, so it lands once and is yours from then on — a re-sync never
overwrites what Quality declared, and Lock 3 never flags your edits as drift.

Detail — the states, the colour registers, the eight checks:
[`brands/pharos_brand/registry/README.md`](brands/pharos_brand/registry/README.md)
§ *Vista en verificación*.

## 🧪 Two threads: engineering vs. laboratory Quality verification

A clinical functionality under `PROT-SW-001` is tracked in **two issues, never one**
(German, 2026-08-23 — after the sample-collection port mixed both in `pharos-lis#357`
and the expediente became unreadable for Quality):

| Thread | Who reads it | What goes in | Example |
|---|---|---|---|
| **Engineering** | the dev team | plan, PRs, deploys, defects, diagnostics, «registro de ingeniería» notes | `pharos-lis#357`, `#91` |
| **Verification** («hilo único de verificación») | Coordinación de Calidad + Dirección Médica | the `FOR-SW-001` expediente, the soak proposal (C.1/C.2), Quality's verdicts per dimension, signatures | `pharos-lis#397`, `#302` |

Rules:

- **Open the verification thread only when engineering is *observable*** — the screens
  reachable in prod, the version anchored, the expediente pre-filled by Development.
  Before that, nothing engineering writes is evidence; say so in each entry
  («registro de ingeniería, no evidencia de PROT-SW-001»).
- **The verification thread is written for Quality, not for engineers**: plain Spanish,
  evidence by permanent links into the engineering thread and CI, zero jargon a bench
  technologist would not use. Its opening comment tells Quality exactly what it must do
  and nothing else (read, approve coverage, verdicts, authorise the real-data case).
- **Findings cross in one direction.** A finding raised in verification that needs code
  opens (or links) an item in the engineering thread; the verification thread records
  only the finding and its disposition. The engineering thread never hosts verdicts.
- **Title convention:** `<Funcionalidad> — hilo único de verificación (Calidad + Dirección)`,
  label `documentation`, same repo as the engineering thread.
- **Zero patient data in either thread.** The verification thread additionally carries no
  case identifiers (bitácoras by category / internal consecutive; the mapping stays in
  Quality's custody — `ANEXO-PROT-SW-001-01` R1/R8).
- What `lch-kb` holds stays unchanged: protocol and blank templates only. A filled
  expediente is a *record* and never lands there.

## 🔁 Every development goes through five phases — understanding first

Ratified in **RFC 0040** (private `rfcs` repo). Each phase has a small **floor**
that is always met. The rest is orientation, graded by the change's **talla**.

| Phase | Floor |
|---|---|
| 1 · Understanding | Talk with whoever does the work, about concrete cases. The **ficha** keeps four layers apart: what they say, what they do, what we infer, what we propose. The person validates it with a real case of theirs |
| 2 · Planning | The plan comes out of the ficha and fixes the measure, or says why nothing is measured |
| 3 · Development | The standards in this file |
| 4 · Delivery | The person knows about the change before running into it. A clinical screen is declared in the app's `verification.manifest.ts` (§ «Marking a view as en verificación») |
| 5 · Stabilization | Someone asks the person how it went, and what they report gets fixed or becomes an issue |

- **`talla` S · M · L** measures how much the change alters what the person does,
  not the size of the code. It is not the plan's `effort`. It is estimated when the
  issue opens (`.github/ISSUE_TEMPLATE/task.md`).
- **S** keeps its ficha in the issue body. **M and L** get a plan whose first section is the
  ficha (§ Plan craft), and their delivery uses the `/change-guides` skill.
- **The record is the closing note.** It is the issue's last comment, under the fixed
  heading `## Nota de cierre (RFC 0040)`, so a search can collect them all. It
  carries:
  - the estimated and the final talla;
  - the understanding mode, and why;
  - the measure before and after, or why nothing was measured;
  - what came up in stabilization, and how much rework there was;
  - if the change is clinical, the screen's state.

---

## 📄 Project Documentation

- Root `README.md` must document:
  - Architecture overview
  - Setup (BE & FE)
  - How to run tests
  - Local development with Docker
  - Deployment instructions

- Refer to this `ENGINEERING_STANDARDS.md` for any refactor, migration, or new major feature.

### 📋 Plan craft

Execution plans for delivery work (the `plans/*.md` files each repo
carries) follow a shared **plan-craft methodology**, calibrated to a
junior, Spanish-native, AI-agent-assisted dev team. It standardises:

- **Bilingual layout** — English body with a Spanish `Resumen` per
  section and inline `(ES: …)` glosses on the high-cost-of-misread
  parts (decisions, acceptance criteria, checkpoint questions).
- **Marker vocabulary** — `💡 Heuristic`, `🛑 HUMAN DECISION`,
  `✅ Done-when`, `🚦 Checkpoint`, each with strict semantics.
- **Working rules block** that every plan carries verbatim: commit +
  push per slice; Conventional Commits with required scope (see
  [`lab-qc/docs/STANDARDS.md`](https://github.com/Interval-Col/lab-qc/blob/main/docs/STANDARDS.md));
  review-the-frontend-in-the-browser; AI-tool guidance; the
  bypass-honesty note; and the **auto-mode-is-slice-bounded** rule
  (auto mode is allowed within one slice, the agent stops at every
  slice boundary and at every 🚦 Checkpoint to surface Done-when
  status and wait for human acknowledgement — auto mode is never
  "execute the whole plan unattended").
- **Non-condescending tone** — gaps are framed as the *plan's* fault,
  not the reader's; seniority is never mentioned.
- **The ficha comes first** — in a plan of `talla` M or L (RFC 0040), the
  understanding section opens the plan, and the last phase is delivery and
  stabilization.
- **The plan comes with its issue tree** — every new plan of `talla` M or L
  is mirrored in GitHub as a tree of sub-issues: the epic tracking issue has
  one sub-issue per phase (and per 🚦 checkpoint), and each phase issue has
  one sub-issue per task checkbox. The epic and the phase issues go on the
  Project #2 board, each phase with its `Target`; task issues stay off the
  board. PRs close task issues (`Closes #NN`). This is what lets a reader —
  or Periscopio's project book — see which phase is where without opening the
  plan. Detail in the agent prompt, § "The issue tree". *(ES: todo plan
  nuevo M o L nace con su árbol: épica → una fase por sub-issue → una tarea
  por sub-issue de su fase. Épica y fases en el tablero con su Target; las
  tareas, fuera del tablero.)*

Authoritative artefacts (canonical sources of truth):

- **Agent prompt** — [`agents/plan-craft.agent.md`](agents/plan-craft.agent.md).
  System prompt for an AI agent helping a lead author or rebuild a plan
  in this style. Includes the audience model, required structure,
  tone "do / never," and a re-baselining recipe for plans the team has
  already partly implemented.
- **Template** — [`templates/plan-template.md`](templates/plan-template.md).
  Copy into the target repo's `plans/` directory and fill in the
  placeholders; canonical blocks are verbatim-ready.

Reference plans worth reading as exemplars: `admission-patient/plans/`,
`commercial-lch/plans/mvp-quote-generation-plan.md`.

---

## 🧑‍💻 Review & Collaboration

- Branch protection on `main` and `develop` — see
  [`BRANCHING-AND-DEPLOY.md` §"Branch protection"](BRANCHING-AND-DEPLOY.md#branch-protection)
  for the exact ruleset (required reviewers, required status checks,
  force-push policy, planned escalation to signed commits).
- Use PR and Issue templates from `.github/`.
- CODEOWNERS required per repo — see
  [`BRANCHING-AND-DEPLOY.md` §"CODEOWNERS"](BRANCHING-AND-DEPLOY.md#codeowners).
- All teams/contributors must follow the standards here for all major projects.

---

## Example Project Checklist

- [ ] BE Python: FastAPI, Ruff, Black, pytest, Pydantic v2, `.env.example`, `Dockerfile`
- [ ] FE: Nuxt 4, Vue 3, TypeScript, Pinia, Tailwind v4, ESLint, Prettier, `.env.example`, `Dockerfile`
- [ ] `README.md` present and cross-links the org-wide `ENGINEERING_STANDARDS.md` (single doc, not copied per repo)
- [ ] `.github/` directory with workflows and templates
- [ ] **CI must run all tests, lint, and builds**
- [ ] Branch protection enabled on `main`
- [ ] Case-collision check installed (pre-commit `check-case-conflict` everywhere; CI step in code repos) — see "Cross-platform path safety"
- [ ] **`AGENTS.md` in the root (≤ 200 lines) plus a `CLAUDE.md` whose only content is the line `@AGENTS.md`** — copy both from [`templates/`](templates/AGENTS.md), keep its two required sections (**Trunk and branches**, naming the trunk — `develop` wherever the repo has one — and **Rules that bind this repo**, one line per accepted RFC that names the repo), and add the thin caller of `agents-md-check.yml` (RFC 0039 D4: sessions start in `~/dev`, whose map turns off native `AGENTS.md` reading, so without the shim the repo's knowledge never loads)
- [ ] Secret scanning (gitleaks) installed — pre-commit hook **and** required CI check named `gitleaks` (every repo, incl. docs-only) — see [`BRANCHING-AND-DEPLOY.md` §"Hooks"](BRANCHING-AND-DEPLOY.md#hooks)

---

_This standards file is the source of truth for new code, refactors, upgrades, and onboarding._
