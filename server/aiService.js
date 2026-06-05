// Bypass SSL verification for corporate/proxy environments before any HTTPS connections
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

import Anthropic from "@anthropic-ai/sdk";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, "../.env") });

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const CASE_GEN_MODEL = "claude-sonnet-4-5";
const GAME_MODEL = "claude-sonnet-4-5";

// ─── Case Generation ────────────────────────────────────────────────────────

const CASE_SYSTEM_PROMPT = `You are a crime novelist. Generate a murder mystery case as valid JSON only — no markdown, no explanation.
Dark, psychologically complex, surprising. Avoid clichés. Every innocent suspect must have a secret that makes them look guilty. The victim should not be purely innocent.`;

const CASE_USER_PROMPT = `Generate a murder mystery with EXACTLY this structure:

{
  "victim": {"name":"string","age":number,"occupation":"string","background":"string — 1 sentence"},
  "location": "string — specific and atmospheric",
  "timeOfDeath": "string",
  "causeOfDeath": "string",
  "weapon": "string",
  "trueSolution": {
    "killerName": "string",
    "motive": "string — 2 sentences, psychologically real",
    "howTheyDidIt": "string — 2 sentences",
    "whatTheyDontKnow": "string — 1 sentence"
  },
  "suspects": [
    {
      "name": "string",
      "age": number,
      "role": "string — relationship to victim",
      "isGuilty": boolean,
      "publicBio": "string — 1 sentence",
      "secretTruth": "string — 2 sentences. Innocent suspects: include a secret that looks guilty.",
      "alibi": "string — vague, 1 sentence",
      "crackQuestion": "string — topic that makes them slip"
    }
  ],
  "realClues": [{"id":"string","description":"string — atmospheric, no killer name","pointsTo":"string — suspect name"}],
  "misleadingClues": [{"id":"string","description":"string"}],
  "setting": "string — 2 sentences"
}

EXACTLY: 4 suspects (1 guilty, 3 innocent), 3 realClues, 2 misleadingClues.`;

export async function generateCase() {
  const response = await client.messages.create({
    model: CASE_GEN_MODEL,
    max_tokens: 2000,
    system: [
      {
        type: "text",
        text: CASE_SYSTEM_PROMPT,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [{ role: "user", content: CASE_USER_PROMPT }],
  });

  const { input_tokens, output_tokens } = response.usage;
  console.log(`[generateCase] tokens — input: ${input_tokens}, output: ${output_tokens}, total: ${input_tokens + output_tokens}`);

  const raw = response.content[0].text;
  const jsonText = raw.replace(/^```(?:json)?\s*/m, "").replace(/\s*```\s*$/m, "").trim();
  try {
    return JSON.parse(jsonText);
  } catch (err) {
    console.warn(`[generateCase] JSON parse failed (output_tokens: ${output_tokens}): ${err.message}`);
    throw err;
  }
}

// ─── Fake Clue Generation ────────────────────────────────────────────────────

export async function generateFakeClues(suspect1Name, suspect2Name, caseData) {
  const realSamples = caseData.realClues
    .slice(0, 2)
    .map((c) => `"${c.description}"`)
    .join("\n");

  const prompt = `Generate 2 fake clues for this murder case. They must look as credible as the real clues below.

Case: ${caseData.victim.name} was murdered at ${caseData.location}.
True killer: ${caseData.trueSolution.killerName} (the fake clues must NOT point here)

Sample real clues (match this style and detail level):
${realSamples}

Fake clue 1 should point suspicion toward: ${suspect1Name}
Fake clue 2 should point suspicion toward: ${suspect2Name}

Return ONLY a valid JSON array:
[{"id": "fake_1", "description": "string"}, {"id": "fake_2", "description": "string"}]`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens, output_tokens } = response.usage;
  console.log(`[generateFakeClues] tokens — input: ${input_tokens}, output: ${output_tokens}, total: ${input_tokens + output_tokens}`);

  const raw = response.content[0].text;
  const jsonText = raw.replace(/^```(?:json)?\s*/m, "").replace(/\s*```\s*$/m, "").trim();
  return JSON.parse(jsonText);
}

// ─── NPC Interrogation ───────────────────────────────────────────────────────

export async function interrogateSuspect(
  suspect,
  topic,
  caseData,
  conversationHistory = [],
  isCrackQuestion = false
) {
  const systemPrompt = `You are playing ${suspect.name} in a murder mystery game.
Your secret truth (known only to you): ${suspect.secretTruth}
Your claimed alibi: ${suspect.alibi}
The true killer is ${caseData.trueSolution.killerName}. If you are not the killer, you genuinely don't know who did it.

Rules:
- Answer only the specific question asked. Never volunteer extra information.
- Be vague, guarded, slightly defensive — everyone has something to hide.
- You are ${suspect.isGuilty ? "GUILTY" : "INNOCENT"}.
- If GUILTY: answer consistently but stay away from the topic of "${suspect.crackQuestion}". If directly asked about it, give an answer that subtly contradicts something you said earlier.
- If INNOCENT: protect your secret. If pressed hard on it, eventually crack and reveal it — but make clear it has nothing to do with the murder.
- Keep responses to 3-4 sentences max. 120 words maximum.
- Never be obviously guilty or obviously innocent. Stay in the grey zone.
- Tone: tense, real, human. No theatrical villain behavior. No monologues.`;

  const topicPrompts = {
    alibi: "Tell me about your alibi for that night.",
    relationshipWithVictim: `Describe your relationship with ${caseData.victim.name}.`,
    thatNight: "Walk me through exactly what you did that night.",
    financialMatters: "Let's talk about money. Yours and theirs.",
    otherSuspects: "Tell me what you think of the other people connected to this.",
  };

  let userMessage;
  if (isCrackQuestion) {
    userMessage = `The detective presses hard on: "${suspect.crackQuestion}". Answer carefully.`;
  } else {
    userMessage = `The detective asks: "${topicPrompts[topic]}"`;
  }

  const messages = [
    ...conversationHistory,
    { role: "user", content: userMessage },
  ];

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 200,
    system: [
      {
        type: "text",
        text: systemPrompt,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages,
  });

  const { input_tokens, output_tokens } = response.usage;
  console.log(`[interrogateSuspect:${suspect.name}] tokens — input: ${input_tokens}, output: ${output_tokens}`);

  return response.content[0].text;
}

// ─── Clue Examination ────────────────────────────────────────────────────────

export async function examineClue(clue, caseData) {
  const isReal = caseData.realClues.some((c) => c.id === clue.id);
  const isMisleading = caseData.misleadingClues.some((c) => c.id === clue.id);

  let hintInstruction = "";
  if (isReal && clue.pointsTo) {
    hintInstruction = `This is a real clue that genuinely points toward ${clue.pointsTo}. Your observation should include one detail that, without naming any suspect, could logically connect to ${clue.pointsTo}'s known background or role. Make the connection subtle but real — a trained detective could use it.`;
  } else if (isMisleading) {
    hintInstruction = `This is a misleading clue. Your observation should sound significant but subtly lead nowhere — mention a detail that seems like it points to someone but is ultimately ambiguous or a dead end.`;
  } else {
    // fake clue — planted by criminal
    hintInstruction = `This clue was planted. Your observation should make it sound credible and significant, but slightly too convenient — like something placed rather than found.`;
  }

  const prompt = `A detective closely examines a clue found at the scene of ${caseData.victim.name}'s murder at ${caseData.location}.

The clue: "${clue.description}"

${hintInstruction}

Write exactly 2-3 sentences of cinematic detective observation. Stay under 90 words. Tone: tense, noir, precise. Never name the killer directly.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 150,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens: i1, output_tokens: o1 } = response.usage;
  console.log(`[examineClue] tokens — input: ${i1}, output: ${o1}`);

  return response.content[0].text;
}

// ─── Scene Investigation ─────────────────────────────────────────────────────

export async function investigateScene(location, caseData) {
  const areas = {
    body: `the body of ${caseData.victim.name}`,
    entryPoints: "the entry and exit points of the crime scene",
    personalBelongings: `${caseData.victim.name}'s personal belongings`,
  };

  const locationHints = {
    body: `The cause of death is: ${caseData.causeOfDeath}. The weapon was: ${caseData.weapon}. Include one concrete physical detail about the body or the method of death that narrows down who could have done this — something about timing, physical strength required, angle, or proximity. Do not reveal the killer's name.`,
    entryPoints: `The true killer is ${caseData.trueSolution.killerName}. How they did it: ${caseData.trueSolution.howTheyDidIt}. Include one concrete observation about the entry/exit that, without naming anyone, suggests something about the killer's access, familiarity with the location, or method of entry/exit. Make it actionable for a detective.`,
    personalBelongings: `The victim's background: ${caseData.victim.background}. The killer's motive involves: ${caseData.trueSolution.motive}. Include one specific item among the belongings that hints at the victim's relationship with the killer — something that could prompt the detective to ask better questions. Do not reveal names.`,
  };

  const prompt = `A detective investigates ${areas[location] || location} at a murder scene.

Scene: ${caseData.location}
Victim: ${caseData.victim.name}, ${caseData.victim.age}, ${caseData.victim.occupation}
Setting: ${caseData.setting}
Time of death: ${caseData.timeOfDeath}

${locationHints[location] || "Include one specific detail that could be meaningful."}

Write 2-3 sentences. The finding should give the detective something concrete to act on — not just atmosphere. Tone: crime novel, precise, investigative.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 180,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens: i2, output_tokens: o2 } = response.usage;
  console.log(`[investigateScene:${location}] tokens — input: ${i2}, output: ${o2}`);

  return response.content[0].text;
}

// ─── Lead Analysis ────────────────────────────────────────────────────────────

export async function analyzeLeads(conversationHistory, examinedClues, sceneFindings, caseData) {
  const historyText = Object.entries(conversationHistory)
    .map(([name, msgs]) => {
      const exchanges = msgs.filter((m) => m.role === "assistant").map((m) => m.content).join(" | ");
      return `${name}: ${exchanges}`;
    })
    .join("\n");

  const cluesText = examinedClues.map((c) => `- ${c.description}: ${c.observation}`).join("\n");
  const sceneText = sceneFindings.map((f) => `- ${f.location}: ${f.detail}`).join("\n");

  const prompt = `You are a detective's internal reasoning assistant in a murder mystery game.

Case: ${caseData.victim.name} was murdered at ${caseData.location}.
Suspects: ${caseData.suspects.map((s) => `${s.name} (${s.role})`).join(", ")}

What the detective has gathered so far:

INTERROGATION RESPONSES:
${historyText || "(none yet)"}

CLUE EXAMINATIONS:
${cluesText || "(none yet)"}

SCENE FINDINGS:
${sceneText || "(none yet)"}

Based ONLY on the above evidence (not hidden case knowledge), write a brief detective's analysis:
1. Which suspect(s) seem most suspicious based on what's been uncovered, and why (1-2 sentences)
2. What's the biggest gap in the investigation — what hasn't been checked that could break the case (1 sentence)
3. One specific next action the detective should consider (1 sentence)

Do NOT reveal the true killer. Only reason from what the detective has actually observed. Write in second person ("You've noticed...", "The evidence suggests..."). Under 120 words total.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 200,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens: ia, output_tokens: oa } = response.usage;
  console.log(`[analyzeLeads] tokens — input: ${ia}, output: ${oa}`);

  return response.content[0].text;
}

// ─── Accusation Flow ─────────────────────────────────────────────────────────

export async function generateMotiveOptions(accusedName, caseData) {
  const accusedSuspect = caseData.suspects.find((s) => s.name === accusedName);
  const isActualKiller = accusedSuspect?.isGuilty;

  let prompt;
  if (isActualKiller) {
    prompt = `For this murder mystery accusation screen, generate exactly 4 motive options for the suspect "${accusedName}".

True motive: ${caseData.trueSolution.motive}
Suspect background: ${accusedSuspect.secretTruth}

Return a JSON array of 4 strings:
- Index 0: the REAL motive, paraphrased in 1 concise sentence
- Indexes 1-3: three plausible fake motives (1 sentence each) that fit this suspect's background — they should feel just as credible as the real one

Return ONLY a valid JSON array of 4 strings.`;
  } else {
    prompt = `For this murder mystery accusation screen, the detective has accused "${accusedName}" who is NOT the real killer.

Suspect background: ${accusedSuspect?.secretTruth || accusedSuspect?.publicBio || "Unknown"}
Suspect's relationship to victim: ${accusedSuspect?.role || "Unknown"}

Generate 4 plausible motive options that fit this innocent suspect's profile. None of them should be the real motive.
They should feel like genuine reasons this person COULD have done it, based on their secrets and relationship to the victim.

Return ONLY a valid JSON array of 4 strings (1 sentence each).`;
  }

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens: i3, output_tokens: o3 } = response.usage;
  console.log(`[generateMotiveOptions:${accusedName}] tokens — input: ${i3}, output: ${o3}`);

  const raw = response.content[0].text;
  const jsonText = raw.replace(/^```(?:json)?\s*/m, "").replace(/\s*```\s*$/m, "").trim();
  return JSON.parse(jsonText);
}

// ─── Criminal Influence Interventions ────────────────────────────────────────

export async function applyInterrogationInfluence(originalResponse, suspect, topic, intervention, caseData) {
  let instruction;
  if (intervention === 'deflect') {
    instruction = `Rewrite this suspect's answer so they deflect or change subject mid-response. They should start answering then pivot to something else — more evasive, almost suspicious in their avoidance. Keep it under 100 words and in-character for ${suspect.name}. Do NOT reference the deflection explicitly.`;
  } else {
    instruction = `Rewrite this suspect's answer so they subtly add one false detail that sounds natural and credible. The fake detail should point suspicion somewhere misleading. Keep it under 110 words and in-character for ${suspect.name}. Do NOT make it obviously fake.`;
  }

  const prompt = `Original answer from ${suspect.name} (${suspect.role}) about topic "${topic}":
"${originalResponse}"

${instruction}

Return ONLY the rewritten response text. No labels, no explanation.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 200,
    messages: [{ role: 'user', content: prompt }],
  });

  const { input_tokens, output_tokens } = response.usage;
  console.log(`[applyInterrogationInfluence:${intervention}] tokens — input: ${input_tokens}, output: ${output_tokens}`);
  return response.content[0].text;
}

export async function applyClueInfluence(originalObservation, clue, intervention, caseData) {
  let instruction;
  if (intervention === 'mislead') {
    instruction = `Rewrite this detective observation so it adds a misleading detail that sounds credible but leads toward the wrong conclusion. Keep it 2-3 sentences, cinematic and precise. Do NOT make it obviously wrong.`;
  } else {
    // redirect
    const innocents = caseData.suspects.filter((s) => !s.isGuilty);
    const target = innocents[Math.floor(Math.random() * innocents.length)];
    instruction = `Rewrite this detective observation so it subtly implies the clue connects to ${target.name} (${target.role}). Do not name them directly — use something about their role, background, or known habits. Keep it 2-3 sentences. Stay cinematic.`;
  }

  const prompt = `Original observation for clue: "${clue.description}"
"${originalObservation}"

${instruction}

Return ONLY the rewritten observation text. No labels, no explanation.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 180,
    messages: [{ role: 'user', content: prompt }],
  });

  const { input_tokens, output_tokens } = response.usage;
  console.log(`[applyClueInfluence:${intervention}] tokens — input: ${input_tokens}, output: ${output_tokens}`);
  return response.content[0].text;
}

export async function applySceneInfluence(originalDetail, location, intervention, caseData) {
  let instruction;
  if (intervention === 'hide') {
    instruction = `Rewrite this scene investigation finding so the most important concrete clue is omitted or obscured. The detective still gets an atmospheric, plausible-sounding result — just without the actionable detail. Keep it 2-3 sentences.`;
  } else {
    // plant
    instruction = `Rewrite this scene investigation finding to include one additional small false detail that sounds like a real discovery but points the detective in the wrong direction. Keep it 2-3 sentences, crime-novel tone.`;
  }

  const prompt = `Original scene finding for location "${location}":
"${originalDetail}"

${instruction}

Return ONLY the rewritten finding text. No labels, no explanation.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 180,
    messages: [{ role: 'user', content: prompt }],
  });

  const { input_tokens, output_tokens } = response.usage;
  console.log(`[applySceneInfluence:${intervention}] tokens — input: ${input_tokens}, output: ${output_tokens}`);
  return response.content[0].text;
}

export async function judgeAccusation(accusedName, accusedMotive, caseData) {
  const prompt = `Judge this detective's accusation in a murder mystery game.

Detective accused: ${accusedName}
Detective's stated motive: "${accusedMotive}"

True killer: ${caseData.trueSolution.killerName}
True motive: "${caseData.trueSolution.motive}"
How they did it: "${caseData.trueSolution.howTheyDidIt}"

Return ONLY valid JSON (no markdown):
{
  "correctSuspect": boolean,
  "correctMotive": boolean,
  "verdict": "string — 3-4 sentences. Dramatic, cinematic reveal of the truth regardless of outcome. If wrong suspect: describe who really did it and how. If right suspect: describe how the killer is finally caught.",
  "detectiveScore": number 0-10,
  "criminalScore": number 0-10,
  "reasoning": "string — 1-2 sentences explaining both scores"
}

Scoring: correct suspect + correct motive = detective 8-10. Correct suspect wrong motive = detective 5-7. Wrong suspect = detective 0-4. Criminal score is inverse.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens: i4, output_tokens: o4 } = response.usage;
  console.log(`[judgeAccusation] tokens — input: ${i4}, output: ${o4}`);

  const raw = response.content[0].text;
  const jsonText = raw.replace(/^```(?:json)?\s*/m, "").replace(/\s*```\s*$/m, "").trim();
  return JSON.parse(jsonText);
}
