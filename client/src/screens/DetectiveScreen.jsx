import { useState, useEffect, useRef, useCallback } from 'react';

// step values:
// 'choose_action' | 'choose_suspect' | 'choose_topic' | 'choose_clue' |
// 'choose_location' | 'accuse_suspect' | 'accuse_motive' | 'accuse_confirm'

const TOPICS = [
  { key: 'alibi',                   label: 'Their alibi',               hint: 'Where were they? Do the details hold up?' },
  { key: 'relationshipWithVictim',  label: 'Relationship with victim',  hint: 'How well did they know the victim? Any tension?' },
  { key: 'thatNight',               label: 'What happened that night',  hint: 'Walk me through it — look for inconsistencies.' },
  { key: 'financialMatters',        label: 'Financial matters',         hint: 'Money, inheritance, debt — hidden motives.' },
  { key: 'otherSuspects',           label: "Their view of the others",  hint: 'Who do they point at? Who do they protect?' },
];

const LOCATIONS = [
  { key: 'body',             label: '🩸 The body', },
  { key: 'entryPoints',     label: '🚪 Entry & exit points' },
  { key: 'personalBelongings', label: '💼 Personal belongings' },
];

export default function DetectiveScreen({
  publicCase,
  questionsRemaining,
  interrogationCounts,
  isSinglePlayer,
  send,
  onInterrogated,
  registerDispatch,
}) {
  const [step, setStep] = useState('choose_action');
  const [selectedSuspect, setSelectedSuspect] = useState(null);
  const [selectedClue, setSelectedClue] = useState(null);
  const [clues, setClues] = useState(publicCase.clues || []);
  // newClueIds intentionally not tracked — would expose planted fakes to detective
  const [dialogueLog, setDialogueLog] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [motiveOptions, setMotiveOptions] = useState([]);
  const [selectedMotiveSuspect, setSelectedMotiveSuspect] = useState(null);
  const [selectedMotive, setSelectedMotive] = useState(null);
  const [backfireSuspects, setBackfireSuspects] = useState(new Set());
  const logRef = useRef(null);

  // Register a dispatch function so App.jsx can forward WS messages here
  const dispatch = useCallback((msg) => {
    switch (msg.type) {
      case 'NPC_RESPONSE': {
        setIsLoading(false);
        const topicLabel = TOPICS.find((t) => t.key === selectedTopicRef.current)?.label || '(crack question)';
        addLog({
          type: 'npc',
          speaker: msg.suspectName,
          topic: topicLabel,
          text: msg.response,
        });
        if (onInterrogated) onInterrogated(msg.suspectName);
        // Backfire hint: criminal over-intervened on this suspect
        if (msg.backfireHint) {
          setBackfireSuspects((prev) => new Set([...prev, msg.backfireHint]));
        }
        setStep('choose_action');
        break;
      }
      case 'CLUE_EXAMINED': {
        setIsLoading(false);
        addLog({
          type: 'observation',
          speaker: 'Detective',
          topic: clues.find((c) => c.id === msg.clueId)?.description || 'Clue examination',
          text: msg.observation,
        });
        setStep('choose_action');
        break;
      }
      case 'SCENE_INVESTIGATED': {
        setIsLoading(false);
        const locationLabel = LOCATIONS.find((l) => l.key === msg.location)?.label || msg.location;
        addLog({
          type: 'observation',
          speaker: 'Scene',
          topic: locationLabel,
          text: msg.detail,
        });
        setStep('choose_action');
        break;
      }
      case 'NEW_CLUE_APPEARED': {
        setClues((prev) => {
          if (prev.find((c) => c.id === msg.clue.id)) return prev;
          return [...prev, msg.clue];
        });
        break;
      }
      case 'MOTIVE_OPTIONS': {
        setIsLoading(false);
        setMotiveOptions(msg.motives);
        setStep('accuse_motive');
        break;
      }
      case 'JUDGING_ACCUSATION': {
        setIsLoading(true);
        break;
      }
      case 'LEAD_ANALYSIS': {
        setIsLoading(false);
        addLog({
          type: 'observation',
          speaker: 'Case Analysis',
          topic: 'Detective's notes',
          text: msg.analysis,
        });
        setStep('choose_action');
        break;
      }
    }
  }, [clues, onInterrogated]);

  useEffect(() => {
    if (registerDispatch) registerDispatch(() => dispatch);
  }, [registerDispatch, dispatch]);

  // Track selected topic for logging NPC responses
  const selectedTopicRef = useRef(null);

  // Auto-scroll log
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [dialogueLog]);

  function addLog(entry) {
    setDialogueLog((prev) => [...prev, entry]);
  }

  // ── Actions ─────────────────────────────────────────────────────────────────

  function chooseInterrogate() {
    setStep('choose_suspect');
  }

  function chooseSuspect(name) {
    setSelectedSuspect(name);
    setStep('choose_topic');
  }

  function chooseTopic(topic) {
    selectedTopicRef.current = topic;
    const isCrack = topic === 'crackQuestion';
    setIsLoading(true);
    send({
      type: 'DETECTIVE_CHOICE',
      action: 'interrogate',
      suspect: selectedSuspect,
      topic,
    });
    addLog({
      type: 'action',
      speaker: 'Detective',
      topic: `Interrogating ${selectedSuspect}`,
      text: isCrack
        ? `[Pressed hard on crack question]`
        : TOPICS.find((t) => t.key === topic)?.label || topic,
    });
  }

  function chooseExamine() {
    setStep('choose_clue');
  }

  function chooseClue(clueId) {
    setIsLoading(true);
    const clue = clues.find((c) => c.id === clueId);
    addLog({
      type: 'action',
      speaker: 'Detective',
      topic: 'Examining evidence',
      text: clue?.description || clueId,
    });
    send({ type: 'DETECTIVE_CHOICE', action: 'examine', clue: clueId });
  }

  function chooseScene() {
    setStep('choose_location');
  }

  function chooseLocation(loc) {
    setIsLoading(true);
    const label = LOCATIONS.find((l) => l.key === loc)?.label || loc;
    addLog({
      type: 'action',
      speaker: 'Detective',
      topic: 'Scene investigation',
      text: label,
    });
    send({ type: 'DETECTIVE_CHOICE', action: 'scene', location: loc });
  }

  function analyzeLeads() {
    if (dialogueLog.length === 0) return; // nothing gathered yet — would produce a useless analysis
    setIsLoading(true);
    send({ type: 'DETECTIVE_ANALYZE' });
    addLog({
      type: 'action',
      speaker: 'Detective',
      topic: 'Lead analysis',
      text: 'Reviewing gathered evidence and testimony…',
    });
  }

  function startAccusation() {
    setStep('accuse_suspect');
  }

  function chooseAccuseSuspect(name) {
    setSelectedMotiveSuspect(name);
    setIsLoading(true);
    send({ type: 'REQUEST_MOTIVE_OPTIONS', suspect: name });
  }

  function chooseMotive(motive) {
    setSelectedMotive(motive);
    setStep('accuse_confirm');
  }

  function confirmAccusation() {
    setIsLoading(true);
    send({
      type: 'DETECTIVE_ACCUSE',
      suspect: selectedMotiveSuspect,
      motive: selectedMotive,
    });
  }

  // ── Crack question unlock: available after 2+ interrogations ────────────────
  function crackUnlocked(suspectName) {
    return (interrogationCounts[suspectName] || 0) >= 2;
  }

  const canAccuse = questionsRemaining <= 6; // unlocked after 8+ used (14-6=8)
  const forcedAccuse = questionsRemaining === 0; // no questions left — must accuse

  const victim = publicCase.victim;

  return (
    <div className="detective-layout">
      {/* Top bar */}
      <div className="detective-topbar">
        <div>
          <div className="case-title">The {victim.name} Case</div>
          <div className="victim-info">
            {victim.occupation} · {publicCase.location} · {publicCase.timeOfDeath}
          </div>
        </div>
        <div className="question-counter">
          <span>Questions left</span>
          <span className={`count${questionsRemaining < 5 ? ' low' : ''}`}>
            {questionsRemaining}
          </span>
        </div>
      </div>

      {/* Left panel — case file */}
      <div className="case-file-panel">
        <div>
          <div className="panel-section-title">Victim</div>
          <div className="case-overview">
            <p><strong>{victim.name}</strong>, {victim.age} — {victim.occupation}</p>
            <p>{victim.background}</p>
            <p style={{ marginTop: 'var(--sp-2)' }}>{publicCase.setting}</p>
          </div>
        </div>

        <div>
          <div className="panel-section-title">
            Evidence ({clues.length})
          </div>
          <div className="clue-list">
            {clues.map((clue) => (
              <div key={clue.id} className="clue-item">
                <p>{clue.description}</p>
              </div>
            ))}
            {clues.length === 0 && (
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                No evidence examined yet
              </p>
            )}
          </div>
        </div>

        <div>
          <div className="panel-section-title">Suspects</div>
          <div className="suspect-mini-list">
            {publicCase.suspects.map((s) => (
              <div key={s.name} className="suspect-mini-item">
                <div className="suspect-mini-name">
                  {s.name}
                  {backfireSuspects.has(s.name) && (
                    <span style={{ marginLeft: 6, fontSize: '0.6rem', color: 'var(--red-bright)', letterSpacing: '0.05em' }} title="Something feels off about their responses">
                      ⚠ odd
                    </span>
                  )}
                </div>
                <div className="suspect-mini-role">{s.role}, {s.age}</div>
                {interrogationCounts[s.name] > 0 && (
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                    Interrogated {interrogationCounts[s.name]}×
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right panel — actions + log */}
      <div className="action-panel">
        <div className="action-area">
          {/* Step: choose action */}
          {step === 'choose_action' && !isLoading && (
            <>
              {forcedAccuse ? (
                <>
                  <div className="action-prompt" style={{ color: 'var(--red-bright)' }}>
                    Time's Up — You Must Make Your Accusation
                  </div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 'var(--sp-4)' }}>
                    No questions remain. Make your final accusation now.
                  </p>
                  <button className="action-btn accent-amber" onClick={startAccusation}>
                    <span className="btn-icon">⚖️</span> Make Final Accusation
                  </button>
                </>
              ) : (
                <>
                  <div className="action-prompt">Choose Your Next Move</div>
                  <div className="action-buttons">
                    <button className="action-btn" onClick={chooseInterrogate}>
                      <span className="btn-icon">🗣️</span> Interrogate a Suspect
                    </button>
                    <button className="action-btn" onClick={chooseExamine}>
                      <span className="btn-icon">🔎</span> Examine a Clue
                    </button>
                    <button className="action-btn" onClick={chooseScene}>
                      <span className="btn-icon">📍</span> Investigate the Scene
                    </button>
                    <button
                      className="action-btn"
                      onClick={analyzeLeads}
                      disabled={dialogueLog.length === 0}
                      style={{ borderStyle: 'dashed', color: dialogueLog.length === 0 ? 'var(--text-muted)' : 'var(--text-secondary)', opacity: dialogueLog.length === 0 ? 0.5 : 1 }}
                    >
                      <span className="btn-icon">🧠</span>
                      <span>
                        Analyze Your Leads
                        <span style={{ display: 'block', fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {dialogueLog.length === 0 ? 'Gather evidence first' : 'Free — no question used'}
                        </span>
                      </span>
                    </button>
                    {canAccuse && (
                      <button className="action-btn accent-amber" onClick={startAccusation}>
                        <span className="btn-icon">⚖️</span> Make Accusation
                      </button>
                    )}
                    {!canAccuse && (
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', padding: 'var(--sp-3) var(--sp-5)', borderLeft: '1px solid var(--noir-line)' }}>
                        Accusation unlocks after 8 questions used
                      </div>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* Step: choose suspect for interrogation */}
          {step === 'choose_suspect' && (
            <>
              <button className="back-link" onClick={() => setStep('choose_action')}>
                ← Back
              </button>
              <div className="action-prompt">Choose a Suspect to Interrogate</div>
              <div className="action-buttons">
                {publicCase.suspects.map((s) => (
                  <button key={s.name} className="action-btn" onClick={() => chooseSuspect(s.name)}>
                    <span className="btn-icon">👤</span>
                    <span>
                      <strong>{s.name}</strong>
                      <span style={{ color: 'var(--text-muted)', marginLeft: 8, fontSize: '0.75rem' }}>
                        — {s.role}
                      </span>
                      {interrogationCounts[s.name] > 0 && (
                        <span style={{ color: 'var(--text-muted)', marginLeft: 8, fontSize: '0.7rem' }}>
                          ({interrogationCounts[s.name]}×)
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Step: choose topic */}
          {step === 'choose_topic' && (
            <>
              <button className="back-link" onClick={() => { selectedTopicRef.current = null; setStep('choose_suspect'); }}>
                ← Choose different suspect
              </button>
              <div className="action-prompt">
                Interrogating <strong style={{ color: 'var(--amber)' }}>{selectedSuspect}</strong> — choose topic
              </div>
              <div className="action-buttons">
                {TOPICS.map((t) => (
                  <button key={t.key} className="action-btn" onClick={() => chooseTopic(t.key)}>
                    <span className="btn-icon">❓</span>
                    <span>
                      {t.label}
                      {t.hint && (
                        <span style={{ display: 'block', fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {t.hint}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
                {crackUnlocked(selectedSuspect) && (
                  <button
                    className="action-btn crack-btn"
                    onClick={() => chooseTopic('crackQuestion')}
                  >
                    <span className="btn-icon">💀</span> Press harder…
                  </button>
                )}
              </div>

              {/* Show public bio */}
              {(() => {
                const s = publicCase.suspects.find((x) => x.name === selectedSuspect);
                return s ? (
                  <div style={{
                    background: 'var(--noir-surface)',
                    border: '1px solid var(--noir-border)',
                    padding: 'var(--sp-4)',
                    marginTop: 'var(--sp-4)',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    lineHeight: 1.65
                  }}>
                    <div style={{ color: 'var(--amber)', fontSize: '0.65rem', letterSpacing: '0.15em', textTransform: 'uppercase', marginBottom: 'var(--sp-2)' }}>Profile</div>
                    <p>{s.publicBio}</p>
                    <p style={{ marginTop: 'var(--sp-2)', color: 'var(--text-muted)' }}>
                      Alibi: {s.alibi}
                    </p>
                  </div>
                ) : null;
              })()}
            </>
          )}

          {/* Step: choose clue */}
          {step === 'choose_clue' && (
            <>
              <button className="back-link" onClick={() => setStep('choose_action')}>
                ← Back
              </button>
              <div className="action-prompt">Choose a Clue to Examine</div>
              <div className="action-buttons">
                {clues.map((clue) => (
                  <button key={clue.id} className="action-btn" onClick={() => chooseClue(clue.id)}>
                    <span className="btn-icon">📌</span>
                    <span style={{ fontSize: '0.78rem', lineHeight: 1.5 }}>{clue.description}</span>
                  </button>
                ))}
                {clues.length === 0 && (
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                    No clues available yet
                  </p>
                )}
              </div>
            </>
          )}

          {/* Step: choose location */}
          {step === 'choose_location' && (
            <>
              <button className="back-link" onClick={() => setStep('choose_action')}>
                ← Back
              </button>
              <div className="action-prompt">What Do You Investigate?</div>
              <div className="action-buttons">
                {LOCATIONS.map((loc) => (
                  <button key={loc.key} className="action-btn" onClick={() => chooseLocation(loc.key)}>
                    <span className="btn-icon">{loc.label.split(' ')[0]}</span>
                    {loc.label.split(' ').slice(1).join(' ')}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Accusation flow */}
          {step === 'accuse_suspect' && (
            <>
              <button className="back-link" onClick={() => setStep('choose_action')}>
                ← Cancel
              </button>
              <div className="action-prompt" style={{ color: 'var(--amber)' }}>
                ⚖️ Make Accusation — Choose the Suspect
              </div>
              <div className="action-buttons">
                {publicCase.suspects.map((s) => (
                  <button
                    key={s.name}
                    className="action-btn accent-amber"
                    onClick={() => chooseAccuseSuspect(s.name)}
                  >
                    <span className="btn-icon">👤</span>
                    {s.name}
                    <span style={{ color: 'var(--text-muted)', marginLeft: 8, fontSize: '0.75rem' }}>
                      — {s.role}
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 'accuse_motive' && !isLoading && (
            <>
              <button className="back-link" onClick={() => setStep('accuse_suspect')}>
                ← Change suspect
              </button>
              <div className="action-prompt" style={{ color: 'var(--amber)' }}>
                Accusing <strong>{selectedMotiveSuspect}</strong> — Choose the Motive
              </div>
              <div className="action-buttons">
                {motiveOptions.map((motive, i) => (
                  <button
                    key={i}
                    className="action-btn accent-amber"
                    onClick={() => chooseMotive(motive)}
                    style={{ textAlign: 'left' }}
                  >
                    <span className="btn-icon">⚖️</span>
                    <span style={{ fontSize: '0.82rem', lineHeight: 1.5 }}>{motive}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {step === 'accuse_confirm' && (
            <>
              <div className="action-prompt" style={{ color: 'var(--red-bright)' }}>
                Confirm Your Accusation
              </div>
              <div className="selected-accusation-summary">
                <div className="summary-row">
                  <span className="summary-label">Suspect</span>
                  <span style={{ color: 'var(--text-primary)' }}>{selectedMotiveSuspect}</span>
                </div>
                <div className="summary-row">
                  <span className="summary-label">Motive</span>
                  <span style={{ color: 'var(--text-primary)' }}>{selectedMotive}</span>
                </div>
              </div>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: 'var(--sp-5)' }}>
                This cannot be undone. Are you certain?
              </p>
              <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                <button className="btn btn--amber btn--lg" onClick={confirmAccusation} disabled={isLoading}>
                  {isLoading ? <span>Judging<span className="loading-dots" /></span> : 'Confirm Accusation'}
                </button>
                <button className="btn btn--ghost" onClick={() => setStep('choose_action')} disabled={isLoading}>
                  Cancel
                </button>
              </div>
            </>
          )}

          {/* Loading state */}
          {isLoading && step !== 'accuse_confirm' && (
            <div className="thinking-indicator">
              <span>…</span>
              <span className="loading-dots" style={{ letterSpacing: 0 }} />
            </div>
          )}
        </div>

        {/* Dialogue log */}
        {dialogueLog.length > 0 && (
          <div className="dialogue-log" ref={logRef}>
            {dialogueLog.map((entry, i) => (
              <div key={i} className={`log-entry${entry.type === 'observation' ? ' observation' : ''}`}>
                <div className="log-speaker">{entry.speaker}</div>
                {entry.topic && <div className="log-topic">{entry.topic}</div>}
                <div className="log-text">{entry.text}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
