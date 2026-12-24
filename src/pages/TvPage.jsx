import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { supabase } from "../supabase";
import { getActiveTableMatches } from "../bracket";

export default function TvPage() {
  const [players, setPlayers] = useState([]);
  const [expandedGameId, setExpandedGameId] = useState(null);
  const [gameState, setGameState] = useState({
    phase: "lobby",
    is_active: false,
    current_game: "Welcome!",
    current_rules: "Scan the QR code to join.",
    rule_text: "Scan the QR code to join.",
    bracket: null,
    last_game_summary: null,
    game_history: [],
  });

  const joinUrl = `${window.location.origin}/join`;

  async function loadAll() {
    const [{ data: playerRows }, { data: stateRow }] = await Promise.all([
      supabase.from("players").select("*").order("score", { ascending: false }),
      supabase.from("game_state").select("*").eq("id", 1).single(),
    ]);

    if (playerRows) setPlayers(playerRows);
    if (stateRow) setGameState(stateRow);
  }

  useEffect(() => {
    loadAll();

    const channel = supabase
      .channel("tv-room")
      .on("postgres_changes", { event: "*", schema: "public", table: "players" }, loadAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_state" }, loadAll)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const isPlaying = Boolean(gameState?.is_active || gameState?.phase === "playing");
  const sortedPlayers = [...players].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const history = Array.isArray(gameState?.game_history) ? gameState.game_history : [];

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
    <main
      style={{
        padding: 28,
        fontFamily: "sans-serif",
        minHeight: "100vh",
        background: "#0b0f17",
        color: "#f8fafc",
      }}
    >
      {!isPlaying ? (
        <section style={{ display: "grid", gap: 24, maxWidth: 1200, margin: "0 auto" }}>
          <header style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 16 }}>
            <img
              src="/vegeta_pinnacle.png"
              alt="Trutwein Olympics Logo"
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
              style={{ width: 84, borderRadius: 12 }}
            />
            <h1 style={{ margin: 0, fontSize: 44 }}>Trutwein Olympics</h1>
          </header>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 24 }}>
            <div
              style={{
                background: "#111827",
                border: "1px solid #1f2937",
                borderRadius: 16,
                padding: 24,
                textAlign: "center",
              }}
            >
              <div
                style={{
                  background: "#fff",
                  padding: 14,
                  borderRadius: 12,
                  width: "fit-content",
                  margin: "0 auto",
                }}
              >
                <QRCodeSVG value={joinUrl} size={230} />
              </div>
              <p style={{ marginTop: 14 }}>
                Scan to join: <strong>{joinUrl}</strong>
              </p>
            </div>

            <div
              style={{
                background: "#111827",
                border: "1px solid #1f2937",
                borderRadius: 16,
                padding: 24,
              }}
            >
              <h2 style={{ marginTop: 0 }}>Overall Leaderboard</h2>
              <ol style={{ display: "grid", gap: 10, paddingLeft: 24, margin: 0, fontSize: 22 }}>
                {sortedPlayers.map((p, i) => (
                  <li
                    key={p.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "8px 12px",
                      background: "#0f172a",
                      borderRadius: 10,
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {p.avatar_url && (
                        <img
                          src={p.avatar_url}
                          alt={p.name}
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                          style={{ width: 42, height: 42, borderRadius: "50%", objectFit: "cover" }}
                        />
                      )}
                      <strong>
                        #{i + 1} {p.name}
                      </strong>
                    </span>
                    <strong>{p.score ?? 0} pts</strong>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div
            style={{
              background: "#111827",
              border: "1px solid #1f2937",
              borderRadius: 16,
              padding: 24,
            }}
          >
            <h2 style={{ marginTop: 0 }}>Games & Scores</h2>
            {history.length === 0 ? (
              <p style={{ color: "#94a3b8" }}>No completed games yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {history.map((g) => {
                  const isOpen = expandedGameId === g.id;
                  const results = Array.isArray(g.results) ? g.results : [];
                  return (
                    <div
                      key={g.id}
                      style={{
                        background: "#0f172a",
                        border: "1px solid #334155",
                        borderRadius: 12,
                        padding: 16,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedGameId(isOpen ? null : g.id)}
                        style={{
                          width: "100%",
                          background: "transparent",
                          color: "#f8fafc",
                          border: 0,
                          textAlign: "left",
                          cursor: "pointer",
                          padding: 0,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong style={{ fontSize: 22 }}>{g.gameName}</strong>
                          <span style={{ color: "#94a3b8" }}>
                            {isOpen ? "Hide all scores ▲" : "Show all scores ▼"}
                          </span>
                        </div>
                        <div style={{ marginTop: 8, display: "flex", gap: 16, flexWrap: "wrap", color: "#e2e8f0" }}>
                          {results.slice(0, 3).map((r, idx) => (
                            <span key={r.playerId || r.name}>
                              #{idx + 1} <strong>{r.name}</strong> ({r.score} pts)
                            </span>
                          ))}
                          {g.mainChampion && <span>Main Champ: <strong>{g.mainChampion}</strong></span>}
                          {g.consolationChampion && (
                            <span>Consolation Champ: <strong>{g.consolationChampion}</strong></span>
                          )}
                        </div>
                      </button>

                      {isOpen && (
                        <div
                          style={{
                            marginTop: 12,
                            paddingTop: 12,
                            borderTop: "1px solid #1e293b",
                            display: "grid",
                            gap: 6,
                          }}
                        >
                          {results.map((r, idx) => (
                            <div key={r.playerId || r.name} style={{ display: "flex", justifyContent: "space-between" }}>
                              <span>
                                #{idx + 1} {r.name}
                              </span>
                              <strong>{r.score} pts</strong>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : (
        <section style={{ display: "grid", gap: 20, maxWidth: 1320, margin: "0 auto" }}>
          <header style={{ borderBottom: "2px solid #334155", paddingBottom: 12 }}>
            <h1 style={{ margin: 0 }}>{gameState.current_game}</h1>
            <p style={{ margin: "6px 0 0", color: "#cbd5e1" }}>
              {gameState.current_rules || gameState.rule_text}
            </p>
          </header>

          {bracket?.hasDummy && (
            <div style={{ padding: 12, background: "#1e293b", borderRadius: 10 }}>
              Odd player count: <strong>Dummy (Random Pick)</strong> is assigned to{" "}
              <strong>{bracket.dummyAssignedTo?.name}</strong>.
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
            {[
              { label: "Table 1", match: table1 },
              { label: "Table 2", match: table2 },
            ].map(({ label, match }) => (
              <div
                key={label}
                style={{
                  padding: 16,
                  background: "#111827",
                  border: "2px solid #38bdf8",
                  borderRadius: 12,
                }}
              >
                <div style={{ fontSize: 13, textTransform: "uppercase", color: "#7dd3fc" }}>{label}</div>
                {match ? (
                  <div style={{ marginTop: 6, fontSize: 22 }}>
                    <strong>{match.player1?.name}</strong> vs <strong>{match.player2?.name}</strong>
                    <div style={{ fontSize: 14, color: "#94a3b8", marginTop: 4 }}>{match.roundLabel}</div>
                  </div>
                ) : (
                  <div style={{ marginTop: 6, color: "#94a3b8" }}>Open table</div>
                )}
              </div>
            ))}
          </div>

          <div style={{ display: "grid", gap: 18 }}>
            <div>
              <h2 style={{ margin: "0 0 10px" }}>Main Bracket</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                {mainRounds.map((round) => {
                  const roundMatches = matches.filter(
                    (m) => m.bracket === "main" && m.roundKey === round.key
                  );
                  return (
                    <div
                      key={round.key}
                      style={{ background: "#111827", border: "1px solid #334155", borderRadius: 12, padding: 12 }}
                    >
                      <h3 style={{ marginTop: 0, fontSize: 18 }}>{round.label}</h3>
                      {roundMatches.map((m) => (
                        <div key={m.id} style={{ padding: 10, marginBottom: 8, background: "#0f172a", borderRadius: 8 }}>
                          <div style={{ fontSize: 12, color: "#94a3b8" }}>Table {m.table}</div>
                          <div>
                            <strong>{m.player1?.name || "TBD"}</strong>
                            {m.player1?.id && eliminatedSet.has(m.player1.id) ? " (OUT)" : ""}
                            {" vs "}
                            <strong>{m.player2?.name || "TBD"}</strong>
                            {m.player2?.id && eliminatedSet.has(m.player2.id) ? " (OUT)" : ""}
                          </div>
                          {m.winner && (
                            <div style={{ color: "#4ade80", marginTop: 4, fontSize: 14 }}>
                              Winner: {m.winner.name}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h2 style={{ margin: "0 0 10px" }}>Consolation Bracket</h2>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
                {consolationRounds.map((round) => {
                  const roundMatches = matches.filter(
                    (m) => m.bracket === "consolation" && m.roundKey === round.key
                  );
                  return (
                    <div
                      key={round.key}
                      style={{ background: "#111827", border: "1px solid #334155", borderRadius: 12, padding: 12 }}
                    >
                      <h3 style={{ marginTop: 0, fontSize: 18 }}>{round.label}</h3>
                      {roundMatches.map((m) => (
                        <div key={m.id} style={{ padding: 10, marginBottom: 8, background: "#0f172a", borderRadius: 8 }}>
                          <div style={{ fontSize: 12, color: "#94a3b8" }}>Table {m.table}</div>
                          <div>
                            <strong>{m.player1?.name || "TBD"}</strong>
                            {m.player1?.id && eliminatedSet.has(m.player1.id) ? " (OUT)" : ""}
                            {" vs "}
                            <strong>{m.player2?.name || "TBD"}</strong>
                            {m.player2?.id && eliminatedSet.has(m.player2.id) ? " (OUT)" : ""}
                          </div>
                          {m.winner && (
                            <div style={{ color: "#4ade80", marginTop: 4, fontSize: 14 }}>
                              Winner: {m.winner.name}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
