import { useState, useEffect } from 'react';

const READ_TIME = 60; // seconds before "I'm Ready" unlocks

export default function CriminalSetup({ secretCase, publicCase, send }) {
  const [selected, setSelected] = useState([]);
  const [secondsLeft, setSecondsLeft] = useState(READ_TIME);
  const [generating, setGenerating] = useState(false);

  const innocents = secretCase.suspects.filter((s) => !s.isGuilty);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  function toggleSuspect(name) {
    setSelected((prev) => {
      if (prev.includes(name)) return prev.filter((n) => n !== name);
      if (prev.length >= 2) return prev; // max 2
      return [...prev, name];
    });
  }

  function handleReady() {
    if (selected.length !== 2 || secondsLeft > 0) return;
    setGenerating(true);
    send({ type: 'CRIMINAL_READY', fakeClueSuspects: selected });
  }

  const victim = secretCase.victim;
  const sol = secretCase.trueSolution;

  return (
    <div className="screen" style={{ justifyContent: 'flex-start', paddingTop: 'var(--sp-8)' }}>
      <div style={{ width: '100%', maxWidth: 900 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--sp-6)' }}>
          <div>
            <div className="label-stamp">Classified — Criminal Eyes Only</div>
            <h1 style={{ fontSize: '1.8rem', fontStyle: 'italic', marginTop: 'var(--sp-3)' }}>
              The Secret Case File
            </h1>
          </div>
          {secondsLeft > 0 && (
            <div className="ready-timer">
              Read time: <span>{secondsLeft}s</span>
            </div>
          )}
        </div>

        <div className="criminal-setup">
          {/* Left: full secret case */}
          <div className="secret-case-file">
            <h2>⚠ The Truth</h2>

            <div className="case-detail-row">
              <span className="detail-label">Victim</span>
              <span className="detail-value">
                {victim.name}, {victim.age} — {victim.occupation}
              </span>
            </div>
            <div className="case-detail-row">
              <span className="detail-label">Background</span>
              <span className="detail-value">{victim.background}</span>
            </div>
            <div className="case-detail-row">
              <span className="detail-label">Location</span>
              <span className="detail-value">{secretCase.location}</span>
            </div>
            <div className="case-detail-row">
              <span className="detail-label">Time</span>
              <span className="detail-value">{secretCase.timeOfDeath}</span>
            </div>
            <div className="case-detail-row">
              <span className="detail-label">Method</span>
              <span className="detail-value">{secretCase.causeOfDeath}</span>
            </div>
            <div className="case-detail-row">
              <span className="detail-label">Weapon</span>
              <span className="detail-value">{secretCase.weapon}</span>
            </div>

            <div className="secret-section">
              <h3>The Killer</h3>
              <div className="case-detail-row">
                <span className="detail-label">Who</span>
                <span className="detail-value" style={{ color: 'var(--red-bright)', fontWeight: 500 }}>
                  {sol.killerName}
                </span>
              </div>
              <div className="case-detail-row">
                <span className="detail-label">Motive</span>
                <span className="detail-value">{sol.motive}</span>
              </div>
              <div className="case-detail-row">
                <span className="detail-label">How</span>
                <span className="detail-value">{sol.howTheyDidIt}</span>
              </div>
              <div className="case-detail-row">
                <span className="detail-label">Slip-up</span>
                <span className="detail-value" style={{ color: 'var(--amber)' }}>
                  {sol.whatTheyDontKnow}
                </span>
              </div>
            </div>

            <div className="secret-section">
              <h3>All Suspects — Secret Truths</h3>
              {secretCase.suspects.map((s) => (
                <div key={s.name} className={`suspect-truth-item${s.isGuilty ? ' is-guilty' : ''}`}>
                  <div className="suspect-name">
                    {s.name}
                    {s.isGuilty && <span className="guilty-badge">KILLER</span>}
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'var(--font-body)', fontWeight: 400 }}>
                      — {s.role}
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginBottom: 'var(--sp-2)' }}>
                    {s.secretTruth}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    <strong style={{ color: 'var(--amber-dim)' }}>Crack topic:</strong> {s.crackQuestion}
                  </div>
                </div>
              ))}
            </div>

            <div className="secret-section">
              <h3>Real Clues (Detective will see these)</h3>
              {secretCase.realClues.map((c) => (
                <div key={c.id} style={{
                  background: 'var(--card-paper)', color: 'var(--card-text)',
                  padding: 'var(--sp-3) var(--sp-4)', marginBottom: 'var(--sp-2)',
                  fontSize: '0.75rem', lineHeight: 1.55, borderTop: '2px solid var(--amber)'
                }}>
                  {c.description}
                  <div style={{ color: 'var(--card-faded)', marginTop: '4px', fontSize: '0.65rem' }}>
                    Points to: {c.pointsTo}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right: fake clue target selection */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
            <div className="fake-target-selector">
              <h2>Plant Fake Evidence</h2>
              <p>
                Choose 2 innocent suspects. The AI will fabricate a fake clue
                pointing toward each one. The detective will never know which clues are real.
              </p>

              <div className="target-suspect-list">
                {innocents.map((s) => (
                  <button
                    key={s.name}
                    className={`target-suspect-btn${selected.includes(s.name) ? ' selected' : ''}`}
                    onClick={() => toggleSuspect(s.name)}
                  >
                    <span>
                      <strong>{s.name}</strong>
                      <span style={{ color: 'var(--text-muted)', marginLeft: '8px', fontSize: '0.72rem' }}>
                        {s.role}
                      </span>
                    </span>
                    {selected.includes(s.name) && <span className="check">✓</span>}
                  </button>
                ))}
              </div>

              {secondsLeft > 0 ? (
                <p className="ready-timer">
                  You must read for at least <span>{secondsLeft}s</span> before continuing
                </p>
              ) : (
                <button
                  className="btn btn--lg btn--full btn--amber"
                  onClick={handleReady}
                  disabled={selected.length !== 2 || generating}
                >
                  {generating
                    ? <span>Generating fake clues<span className="loading-dots" /></span>
                    : "I'm Ready — Start the Investigation"
                  }
                </button>
              )}
            </div>

            <div style={{
              background: 'var(--noir-surface)',
              border: '1px solid var(--noir-border)',
              padding: 'var(--sp-5)',
              fontSize: '0.75rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.7
            }}>
              <p style={{ color: 'var(--amber)', marginBottom: 'var(--sp-3)', letterSpacing: '0.1em', textTransform: 'uppercase', fontSize: '0.65rem' }}>
                Your Powers
              </p>
              <p style={{ marginBottom: 'var(--sp-3)' }}>
                <strong style={{ color: 'var(--text-primary)' }}>🃏 Plant Fake Clue (×2)</strong><br />
                During the investigation, inject a fake clue into the detective's evidence board. No warning given.
              </p>
              <p>
                <strong style={{ color: 'var(--text-primary)' }}>🎭 Hijack Witness (×1)</strong><br />
                Type a fake NPC answer (max 200 chars). The next interrogation will deliver your words instead of the real response.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
