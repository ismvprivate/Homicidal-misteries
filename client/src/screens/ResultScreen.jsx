export default function ResultScreen({ result, role, isSinglePlayer, onPlayAgain }) {
  const {
    correctSuspect,
    correctMotive,
    verdict,
    detectiveScore,
    criminalScore,
    reasoning,
    trueSolution,
    allClues,
    realClueIds,
    misleadingClueIds,
    fakeClueIds,
  } = result;

  const won = correctSuspect && correctMotive;
  const half = correctSuspect && !correctMotive;

  function getClueType(id) {
    if (realClueIds?.includes(id)) return 'real';
    if (fakeClueIds?.includes(id)) return 'planted';
    if (misleadingClueIds?.includes(id)) return 'misleading';
    return 'misleading';
  }

  function getClueTypeLabel(type) {
    if (type === 'real') return 'Real';
    if (type === 'planted') return 'Planted';
    return 'Misleading';
  }

  return (
    <div className="screen" style={{ justifyContent: 'flex-start', paddingTop: 'var(--sp-10)' }}>
      <div className="result-screen">
        {/* Verdict banner */}
        <div className="result-verdict-banner">
          <div className="verdict-label">
            {isSinglePlayer ? 'Case Closed' : 'The Verdict'}
          </div>
          <div className={`verdict-outcome ${won ? 'correct' : 'wrong'}`}>
            {won
              ? isSinglePlayer ? 'You Solved It' : 'Detective Wins'
              : half
              ? 'Close, But No'
              : isSinglePlayer ? 'The Case Went Cold' : 'Criminal Wins'
            }
          </div>
          {won && (
            <div style={{ fontSize: '0.75rem', color: 'var(--amber)', marginTop: 'var(--sp-3)', letterSpacing: '0.1em' }}>
              Correct suspect ✓  Correct motive ✓
            </div>
          )}
          {half && (
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 'var(--sp-3)', letterSpacing: '0.1em' }}>
              Correct suspect ✓  Wrong motive ✗
            </div>
          )}
          {!correctSuspect && (
            <div style={{ fontSize: '0.75rem', color: 'var(--red-bright)', marginTop: 'var(--sp-3)', letterSpacing: '0.1em' }}>
              Wrong suspect ✗
            </div>
          )}
        </div>

        {/* Verdict text */}
        <div className="result-verdict-text">{verdict}</div>

        {/* Scores */}
        {!isSinglePlayer && (
          <div className="scores-grid">
            <div className="score-card">
              <div className="score-role">Detective</div>
              <div className={`score-number${detectiveScore >= 7 ? ' high' : detectiveScore <= 3 ? ' low' : ''}`}>
                {detectiveScore}
              </div>
              <div className="score-label">/ 10</div>
            </div>
            <div className="score-card">
              <div className="score-role">Criminal</div>
              <div className={`score-number${criminalScore >= 7 ? ' high' : criminalScore <= 3 ? ' low' : ''}`}>
                {criminalScore}
              </div>
              <div className="score-label">/ 10</div>
            </div>
          </div>
        )}

        {isSinglePlayer && (
          <div className="scores-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div className="score-card">
              <div className="score-role">Your Score</div>
              <div className={`score-number${detectiveScore >= 7 ? ' high' : detectiveScore <= 3 ? ' low' : ''}`}>
                {detectiveScore}
              </div>
              <div className="score-label">/ 10</div>
            </div>
          </div>
        )}

        {reasoning && (
          <p style={{
            fontSize: '0.78rem',
            color: 'var(--text-secondary)',
            marginBottom: 'var(--sp-8)',
            fontStyle: 'italic',
            lineHeight: 1.65
          }}>
            {reasoning}
          </p>
        )}

        {/* True solution */}
        {trueSolution && (
          <div className="true-solution-reveal">
            <h3>The Truth</h3>
            <div className="case-detail-row" style={{ fontSize: '0.8rem', gap: 'var(--sp-4)', marginBottom: 'var(--sp-3)', display: 'flex' }}>
              <span style={{ minWidth: 80, color: 'var(--amber)', fontWeight: 500 }}>Killer</span>
              <span style={{ color: 'var(--red-bright)', fontWeight: 500 }}>{trueSolution.killerName}</span>
            </div>
            <div className="case-detail-row" style={{ fontSize: '0.8rem', gap: 'var(--sp-4)', marginBottom: 'var(--sp-3)', display: 'flex' }}>
              <span style={{ minWidth: 80, color: 'var(--amber)', fontWeight: 500 }}>Motive</span>
              <span style={{ color: 'var(--text-primary)', lineHeight: 1.6 }}>{trueSolution.motive}</span>
            </div>
            <div className="case-detail-row" style={{ fontSize: '0.8rem', gap: 'var(--sp-4)', display: 'flex' }}>
              <span style={{ minWidth: 80, color: 'var(--amber)', fontWeight: 500 }}>How</span>
              <span style={{ color: 'var(--text-primary)', lineHeight: 1.6 }}>{trueSolution.howTheyDidIt}</span>
            </div>
          </div>
        )}

        {/* Clue reveal */}
        {allClues && allClues.length > 0 && (
          <div>
            <div className="panel-section-title" style={{ marginBottom: 'var(--sp-4)' }}>
              All Evidence — Revealed
            </div>
            <div className="clue-reveal-list">
              {allClues.map((clue) => {
                const type = getClueType(clue.id);
                return (
                  <div key={clue.id} className="clue-reveal-item">
                    <span className={`clue-type-badge ${type}`}>
                      {getClueTypeLabel(type)}
                    </span>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                      {clue.description}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Play again */}
        <div style={{ textAlign: 'center', marginTop: 'var(--sp-10)' }}>
          <button className="btn btn--lg btn--amber" onClick={onPlayAgain}>
            ↺ Play Again
          </button>
        </div>
      </div>
    </div>
  );
}
