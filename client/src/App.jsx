import { useState, useCallback } from 'react';
import './App.css';
import { useWebSocket } from './hooks/useWebSocket';
import HomeScreen from './screens/HomeScreen';
import RoleScreen from './screens/RoleScreen';
import CriminalSetup from './screens/CriminalSetup';
import CriminalPanel from './screens/CriminalPanel';
import DetectiveScreen from './screens/DetectiveScreen';
import ResultScreen from './screens/ResultScreen';

// screen values:
// 'home' | 'waiting_join' | 'role_select' | 'generating' |
// 'criminal_setup' | 'criminal_panel' | 'detective' | 'result'

export default function App() {
  const [screen, setScreen] = useState('home');
  const [role, setRole] = useState(null);             // 'criminal' | 'detective'
  const [roomCode, setRoomCode] = useState(null);
  const [isSinglePlayer, setIsSinglePlayer] = useState(false);
  const [publicCase, setPublicCase] = useState(null);
  const [secretCase, setSecretCase] = useState(null); // criminal only
  const [questionsRemaining, setQuestionsRemaining] = useState(14);
  const [interrogationCounts, setInterrogationCounts] = useState({});
  const [actionLog, setActionLog] = useState([]);     // criminal's live feed
  const [charges, setCharges] = useState({ fakeClueCharges: 2, hijackCharge: 1, plantedIndices: [] });
  const [influence, setInfluence] = useState({ points: 10, interventionCounts: {} });
  const [gameResult, setGameResult] = useState(null);
  const [error, setError] = useState(null);

  const [detectiveDispatch, setDetectiveDispatch] = useState(null);
  const [criminalDispatch, setCriminalDispatch] = useState(null);

  const handleMessage = useCallback((msg) => {
    setError(null);

    switch (msg.type) {
      case 'ROOM_CREATED':
        setRoomCode(msg.roomCode);
        if (msg.singlePlayer) {
          setRole('detective');
          setIsSinglePlayer(true);
          setScreen('generating');
        } else {
          setScreen('waiting_join');
        }
        break;

      case 'PLAYER_JOINED':
        // Host sees someone joined — keep waiting for PHASE_CHANGE
        break;

      case 'PHASE_CHANGE':
        if (msg.phase === 'role_select') setScreen('role_select');
        break;

      case 'ROLE_ASSIGNED':
        setRole(msg.role);
        setScreen('generating');
        break;

      case 'GENERATING_CASE':
        setScreen('generating');
        break;

      case 'CASE_GENERATED':
        setPublicCase(msg.publicCase);
        if (msg.secretCase) {
          setSecretCase(msg.secretCase);
          setScreen('criminal_setup');
        }
        // detective stays on 'generating' until GAME_START
        break;

      case 'GAME_START':
        setPublicCase(msg.publicCase);
        setQuestionsRemaining(14);
        setInterrogationCounts({});
        setActionLog([]);
        if (role === 'criminal') {
          setScreen('criminal_panel');
        } else {
          setScreen('detective');
        }
        break;

      case 'QUESTIONS_UPDATE':
        setQuestionsRemaining(msg.remaining);
        break;

      case 'DETECTIVE_ACTION_LOG':
        setActionLog((prev) => [...prev, msg]);
        break;

      case 'GAME_OVER':
        setGameResult(msg.result);
        setScreen('result');
        break;

      case 'ERROR':
        setError(msg.message);
        break;

      // Forwarded to DetectiveScreen
      case 'NPC_RESPONSE':
      case 'CLUE_EXAMINED':
      case 'SCENE_INVESTIGATED':
      case 'NEW_CLUE_APPEARED':
      case 'MOTIVE_OPTIONS':
      case 'JUDGING_ACCUSATION':
      case 'LEAD_ANALYSIS':
        if (detectiveDispatch) detectiveDispatch(msg);
        break;

      // Forwarded to CriminalPanel
      case 'HIJACK_INTERCEPT':
      case 'HIJACK_INTERCEPT_EXPIRED':
      case 'INFLUENCE_DECISION':
      case 'INFLUENCE_EXPIRED':
        if (criminalDispatch) criminalDispatch(msg);
        break;

      case 'INFLUENCE_UPDATE':
        setInfluence({ points: msg.influencePoints, interventionCounts: msg.interventionCounts ?? {} });
        if (criminalDispatch) criminalDispatch(msg);
        break;

      // CHARGES_UPDATE goes to both panels (criminal sees charge change, detective panel doesn't use it)
      case 'CHARGES_UPDATE':
        setCharges({
          fakeClueCharges: msg.fakeClueCharges,
          hijackCharge: msg.hijackCharge,
          plantedIndices: msg.plantedIndices ?? [],
        });
        if (criminalDispatch) criminalDispatch(msg);
        break;

    }
  }, [role, detectiveDispatch, criminalDispatch]);

  const { send, connected } = useWebSocket(handleMessage);

  // Update interrogation counts when detective acts
  const handleInterrogationCount = useCallback((suspect) => {
    setInterrogationCounts((prev) => ({
      ...prev,
      [suspect]: (prev[suspect] || 0) + 1,
    }));
  }, []);

  const handlePlayAgain = useCallback(() => {
    setScreen('home');
    setRole(null);
    setRoomCode(null);
    setIsSinglePlayer(false);
    setPublicCase(null);
    setSecretCase(null);
    setQuestionsRemaining(14);
    setInterrogationCounts({});
    setActionLog([]);
    setCharges({ fakeClueCharges: 2, hijackCharge: 1, plantedIndices: [] });
    setInfluence({ points: 10, interventionCounts: {} });
    setGameResult(null);
    setError(null);
  }, []);

  return (
    <div className="game-root">
      {error && (
        <div className="error-banner">{error}</div>
      )}

      {screen === 'home' && (
        <HomeScreen send={send} connected={connected} />
      )}

      {screen === 'waiting_join' && (
        <WaitingScreen
          roomCode={roomCode}
          message="Waiting for the second player to join..."
        />
      )}

      {screen === 'role_select' && (
        <RoleScreen send={send} roomCode={roomCode} />
      )}

      {screen === 'generating' && (
        <WaitingScreen
          roomCode={roomCode}
          message="Generating the case"
          showDots
        />
      )}

      {screen === 'criminal_setup' && secretCase && (
        <CriminalSetup
          secretCase={secretCase}
          publicCase={publicCase}
          send={send}
        />
      )}

      {screen === 'criminal_panel' && (
        <CriminalPanel
          publicCase={publicCase}
          actionLog={actionLog}
          charges={charges}
          influence={influence}
          send={send}
          questionsRemaining={questionsRemaining}
          registerDispatch={setCriminalDispatch}
        />
      )}

      {screen === 'detective' && publicCase && (
        <DetectiveScreen
          publicCase={publicCase}
          questionsRemaining={questionsRemaining}
          interrogationCounts={interrogationCounts}
          isSinglePlayer={isSinglePlayer}
          send={send}
          onInterrogated={handleInterrogationCount}
          registerDispatch={setDetectiveDispatch}
        />
      )}

      {screen === 'result' && gameResult && (
        <ResultScreen
          result={gameResult}
          role={role}
          isSinglePlayer={isSinglePlayer}
          onPlayAgain={handlePlayAgain}
        />
      )}
    </div>
  );
}

function WaitingScreen({ roomCode, message, showDots }) {
  return (
    <div className="screen waiting-screen">
      <div className="label-stamp" style={{ marginBottom: 'var(--sp-6)' }}>
        Case No. {roomCode || '—'}
      </div>
      <p className="status-text">
        {message}{showDots && <span className="loading-dots" />}
      </p>
    </div>
  );
}
