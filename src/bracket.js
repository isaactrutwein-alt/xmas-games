export function pickRandomPlayer(players) {
  if (!players.length) return null;
  const idx = Math.floor(Math.random() * players.length);
  return players[idx];
}

function makeSlot(matchId, side) {
  return { fromMatchId: matchId, side }; // side: 'winner' | 'loser'
}

function makeMatch({
  id,
  bracket, // 'main' | 'consolation'
  roundKey, // 'r1' | 'qf' | 'sf' | 'final'
  roundLabel,
  table, // 1 | 2
  player1 = null,
  player2 = null,
  source1 = null,
  source2 = null,
  winner = null,
  loser = null,
  eliminated = [],
}) {
  return {
    id,
    bracket,
    roundKey,
    roundLabel,
    table,
    player1,
    player2,
    source1,
    source2,
    winner,
    loser,
    eliminated,
  };
}

export function createDoubleSidedBracket(playerList) {
  const pool = playerList.map((p) => ({ id: p.id, name: p.name }));
  const shuffled = [...pool].sort(() => Math.random() - 0.5);

  let dummyAssignedTo = null;
  if (shuffled.length % 2 === 1) {
    const randomPick = pickRandomPlayer(pool);
    dummyAssignedTo = randomPick ? { id: randomPick.id, name: randomPick.name } : null;
    shuffled.push({
      id: "dummy-player",
      name: "Dummy (Random Pick)",
      isDummy: true,
      assignedPlayer: dummyAssignedTo,
    });
  }

  // Pad to 16 slots with BYEs so Round 1 always has 8 matches (2 tables x 4 waves)
  const targetSize = 16;
  while (shuffled.length < targetSize) {
    shuffled.push({ id: `bye-${shuffled.length}`, name: "BYE", isBye: true });
  }

  const matches = [];

  // 1. Main Round 1 (8 matches, alternating Table 1 & Table 2)
  const mainR1 = [];
  for (let i = 0; i < 8; i++) {
    const p1 = shuffled[i * 2];
    const p2 = shuffled[i * 2 + 1];
    let winner = null;
    let loser = null;

    if (p1.isBye && !p2.isBye) {
      winner = p2;
      loser = p1;
    } else if (p2.isBye && !p1.isBye) {
      winner = p1;
      loser = p2;
    }

    const m = makeMatch({
      id: `main-r1-${i + 1}`,
      bracket: "main",
      roundKey: "r1",
      roundLabel: "Round 1",
      table: (i % 2) + 1,
      player1: p1,
      player2: p2,
      winner,
      loser,
    });
    mainR1.push(m);
    matches.push(m);
  }

  // 2. Main Quarterfinals (4 matches)
  const mainQF = [];
  for (let i = 0; i < 4; i++) {
    const m = makeMatch({
      id: `main-qf-${i + 1}`,
      bracket: "main",
      roundKey: "qf",
      roundLabel: "Quarterfinals",
      table: (i % 2) + 1,
      source1: makeSlot(mainR1[i * 2].id, "winner"),
      source2: makeSlot(mainR1[i * 2 + 1].id, "winner"),
    });
    mainQF.push(m);
    matches.push(m);
  }

  // 3. Main Semifinals (2 matches)
  const mainSF = [];
  for (let i = 0; i < 2; i++) {
    const m = makeMatch({
      id: `main-sf-${i + 1}`,
      bracket: "main",
      roundKey: "sf",
      roundLabel: "Semifinals",
      table: i + 1,
      source1: makeSlot(mainQF[i * 2].id, "winner"),
      source2: makeSlot(mainQF[i * 2 + 1].id, "winner"),
    });
    mainSF.push(m);
    matches.push(m);
  }

  // 4. Main Final (1 match)
  const mainFinal = makeMatch({
    id: "main-final-1",
    bracket: "main",
    roundKey: "final",
    roundLabel: "Main Final",
    table: 1,
    source1: makeSlot(mainSF[0].id, "winner"),
    source2: makeSlot(mainSF[1].id, "winner"),
  });
  matches.push(mainFinal);

  // 5. Consolation QF (4 matches fed ONLY by Main R1 losers)
  const consQF = [];
  for (let i = 0; i < 4; i++) {
    const m = makeMatch({
      id: `cons-qf-${i + 1}`,
      bracket: "consolation",
      roundKey: "qf",
      roundLabel: "Consolation QF",
      table: (i % 2) + 1,
      source1: makeSlot(mainR1[i * 2].id, "loser"),
      source2: makeSlot(mainR1[i * 2 + 1].id, "loser"),
    });
    consQF.push(m);
    matches.push(m);
  }

  // 6. Consolation SF (2 matches)
  const consSF = [];
  for (let i = 0; i < 2; i++) {
    const m = makeMatch({
      id: `cons-sf-${i + 1}`,
      bracket: "consolation",
      roundKey: "sf",
      roundLabel: "Consolation SF",
      table: i + 1,
      source1: makeSlot(consQF[i * 2].id, "winner"),
      source2: makeSlot(consQF[i * 2 + 1].id, "winner"),
    });
    consSF.push(m);
    matches.push(m);
  }

  // 7. Consolation Final (1 match)
  const consFinal = makeMatch({
    id: "cons-final-1",
    bracket: "consolation",
    roundKey: "final",
    roundLabel: "Consolation Final",
    table: 2,
    source1: makeSlot(consSF[0].id, "winner"),
    source2: makeSlot(consSF[1].id, "winner"),
  });
  matches.push(consFinal);

  const bracket = {
    tables: 2,
    hasDummy: Boolean(dummyAssignedTo),
    dummyAssignedTo,
    matches,
    eliminatedIds: [],
    mainChampion: null,
    consolationChampion: null,
  };

  // Auto-propagate any initial BYE matches into Main QF and Consolation QF
  return propagateBracket(bracket);
}

export function propagateBracket(bracket) {
  if (!bracket || !Array.isArray(bracket.matches)) return bracket;

  const byId = new Map(bracket.matches.map((m) => [m.id, { ...m }]));
  const eliminatedSet = new Set();

  for (const m of byId.values()) {
    if (m.source1) {
      const src = byId.get(m.source1.fromMatchId);
      m.player1 = src ? src[m.source1.side] || null : null;
    }
    if (m.source2) {
      const src = byId.get(m.source2.fromMatchId);
      m.player2 = src ? src[m.source2.side] || null : null;
    }

    // Clear stale winner/loser if an upstream player changed
    if (m.winner && m.player1 && m.player2) {
      const validIds = new Set([m.player1.id, m.player2.id]);
      if (!validIds.has(m.winner.id)) {
        m.winner = null;
        m.loser = null;
      }
    }

    // Handle BYE auto-advance inside later rounds if one side is BYE
    if (m.player1?.isBye && m.player2 && !m.player2.isBye) {
      m.winner = m.player2;
      m.loser = m.player1;
    } else if (m.player2?.isBye && m.player1 && !m.player1.isBye) {
      m.winner = m.player1;
      m.loser = m.player2;
    }

    // Track eliminations per rules:
    // - Main R1 losers go to Consolation QF (not eliminated yet)
    // - Main R2+ losers are eliminated (do NOT drop to Consolation)
    // - Consolation losers are eliminated
    if (m.loser && !m.loser.isBye && !m.loser.isDummy) {
      if (m.bracket === "consolation" || (m.bracket === "main" && m.roundKey !== "r1")) {
        eliminatedSet.add(m.loser.id);
      }
    }
  }

  const mainFinal = byId.get("main-final-1");
  const consFinal = byId.get("cons-final-1");

  return {
    ...bracket,
    matches: Array.from(byId.values()),
    eliminatedIds: Array.from(eliminatedSet),
    mainChampion: mainFinal?.winner && !mainFinal.winner.isBye ? mainFinal.winner : null,
    consolationChampion: consFinal?.winner && !consFinal.winner.isBye ? consFinal.winner : null,
  };
}

export function applyMatchResult(bracket, matchId, winner) {
  if (!bracket || !Array.isArray(bracket.matches)) return bracket;

  const updatedMatches = bracket.matches.map((m) => {
    if (m.id !== matchId) return m;
    const loser =
      m.player1?.id === winner.id ? m.player2 : m.player2?.id === winner.id ? m.player1 : null;
    return { ...m, winner, loser };
  });

  return propagateBracket({ ...bracket, matches: updatedMatches });
}

export function getActiveTableMatches(bracket) {
  const matches = bracket?.matches || [];
  const playable = matches.filter(
    (m) => !m.winner && m.player1 && m.player2 && !m.player1.isBye && !m.player2.isBye
  );
  return {
    table1: playable.find((m) => m.table === 1) || null,
    table2: playable.find((m) => m.table === 2) || null,
  };
}
