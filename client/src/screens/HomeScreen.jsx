import { useState } from 'react';

export default function HomeScreen({ send, connected }) {
  const [joinCode, setJoinCode] = useState('');
  const [mode, setMode] = useState(null); // null | 'join'

  function handleCreateRoom() {
    send({ type: 'CREATE_ROOM' });
  }

  function handleSinglePlayer() {
    send({ type: 'CREATE_SINGLE_PLAYER' });
  }

  function handleJoin(e) {
    e.preventDefault();
    if (joinCode.trim().length !== 4) return;
    send({ type: 'JOIN_ROOM', roomCode: joinCode.trim().toUpperCase() });
  }

  return (
    <div className="screen">
      <div className="home-screen">
        <h1 className="game-title">Homicidal<br />Mysteries</h1>
        <p className="game-subtitle">A Murder Mystery Game</p>

        {!connected && (
          <div className="error-banner" style={{ marginBottom: 'var(--sp-6)' }}>
            Connecting to server<span className="loading-dots" />
          </div>
        )}

        <div className="mode-buttons">
          <button
            className="btn btn--lg btn--full"
            onClick={handleSinglePlayer}
            disabled={!connected}
          >
            ⬛ Single Player
          </button>

          <button
            className="btn btn--lg btn--full btn--amber"
            onClick={handleCreateRoom}
            disabled={!connected}
          >
            ✦ Create Room
          </button>

          {mode !== 'join' ? (
            <button
              className="btn btn--lg btn--full btn--ghost"
              onClick={() => setMode('join')}
              disabled={!connected}
            >
              ↗ Join Room
            </button>
          ) : (
            <form className="room-join" onSubmit={handleJoin}>
              <input
                className="noir-input"
                type="text"
                placeholder="ROOM"
                maxLength={4}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                autoFocus
                spellCheck={false}
              />
              <button
                className="btn btn--amber"
                type="submit"
                disabled={joinCode.length !== 4}
              >
                Join
              </button>
            </form>
          )}
        </div>

        <div className="divider" />

        <p style={{
          fontSize: '0.7rem',
          color: 'var(--text-muted)',
          letterSpacing: '0.05em',
          lineHeight: '1.7'
        }}>
          Two players. One murder. One truth.<br />
          Criminal vs Detective. Who wins?
        </p>
      </div>
    </div>
  );
}
