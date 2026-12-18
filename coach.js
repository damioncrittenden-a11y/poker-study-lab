"use strict";

// The Full hands coach, ported from Table Pace (coach/Coach.kt). After each hand it grades the
// decision that put the most chips at stake, using only what was known when it was made.
// Opponents' hands are weighed by how likely this table's simulated opponents (Holdem.playOpponents)
// were to take the actions they took, as Table Pace's coach read its own bots.
const Coach = (() => {
  const H = typeof Holdem !== "undefined" ? Holdem : require("./holdem.js");
  const M = typeof PokerMath !== "undefined" ? PokerMath : require("./poker-math.js");
  const percent = (value) => (100 * value).toFixed(1) + "%";
  const bb = (chips, blind) => {
    const value = chips / blind;
    return (Math.abs(value) >= 10 ? value.toFixed(0) : value.toFixed(1)) + " bb";
  };
  const seatName = (id) => id === 0 ? "You" : "Seat " + (id + 1);
  const raiseActions = new Set(["bet", "raise to"]);

  // What you could see at a decision, taken before your action changes the hand. habits is what the
  // bots had counted about you; with the hand's seed it makes them read your bet as they would live.
  function snapshot(hand, seen, opponents = null, habits = null) {
    const options = H.legal(hand);
    return {
      habits: habits ? { ...habits } : null,
      seed: H.decisionContext(hand, hand.players[0], options).ref.seed,
      street: hand.street, board: [...hand.board], cards: [...hand.players[0].cards], pot: H.potOf(hand),
      odds: options.call > 0 ? H.potOdds(hand, 0, options.call) : { call: 0, finalPot: 0, equity: 0 },
      high: hand.high, raiseSize: hand.raiseSize, blind: hand.blind, unopened: options.unopened, smallBlind: hand.smallBlind,
      bigBlind: hand.bigBlind, log: hand.log.slice(), seen: seen.slice(),
      opponents: opponents ? opponents.map((entry) => (entry ? (typeof entry === "string" ? { style: entry } : { ...entry }) : null)) : null,
      players: hand.players.map(({ id, stack, street, total, folded, start, faced }) =>
        ({ id, stack, street, total, folded, start, faced })),
    };
  }

  // Your move (fold, check, call or raise to a total) with the chips it put at stake.
  function decision(hand, move, to, seen, opponents = null, habits = null) {
    const options = H.legal(hand);
    const added = move === "raise" ? to - hand.players[0].street : move === "call" ? options.call : 0;
    return { move, to, stake: Math.max(added, options.call), snapshot: snapshot(hand, seen, opponents, habits) };
  }

  // The decision with the most chips at stake (chips added or chips asked to call); ties go to the
  // later decision and a free check is never judged.
  function keyDecision(decisions) {
    let key = null;
    for (const decision of decisions) {
      if (decision.stake > 0 && (!key || decision.stake >= key.stake)) key = decision;
    }
    return key;
  }

  function seatOpponent(snapshot, seat, override = undefined) {
    if (override !== undefined) return override;
    return snapshot.opponents ? snapshot.opponents[seat] ?? null : null;
  }

  function seatLabel(snapshot, seat) {
    const opponent = seatOpponent(snapshot, seat);
    const info = opponent && H.Styles ? H.Styles.info(typeof opponent === "string" ? opponent : opponent.style) : null;
    return info ? seatName(seat) + " (" + info.label + ")" : seatName(seat);
  }

  // Every two-card hand the opponent could hold, weighted by the chance its earlier actions in
  // this hand had under the simulated opponents' rules (including that seat's style and level).
  function weightedRange(snapshot, seat, cache = new Map(), opponent = undefined) {
    const dead = new Set([...snapshot.cards, ...snapshot.board]);
    const seen = snapshot.seen.filter((decision) => decision.seat === seat);
    const seatStyle = seatOpponent(snapshot, seat, opponent);
    let range = M.allCombos().filter(({ cards }) => !dead.has(cards[0]) && !dead.has(cards[1]))
      .map(({ cards }) => ({ cards, weight: 1 }));
    for (const context of seen) {
      scoreTogether(context, seatStyle, range);
      for (const entry of range) {
        const odds = H.actionOdds(strengthOf(entry.cards, context.board, cache, seatStyle), context, seatStyle);
        entry.weight *= odds[context.action];
      }
      range = range.filter(({ weight }) => weight > 0);
    }
    return range;
  }

  // A styled seat's equity comes from samples shared by every hand it could hold, so the hands still
  // possible are scored in one pass and actionOdds then reads each one's own row. Scoring them one by one
  // gives the same numbers far more slowly, as does a wrong guess here at which decisions use equity
  // (Holdem.styledPlan: all of them after the flop, and calls of a big raise before it).
  function scoreTogether(context, opponent, range) {
    const onEquity = context.street > 0 || context.facingAllIn ||
      (context.raises > 0 && (context.effBB <= M.SHORT_BB || context.call >= 0.35 * Math.max(1, context.stack)));
    const inputs = onEquity ? H.equityInputs(context, opponent) : null;
    if (inputs?.ranges.length) M.equityTable(M.decisionSamples(inputs.key, inputs.board, inputs.ranges), range);
  }

  function rangeNote(snapshot, seat, range) {
    const who = seatLabel(snapshot, seat);
    const total = range.reduce((sum, { weight }) => sum + weight, 0);
    if (!total) return who + ": no hand fits; any two cards assumed.";
    if (!snapshot.board.length) {
      const byClass = new Map();
      for (const { cards, weight } of range) {
        const name = M.classOf(cards[0], cards[1]).name;
        byClass.set(name, (byClass.get(name) ?? 0) + weight);
      }
      const likely = [...byClass].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name);
      return who + ": most likely hands " + likely.join(", ") + ".";
    }
    const board = snapshot.board;
    const made = range.reduce((sum, { cards, weight }) =>
      sum + (M.category(M.evaluate([...cards, ...board])) > boardCategory(board) ? weight : 0), 0);
    return who + ": about " + percent(made / total) +
      " of the hands that fit their actions have made more than the board shows (a pair or better of their own).";
  }

  // The hand the board makes by itself: its pairs and sets, or all five cards on the river.
  function boardCategory(board) {
    if (board.length === 5) return M.category(M.evaluate(board));
    const counts = new Map();
    for (const card of board) counts.set(card[0], (counts.get(card[0]) ?? 0) + 1);
    const sizes = [...counts.values()].sort((a, b) => b - a);
    return sizes[0] === 4 ? 7 : sizes[0] === 3 ? 3 : sizes[0] === 2 && sizes[1] === 2 ? 2 : sizes[0] === 2 ? 1 : 0;
  }

  // Simulated opponents' strength for a hand on a board, computed once per hand graded.
  // Keyed separately for styled seats (handRead) vs standard seats (opponentStrength) so mixed tables never collide.
  function strengthOf(cards, board, cache, opponent = null) {
    const kind = opponent && (typeof opponent === "string" ? opponent : opponent.style);
    const prefix = kind && kind !== "standard" ? "styled:" : "";
    const key = prefix + cards[0] + cards[1] + board.join("");
    let strength = cache.get(key);
    if (strength === undefined) {
      strength = H.opponentStrength({ cards }, board, opponent);
      cache.set(key, strength);
    }
    return strength;
  }

  function liveOpponents(snapshot) {
    return snapshot.players.filter((player) => player.id !== 0 && !player.folded && player.start > 0);
  }

  function preflop(snapshot, decision) {
    const players = snapshot.players.filter(({ start }) => start > 0);
    const seats = snapshot.players.length;
    let raises = 0;
    let limpers = 0;
    for (const entry of snapshot.log) {
      if (entry.street !== 0) continue;
      if (raiseActions.has(entry.action)) raises += 1;
      else if (entry.action === "call" && raises === 0) limpers += 1;
    }
    let behind = 0;
    for (let seat = 0; seat !== snapshot.bigBlind;) {
      seat = (seat + 1) % seats;
      const player = snapshot.players[seat];
      if (player.start > 0 && !player.folded) behind += 1;
    }
    const others = players.filter(({ id, folded }) => id !== 0 && !folded).map(({ start }) => start);
    const effBB = Math.min(snapshot.players[0].start, Math.max(0, ...others)) / snapshot.blind;
    const seatKind = snapshot.bigBlind === 0 ? "bb" : snapshot.smallBlind === 0 ? "sb" : "other";
    const pct = M.chartPercent({ raises, limpers, effBB, behind, players: players.length,
      heroIsBB: seatKind === "bb", seatKind, raiseBB: snapshot.high / snapshot.blind });
    const maxTier = M.maxTierFor(pct);
    const [first, second] = snapshot.cards;
    const tier = M.tierOf(first, second);
    const name = M.classOf(first, second).name;
    const played = decision.move === "call" || decision.move === "raise";
    const grade = M.preflopVerdict(played, tier, maxTier);
    const spot = raises === 0 ? (effBB <= 12 ? "all in or fold at " + effBB.toFixed(1) + " bb" :
      limpers ? "after " + limpers + (limpers === 1 ? " limper" : " limpers") : "first in") :
      raises === 1 ? "facing one raise" : "facing a re-raise";
    let sentence;
    if (grade.verdict === "risky") sentence = name + " is weaker than the hands worth playing " + spot + " from this seat.";
    else if (grade.verdict === "tooCautious") sentence = name + " is among the hands worth playing " + spot + " from this seat.";
    else if (played) sentence = name + (grade.close ? " is at the edge of" : " fits") + " the hands worth playing " + spot + " from this seat.";
    else sentence = name + (grade.close ? " is just below" : " is well below") + " the hands worth playing " + spot + " from this seat.";
    return {
      kind: "preflop", ...grade, sentence,
      lines: [
        "Starting-hand chart (Table Pace’s Chen-formula ranking of the 169 hand types): " + name +
          " is in group " + tier + " of 10.",
        "From this spot about the top " + pct.toFixed(1) + "% of hands are worth playing (" +
          players.length + " dealt in, " + behind + " still to act behind you, " + raises + " raise" +
          (raises === 1 ? "" : "s") + (raises === 0 && limpers ? " and " + limpers + " limp" + (limpers === 1 ? "" : "s") : "") +
          " before you, " + effBB.toFixed(1) + " bb effective), which covers groups 1 to " + maxTier + ".",
        "One group either side of the line counts as close.",
      ],
    };
  }

  function facing(snapshot, decision, options) {
    const live = liveOpponents(snapshot);
    const cache = new Map();
    const ranges = live.map(({ id }) => weightedRange(snapshot, id, cache));
    const result = M.equity(snapshot.cards, snapshot.board, ranges, options);
    const needed = snapshot.odds.equity;
    const called = decision.move === "call";
    const grade = M.facingVerdict(called, result.equity, needed);
    const gap = "You needed " + percent(needed) + " and had about " + percent(result.equity) + ".";
    const sentence = grade.verdict === "risky" ? "The call did not win often enough to pay for itself. " + gap :
      grade.verdict === "tooCautious" ? "Calling would have paid. " + gap :
      (grade.close ? "Close either way. " : called ? "The call paid for itself. " : "Folding was right. ") + gap;
    return {
      kind: "facing", ...grade, sentence, trials: result.trials,
      lines: [
        "Break-even: " + snapshot.odds.call + " to call ÷ " + snapshot.odds.finalPot + " final pot = " + percent(needed) + ".",
        "Estimated equity: " + percent(result.equity) + " over " + result.trials.toLocaleString("en") + " simulated run-outs.",
        "Within 5 points of break-even counts as close.",
        ...live.map(({ id }, index) => rangeNote(snapshot, id, ranges[index])),
      ],
    };
  }

  function foldChance(snapshot, player, range, target, added, cache) {
    if (player.stack === 0) return 0;
    const opponent = seatOpponent(snapshot, player.id);
    const context = H.hypotheticalContext(snapshot, player, target, added);
    scoreTogether(context, opponent, range);
    let total = 0;
    let folds = 0;
    for (const { cards, weight } of range) {
      total += weight;
      folds += weight * H.actionOdds(strengthOf(cards, snapshot.board, cache, opponent), context, opponent).fold;
    }
    return total ? folds / total : 0;
  }

  function betting(snapshot, decision, options) {
    const live = liveOpponents(snapshot);
    const cache = new Map();
    const ranges = live.map(({ id }) => weightedRange(snapshot, id, cache));
    const target = decision.to;
    const added = target - snapshot.players[0].street;
    const reach = Math.max(0, ...live.map((player) => player.street + player.stack));
    const risked = added - Math.max(0, target - reach);
    const calls = live.reduce((sum, player) => sum + Math.min(Math.max(0, target - player.street), player.stack), 0);
    const bigger = snapshot.pot + risked + calls;
    const folds = live.map((player, index) => foldChance(snapshot, player, ranges[index], target, added, cache));
    const fold = folds.reduce((product, chance) => product * chance, 1);
    const result = M.equity(snapshot.cards, snapshot.board, ranges, options);
    const ev = M.bettingEv(fold, snapshot.pot, result.equity, bigger, risked);
    const grade = M.bettingVerdict(ev, snapshot.pot);
    const word = snapshot.unopened ? "bet" : "raise";
    const sentence = (grade.verdict === "risky" ? "This " + word + " loses about " + bb(-ev, snapshot.blind) + " on average." :
      grade.close ? "This " + word + " is close to break-even (" + bb(ev, snapshot.blind) + ")." :
      "This " + word + " gains about " + bb(ev, snapshot.blind) + " on average.") +
      " Everyone folds about " + percent(fold) + " of the time and you have about " + percent(result.equity) + " when called.";
    return {
      kind: "betting", ...grade, sentence, trials: result.trials,
      lines: [
        "EV = fold × pot + (1 − fold) × (equity × final pot − chips risked) = " + percent(fold) + " × " + snapshot.pot +
          " + " + percent(1 - fold) + " × (" + percent(result.equity) + " × " + bigger + " − " + risked + ") = " +
          ev.toFixed(1) + " chips.",
        "Chips risked: " + risked + (risked < added ? " (the rest could not be called)" : "") + "; final pot if called: " + bigger + ".",
        "A loss of up to 10% of the pot counts as close. Raises against you are not modelled.",
        ...live.map(({ id }, index) => rangeNote(snapshot, id, ranges[index]) + " They fold about " +
          percent(folds[index]) + " to this " + (snapshot.unopened ? "bet" : "raise") + "."),
      ],
    };
  }

  function assess(decisions, options = {}) {
    const decision = keyDecision(decisions);
    if (!decision) return null;
    const snapshot = options.opponents !== undefined
      ? { ...decision.snapshot, opponents: options.opponents }
      : decision.snapshot;
    const settings = { trials: options.trials ?? 3000, timeLimitMs: options.timeLimitMs,
      rng: M.rng(M.seedFrom([...snapshot.cards, ...snapshot.board, decision.move, decision.stake].join(" "))) };
    const graded = snapshot.street === 0 ? preflop(snapshot, decision) :
      decision.move === "raise" ? betting(snapshot, decision, settings) : facing(snapshot, decision, settings);
    const label = graded.verdict === "risky" ? (decision.move === "call" ? "Risky call" : decision.move === "raise" ? "Risky " + (snapshot.unopened ? "bet" : "raise") : "Risky play") :
      graded.verdict === "tooCautious" ? "Too cautious" : graded.close ? "Close, fine" : "Good decision";
    return { ...graded, label, decision, street: H.streets[snapshot.street], stake: decision.stake };
  }

  return { snapshot, decision, keyDecision, weightedRange, assess };
})();

if (typeof module !== "undefined") module.exports = Coach;
