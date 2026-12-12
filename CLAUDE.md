# NAPLAN Cohort Tracker: Claude Code context

The rules every session needs: what the app is, its privacy and data rules, the traps, and the approvals. Detail (data model, file formats, stack, tests, the release runbook, the legacy repo map) lives in [docs/PROJECT_REFERENCE.md](docs/PROJECT_REFERENCE.md). Cut to this size on 2026-12-11 following Anthropic's "Unhobbling agent harnesses" guidance; nothing was deleted, only moved.

## What this is

NAPLAN Cohort Tracker is a cross-platform desktop app (**Tauri 2 + React 19 + TypeScript**) for NAPLAN cohort analysis. It is a from-scratch rewrite of an internal Python/Streamlit app at `~/Antigravity/naplan_analysis_app/`.

It is shipped publicly (macOS and Windows, unsigned installers, signed auto-update feed) and used by school staff, so every release is an update to an app people already rely on. It was called NAPLAN Throughline until 2026-05-26; the rename history is in the reference doc.

That legacy repo is **read-only** and serves two roles:

- **Specification** — its analytical logic is exact. Port behaviour; don't reinvent it.
- **Validation oracle** — `verification/verify_cohort.py` produces the reference numbers the TypeScript port is tested against.

**Never write to the legacy repo.** Read from it freely.

Unlike the legacy app (single school, hard-coded to one school), NAPLAN Cohort Tracker is **multi-school and on-device**: a user points it at a folder of SSSR Extract files (Year 3/5 for a primary school, Year 7/9 for a secondary, or all four for a combined P–12), and school identity (name, school number, AIP/KIS references) is **data in app settings, never code**.

## Privacy invariants

- On-device, local-only. **No external network calls. No student data leaves the machine.**
- No student names in any chart, table, exported CSV, or generated PDF. Local student IDs only (`{PSI}*` fallback).
- ATSI / small subgroups suppressed at `n < 5`; the privacy note stays visible.
- The legacy **cloud-AI / pseudonymisation / de-identification** workflow is **NOT ported** — it stays internal in the legacy repo.

## Keying rule

Join cross-year cohorts on **`Local student ID`**, with a **`{PSI}*` fallback** (the VCAA Student ID suffixed with `*`) when Local student ID is blank. **Never key on the VCAA `Student ID` (PSI) alone** — it is per-test-administration and changes between years (gives 0% overlap). `Local student ID` is the school's stable identifier across years (~80% match across the two years for the same cohort). The visible match-rate banner surfaces how many reconciled.

## NAPLAN attribution framing

NAPLAN is sat in Term 1, which shapes how every result must be attributed. The
canonical per-level wording lives in `core/src/phase.ts::attributionNote` — change
it there, not inline.

**Secondary (Year 7 → 9):**
- **Year 7 reflects primary-school output, not the secondary school's teaching.** Year-on-year Y7 change is feeder-cohort variation — never describe it as the school "improving"/"worsening" without explicit qualification.
- **Year 9 reflects the secondary school's contribution** (the cohort has had ~2 years there).
- **True secondary value-add = tracking one cohort from Y7 to Y9.**

**Primary (Year 3 → 5):** the framing is DIFFERENT, not a label swap. A P–6 school
teaches the children from Foundation, so:
- **Year 3 is an early baseline** that largely reflects this school's own early-years teaching (NOT "feeder intake, not your teaching" — that secondary framing is wrong for primary, though some children arrive later from elsewhere).
- **Year 5 reflects the primary school's contribution.**
- **True primary value-add = tracking one cohort from Y3 to Y5.**

A third case — **Year 5 → 7 (transition, P–12 only)** — frames Year 5 as the entry
baseline and Year 7 as the school's *continuous* teaching across the move into
secondary (NOT feeder intake, since the cohort never left). Either way, value-add =
same students two years apart (requires the entry-year file
from two years before the exit-year file). This is Section 10 — the headline measure.
Keep entry/exit years separated and clearly labelled. Frame NAPLAN as **diagnostic
evidence** that informs improvement planning, not as a target-measurement instrument.

## Analysis rules learned the hard way (preserve in the port)

- **Suppression threshold `n < 5`** (n=5 is shown, n=4 is suppressed). The privacy note must stay visible when this triggers.
- **Bottom-descriptor filter:** `attemptRate >= 0.5` AND `nAttempted > 0`.
- Students with `Proficiency level = NaN` (Absent/Withdrawn) are **excluded from proficiency analytics but kept in participation analytics**.
- **For "highest/biggest" rankings across class groups or sub-cohorts, filter to `n >= 5` first**, then surface excluded small groups separately with the suppression note. (Otherwise a placeholder group like INC, n=2, dominates the summary.)
- **Overlapping 95% confidence intervals is NOT the same as p>0.05 for the difference.** For paired binary outcomes (NAS / not-NAS in the matched cohort) use **McNemar's test on the discordant 2×2 cells**, not CI overlap, to assess significance.
- **Wilson CI** is the closed-form score interval. **McNemar p** is the binomial on discordant pairs. Both are hand-ported and unit-tested against the oracle.
- **Blank is not the same as missing.** `asStr` in `core/src/loader.ts` trims and
  maps blank/whitespace-only cells to `null`. A `Local student ID` of `""` would
  otherwise defeat the `{PSI}*` fallback AND pair every blank-ID student against
  one another in `buildPairedCohort` — fabricated matched rows in the transition
  matrix and McNemar test.
- **The proficiency vocabulary is validated at load** (`detectDomainAndYear`).
  An unrecognised level rejects the file rather than silently reading as zero
  across every proficiency analytic. If VCAA changes the wording, update
  `PROFICIENCY_LEVELS` — do not remove the check.
- **Suppression applies to EVERY subgroup, not just ATSI.** `makeSubgroup` in
  `core/src/sections/equity.ts` zeroes the percentages of any group with n<5 and
  sets `suppressed: true`. Never render figures for a suppressed group, and never
  publish an exact count below the threshold (say "fewer than 5").
- **Generated prose must not invent numbers.** The Section 9 target action derives
  its range from the cohort's own achieved change. Never reintroduce a hardcoded
  "X–Y pp" target — that line ends up in real improvement plans.
- **Class-group prose must not assert streaming.** The same generator runs for
  Year 3 classes at primary schools and for mixed-ability secondaries; keep the
  "if classes are streamed… if mixed-ability…" conditional framing.

## Architecture rules

- `core/` stays pure TypeScript with no React, Tauri or DOM, because it is unit-tested on its own against the oracle and could back another shell later. `src/` is the React UI and `src-tauri/` the native shell.
- No real school name in code. School identity lives in app settings, which is what lets any school use the app.
- Keep the cohort ID match-rate banner visible ("matched 71 of 95 students"): unreconciled Local Student IDs are the most common "looks broken" case.

> **Phase is data, inferred from the year level — never a global setting.** A combined P–12 school shows primary framing on its Year 3/5 views and secondary framing on its Year 7/9 views at once, so the framing/wording (incl. the attribution caveats below) lives in `core/src/phase.ts` and travels with the level. Section 10 offers a phase toggle (Primary / Primary→Secondary transition / Secondary) for whichever pairs are trackable, keyed on `CohortPhase.phase` (`CohortKind`, each value unique so it doubles as the selector key); single-phase schools see no toggle.

## Data traps

- **`primaryYear` = the cohort's EXIT / latest calendar year (the anchor) — NOT the primary phase.** `cohortYears(primaryYear) = [primaryYear−2, primaryYear]`; every section derives backwards from it. The user-facing control is labelled **"Latest year"** (renamed from the misleading "Primary year"). `cohortReadiness(store)` scans all years and flags half-loaded cohorts (the self-diagnosing "add the missing file" card on Home).
- **Domains:** Reading, Numeracy, Spelling, Grammar and Punctuation. (Writing is NOT in the SSSR export — out of scope. Gender is also not in the export — no gender analysis.)

**exceljs build trap:** the `core` (node) tests load exceljs's **node** build; the WebView and the `ui`/jsdom tests load its **browser** build, whose bundled JSZip rejects some `ArrayBuffer`s (e.g. a slice of a pooled buffer) but reliably accepts a `Uint8Array`. `parseWorkbook` must hand exceljs a `Uint8Array`, never a bare ArrayBuffer. A jsdom test in `src/test/loaderBrowser.test.ts` guards this path.

Column names differ in casing between the 2025 and 2026 exports (and between the two sheets of one 2026 export); the alias table is under *Data file format* in the reference doc.

## UI shell gotchas

- **One visualisation wide — never side by side (screen AND PDF).** Charts must each
  get the full content width; a two-column chart grid crushes them. The Sankey is the
  canary: its fixed 200px side margins (for the node labels) mean a narrow render
  collapses the plot area and the blue `Y7 2024`/`Y9 2026` headers overlap into
  "Y7 20242026". On screen this is enforced by stacking (no `lg:grid-cols-2` around
  `<Chart>`); the 960px window min-width then guarantees a wide-enough plot area. In the
  **PDF**, render the Sankey on a wide internal canvas (`figureToPng(..., 820, 440)`) and
  let pdfmake scale it to the page — never render it narrow. Don't reintroduce side-by-side
  charts in `CrossDomainOverview`, `S10CohortTracking`, or `cohortReport.ts`.
- **Every horizontal chart's y-axis needs `automargin: true`** so row labels (class
  group names, proficiency levels) aren't clipped by a fixed `margin.l` — the bug
  behind v1.2.1. All five builders in `core/src/charts/` (`bars`, `movement`,
  `dumbbell`, `wilson`, `transition`) now set it; don't add a new chart with a
  hard-coded tiny left margin and no `automargin`. UI + PDF share these builders, so
  fixing it once in `core/src/charts/` covers every screen.
- **Pre-load renders no chrome.** When `status !== "loaded"`, `App.tsx` shows a centred
  view with **no sidebar/top bar**; screens reachable before data loads (Import, About,
  Settings) need their own nav. A new screen = add to `ViewId`, the `ActiveView` switch,
  the pre-load branch, and `TopBar` `viewTitle`.
- **Import keeps raw file bytes in a provider ref, never in reducer state** (privacy +
  avoids serialising/bloating state); the reducer holds only metadata. The analysis is
  built once from the union of staged files.
- **Updater/diagnostics are Tauri-only** — gate on `isTauri()`; they render nothing in
  the browser. UI tests fabricate state via `src/test/renderWithApp.tsx`.
- **Unit-test views with jsdom; see real charts with the `verify` skill.** Plotly is stubbed
  in tests, so render a component with a `fixtures.ts` store via `renderWithApp` for logic,
  and use `.claude/skills/verify/SKILL.md` to load the synthetic fixtures into the dev preview
  (`preview_start` → `naplan-cohort-tracker-dev`, Vite :5173) and look at the real render.
- **`loadError` must not discard a loaded store.** A failed RE-load keeps
  `status: "loaded"` and surfaces the message; dropping to `"error"` renders the
  pre-load on-ramp and reads to a principal as "the app lost my data".
- **`saveSettings` returns a boolean.** A false return means storage failed —
  surface it. Silently showing "Saved." loses the school identity on next launch.
- **pdfmake's `getBuffer` has no error channel** — `savePdf` wraps it with a
  30-second watchdog. Never remove it: without it a PDF failure hangs the export
  button forever with no way out but restarting.
- **Plotly and pdfmake are lazy-loaded** (`src/App.tsx`, `ExportPdfButton`). Do
  not reintroduce a static import of either — it puts ~7 MB back into the startup
  parse. Verify with `grep -o 'modulepreload[^>]*href="[^"]*"' dist/index.html`
  after a build.

**Adding a Tauri plugin = 4 coordinated edits:** npm dep · `src-tauri/Cargo.toml` dep · `.plugin(...)` in `src-tauri/src/lib.rs` · a permission in `src-tauri/capabilities/default.json`. A missing capability fails at **runtime**, not build (e.g. `tauri-plugin-process` + `process:default` for app relaunch after an update).

## Commands and definition of done

Before claiming done, all must be green:
- `npm run lint` · `npm run typecheck` · `npm test` · `npm run build`
- `npm run check:release` — release preflight: asserts the four version fields agree and warns if the `CHANGELOG` entry is missing (see the version-sync note under *Branch workflow* in [docs/PROJECT_REFERENCE.md](docs/PROJECT_REFERENCE.md)).
- Rust shell: `cd src-tauri && cargo check && cargo clippy`. **Needs `dist/` to exist first** — `generate_context!` embeds the frontend, so run `npm run build` beforehand.

**Never claim numbers are right without checking against the oracle or source spreadsheets.**

## Approvals and releases

- Work on `test` and push there; CI runs the release check, lint, typecheck, tests and build on every push to `test` and `main`. Merge `test` into `main` only when CI is green on `test` and Dave has confirmed.
- Tag `vX.Y.Z` only when a batch is ready and Dave has confirmed. The tag builds the installers, and `scripts/mirror-release.sh vX.Y.Z` then publishes them to the public auto-update feed. Full steps, the four version fields and `npm run check:release` are under *Branch workflow* in the reference doc.
- **Before tagging any release, confirm the updater signing key backup is still
  current.** `~/.naplan-cohort-tracker-updater.key` (mirrored as the
  `TAURI_SIGNING_PRIVATE_KEY` GitHub secret, no password) has no other copy unless
  Dave has put one in his password manager — first backed up 2026-07-20. If both the
  local file and the GitHub secret are ever lost, **no installed copy of the app can
  ever auto-update again**, with no recovery path. This is a standing pre-tag check,
  not a one-off — re-verify the password-manager entry still exists (not just that it
  once did) before every future `git tag vX.Y.Z`.
- **Before tagging any release, Dave tests a real update.** He installs the current
  public release, then lets it auto-update to the new build, on one Mac and one
  Windows PC. A release session must stop and ask Dave to confirm he has done this
  before `git tag vX.Y.Z`. CI and local builds never exercise the updater, so a
  broken update path would otherwise reach every installed copy with no way to send
  the fix. Added 2026-12-13 after the updater plugin moved to 2.14 and Tauri to 2.12.
- The download page keeps prominent, always-visible first-run instructions for the unsigned-app warnings on macOS and Windows, because teachers otherwise read the warning as "the app is broken" (the main support issue). The wording lives in `scripts/mirror-release.sh`; keep it above the fold whenever the page is restyled. Detail: *Download-page first-run instructions* in the reference doc.

### Stop and ask Dave before changing

These reach every installed copy, and a later release cannot undo a mistake in them:

- **The updater endpoint or public key** (`plugins.updater` in `src-tauri/tauri.conf.json`). A wrong value means installed copies never find another update, including the one that would fix it.
- **The bundle identifier** (`com.dandsarmstrong.naplancohorttracker`). It names the app-data folder, so changing it loses every school's saved settings.
- **The settings format** (`core/src/settings.ts`). Any change needs a `SETTINGS_SCHEMA_VERSION` bump and a `migrate()` step with a test, or an update wipes the saved school identity.
- **The content security policy** in `tauri.conf.json`, or any new network-capable plugin or capability. The policy is what enforces "no external network calls".
- **Anything that would commit student data.** The repo is public. `core/tests/fixtures/` holds only synthetic files; never add a real SSSR file or a real export (CSV or PDF) anywhere in the repo.

## Where the detail lives

[docs/PROJECT_REFERENCE.md](docs/PROJECT_REFERENCE.md): lineage and release status, architecture, data model, data file format and column aliases, stack, test stores and test styles, Dependabot triage, build-minute budget, working preferences, the release runbook (branch workflow), download-page first-run instructions, verification checklist, out of scope for v1, and the legacy repo map. `docs/USER-GUIDE.md` is the teacher-facing guide; `CHANGELOG.md` is the feature log.
