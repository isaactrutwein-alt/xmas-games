import { GAMES } from "../games";
import {
  createDoubleSidedBracket,
  pickRandomPlayer,
  applyMatchResult,
  getActiveTableMatches,
} from "../bracket";
import { useEffect, useState } from "react";
import { supabase } from "../supabase";

export default function HostPage() {
  const [players, setPlayers] = useState([]);
  const [gameState, setGameState] = useState(null);
  const [selectedGameId, setSelectedGameId] = useState("ping_pong");
  const [championId, setChampionId] = useState("");
  const [gameScores, setGameScores] = useState({});
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  async function loadPlayers() {
    const { data, error } = await supabase
      .from("players")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) setErrorMsg(`Players load error: ${error.message}`);
    if (data) setPlayers(data);
  }

  async function loadGameState() {
    const { data, error } = await supabase
      .from("game_state")
      .select("*")
      .eq("id", 1)
      .single();
    if (error) setErrorMsg(`Game state load error: ${error.message}`);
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

  async function startPresetGame(gameId = selectedGameId) {
    const game = GAMES[gameId];
    if (!game) return;

    setErrorMsg("");
    setStatusMsg("");
    setBusy(true);
    try {
      const bracket = createDoubleSidedBracket(players);
      const initialScores = {};
      players.forEach((p) => {
        initialScores[p.id] = 0;
      });
      setGameScores(initialScores);
      setChampionId(players[0]?.id || "");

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

      if (error) {
        setErrorMsg(`Failed to start bracket: ${error.message}`);
        return;
      }

      setGameState((prev) => ({ ...(prev || {}), ...nextState }));
      setStatusMsg(`${game.name} 2-table bracket started.`);
    } finally {
      setBusy(false);
    }
  }

  async function rerollDummy() {
    if (!gameState?.bracket || players.length === 0) return;
    const picked = pickRandomPlayer(players);
    const updatedBracket = {
      ...gameState.bracket,
      hasDummy: true,
      dummyAssignedTo: picked ? { id: picked.id, name: picked.name } : null,
    };

    const { error } = await supabase
      .from("game_state")
      .update({ bracket: updatedBracket })
      .eq("id", 1);

    if (error) setErrorMsg(error.message);
    else {
      setGameState((prev) => ({ ...prev, bracket: updatedBracket }));
      setStatusMsg(`Dummy randomly assigned to ${picked?.name}.`);
    }
  }

  async function setMatchWinner(matchId, winner) {
    if (!gameState?.bracket || !winner) return;

    setErrorMsg("");
    const updatedBracket = applyMatchResult(gameState.bracket, matchId, winner);

    const { error } = await supabase
      .from("game_state")
      .update({ bracket: updatedBracket })
      .eq("id", 1);

    if (error) {
      setErrorMsg(`Failed to update match: ${error.message}`);
      return;
    }

    setGameState((prev) => ({ ...(prev || {}), bracket: updatedBracket }));
  }

  async function endGame() {
    const game = GAMES[gameState?.game_type] || GAMES.ping_pong;
    const bonusForChamp = game?.pointsForWinner ?? 1;
    const champ = players.find((p) => p.id === championId) || null;
    const currentBracket = gameState?.bracket || null;

    setErrorMsg("");
    setBusy(true);
    try {
      const results = players.map((p) => {
        const entered = Number(gameScores[p.id] ?? 0);
        const champBonus = champ && p.id === champ.id ? bonusForChamp : 0;
        const gamePoints = entered + champBonus;
        return {
          playerId: p.id,
          name: p.name,
          avatar_url: p.avatar_url || null,
          score: gamePoints,
        };
      });

      results.sort((a, b) => b.score - a.score);

      for (const p of players) {
        const addPts =
          Number(gameScores[p.id] ?? 0) + (champ && p.id === champ.id ? bonusForChamp : 0);
        const nextTotal = (p.score || 0) + addPts;
        const { error } = await supabase
          .from("players")
          .update({ score: nextTotal })
          .eq("id", p.id);
        if (error) {
          setErrorMsg(`Score save failed for ${p.name}: ${error.message}`);
          return;
        }
      }

      const gameRecord = {
        id: `${Date.now()}`,
        gameName: gameState?.current_game || game.name,
        winners: champ ? [champ.name] : results.slice(0, 1).map((r) => r.name),
        mainChampion: currentBracket?.mainChampion?.name || null,
        consolationChampion: currentBracket?.consolationChampion?.name || null,
        endedAt: new Date().toLocaleTimeString(),
        results,
      };

      const existingHistory = Array.isArray(gameState?.game_history) ? gameState.game_history : [];
      const nextHistory = [gameRecord, ...existingHistory];

      const nextState = {
        phase: "lobby",
        is_active: false,
        bracket: null,
        current_game: "Welcome!",
        current_rules: "Scan the QR code to join.",
        rule_text: "Scan the QR code to join.",
        last_game_summary: gameRecord,
        game_history: nextHistory,
      };

      const { error } = await supabase
        .from("game_state")
        .update(nextState)
        .eq("id", 1);

      if (error) {
        setErrorMsg(`End game failed: ${error.message}`);
        return;
      }

      setGameState((prev) => ({ ...(prev || {}), ...nextState }));
      setStatusMsg(`Saved ${gameRecord.gameName} results to lobby history.`);
      await loadPlayers();
    } finally {
      setBusy(false);
    }
  }

  async function backToLobby() {
    setErrorMsg("");
    const nextState = {
      phase: "lobby",
      is_active: false,
      bracket: null,
      current_game: "Welcome!",
      current_rules: "Scan the QR code to join.",
      rule_text: "Scan the QR code to join.",
    };
    const { error } = await supabase.from("game_state").update(nextState).eq("id", 1);
    if (error) setErrorMsg(error.message);
    else setGameState((prev) => ({ ...(prev || {}), ...nextState }));
  }

  async function adjustScore(player, delta) {
    const nextScore = (player.score || 0) + delta;
    setPlayers((prev) => prev.map((p) => (p.id === player.id ? { ...p, score: nextScore } : p)));
    const { error } = await supabase.from("players").update({ score: nextScore }).eq("id", player.id);
    if (error) setErrorMsg(error.message);
  }

  async function removePlayer(id) {
    const { error } = await supabase.from("players").delete().eq("id", id);
    if (error) setErrorMsg(error.message);
  }

  const activeGame = GAMES[selectedGameId];
  const isPlaying = Boolean(gameState?.is_active || gameState?.phase === "playing");
  const bracket = gameState?.bracket || null;
  const matches = Array.isArray(bracket?.matches) ? bracket.matches : [];
  const { table1, table2 } = getActiveTableMatches(bracket);
  const eliminatedSet = new Set(bracket?.eliminatedIds || []);

  const mainRounds = [
    { key: "r1", label: "Round 1" },
    { key: "qf", label: "Quarterfinals" },
    { key: "sf", label: "Semifinals" },
    { key: "final", label: "Main Final" },
  ];

  const consolationRounds = [
    { key: "qf", label: "Consolation QF" },
    { key: "sf", label: "Consolation SF" },
    { key: "final", label: "Consolation Final" },
  ];

  return (
    <main style={{ padding: 20, maxWidth: 960, margin: "0 auto", fontFamily: "sans-serif" }}>
      <h1>Trutwein Olympics — Host Controls</h1>

      {errorMsg && (
        <div style={{ padding: 12, background: "#7f1d1d", color: "#fff", borderRadius: 8, marginBottom: 14 }}>
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div style={{ padding: 12, background: "#14532d", color: "#fff", borderRadius: 8, marginBottom: 14 }}>
          {statusMsg}
        </div>
      )}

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
                {game.name} (+{game.pointsForWinner ?? 1} champion bonus)
              </option>
            ))}
          </select>
        </label>

        {activeGame && (
          <div style={{ fontSize: 14 }}>
            <strong>Rules:</strong> {activeGame.rules}
          </div>
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            disabled={busy || players.length < 2}
            onClick={() => startPresetGame(selectedGameId)}
            style={{ padding: "12px 16px", fontSize: 16 }}
          >
            Start 2-Table {activeGame?.name || "Game"} Bracket
          </button>
          <button disabled={busy} onClick={backToLobby} style={{ padding: "12px 16px", fontSize: 16 }}>
            Lobby QR
          </button>
        </div>
      </section>

      {isPlaying && (
        <section style={{ marginBottom: 28, padding: 16, border: "1px solid #666", borderRadius: 10 }}>
          <h2>{gameState?.current_game} — 2-Table Bracket</h2>

          {bracket?.hasDummy && (
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
              <span>
                Odd count detected: <strong>Dummy (Random Pick)</strong> →{" "}
                <strong>{bracket.dummyAssignedTo?.name || "Unassigned"}</strong>
              </span>
              <button onClick={rerollDummy}>Re-roll Dummy</button>
            </div>
          )}

          {(bracket?.mainChampion || bracket?.consolationChampion) && (
            <div
              style={{
                display: "flex",
                gap: 16,
                flexWrap: "wrap",
                marginBottom: 14,
                padding: 12,
                background: "#14532d",
                color: "#fff",
                borderRadius: 8,
              }}
            >
              {bracket?.mainChampion && (
                <div><strong>Main Champion:</strong> {bracket.mainChampion.name}</div>
              )}
              {bracket?.consolationChampion && (
                <div><strong>Consolation Champion:</strong> {bracket.consolationChampion.name}</div>
              )}
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 12,
              marginBottom: 18,
            }}
          >
            {[
              { label: "Table 1 (Now Playing)", match: table1 },
              { label: "Table 2 (Now Playing)", match: table2 },
            ].map(({ label, match }) => (
              <div key={label} style={{ padding: 12, border: "1px solid #555", borderRadius: 8 }}>
                <strong>{label}</strong>
                {match ? (
                  <div style={{ marginTop: 6 }}>
                    <div>
                      {match.roundLabel}: <strong>{match.player1?.name}</strong> vs{" "}
                      <strong>{match.player2?.name}</strong>
                    </div>
                    <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                      <button onClick={() => setMatchWinner(match.id, match.player1)}>
                        {match.player1.name} Wins
                      </button>
                      <button onClick={() => setMatchWinner(match.id, match.player2)}>
                        {match.player2.name} Wins
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: 6, color: "#94a3b8" }}>Waiting for next matchup</div>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gap: 18 }}>
            <div>
              <h3 style={{ margin: "0 0 8px" }}>Main Bracket</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                {mainRounds.map((round) => {
                  const roundMatches = matches.filter(
                    (m) => m.bracket === "main" && m.roundKey === round.key
                  );
                  return (
                    <div key={round.key} style={{ border: "1px solid #444", borderRadius: 8, padding: 10 }}>
                      <strong style={{ display: "block", marginBottom: 8 }}>{round.label}</strong>
                      {roundMatches.map((m) => (
                        <div key={m.id} style={{ borderBottom: "1px solid #333", padding: "8px 0", fontSize: 14 }}>
                          <div style={{ color: "#94a3b8", fontSize: 12 }}>Table {m.table}</div>
                          <div>
                            <span>{m.player1?.name || "TBD"}</span>
                            {m.player1?.id && eliminatedSet.has(m.player1.id) ? " (OUT)" : ""}
                            {" vs "}
                            <span>{m.player2?.name || "TBD"}</span>
                            {m.player2?.id && eliminatedSet.has(m.player2.id) ? " (OUT)" : ""}
                          </div>
                          {m.player1 && m.player2 && !m.player1.isBye && !m.player2.isBye && (
                            <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
                              <button onClick={() => setMatchWinner(m.id, m.player1)}>
                                {m.player1.name}
                              </button>
                              <button onClick={() => setMatchWinner(m.id, m.player2)}>
                                {m.player2.name}
                              </button>
                            </div>
                          )}
                          {m.winner && (
                            <div style={{ color: "#4ade80", marginTop: 4 }}>Winner: {m.winner.name}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 style={{ margin: "0 0 8px" }}>Consolation Bracket (Round 1 Losers Only)</h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                {consolationRounds.map((round) => {
                  const roundMatches = matches.filter(
                    (m) => m.bracket === "consolation" && m.roundKey === round.key
                  );
                  return (
                    <div key={round.key} style={{ border: "1px solid #444", borderRadius: 8, padding: 10 }}>
                      <strong style={{ display: "block", marginBottom: 8 }}>{round.label}</strong>
                      {roundMatches.map((m) => (
                        <div key={m.id} style={{ borderBottom: "1px solid #333", padding: "8px 0", fontSize: 14 }}>
                          <div style={{ color: "#94a3b8", fontSize: 12 }}>Table {m.table}</div>
                          <div>
                            <span>{m.player1?.name || "TBD"}</span>
                            {m.player1?.id && eliminatedSet.has(m.player1.id) ? " (OUT)" : ""}
                            {" vs "}
                            <span>{m.player2?.name || "TBD"}</span>
                            {m.player2?.id && eliminatedSet.has(m.player2.id) ? " (OUT)" : ""}
                          </div>
                          {m.player1 && m.player2 && !m.player1.isBye && !m.player2.isBye && (
                            <div style={{ display: "flex", gap: 4, marginTop: 6, flexWrap: "wrap" }}>
                              <button onClick={() => setMatchWinner(m.id, m.player1)}>
                                {m.player1.name}
                              </button>
                              <button onClick={() => setMatchWinner(m.id, m.player2)}>
                                {m.player2.name}
                              </button>
                            </div>
                          )}
                          {m.winner && (
                            <div style={{ color: "#4ade80", marginTop: 4 }}>Winner: {m.winner.name}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 20, display: "grid", gap: 12 }}>
            <h3>Record Game Scores & End Game</h3>
            <label style={{ display: "grid", gap: 6 }}>
              <span>Champion (gets +{activeGame?.pointsForWinner ?? 1} bonus pt)</span>
              <select
                value={championId}
                onChange={(e) => setChampionId(e.target.value)}
                style={{ padding: 8 }}
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            {players.map((p) => (
              <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>{p.name}</span>
                <input
                  type="number"
                  value={gameScores[p.id] ?? 0}
                  onChange={(e) =>
                    setGameScores((prev) => ({ ...prev, [p.id]: Number(e.target.value) }))
                  }
                  style={{ width: 90, padding: 6 }}
                />
              </div>
            ))}

            <button disabled={busy} onClick={endGame} style={{ padding: "12px 16px", fontSize: 16 }}>
              End Game & Save Scores to Lobby
            </button>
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
