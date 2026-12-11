---
name: verify
description: End-to-end check of a NAPLAN Cohort Tracker UI change in the real app render before saying it is done. Use after any change to a section view, a chart builder in core/src/charts/, the import screen, the match-rate banner, suppression display, or attribution wording, and whenever Dave asks to verify or prove a change works. Loads synthetic fixtures through the real import screen in the dev preview, opens the sections the change touched, checks for student names, suppression and console errors, looks at the real Plotly charts, and reports the evidence. Never report such a change as done without it.
---

# Verify a change in the real app render

The unit and jsdom tests stub out Plotly, so no test ever draws a real chart. Clipped axis labels (the v1.2.1 bug), the Sankey header overlap and a missing privacy note can only be seen in a real render. This skill loads synthetic data into the dev preview through the real import screen and looks.

## Rules

- **Synthetic data only.** Load nothing but the `verify_*.xlsx` files in `core/tests/fixtures/`. Never point the app at a real SSSR file, a OneDrive folder or a download, even if one is to hand.
- **Not a substitute for the tests.** Run `npm test` as usual. This adds the render check on top.
- **Report only what this turn's tool output shows.**

## 0. Fixtures

`core/tests/fixtures/verify_y{7,9}_{2024,2026}_{reading,numeracy}.xlsx`: one cohort, Year 7 2024 to Year 9 2026, Reading and Numeracy, 60 students with leavers, joiners, 4 blank Local student IDs, 3 Aboriginal students (suppressed, n<5) and a few Absent/Withdrawn. Every name is `SYNTHETIC STUDENT nnn`. `scripts/make-verify-fixtures.mjs` regenerates them. If the change needs data these files lack (Year 3/5, Spelling, a 2025 year), extend that script rather than hand-editing a workbook.

## 1. Start the preview and load the fixtures

1. `mcp__Claude_Browser__preview_start` with `{name: "naplan-cohort-tracker-dev"}`. The home screen shows "Add folder" and "Add files".
2. Stage the files with `mcp__Claude_Browser__javascript_tool`. The Vite dev server serves the fixtures folder, and this puts them into the real "Add files" input. One call per test year, so each year gets its own "Year sat" picker:

   ```js
   async function stage(names) {
     const dt = new DataTransfer();
     for (const n of names) {
       const r = await fetch("/core/tests/fixtures/" + n);
       if (!r.ok) throw new Error(n + " " + r.status);
       dt.items.add(new File([await r.blob()], n));
     }
     const input = [...document.querySelectorAll("input[type=file]")]
       .find((i) => !i.hasAttribute("webkitdirectory"));
     input.files = dt.files;
     input.dispatchEvent(new Event("change", { bubbles: true }));
     await new Promise((r) => setTimeout(r, 1500));
   }
   await stage(["verify_y7_2024_reading.xlsx", "verify_y7_2024_numeracy.xlsx"]);
   await stage(["verify_y9_2026_reading.xlsx", "verify_y9_2026_numeracy.xlsx"]);
   ```

3. Set each "Year sat" dropdown like a user: `find` "combobox", then `form_input` 2024 on the first and 2026 on the second.
4. `find` "Load 4 spreadsheets" and click it. The Overview should show the cohort card with "View cohort tracking →".

This is the import path a teacher uses (staging, year confirmation, parse, store build), apart from the native file dialog. Tauri-only paths (native dialogs, saving a PDF or CSV to disk, the updater) are not reached; say so in the report.

## 2. Look at what the change touched

For each section the change touched, click it in the sidebar and:

1. Screenshot it, scrolling to every chart. Check axis labels aren't clipped, charts get the full width (never side by side), and the Sankey's "Y7 2024" and "Y9 2026" headers don't overlap.
2. Check the attribution note matches the level (Year 7 is feeder intake, Year 9 is the school's contribution; see `core/src/phase.ts`).
3. In Section 10, check the match-rate banner reads "Matched N of M ..." with leavers and joiners.
4. Where a subgroup is small, check the suppression note shows and no figure or exact count under 5 appears.

Then run this sweep once, whatever the change, to check no name reaches any screen:

```js
const labels = ["Participation", "Proficiency", "Year-on-year", "Cross-domain", "Skill gaps",
  "Equity", "Class groups", "Targeted support", "Narrative", "Cohort tracking"];
const out = {};
for (const l of labels) {
  const b = [...document.querySelectorAll("nav button, aside button")]
    .find((x) => x.textContent.trim().replace(/^\d+\s*/, "") === l);
  if (!b) { out[l] = "no nav button"; continue; }
  b.click();
  await new Promise((r) => setTimeout(r, 2500));
  const t = document.body.innerText;
  out[l] = { names: (t.match(/SYNTHETIC STUDENT/g) || []).length,
             plots: document.querySelectorAll(".js-plotly-plot").length };
}
out;
```

Every `names` must be 0. Several sections show tables, not charts, for this data, so `plots: 0` alone is not a failure; Section 10 draws about 7.

Finally `read_console_messages` with `onlyErrors: true`, and `preview_stop` when done.

## 3. Report

```
Verify in dev preview, <date>, branch <branch> @ <short sha>
Loaded: verify_* fixtures, Y7 2024 + Y9 2026, Reading + Numeracy
Sections checked: <list> — <what each screenshot showed>
Names on screen: 0 across 10 sections | FOUND in <section>
Suppression: <shown where expected / problem>
Console errors: none | <list>
Not covered: Tauri shell (native dialogs, PDF/CSV save, updater), <anything else>
Verdict: PASSED | FAILED (<why>)
```

If the verdict is not PASSED, the change is not done.
