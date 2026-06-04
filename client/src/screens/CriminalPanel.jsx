import { useState, useRef, useEffect } from 'react';

export default function CriminalPanel({ publicCase, actionLog, charges, send, questionsRemaining }) {
  const [hijackText, setHijackText] = useState('');
  const [hijackQueued, setHijackQueued] = useState(false);
  const feedRef = useRef(null);

  // Auto-scroll live feed
  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [actionLog]);

  function plantClue(index) {
    send({ type: 'CRIMINAL_PLANT_CLUE', chargeIndex: index });
  }

  function submitHijack() {
    if (!hijackText.trim() || charges.hijackCharge <= 0) return;
    send({ type: 'CRIMINAL_HIJACK', fakeAnswer: hijackText.trim() });
    setHijackQueued(true);
    setHijackText('');
  }

  const victim = publicCase?.victim;

  return (
    <div className="criminal-panel">
      {/* Top bar */}
      <div className="criminal-topbar">
        <div className="panel-title">Criminal's War Room</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-6)' }}>
          <div className="question-counter">
            <span>Questions remaining</span>
            <span className={`count${questionsRemaining < 5 ? ' low' : ''}`}>
              {questionsRemaining}
            </span>
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
            {victim?.name} case
          </div>
        </div>
      </div>

      {/* Left: live feed */}
      <div className="criminal-live-feed" ref={feedRef}>
        <div className="panel-section-title" style={{ marginBottom: 'var(--sp-5)' }}>
          Detective Feed
        </div>

        {actionLog.length === 0 && (
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
            Waiting for the detective to act<span className="loading-dots" />
          </p>
        )}

        {actionLog.map((entry, i) => (
          <div
            key={i}
            className={`live-feed-entry ${entry.action}${entry.wasHijacked ? ' hijacked' : ''}`}
          >
            <div className="feed-action">
              {entry.action === 'interrogate' && `🗣️ Interrogated ${entry.suspect} — ${entry.topic}`}
              {entry.action === 'examine' && `🔎 Examined clue`}
              {entry.action === 'scene' && `📍 Investigated: ${entry.location}`}
              {entry.wasHijacked && ' — HIJACKED ✓'}
            </div>
            {entry.action === 'examine' && (
              <div className="feed-question">{entry.clue}</div>
            )}
            {entry.response && (
              <div className="feed-response">{entry.response}</div>
            )}
            {entry.observation && (
              <div className="feed-response">{entry.observation}</div>
            )}
            {entry.detail && (
              <div className="feed-response">{entry.detail}</div>
            )}
          </div>
        ))}
      </div>

      {/* Right: powers */}
      <div className="criminal-powers">
        <div>
          <h2>Criminal Powers</h2>

          {/* Plant fake clue */}
          <div className="power-card" style={{ marginBottom: 'var(--sp-4)' }}>
            <div className="power-title">🃏 Plant Fake Clue</div>
            <div className="power-desc">
              Inject a pre-generated fake clue into the detective's evidence board.
              It will appear without warning.
            </div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <button
                className="btn btn--amber"
                onClick={() => plantClue(0)}
                disabled={charges.fakeClueCharges <= 0}
              >
                Plant Clue #1
              </button>
              <button
                className="btn btn--amber"
                onClick={() => plantClue(1)}
                disabled={charges.fakeClueCharges <= 0}
              >
                Plant Clue #2
              </button>
            </div>
            <div className="power-charges">
              {[...Array(2)].map((_, i) => (
                <span
                  key={i}
                  className={`charge-dot${i >= charges.fakeClueCharges ? ' spent' : ''}`}
                />
              ))}
              {' '}{charges.fakeClueCharges}/2 remaining
            </div>
          </div>

          {/* Hijack witness */}
          <div className="power-card">
            <div className="power-title">🎭 Hijack Witness</div>
            <div className="power-desc">
              Type a fake response (max 200 chars). The next interrogation will deliver
              your words instead of the real NPC answer.
            </div>
            {charges.hijackCharge > 0 && !hijackQueued ? (
              <>
                <textarea
                  className="hijack-input"
                  placeholder="Type what the suspect will say..."
                  maxLength={200}
                  value={hijackText}
                  onChange={(e) => setHijackText(e.target.value)}
                />
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    {hijackText.length}/200
                  </span>
                  <button
                    className="btn btn--amber"
                    onClick={submitHijack}
                    disabled={!hijackText.trim()}
                  >
                    Queue Hijack
                  </button>
                </div>
              </>
            ) : hijackQueued ? (
              <div style={{
                background: 'rgba(200,149,42,0.1)',
                border: '1px solid var(--amber-dim)',
                padding: 'var(--sp-3) var(--sp-4)',
                fontSize: '0.78rem',
                color: 'var(--amber)'
              }}>
                ✓ Hijack queued — activates on next interrogation
              </div>
            ) : (
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Hijack used
              </div>
            )}
            <div className="power-charges" style={{ marginTop: 'var(--sp-3)' }}>
              <span className={`charge-dot${charges.hijackCharge <= 0 ? ' spent' : ''}`} />
              {' '}{charges.hijackCharge}/1 remaining
            </div>
          </div>
        </div>

        {/* Case overview for quick ref */}
        <div style={{
          background: 'var(--noir-surface)',
          border: '1px solid var(--noir-border)',
          padding: 'var(--sp-4)',
          fontSize: '0.75rem',
          color: 'var(--text-secondary)',
          lineHeight: 1.65
        }}>
          <div className="panel-section-title" style={{ marginBottom: 'var(--sp-3)' }}>
            Case Summary
          </div>
          {publicCase && (
            <>
              <div style={{ marginBottom: 'var(--sp-2)' }}>
                <span style={{ color: 'var(--amber)' }}>Victim: </span>
                {publicCase.victim.name}
              </div>
              <div style={{ marginBottom: 'var(--sp-2)' }}>
                <span style={{ color: 'var(--amber)' }}>Location: </span>
                {publicCase.location}
              </div>
              <div>
                <span style={{ color: 'var(--amber)' }}>Suspects: </span>
                {publicCase.suspects.map((s) => s.name).join(', ')}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
