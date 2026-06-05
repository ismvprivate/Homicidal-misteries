import { useState, useRef, useEffect, useCallback } from 'react';

export default function CriminalPanel({ publicCase, actionLog, charges, influence, send, questionsRemaining, registerDispatch }) {
  const [hijackText, setHijackText] = useState('');
  const [interceptData, setInterceptData] = useState(null); // { suspect, topic, timeoutSeconds }
  const [interceptSecondsLeft, setInterceptSecondsLeft] = useState(0);
  const [influenceDecision, setInfluenceDecision] = useState(null); // { actionType, options, ...context, timeoutSeconds }
  const [influenceSecondsLeft, setInfluenceSecondsLeft] = useState(0);
  const feedRef = useRef(null);
  const interceptTimerRef = useRef(null);
  const influenceTimerRef = useRef(null);

  // Auto-scroll live feed
  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [actionLog]);

  // Dispatch handler for WS messages forwarded from App.jsx
  const dispatch = useCallback((msg) => {
    if (msg.type === 'HIJACK_INTERCEPT') {
      setInterceptData({ suspect: msg.suspect, topic: msg.topic });
      setHijackText('');
      setInterceptSecondsLeft(msg.timeoutSeconds || 20);

      clearInterval(interceptTimerRef.current);
      interceptTimerRef.current = setInterval(() => {
        setInterceptSecondsLeft((prev) => {
          if (prev <= 1) {
            clearInterval(interceptTimerRef.current);
            setInterceptData(null);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    if (msg.type === 'HIJACK_INTERCEPT_EXPIRED') {
      clearInterval(interceptTimerRef.current);
      setInterceptData(null);
      setHijackText('');
    }
    if (msg.type === 'CHARGES_UPDATE' && msg.hijackCharge === 0) {
      clearInterval(interceptTimerRef.current);
      setInterceptData(null);
      setHijackText('');
    }

    if (msg.type === 'INFLUENCE_DECISION') {
      // Dismiss any stale decision
      clearInterval(influenceTimerRef.current);
      setInfluenceDecision({
        actionType: msg.actionType,
        options: msg.options,
        suspect: msg.suspect,
        topic: msg.topic,
        clue: msg.clue,
        location: msg.location,
        influencePoints: msg.influencePoints,
        timeoutSeconds: msg.timeoutSeconds,
      });
      setInfluenceSecondsLeft(msg.timeoutSeconds || 15);

      influenceTimerRef.current = setInterval(() => {
        setInfluenceSecondsLeft((prev) => {
          if (prev <= 1) {
            clearInterval(influenceTimerRef.current);
            setInfluenceDecision(null);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    if (msg.type === 'INFLUENCE_EXPIRED') {
      clearInterval(influenceTimerRef.current);
      setInfluenceDecision(null);
    }
    if (msg.type === 'INFLUENCE_UPDATE') {
      clearInterval(influenceTimerRef.current);
      setInfluenceDecision(null);
    }
  }, []);

  useEffect(() => {
    if (registerDispatch) registerDispatch(() => dispatch);
  }, [registerDispatch, dispatch]);

  useEffect(() => {
    return () => {
      clearInterval(interceptTimerRef.current);
      clearInterval(influenceTimerRef.current);
    };
  }, []);

  function plantClue(index) {
    send({ type: 'CRIMINAL_PLANT_CLUE', chargeIndex: index });
  }

  function submitHijackReply() {
    if (!hijackText.trim()) return;
    clearInterval(interceptTimerRef.current);
    send({ type: 'CRIMINAL_HIJACK_REPLY', fakeAnswer: hijackText.trim() });
    setInterceptData(null);
    setHijackText('');
  }

  function submitInfluenceDecision(decision) {
    clearInterval(influenceTimerRef.current);
    send({ type: 'CRIMINAL_INFLUENCE_DECISION', decision });
    setInfluenceDecision(null);
  }

  const currentInfluence = influence?.points ?? 10;
  const interventionCounts = influence?.interventionCounts ?? {};
  const victim = publicCase?.victim;

  // Describe the detective's current action for the influence panel
  function buildActionContext(d) {
    if (!d) return null;
    if (d.actionType === 'interrogate') return { icon: '🗣️', label: `Interrogating ${d.suspect}`, sub: `Topic: ${d.topic}` };
    if (d.actionType === 'examine') return { icon: '🔎', label: 'Examining a clue', sub: d.clue };
    if (d.actionType === 'scene') return { icon: '📍', label: 'Investigating the scene', sub: d.location };
    return null;
  }

  const actionCtx = buildActionContext(influenceDecision);

  return (
    <div className="criminal-panel">
      {/* ── Hijack overlay ── */}
      {interceptData && charges.hijackCharge > 0 && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 100,
          background: 'rgba(0,0,0,0.85)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 'var(--sp-6)',
        }}>
          <div style={{
            background: 'var(--noir-dark)',
            border: '1px solid var(--red)',
            padding: 'var(--sp-8)',
            maxWidth: 520, width: '100%',
            boxShadow: '0 0 40px rgba(139,0,0,0.4)',
          }}>
            <div style={{
              fontSize: '0.6rem', letterSpacing: '0.25em', textTransform: 'uppercase',
              color: 'var(--red-bright)', marginBottom: 'var(--sp-3)',
            }}>
              🎭 Intercept Window — {interceptSecondsLeft}s remaining
            </div>
            <div style={{
              fontFamily: 'var(--font-display)', fontSize: '1.1rem',
              color: 'var(--text-heading)', marginBottom: 'var(--sp-2)',
            }}>
              Detective is asking <span style={{ color: 'var(--amber)' }}>{interceptData.suspect}</span>
            </div>
            <div style={{
              fontSize: '0.78rem', color: 'var(--text-secondary)',
              marginBottom: 'var(--sp-5)',
              background: 'var(--noir-raised)',
              padding: 'var(--sp-3) var(--sp-4)',
              borderLeft: '2px solid var(--amber-dim)',
            }}>
              Topic: {interceptData.topic}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: 'var(--sp-3)' }}>
              Write a fake response that sounds like {interceptData.suspect} — or let the window expire to pass.
            </div>
            <textarea
              className="hijack-input"
              placeholder={`What will ${interceptData.suspect} say...`}
              maxLength={200}
              value={hijackText}
              onChange={(e) => setHijackText(e.target.value)}
              autoFocus
            />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'var(--sp-3)' }}>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                {hijackText.length}/200
              </span>
              <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                <button
                  className="btn btn--ghost"
                  onClick={() => {
                    clearInterval(interceptTimerRef.current);
                    setInterceptData(null);
                    setHijackText('');
                    send({ type: 'CRIMINAL_HIJACK_PASS' });
                  }}
                >
                  Pass
                </button>
                <button
                  className="btn btn--amber"
                  onClick={submitHijackReply}
                  disabled={!hijackText.trim()}
                >
                  Send Fake Answer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Influence decision overlay ── */}
      {influenceDecision && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 90,
          background: 'rgba(0,0,0,0.80)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 'var(--sp-6)',
        }}>
          <div style={{
            background: 'var(--noir-dark)',
            border: '1px solid var(--amber-dim)',
            padding: 'var(--sp-8)',
            maxWidth: 480, width: '100%',
            boxShadow: '0 0 32px rgba(180,140,60,0.25)',
          }}>
            {/* Header */}
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              marginBottom: 'var(--sp-4)',
            }}>
              <div style={{
                fontSize: '0.58rem', letterSpacing: '0.25em', textTransform: 'uppercase',
                color: 'var(--amber)',
              }}>
                ⚡ Influence Window — {influenceSecondsLeft}s
              </div>
              <div style={{
                fontSize: '0.68rem', color: currentInfluence <= 3 ? 'var(--red-bright)' : 'var(--text-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}>
                {currentInfluence} pts remaining
              </div>
            </div>

            {/* What the detective is doing */}
            {actionCtx && (
              <div style={{
                background: 'var(--noir-raised)',
                border: '1px solid var(--noir-border)',
                padding: 'var(--sp-3) var(--sp-4)',
                marginBottom: 'var(--sp-5)',
              }}>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-heading)', marginBottom: 'var(--sp-1)' }}>
                  {actionCtx.icon} {actionCtx.label}
                </div>
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  {actionCtx.sub}
                </div>
              </div>
            )}

            {/* Options */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
              {influenceDecision.options.map((opt) => {
                const canAfford = opt.cost === 0 || currentInfluence >= opt.cost;
                return (
                  <button
                    key={opt.id}
                    onClick={() => submitInfluenceDecision(opt.id)}
                    disabled={!canAfford}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: 'var(--sp-3) var(--sp-4)',
                      background: opt.cost === 0 ? 'var(--noir-surface)' : 'var(--noir-raised)',
                      border: `1px solid ${canAfford ? (opt.cost === 0 ? 'var(--noir-border)' : 'var(--amber-dim)') : 'var(--noir-line)'}`,
                      color: canAfford ? (opt.cost === 0 ? 'var(--text-secondary)' : 'var(--text-heading)') : 'var(--text-muted)',
                      cursor: canAfford ? 'pointer' : 'not-allowed',
                      opacity: canAfford ? 1 : 0.45,
                      fontSize: '0.8rem',
                      transition: 'border-color 0.15s, background 0.15s',
                      textAlign: 'left',
                    }}
                  >
                    <span>{opt.label}</span>
                    {opt.cost > 0 ? (
                      <span style={{ fontSize: '0.68rem', color: canAfford ? 'var(--amber)' : 'var(--text-muted)', marginLeft: 'var(--sp-3)', whiteSpace: 'nowrap' }}>
                        −{opt.cost} pts
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginLeft: 'var(--sp-3)' }}>free</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 'var(--sp-4)', lineHeight: 1.5 }}>
              Window expires in {influenceSecondsLeft}s — no action = let it play out (free).
            </div>
          </div>
        </div>
      )}

      {/* Top bar */}
      <div className="criminal-topbar">
        <div className="panel-title">Criminal's War Room</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-6)' }}>
          {/* Influence points counter */}
          <div className="question-counter">
            <span>Influence</span>
            <span className={`count${currentInfluence <= 3 ? ' low' : ''}`}>
              {currentInfluence}
            </span>
          </div>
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

          {/* Influence system */}
          <div className="power-card" style={{ marginBottom: 'var(--sp-4)', borderColor: currentInfluence <= 3 ? 'var(--red)' : undefined }}>
            <div className="power-title">⚡ Influence System</div>
            <div className="power-desc">
              Every time the detective acts, you get a 15-second window to intervene.
              Deflect or add fake details to testimony (2–3 pts), mislead clue observations,
              redirect suspicion, hide or plant scene details. Intervening on the same suspect
              3+ times may backfire.
            </div>

            {/* Points bar */}
            <div style={{ marginTop: 'var(--sp-3)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--sp-2)' }}>
                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', letterSpacing: '0.1em', textTransform: 'uppercase' }}>Influence Points</span>
                <span style={{ fontSize: '0.78rem', color: currentInfluence <= 3 ? 'var(--red-bright)' : 'var(--amber)', fontVariantNumeric: 'tabular-nums' }}>
                  {currentInfluence} / 10
                </span>
              </div>
              <div style={{
                height: 6, background: 'var(--noir-raised)', borderRadius: 3, overflow: 'hidden',
              }}>
                <div style={{
                  height: '100%',
                  width: `${(currentInfluence / 10) * 100}%`,
                  background: currentInfluence <= 3 ? 'var(--red)' : 'var(--amber)',
                  borderRadius: 3,
                  transition: 'width 0.4s ease',
                }} />
              </div>
            </div>

            {/* Per-suspect intervention counts */}
            {Object.keys(interventionCounts).length > 0 && (
              <div style={{ marginTop: 'var(--sp-3)', display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-2)' }}>
                {Object.entries(interventionCounts).map(([name, count]) => (
                  <span key={name} style={{
                    fontSize: '0.62rem', padding: '2px 6px',
                    background: 'var(--noir-raised)',
                    border: `1px solid ${count >= 3 ? 'var(--red)' : 'var(--noir-border)'}`,
                    color: count >= 3 ? 'var(--red-bright)' : 'var(--text-muted)',
                  }}>
                    {name}: {count}× {count >= 3 ? '⚠' : ''}
                  </span>
                ))}
              </div>
            )}

            {currentInfluence === 0 && (
              <div style={{ marginTop: 'var(--sp-3)', fontSize: '0.72rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                Out of influence — you can only watch now.
              </div>
            )}
          </div>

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
                disabled={(charges.plantedIndices ?? []).includes(0)}
              >
                {(charges.plantedIndices ?? []).includes(0) ? 'Clue #1 Planted ✓' : 'Plant Clue #1'}
              </button>
              <button
                className="btn btn--amber"
                onClick={() => plantClue(1)}
                disabled={(charges.plantedIndices ?? []).includes(1)}
              >
                {(charges.plantedIndices ?? []).includes(1) ? 'Clue #2 Planted ✓' : 'Plant Clue #2'}
              </button>
            </div>
            <div className="power-charges">
              {[...Array(2)].map((_, i) => (
                <span
                  key={i}
                  className={`charge-dot${(charges.plantedIndices ?? []).includes(i) ? ' spent' : ''}`}
                />
              ))}
              {' '}{charges.fakeClueCharges}/2 remaining
            </div>
          </div>

          {/* Hijack witness */}
          <div className="power-card">
            <div className="power-title">🎭 Hijack Witness</div>
            {charges.hijackCharge > 0 ? (
              <div className="power-desc">
                When the detective interrogates a suspect, a 20-second intercept window will appear.
                You'll see exactly who they're asking and the topic — then write a fake answer in character.
                If you don't respond in time, the real answer goes through.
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
