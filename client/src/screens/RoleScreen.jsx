export default function RoleScreen({ send, roomCode }) {
  function pick(role) {
    send({ type: 'SELECT_ROLE', role });
  }

  return (
    <div className="screen">
      <div className="role-screen">
        <div className="label-stamp" style={{ marginBottom: 'var(--sp-4)' }}>
          Room {roomCode}
        </div>
        <h1 style={{ fontSize: '2rem', fontStyle: 'italic' }}>Choose Your Role</h1>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 'var(--sp-3)' }}>
          First to click claims the role. Choose carefully.
        </p>

        <div className="role-cards">
          <button className="role-card" onClick={() => pick('detective')}>
            <span className="role-icon">🔍</span>
            <div className="role-title">Detective</div>
            <p className="role-desc">
              You have 14 questions. Interrogate suspects, examine evidence, investigate the scene.
              Accuse the right killer with the right motive to win.
            </p>
          </button>

          <button className="role-card" onClick={() => pick('criminal')}>
            <span className="role-icon">🃏</span>
            <div className="role-title">Criminal</div>
            <p className="role-desc">
              You know the truth. Plant fake clues, hijack a witness, and watch the
              detective spiral toward the wrong conclusion.
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
