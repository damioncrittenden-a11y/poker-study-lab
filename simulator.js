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
  let seen = [];
  let animatedLog = 0;
  const observe = (context) => { seen.push(context); };

  // What learning opponents have counted about you, kept in this browser. Each hand is played on a
  // snapshot, so nothing changes under a hand in progress.
  const habitsKey = "poker-study-lab:habits-v1";
  let habits = loadHabits();
  let snapshot = null;

  function loadHabits() {
    try {
      return Holdem.Habits.decode(localStorage.getItem(habitsKey));
    } catch (error) {
      console.warn(error);
      return Holdem.Habits.decode(null);
    }
  }

  function saveHabits() {
    try {
      localStorage.setItem(habitsKey, Holdem.Habits.encode(habits));
    } catch (error) {
      console.warn(error);
    }
  }

  const ordinal = (place) => place + (["th", "st", "nd", "rd"][place] ?? "th");

  // Once per finished hand: count your habits, place anyone who busted and see whether a bot has
  // something new to say about you.
  function finishHand() {
    if (!hand.awards || hand.booked) return;
    hand.booked = true;
    habits = Holdem.Habits.observe(habits, hand, 0);
    saveHabits();
    if (table.format === "tournament") {
      table.places = Holdem.finishPlaces(hand.players.map(({ start }) => start), hand.players.map(({ stack }) => stack),
        hand.button, table.places);
    }
    const bots = hand.players.filter(({ id, stack }) => stack > 0 && table.opponents?.[id])
      .map(({ id }) => [seatName(id), Holdem.Styles.params(table.opponents[id].style, table.opponents[id].level)?.learn ?? 0]);
    const line = Holdem.Habits.noticed(habits, bots);
    const habit = line?.slice(line.indexOf(" has noticed "));
    const fresh = Boolean(line) && habit !== table.noticed;
    if (fresh) table.noticed = habit;
    text("sim-forget-note", ""); // a finished hand is counted again, so "forgotten" is no longer true
    text("sim-noticed", fresh ? line : "");
    byId("sim-noticed").hidden = !fresh;
  }

  // Cards already on the table keep their nodes, so only new cards are dealt or turned.
  function renderCards(node, cards, kind = "is-dealt") {
    const key = cards.join(" ");
    if (node.dataset.cards === key) return;
    const previous = node.dataset.cards ? node.dataset.cards.split(" ") : [];
    const keep = previous.length > 0 && previous.length <= cards.length &&
      previous.every((code, index) => code === cards[index]) ? previous.length : 0;
    node.dataset.cards = key;
    const made = cards.slice(keep).map((code, index) => {
      const card = document.createElement("span");
      const [rank, suit] = code;
      const names = { A: "ace", K: "king", Q: "queen", J: "jack", T: "10" };
      const suits = { "♣": "clubs", "♦": "diamonds", "♥": "hearts", "♠": "spades" };
      card.className = "card " + kind + (suit === "♥" || suit === "♦" ? " red" : "");
      card.style.animationDelay = index * 20 + "ms";
      card.setAttribute("role", "img");
      card.setAttribute("aria-label", (names[rank] ?? rank) + " of " + suits[suit]);
      const number = document.createElement("span");
      number.textContent = rank === "T" ? "10" : rank;
      const mark = document.createElement("span");
      mark.className = "card-suit";
      mark.textContent = suit;
      card.append(number, mark);
      return card;
    });
    if (keep) node.append(...made);
    else node.replaceChildren(...made);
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
      const place = table.places[player.id];
      const status = place ? (place === 1 ? "Winner · 1st" : "Out · " + ordinal(place)) :
        player.start === 0 ? "Out" : player.folded ? "Folded" : !player.stack && !hand.awards ? "All in" : "";
      state.textContent = player.stack + " chips" + (status ? " · " + status : "");
      row.append(who, state);
      const seatStyle = table.opponents ? table.opponents[player.id] : null;
      const styleInfo = seatStyle && Holdem.Styles ? Holdem.Styles.info(seatStyle.style) : null;
      if (styleInfo) {
        const badge = document.createElement("span");
        badge.className = "sim-seat-style";
        const lvl = seatStyle.level ? seatStyle.level[0].toUpperCase() + seatStyle.level.slice(1) : "Medium";
        badge.textContent = styleInfo.label + " · " + lvl;
        row.append(badge);
      }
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
        renderCards(cards, player.cards, "is-turned");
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
      ? (you.stack > 0 ? "You won the practice tournament." :
        "You finished " + ordinal(table.places[0]) + " of " + hand.players.length + ". You’re out of the practice tournament.")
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

  // Chips slide from each seat that just put chips in to the pot, then to the winner at the end.
  // The chips live in a fixed layer, so nothing in the page moves.
  function slideChips(complete) {
    const fresh = hand.log.slice(animatedLog);
    animatedLog = hand.log.length;
    const pot = byId("sim-pot");
    const moving = fresh.filter(({ action, amount }) => amount > 0 &&
      ["small blind", "big blind", "call", "bet", "raise to"].includes(action));
    moving.slice(0, 3).forEach(({ seat }, index) => {
      Motion.chip(seat === 0 ? byId("sim-hole") : byId("sim-seats").children[seat], pot, index * 20);
    });
    if (moving.length) Motion.pop(pot);
    if (complete) {
      const win = hand.awards.find(({ returned }) => !returned);
      const winner = win ? win.winners[0] : 0;
      Motion.chip(pot, winner === 0 ? byId("sim-hero-stack") : byId("sim-seats").children[winner], 60);
    }
  }

  function renderHand() {
    const complete = Boolean(hand.awards);
    byId("sim-game").hidden = false;
    byId("sim-setup").hidden = true;
    byId("sim-play").hidden = complete;
    byId("sim-result").hidden = !complete;
    text("sim-street", Holdem.streets[hand.street]);
    text("sim-meta", (table.format === "cash" ? "Cash" : "Tournament") + " · Hand " + table.number +
      " · " + hand.players.filter(({ start }) => start > 0).length + " dealt in" +
      (hand.smallBlind === null ? " · no small blind" : ""));
    text("sim-pot", Holdem.potOf(hand) + " chips");
    text("sim-blinds", Math.floor(hand.blind / 2) + " / " + hand.blind);
    text("sim-hero-stack", hand.players[0].stack + " chips");
    renderCards(byId("sim-board"), hand.board, "is-turned");
    byId("sim-empty-board").hidden = hand.board.length > 0;
    renderCards(byId("sim-hole"), hand.players[0].cards);
    renderSeats();
    renderHistory();
    slideChips(complete);
    if (complete) {
      renderResult();
      Motion.enter(byId("sim-result"));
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
    table.seating = Holdem.nextSeating(table.stacks, table.seating);
    const blind = table.format === "cash" ? 2 : levels[Math.min(levels.length - 1, Math.floor((table.number - 1) / 4))];
    decisions = [];
    seen = [];
    animatedLog = 0;
    hand = Holdem.begin(table.stacks, table.seating.button, blind, Math.random, table.seating);
    // One seed for the whole deal, so the coach can rebuild the samples an opponent decided on.
    hand.seed = [...hand.players.flatMap(({ cards }) => cards), ...hand.deck].join("");
    snapshot = Object.freeze({ ...habits });
    byId("sim-action-log").open = false;
    byId("sim-debrief").open = false;
    byId("sim-coach-math").open = false;
    Holdem.playOpponents(hand, Math.random, observe, table.opponents, snapshot);
    showHand();
  }

  function renderTally() {
    const tally = table.coach;
    byId("sim-tally").hidden = tally.judged === 0;
    text("sim-tally-line", tally.good + " of " + tally.judged + " graded decision" + (tally.judged === 1 ? "" : "s") +
      " rated good or close" + (tally.close ? " (" + tally.close + " close)" : "") + ".");
    byId("sim-tally-misses-title").hidden = tally.misses.length === 0;
    byId("sim-tally-misses").replaceChildren(...tally.misses.map((miss) => {
      const item = document.createElement("li");
      item.textContent = "Hand " + miss.number + " · " + miss.street + " · " + miss.label + ": " + miss.sentence;
      return item;
    }));
  }

  // Grades the hand's biggest decision once the result is on screen, so the result never waits.
  function coachHand() {
    const panel = byId("sim-coach");
    const key = Coach.keyDecision(decisions);
    panel.hidden = !key;
    if (!key) return;
    const graded = hand;
    panel.removeAttribute("data-verdict");
    text("sim-coach-verdict", "Checking…");
    text("sim-coach-sentence", "");
    byId("sim-coach-lines").replaceChildren();
    setTimeout(() => {
      if (hand !== graded) return;
      let result;
      try {
        result = Coach.assess(decisions, { timeLimitMs: 400 });
      } catch (error) {
        text("sim-coach-verdict", "Coach unavailable");
        text("sim-coach-sentence", "This hand could not be graded.");
        console.error(error);
        return;
      }
      panel.dataset.verdict = result.verdict;
      text("sim-coach-verdict", result.label + " · " + result.street + " " + key.action.toLowerCase() +
        (key.to ? " " + key.to : ""));
      text("sim-coach-sentence", result.sentence);
      Motion.enter(byId("sim-coach-verdict"), 180);
      Motion.enter(byId("sim-coach-sentence"), 180);
      byId("sim-coach-lines").replaceChildren(...result.lines.map((line) => {
        const item = document.createElement("li");
        item.textContent = line;
        return item;
      }));
      const tally = table.coach;
      tally.judged += 1;
      if (result.verdict === "good") tally.good += 1;
      if (result.verdict === "good" && result.close) tally.close += 1;
      if (result.verdict !== "good") {
        tally.misses.push({ number: table.number, street: result.street, label: result.label, sentence: result.sentence, stake: result.stake });
        tally.misses.sort((a, b) => b.stake - a.stake);
        tally.misses.length = Math.min(tally.misses.length, 3);
      }
      renderTally();
    }, 30);
  }

  function showHand() {
    finishHand();
    byId(renderHand()).focus();
    if (hand.awards) coachHand();
  }

  function newTable() {
    hand = null;
    table = null;
    byId("sim-game").hidden = true;
    byId("sim-setup").hidden = false;
    Motion.enter(byId("sim-setup"));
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
    byId("preflop").hidden = true;
    byId("toggle-preflop").hidden = true;
    text("toggle-preflop", "Preflop");
    byId("toggle-simulator").hidden = false; // hidden if the preflop view was open
    dealer.hidden = false;
    Motion.enter(dealer);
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
    Motion.enter(byId("practice-view"));
    byId("practice-formats").hidden = false;
    byId("toggle-lab").hidden = false;
    byId("toggle-preflop").hidden = false;
    text("toggle-lab", "Decision Lab");
    text("toggle-simulator", "Full hands");
    byId("toggle-simulator").focus();
  });

  const styleSelect = byId("sim-style");
  const countSelect = byId("sim-count");

  function renderSeatStyleFields() {
    const count = Number(countSelect.value) || 6;
    const custom = styleSelect.value === "custom";
    byId("sim-seat-styles").hidden = !custom;
    if (!custom) return;
    const container = byId("sim-seat-fields");
    const existing = new Map([...container.querySelectorAll("select[data-seat]")]
      .map((select) => [Number(select.dataset.seat), select.value]));
    const keys = Holdem.Styles.list;
    const fields = [];
    for (let seat = 1; seat < count; seat += 1) {
      const label = document.createElement("label");
      label.className = "lab-field";
      label.textContent = seatName(seat);
      const select = document.createElement("select");
      select.dataset.seat = String(seat);
      select.id = "sim-seat-style-" + seat;
      select.name = select.id;
      for (const key of keys) {
        const info = Holdem.Styles.info(key);
        const option = document.createElement("option");
        option.value = key;
        option.textContent = info.label + " · " + info.name;
        select.append(option);
      }
      const standardOption = document.createElement("option");
      standardOption.value = "standard";
      standardOption.textContent = "Standard";
      select.append(standardOption);
      select.value = existing.get(seat) ?? keys[(seat - 1) % keys.length];
      label.append(select);
      fields.push(label);
    }
    container.replaceChildren(...fields);
  }

  function updateStyleControls() {
    const choice = styleSelect.value;
    const standard = choice === "standard";
    byId("sim-level-field").hidden = standard;
    const note = byId("sim-style-note");
    if (standard) {
      note.hidden = true;
      text("sim-style-note", "");
    } else if (choice === "mixed") {
      note.hidden = false;
      text("sim-style-note", "Deals one Table Pace style per opponent seat (Careful, Calls a lot, Sharp, Wild and Steady, shuffled).");
    } else if (choice === "custom") {
      note.hidden = false;
      text("sim-style-note", "Assign one style to each opponent seat. The coach grades against each seat’s chosen style and level.");
    } else {
      const info = Holdem.Styles.info(choice);
      note.hidden = !info;
      text("sim-style-note", info ? info.label + " (" + info.name + ") " + info.blurb + "." : "");
    }
    renderSeatStyleFields();
  }

  function buildOpponents(count) {
    const choice = styleSelect.value;
    if (choice === "standard") return null;
    const level = byId("sim-level").value || "medium";
    if (choice === "mixed") {
      const pool = [];
      while (pool.length < count - 1) {
        const batch = Holdem.Styles.list.slice();
        for (let i = batch.length - 1; i > 0; i -= 1) {
          const pick = Math.floor(Math.random() * (i + 1));
          [batch[i], batch[pick]] = [batch[pick], batch[i]];
        }
        pool.push(...batch);
      }
      return [null, ...pool.slice(0, count - 1).map((style) => ({ style, level }))];
    }
    if (choice === "custom") {
      const seats = Array(count).fill(null);
      for (const select of byId("sim-seat-fields").querySelectorAll("select[data-seat]")) {
        const seat = Number(select.dataset.seat);
        if (seat >= 1 && seat < count && select.value !== "standard") {
          seats[seat] = { style: select.value, level };
        }
      }
      return seats.some(Boolean) ? seats : null;
    }
    return Array.from({ length: count }, (_, seat) => (seat === 0 ? null : { style: choice, level }));
  }

  styleSelect.addEventListener("change", updateStyleControls);
  countSelect.addEventListener("change", renderSeatStyleFields);

  byId("sim-setup").addEventListener("submit", (event) => {
    event.preventDefault();
    if (table) return;
    const count = Number(byId("sim-count").value);
    if (!Number.isInteger(count) || count < 2 || count > 8) return;
    const format = byId("sim-format").value;
    table = { stacks: Array(count).fill(format === "cash" ? 200 : 80), format, seating: null, number: 0,
      opponents: buildOpponents(count), coach: { judged: 0, good: 0, close: 0, misses: [] },
      places: Array(count).fill(0), noticed: null };
    renderTally();
    nextHand();
    Motion.enter(byId("sim-game"));
  });

  function choose(action, to) {
    if (hand?.actor !== 0) return;
    const options = Holdem.legal(hand);
    const pot = Holdem.potOf(hand);
    const odds = options.call > 0 ? Holdem.potOdds(hand, 0, options.call) : { call: 0, finalPot: 0, equity: 0 };
    const street = hand.street;
    const coached = Coach.decision(hand, action, to, seen, table.opponents, snapshot);
    if (!Holdem.act(hand, action, to)) {
      text("sim-size-error", "Enter a whole-chip size from " + options.min + " to " + options.max + ".");
      return;
    }
    decisions.push({ street, action: action === "raise" ? (options.unopened ? "Bet" : "Raise to") :
      action[0].toUpperCase() + action.slice(1), call: options.call, atRisk: odds.call, pot, finalPot: odds.finalPot, equity: odds.equity, to,
      move: coached.move, stake: coached.stake, snapshot: coached.snapshot });
    Holdem.playOpponents(hand, Math.random, observe, table.opponents, snapshot);
    showHand();
  }

  byId("sim-forget").addEventListener("click", () => {
    habits = Holdem.Habits.decode(null);
    saveHabits();
    if (table) table.noticed = null;
    byId("sim-noticed").hidden = true;
    text("sim-forget-note", "The bots have forgotten your habits.");
  });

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
