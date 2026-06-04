# 🕵️ AI Detective Game — Claude Code Brief

## What we're building

A two-player web game where one player is the **Criminal** and the other is the **Detective**. The AI generates a dark, intriguing murder case. The Criminal knows the full truth and can sabotage the investigation. The Detective navigates via buttons to interrogate suspects and solve the case before running out of questions.

Supports **single player** (Detective vs AI only) and **two-device multiplayer** (Criminal on one device, Detective on the other).

---

## Tech Stack

- **Frontend**: React (Vite)
- **Backend**: Node.js + Express + WebSocket (ws library) — for two-device multiplayer
- **AI**: Anthropic Claude API (`claude-sonnet-4-20250514`) — for case generation and NPC dialogue
- **Styling**: Pure CSS with CSS variables — dark, cinematic, noir aesthetic
- **No database** — game state lives in memory on the server per room session

---

## File Structure

```
detective-game/
├── server/
│   ├── index.js          # Express + WebSocket server
│   ├── gameState.js      # Room/game state management
│   └── aiService.js      # All Anthropic API calls
├── client/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── screens/
│   │   │   ├── HomeScreen.jsx        # Create/join room
│   │   │   ├── RoleScreen.jsx        # Pick Criminal or Detective
│   │   │   ├── CriminalSetup.jsx     # Criminal reads secret case, tweaks details
│   │   │   ├── CriminalPanel.jsx     # Criminal watches live + plants fake clues
│   │   │   ├── DetectiveScreen.jsx   # Main investigation UI
│   │   │   └── ResultScreen.jsx      # End game reveal
│   │   ├── components/
│   │   │   ├── CaseFile.jsx          # Public case info display
│   │   │   ├── SuspectCard.jsx
│   │   │   ├── ClueList.jsx
│   │   │   ├── DialogueBox.jsx       # NPC response display
│   │   │   └── ActionButtons.jsx     # Button-driven navigation
│   │   └── hooks/
│   │       └── useWebSocket.js
│   └── index.html
└── .env                  # ANTHROPIC_API_KEY
```

---

## Game Flow

### Phase 1 — Room Creation
- Player A opens the app, clicks "Create Room" → gets a 4-letter room code (e.g. `WOLF`)
- Player B enters the code to join
- Single player mode: one player, Detective only, Criminal is fully AI-controlled

### Phase 2 — Role Selection
- First player to join picks their role: Criminal or Detective
- Second player gets the remaining role
- In single player, role screen is skipped — player is always Detective

### Phase 3 — Case Generation (AI)
Server calls the AI with this system prompt:

```
You are a crime novelist. Generate a murder mystery case in JSON format.
The case must be morally dark, psychologically complex, and genuinely surprising.
Avoid clichés. Make the motive human and believable — greed, betrayal, obsession, 
desperation. The guilty suspect must have a real reason that makes sense.
Every innocent suspect must also have something suspicious about them — 
a secret, a lie, a reason to seem guilty. This is critical for balance.

Return ONLY valid JSON, no markdown, no explanation.

{
  "victim": {
    "name": "string",
    "age": number,
    "occupation": "string",
    "background": "string — 2 sentences, dark or interesting"
  },
  "location": "string — specific and atmospheric",
  "timeOfDeath": "string",
  "causeOfDeath": "string — specific method",
  "weapon": "string",
  "trueSolution": {
    "killerName": "string",
    "motive": "string — detailed, psychologically real, 3-4 sentences",
    "howTheyDidIt": "string — step by step, 3-4 sentences",
    "whatTheyDontKnow": "string — one detail the killer thinks is hidden but isn't"
  },
  "suspects": [
    {
      "name": "string",
      "age": number,
      "role": "string — relationship to victim",
      "isGuilty": boolean,
      "publicBio": "string — what Detective sees, 2 sentences",
      "secretTruth": "string — what AI knows, used to answer questions consistently. 3-4 sentences. If innocent, include their real secret that makes them look suspicious.",
      "alibi": "string — their claimed alibi, vague",
      "crackQuestion": "string — the exact topic that makes them slip if asked. Guilty: reveals contradiction. Innocent: reveals their secret but proves innocence.",
      "responses": {
        "alibi": "string — their answer when asked about alibi",
        "relationshipWithVictim": "string — their answer",
        "thatNight": "string — their answer about that night",
        "financialMatters": "string — their answer",
        "otherSuspects": "string — what they say about others"
      }
    }
  ],
  "realClues": [
    {
      "id": "string",
      "description": "string — atmospheric, specific. Does not directly name the killer.",
      "pointsTo": "string — suspect name this clue leans toward"
    }
  ],
  "misleadingClues": [
    {
      "id": "string", 
      "description": "string — real clue that looks suspicious but is innocent"
    }
  ],
  "setting": "string — atmospheric description of the crime scene, 3 sentences"
}
```

Generate exactly 4 suspects (1 guilty, 3 innocent), 3 real clues, 2 misleading clues.

### Phase 4 — Criminal Setup Screen
Criminal sees the full secret case file:
- Victim details
- The true solution (killer, motive, how)
- All suspects with their secret truths
- All clues

Criminal can:
- Read everything for 60 seconds minimum (timer visible)
- Choose which 2 suspects to assign as "fake clue targets" (AI will generate 2 fake clues pointing to them)
- Click "I'm Ready" to start

AI generates 2 fake clues based on Criminal's choices:
```
Generate 2 fake clues for this murder case. 
Each fake clue must look exactly as credible as the real clues — 
same format, same level of detail. 
They should point suspicion toward [SUSPECT_NAME_1] and [SUSPECT_NAME_2].
Return ONLY a JSON array of 2 clue objects: [{id, description}]
```

### Phase 5 — Detective Investigation Screen

**Layout:**
- Top bar: Case name, questions remaining (starts at 14), timer (optional)
- Left panel: Case File (victim, location, time, clues — all mixed real + fake, no labels)
- Right panel: Action area (buttons + NPC dialogue)

**Detective turn structure (all buttons, zero free typing):**

**Step 1 — Choose Action:**
```
[ 🔎 Examine a Clue ]
[ 🗣️ Interrogate a Suspect ]  
[ 📍 Investigate the Scene ]
[ ⚖️ Make Accusation ]  ← only available after 6+ questions used
```

**Step 2a — If Examine Clue:**
- List of all clues as buttons
- Clicking one calls AI: "The detective examines [CLUE]. Give a 2-sentence atmospheric observation. Do not reveal if it's real or fake. Add one subtle detail that may or may not be meaningful."
- Costs 1 question

**Step 2b — If Interrogate Suspect:**
- List of suspect name buttons
- Then list of topic buttons:
```
[ Their alibi ]
[ Relationship with victim ]
[ What happened that night ]
[ Financial matters ]
[ What they think of the other suspects ]
[ [CRACK QUESTION — unlocked after suspect interrogated 2+ times] ]
```
- The crack question button appears as `[ Press harder... ]` — Detective doesn't know what it will trigger
- AI responds as the NPC using their `responses` data + `secretTruth` for consistency
- Guilty suspect on crack question: gives an answer with a clear contradiction to something they said before
- Innocent suspect on crack question: reveals their secret, which explains their suspicious behavior but proves innocence
- Costs 1 question

**Step 2c — If Investigate Scene:**
- 3 location buttons: `[ The body ]` `[ The entry points ]` `[ Personal belongings ]`
- AI returns atmospheric environmental clue — never names the killer directly, but may contain useful context
- Costs 1 question

**Step 3 — Criminal Intervention (parallel, on Criminal's device):**
Criminal's panel shows:
- Live feed of every question Detective asked and every NPC answer
- Two buttons:
```
[ 🃏 Plant Fake Clue ]  ← uses one of 2 fake clue charges
[ 🎭 Hijack Witness ]   ← once per game, Criminal types a fake NPC answer themselves
```
- When Criminal plants a fake clue, it appears in Detective's clue list immediately with no indication it's new
- When Criminal hijacks a witness, the next interrogation response is replaced by whatever Criminal typed (max 200 chars)
- Criminal panel shows charge counts: Fake Clues: 2/2, Hijack: 1/1

### Phase 6 — Accusation

Detective clicks `[ ⚖️ Make Accusation ]`

Screen shows:
- List of suspect buttons — pick one
- Then motive buttons (4 options generated by AI — one real, three plausible fakes)
- Confirm button

AI judges the accusation:
```
The detective accused [SUSPECT] with motive [MOTIVE].
The true killer is [KILLER] with motive [TRUE_MOTIVE].

Evaluate:
- correctSuspect: boolean
- correctMotive: boolean  
- verdict: "string — 3-4 sentences. Dramatic reveal of the truth regardless of outcome. 
   If wrong, explain what actually happened. If right, describe how the killer is caught."
- detectiveScore: number 0-10
- criminalScore: number 0-10
- reasoning: "string — explain the scores"
```

### Phase 7 — Result Screen

Full reveal:
- Verdict (correct/wrong)
- The true story narrated dramatically
- Side by side scores: Detective vs Criminal
- All clues revealed as real or fake
- "Play Again" button (generates new case)

---

## WebSocket Events

```javascript
// Client → Server
{ type: "CREATE_ROOM" }
{ type: "JOIN_ROOM", roomCode: "WOLF" }
{ type: "SELECT_ROLE", role: "criminal" | "detective" }
{ type: "CRIMINAL_READY", fakeClueSuspects: ["name1", "name2"] }
{ type: "DETECTIVE_ACTION", action: "interrogate" | "examine" | "scene" | "accuse" }
{ type: "DETECTIVE_CHOICE", suspect?: string, topic?: string, clue?: string, location?: string }
{ type: "DETECTIVE_ACCUSE", suspect: string, motive: string }
{ type: "CRIMINAL_PLANT_CLUE", chargeIndex: 0 | 1 }
{ type: "CRIMINAL_HIJACK", fakeAnswer: string }

// Server → Client
{ type: "ROOM_CREATED", roomCode: "WOLF" }
{ type: "PLAYER_JOINED" }
{ type: "ROLES_ASSIGNED", yourRole: "criminal" | "detective" }
{ type: "CASE_GENERATED", publicCase: {...}, secretCase: {...} } // secretCase only to criminal
{ type: "FAKE_CLUES_READY" }
{ type: "GAME_START" }
{ type: "NPC_RESPONSE", suspectName: string, response: string }
{ type: "CLUE_EXAMINED", observation: string }
{ type: "SCENE_INVESTIGATED", detail: string }
{ type: "NEW_CLUE_APPEARED", clue: {id, description} } // when criminal plants
{ type: "HIJACK_ACTIVE" } // tells criminal their next hijack is queued
{ type: "QUESTIONS_UPDATE", remaining: number }
{ type: "GAME_OVER", result: {...} }
```

---

## AI Prompting Rules (Critical)

**NPC dialogue rules — pass these in every interrogation call:**
```
You are playing [SUSPECT_NAME] in a murder mystery game.
Their secret truth: [SECRET_TRUTH]
Their alibi: [ALIBI]
The true killer is [KILLER_NAME] — if you are not the killer, you don't know who did it.

Rules:
- Answer only the specific question asked. Never volunteer extra information.
- Be vague, guarded, slightly defensive — everyone has something to hide.
- If you are guilty: answer consistently but avoid the exact topic of [CRACK_QUESTION]. 
  If asked about it directly, give an answer that subtly contradicts something you said before.
- If you are innocent: you have your own secret. Protect it. If pressed on it, 
  eventually crack and reveal it — but make clear it has nothing to do with the murder.
- Keep answers to 3-4 sentences max.
- Never be obviously guilty or obviously innocent. Stay in the grey zone.
- Tone: tense, real, human. No theatrical villain behavior.
```

**Case generation quality rules — always include in the generation prompt:**
```
The case must feel like a real crime novel, not a game puzzle.
- The motive must be something a real person could feel: financial desperation, 
  obsessive love, years of silent humiliation, protecting someone else
- At least one innocent suspect must have a secret almost as dark as the real crime
- The victim must not be purely innocent — they should have done something 
  that explains why multiple people might have wanted them dead
- The location must be specific and atmospheric — not just "a mansion" 
  but "a converted industrial loft in the Navigli district of Milan"
- The murder method must be clever and specific — something that 
  required planning, not a random act of violence
```

---

## UI Design Direction

Dark, cinematic noir. Think crime thriller film poster meets old police evidence board.

- **Background**: Near-black `#0d0d0d` with subtle paper texture overlay
- **Accent color**: Deep blood red `#8B0000` for key UI elements, buttons, highlights
- **Secondary accent**: Aged amber/sepia `#C8952A` for evidence labels, timestamps
- **Font display**: `Playfair Display` — for case titles, suspect names, section headers
- **Font body**: `IBM Plex Mono` — for clues, NPC dialogue, case file text (gives evidence/typewriter feel)
- **Clue cards**: Look like physical evidence tags — slightly off-white `#F5F0E8`, dark text, red corner stamp
- **Suspect cards**: Dark with a faded photo placeholder, red "SUSPECT" stamp
- **Buttons**: Minimal, bordered in red or amber, uppercase lettering, subtle hover glow
- **Transitions**: Slow fade-ins, nothing bouncy — everything feels weighted and serious
- **Criminal panel**: Slightly different color temperature — cooler, darker, more sinister feel
- **Question counter**: Displayed like a stamped number on an evidence form, turns red when below 5

---

## Single Player Mode

If player selects single player:
- No WebSocket needed — everything runs client-side
- Criminal role is fully automated — AI auto-generates the 2 fake clue choices
- Criminal never intervenes (no hijack, no planted clues mid-game) — only the pre-generated fake clues exist
- Same game flow, same UI for Detective
- At result screen, show "You solved it alone" vs "The case went cold"

---

## What to Build First (Suggested Order)

1. Basic React app + Vite setup
2. WebSocket server with room creation/joining
3. AI case generation (aiService.js) — get this working and log the output first
4. Criminal setup screen — display secret case, fake clue selection
5. Detective investigation screen — buttons, question counter, dialogue box
6. NPC interrogation AI calls
7. Criminal panel — live feed + intervention buttons
8. Accusation flow + result screen
9. Single player mode
10. Polish UI to match noir design direction

---

## Environment Variables

```
ANTHROPIC_API_KEY=your_key_here
PORT=3001
```

---

## Notes

- Keep all game state on the server, never trust the client
- The client never receives `secretCase` data — only the Criminal's device gets it via WebSocket
- Fake clues and real clues must be indistinguishable in the UI — same card style, same format
- The `crackQuestion` field never goes to the client — server handles when to trigger it based on interrogation count
- Cap NPC responses at 120 words — keep it tight and tense
