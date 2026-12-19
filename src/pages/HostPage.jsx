import { GAMES } from "../games";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";

export default function HostPage() {
  const [players, setPlayers] = useState([]);
  const [gameState, setGameState] = useState(null);
  const [selectedGameId, setSelectedGameId] = useState("ping_pong");
  const [busy, setBusy] = useState(false);

  async function loadPlayers() {
    const { data } = await supabase
      .from("players")
      .select("*")
      .order("created_at", { ascending: true });
    if (data) setPlayers(data);
  }

  async function loadGameState() {
    const { data } = await supabase
      .from("game_state")
      .select("*")
      .eq("id", 1)
      .single();
    if (data) setGameState(data);
  }

  useEffect(() => {
    loadPlayers();
    loadGameState();

    const playersChannel = supabase
      .channel("host-players")
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, loadPlayers)
      .subscribe();

    const stateChannel = supabase
      .channel("host-game-state")
      .on("postgres_changes", { event: "*", schema: "public", table: "game_state" }, loadGameState)
      .subscribe();

    return () => {
      supabase.removeChannel(playersChannel);
      supabase.removeChannel(stateChannel);
    };
  }, []);

  // Shuffle active players and pair them into Round 1 matches
  function createRandomBracket(playerList) {
    const shuffled = [...playerList].sort(() => Math.random() - 0.5);
    const matches = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      const p1 = shuffled[i];
      const p2 = shuffled[i + 1] || null;
      matches.push({
        id: `m-${i / 2 + 1}`,
        round: 1,
        player1: { id: p1.id, name: p1.name },
        player2: p2 ? { id: p2.id, name: p2.name } : null,
        winner: p2 ? null : { id: p1.id, name: p1.name },
      });
    }
    return matches;
  }

  async function startPresetGame(gameId = selectedGameId) {
    const game = GAMES[gameId];
    if (!game) return;

    setBusy(true);
    try {
      const bracket = createRandomBracket(players);
      const nextState = {
        phase: "playing",
        is_active: true,
        game_type: game.id,
        current_game: game.name,
        current_rules: game.rules,
        rule_text: game.rules,
        bracket,
      };

      const { error } = await supabase
        .from("game_state")
        .update(nextState)
        .eq("id", 1);

      if (!error) {
        setGameState((prev) => ({ ...(prev || {}), ...nextState }));
      }
    } finally {
      setBusy(false);
    }
  }

  async function setMatchWinner(matchId, winner) {
    const currentBracket = Array.isArray(gameState?.bracket) ? gameState.bracket : [];
    const updatedBracket = currentBracket.map((m) =>
      m.id === matchId ? { ...m, winner } : m
    );

    const { error } = await supabase
      .from("game_state")
      .update({ bracket: updatedBracket })
      .eq("id", 1);

    if (!error) {
      setGameState((prev) => ({ ...(prev || {}), bracket: updatedBracket }));
    }
  }

  async function endGame(winnerPlayer) {
    const game = GAMES[gameState?.game_type] || GAMES.ping_pong;
    const pointsAwarded = game?.pointsForWinner ?? 1;

    setBusy(true);
    try {
      const summary = {
        gameName: gameState?.current_game || game.name,
        winners: winnerPlayer ? [winnerPlayer.name] : [],
        pointsAwarded,
        endedAt: new Date().toLocaleTimeString(),
      };

      if (winnerPlayer) {
        const current = players.find((p) => p.id === winnerPlayer.id);
        const nextScore = (current?.score || 0) + pointsAwarded;

        setPlayers((prev) =>
          prev.map((p) => (p.id === winnerPlayer.id ? { ...p, score: nextScore } : p))
        );

        await supabase
          .from("players")
          .update({ score: nextScore })
          .eq("id", winnerPlayer.id);
      }

      const nextState = {
        phase: "lobby",
        is_active: false,
        bracket: null,
        current_game: "Welcome!",
        current_rules: "Scan the QR code to join.",
        rule_text: "Scan the QR code to join.",
        last_game_summary: summary,
      };

      const { error } = await supabase
        .from("game_state")
        .update(nextState)
        .eq("id", 1);

      if (!error) {
        setGameState((prev) => ({ ...(prev || {}), ...nextState }));
      }
    } finally {
      setBusy(false);
    }
  }

  async function backToLobby() {
    setBusy(true);
    try {
      const nextState = {
        phase: "lobby",
        is_active: false,
        bracket: null,
        current_game: "Welcome!",
        current_rules: "Scan the QR code to join.",
        rule_text: "Scan the QR code to join.",
      };

      const { error } = await supabase
        .from("game_state")
        .update(nextState)
        .eq("id", 1);

      if (!error) {
        setGameState((prev) => ({ ...(prev || {}), ...nextState }));
      }
    } finally {
      setBusy(false);
    }
  }

  async function adjustScore(player, delta) {
    const nextScore = (player.score || 0) + delta;
    setPlayers((prev) =>
      prev.map((p) => (p.id === player.id ? { ...p, score: nextScore } : p))
    );
    await supabase.from("players").update({ score: nextScore }).eq("id", player.id);
  }

  async function removePlayer(id) {
    await supabase.from("players").delete().eq("id", id);
  }

  const activeGame = GAMES[selectedGameId];
  const isPlaying = Boolean(gameState?.is_active || gameState?.phase === "playing");
  const bracketMatches = Array.isArray(gameState?.bracket) ? gameState.bracket : [];

  return (
    <main style={{ padding: 20, maxWidth: 640, margin: "0 auto", fontFamily: "sans-serif" }}>
      <h1>Trutwein Olympics — Host Controls</h1>

      <section style={{ display: "grid", gap: 12, marginBottom: 24, padding: 16, border: "1px solid #444", borderRadius: 10 }}>
        <label style={{ display: "grid", gap: 6 }}>
          <strong>Select Event</strong>
          <select
            value={selectedGameId}
            onChange={(e) => setSelectedGameId(e.target.value)}
            style={{ padding: 10, fontSize: 16 }}
          >
            {Object.values(GAMES).map((game) => (
              <option key={game.id} value={game.id}>
                {game.name} (+{game.pointsForWinner ?? 1} pt)
              </option>
            ))}
          </select>
        </label>

        {activeGame && (
          <div style={{ padding: 12, background: "#18181b", color: "#f4f4f5", borderRadius: 8 }}>
            <div><strong>Rules:</strong> {activeGame.rules}</div>
          </div>
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            disabled={busy || players.length < 2}
            onClick={() => startPresetGame(selectedGameId)}
            style={{ padding: "12px 16px", fontSize: 16 }}
          >
            Start {activeGame?.name || "Game"} Bracket
          </button>
          <button
            disabled={busy}
            onClick={backToLobby}
            style={{ padding: "12px 16px", fontSize: 16 }}
          >
            Lobby QR
          </button>
        </div>
        {players.length < 2 && (
          <small style={{ color: "#aaa" }}>Add at least 2 players to generate a bracket.</small>
        )}
      </section>

      {isPlaying && (
        <section style={{ marginBottom: 28, padding: 16, border: "1px solid #666", borderRadius: 10 }}>
          <h2>{gameState?.current_game || activeGame?.name} — Bracket</h2>
          <p style={{ marginTop: 4 }}>{gameState?.current_rules || gameState?.rule_text}</p>

          {bracketMatches.map((match) => (
            <div
              key={match.id}
              style={{
                margin: "12px 0",
                padding: 12,
                border: "1px solid #444",
                borderRadius: 8,
              }}
            >
              <div>
                <strong>{match.player1.name}</strong> vs{" "}
                <strong>{match.player2 ? match.player2.name : "BYE"}</strong>
              </div>
              {match.player2 && (
                <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                  <button onClick={() => setMatchWinner(match.id, match.player1)}>
                    {match.player1.name} Wins
                  </button>
                  <button onClick={() => setMatchWinner(match.id, match.player2)}>
                    {match.player2.name} Wins
                  </button>
                </div>
              )}
              {match.winner && (
                <div style={{ marginTop: 6 }}>Winner: {match.winner.name}</div>
              )}
            </div>
          ))}

          <div style={{ marginTop: 20 }}>
            <p><strong>Pick tournament champion & end game:</strong></p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {players.map((p) => (
                <button
                  key={p.id}
                  disabled={busy}
                  onClick={() => endGame(p)}
                >
                  End Game — Winner: {p.name}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      <h2>Players ({players.length})</h2>
      <div style={{ display: "grid", gap: 10 }}>
        {players.map((p) => (
          <div
            key={p.id}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: 10,
              border: "1px solid #ddd",
              borderRadius: 8,
              gap: 10,
              flexWrap: "wrap",
            }}
          >
            <div>
              <strong>{p.name}</strong> ({p.score ?? 0} pts)
            </div>
            <div style={{ display: "flex", gap: 6 }}>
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