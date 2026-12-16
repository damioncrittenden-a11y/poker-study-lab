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

  function begin(stacks, button, blind, random = Math.random) {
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
    const [small, big] = active.length === 2 ? [hand.players[button], active[0]] : active;
    hand.smallBlind = small.id;
    hand.bigBlind = big.id;
    for (let card = 0; card < 2; card += 1) {
      for (const player of active) player.cards.push(hand.deck.pop());
    }
    for (const [player, size, label] of [[small, Math.floor(blind / 2), "small blind"], [big, blind, "big blind"]]) {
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
    const awards = [];
    let last = 0;
    for (const level of levels) {
      const contributors = paid.filter(({ total }) => total >= level);
      const amount = (level - last) * contributors.length;
      last = level;
      if (contributors.length === 1) {
        const [player] = contributors;
        player.stack += amount;
        awards.push({ amount, winners: [player.id], returned: true });
        continue;
      }
      const eligible = contributors.filter(({ folded }) => !folded);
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

  function opponentStrength(player, board) {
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

  function playOpponents(hand, random = Math.random) {
    while (hand.actor !== null && hand.actor !== 0) {
      const player = hand.players[hand.actor];
      const options = legal(hand);
      const strength = opponentStrength(player, hand.board);
      const roll = random();
      const price = options.call / Math.max(hand.blind, potOf(hand) + options.call);
      const risk = options.call / Math.max(1, player.stack);
      const raiseChance = options.unopened ? 0.44 : 0.2;
      if (options.min !== null && ((strength > 0.66 && roll < raiseChance) ||
          (options.call === 0 && strength > 0.31 && roll < 0.06))) {
        const target = Math.max(options.min, Math.min(options.max, hand.high + Math.ceil(potOf(hand) / 2)));
        act(hand, "raise", target);
      } else if (!options.call) {
        act(hand, "check");
      } else if (strength + roll * 0.23 >= 0.29 + price * 0.54 + risk * 0.23) {
        act(hand, "call");
      } else {
        act(hand, "fold");
      }
    }
  }

  return { begin, legal, act, playOpponents, bestOf, compare, potOf, potOdds, contestablePot, streets, orderAfter };
})();

if (typeof module !== "undefined") module.exports = Holdem;
