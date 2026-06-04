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
  const prompt = `A detective closely examines a clue found at the scene of ${caseData.victim.name}'s murder at ${caseData.location}.

The clue: "${clue.description}"

Write exactly 2 sentences — an atmospheric, cinematic observation from the detective's perspective. Do not reveal whether this clue is significant or not. Add one subtle sensory or physical detail (smell, texture, positioning, wear) that may or may not mean something. Stay under 70 words. Tone: tense, noir, observational.`;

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

  const prompt = `A detective investigates ${areas[location] || location} at a murder scene.

Scene: ${caseData.location}
Victim: ${caseData.victim.name}, ${caseData.victim.age}, ${caseData.victim.occupation}
Setting: ${caseData.setting}
Time of death: ${caseData.timeOfDeath}

Write 2-3 sentences of atmospheric environmental observation. Never name the killer. Include one specific detail that could be meaningful — something wrong, out of place, or telling. Tone: crime novel, tense, cinematic.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 150,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens: i2, output_tokens: o2 } = response.usage;
  console.log(`[investigateScene:${location}] tokens — input: ${i2}, output: ${o2}`);

  return response.content[0].text;
}

// ─── Accusation Flow ─────────────────────────────────────────────────────────

export async function generateMotiveOptions(caseData) {
  const prompt = `For this murder mystery accusation screen, generate exactly 4 motive options.

True killer: ${caseData.trueSolution.killerName}
True motive: ${caseData.trueSolution.motive}

Return a JSON array of 4 strings:
- Index 0: the REAL motive, paraphrased in 1 concise sentence
- Indexes 1-3: three plausible fake motives (1 sentence each) — they should feel just as credible as the real one given the case context

Return ONLY a valid JSON array of 4 strings.`;

  const response = await client.messages.create({
    model: GAME_MODEL,
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }],
  });

  const { input_tokens: i3, output_tokens: o3 } = response.usage;
  console.log(`[generateMotiveOptions] tokens — input: ${i3}, output: ${o3}`);

  const raw = response.content[0].text;
  const jsonText = raw.replace(/^```(?:json)?\s*/m, "").replace(/\s*```\s*$/m, "").trim();
  return JSON.parse(jsonText);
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
