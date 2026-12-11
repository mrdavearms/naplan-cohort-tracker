/**
 * Generate the synthetic SSSR workbooks the `verify` skill loads into the dev
 * preview (.claude/skills/verify/SKILL.md). Unlike the tiny loader fixtures,
 * these are full two-sheet exports (Student Reports + Student Results Table)
 * for one cohort tracked Year 7 2024 → Year 9 2026 in Reading and Numeracy,
 * big enough to draw every chart:
 *
 *   - 60 students in Y7 2024, three classes; 52 stay to Y9 2026, 6 join.
 *   - 3 Aboriginal and/or Torres Strait Islander students (n<5, so suppressed).
 *   - 4 students with a blank Local student ID (the {PSI}* fallback; PSIs
 *     change between years, so they don't match — as in real data).
 *   - A few Absent / Withdrawn students in each file.
 *
 * Every name is "SYNTHETIC STUDENT nnn": fake data only, and a string the
 * verify skill can search for to prove no name reaches the screen.
 * Seeded, so a re-run gives the same rows (the .xlsx bytes still differ, as
 * the zip stores its write time; only commit a re-run if the content changed).
 *
 * Run: node scripts/make-verify-fixtures.mjs
 */
import ExcelJS from "exceljs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "../core/tests/fixtures");

// Small seeded PRNG (mulberry32) so the files are reproducible.
function rng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LEVELS = ["Needs additional support", "Developing", "Strong", "Exceeding"];
const ATSI = "Aboriginal but not Torres Strait Islander origin";
const NON_ATSI = "Neither Aboriginal nor Torres Strait Islander origin";

const ITEMS = {
  Reading: [
    ["Comprehension", "Identifies the main idea of a text", 420],
    ["Comprehension", "Infers a character's motive", 520],
    ["Comprehension", "Interprets figurative language", 580],
    ["Text structure", "Locates directly stated information", 380],
    ["Text structure", "Identifies the purpose of a paragraph", 500],
    ["Vocabulary", "Infers word meaning from context", 470],
  ],
  Numeracy: [
    ["Number and algebra", "Solves a two-step word problem", 480],
    ["Number and algebra", "Orders fractions and decimals", 430],
    ["Number and algebra", "Solves a linear equation", 560],
    ["Measurement and geometry", "Calculates the area of a composite shape", 540],
    ["Measurement and geometry", "Converts between units of measure", 450],
    ["Statistics and probability", "Interprets a column graph", 400],
  ],
};

/** The cohort: one record per student, with a latent ability per domain. */
function buildCohort() {
  const r = rng(2024);
  const students = [];
  for (let i = 1; i <= 66; i++) {
    const id = String(i).padStart(3, "0");
    students.push({
      n: id,
      local: [5, 18, 33, 47].includes(i) ? null : `V${id}`,
      atsi: [7, 22, 41].includes(i),
      lbote: r() < 0.25 ? "Y" : "N",
      ability: { Reading: r() * 4, Numeracy: r() * 4 },
      inY7: i <= 60, // 61–66 join before Year 9
      inY9: !(i >= 53 && i <= 60), // 53–60 leave after Year 7
    });
  }
  return students;
}

function level(ability) {
  return LEVELS[Math.max(0, Math.min(3, Math.floor(ability)))];
}

async function writeFile(cohort, yearLevel, testYear, domain, seed) {
  const r = rng(seed);
  const wb = new ExcelJS.Workbook();
  const reports = wb.addWorksheet("Student Reports");
  reports.addRow([
    "Student ID", "Local student ID", "Student name", "Year level", "Class groups",
    "Domain", "Proficiency level", "Participation code", "Indigenous Status", "LBOTE Status",
  ]);
  const results = wb.addWorksheet("Student Results Table");
  results.addRow([
    "Student PSI", "Year Level", "Class Groups", "Item ID", "Item difficulty",
    "Domain", "Subdomain", "Descriptor", "Student marked response",
  ]);

  const present = cohort.filter((s) => (yearLevel === 7 ? s.inY7 : s.inY9));
  present.forEach((s, idx) => {
    // PSI changes between test administrations, as in real exports.
    const psi = `SYN${testYear}${s.n}`;
    const cls = `${String(yearLevel).padStart(2, "0")}${"ABC"[idx % 3]}`;
    const roll = r();
    const code = roll < 0.05 ? "Absent" : roll < 0.08 ? "Withdrawn" : "Participated";
    // Two years of growth, with some spread, from Y7 to Y9.
    const ability = s.ability[domain] + (yearLevel === 9 ? 0.4 + (r() - 0.5) * 1.2 : 0);
    reports.addRow([
      psi, s.local, `SYNTHETIC STUDENT ${s.n}`, yearLevel, cls, domain,
      code === "Participated" ? level(ability) : null,
      code, s.atsi ? ATSI : NON_ATSI, s.lbote,
    ]);
    if (code !== "Participated") return;
    ITEMS[domain].forEach(([sub, desc, diff], k) => {
      const pCorrect = 1 / (1 + Math.exp((diff - 300 - ability * 75) / 40));
      results.addRow([
        psi, yearLevel, cls, `${domain.slice(0, 1)}${yearLevel}${String(k + 1).padStart(2, "0")}`,
        diff, domain, sub, desc, r() < pCorrect ? "Correct" : "Incorrect",
      ]);
    });
  });

  const name = `verify_y${yearLevel}_${testYear}_${domain.toLowerCase()}.xlsx`;
  await wb.xlsx.writeFile(join(FIX, name));
  console.log(`wrote ${name}: ${present.length} students`);
}

const cohort = buildCohort();
let seed = 1;
for (const domain of ["Reading", "Numeracy"]) {
  await writeFile(cohort, 7, 2024, domain, seed++);
  await writeFile(cohort, 9, 2026, domain, seed++);
}
