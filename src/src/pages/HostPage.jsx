import { useEffect, useState } from 'react';
import { supabase } from '../../supabase';

export default function HostPage() {
  const [players, setPlayers] = useState([]);
  const [gameName, setGameName] = useState('Round 1');
  const [rules, setRules] = useState('');

  async function loadPlayers() {
    const { data } = await supabase
      .from('players')
      .select('*')
      .order('created_at', { ascending: true });
    if (data) setPlayers(data);
  }

  useEffect(() => {
    loadPlayers();

    const channel = supabase
      .channel('host-players')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'players' }, loadPlayers)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function startGame() {
    await supabase
      .from('game_state')
      .update({
        phase: 'playing',
        current_game: gameName.trim() || 'Party Game',
        rule_text: rules.trim(),
      })
      .eq('id', 1);
  }

  async function backToLobby() {
    await supabase
      .from('game_state')
      .update({
        phase: 'lobby',
        current_game: 'Welcome!',
        rule_text: 'Scan the QR code to join.',
      })
      .eq('id', 1);
  }

  async function adjustScore(player, delta) {
    const nextScore = player.score + delta;
    setPlayers((prev) =>
      prev.map((p) => (p.id === player.id ? { ...p, score: nextScore } : p))
    );
    await supabase.from('players').update({ score: nextScore }).eq('id', player.id);
  }

  async function removePlayer(id) {
    await supabase.from('players').delete().eq('id', id);
  }

  return (
    <main style={{ padding: 20, maxWidth: 520, margin: '0 auto', fontFamily: 'sans-serif' }}>
      <h1>Host Controls</h1>

      <section style={{ display: 'grid', gap: 10, marginBottom: 24 }}>
        <input
          type="text"
          value={gameName}
          onChange={(e) => setGameName(e.target.value)}
          placeholder="Game name"
          style={{ padding: 10, fontSize: 16 }}
        />
        <textarea
          value={rules}
          onChange={(e) => setRules(e.target.value)}
          placeholder="Basic rules for the TV"
          rows={3}
          style={{ padding: 10, fontSize: 16 }}
        />
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={startGame} style={{ flex: 1, padding: 12, fontSize: 16 }}>
            Start Game on TV
          </button>
          <button onClick={backToLobby} style={{ padding: 12, fontSize: 16 }}>
            Lobby QR
          </button>
        </div>
      </section>

      <h2>Players ({players.length})</h2>
      <div style={{ display: 'grid', gap: 10 }}>
        {players.map((p) => (
          <div
            key={p.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 10,
              border: '1px solid #ddd',
              borderRadius: 8,
            }}
          >
            <div>
              <strong>{p.name}</strong> ({p.score})
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => adjustScore(p, -1)}>-1</button>
              <button onClick={() => adjustScore(p, 1)}>+1</button>
              <button onClick={() => adjustScore(p, 5)}>+5</button>
              <button onClick={() => removePlayer(p.id)}>Remove</button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}