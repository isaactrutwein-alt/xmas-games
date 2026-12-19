import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../../supabase';

export default function TvPage() {
  const [players, setPlayers] = useState([]);
  const [gameState, setGameState] = useState({
    phase: 'lobby',
    current_game: 'Welcome!',
    rule_text: 'Scan the QR code to join.',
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

  return (
    <main style={{ padding: 32, fontFamily: 'sans-serif', minHeight: '100vh' }}>
      {gameState.phase === 'lobby' ? (
        <section style={{ display: 'grid', gap: 24, textAlign: 'center' }}>
          <h1>Christmas Party Games</h1>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <QRCodeSVG value={joinUrl} size={240} />
          </div>
          <p>Scan to join: <strong>{joinUrl}</strong></p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'center' }}>
            {players.map((p) => (
              <div key={p.id} style={{ width: 130, textAlign: 'center' }}>
                {p.avatar_url && (
                  <img
                    src={p.avatar_url}
                    alt={p.name}
                    style={{ width: 96, height: 96, borderRadius: '50%', objectFit: 'cover' }}
                  />
                )}
                <div style={{ marginTop: 8, fontWeight: 600 }}>{p.name}</div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section style={{ display: 'grid', gap: 24 }}>
          <header style={{ borderBottom: '2px solid #ddd', paddingBottom: 16 }}>
            <h1 style={{ margin: 0 }}>{gameState.current_game}</h1>
            <p style={{ margin: '8px 0 0', fontSize: 20 }}>{gameState.rule_text}</p>
          </header>

          <ol style={{ display: 'grid', gap: 12, paddingLeft: 24, fontSize: 24 }}>
            {players.map((p) => (
              <li
                key={p.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 16px',
                  border: '1px solid #e5e5e5',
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
                  <strong>{p.name}</strong>
                </span>
                <span>{p.score} pts</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}