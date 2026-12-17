"use strict";

const cashSpots = [
  { title: "Facing a half-pot bet", board: "K♠ 8♦ 5♣ 5♥ 2♠", hand: "K♥ J♣", pot: 20, bet: 10, wins: 5, losses: 8, reviewShift: -2 },
  { title: "Facing a pot-sized bet", board: "Q♥ 9♥ 3♠ 9♣ 2♦", hand: "Q♣ J♠", pot: 24, bet: 24, wins: 4, losses: 10, reviewShift: 2 },
  { title: "Facing a 150% pot bet", board: "A♣ T♦ 7♦ 7♣ 2♠", hand: "A♥ J♥", pot: 24, bet: 36, wins: 6, losses: 9, reviewShift: 1 },
  { title: "Facing a small bet", board: "J♠ 8♠ 4♦ 4♣ 2♥", hand: "J♦ T♣", pot: 24, bet: 8, wins: 2, losses: 11, reviewShift: -1 },
  { title: "Top pair on a paired board", board: "K♦ T♠ 6♦ 3♥ 3♣", hand: "K♣ 9♣", pot: 28, bet: 14, wins: 4, losses: 11, reviewShift: -1 },
  { title: "Facing a half-pot bet on a paired board", board: "A♠ 9♦ 6♣ 6♥ 2♣", hand: "A♦ T♥", pot: 20, bet: 10, wins: 3, losses: 9, reviewShift: 1 },
  { title: "Facing a larger overbet", board: "Q♠ T♣ 5♥ 5♦ 3♠", hand: "Q♦ 8♠", pot: 18, bet: 36, wins: 5, losses: 10, reviewShift: 1 },
  { title: "Facing a quarter-pot bet", board: "J♣ 9♥ 7♠ 7♦ 2♥", hand: "J♥ T♠", pot: 28, bet: 7, wins: 3, losses: 12, reviewShift: 1 },
];

// Stack values are chips behind at the decision point. The opponent's bet is already out.
const tournamentSpots = [
  { title: "Facing a bet for your stack", board: "A♠ J♦ 8♣ 8♥ 3♣", hand: "A♦ T♣", pot: 18, bet: 21, wins: 6, losses: 9, hero: 21, villain: 31, third: 8, reviewShift: 3 },
  { title: "You cover the all-in opponent", board: "K♥ 9♣ 6♦ 6♣ 2♠", hand: "K♣ T♥", pot: 14, bet: 13, wins: 6, losses: 10, hero: 32, villain: 0, third: 19, reviewShift: -1 },
  { title: "A very short stack watches", board: "Q♦ T♠ 5♣ 5♠ 4♥", hand: "Q♠ 9♦", pot: 20, bet: 15, wins: 7, losses: 10, hero: 15, villain: 30, third: 3, reviewShift: 3 },
  { title: "Facing a non-all-in bet", board: "J♠ 9♦ 8♦ 3♥ 3♠", hand: "J♥ T♣", pot: 16, bet: 12, wins: 5, losses: 12, hero: 18, villain: 16, third: 30, reviewShift: -1 },
  { title: "You hold the chip lead", board: "A♥ Q♦ 7♠ 7♥ 4♠", hand: "A♠ J♦", pot: 20, bet: 10, wins: 4, losses: 10, hero: 35, villain: 22, third: 15, reviewShift: 1 },
  { title: "Facing a shove for your tournament life", board: "K♠ 9♥ 4♠ 4♦ 2♥", hand: "K♦ J♣", pot: 12, bet: 16, wins: 8, losses: 6, hero: 16, villain: 34, third: 21, reviewShift: -2 },
];

const byId = (id) => document.getElementById(id);
const write = (id, value) => { byId(id).textContent = value; };
const percent = (value) => (100 * value).toFixed(1) + "%";
const pp = (value) => value.toFixed(2) + " pp";
const bb = (value) => value.toFixed(2) + " bb";

function cashMath({ pot, bet, wins, losses }) {
  const combos = wins + losses;
  const finalPot = pot + 2 * bet;
  return {
    threshold: bet / finalPot,
    equity: wins / combos,
    delta: (wins * finalPot - bet * combos) / combos,
    comboImpact: finalPot / combos,
    finalPot,
  };
}

const payoutOptions = {
  standard: [50, 30, 20],
  bubble: [65, 35, 0],
  winner: [100, 0, 0],
};

function payoutEquity(hero, villain, third, payouts) {
  const total = hero + villain + third;
  const first = hero / total;
  const second = (villain / total) * (hero / (hero + third)) +
    (third / total) * (hero / (hero + villain));
  const [firstPrize, secondPrize, thirdPrize] = payouts;
  return thirdPrize + (firstPrize - thirdPrize) * first + (secondPrize - thirdPrize) * second;
}

function tournamentDecision({ pot, bet, hero, villain, third }, equity, chipThreshold, payouts) {
  const fold = payoutEquity(hero, villain + pot + bet, third, payouts);
  const win = payoutEquity(hero + pot + bet, villain, third, payouts);
  const lose = payoutEquity(hero - bet, villain + pot + 2 * bet, third, payouts);
  const call = equity * win + (1 - equity) * lose;
  return { threshold: (fold - lose) / (win - lose), equity, delta: call - fold, chipThreshold, fold, win, lose, call };
}

function tournamentMath(spot) {
  const { equity, threshold } = cashMath(spot);
  return tournamentDecision(spot, equity, threshold, payoutOptions.standard);
}

function validSpot(spot, isTournament) {
  if (!spot || typeof spot.title !== "string" || !spot.title.trim()) return false;
  if (typeof spot.board !== "string" || typeof spot.hand !== "string") return false;

  const board = spot.board.split(" ");
  const hand = spot.hand.split(" ");
  const cards = [...board, ...hand];
  if (board.length !== 5 || hand.length !== 2 || new Set(cards).size !== 7 ||
      !cards.every((card) => /^[2-9TJQKA][♣♦♥♠]$/u.test(card))) return false;

  const { pot, bet, wins, losses } = spot;
  if (![pot, bet, wins, losses].every(Number.isSafeInteger)) return false;
  const combos = wins + losses;
  const finalPot = pot + 2 * bet;
  // With seven cards visible there are at most 45 choose 2 distinct opponent combos.
  if (pot <= 0 || bet <= 0 || wins < 0 || losses < 0 || combos < 1 || combos > 990 ||
      !Number.isSafeInteger(finalPot * combos)) return false;
  if (!isTournament) return true;

  const { hero, villain, third } = spot;
  if (![hero, villain, third].every(Number.isSafeInteger) || hero < bet || villain < 0 || third <= 0 ||
      !Number.isSafeInteger(hero + villain + third + pot + bet)) return false;
  const { threshold, delta } = tournamentMath(spot);
  return threshold > 0 && threshold < 1 && Number.isFinite(delta);
}

const formats = {
  cash: {
    spots: cashSpots, math: cashMath, score: bb, label: "Chip EV",
    name: "Cash game",
    description: "Six-max cash · Compare pot odds with your equity against a range.",
    context: "River fundamentals only: estimate your equity against an illustrative range. Position, prior action, range construction, ties, raises and extra rake are not modelled.",
    threshold: "Break-even equity", ev: "Call EV vs. fold",
    tip: "Try calling only when your chance to win clears the price of the call.",
    steps(spot, result) {
      return [
        "You beat " + spot.wins + " of " + (spot.wins + spot.losses) + " equally weighted range entries, so your illustrative equity is " + percent(result.equity) + ".",
        "Divide the call by the final pot: " + spot.bet + " ÷ " + result.finalPot + " = " + percent(result.threshold) + ".",
        "Call EV is your equity × " + result.finalPot + " bb, minus the " + spot.bet +
          " bb call. Fold is worth 0 bb from here. Moving one equally weighted range entry from a loss to a win adds " + bb(result.comboImpact) + " to call EV.",
      ];
    },
  },
  tournament: {
    spots: tournamentSpots, math: tournamentMath, score: pp, label: "ICM river · 3 left",
    name: "ICM river",
    description: "ICM river training · Compare chip odds with payout odds at a three-player final table.",
    context: "ICM river training only: this fixed three-player model uses stacks and payouts. Position, prior action, skill differences, bounties and future streets are not modelled.",
    threshold: "ICM break-even equity", ev: "Payout EV vs. fold",
    tip: "Check chip odds first, then ask how the other stacks and payout jumps change the price.",
    steps(_spot, result) {
      return [
        "Chip odds alone require " + percent(result.chipThreshold) + " equity.",
        "ICM estimates your prize-pool share in each outcome: " + percent(result.fold / 100) + " if you fold, " +
          percent(result.win / 100) + " if you call and win, and " + percent(result.lose / 100) + " if you call and lose.",
        "Subtract the loss share from the fold share, then divide by the difference between the win and loss shares. That gives the ICM threshold of " + percent(result.threshold) + ".",
        "Weight the call outcomes by your range equity. Calling is worth " + result.call.toFixed(2) +
          "% of the prize pool. The difference versus folding is measured in prize-pool percentage points (pp).",
      ];
    },
  },
};

const validFormats = Object.fromEntries(Object.entries(formats).map(([key, { spots }]) => [
  key, Array.isArray(spots) && spots.length > 0 && Array.from(spots).every((spot) => validSpot(spot, key === "tournament")),
]));

function grade(format, spot, action) {
  const result = format.math(spot);
  const delta = Math.abs(result.delta) < 1e-9 ? 0 : result.delta;
  const best = bestAction(delta);
  const loss = Math.max(0, delta) - (action === "call" ? delta : 0);
  return { action, best, loss, result };
}

function bestAction(delta) {
  return Math.abs(delta) < 1e-9 ? "either" : delta > 0 ? "call" : "fold";
}

function newRound() {
  return { index: 0, actions: [] };
}

function newSession() {
  return { main: newRound(), review: null, reviewing: false };
}

function makeReview(format, actions) {
  return format.spots
    .map((spot, index) => {
      const offset = spot.reviewShift;
      return {
        spot: { ...spot, wins: spot.wins + offset, losses: spot.losses - offset },
        loss: grade(format, spot, actions[index]).loss,
      };
    })
    .filter(({ spot, loss }) => loss > 0 && validSpot(spot, format === formats.tournament))
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 3)
    .map(({ spot }) => spot);
}

const storageKey = "poker-study-lab-progress-v1";
const packSignature = JSON.stringify(Object.values(formats).map(({ spots }) => spots));
const sessions = { cash: newSession(), tournament: newSession() };
const restoreWarnings = { cash: null, tournament: null };
const warningText = {
  progress: "Saved progress couldn’t be restored. This format starts a fresh session.",
  review: "The saved review couldn’t be restored. Your main session score is still available.",
  pack: "The drills have changed since your last session. This format starts a fresh session.",
};
const modeButtons = [...document.querySelectorAll("[data-mode]")];
let mode = "cash";
let storageAvailable = false;
let savedProgress;
let progressConflict = false;

function validRound(round, count) {
  return round && Number.isSafeInteger(round.index) && round.index >= 0 &&
    Array.isArray(round.actions) && round.actions.length <= count &&
    (round.actions.length === round.index || round.actions.length === round.index + 1) &&
    round.actions.every((action) => action === "call" || action === "fold");
}

function restoreProgress() {
  let raw;
  try {
    raw = localStorage.getItem(storageKey);
    savedProgress = raw;
    storageAvailable = Boolean(navigator.locks);
  } catch {
    return;
  }
  if (raw === null) return;
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    restoreWarnings.cash = restoreWarnings.tournament = "progress";
    return;
  }
  if (saved?.packSignature !== packSignature) {
    restoreWarnings.cash = restoreWarnings.tournament =
      typeof saved?.packSignature === "string" ? "pack" : "progress";
    return;
  }
  if (saved.mode === "cash" || saved.mode === "tournament") mode = saved.mode;
  for (const key of Object.keys(sessions)) {
    const state = saved.sessions?.[key];
    const format = formats[key];
    const warning = saved.warnings?.[key];
    if (Object.hasOwn(warningText, warning)) restoreWarnings[key] = warning;
    if (!validFormats[key]) continue;
    if (!validRound(state?.main, format.spots.length)) {
      restoreWarnings[key] = "progress";
      continue;
    }
    sessions[key].main = state.main;
    if (state.review == null && state.reviewing !== true) continue;
    const reviewCount = state.main.index === format.spots.length ? makeReview(format, state.main.actions).length : 0;
    if (!reviewCount || !validRound(state.review, reviewCount)) {
      restoreWarnings[key] = "review";
      continue;
    }
    sessions[key].review = state.review;
    sessions[key].reviewing = state.reviewing === true;
  }
}

async function saveProgress(clearWarning = true) {
  if (progressConflict || savedProgress === undefined || !navigator.locks) return;
  const editedMode = mode;
  try {
    await navigator.locks.request(storageKey, () => {
      // Compare the whole record so this also detects changes to older, unversioned saves.
      if (progressConflict || localStorage.getItem(storageKey) !== savedProgress) {
        progressConflict = true;
        storageAvailable = false;
        return;
      }
      const warnings = { ...restoreWarnings };
      if (clearWarning) warnings[editedMode] = null;
      const revision = crypto.randomUUID();
      const raw = JSON.stringify({ packSignature, sessions, mode, warnings, revision });
      localStorage.setItem(storageKey, raw);
      savedProgress = raw;
      restoreWarnings[editedMode] = warnings[editedMode];
      storageAvailable = true;
    });
  } catch {
    storageAvailable = false;
  }
  renderProgressStatus();
}

function renderProgressStatus() {
  const warning = warningText[restoreWarnings[mode]] ?? "";
  if (byId("restore-warning").textContent !== warning) write("restore-warning", warning);
  const conflict = progressConflict
    ? "Saved progress changed in another tab. This tab’s edits can’t be saved. Reload to resume saved progress."
    : "";
  if (byId("progress-conflict").textContent !== conflict) write("progress-conflict", conflict);
  write("save-status", storageAvailable ? "Progress stays in this browser." : "Progress stays in this tab until it closes or refreshes.");
}

function currentRound(format, session) {
  return session.reviewing
    ? { round: session.review, spots: makeReview(format, session.main.actions) }
    : { round: session.main, spots: format.spots };
}

function renderCards(id, codes) {
  const suits = { "♣": "clubs", "♦": "diamonds", "♥": "hearts", "♠": "spades" };
  const ranks = { A: "ace", K: "king", Q: "queen", J: "jack", T: "10" };
  const cards = codes.split(" ").map(([rank, suit]) => {
    const card = document.createElement("span");
    card.className = suit === "♦" || suit === "♥" ? "card red" : "card";
    card.setAttribute("role", "img");
    card.setAttribute("aria-label", (ranks[rank] ?? rank) + " of " + suits[suit]);
    const rankLabel = document.createElement("span");
    rankLabel.textContent = rank === "T" ? "10" : rank;
    const suitLabel = document.createElement("span");
    suitLabel.className = "card-suit";
    suitLabel.textContent = suit;
    card.append(rankLabel, suitLabel);
    return card;
  });
  byId(id).replaceChildren(...cards);
}

function renderSession(format, session, round, spots) {
  const count = spots.length;
  const answered = round.actions.length;
  const grades = round.actions.map((action, index) => grade(format, spots[index], action));
  const correct = grades.filter(({ loss }) => loss === 0).length;
  const totalLoss = grades.reduce((sum, { loss }) => sum + loss, 0);
  const score = correct + " / " + answered;
  const done = round.index === count;
  write("session-title", session.reviewing ? "Missed-hand review" : "Your session");
  write("progress", done ? "All " + count + " decisions complete" : "Decision " + (round.index + 1) + " of " + count);
  byId("progress-bar").max = count;
  byId("progress-bar").value = answered;
  write("correct", answered ? score : "–");
  write("lost", format.score(totalLoss));
  byId("leave-review").hidden = !session.reviewing || done;
  if (done) {
    write("summary-title", session.reviewing ? "Review complete" : "Session complete");
    write("summary-correct", score);
    write("summary-lost", format.score(totalLoss));
    const reviewSize = session.reviewing ? 0 : makeReview(format, round.actions).length;
    byId("start-review").hidden = reviewSize === 0;
    byId("restart").hidden = session.reviewing;
    byId("review-done").hidden = !session.reviewing;
    write("start-review", session.review
      ? (session.review.index < reviewSize ? "Resume review" : "See review result")
      : "Review " + reviewSize + (reviewSize === 1 ? " missed hand" : " missed hands"));
    write("summary-tip", reviewSize > 0 ? "Try the costliest missed decisions again with different opponent ranges." : format.tip);
  }
}

function renderFeedback(spot, format, answer) {
  const { action, best, loss, result } = answer;
  write("your-action", action === "call" ? "You called" : "You folded");
  const isTournament = format === formats.tournament;
  if (isTournament) {
    write("verdict", best === "either" ? "Break even by ICM" : best === "call" ? "Call by ICM" : "Fold by ICM");
    const { delta: chipEV } = cashMath(spot);
    const chipAction = bestAction(chipEV);
    const chipText = chipAction === "either"
      ? "Chip odds break even here (" + percent(result.chipThreshold) + ")."
      : "Chip odds favor a " + chipAction + " (" + percent(result.chipThreshold) +
        " to break even, " + signedEv(chipEV, "bb") + " if you call).";
    const payoutRisk = spot.hero === spot.bet
      ? "Calling and losing busts you in third. Folding gives you a chance to outlast the " + spot.third +
        " bb stack and earn at least second-place money."
      : "Calling and losing leaves you with " + (spot.hero - spot.bet) +
        " bb. Folding keeps your " + spot.hero + " bb and your chance at a higher payout.";
    write("takeaway", payoutRisk + " Your win chance is " + percent(result.equity) + " and ICM needs " +
      percent(result.threshold) + " to break even. " + chipText);
  } else {
    write("verdict", "Decision review");
    write("takeaway", best === "either"
      ? "Call or fold. Your " + percent(result.equity) + " chance to win is exactly what you need to break even."
      : (best === "call" ? "Call. " : "Fold. ") + "You win " + percent(result.equity) +
        " of the time and need " + percent(result.threshold) + " to break even.");
  }
  write("decision-loss", format.score(loss));
  write("threshold-label", format.threshold);
  write("threshold", percent(result.threshold));
  write("equity", percent(result.equity));
  write("ev-label", format.ev);
  write("call-ev", isTournament ? signedEv(result.delta, "pp") : format.score(result.delta));
  const steps = format.steps(spot, result).map((step) => {
    const item = document.createElement("li");
    item.textContent = step;
    return item;
  });
  byId("math-steps").replaceChildren(...steps);
  byId("technical-details").open = false;
}

function render() {
  const format = formats[mode];
  const session = sessions[mode];
  const available = validFormats[mode];
  const isTournament = mode === "tournament";

  for (const button of modeButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  if (byId("mode-description").textContent !== format.description) {
    write("mode-description", format.description);
  }
  renderProgressStatus();
  write("mode-context", format.context);
  byId("pack-error").hidden = available;
  byId("session-sidebar").hidden = !available;
  if (!available) {
    byId("table-panel").hidden = true;
    byId("summary").hidden = true;
    write("pack-error-title", format.name + " drills unavailable");
    return "pack-error-title";
  }

  const { round, spots } = currentRound(format, session);
  const spot = spots[round.index];
  const done = !spot;
  byId("table-panel").hidden = done;
  byId("summary").hidden = !done;
  renderSession(format, session, round, spots);
  if (done) return "summary-title";

  write("spot", spot.title);
  write("format", format.label);
  renderCards("board", spot.board);
  renderCards("hand", spot.hand);
  write("pot", spot.pot + " bb");
  write("bet", spot.bet + " bb");
  write("final-pot", spot.pot + 2 * spot.bet + " bb");
  byId("review-prompt").hidden = !session.reviewing;
  write("range", "Illustrative range: " + spot.wins + " equally weighted entries you beat and " + spot.losses + " that beat you. These are grouped range entries, not suit-by-suit combinations.");
  byId("tournament-context").hidden = !isTournament;
  if (isTournament) {
    write("hero-stack", spot.hero + " bb");
    write("villain-stack", spot.villain + " bb");
    write("third-stack", spot.third + " bb");
  }
  const action = round.actions[round.index];
  byId("call").disabled = Boolean(action);
  byId("fold").disabled = Boolean(action);
  byId("feedback").hidden = !action;
  if (action) {
    renderFeedback(spot, format, grade(format, spot, action));
    const next = round.index + 1 === spots.length ? "See round result" : "Next decision";
    write("next-label", next);
  }
  return "spot";
}

function choose(action) {
  if (!validFormats[mode]) return;
  const format = formats[mode];
  const session = sessions[mode];
  const { round, spots } = currentRound(format, session);
  if (round.actions[round.index] || round.index >= spots.length) return;
  round.actions.push(action);
  saveProgress();
  render();
  byId("verdict").focus();
}

for (const button of modeButtons) {
  button.addEventListener("click", () => {
    if (mode === button.dataset.mode) return;
    mode = button.dataset.mode;
    saveProgress(false);
    byId(render()).focus();
  });
}
byId("call").addEventListener("click", () => choose("call"));
byId("fold").addEventListener("click", () => choose("fold"));
byId("next").addEventListener("click", () => {
  const { round } = currentRound(formats[mode], sessions[mode]);
  if (!round.actions[round.index]) return;
  round.index += 1;
  saveProgress();
  byId(render()).focus();
});
byId("start-review").addEventListener("click", () => {
  const session = sessions[mode];
  if (byId("start-review").hidden) return;
  session.review ??= newRound();
  session.reviewing = true;
  saveProgress();
  byId(render()).focus();
});
function leaveReview() {
  sessions[mode].reviewing = false;
  saveProgress();
  byId(render()).focus();
}
byId("leave-review").addEventListener("click", leaveReview);
byId("review-done").addEventListener("click", leaveReview);
byId("restart").addEventListener("click", () => {
  sessions[mode] = newSession();
  saveProgress();
  byId(render()).focus();
});

const labPayoutRows = [...document.querySelectorAll(".lab-payout-result")];
const labNumericKeys = ["pot", "bet", "equity", "hero", "villain", "third"];
const labFieldMeta = {
  pot: { label: "Pot before bet", unit: " bb", error: "Enter a pot size from 0.01 to 1,000,000 bb." },
  bet: { label: "Bet to call", unit: " bb", error: "Enter a bet from 0.01 to 1,000,000 bb." },
  equity: { label: "Win chance", unit: "%", error: "Enter a win chance from 0% to 100%." },
  hero: { label: "Your stack", unit: " bb", error: "Enter your stack from 0.01 to 1,000,000 bb." },
  villain: { label: "Opponent behind", unit: " bb", error: "Enter a stack from 0 to 1,000,000 bb." },
  third: { label: "Third player", unit: " bb", error: "Enter a stack from 0.01 to 1,000,000 bb." },
  payouts: { label: "Payouts" },
};
const labPayoutNames = { standard: "50/30/20", bubble: "65/35/0", winner: "100/0/0" };
let labReturnFocus = "toggle-lab";
let labOpened = false;
let labBaseline = null;

function labValue(key) {
  return byId("lab-" + key).valueAsNumber;
}

function signedEv(value, unit) {
  if (Math.abs(value) < 1e-9) return "0.00 " + unit;
  const sign = value < 0 ? "−" : "+";
  const amount = Math.abs(value);
  return sign + (amount < 0.005 ? "<0.01" : amount.toFixed(2)) + " " + unit;
}

function labNumberText(value) {
  return Number(value.toFixed(2)).toString();
}

function labRawInputs() {
  return Object.fromEntries([...labNumericKeys, "payouts"].map((key) => [key, byId("lab-" + key).value]));
}

function labChangedKeys(isTournament) {
  if (!labBaseline || labBaseline.format !== (isTournament ? "tournament" : "cash")) return [];
  const keys = isTournament ? [...labNumericKeys, "payouts"] : ["pot", "bet", "equity"];
  return keys.filter((key) => {
    if (key === "payouts") return byId("lab-payouts").value !== labBaseline.raw.payouts;
    const current = labValue(key);
    const base = labBaseline.values[key];
    return !Number.isFinite(current) || Math.abs(current - base) > 1e-9;
  });
}

function updateLabHighlights(isTournament) {
  const changed = new Set(labChangedKeys(isTournament));
  for (const key of [...labNumericKeys, "payouts"]) {
    const field = byId("lab-" + key).closest(".lab-field");
    if (field) field.classList.toggle("lab-field-changed", changed.has(key));
  }
  byId("lab-reset").hidden = changed.size === 0;
  return [...changed];
}

function validateLabFields(isTournament) {
  const activeKeys = isTournament ? labNumericKeys : ["pot", "bet", "equity"];
  const fieldErrors = {};
  for (const key of activeKeys) {
    const input = byId("lab-" + key);
    if (!input.checkValidity()) fieldErrors[key] = labFieldMeta[key].error;
  }
  const bet = labValue("bet");
  const hero = labValue("hero");
  if (isTournament && !fieldErrors.bet && !fieldErrors.hero && bet > hero) {
    fieldErrors.bet = "Can’t exceed your stack (" + labNumberText(hero) + " bb).";
  }
  for (const key of labNumericKeys) {
    const input = byId("lab-" + key);
    const message = fieldErrors[key] ?? "";
    const errorNode = byId("lab-" + key + "-error");
    if (errorNode.textContent !== message) errorNode.textContent = message;
    if (message) input.setAttribute("aria-invalid", "true");
    else input.removeAttribute("aria-invalid");
    const field = input.closest(".lab-field");
    if (field) field.classList.toggle("lab-field-invalid", Boolean(message));
  }
  const invalidKeys = Object.keys(fieldErrors);
  if (invalidKeys.length === 0) return "";
  if (invalidKeys.length === 1) {
    const key = invalidKeys[0];
    return labFieldMeta[key].label + ": " + fieldErrors[key];
  }
  return "Fix " + invalidKeys.map((key) => labFieldMeta[key].label).join(", ") + " below to update the calculation.";
}

function renderLab(resetBaseline = false) {
  const isTournament = byId("lab-format").value === "tournament";
  const stackInputs = byId("lab-tournament");
  stackInputs.hidden = !isTournament;
  stackInputs.disabled = !isTournament;
  for (const row of labPayoutRows) row.hidden = !isTournament;
  byId("lab-premium").hidden = !isTournament;
  byId("lab-payout-detail").hidden = !isTournament;

  if (resetBaseline) labBaseline = null;
  const error = validateLabFields(isTournament);
  if (byId("lab-error").textContent !== error) write("lab-error", error);
  byId("lab-output").hidden = Boolean(error);
  byId("lab-takeaway").hidden = Boolean(error);
  if (error) {
    byId("lab-diff").hidden = true;
    byId("lab-status").classList.remove("lab-status-flipped");
    updateLabHighlights(isTournament);
    return;
  }

  const [pot, bet, equityPercent, hero, villain, third] = labNumericKeys.map(labValue);
  const equity = equityPercent / 100;
  const finalPot = pot + 2 * bet;
  const threshold = bet / finalPot;
  const chipEV = equity * finalPot - bet;
  const chipAction = bestAction(chipEV);
  write("lab-chip-threshold", percent(threshold));
  write("lab-chip-ev", signedEv(chipEV, "bb"));
  write("lab-chip-detail", "Call " + bet + " bb into a final pot of " + finalPot.toLocaleString(undefined, { maximumFractionDigits: 6 }) +
    " bb. Divide the call by the final pot for the chip threshold. Call EV is your win chance × the final pot, minus the call.");

  let payoutAction = chipAction;
  let icmThreshold = threshold;
  if (!isTournament) {
    write("lab-takeaway", chipAction === "either" ? "Calling and folding have equal chip value." : (chipAction === "call"
      ? "Call. Your win chance covers the price."
      : "Fold. Your win chance is below the price."));
  } else {
    const payouts = payoutOptions[byId("lab-payouts").value];
    const icm = tournamentDecision({ pot, bet, hero, villain, third }, equity, threshold, payouts);
    payoutAction = bestAction(icm.delta);
    icmThreshold = icm.threshold;
    const premium = 100 * (icm.threshold - threshold);
    const verdict = { call: "Call", fold: "Fold", either: "Break even" };
    write("lab-takeaway", verdict[payoutAction] + " by ICM · " + verdict[chipAction] + " by chip odds");
    write("lab-icm-threshold", percent(icm.threshold));
    write("lab-icm-ev", signedEv(icm.delta, "pp"));
    write("lab-premium", Math.abs(premium) < 0.005
      ? "The payout model gives the same break-even win chance as chip odds here."
      : "Payouts " + (premium > 0 ? "raise" : "lower") +
        " the break-even win chance by " + Math.abs(premium).toFixed(2) + " percentage points.");
    write("lab-payout-detail", "The Independent Chip Model (ICM) estimates a " + icm.fold.toFixed(2) +
      "% prize-pool share if you fold, " + icm.win.toFixed(2) + "% if you call and win, and " +
      icm.lose.toFixed(2) + "% if you call and lose. Weight the two call outcomes by your win chance. " +
      "The difference versus folding is measured in prize-pool percentage points (pp).");
  }

  const formatKey = isTournament ? "tournament" : "cash";
  if (!labBaseline || labBaseline.format !== formatKey) {
    labBaseline = {
      format: formatKey,
      raw: labRawInputs(),
      values: { pot, bet, equity: equityPercent, hero, villain, third },
      chipAction,
      payoutAction,
      threshold,
      icmThreshold,
    };
  }

  const changed = updateLabHighlights(isTournament);
  if (changed.length === 0) {
    byId("lab-diff").hidden = true;
    byId("lab-status").classList.remove("lab-status-flipped");
    return;
  }

  const changeItems = changed.map((key) => {
    const meta = labFieldMeta[key];
    if (key === "payouts") {
      return meta.label + " (" + labPayoutNames[labBaseline.raw.payouts] + " → " + labPayoutNames[byId("lab-payouts").value] + ")";
    }
    const beforeVal = labBaseline.values[key];
    const afterVal = labValue(key);
    let beforeText = labNumberText(beforeVal);
    let afterText = labNumberText(afterVal);
    if (beforeText === afterText) {
      beforeText = Number(beforeVal.toFixed(6)).toString();
      afterText = Number(afterVal.toFixed(6)).toString();
    }
    return meta.label + " (" + beforeText + " → " + afterText + meta.unit + ")";
  });
  const changesText = changeItems.length > 2
    ? changeItems[0] + " and " + (changeItems.length - 1) + " more"
    : changeItems.join(", ");
  const actionLabel = { call: "Call", fold: "Fold", either: "Break-even" };
  const beforeAction = isTournament ? labBaseline.payoutAction : labBaseline.chipAction;
  const afterAction = isTournament ? payoutAction : chipAction;
  const beforeThreshold = isTournament ? labBaseline.icmThreshold : labBaseline.threshold;
  const afterThreshold = isTournament ? icmThreshold : threshold;
  const flipped = beforeAction !== afterAction;
  const thresholdNote = percent(beforeThreshold) !== percent(afterThreshold)
    ? " · Break-even " + percent(beforeThreshold) + " → " + percent(afterThreshold)
    : "";
  const actionNote = flipped ? actionLabel[beforeAction] + " → " + actionLabel[afterAction] : "Still " + actionLabel[afterAction];
  const model = isTournament ? "ICM " : "";
  write("lab-diff", model + actionNote + " · " + changesText + thresholdNote);
  byId("lab-diff").hidden = false;
  byId("lab-status").classList.toggle("lab-status-flipped", flipped);
}

function showLab(returnTo, resetBaseline = false) {
  labOpened = true;
  labReturnFocus = returnTo;
  byId("practice-view").hidden = true;
  byId("practice-formats").hidden = true;
  const simulator = byId("simulator");
  if (simulator) simulator.hidden = true;
  const toggleSimulator = byId("toggle-simulator");
  if (toggleSimulator) {
    toggleSimulator.hidden = true;
    toggleSimulator.textContent = "Full hands";
  }
  byId("decision-lab").hidden = false;
  write("toggle-lab", "Back to drills");
  renderLab(resetBaseline);
  byId("lab-title").focus();
}

byId("toggle-lab").addEventListener("click", () => {
  if (byId("decision-lab").hidden) {
    const firstOpen = !labOpened;
    if (firstOpen) byId("lab-format").value = mode;
    showLab("toggle-lab", firstOpen);
    return;
  }
  byId("decision-lab").hidden = true;
  byId("practice-view").hidden = false;
  byId("practice-formats").hidden = false;
  const toggleSimulator = byId("toggle-simulator");
  if (toggleSimulator) toggleSimulator.hidden = false;
  write("toggle-lab", "Decision Lab");
  byId(labReturnFocus).focus();
});
byId("inspect-spot").addEventListener("click", () => {
  const { round, spots } = currentRound(formats[mode], sessions[mode]);
  const spot = spots[round.index];
  if (!spot || !round.actions[round.index]) return;
  byId("lab-format").value = mode;
  byId("lab-pot").value = spot.pot;
  byId("lab-bet").value = spot.bet;
  byId("lab-equity").value = Number((100 * spot.wins / (spot.wins + spot.losses)).toFixed(2));
  if (mode === "tournament") {
    for (const key of ["hero", "villain", "third"]) byId("lab-" + key).value = spot[key];
    byId("lab-payouts").value = "standard";
  }
  showLab("inspect-spot", true);
});
byId("lab-reset").addEventListener("click", () => {
  if (!labBaseline) return;
  for (const [key, value] of Object.entries(labBaseline.raw)) byId("lab-" + key).value = value;
  renderLab();
  byId("lab-pot").focus();
});
byId("lab-format").addEventListener("change", () => renderLab(true));
byId("lab-form").addEventListener("submit", (event) => event.preventDefault());
byId("lab-form").addEventListener("input", (event) => renderLab(event.target?.id === "lab-format"));

async function prepareOffline() {
  if (!["https:", "http:"].includes(location.protocol)) return;
  const manifest = document.createElement("link");
  manifest.rel = "manifest";
  manifest.href = "app.webmanifest";
  document.head.append(manifest);
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("offline.js");
    await navigator.serviceWorker.ready;
    write("offline-status", "Ready offline");
    byId("offline-status").hidden = false;
  } catch {
    // The trainer remains playable online if offline storage is unavailable.
  }
}

restoreProgress();
const initialHeading = render();
if (!validFormats[mode]) byId(initialHeading).focus();
prepareOffline();
