"use strict";

(() => {
  const byId = (id) => document.getElementById(id);
  const text = (id, value) => { byId(id).textContent = value; };
  const dealer = byId("simulator");
  const seatName = (id) => id === 0 ? "You" : "Seat " + (id + 1);
  const levels = [2, 4, 6, 10, 16, 24, 40, 60, 100, 160];
  const actions = [byId("sim-fold"), byId("sim-passive"), byId("sim-raise")];
  const sizing = byId("sim-sizing");
  const raiseInput = byId("sim-raise-to");
  let table = null;
  let hand = null;
  let decisions = [];

  function renderCards(node, cards) {
    node.replaceChildren(...cards.map((code) => {
      const card = document.createElement("span");
      const [rank, suit] = code;
      const names = { A: "ace", K: "king", Q: "queen", J: "jack", T: "10" };
      const suits = { "♣": "clubs", "♦": "diamonds", "♥": "hearts", "♠": "spades" };
      card.className = "card" + (suit === "♥" || suit === "♦" ? " red" : "");
      card.setAttribute("role", "img");
      card.setAttribute("aria-label", (names[rank] ?? rank) + " of " + suits[suit]);
      const number = document.createElement("span");
      number.textContent = rank === "T" ? "10" : rank;
      const mark = document.createElement("span");
      mark.className = "card-suit";
      mark.textContent = suit;
      card.append(number, mark);
      return card;
    }));
  }

  function seatTags(seatId) {
    const tags = [];
    if (seatId === hand.button) tags.push("BTN");
    if (seatId === hand.smallBlind) tags.push("SB");
    if (seatId === hand.bigBlind) tags.push("BB");
    return tags.length ? " · " + tags.join(" · ") : "";
  }

  function formatAction(entry) {
    if (entry.action === "small blind") return "Posted SB " + entry.amount;
    if (entry.action === "big blind") return "Posted BB " + entry.amount;
    if (entry.action === "bet") return "Bet " + entry.amount;
    if (entry.action === "raise to") return "Raised to " + entry.amount;
    if (entry.action === "call") return "Called " + entry.amount;
    if (entry.action === "check") return "Checked";
    if (entry.action === "fold") return "Folded";
    return entry.action + (entry.amount ? " " + entry.amount : "");
  }

  function latestStreetEntry(seatId) {
    for (let index = hand.log.length - 1; index >= 0; index -= 1) {
      const entry = hand.log[index];
      if (entry.street < hand.street) break;
      if (entry.street === hand.street && entry.seat === seatId) return entry;
    }
    return null;
  }

  function recentStreetSummary() {
    const streetEntries = hand.log.filter(({ street }) => street === hand.street);
    let lastHeroIndex = -1;
    for (let index = streetEntries.length - 1; index >= 0; index -= 1) {
      const entry = streetEntries[index];
      if (entry.seat === 0 && entry.action !== "small blind" && entry.action !== "big blind") {
        lastHeroIndex = index;
        break;
      }
    }
    const recent = streetEntries.slice(lastHeroIndex + 1);
    if (!recent.length) return "";
    const parts = recent.map((entry) => {
      const phrase = formatAction(entry);
      return seatName(entry.seat) + " " + phrase[0].toLowerCase() + phrase.slice(1);
    });
    return Holdem.streets[hand.street] + " action: " + parts.join(" · ") + ".";
  }

  function renderSeats() {
    const rows = hand.players.map((player) => {
      const row = document.createElement("li");
      if (player.start === 0) row.className = "sim-seat-out";
      else if (player.folded) row.className = "sim-seat-folded";
      const who = document.createElement("strong");
      who.textContent = seatName(player.id) + seatTags(player.id);
      const state = document.createElement("span");
      const status = player.start === 0 ? "Out" : player.folded ? "Folded" : !player.stack && !hand.awards ? "All in" : "";
      state.textContent = player.stack + " chips" + (status ? " · " + status : "");
      row.append(who, state);
      const last = latestStreetEntry(player.id);
      if (player.start > 0 && !hand.awards && !player.folded && (last || player.street > 0)) {
        const actionLine = document.createElement("span");
        actionLine.className = "sim-seat-action";
        let detail = last ? formatAction(last) : "";
        if (!hand.awards && player.street > 0 && last && last.action === "call" && player.street !== last.amount) {
          detail += " (" + player.street + " in)";
        } else if (!hand.awards && player.street > 0 && !last) {
          detail = player.street + " in";
        }
        actionLine.textContent = detail;
        row.append(actionLine);
      }
      if (hand.showdown && !player.folded && player.id !== 0) {
        const cards = document.createElement("div");
        cards.className = "cards sim-show-cards";
        renderCards(cards, player.cards);
        row.append(cards);
      }
      return row;
    });
    byId("sim-seats").replaceChildren(...rows);
  }

  function renderHistory() {
    const fragment = document.createDocumentFragment();
    for (const entry of hand.log) {
      const line = document.createElement("li");
      const won = entry.amount ? " " + entry.amount : "";
      line.textContent = Holdem.streets[entry.street] + " · " + seatName(entry.seat) + " · " + entry.action + won;
      fragment.append(line);
    }
    byId("sim-history-list").replaceChildren(fragment);

    const entries = decisions.map(({ street, action, call, atRisk, pot, finalPot, equity, to }) => {
      const line = document.createElement("li");
      const cappedNote = call > 0 && finalPot < pot + call
        ? (atRisk < call
          ? " (" + atRisk + " at risk into the " + finalPot + "-chip pot you could win)"
          : " (into the " + finalPot + "-chip pot you could win)")
        : "";
      const price = call > 0 && finalPot > 0 ? " Calling needed " + (100 * equity).toFixed(1) +
        "% chip equity" + cappedNote + " if the call closed the action and went straight to showdown." : "";
      line.textContent = Holdem.streets[street] + " · " + action + (to ? " " + to : "") +
        ". Pot before your action was " + pot + " chips." + price;
      return line;
    });
    byId("sim-decision-list").replaceChildren(...entries);
    byId("sim-debrief").hidden = !hand.awards || entries.length === 0;
  }

  function cashOrTournamentEnded() {
    return table.format === "tournament" &&
      (hand.players[0].stack === 0 || hand.players.filter(({ stack }) => stack > 0).length === 1);
  }

  function renderResult() {
    const you = hand.players[0];
    const net = you.stack - you.start;
    const headline = net === 0 ? "Your stack stays at " + you.stack + " chips." :
      (net > 0 ? "You won " + net : "You lost " + Math.abs(net)) + " chips. You have " + you.stack + " left.";
    text("sim-result-heading", hand.showdown ? "Showdown" : "Hand complete");
    text("sim-result-line", headline);
    const end = cashOrTournamentEnded();
    text("sim-result-note", end
      ? (you.stack > 0 ? "You won the practice tournament." : "You’re out of the practice tournament.")
      : (table.format === "cash" && !you.stack ? "The next hand starts with a fresh 200-chip stack." : ""));
    byId("sim-next").hidden = end;
    byId("sim-restart").hidden = !end;
    const items = hand.awards.map(({ amount, winners, returned, category }) => {
      const item = document.createElement("li");
      item.textContent = winners.map(seatName).join(" and ") + (returned ? " · " + amount + " uncalled chips returned" :
        " · " + (winners.length > 1 ? "split " : "won ") + amount + " chips" + (category ? " · " + category : ""));
      return item;
    });
    byId("sim-awards").replaceChildren(...items);
  }

  function setSizing(options) {
    const allow = options.min !== null;
    sizing.hidden = !allow;
    actions[2].hidden = !allow;
    if (!allow) return;
    raiseInput.min = options.min;
    raiseInput.max = options.max;
    raiseInput.value = options.min;
    text("sim-size-label", options.unopened ? "Bet size (chips)" : "Raise to (chips)");
    text("sim-raise", options.min === options.max ? "All in · " + options.max : options.unopened ? "Bet" : "Raise");
    text("sim-size-error", "");
  }

  function renderHand() {
    const complete = Boolean(hand.awards);
    byId("sim-game").hidden = false;
    byId("sim-setup").hidden = true;
    byId("sim-play").hidden = complete;
    byId("sim-result").hidden = !complete;
    text("sim-street", Holdem.streets[hand.street]);
    text("sim-meta", (table.format === "cash" ? "Cash" : "Tournament") + " · Hand " + table.number +
      " · " + hand.players.filter(({ start }) => start > 0).length + " dealt in");
    text("sim-pot", Holdem.potOf(hand) + " chips");
    text("sim-blinds", Math.floor(hand.blind / 2) + " / " + hand.blind);
    text("sim-hero-stack", hand.players[0].stack + " chips");
    renderCards(byId("sim-board"), hand.board);
    byId("sim-empty-board").hidden = hand.board.length > 0;
    renderCards(byId("sim-hole"), hand.players[0].cards);
    renderSeats();
    renderHistory();
    if (complete) {
      renderResult();
      return "sim-result-heading";
    }

    const options = Holdem.legal(hand);
    text("sim-to-call", options.call ? options.call + " chips to call" : "You can check");
    const streetSummary = recentStreetSummary();
    text("sim-street-actions", streetSummary);
    byId("sim-street-actions").hidden = !streetSummary;
    actions[0].hidden = options.call === 0;
    text("sim-passive", options.call ? "Call " + options.call : "Check");
    byId("sim-odds").hidden = options.call === 0;
    if (options.call > 0) {
      const pot = Holdem.potOf(hand);
      const odds = Holdem.potOdds(hand, 0, options.call);
      const scope = odds.finalPot < pot + options.call
        ? (odds.call < options.call
          ? " (" + odds.call + " at risk into the " + odds.finalPot + "-chip pot you can win)"
          : " on the " + odds.finalPot + "-chip pot you can win")
        : "";
      text("sim-odds-copy", "At showdown you’d need " + (odds.equity * 100).toFixed(1) +
        "% equity to break even" + scope + " if nobody bets again. Future action, opponents still to act and side pots can change the decision.");
    }
    setSizing(options);
    return "sim-act-heading";
  }

  function nextHand() {
    if (hand && (!hand.awards || cashOrTournamentEnded())) return;
    if (hand) table.stacks = hand.players.map(({ stack }) => table.format === "cash" && stack === 0 ? 200 : stack);
    table.number += 1;
    const seats = table.stacks.map((stack, seat) => ({ stack, seat }));
    const headsUp = hand && seats.filter(({ stack }) => stack > 0).length === 2;
    // Heads-up, the big blind advances from its previous seat. The other survivor gets the button.
    const liveSeats = Holdem.orderAfter(seats, headsUp ? hand.bigBlind : table.button).filter(({ stack }) => stack > 0);
    table.button = liveSeats[headsUp ? 1 : 0].seat;
    const blind = table.format === "cash" ? 2 : levels[Math.min(levels.length - 1, Math.floor((table.number - 1) / 4))];
    decisions = [];
    hand = Holdem.begin(table.stacks, table.button, blind);
    byId("sim-action-log").open = false;
    byId("sim-debrief").open = false;
    Holdem.playOpponents(hand);
    byId(renderHand()).focus();
  }

  function newTable() {
    hand = null;
    table = null;
    byId("sim-game").hidden = true;
    byId("sim-setup").hidden = false;
    byId("sim-table-title").focus();
  }

  function openSimulator() {
    if (!table) {
      byId("sim-format").value = document.querySelector('[data-mode][aria-pressed="true"]').dataset.mode;
    }
    byId("practice-view").hidden = true;
    byId("practice-formats").hidden = true;
    byId("decision-lab").hidden = true;
    byId("toggle-lab").hidden = true;
    text("toggle-lab", "Decision Lab");
    dealer.hidden = false;
    text("toggle-simulator", "Back to drills");
    byId("sim-title").focus();
  }

  byId("toggle-simulator").addEventListener("click", () => {
    if (dealer.hidden) {
      openSimulator();
      return;
    }
    dealer.hidden = true;
    byId("decision-lab").hidden = true;
    byId("practice-view").hidden = false;
    byId("practice-formats").hidden = false;
    byId("toggle-lab").hidden = false;
    text("toggle-lab", "Decision Lab");
    text("toggle-simulator", "Full hands");
    byId("toggle-simulator").focus();
  });

  byId("sim-setup").addEventListener("submit", (event) => {
    event.preventDefault();
    if (table) return;
    const count = Number(byId("sim-count").value);
    if (!Number.isInteger(count) || count < 2 || count > 8) return;
    const format = byId("sim-format").value;
    table = { stacks: Array(count).fill(format === "cash" ? 200 : 80), format, button: -1, number: 0 };
    nextHand();
  });

  function choose(action, to) {
    if (hand?.actor !== 0) return;
    const options = Holdem.legal(hand);
    const pot = Holdem.potOf(hand);
    const odds = options.call > 0 ? Holdem.potOdds(hand, 0, options.call) : { call: 0, finalPot: 0, equity: 0 };
    const street = hand.street;
    if (!Holdem.act(hand, action, to)) {
      text("sim-size-error", "Enter a whole-chip size from " + options.min + " to " + options.max + ".");
      return;
    }
    decisions.push({ street, action: action === "raise" ? (options.unopened ? "Bet" : "Raise to") :
      action[0].toUpperCase() + action.slice(1), call: options.call, atRisk: odds.call, pot, finalPot: odds.finalPot, equity: odds.equity, to });
    Holdem.playOpponents(hand);
    byId(renderHand()).focus();
  }

  actions[0].addEventListener("click", () => choose("fold"));
  actions[1].addEventListener("click", () => {
    if (hand?.actor === 0) choose(Holdem.legal(hand).call ? "call" : "check");
  });
  actions[2].addEventListener("click", () => choose("raise", raiseInput.valueAsNumber));
  byId("sim-sizing").addEventListener("submit", (event) => {
    event.preventDefault();
    choose("raise", raiseInput.valueAsNumber);
  });
  byId("sim-presets").addEventListener("click", (event) => {
    const fraction = event.target.dataset.size;
    if (!fraction || hand?.actor !== 0) return;
    const options = Holdem.legal(hand);
    if (options.min === null) return;
    raiseInput.value = fraction === "all" ? options.max : Math.max(options.min,
      Math.min(options.max, hand.high + Math.ceil((Holdem.potOf(hand) + options.call) * Number(fraction))));
    text("sim-size-error", "");
  });
  byId("sim-next").addEventListener("click", nextHand);
  byId("sim-restart").addEventListener("click", newTable);
  byId("sim-reset").addEventListener("click", newTable);
})();
