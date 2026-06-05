import express from "express";
import { createServer } from "http";
import { WebSocketServer } from "ws";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import cors from "cors";

import {
  createRoom,
  getRoom,
  addPlayerToRoom,
  assignRole,
  getPlayerByRole,
  broadcastToRoom,
  sendToPlayer,
  removePlayer,
} from "./gameState.js";

import {
  generateCase,
  generateFakeClues,
  interrogateSuspect,
  examineClue,
  investigateScene,
  analyzeLeads,
  generateMotiveOptions,
  judgeAccusation,
  applyInterrogationInfluence,
  applyClueInfluence,
  applySceneInfluence,
} from "./aiService.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, "../.env") });

const app = express();
app.use(cors());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok" }));

const clientDist = join(__dirname, "../client/dist");
app.use(express.static(clientDist));
app.get("*", (_req, res) => res.sendFile(join(clientDist, "index.html")));

const server = createServer(app);
const wss = new WebSocketServer({ server });

// ws → { roomCode, playerId }
const connectionMap = new Map();

wss.on("connection", (ws) => {
  const playerId = crypto.randomUUID();
  console.log(`[+] Connected: ${playerId}`);

  ws.on("message", async (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      ws.send(JSON.stringify({ type: "ERROR", message: "Invalid JSON" }));
      return;
    }

    try {
      await dispatch(ws, playerId, msg, connectionMap.get(ws));
    } catch (err) {
      console.error("Handler error:", err.message);
      ws.send(JSON.stringify({ type: "ERROR", message: "Server error" }));
    }
  });

  ws.on("close", () => {
    const conn = connectionMap.get(ws);
    if (conn) {
      removePlayer(conn.roomCode, conn.playerId);
      connectionMap.delete(ws);
    }
    console.log(`[-] Disconnected: ${playerId}`);
  });
});

// ─── Message Dispatcher ──────────────────────────────────────────────────────

async function dispatch(ws, playerId, msg, conn) {
  switch (msg.type) {
    // ── Room setup ──────────────────────────────────────────────────────────

    case "CREATE_ROOM": {
      const room = createRoom();
      addPlayerToRoom(room.code, playerId, ws);
      connectionMap.set(ws, { roomCode: room.code, playerId });
      ws.send(JSON.stringify({ type: "ROOM_CREATED", roomCode: room.code }));
      break;
    }

    case "JOIN_ROOM": {
      const room = getRoom(msg.roomCode);
      if (!room) { ws.send(JSON.stringify({ type: "ERROR", message: "Room not found" })); return; }

      const result = addPlayerToRoom(msg.roomCode, playerId, ws);
      if (result.error) { ws.send(JSON.stringify({ type: "ERROR", message: result.error })); return; }

      connectionMap.set(ws, { roomCode: msg.roomCode, playerId });
      broadcastToRoom(room, { type: "PLAYER_JOINED" });

      if (room.players.length === 2) {
        room.phase = "role_select";
        broadcastToRoom(room, { type: "PHASE_CHANGE", phase: "role_select" });
      }
      break;
    }

    case "CREATE_SINGLE_PLAYER": {
      const room = createRoom();
      room.isSinglePlayer = true;
      addPlayerToRoom(room.code, playerId, ws);
      connectionMap.set(ws, { roomCode: room.code, playerId });
      assignRole(room.code, playerId, "detective");

      ws.send(JSON.stringify({ type: "ROOM_CREATED", roomCode: room.code, singlePlayer: true }));
      await beginCaseGeneration(room, ws, null);
      break;
    }

    // ── Role selection ───────────────────────────────────────────────────────

    case "SELECT_ROLE": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room) return;

      if (!["criminal", "detective"].includes(msg.role)) return;

      if (!assignRole(conn.roomCode, conn.playerId, msg.role)) {
        ws.send(JSON.stringify({ type: "ERROR", message: "Role already taken" }));
        return;
      }

      ws.send(JSON.stringify({ type: "ROLE_ASSIGNED", role: msg.role }));

      if (room.players.every((p) => p.role !== null)) {
        const detective = getPlayerByRole(room, "detective");
        const criminal = getPlayerByRole(room, "criminal");
        await beginCaseGeneration(room, detective.ws, criminal.ws);
      }
      break;
    }

    // ── Criminal setup ───────────────────────────────────────────────────────

    case "CRIMINAL_READY": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room || room.phase !== "criminal_setup") return;

      const [s1, s2] = msg.fakeClueSuspects;
      ws.send(JSON.stringify({ type: "GENERATING_FAKE_CLUES" }));

      const fakeClues = await generateFakeClues(s1, s2, room.caseData);
      room.fakeClues = fakeClues;
      room.allClues = shuffle([
        ...room.caseData.realClues,
        ...room.caseData.misleadingClues,
        ...fakeClues,
      ]);
      room.publicCase = buildPublicCase(room.caseData, room.allClues);
      room.phase = "investigation";

      broadcastToRoom(room, { type: "GAME_START", publicCase: room.publicCase });
      ws.send(JSON.stringify({
        type: "CHARGES_UPDATE",
        fakeClueCharges: room.fakeClueChargesRemaining,
        hijackCharge: room.hijackChargeRemaining,
        plantedIndices: [],
      }));
      ws.send(JSON.stringify({
        type: "INFLUENCE_UPDATE",
        influencePoints: room.influencePoints,
        interventionCounts: room.interventionCounts,
      }));
      break;
    }

    // ── Detective choices ────────────────────────────────────────────────────

    case "DETECTIVE_CHOICE": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room || room.phase !== "investigation") return;
      if (room.questionsRemaining <= 0) {
        ws.send(JSON.stringify({ type: "ERROR", message: "No questions remaining — make your accusation." }));
        return;
      }
      await handleDetectiveChoice(ws, conn, room, msg);
      break;
    }

    // ── Lead analysis (free action — no question cost) ──────────────────────

    case "DETECTIVE_ANALYZE": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room || room.phase !== "investigation") return;

      const analysis = await analyzeLeads(
        room.conversationHistory,
        room.examinedClues,
        room.sceneFindings,
        room.caseData
      );
      ws.send(JSON.stringify({ type: "LEAD_ANALYSIS", analysis }));
      break;
    }

    // ── Accusation ───────────────────────────────────────────────────────────

    case "REQUEST_MOTIVE_OPTIONS": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room) return;

      const accusedName = msg.suspect;
      if (!accusedName) return;

      const options = await generateMotiveOptions(accusedName, room.caseData);
      ws.send(JSON.stringify({
        type: "MOTIVE_OPTIONS",
        motives: shuffle(options),
      }));
      break;
    }

    case "DETECTIVE_ACCUSE": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room) return;

      ws.send(JSON.stringify({ type: "JUDGING_ACCUSATION" }));

      const result = await judgeAccusation(msg.suspect, msg.motive, room.caseData);
      room.phase = "result";

      broadcastToRoom(room, {
        type: "GAME_OVER",
        result: {
          ...result,
          trueSolution: room.caseData.trueSolution,
          allClues: room.allClues,
          realClueIds: room.caseData.realClues.map((c) => c.id),
          misleadingClueIds: room.caseData.misleadingClues.map((c) => c.id),
          fakeClueIds: room.fakeClues.map((c) => c.id),
        },
      });
      break;
    }

    // ── Criminal powers ──────────────────────────────────────────────────────

    case "CRIMINAL_PLANT_CLUE": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room || room.phase !== "investigation") return;
      if (room.fakeClueChargesRemaining <= 0) return;

      const idx = msg.chargeIndex;
      const clue = room.fakeClues[idx];
      if (!clue) return;
      // Prevent planting the same clue twice
      if (room.plantedClues.some((c) => c.id === clue.id)) return;

      room.fakeClueChargesRemaining--;
      room.plantedClues.push(clue);

      if (!room.allClues.find((c) => c.id === clue.id)) {
        room.allClues.push(clue);
      }

      const detective = getPlayerByRole(room, "detective");
      sendToPlayer(detective, {
        type: "NEW_CLUE_APPEARED",
        clue: { id: clue.id, description: clue.description },
      });

      ws.send(JSON.stringify({
        type: "CHARGES_UPDATE",
        fakeClueCharges: room.fakeClueChargesRemaining,
        hijackCharge: room.hijackChargeRemaining,
        plantedIndices: room.plantedClues.map((c) => room.fakeClues.indexOf(c)),
      }));
      break;
    }

    case "CRIMINAL_HIJACK_REPLY": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room || room.phase !== "investigation") return;
      if (!room.hijackPending) return;

      const fakeAnswer = (msg.fakeAnswer || "").slice(0, 200).trim();
      if (!fakeAnswer) return;

      room.hijackPending.resolve({ hijacked: true, answer: fakeAnswer });
      break;
    }

    case "CRIMINAL_HIJACK_PASS": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room || room.phase !== "investigation") return;
      if (!room.hijackPending) return;

      room.hijackPending.resolve({ hijacked: false });
      break;
    }

    case "CRIMINAL_INFLUENCE_DECISION": {
      if (!conn) return;
      const room = getRoom(conn.roomCode);
      if (!room || room.phase !== "investigation") return;
      if (!room.influencePending) return;

      // 'pass' = free, anything else = intervention
      room.influencePending.resolve({ decision: msg.decision || "pass" });
      break;
    }

    default:
      ws.send(JSON.stringify({ type: "ERROR", message: `Unknown type: ${msg.type}` }));
  }
}

// ─── Case Generation ─────────────────────────────────────────────────────────

async function beginCaseGeneration(room, detectiveWs, criminalWs) {
  room.phase = "generating";
  broadcastToRoom(room, { type: "GENERATING_CASE" });

  console.log(`[Room ${room.code}] Generating case...`);
  const caseData = await generateCase();
  room.caseData = caseData;
  console.log(`[Room ${room.code}] Case: "${caseData.victim.name}" at "${caseData.location}" — killer: ${caseData.trueSolution.killerName}`);

  if (room.isSinglePlayer) {
    // AI auto-picks 2 innocent suspects for fake clue targets
    const innocent = caseData.suspects.filter((s) => !s.isGuilty);
    const fakeClues = await generateFakeClues(innocent[0].name, innocent[1].name, caseData);

    room.fakeClues = fakeClues;
    room.allClues = shuffle([
      ...caseData.realClues,
      ...caseData.misleadingClues,
      ...fakeClues,
    ]);
    room.publicCase = buildPublicCase(caseData, room.allClues);
    room.phase = "investigation";

    const player = { ws: detectiveWs };
    sendToPlayer(player, { type: "GAME_START", publicCase: room.publicCase });
  } else {
    const preliminaryPublicCase = buildPublicCase(caseData, [
      ...caseData.realClues,
      ...caseData.misleadingClues,
    ]);

    sendToPlayer({ ws: detectiveWs }, { type: "CASE_GENERATED", publicCase: preliminaryPublicCase });
    sendToPlayer({ ws: criminalWs }, {
      type: "CASE_GENERATED",
      publicCase: preliminaryPublicCase,
      secretCase: caseData,
    });

    room.phase = "criminal_setup";
  }
}

// ─── Influence Decision Window ────────────────────────────────────────────────

// Sends an influence decision to the criminal and waits up to DECISION_WINDOW_MS for a reply.
// Returns the chosen decision string ('pass', 'deflect', 'fake_detail', 'mislead', 'redirect', 'hide', 'plant').
// Always resolves — defaults to 'pass' on timeout or if no criminal.
async function waitForInfluenceDecision(room, criminal, decisionPayload) {
  if (room.isSinglePlayer || !criminal || room.influencePoints <= 0) return "pass";

  const DECISION_WINDOW_MS = 15000;

  return new Promise((resolve) => {
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        room.influencePending = null;
        sendToPlayer(criminal, { type: "INFLUENCE_EXPIRED" });
        resolve("pass");
      }
    }, DECISION_WINDOW_MS);

    room.influencePending = {
      resolve: (result) => {
        if (!settled) {
          settled = true;
          clearTimeout(timeout);
          room.influencePending = null;
          resolve(result.decision || "pass");
        }
      },
    };

    sendToPlayer(criminal, {
      ...decisionPayload,
      type: "INFLUENCE_DECISION",
      influencePoints: room.influencePoints,
      timeoutSeconds: Math.ceil(DECISION_WINDOW_MS / 1000),
    });
  });
}

// ─── Detective Choice Handler ─────────────────────────────────────────────────

async function handleDetectiveChoice(ws, conn, room, msg) {
  const { action, suspect, topic, clue, location } = msg;
  const criminal = room.isSinglePlayer ? null : getPlayerByRole(room, "criminal");

  // ── Interrogation
  if (action === "interrogate" && suspect && topic) {
    const suspectData = room.caseData.suspects.find((s) => s.name === suspect);
    if (!suspectData) return;

    room.interrogationCounts[suspect] = (room.interrogationCounts[suspect] || 0) + 1;
    if (!room.conversationHistory[suspect]) room.conversationHistory[suspect] = [];

    const isCrack = topic === "crackQuestion";
    const topicLabel = isCrack ? "(crack question)" : topic;

    // Run AI in background immediately
    const aiPromise = interrogateSuspect(
      suspectData, topic, room.caseData, room.conversationHistory[suspect], isCrack
    );

    // ── Hijack window (existing mechanic — 1-use, criminal writes the full answer)
    let response;
    let wasHijacked = false;

    if (!room.isSinglePlayer && room.hijackChargeRemaining > 0 && criminal) {
      const INTERCEPT_WINDOW_MS = 20000;

      const criminalPromise = new Promise((resolve) => {
        let settled = false;
        const timeout = setTimeout(() => {
          if (!settled) { settled = true; room.hijackPending = null; resolve({ hijacked: false }); }
        }, INTERCEPT_WINDOW_MS);

        room.hijackPending = {
          resolve: (result) => {
            if (!settled) {
              settled = true;
              clearTimeout(timeout);
              room.hijackPending = null;
              resolve(result);
            }
          },
        };
      });

      sendToPlayer(criminal, {
        type: "HIJACK_INTERCEPT",
        suspect,
        topic: topicLabel,
        timeoutSeconds: Math.ceil(INTERCEPT_WINDOW_MS / 1000),
      });

      const criminalResult = await criminalPromise;

      if (criminalResult.hijacked) {
        room.hijackChargeRemaining = 0;
        const chargesUpdate = {
          type: "CHARGES_UPDATE",
          fakeClueCharges: room.fakeClueChargesRemaining,
          hijackCharge: 0,
          plantedIndices: room.plantedClues.map((c) => room.fakeClues.indexOf(c)),
        };
        ws.send(JSON.stringify(chargesUpdate));
        sendToPlayer(criminal, chargesUpdate);
        response = criminalResult.answer;
        wasHijacked = true;
      } else {
        sendToPlayer(criminal, { type: "HIJACK_INTERCEPT_EXPIRED" });
        response = await aiPromise;
      }
    } else {
      // ── Influence window: criminal can subtly modify the AI answer
      const interventionCount = room.interventionCounts[suspect] || 0;

      const decision = await waitForInfluenceDecision(room, criminal, {
        actionType: "interrogate",
        suspect,
        topic: topicLabel,
        options: [
          { id: "pass",        label: "Let it play out",          cost: 0 },
          { id: "deflect",     label: "Make them deflect",        cost: 2 },
          { id: "fake_detail", label: "Add a fake detail",        cost: 3 },
        ],
      });

      response = await aiPromise;

      if (decision !== "pass" && room.influencePoints > 0) {
        const cost = decision === "deflect" ? 2 : 3;
        if (room.influencePoints >= cost) {
          room.influencePoints -= cost;
          room.interventionCounts[suspect] = interventionCount + 1;
          response = await applyInterrogationInfluence(response, suspectData, topicLabel, decision, room.caseData);
          sendToPlayer(criminal, {
            type: "INFLUENCE_UPDATE",
            influencePoints: room.influencePoints,
            interventionCounts: room.interventionCounts,
          });
        }
      }
    }

    if (!wasHijacked) {
      room.conversationHistory[suspect].push(
        { role: "user", content: isCrack ? `[Crack question: ${suspectData.crackQuestion}]` : `[Topic: ${topic}]` },
        { role: "assistant", content: response }
      );
      if (room.conversationHistory[suspect].length > 12) {
        room.conversationHistory[suspect] = room.conversationHistory[suspect].slice(-12);
      }
    }

    // Backfire hint: if criminal intervened 3+ times on this suspect, detective gets a subtle tell
    const interventionCount = room.interventionCounts[suspect] || 0;
    let backfireHint = null;
    if (!room.isSinglePlayer && interventionCount >= 3) {
      backfireHint = suspect;
    }

    decrementQuestions(room);
    sendToPlayer(criminal, {
      type: "DETECTIVE_ACTION_LOG",
      action: "interrogate", suspect,
      topic: topicLabel,
      response, wasHijacked,
    });

    ws.send(JSON.stringify({
      type: "NPC_RESPONSE",
      suspectName: suspect,
      response,
      interrogationCount: room.interrogationCounts[suspect],
      backfireHint,
    }));
    broadcastQuestionsUpdate(room);
    return;
  }

  // ── Clue examination
  if (action === "examine" && clue) {
    const clueData = room.allClues.find((c) => c.id === clue);
    if (!clueData) return;

    const aiObsPromise = examineClue(clueData, room.caseData);

    const decision = await waitForInfluenceDecision(room, criminal, {
      actionType: "examine",
      clue: clueData.description,
      options: [
        { id: "pass",     label: "Let it play out",               cost: 0 },
        { id: "mislead",  label: "Add misleading observation",    cost: 2 },
        { id: "redirect", label: "Point to different suspect",    cost: 3 },
      ],
    });

    let observation = await aiObsPromise;

    if (decision !== "pass" && room.influencePoints > 0) {
      const cost = decision === "mislead" ? 2 : 3;
      if (room.influencePoints >= cost) {
        room.influencePoints -= cost;
        observation = await applyClueInfluence(observation, clueData, decision, room.caseData);
        sendToPlayer(criminal, {
          type: "INFLUENCE_UPDATE",
          influencePoints: room.influencePoints,
          interventionCounts: room.interventionCounts,
        });
      }
    }

    room.examinedClues.push({ description: clueData.description, observation });
    decrementQuestions(room);
    sendToPlayer(criminal, {
      type: "DETECTIVE_ACTION_LOG",
      action: "examine", clue: clueData.description, observation,
    });
    ws.send(JSON.stringify({ type: "CLUE_EXAMINED", clueId: clue, observation }));
    broadcastQuestionsUpdate(room);
    return;
  }

  // ── Scene investigation
  if (action === "scene" && location) {
    const aiDetailPromise = investigateScene(location, room.caseData);

    const decision = await waitForInfluenceDecision(room, criminal, {
      actionType: "scene",
      location,
      options: [
        { id: "pass",  label: "Let it play out",            cost: 0 },
        { id: "hide",  label: "Hide a real finding",        cost: 2 },
        { id: "plant", label: "Plant a fake detail",        cost: 3 },
      ],
    });

    let detail = await aiDetailPromise;

    if (decision !== "pass" && room.influencePoints > 0) {
      const cost = decision === "hide" ? 2 : 3;
      if (room.influencePoints >= cost) {
        room.influencePoints -= cost;
        detail = await applySceneInfluence(detail, location, decision, room.caseData);
        sendToPlayer(criminal, {
          type: "INFLUENCE_UPDATE",
          influencePoints: room.influencePoints,
          interventionCounts: room.interventionCounts,
        });
      }
    }

    room.sceneFindings.push({ location, detail });
    decrementQuestions(room);
    sendToPlayer(criminal, {
      type: "DETECTIVE_ACTION_LOG",
      action: "scene", location, detail,
    });
    ws.send(JSON.stringify({ type: "SCENE_INVESTIGATED", location, detail }));
    broadcastQuestionsUpdate(room);
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function decrementQuestions(room) {
  room.questionsRemaining = Math.max(0, room.questionsRemaining - 1);
}

function broadcastQuestionsUpdate(room) {
  const detective = room.isSinglePlayer
    ? room.players[0]
    : getPlayerByRole(room, "detective");
  sendToPlayer(detective, {
    type: "QUESTIONS_UPDATE",
    remaining: room.questionsRemaining,
  });
}

function buildPublicCase(caseData, clues) {
  return {
    victim: caseData.victim,
    location: caseData.location,
    timeOfDeath: caseData.timeOfDeath,
    causeOfDeath: caseData.causeOfDeath,
    weapon: caseData.weapon,
    setting: caseData.setting,
    suspects: caseData.suspects.map((s) => ({
      name: s.name,
      age: s.age,
      role: s.role,
      publicBio: s.publicBio,
      alibi: s.alibi,
    })),
    clues: clues.map((c) => ({ id: c.id, description: c.description })),
  };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─── Start ───────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Detective Game server → http://localhost:${PORT}`);
  console.log(`WebSocket ready on ws://localhost:${PORT}`);
});
