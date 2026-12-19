import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../supabase';

export default function TvPage() {
  const [players, setPlayers] = useState([]);
  const [gameState, setGameState] = useState({
    phase: 'lobby',
    is_active: false,
    current_game: 'Welcome!',
    current_rules: 'Scan the QR code to join.',
    rule_text: 'Scan the QR code to join.',
    bracket: null,
    last_game_summary: null,
  });

  const joinUrl = `${window.location.origin}/join`;

  async function loadAll() {
    const [{ data: playerRows }, { data: stateRow }] = await Promise.all([
      supabase.from('players').select('*').order('score', { ascending: false }),
      supabase.from('game_state').select('*').eq('id', 1).single(),
    ]);

    if (playerRows) setPlayers(playerRows);
    if (stateRow) setGameState(stateRow);
  }

  useEffect(() => {
    loadAll();

    const channel = supabase
      .channel('tv-room')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_state' }, loadAll)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const isPlaying = Boolean(gameState?.is_active || gameState?.phase === 'playing');
  const sortedPlayers = [...players].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const bracketMatches = Array.isArray(gameState?.bracket) ? gameState.bracket : [];
  const summary = gameState?.last_game_summary;
  const activeRules = gameState?.current_rules || gameState?.rule_text || '';

  return (
    <main
      style={{
        padding: 32,
        fontFamily: 'sans-serif',
        minHeight: '100vh',
        background: '#0b0f17',
        color: '#f8fafc',
      }}
    >
      {!isPlaying ? (
        <section style={{ display: 'grid', gap: 28, maxWidth: 1100, margin: '0 auto' }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
              flexWrap: 'wrap',
              textAlign: 'center',
            }}
          >
            <img
              src="/vegeta_pinnacle.png"
              alt="Trutwein Olympics Logo"
              style={{ width: 96, height: 'auto', borderRadius: 12 }}
            />
            <h1 style={{ margin: 0, fontSize: 44 }}>Trutwein Olympics</h1>
          </header>

          {summary?.gameName && (
            <div
              style={{
                padding: 20,
                borderRadius: 14,
                background: '#1e293b',
                border: '1px solid #334155',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: 14, textTransform: 'uppercase', letterSpacing: 1, color: '#94a3b8' }}>
                Last Game Summary
              </div>
              <h2 style={{ margin: '6px 0 8px', fontSize: 28 }}>{summary.gameName}</h2>
              <p style={{ margin: 0, fontSize: 20 }}>
                Winner(s):{' '}
                <strong>
                  {Array.isArray(summary.winners) && summary.winners.length > 0
                    ? summary.winners.join(', ')
                    : 'TBD'}
                </strong>
                {summary.pointsAwarded ? ` (+${summary.pointsAwarded} pt)` : ''}
                {summary.endedAt ? ` · Ended ${summary.endedAt}` : ''}
              </p>
            </div>
          )}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 24,
              alignItems: 'start',
            }}
          >
            <div
              style={{
                padding: 24,
                borderRadius: 14,
                background: '#111827',
                border: '1px solid #1f2937',
                textAlign: 'center',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'center', background: '#fff', padding: 14, borderRadius: 12, width: 'fit-content', margin: '0 auto' }}>
                <QRCodeSVG value={joinUrl} size={210} />
              </div>
              <p style={{ marginTop: 14, marginBottom: 18 }}>
                Scan to join: <strong>{joinUrl}</strong>
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, justifyContent: 'center' }}>
                {sortedPlayers.map((p) => (
                  <div key={p.id} style={{ width: 104, textAlign: 'center' }}>
                    {p.avatar_url && (
                      <img
                        src={p.avatar_url}
                        alt={p.name}
                        style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover' }}
                      />
                    )}
                    <div style={{ marginTop: 6, fontWeight: 600, fontSize: 14 }}>{p.name}</div>
                  </div>
                ))}
              </div>
            </div>

            <div
              style={{
                padding: 24,
                borderRadius: 14,
                background: '#111827',
                border: '1px solid #1f2937',
              }}
            >
              <h2 style={{ marginTop: 0, marginBottom: 16 }}>Scoreboard</h2>
              <ol style={{ display: 'grid', gap: 12, paddingLeft: 24, margin: 0, fontSize: 22 }}>
                {sortedPlayers.map((p, index) => (
                  <li
                    key={p.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      background: '#0f172a',
                      border: '1px solid #1e293b',
                      borderRadius: 10,
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      {p.avatar_url && (
                        <img
                          src={p.avatar_url}
                          alt={p.name}
                          style={{ width: 46, height: 46, borderRadius: '50%', objectFit: 'cover' }}
                        />
                      )}
                      <span>
                        #{index + 1} <strong>{p.name}</strong>
                      </span>
                    </span>
                    <strong>{p.score ?? 0} pts</strong>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>
      ) : (
        <section style={{ display: 'grid', gap: 24, maxWidth: 1100, margin: '0 auto' }}>
          <header style={{ borderBottom: '2px solid #334155', paddingBottom: 16 }}>
            <h1 style={{ margin: 0, fontSize: 40 }}>{gameState.current_game}</h1>
            {activeRules && <p style={{ margin: '8px 0 0', fontSize: 20, color: '#cbd5e1' }}>{activeRules}</p>}
          </header>

          {bracketMatches.length > 0 && (
            <div style={{ display: 'grid', gap: 12 }}>
              <h2 style={{ margin: 0 }}>Tournament Bracket</h2>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                  gap: 12,
                }}
              >
                {bracketMatches.map((match) => (
                  <div
                    key={match.id}
                    style={{
                      padding: 16,
                      border: '1px solid #334155',
                      borderRadius: 10,
                      background: '#111827',
                    }}
                  >
                    <div style={{ fontSize: 18 }}>
                      <strong>{match.player1?.name}</strong> vs{' '}
                      <strong>{match.player2 ? match.player2.name : 'BYE'}</strong>
                    </div>
                    {match.winner && (
                      <div style={{ marginTop: 8, color: '#4ade80', fontWeight: 600 }}>
                        Winner: {match.winner.name}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h2 style={{ marginTop: 0 }}>Current Standings</h2>
            <ol style={{ display: 'grid', gap: 12, paddingLeft: 24, fontSize: 24, margin: 0 }}>
              {sortedPlayers.map((p, index) => (
                <li
                  key={p.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 16px',
                    background: '#111827',
                    border: '1px solid #1e293b',
                    borderRadius: 10,
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    {p.avatar_url && (
                      <img
                        src={p.avatar_url}
                        alt={p.name}
                        style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }}
                      />
                    )}
                    <span>
                      #{index + 1} <strong>{p.name}</strong>
                    </span>
                  </span>
                  <span>{p.score ?? 0} pts</span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </main>
  );
}