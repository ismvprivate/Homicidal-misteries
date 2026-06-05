const rooms = new Map();

function generateRoomCode() {
  // Exclude I and O to avoid visual confusion with 1 and 0
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function createRoom() {
  let code;
  do {
    code = generateRoomCode();
  } while (rooms.has(code));

  const room = {
    code,
    phase: "waiting", // waiting → role_select → generating → criminal_setup → investigation → result
    players: [],      // [{ id, ws, role: 'criminal'|'detective' }]
    isSinglePlayer: false,

    // Case data
    caseData: null,   // full case — server-side only, never sent to detective
    publicCase: null, // detective-visible info
    allClues: [],     // real + misleading + fake clues, mixed together

    // Fake clues
    fakeClues: [],         // the 2 generated fake clues
    plantedClues: [],      // fake clues planted mid-game by criminal

    // Game state
    questionsRemaining: 14,
    interrogationCounts: {}, // suspectName → count
    conversationHistory: {}, // suspectName → [{role, content}]
    examinedClues: [],       // [{ description, observation }]
    sceneFindings: [],       // [{ location, detail }]

    // Criminal powers
    fakeClueChargesRemaining: 2,
    hijackChargeRemaining: 1,
    hijackPending: null, // { resolve, reject, timeout } when intercept is live

    // Criminal influence system
    influencePoints: 10,
    interventionCounts: {}, // suspectName → number of interventions (for backfire hint)
    influencePending: null, // { resolve } when decision window is live
  };

  rooms.set(code, room);
  return room;
}

export function getRoom(code) {
  return rooms.get(code) || null;
}

export function addPlayerToRoom(code, playerId, ws) {
  const room = rooms.get(code);
  if (!room) return { error: "Room not found" };
  if (room.players.length >= 2) return { error: "Room is full" };
  if (room.phase !== "waiting") return { error: "Game has already started" };

  room.players.push({ id: playerId, ws, role: null });
  return { room };
}

export function assignRole(code, playerId, role) {
  const room = rooms.get(code);
  if (!room) return false;
  if (room.players.some((p) => p.role === role && p.id !== playerId)) return false;

  const player = room.players.find((p) => p.id === playerId);
  if (!player) return false;

  player.role = role;
  return true;
}

export function getPlayerByRole(room, role) {
  return room.players.find((p) => p.role === role) || null;
}

export function broadcastToRoom(room, message, excludePlayerId = null) {
  for (const player of room.players) {
    if (player.id !== excludePlayerId && isOpen(player.ws)) {
      player.ws.send(JSON.stringify(message));
    }
  }
}

export function sendToPlayer(player, message) {
  if (player && isOpen(player.ws)) {
    player.ws.send(JSON.stringify(message));
  }
}

export function removePlayer(code, playerId) {
  const room = rooms.get(code);
  if (!room) return;
  room.players = room.players.filter((p) => p.id !== playerId);
  if (room.players.length === 0) {
    rooms.delete(code);
  }
}

function isOpen(ws) {
  return ws && ws.readyState === 1; // WebSocket.OPEN
}
