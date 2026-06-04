// Run: npm run test-case
// Make sure your ANTHROPIC_API_KEY is set in the root .env file first.
import { generateCase } from "./aiService.js";

console.log("Generating murder mystery case...");
console.log("(Usually takes 30-60 seconds with Opus 4.8)\n");

const t0 = Date.now();
let caseData;

try {
  caseData = await generateCase();
} catch (err) {
  console.error("Failed to generate case:", err.message);
  process.exit(1);
}

const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
console.log(`Generated in ${elapsed}s\n`);

// Print a readable summary first
console.log("══════════════════════════════════════════");
console.log("  CASE SUMMARY");
console.log("══════════════════════════════════════════");
console.log(`Victim:   ${caseData.victim.name}, ${caseData.victim.age} (${caseData.victim.occupation})`);
console.log(`Location: ${caseData.location}`);
console.log(`Death:    ${caseData.causeOfDeath} at ${caseData.timeOfDeath}`);
console.log(`Weapon:   ${caseData.weapon}`);
console.log("");
console.log(`★ TRUE KILLER: ${caseData.trueSolution.killerName}`);
console.log(`  Motive:  ${caseData.trueSolution.motive}`);
console.log(`  Method:  ${caseData.trueSolution.howTheyDidIt}`);
console.log(`  Gotcha:  ${caseData.trueSolution.whatTheyDontKnow}`);
console.log("");
console.log("SUSPECTS:");
for (const s of caseData.suspects) {
  const tag = s.isGuilty ? "[GUILTY]" : "[innocent]";
  console.log(`  ${tag} ${s.name}, ${s.age} — ${s.role}`);
  console.log(`    Secret: ${s.secretTruth.substring(0, 80)}...`);
  console.log(`    Crack topic: "${s.crackQuestion}"`);
}
console.log("");
console.log("REAL CLUES:");
for (const c of caseData.realClues) {
  console.log(`  [${c.id}] → ${c.pointsTo}`);
  console.log(`    "${c.description}"`);
}
console.log("\nMISLEADING CLUES:");
for (const c of caseData.misleadingClues) {
  console.log(`  [${c.id}]`);
  console.log(`    "${c.description}"`);
}
console.log("");
console.log("SETTING:");
console.log(`  ${caseData.setting}`);
console.log("══════════════════════════════════════════\n");

// Also dump full JSON for inspection
console.log("FULL JSON OUTPUT:");
console.log(JSON.stringify(caseData, null, 2));
