"use strict";

const Holdem = (() => {
  const ranks = "23456789TJQKA";
  const suits = "♣♦♥♠";
  const streets = ["Preflop", "Flop", "Turn", "River"];
  const categories = ["High card", "One pair", "Two pair", "Three of a kind", "Straight",
    "Flush", "Full house", "Four of a kind", "Straight flush"];

  function deckFor(random) {
    const deck = [...ranks].flatMap((rank) => [...suits].map((suit) => rank + suit));
    for (let index = deck.length - 1; index > 0; index -= 1) {
      const pick = Math.floor(random() * (index + 1));
      [deck[index], deck[pick]] = [deck[pick], deck[index]];
    }
    return deck;
  }

  function rankOf(card) {
    return ranks.indexOf(card[0]) + 2;
  }

  function straightHigh(descendingRanks) {
    const unique = [...new Set(descendingRanks)];
    if (unique[0] === 14) unique.push(1);
    return unique.find((high, index) => unique[index + 4] === high - 4) ?? 0;
  }

  function rankFive(cards) {
    const descending = cards.map(rankOf).sort((a, b) => b - a);
    const groups = [...new Set(descending)].map((rank) => ({
      rank,
      count: descending.filter((value) => value === rank).length,
    })).sort((a, b) => b.count - a.count || b.rank - a.rank);
    const [first, second] = groups;
    const flush = cards.every((card) => card[1] === cards[0][1]);
    const straight = straightHigh(descending);
    if (flush && straight) return [8, straight];
    if (first.count === 4) return [7, first.rank, second.rank];
    if (first.count === 3 && second.count === 2) return [6, first.rank, second.rank];
    if (flush) return [5, ...descending];
    if (straight) return [4, straight];
    const groupRanks = groups.map(({ rank }) => rank);
    if (first.count === 3) return [3, ...groupRanks];
    if (first.count === 2 && second.count === 2) return [2, ...groupRanks];
    if (first.count === 2) return [1, ...groupRanks];
    return [0, ...descending];
  }

  function compare(left, right) {
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) return left[index] - right[index];
    }
    return 0;
  }

  function bestOf(cards) {
    let best = [-1];
    // At most two cards are excluded when choosing the best five.
    if (cards.length === 5) return rankFive(cards);
    for (let first = 0; first < cards.length; first += 1) {
      const remaining = cards.filter((_, index) => index !== first);
      const candidate = bestOf(remaining);
      if (compare(candidate, best) > 0) best = candidate;
    }
    return best;
  }

  function orderAfter(players, seat) {
    return players.slice(seat + 1).concat(players.slice(0, seat + 1));
  }

  const potOf = (hand) => hand.players.reduce((sum, player) => sum + player.total, 0);
  const contenders = (hand) => hand.players.filter(({ folded }) => !folded);

  function potOdds(hand, seat, call) {
    const heroTotal = hand.players[seat].total;
    const heroCap = heroTotal + call;
    const contendersMax = Math.max(0, ...hand.players
      .filter((player) => player.id !== seat && !player.folded && (player.stack === 0 || player.total >= heroCap))
      .map(({ total }) => total));
    const cap = Math.min(heroCap, contendersMax);
    const rebate = hand.players.reduce((sum, player) => {
      if (player.id === seat) return sum;
      return sum + Math.max(0, Math.min(player.total, heroCap) - cap);
    }, 0);
    const effectiveCall = Math.max(0, cap - heroTotal - rebate);
    const finalPot = hand.players.reduce((sum, player) =>
      sum + (player.id === seat ? cap : Math.min(player.total, cap)), 0);
    return { call: effectiveCall, finalPot, equity: effectiveCall > 0 && finalPot > 0 ? effectiveCall / finalPot : 0 };
  }

  function contestablePot(hand, seat, call) {
    return potOdds(hand, seat, call).finalPot;
  }

  function commit(player, chips) {
    player.stack -= chips;
    player.street += chips;
    player.total += chips;
  }

  function record(hand, player, action, amount = 0) {
    hand.log.push({ street: hand.street, seat: player.id, action, amount });
  }

  // Table Pace's button rule (Tournament.nextSeating). The big blind moves to the next player with chips, so
  // nobody skips it. Last hand's big blind posts the small blind; if that player busted, nobody does.
  // "previous" is the last hand's { button, bigBlind }, or null on a table's first hand.
  function nextSeating(stacks, previous) {
    const count = stacks.length;
    const liveCount = stacks.filter((stack) => stack > 0).length;
    if (liveCount < 2) throw Error("Invalid table");
    const step = (from, by) => {
      let seat = from;
      do seat = (seat + by + count) % count; while (!(stacks[seat] > 0));
      return seat;
    };
    const next = (seat) => step(seat, 1);
    if (!previous) {
      const button = next(count - 1);
      const smallBlind = liveCount === 2 ? button : next(button);
      return { button, smallBlind, bigBlind: next(smallBlind) };
    }
    const bigBlind = next(previous.bigBlind);
    if (liveCount === 2) {
      const button = next(bigBlind);
      return { button, smallBlind: button, bigBlind };
    }
    const smallBlind = stacks[previous.bigBlind] > 0 ? previous.bigBlind : null;
    // The button moves to the next live seat, but never past the small blind (or the big blind without one).
    const distance = (seat) => (seat - previous.button - 1 + count) % count;
    const limit = smallBlind ?? bigBlind;
    const candidate = next(previous.button);
    const button = distance(candidate) < distance(limit) ? candidate : step(limit, -1);
    return { button, smallBlind, bigBlind };
  }

  // "seating" (from nextSeating) may leave out the small blind; without it the blinds follow the button.
  function begin(stacks, button, blind, random = Math.random, seating = null) {
    if (stacks.length < 2 || stacks.length > 8 || stacks.filter((stack) => stack > 0).length < 2 ||
        !stacks.every((stack) => Number.isSafeInteger(stack) && stack >= 0) ||
        !Number.isSafeInteger(blind) || blind < 2 || !stacks[button]) throw Error("Invalid table");
    const hand = {
      players: stacks.map((stack, id) => ({
        id, stack, start: stack, total: 0, street: 0, faced: null, cards: [], folded: stack === 0,
      })),
      button, smallBlind: null, bigBlind: null, blind, deck: deckFor(random), board: [], street: 0, cursor: button,
      actor: null, high: blind, raiseSize: blind, log: [], awards: null,
    };
    const active = orderAfter(hand.players, button).filter(({ folded }) => !folded);
    const headsUp = active.length === 2;
    let [small, big] = headsUp ? [hand.players[button], active[0]] : active;
    if (seating) {
      // The blinds must be the next live seats after the button; only a table of three or more can lack one.
      if (seating.smallBlind === null && !headsUp) [small, big] = [null, active[0]];
      if ((seating.button ?? button) !== button || seating.smallBlind !== (small ? small.id : null) ||
          seating.bigBlind !== big.id) throw Error("Invalid seating");
    }
    hand.smallBlind = small ? small.id : null;
    hand.bigBlind = big.id;
    for (let card = 0; card < 2; card += 1) {
      for (const player of active) player.cards.push(hand.deck.pop());
    }
    for (const [player, size, label] of [[small, Math.floor(blind / 2), "small blind"], [big, blind, "big blind"]]) {
      if (!player) continue;
      const chips = Math.min(player.stack, size);
      commit(player, chips);
      record(hand, player, label, chips);
    }
    hand.cursor = big.id;
    advance(hand);
    return hand;
  }

  function advertisedBet(hand, active) {
    // Without another stack to bet against, only a live opponent's actual commitment can be called.
    return active.filter(({ stack }) => stack > 0).length <= 1
      ? Math.max(...active.map(({ street }) => street)) : hand.high;
  }

  function legal(hand) {
    if (hand.actor === null || hand.awards) return null;
    const player = hand.players[hand.actor];
    const active = contenders(hand);
    const target = advertisedBet(hand, active);
    const call = Math.min(player.stack, Math.max(0, target - player.street));
    const max = player.street + player.stack;
    const fullRaise = hand.high + hand.raiseSize;
    const raiseAllowed = active.some((other) => other !== player && other.stack > 0) &&
      max > hand.high && (player.faced === null || hand.high - player.faced >= hand.raiseSize);
    return { call, min: raiseAllowed ? Math.min(fullRaise, max) : null, max, fullRaise, unopened: hand.high === 0 };
  }

  function act(hand, action, target) {
    const options = legal(hand);
    if (!options) return false;
    const player = hand.players[hand.actor];
    if (action === "fold" && options.call > 0) {
      player.folded = true;
      record(hand, player, "fold");
    } else if (action === "check" && options.call === 0) {
      record(hand, player, "check");
    } else if (action === "call" && options.call > 0) {
      commit(player, options.call);
      record(hand, player, "call", options.call);
    } else if (action === "raise" && options.min !== null && Number.isSafeInteger(target) &&
               target >= options.min && target <= options.max) {
      const increase = target - hand.high;
      commit(player, target - player.street);
      if (increase >= hand.raiseSize) hand.raiseSize = increase;
      hand.high = target;
      record(hand, player, options.unopened ? "bet" : "raise to", target);
    } else {
      return false;
    }
    player.faced = hand.high;
    hand.cursor = player.id;
    advance(hand);
    return true;
  }

  function advance(hand) {
    while (!hand.awards) {
      const active = contenders(hand);
      if (active.length === 1) {
        settle(hand, active);
        return;
      }
      const stacksInPlay = active.filter(({ stack }) => stack > 0).length;
      const target = advertisedBet(hand, active);
      const player = orderAfter(hand.players, hand.cursor).find((seat) =>
        !seat.folded && seat.stack > 0 && (seat.street < target || (stacksInPlay > 1 && seat.faced === null)));
      if (player) {
        hand.actor = player.id;
        return;
      }
      if (hand.street === 3) {
        settle(hand, active);
        return;
      }
      hand.street += 1;
      hand.deck.pop();
      for (let count = hand.street === 1 ? 3 : 1; count > 0; count -= 1) hand.board.push(hand.deck.pop());
      hand.high = 0;
      hand.raiseSize = hand.blind;
      hand.cursor = hand.button;
      for (const seat of hand.players) {
        seat.street = 0;
        seat.faced = null;
      }
    }
  }

  function settle(hand, active) {
    const ranked = new Map(active.length > 1 ? active.map((player) => [player, bestOf([...player.cards, ...hand.board])]) : []);
    const paid = orderAfter(hand.players, hand.button).filter(({ total }) => total > 0);
    const levels = [...new Set(paid.map(({ total }) => total))].sort((a, b) => a - b);
    const pots = [];
    let last = 0;
    for (const level of levels) {
      const contributors = paid.filter(({ total }) => total >= level);
      const amount = (level - last) * contributors.length;
      last = level;
      const eligible = contributors.filter(({ folded }) => !folded);
      const previous = pots[pots.length - 1];
      // Folded players' chips are dead money in the pot they went into, not a pot of their own:
      // only a live player's all-in total starts a new side pot.
      if (contributors.length > 1 && previous && !previous.returned && previous.eligible.length === eligible.length &&
          previous.eligible.every((player, index) => player === eligible[index])) {
        previous.amount += amount;
      } else {
        pots.push({ amount, eligible, returned: contributors.length === 1, owner: contributors[0] });
      }
    }
    const awards = [];
    for (const { amount, eligible, returned, owner } of pots) {
      if (returned) {
        owner.stack += amount;
        awards.push({ amount, winners: [owner.id], returned: true });
        continue;
      }
      let winners = eligible.slice(0, 1);
      for (const player of eligible.slice(1)) {
        const comparison = compare(ranked.get(player), ranked.get(winners[0]));
        if (comparison > 0) winners = [player];
        if (comparison === 0) winners.push(player);
      }
      const share = Math.floor(amount / winners.length);
      winners.forEach((player, index) => { player.stack += share + Number(index < amount % winners.length); });
      awards.push({ amount, winners: winners.map(({ id }) => id), returned: false,
        category: ranked.size ? categories[ranked.get(winners[0])[0]] : null });
    }
    hand.awards = awards;
    hand.actor = null;
    hand.showdown = ranked.size > 0;
  }

  let math = null;
  function getMath() {
    if (!math) math = typeof PokerMath !== "undefined" ? PokerMath : require("./poker-math.js");
    return math;
  }

  // ---- Table Pace opponent styles (bots/Bots.kt, RangeModel.kt, BoardRead.kt) ----------
  // Habits.kt's counts and Read are with the foundations below; a style's learn figure sets how much it acts.
  const Styles = (() => {
    const meta = {
      rock: { key: "rock", label: "Careful", name: "Moss",
        blurb: "plays few hands, only raises with a big hand, and folds to big bets" },
      station: { key: "station", label: "Calls a lot", name: "Pip",
        blurb: "plays lots of hands and calls bets all the way down, but rarely bluffs" },
      shark: { key: "shark", label: "Sharp", name: "Vega",
        blurb: "plays more hands near the button, re-raises and check-raises" },
      maniac: { key: "maniac", label: "Wild", name: "Blaze",
        blurb: "plays lots of hands, bets and raises often, and bluffs the last card far too much" },
      regular: { key: "regular", label: "Steady", name: "Juno",
        blurb: "plays solid hands and bets the flop after raising, but often gives up on the turn" },
    };
    const list = Object.keys(meta);
    const levels = ["easy", "medium", "hard"];
    const EASY_MISTAKE_RATE = 0.2;

    const mediumTable = {
      rock: { openPct: 16, limpShare: 0.2, callPct: 8, threeBetPct: 2.5, pushScale: 0.75,
        assumePct: 14, believe: 0.2, callMargin: 0.06, valueBetEq: 0.66, valueBetFreq: 0.8,
        raiseEq: 0.80, bluffFreq: 0.03, cbetFreq: 0.45, betSizeLo: 0.45, betSizeHi: 0.6, jitter: 0.03,
        mistakeRate: 0, threeBetBluffPct: 0, riverBluff: 0.5, barrelFreq: 0.3, checkRaiseFreq: 0,
        semiBluffFreq: 0.1, bluffRaise: 0, bigBetMargin: 0.08, steal: 1, smart: 0.5, learn: 0.4 },
      station: { openPct: 40, limpShare: 0.75, callPct: 30, threeBetPct: 2.0, pushScale: 1.0,
        assumePct: 55, believe: 0.85, callMargin: -0.10, valueBetEq: 0.70, valueBetFreq: 0.55,
        raiseEq: 0.85, bluffFreq: 0.04, cbetFreq: 0.3, betSizeLo: 0.4, betSizeHi: 0.55, jitter: 0.05,
        mistakeRate: 0, threeBetBluffPct: 0, riverBluff: 0.5, barrelFreq: 0.2, checkRaiseFreq: 0.02,
        semiBluffFreq: 0.15, bluffRaise: 0.1, bigBetMargin: 0, steal: 1, smart: 0.5, learn: 0.4 },
      shark: { openPct: 32, limpShare: 0.0, callPct: 12, threeBetPct: 7.0, pushScale: 1.1,
        assumePct: 30, believe: 0.5, callMargin: 0.02, valueBetEq: 0.56, valueBetFreq: 0.95,
        raiseEq: 0.70, bluffFreq: 0.18, cbetFreq: 0.7, betSizeLo: 0.55, betSizeHi: 0.8, jitter: 0.03,
        mistakeRate: 0, threeBetBluffPct: 4.0, riverBluff: 1.0, barrelFreq: 0.6, checkRaiseFreq: 0.25,
        semiBluffFreq: 0.6, bluffRaise: 0.35, bigBetMargin: 0, steal: 1.25, smart: 0.5, learn: 0.5 },
      maniac: { openPct: 60, limpShare: 0.05, callPct: 30, threeBetPct: 16.0, pushScale: 1.5,
        assumePct: 65, believe: 0.8, callMargin: -0.05, valueBetEq: 0.48, valueBetFreq: 1.0,
        raiseEq: 0.60, bluffFreq: 0.35, cbetFreq: 0.85, betSizeLo: 0.7, betSizeHi: 1.1, jitter: 0.06,
        mistakeRate: 0, threeBetBluffPct: 6.0, riverBluff: 1.8, barrelFreq: 0.75, checkRaiseFreq: 0.15,
        semiBluffFreq: 0.7, bluffRaise: 0.4, bigBetMargin: 0, steal: 1.1, smart: 0.5, learn: 0.4 },
      regular: { openPct: 26, limpShare: 0.1, callPct: 12, threeBetPct: 5.0, pushScale: 1.0,
        assumePct: 35, believe: 0.5, callMargin: 0.0, valueBetEq: 0.58, valueBetFreq: 0.9,
        raiseEq: 0.74, bluffFreq: 0.1, cbetFreq: 0.55, betSizeLo: 0.5, betSizeHi: 0.7, jitter: 0.04,
        mistakeRate: 0, threeBetBluffPct: 2.0, riverBluff: 0.8, barrelFreq: 0.25, checkRaiseFreq: 0.1,
        semiBluffFreq: 0.35, bluffRaise: 0.25, bigBetMargin: 0, steal: 1, smart: 0.5, learn: 0.4 },
    };

    function medium(style) {
      const key = String(style || "").toLowerCase();
      if (!Object.hasOwn(mediumTable, key)) throw new RangeError("Unknown opponent style: " + style);
      return { ...mediumTable[key] };
    }

    function easy(m) {
      return {
        ...m,
        openPct: Math.min(75, m.openPct * 1.25),
        limpShare: Math.min(0.9, m.limpShare + 0.3),
        callPct: m.callPct * 1.4,
        threeBetPct: m.threeBetPct * 0.6,
        believe: Math.min(0.95, m.believe + 0.15),
        callMargin: m.callMargin - 0.08,
        valueBetFreq: m.valueBetFreq * 0.8,
        bluffFreq: m.bluffFreq * 0.5,
        cbetFreq: m.cbetFreq * 0.7,
        jitter: m.jitter * 1.5,
        mistakeRate: EASY_MISTAKE_RATE,
        smart: 0,
        learn: 0,
      };
    }

    function hard(m) {
      return {
        ...m,
        openPct: Math.max(16, m.openPct * 0.85),
        limpShare: m.limpShare * 0.25,
        callPct: m.callPct * 0.75,
        pushScale: 1 + (m.pushScale - 1) * 0.5,
        believe: (m.believe + 0.5) / 2,
        callMargin: Math.min(0.04, Math.max(-0.05, m.callMargin * 0.5)),
        valueBetFreq: Math.max(0.9, m.valueBetFreq),
        bluffFreq: Math.min(0.15, Math.max(0.08, m.bluffFreq)),
        cbetFreq: Math.min(0.75, Math.max(0.5, m.cbetFreq)),
        betSizeLo: 0.5,
        betSizeHi: 0.75,
        jitter: m.jitter * 0.5,
        mistakeRate: 0,
        smart: 1,
        learn: Math.min(1, m.learn * 2),
      };
    }

    const cache = new Map();
    function params(style, level = "medium") {
      const key = String(style || "").toLowerCase();
      const lvl = String(level || "medium").toLowerCase();
      if (!levels.includes(lvl)) throw new RangeError("Unknown opponent level: " + level);
      const id = key + ":" + lvl;
      let built = cache.get(id);
      if (!built) {
        const base = medium(key);
        built = Object.freeze(lvl === "easy" ? easy(base) : lvl === "hard" ? hard(base) : base);
        cache.set(id, built);
      }
      return built;
    }

    function info(style) {
      const key = String(style || "").toLowerCase();
      return Object.hasOwn(meta, key) ? meta[key] : null;
    }

    return { list, levels, meta, info, medium, easy, hard, params, EASY_MISTAKE_RATE };
  })();

  function resolveOpponent(opponent) {
    if (!opponent) return null;
    const style = typeof opponent === "string" ? opponent : opponent.style;
    if (!style || style === "standard") return null;
    const key = String(style).toLowerCase();
    const level = String((typeof opponent === "object" && opponent.level) || "medium").toLowerCase();
    return { style: key, level, params: Styles.params(key, level) };
  }

  // BoardRead.kt: draws and board wetness from a player's two cards and the visible board.
  function flushDraw(cards, board) {
    const counts = [0, 0, 0, 0];
    for (const card of board) counts[suits.indexOf(card[1])] += 1;
    if (counts.some((count) => count >= 5)) return false;
    const s0 = suits.indexOf(cards[0][1]);
    const s1 = suits.indexOf(cards[1][1]);
    const same = s0 === s1 ? 1 : 0;
    const c0 = counts[s0] + 1 + same;
    const c1 = counts[s1] + 1 + same;
    return (c0 === 4 || c1 === 4) && Math.max(c0, c1) < 5;
  }

  function straightDraw(cards, board) {
    let onBoard = 0;
    for (const card of board) onBoard |= 1 << ranks.indexOf(card[0]);
    const all = onBoard | (1 << ranks.indexOf(cards[0][0])) | (1 << ranks.indexOf(cards[1][0]));
    const completing = new Set();
    for (let low = -1; low <= 8; low += 1) {
      let have = 0;
      let missing = -2;
      let holeHelps = false;
      for (let k = 0; k < 5; k += 1) {
        const r = low + k < 0 ? 12 : low + k;
        const bit = 1 << r;
        if (all & bit) {
          have += 1;
          if (!(onBoard & bit)) holeHelps = true;
        } else {
          missing = r;
        }
      }
      if (have === 5) return 0;
      if (have === 4 && holeHelps) completing.add(missing);
    }
    return Math.min(2, completing.size);
  }

  function strongDraw(cards, board) {
    return (board.length === 3 || board.length === 4) &&
      (flushDraw(cards, board) || straightDraw(cards, board) === 2);
  }

  function wetness(board) {
    if (board.length < 3) return 0.5;
    const suitCounts = [0, 0, 0, 0];
    let rankMask = 0;
    let paired = false;
    for (const card of board) {
      suitCounts[suits.indexOf(card[1])] += 1;
      const bit = 1 << ranks.indexOf(card[0]);
      if (rankMask & bit) paired = true;
      rankMask |= bit;
    }
    const maxSuit = Math.max(...suitCounts);
    const suitScore = maxSuit >= 3 ? 1 : maxSuit === 2 ? 0.5 : 0;
    let bestWindow = 0;
    for (let low = -1; low <= 8; low += 1) {
      let count = 0;
      for (let k = 0; k < 5; k += 1) {
        const r = low + k < 0 ? 12 : low + k;
        if (rankMask & (1 << r)) count += 1;
      }
      if (count > bestWindow) bestWindow = count;
    }
    const connScore = bestWindow >= 3 ? 1 : bestWindow === 2 ? 0.4 : 0;
    const wet = (suitScore + connScore) / 2;
    return paired ? wet * 0.6 : wet;
  }

  // Deterministic read of a hand for styled opponents and the coach: Chen percentile preflop, and a
  // heads-up equity estimate plus draw flags postflop so Bots.kt thresholds apply without Monte Carlo.
  function handRead(cards, board) {
    const M = getMath();
    const cls = M.classOf(cards[0], cards[1]);
    const pct = M.percentile(cls);
    if (board.length === 0) {
      return { pct, eq: 0.85 - 0.51 * Math.pow(pct / 100, 0.72), draw: false, cls: cls.name };
    }
    const rank = bestOf([...cards, ...board]);
    const holeRanks = cards.map(rankOf);
    const highHole = Math.max(holeRanks[0], holeRanks[1]);
    if (board.length === 5 && compare(rank, rankFive(board)) === 0) {
      return { pct, eq: 0.22, draw: false };
    }
    const boardCounts = new Map();
    for (const card of board) {
      const r = rankOf(card);
      boardCounts.set(r, (boardCounts.get(r) ?? 0) + 1);
    }
    const uniqueBoard = [...boardCounts.keys()].sort((a, b) => b - a);
    const pocket = holeRanks[0] === holeRanks[1];
    let pairRank = 0;
    let base = 0;
    if (rank[0] === 0 || ((rank[0] === 1 || rank[0] === 3) && !holeRanks.includes(rank[1]))) {
      base = 0.16 + highHole * 0.014;
    } else if (rank[0] === 2 && !pocket && boardCounts.get(rank[1]) === 2) {
      pairRank = rank[2];
    } else if (rank[0] === 2 && !pocket && boardCounts.get(rank[2]) === 2) {
      pairRank = rank[1];
    } else if (rank[0] === 1) {
      pairRank = rank[1];
    }
    if (pairRank) {
      const kicker = pocket ? pairRank : (holeRanks[0] === pairRank ? holeRanks[1] : holeRanks[0]);
      if (pocket && pairRank > uniqueBoard[0]) base = 0.80 + (pairRank - uniqueBoard[0]) * 0.012;
      else if (pairRank >= uniqueBoard[0]) base = 0.62 + kicker * 0.011;
      else if (pairRank >= (uniqueBoard[1] ?? 0)) base = 0.50 + kicker * 0.006;
      else base = 0.41 + pairRank * 0.005;
    } else if (!base) {
      base = rank[0] === 2 ? 0.83 : rank[0] === 3 ? 0.88 : rank[0] === 4 ? 0.91 :
        rank[0] === 5 ? 0.93 : rank[0] === 6 ? 0.96 : 0.99;
    }
    const fd = board.length < 5 && flushDraw(cards, board);
    const sd = board.length < 5 ? straightDraw(cards, board) : 0;
    const draw = board.length >= 3 && board.length <= 4 && (fd || sd === 2);
    if (board.length < 5 && (fd || sd > 0)) {
      const turn = board.length === 4;
      const bonus = (fd ? (turn ? 0.09 : 0.16) : 0) + (sd === 2 ? (turn ? 0.07 : 0.13) : sd === 1 ? (turn ? 0.03 : 0.06) : 0);
      if (base < 0.72) base = Math.min(0.75, base + bonus);
    }
    return { pct, eq: Math.min(0.99, Math.max(0.05, base)), draw };
  }

  function opponentStrength(player, board, opponent = null) {
    // A styled seat's postflop equity is worked out later, from these cards and the decision's context.
    if (resolveOpponent(opponent)) return { ...handRead(player.cards, board), cards: player.cards };
    if (board.length === 0) {
      const [a, b] = player.cards.map(rankOf).sort((x, y) => y - x);
      if (a === b) return 0.48 + a * 0.035;
      return (a + b) / 46 + Number(player.cards[0][1] === player.cards[1][1]) * 0.1 +
        Number(a - b <= 2) * 0.06;
    }
    const rank = bestOf([...player.cards, ...board]);
    const boardRanks = board.map(rankOf);
    const holeRanks = player.cards.map(rankOf);
    if (board.length === 5 && compare(rank, rankFive(board)) === 0) return 0.17;
    if (rank[0] === 0) return 0.15 + Math.max(...holeRanks) * 0.013;
    if (rank[0] === 1 && !holeRanks.includes(rank[1])) return 0.29;
    if (rank[0] === 1) return rank[1] >= Math.max(...boardRanks) ? 0.65 : 0.43;
    return Math.min(0.98, 0.58 + rank[0] * 0.07);
  }

  const raiseActions = new Set(["bet", "raise to"]);

  // How much of a style's assumed range an opponent holds: all of it until they raise preflop,
  // then tighter, though a short all-in stays wide (Bots.kt rangeFor, below full 1.3 play: Easy and Medium).
  function rangeShare(raised, allIn, startStack, blind) {
    if (!raised) return 1;
    return allIn && startStack <= 15 * blind ? 0.9 : 0.45;
  }

  // ---- Table Pace narrowing (RangeModel.preflopRange, postflopKeep and range; Bots.rangeFor) ----
  // A preflop spec is a number (the top percent of hands) or "lo:hi:lo2:hi2" (two bands of the ranking).
  // `hand` is a live hand or a coach snapshot: players, log, blind, smallBlind, bigBlind, street and board.
  // `prof` is the Profile of the seat being read; without one it is a Steady player (DEFAULT_PROFILE).
  // The returned hands can be cached arrays, so callers only read them.
  const steady = () => Profile.of(Styles.params("regular", "medium"));
  const filteredRanges = new Map();

  const rangeOf = (spec) => typeof spec === "number" ? Ranges.top(spec) : Ranges.band(...spec.split(":").map(Number));

  const RangeModel = {
    preflopSpec(hand, seat, prof = steady()) {
      const M = getMath();
      const { players, blind, smallBlind, bigBlind } = hand;
      const dealt = players.map(({ start }, id) => ({ id, start })).filter(({ start }) => start > 0);
      const count = dealt.length;
      const folded = new Set();
      const top = (pct) => clamp(Math.round(pct), 1, 100);
      const band = (...cuts) => cuts.map((cut) => clamp(Math.round(cut * 2), 0, 200) / 2).join(":");
      const price = M.callPrice(seat === bigBlind ? "bb" : seat === smallBlind ? "sb" : "other", count);
      const bluffs = prof.call + prof.threeBetBluff;
      let range = top(prof.open);
      let raises = 0;
      let limpers = 0;
      let bet = blind;
      for (const entry of handRecords(hand)) {
        if (entry.street !== 0) break;
        if (entry.seat === seat && entry.kind !== "fold") {
          const behind = preflopBehind(players.map(({ start }, id) => ({ start, folded: folded.has(id) })),
            seat, bigBlind);
          const eff = Math.min(players[seat].start,
            Math.max(0, ...dealt.filter(({ id }) => id !== seat && !folded.has(id)).map(({ start }) => start))) / blind;
          const open = Math.min(95, prof.open * M.openFactor(behind) * (behind <= 2 ? prof.steal : 1) *
            M.shortFactor(count));
          const tight = M.raiseTight(bet / blind);
          const value = prof.threeBetValue * tight;
          const firstIn = raises === 0 && limpers === 0 && seat !== bigBlind;
          if (entry.kind === "check") range = 100;
          else if (entry.kind === "raise") {
            if (raises === 0 && eff <= M.SHORT_BB) {
              range = top(M.pushPct(behind, eff, prof.pushScale, count) * (limpers > 0 ? 0.75 : 1));
            } else if (raises === 0) range = top(firstIn ? open : open * 0.45);
            else if (raises === 1) range = band(0, value, prof.call, bluffs);
            else range = top(Math.max(1, prof.threeBetValue * 0.3));
          } else if (raises === 0) range = top(firstIn ? open : open * 1.1);
          else if (raises === 1) {
            const callTo = prof.call * tight * price;
            range = band(value, Math.min(callTo, prof.call), bluffs, callTo);
          } else range = band(prof.threeBetValue * 0.3, prof.threeBetValue * 0.8 * price);
        }
        if (entry.kind === "raise") raises += 1;
        else if (entry.kind === "call" && raises === 0) limpers += 1;
        else if (entry.kind === "fold") folded.add(entry.seat);
        bet = Math.max(bet, entry.streetTotal);
      }
      return range;
    },
    preflopRange: (hand, seat, prof) => rangeOf(RangeModel.preflopSpec(hand, seat, prof)),

    // Share of weak hands left after the seat's bets, raises and calls since the flop (1 when none).
    postflopKeep(hand, seat, prof = steady()) {
      const records = handRecords(hand);
      const raiser = records.findLast(({ street, kind }) => street === 0 && kind === "raise")?.seat;
      let keep = 1;
      let betBefore = false;
      for (const street of [1, 2, 3]) {
        let betHere = false;
        for (const entry of records) {
          if (entry.seat !== seat || entry.street !== street) continue;
          if (entry.kind === "raise") {
            keep *= entry.toCallBefore === 0 ? Profile.betKeep(prof, street, raiser === seat, betBefore) : prof.raiseKeep;
            betHere = true;
          } else if (entry.kind === "call") keep *= prof.callKeep;
        }
        betBefore = betHere;
      }
      return Math.max(0.02, keep);
    },

    // What a bot with `params` reads into a seat, as {top, keep}. Hard (smart 1) follows every action under
    // the seat's profile; Easy and Medium assume their own share, narrowed by a preflop raise, and believe
    // only a bet on this street.
    spec(hand, seat, params, prof) {
      if (params.smart >= 1) {
        return { top: RangeModel.preflopSpec(hand, seat, prof), keep: RangeModel.postflopKeep(hand, seat, prof) };
      }
      const player = hand.players[seat];
      const bets = handRecords(hand).filter((entry) => entry.seat === seat && entry.kind === "raise");
      const share = params.assumePct *
        rangeShare(bets.some(({ street }) => street === 0), player.stack === 0, player.start, hand.blind);
      const betHere = hand.street > 0 && bets.some(({ street }) => street === hand.street);
      return { top: Math.round(clamp(share, 3, 95)), keep: betHere ? params.believe : 1 };
    },

    // The hands in a {top, keep} spec. After the flop, hands that do not connect with the board weigh
    // `keep` (BoardFilteredRange, as weights).
    cards({ top, keep }, board) {
      const base = rangeOf(top);
      if (keep >= 1 || board.length < 3) return base;
      const key = top + "|" + keep + "|" + board.join("");
      let filtered = filteredRanges.get(key);
      if (!filtered) {
        const M = getMath();
        filtered = base.map(({ cards, weight }) => ({
          cards, weight: M.connects(cards[0], cards[1], board) ? weight : weight * keep,
        }));
        if (filteredRanges.size >= 256) filteredRanges.delete(filteredRanges.keys().next().value);
        filteredRanges.set(key, filtered);
      }
      return filtered;
    },
    range: (hand, seat, prof, board = hand.board) => RangeModel.cards(
      { top: RangeModel.preflopSpec(hand, seat, prof), keep: RangeModel.postflopKeep(hand, seat, prof) }, board),
    rangeFor: (hand, seat, params, prof, board = hand.board) =>
      RangeModel.cards(RangeModel.spec(hand, seat, params, prof), board),
  };

  // ---- What a styled seat knows when it decides (Bots.kt TableInfo, profileOf, rangeFor, pressure) ----

  // The public part of the hand as it stands, kept with each decision so the coach can replay it.
  function publicHand(hand, players, log, opponents, habits, seed) {
    return {
      players: players.map(({ start, stack, total, street, folded }) => ({ start, stack, total, street, folded })),
      log, blind: hand.blind, smallBlind: hand.smallBlind, bigBlind: hand.bigBlind, street: hand.street,
      board: [...hand.board], opponents: opponents ? [...opponents] : null, habits: habits ? { ...habits } : null, seed,
    };
  }

  // Seeds the samples of one deal. It reads the deal without drawing from the game's random numbers.
  const dealSeed = (hand) => hand.seed ??
    [...hand.players.flatMap(({ cards }) => cards), ...hand.board, ...hand.deck].join("");

  // A bot seat is read by its own style and level; seat 0 is you, as the habits show you.
  function profileOf(ref, seat, params, habits) {
    const other = resolveOpponent(ref.opponents?.[seat]);
    if (other) return Profile.of(other.params);
    return seat === 0 ? Profile.hero(Read(habits, params.learn)) : steady();
  }

  // The sample key, board and ranges behind a styled seat's equity at one decision, one range for each
  // other live seat. `ablate` (tests only) switches one input off.
  function equityInputs(context, opponent, ablate) {
    const resolved = resolveOpponent(opponent);
    const ref = context.ref;
    if (!resolved || !ref) return null;
    const { params } = resolved;
    const habits = (ablate !== "pressure" && ref.habits) || {};
    const specs = [];
    ref.players.forEach((player, seat) => {
      if (seat === context.seat || player.folded) return;
      const prof = profileOf(ref, seat, params, habits);
      const spec = ablate === "narrowing" ? { top: clamp(Math.round(prof.open), 1, 100), keep: 1 }
        : RangeModel.spec(ref, seat, params, prof);
      specs.push(ablate === "boardFilter" ? { ...spec, keep: 1 } : spec);
    });
    const key = [ref.seed, context.seat, ref.street, ref.board.join(""),
      ...specs.map(({ top, keep }) => top + "*" + keep)].join("|");
    const ranges = specs.map((spec) => RangeModel.cards(spec, ref.board));
    return { key, board: ref.board, specs, ranges, trials: ablate === "iterations50" ? 50 : null };
  }

  const inputsSeen = new WeakMap();

  // equityInputs and the sample set, worked out once for each context and style.
  function decisionEquity(context, resolved, ablate) {
    let byStyle = inputsSeen.get(context);
    if (!byStyle) inputsSeen.set(context, byStyle = new Map());
    const id = resolved.style + ":" + resolved.level + ":" + (ablate ?? "");
    let found = byStyle.get(id);
    if (!found) {
      found = equityInputs(context, resolved, ablate);
      // With nobody left to read there is nothing to sample.
      if (found.ranges.length) {
        const M = getMath();
        found.set = M.decisionSamples(found.key, found.board, found.ranges, found.trials ?? M.DECISION_TRIALS);
      }
      byStyle.set(id, found);
    }
    return found;
  }

  // How much more than usual you fold to bets, as this bot acts on it (Bots.kt pressure).
  function pressureOn(context, params) {
    const ref = context.ref;
    const you = ref?.players[0];
    if (!you || params.learn <= 0 || context.seat === 0 || you.start === 0 || you.folded || you.stack === 0) return 0;
    const { pressure } = Read(ref.habits ?? {}, params.learn);
    return ref.players.filter(({ folded }) => !folded).length > 2 ? pressure * 0.5 : pressure;
  }

  function preflopBehind(players, seat, bigBlind) {
    const count = players.length;
    if (bigBlind === null || bigBlind === undefined || seat === bigBlind) return 0;
    let behind = 0;
    for (let cursor = seat; cursor !== bigBlind;) {
      cursor = (cursor + 1) % count;
      if (players[cursor].start > 0 && !players[cursor].folded) behind += 1;
    }
    return behind;
  }

  // What an opponent saw when it acted. The coach replays these to weigh the hands it could hold.
  function decisionContext(hand, player, options, opponents = null, habits = null) {
    const pot = potOf(hand);
    // Table Pace's price: chips you cannot match go back to their owner, so they are not in the pot.
    const cap = player.total + player.stack;
    const winnable = hand.players.reduce((sum, other) =>
      other.id === player.id ? sum : sum - Math.max(0, other.total - cap), pot);
    const live = contenders(hand);
    const others = live.filter((other) => other.id !== player.id);
    const maxOther = Math.max(0, ...others.map((other) => other.stack + other.street));
    let raises = 0;
    let limpers = 0;
    let lastPreflopRaiser = -1;
    let checked = false;
    let betLastStreet = false;
    for (const entry of hand.log) {
      if (entry.street === 0) {
        if (raiseActions.has(entry.action)) { raises += 1; lastPreflopRaiser = entry.seat; }
        else if (entry.action === "call" && raises === 0) limpers += 1;
      }
      if (entry.street === hand.street && entry.seat === player.id && entry.action === "check") checked = true;
      if (hand.street > 1 && entry.street === hand.street - 1 && entry.seat === player.id && raiseActions.has(entry.action)) {
        betLastStreet = true;
      }
    }
    return {
      seat: player.id, street: hand.street, board: [...hand.board], call: options.call, stack: player.stack,
      price: options.call / Math.max(hand.blind, pot + options.call),
      risk: options.call / Math.max(1, player.stack),
      canRaise: options.min !== null, unopened: options.unopened,
      blind: hand.blind, pot, oddsPrice: options.call > 0 ? potOdds(hand, player.id, options.call).equity : 0,
      currentBet: hand.high, streetBet: player.street, minRaise: options.min, maxRaise: options.max,
      players: hand.players.filter(({ start }) => start > 0).length,
      opponents: others.length,
      winOdds: options.call > 0 ? options.call / (winnable + options.call) : 0,
      ref: publicHand(hand, hand.players, hand.log.slice(), opponents, habits, dealSeed(hand)),
      effBB: Math.min(player.stack + player.street, maxOther) / hand.blind,
      seatKind: player.id === hand.bigBlind ? "bb" : player.id === hand.smallBlind ? "sb" : "other",
      behind: hand.street === 0 ? preflopBehind(hand.players, player.id, hand.bigBlind) : 0,
      raises, limpers,
      facingAllIn: options.call > 0 && (options.call >= player.stack ||
        others.some((other) => other.stack === 0 && other.street > player.street)),
      checked, ledPreflop: lastPreflopRaiser === player.id, betLastStreet,
      wetness: wetness(hand.board),
    };
  }

  // Context an opponent would face if you bet or raised to target (adding `added` chips), for Coach.foldChance.
  function hypotheticalContext(snapshot, player, target, added) {
    const call = Math.min(Math.max(0, target - player.street), player.stack);
    const pot = snapshot.pot + added;
    const price = call / Math.max(snapshot.blind, pot + call);
    let raises = snapshot.street === 0 ? 1 : 0;
    let lastPreflopRaiser = snapshot.street === 0 ? 0 : -1;
    let checked = false;
    let betLastStreet = false;
    for (const entry of snapshot.log) {
      if (entry.street === 0 && raiseActions.has(entry.action)) {
        raises += 1;
        if (snapshot.street !== 0) lastPreflopRaiser = entry.seat;
      }
      if (entry.street === snapshot.street && entry.seat === player.id && entry.action === "check") checked = true;
      if (snapshot.street > 1 && entry.street === snapshot.street - 1 && entry.seat === player.id &&
          raiseActions.has(entry.action)) betLastStreet = true;
    }
    const others = snapshot.players.filter((other) => other.id !== player.id && !other.folded && other.start > 0);
    const heroTotal = target + Math.max(0, snapshot.players[0].stack - added);
    const maxOther = Math.max(heroTotal, ...others.filter((other) => other.id !== 0).map((other) => other.stack + other.street));
    // Chips you put in beyond what this opponent can match come back to you, so they are not in the odds.
    const excess = Math.max(0, target - (player.street + player.stack));
    // As legal() will find it: someone left to raise against, and betting reopened to this seat.
    const raiseSize = Math.max(snapshot.raiseSize ?? snapshot.blind, target - (snapshot.high ?? snapshot.blind));
    const canRaise = others.some((other) => (other.id === 0 ? other.stack - added : other.stack) > 0) &&
      player.street + player.stack > target && (player.faced == null || target - player.faced >= raiseSize);
    return {
      seat: player.id, street: snapshot.street, board: snapshot.board, call, stack: player.stack,
      price, risk: call / Math.max(1, player.stack), canRaise, unopened: false,
      blind: snapshot.blind, pot, oddsPrice: call > 0 ? call / Math.max(1, pot - excess + call) : 0,
      currentBet: target, streetBet: player.street,
      players: snapshot.players.filter(({ start }) => start > 0).length,
      opponents: Math.max(1, others.length),
      winOdds: call > 0 ? call / Math.max(1, pot - excess + call) : 0,
      // You (seat 0) are the one raising now.
      ref: publicHand(snapshot, snapshot.players.map((other) => other.id === 0
        ? { ...other, stack: Math.max(0, other.stack - added), street: target, total: (other.total ?? 0) + added }
        : other), [...snapshot.log, { street: snapshot.street, seat: 0, action: "raise to", amount: target }],
        snapshot.opponents, snapshot.habits, snapshot.seed ?? [...(snapshot.cards ?? []), ...snapshot.board].join("")),
      effBB: Math.min(player.stack + player.street, maxOther) / snapshot.blind,
      seatKind: player.id === snapshot.bigBlind ? "bb" : player.id === snapshot.smallBlind ? "sb" : "other",
      behind: 0, raises, limpers: 0,
      facingAllIn: call > 0 && (call >= player.stack || snapshot.players[0].stack - added <= 0),
      checked, ledPreflop: lastPreflopRaiser === player.id, betLastStreet,
      wetness: wetness(snapshot.board),
    };
  }

  function probBelow(value, cut, span) {
    if (span <= 0) return value <= cut ? 1 : 0;
    return Math.min(1, Math.max(0, (cut - value + span) / (2 * span)));
  }

  function probAbove(value, line, span) {
    if (span <= 0) return value >= line ? 1 : 0;
    return Math.min(1, Math.max(0, (value - line + span) / (2 * span)));
  }

  // Table Pace samples its equity afresh at every decision. The Lab's exact heads-up river does not
  // change from deal to deal, so probAbove averages over that sampling error instead, and a seat is as
  // unsure near its line as it is there.
  const NOISE = [-1.593, -0.967, -0.589, -0.282, 0, 0.282, 0.589, 0.967, 1.593];
  const sampleError = (eq, trials) => Math.sqrt(Math.max(0, eq * (1 - eq)) / trials);
  const noisyAbove = (value, line, span, sd) => !sd ? probAbove(value, line, span)
    : NOISE.reduce((sum, z) => sum + probAbove(value + z * sd, line, span), 0) / NOISE.length;

  function tally(context, wantRaise, wantContinue) {
    const r = Math.min(1, Math.max(0, wantRaise));
    const c = Math.min(1 - r, Math.max(0, wantContinue));
    const p = Math.max(0, 1 - r - c);
    const raise = context.canRaise ? r : 0;
    const cont = (context.canRaise ? 0 : r) + c;
    if (!context.call) return { raise, check: cont + p, call: 0, fold: 0 };
    return { raise, check: 0, call: cont, fold: p };
  }

  function asRead(strength) {
    if (strength && typeof strength === "object") return strength;
    const eq = Math.min(0.99, Math.max(0.01, Number(strength) || 0));
    return { pct: Math.min(100, Math.max(0.5, (1 - eq) * 100)), eq, draw: false };
  }

  // Exact action distribution and raise-sizing band for a styled opponent (Bots.kt preflop + postflop).
  function styledPlan(strength, context, resolved, ablate) {
    const M = getMath();
    const params = ablate === "callMargin"
      ? { ...resolved.params, callMargin: resolved.params.callMargin + 0.03 } : resolved.params;
    const read = asRead(strength);
    const blind = context.blind ?? 2;
    const pot = context.pot ?? Math.max(blind, Math.round(context.call / Math.max(0.01, context.price || 0.5)));
    // The potOdds ablation drops the cap on chips you cannot match: the whole pot goes in the price.
    const odds = ablate === "potOdds" ? context.call / Math.max(1, pot + context.call)
      : context.winOdds ?? context.oddsPrice ?? context.price ?? 0;
    const players = context.players ?? 6;
    const spanP = params.jitter * 100;
    const spanE = params.jitter;
    const street = context.street ?? (context.board && context.board.length ? 1 : 0);
    const maxTo = context.maxRaise ?? (context.streetBet ?? 0) + (context.stack ?? blind * 20);

    if (street === 0) {
      const eff = context.effBB ?? Math.max(1, (context.stack ?? blind * 50) / blind);
      const behind = context.behind ?? 2;
      const raises = context.raises ?? (context.unopened ? 0 : context.call > blind ? 1 : 0);
      const limpers = context.limpers ?? 0;
      const seatKind = context.seatKind ?? "other";
      const currentBet = context.currentBet ?? Math.max(blind, context.call);
      const bigCall = context.call >= 0.35 * Math.max(1, context.stack ?? blind * 50);

      if (context.facingAllIn || (raises > 0 && (eff <= M.SHORT_BB || bigCall))) {
        const set = context.ref && read.cards ? decisionEquity(context, resolved, ablate).set : null;
        const eq = set ? M.equityAgainst(set, read.cards).equity : read.eq;
        const go = read.pct <= 2.5 ? 1 : probAbove(eq, odds + params.callMargin, spanE);
        return { odds: tally(context, go, 0), sizeLo: maxTo, sizeHi: maxTo, params };
      }
      if (eff <= M.SHORT_BB) {
        const push = M.pushPct(behind, eff, params.pushScale, players) * (limpers > 0 ? 0.75 : 1);
        return { odds: tally(context, probBelow(read.pct, push, spanP), 0), sizeLo: maxTo, sizeHi: maxTo, params };
      }
      const open = Math.min(95, params.openPct * M.openFactor(behind) *
        (behind <= 2 ? params.steal : 1) * M.shortFactor(players));
      if (raises === 0) {
        if (limpers === 0 && seatKind !== "bb") {
          const play = probBelow(read.pct, open, spanP);
          const limp = params.limpShare + (1 - params.limpShare) * params.mistakeRate;
          return {
            odds: tally(context, play * (1 - limp), play * limp),
            sizeLo: blind * 2.2, sizeHi: blind * 3.0, params,
          };
        }
        const iso = probBelow(read.pct, open * 0.45, spanP);
        const wantRaise = iso * (1 - params.limpShare);
        let wantContinue = 0;
        if (!context.call) wantContinue = 1 - wantRaise;
        else if (context.call <= blind) {
          const complete = probBelow(read.pct, open * 1.1, spanP);
          wantContinue = Math.max(0, complete - iso) + iso * params.limpShare;
        }
        const target = blind * (3 + limpers);
        return { odds: tally(context, wantRaise, wantContinue), sizeLo: target, sizeHi: target, params };
      }
      const tight = M.raiseTight(Math.max(1, currentBet / blind));
      const price = M.callPrice(seatKind, players);
      const inBand = (lo, hi) => hi <= lo ? 0 : Math.max(0, probBelow(read.pct, hi, spanP) - probBelow(read.pct, lo, spanP));
      if (raises === 1) {
        const tv = params.threeBetPct * tight;
        const band = params.threeBetBluffPct * params.smart;
        const callLine = params.callPct * tight * price;
        const p3v = probBelow(read.pct, tv, spanP);
        const p3b = band > 0 ? inBand(Math.max(tv, params.callPct), Math.max(tv, params.callPct + band)) : 0;
        const c1 = inBand(tv, band > 0 ? Math.min(callLine, params.callPct) : callLine);
        const c2 = band > 0 && callLine > params.callPct + band
          ? inBand(Math.max(tv, params.callPct + band), callLine) : 0;
        return {
          odds: tally(context, p3v + p3b, c1 + c2),
          sizeLo: currentBet * 2.8, sizeHi: currentBet * 3.5, params,
        };
      }
      const rLine = params.threeBetPct * 0.3;
      const cLine = Math.max(rLine, params.threeBetPct * 0.8 * price);
      const p4 = probBelow(read.pct, rLine, spanP);
      const target = currentBet * 2.3;
      return { odds: tally(context, p4, inBand(rLine, cLine)), sizeLo: target, sizeHi: target, params };
    }

    const opps = Math.max(1, context.opponents ?? 1);
    const share = ablate === "share" ? 1 : 2 / (opps + 1);
    const draw = params.smart > 0 && Boolean(read.draw);
    const wet = context.wetness ?? 0.5;
    const press = ablate === "pressure" ? 0 : pressureOn(context, params);
    const sizing = clamp((1 + params.smart * (0.6 * wet - 0.3)) * (1 - 0.6 * press), 0.6, 1.4);
    const bluffMul = clamp(1 + 2.5 * press, 0.2, 2.5);
    const found = context.ref && read.cards ? decisionEquity(context, resolved, ablate) : null;
    const eq = found?.set ? M.equityAgainst(found.set, read.cards).equity : read.eq;
    const sd = found?.set?.exact ? sampleError(eq, found.set.trials) : 0;
    if (context.call > 0) {
      const raiseLine = params.raiseEq * share - (context.checked ? 0.05 * params.smart : 0);
      const bigBet = context.call >= 0.6 * Math.max(1, pot - context.call);
      const callLine = odds + params.callMargin + (bigBet ? params.bigBetMargin : 0);
      const semi = draw ? Math.min(1, params.semiBluffFreq * params.smart * (context.checked ? 1 : 0.4)) : 0;
      const bluffR = street !== 3 ? Math.min(1, (params.bluffFreq * params.bluffRaise +
        (context.checked ? params.checkRaiseFreq * params.smart * 0.5 : 0)) * bluffMul) : 0;
      const looseSlip = context.call < 0.5 * Math.max(1, context.stack ?? context.call * 3) ? params.mistakeRate : 0;
      const cuts = [-10, raiseLine, odds, callLine, 10].sort((a, b) => a - b);
      let wantRaise = 0;
      let wantCall = 0;
      for (let i = 0; i < cuts.length - 1; i += 1) {
        const a = cuts[i];
        const b = cuts[i + 1];
        if (b <= a) continue;
        const w = spanE <= 0 && !sd ? (eq >= a && eq < b ? 1 : 0) :
          Math.max(0, noisyAbove(eq, a, spanE, sd) - noisyAbove(eq, b, spanE, sd));
        if (!w) continue;
        const m = (a + b) / 2;
        let rem = 1;
        if (context.canRaise && m >= raiseLine) {
          wantCall += w * rem * params.mistakeRate;
          wantRaise += w * rem * (1 - params.mistakeRate);
          rem = 0;
        }
        if (rem > 0 && context.canRaise && semi > 0) {
          wantRaise += w * rem * semi;
          rem *= 1 - semi;
        }
        if (rem > 0 && context.canRaise && m >= odds && bluffR > 0) {
          wantRaise += w * rem * bluffR;
          rem *= 1 - bluffR;
        }
        if (rem > 0 && m >= callLine) {
          wantCall += w * rem;
          rem = 0;
        }
        if (rem > 0) wantCall += w * rem * looseSlip;
      }
      const base = context.currentBet ?? context.call;
      return {
        odds: tally(context, wantRaise, wantCall),
        sizeLo: base + (pot + context.call) * params.betSizeLo * sizing,
        sizeHi: base + (pot + context.call) * params.betSizeHi * sizing,
        params,
      };
    }

    const field = opps > 1 ? 0.45 : 1;
    const missed = street === 1 && context.ledPreflop ? params.cbetFreq :
      street === 2 && context.betLastStreet ? params.barrelFreq :
      street === 3 ? Math.min(0.6, params.bluffFreq * params.riverBluff) : params.bluffFreq;
    const valueLine = (params.valueBetEq + 0.15 * press) * share;
    const pVal = noisyAbove(eq, valueLine, spanE, sd);
    const semiBet = draw ? Math.min(1, params.semiBluffFreq * params.smart * field) : 0;
    const bluffBet = Math.min(1, missed * field * bluffMul);
    const fallBet = semiBet + (1 - semiBet) * bluffBet;
    const wantBet = pVal * (params.valueBetFreq * (1 - 0.5 * params.mistakeRate) +
      (1 - params.valueBetFreq) * fallBet) + (1 - pVal) * fallBet;
    // The share of those bets that slip to a quarter pot (Bots.kt: value bets and bluffs, not semi-bluffs).
    const fallWeight = pVal * (1 - params.valueBetFreq) + (1 - pVal);
    const quarterShare = pVal * params.valueBetFreq * 0.5 * params.mistakeRate +
      fallWeight * (1 - semiBet) * bluffBet * params.mistakeRate;
    return {
      odds: tally(context, wantBet, 1 - wantBet),
      sizeLo: pot * params.betSizeLo * sizing,
      sizeHi: pot * params.betSizeHi * sizing,
      slip: wantBet > 0 ? quarterShare / wantBet : 0,
      params,
    };
  }

  // Chances of each action for a given strength, from the same rules and one uniform roll as below.
  function actionOdds(strength, context, opponent = null) {
    const resolved = resolveOpponent(opponent);
    if (resolved) return styledPlan(strength, context, resolved).odds;
    const raiseChance = context.unopened ? 0.44 : 0.2;
    const raise = context.canRaise ? Math.max(strength > 0.66 ? raiseChance : 0,
      context.call === 0 && strength > 0.31 ? 0.06 : 0) : 0;
    if (!context.call) return { raise, check: 1 - raise, call: 0, fold: 0 };
    const callFrom = (0.29 + context.price * 0.54 + context.risk * 0.23 - strength) / 0.23;
    const call = Math.max(0, 1 - Math.max(raise, callFrom));
    return { raise, check: 0, call, fold: Math.max(0, 1 - raise - call) };
  }

  function styledTarget(hand, player, options, plan, u) {
    const unit = Math.max(1, Math.floor(hand.blind / 2));
    const slip = plan.slip ?? 0;
    const raw = u < slip ? potOf(hand) * 0.25
      : plan.sizeLo + (u - slip) / (1 - slip) * (plan.sizeHi - plan.sizeLo);
    let to = Math.max(options.min, Math.min(options.max, Math.round(raw / unit) * unit));
    if (to - player.street >= 0.7 * player.stack) to = options.max;
    return to;
  }

  // The odds and mean raise size of the styled seat to act, as playOpponents would roll them. `habits`
  // is what has been counted about seat 0; `seed` and `ablate` are for tests.
  function seatPlan(hand, opponents, { seed, habits = null, ablate } = {}) {
    const player = hand.players[hand.actor];
    const options = legal(hand);
    const resolved = resolveOpponent(opponents[player.id]);
    const context = decisionContext(hand, player, options, opponents, habits);
    if (seed !== undefined) context.ref.seed = seed;
    const read = opponentStrength(player, hand.board, resolved);
    const plan = styledPlan(read, context, resolved, ablate);
    let sum = 0;
    const steps = plan.odds.raise > 0 ? 40 : 0;
    for (let step = 0; step < steps; step += 1) {
      sum += styledTarget(hand, player, options, plan, (step + 0.5) / steps);
    }
    return { odds: plan.odds, meanRaiseTo: steps ? sum / steps : 0 };
  }

  function playOpponents(hand, random = Math.random, observe = null, opponents = null, habits = null) {
    while (hand.actor !== null && hand.actor !== 0) {
      const player = hand.players[hand.actor];
      const options = legal(hand);
      const resolved = opponents ? resolveOpponent(opponents[player.id]) : null;
      if (resolved) {
        const context = decisionContext(hand, player, options, opponents, habits);
        const read = opponentStrength(player, hand.board, resolved);
        const plan = styledPlan(read, context, resolved);
        const roll = random();
        const { odds } = plan;
        let action;
        if (odds.raise > 0 && roll < odds.raise) {
          action = "raise";
          act(hand, "raise", styledTarget(hand, player, options, plan, roll / odds.raise));
        } else if (odds.call > 0 && roll < odds.raise + odds.call) {
          action = "call";
          act(hand, "call");
        } else if (odds.check > 0 && roll < odds.raise + odds.call + odds.check) {
          action = "check";
          act(hand, "check");
        } else {
          action = "fold";
          act(hand, "fold");
        }
        if (observe) observe({ ...context, action });
        continue;
      }
      const strength = opponentStrength(player, hand.board);
      const roll = random();
      const price = options.call / Math.max(hand.blind, potOf(hand) + options.call);
      const risk = options.call / Math.max(1, player.stack);
      const raiseChance = options.unopened ? 0.44 : 0.2;
      // A Standard seat's context still names the styles, so a replay reads the other seats the same way.
      const context = observe ? decisionContext(hand, player, options, opponents, habits) : null;
      let action;
      if (options.min !== null && ((strength > 0.66 && roll < raiseChance) ||
          (options.call === 0 && strength > 0.31 && roll < 0.06))) {
        const target = Math.max(options.min, Math.min(options.max, hand.high + Math.ceil(potOf(hand) / 2)));
        action = "raise";
        act(hand, "raise", target);
      } else if (!options.call) {
        action = "check";
        act(hand, "check");
      } else if (strength + roll * 0.23 >= 0.29 + price * 0.54 + risk * 0.23) {
        action = "call";
        act(hand, "call");
      } else {
        action = "fold";
        act(hand, "fold");
      }
      if (observe) observe({ ...context, action });
    }
  }

  // ---- Table Pace foundations (ActionRecord, RangeModel.Profile, Bots.Ranges, Habits.Read) ----

  // The hand log as Table Pace's ActionRecords: no blinds, a kind of fold, check, call or raise, the amount
  // that was to call (capped at the stack) and the seat's street total afterwards. Street 0 is preflop.
  function handRecords(hand) {
    const seats = hand.players.map(({ start }) => ({ stack: start, street: 0, folded: start === 0 }));
    const records = [];
    let street = 0;
    let high = hand.blind;
    for (const entry of hand.log) {
      if (entry.street !== street) {
        street = entry.street;
        high = 0;
        for (const other of seats) other.street = 0;
      }
      const seat = seats[entry.seat];
      const blind = entry.action === "small blind" || entry.action === "big blind";
      const live = seats.filter(({ folded }) => !folded);
      const target = live.filter(({ stack }) => stack > 0).length <= 1 ? Math.max(...live.map((other) => other.street)) : high;
      const toCall = Math.min(seat.stack, Math.max(0, target - seat.street));
      const added = blind || entry.action === "call" ? entry.amount :
        raiseActions.has(entry.action) ? entry.amount - seat.street : 0;
      seat.stack -= added;
      seat.street += added;
      if (entry.action === "fold") seat.folded = true;
      if (blind) continue;
      const kind = raiseActions.has(entry.action) ? "raise" : entry.action;
      if (kind === "raise") high = seat.street;
      records.push({ seat: entry.seat, street, kind, toCallBefore: toCall, streetTotal: seat.street });
    }
    return records;
  }

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  // How a player plays, as far as narrowing their range needs: from a bot's own style (of), or from
  // what the bots have seen of the player (hero).
  const Profile = {
    of(p) {
      return {
        open: p.openPct, steal: p.steal,
        threeBetValue: p.threeBetPct, threeBetBluff: p.threeBetBluffPct * p.smart, call: p.callPct,
        pushScale: p.pushScale,
        cbet: p.cbetFreq, barrel: p.barrelFreq, bluff: p.bluffFreq, riverBluff: p.riverBluff,
        valueBet: p.valueBetFreq,
        raiseKeep: clamp(0.05 + p.semiBluffFreq * p.smart * 0.25 + p.bluffFreq * p.bluffRaise, 0.03, 0.4),
        callKeep: clamp(0.3 - p.callMargin * 2, 0.1, 0.7),
      };
    },
    hero(read, base = Profile.of(Styles.params("regular", "medium"))) {
      const raise = read.lean(base.open, read.raiseRate * 100 * 2);
      const play = read.lean(base.call, read.playRate * 100 * 0.6);
      const keep = read.lean(base.bluff, read.bluffShare * 0.6);
      const callKeep = read.lean(base.callKeep, read.callRate * 0.8);
      return {
        open: clamp(raise, 3, 95), steal: 1,
        threeBetValue: clamp(raise * 0.2, 1.5, 30), threeBetBluff: 0,
        call: clamp(play, 3, 95), pushScale: 1,
        cbet: Math.min(0.9, keep * 2), barrel: keep, bluff: keep, riverBluff: 1, valueBet: 1,
        raiseKeep: base.raiseKeep, callKeep: clamp(callKeep, 0.05, 0.9),
      };
    },
    // Share of weak hands still in the range after a bet on a street (1 flop, 2 turn, 3 river).
    betKeep(prof, street, ledPreflop, betBefore) {
      const missed = street === 1 && ledPreflop ? prof.cbet : street === 2 && betBefore ? prof.barrel :
        street === 3 ? Math.min(0.6, prof.bluff * prof.riverBluff) : prof.bluff;
      return clamp(missed / Math.max(0.3, prof.valueBet), 0.03, 0.9);
    },
  };

  // Table Pace's cached preflop ranges: the top percent of hands, or those ranked in (lo, hi] or (lo2, hi2].
  const Ranges = (() => {
    const cache = new Map();
    const top = (pct) => {
      const share = clamp(Math.round(pct), 1, 100);
      if (!cache.has(share)) cache.set(share, getMath().rangeTop(share));
      return cache.get(share);
    };
    const band = (lo, hi, lo2 = 0, hi2 = 0) => {
      const cuts = [lo, hi, lo2, hi2].map((cut) => clamp(Math.round(cut * 2), 0, 200) / 2);
      const key = cuts.join(":");
      if (!cache.has(key)) {
        const M = getMath();
        const [a, b, c, d] = cuts;
        const classes = M.ranked.filter((cls) => {
          const pct = M.percentile(cls);
          return (pct > a && pct <= b) || (pct > c && pct <= d);
        });
        cache.set(key, classes.length ? classes.flatMap((cls) => cls.cards.map((cards) => ({ cards: cards.slice(), weight: 1 })))
          : top(Math.max(hi, hi2)));
      }
      return cache.get(key);
    };
    return { top, band };
  })();

  // A bot's picture of the player's habits, each rate blended toward an ordinary player's. The weight is
  // how much the bot acts on it (a style's learn figure).
  function Read(habits, weight) {
    const counts = { hands: 0, played: 0, raised: 0, facedBets: 0, foldedToBets: 0, calledBets: 0,
      shownBets: 0, shownBluffs: 0, ...habits };
    const blend = (count, n, prior, k) => (count + prior * k) / (n + k);
    const playRate = blend(counts.played, counts.hands, 0.25, 40);
    const raiseRate = blend(counts.raised, counts.hands, 0.12, 40);
    const foldToBet = blend(counts.foldedToBets, counts.facedBets, 0.45, 20);
    const callRate = blend(counts.calledBets, counts.facedBets, 0.42, 20);
    const bluffShare = blend(counts.shownBluffs, counts.shownBets, 0.25, 8);
    return {
      habits: counts, weight, playRate, raiseRate, foldToBet, callRate, bluffShare,
      // How much more than usual the player folds to bets, as acted on: below 0 calls too much.
      pressure: (foldToBet - 0.45) * weight,
      lean: (normal, observed) => normal + (observed - normal) * weight,
      habitText() {
        if (counts.facedBets >= 15 && foldToBet >= 0.6) return "fold to most bets";
        if (counts.facedBets >= 15 && callRate >= 0.6) return "call most bets";
        if (counts.shownBets >= 5 && bluffShare >= 0.45) return "often bet the last card with nothing";
        if (counts.hands >= 30 && playRate >= 0.45) return "play a lot of hands";
        if (counts.hands >= 40 && playRate <= 0.13) return "play very few hands";
        return null;
      },
    };
  }

  // Counts of one player's habits (bots/Habits.kt), built only from what anyone at the table could see of a
  // finished hand. The bots read them through Read.
  const Habits = (() => {
    const names = { h: "hands", p: "played", r: "raised", fb: "facedBets", ff: "foldedToBets", fc: "calledBets",
      sb: "shownBets", sx: "shownBluffs" };
    const fresh = () => Object.fromEntries(Object.values(names).map((name) => [name, 0]));
    // The fewest players dealt in for a hand to count toward the playing and raising rates.
    const READ_TABLE = 4;
    // A shown hand with nothing: no pair or better beyond what the table itself makes.
    const heldNothing = (cards, board) => {
      const seven = bestOf([...cards, ...board]);
      return seven[0] === 0 || compare(seven, bestOf(board)) === 0;
    };

    function observe(habits, hand, seat) {
      const player = hand.players[seat];
      if (!hand.awards || !player || player.start === 0) return habits;
      const mine = handRecords(hand).filter((record) => record.seat === seat);
      const pre = mine.filter(({ street }) => street === 0);
      const post = mine.filter(({ street, toCallBefore }) => street !== 0 && toCallBefore > 0);
      const next = { ...fresh(), ...habits };
      if (hand.showdown && !player.folded && hand.board.length === 5 &&
          mine.some(({ street, kind }) => street === 3 && kind === "raise")) {
        next.shownBets += 1;
        if (heldNothing(player.cards, hand.board)) next.shownBluffs += 1;
      }
      if (hand.players.filter(({ start }) => start > 0).length >= READ_TABLE) {
        next.hands += 1;
        if (pre.some(({ kind }) => kind === "call" || kind === "raise")) next.played += 1;
        if (pre.some(({ kind }) => kind === "raise")) next.raised += 1;
      }
      next.facedBets += post.length;
      next.foldedToBets += post.filter(({ kind }) => kind === "fold").length;
      next.calledBets += post.filter(({ kind }) => kind === "call").length;
      return next;
    }

    const encode = (habits) => "v1 " + Object.entries(names).map(([key, name]) => key + "=" + habits[name]).join(" ");

    // Reads encode's text; anything unreadable gives fresh counts rather than an error.
    function decode(text) {
      const counts = fresh();
      if (typeof text !== "string" || !text.startsWith("v1 ")) return counts;
      for (const pair of text.split(" ").slice(1)) {
        const [, key, value] = /^([a-z]+)=(\d{1,9})$/.exec(pair) ?? [];
        if (Object.hasOwn(names, key ?? "")) counts[names[key]] = Number(value);
      }
      const sane = counts.played <= counts.hands && counts.raised <= counts.played &&
        counts.foldedToBets + counts.calledBets <= counts.facedBets && counts.shownBluffs <= counts.shownBets;
      return sane ? counts : fresh();
    }

    // "Vega has noticed you fold to most bets.": said by the bot that learns most among [name, learn] pairs;
    // null when none of them learns or the habit is not clear yet.
    function noticed(habits, bots) {
      let who = null;
      for (const bot of bots) if (bot[1] > 0 && (!who || bot[1] > who[1])) who = bot;
      const text = who && Read(habits, who[1]).habitText();
      return text ? who[0] + " has noticed you " + text + "." : null;
    }

    return { observe, encode, decode, noticed };
  })();

  // Tournament finish places (Tournament.finishHand), 0 while a player is still in. Players busting in the
  // same hand are placed by their stack at its start, then from the first seat left of the button.
  function finishPlaces(before, after, button, places) {
    const count = after.length;
    const left = (seat) => (seat - button - 1 + count) % count;
    const busted = after.map((_, seat) => seat).filter((seat) => before[seat] > 0 && after[seat] === 0)
      .sort((a, b) => before[b] - before[a] || left(a) - left(b));
    const remaining = after.filter((stack) => stack > 0).length;
    const result = [...places];
    busted.forEach((seat, index) => { result[seat] = remaining + 1 + index; });
    if (remaining === 1) result[after.findIndex((stack) => stack > 0)] = 1;
    return result;
  }

  return { Habits, finishPlaces, nextSeating, begin, legal, act, playOpponents, bestOf, compare, potOf, potOdds, contestablePot, streets, orderAfter,
    opponentStrength, decisionContext, hypotheticalContext, actionOdds, seatPlan, equityInputs, Styles, handRead, handRecords, Profile, Ranges, Read, RangeModel,
    BoardRead: { flushDraw, straightDraw, strongDraw, wetness } };
})();

if (typeof module !== "undefined") module.exports = Holdem;
