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

// Motion: transform and opacity only, each animation under about 300 ms, nothing that changes layout.
// It is all skipped under prefers-reduced-motion (CSS handles the keyframed cards; this guards the rest).
// simulator.js loads after this file and uses it too. Phone-server CSP: only element.style.<property> and
// element.animate are used, never style attributes.
const Motion = (() => {
  const query = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const allowed = () => !(query && query.matches) && typeof Element.prototype.animate === "function";
  function play(node, frames, options) {
    if (!node || !allowed()) return null;
    return node.animate(frames, { easing: "ease-out", fill: "backwards", ...options });
  }
  const enter = (node, duration = 200) => play(node, [
    { opacity: 0, transform: "translateY(.5rem)" }, { opacity: 1, transform: "none" }], { duration });
  const pop = (node) => play(node, [{ transform: "scale(1)" }, { transform: "scale(1.12)", offset: 0.4 },
    { transform: "scale(1)" }], { duration: 220 });
  function centre(node) {
    const box = node.getBoundingClientRect();
    return {
      x: Math.min(Math.max(box.left + box.width / 2, 0), window.innerWidth),
      y: Math.min(Math.max(box.top + box.height / 2, 0), window.innerHeight),
    };
  }
  // A chip that slides from one element to another and fades; it lives in a fixed layer, so nothing moves.
  function chip(fromNode, toNode, delay = 0) {
    const layer = document.getElementById("chip-layer");
    if (!layer || !fromNode || !toNode || !allowed()) return null;
    const from = centre(fromNode);
    const to = centre(toNode);
    const piece = document.createElement("span");
    piece.className = "chip";
    piece.style.left = from.x + "px";
    piece.style.top = from.y + "px";
    layer.append(piece);
    const run = piece.animate([
      { transform: "translate(0px, 0px) scale(1)", opacity: 1 },
      { transform: "translate(" + (to.x - from.x) + "px, " + (to.y - from.y) + "px) scale(.7)", opacity: 0.2 },
    ], { duration: 220, delay, easing: "ease-in", fill: "both" });
    run.onfinish = () => piece.remove();
    run.oncancel = () => piece.remove();
    return run;
  }
  return { allowed, play, enter, pop, chip };
})();

// poker-math.js loads first and owns the river and payout maths.
const { cashMath, payoutOptions, payoutEquity, tournamentDecision, tournamentMath } = PokerMath;
const { GENERATOR_VERSION, templateLabel, spotSeed, generateSpot, reviewSpot, skillOf, rng, seedFrom } = PokerMath;

function validSpot(spot, isTournament) {
  if (!spot || typeof spot.title !== "string" || !spot.title.trim()) return false;
  if (typeof spot.board !== "string" || typeof spot.hand !== "string") return false;

  const board = spot.board.split(" ");
  const hand = spot.hand.split(" ");
  const cards = [...board, ...hand];
  if (board.length !== 5 || hand.length !== 2 || new Set(cards).size !== 7 ||
      !cards.every((card) => /^[2-9TJQKA][♣♦♥♠]$/u.test(card))) return false;

  const { pot, bet, wins, losses, ties = 0 } = spot;
  if (![pot, bet, wins, losses, ties].every(Number.isSafeInteger)) return false;
  const combos = wins + losses + ties;
  const finalPot = pot + 2 * bet;
  // With seven cards visible there are at most 45 choose 2 distinct opponent combos.
  if (pot <= 0 || bet <= 0 || wins < 0 || losses < 0 || ties < 0 || combos < 1 || combos > 990 ||
      !Number.isSafeInteger(finalPot * combos)) return false;
  if (!isTournament) return true;
  // A chopped pot has its own payout value, which one equity number cannot express.
  if (ties > 0) return false;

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
    context: "River fundamentals only: estimate your equity against an illustrative range. A tie counts as half a win. Position, prior action, range construction, raises and extra rake are not modelled.",
    threshold: "Break-even equity", ev: "Call EV vs. fold",
    tip: "Try calling only when your chance to win clears the price of the call.",
    steps(spot, result) {
      const ties = spot.ties ?? 0;
      const total = spot.wins + spot.losses + ties;
      return [
        ties > 0
          ? "You beat " + spot.wins + " and tie " + ties + " of " + total +
            " equally weighted range entries. A tie counts as half, so your illustrative equity is " + percent(result.equity) + "."
          : "You beat " + spot.wins + " of " + total + " equally weighted range entries, so your illustrative equity is " + percent(result.equity) + ".",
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
  const isFresh = source === "fresh";
  let warning = (isFresh ? freshWarningText[freshWarnings[mode]] : warningText[restoreWarnings[mode]]) ?? "";
  let conflict = (isFresh ? freshConflict : progressConflict)
    ? "Saved progress changed in another tab. This tab’s edits can’t be saved. Reload to resume saved progress."
    : "";
  let available = isFresh ? freshAvailable : storageAvailable;
  if (source === "skills") {
    warning = skillsWarningText[skillsWarnings[mode]] ?? "";
    conflict = skillsConflict
      ? "Skills check progress changed in another tab. This tab’s results can’t be saved. Reload to resume saved progress."
      : "";
    available = skillsAvailable;
  }
  if (byId("restore-warning").textContent !== warning) write("restore-warning", warning);
  if (byId("progress-conflict").textContent !== conflict) write("progress-conflict", conflict);
  write("save-status", available ? "Progress stays in this browser." : "Progress stays in this tab until it closes or refreshes.");
}

// Fresh hands are generated spots. They live under their own key, so the fixed record never changes shape.
const freshKey = "poker-study-lab-fresh-v1";
const freshSize = 10;
const sourceButtons = [...document.querySelectorAll("[data-source]")];
const sources = ["fixed", "fresh"];
let source = "fixed";
const freshSessions = { cash: null, tournament: null };
const freshData = new WeakMap(); // session -> { spots, review }; rebuilt from the seeds, never stored
const freshWarnings = { cash: null, tournament: null };
const freshWarningText = {
  fresh: "Saved fresh hands couldn’t be restored. New hands are dealt. Your fixed drill progress is not affected.",
  review: warningText.review,
};
const dealFailed = { cash: false, tournament: false };
let freshAvailable = false;
let freshSaved;
let freshConflict = false;

function reviewList(format, session, actions) {
  const data = freshData.get(session);
  if (!data) return makeReview(format, actions);
  const key = format === formats.tournament ? "tournament" : "cash";
  data.review ??= data.spots
    .map((spot, index) => ({ spot, loss: grade(format, spot, actions[index]).loss }))
    .filter(({ loss }) => loss > 0)
    .sort((a, b) => b.loss - a.loss)
    .map(({ spot }) => reviewSpot(spot, key))
    .filter((spot) => validSpot(spot, key === "tournament"))
    .slice(0, 3);
  return data.review;
}

// Rebuilds a session's spots from its seeds. False when a seed no longer yields a usable spot.
function hydrateFresh(key, session) {
  const spots = session.seeds.map((seed) => generateSpot(key, seed));
  if (!spots.every((spot) => validSpot(spot, key === "tournament"))) return false;
  freshData.set(session, { spots, review: null });
  if (session.review === null) return true;
  const count = session.main.index === freshSize
    ? reviewList(formats[key], session, session.main.actions).length : 0;
  if (!count || !validRound(session.review, count)) {
    session.review = null;
    session.reviewing = false;
    freshWarnings[key] = "review";
  }
  return true;
}

function dealFresh(key) {
  const [salt] = crypto.getRandomValues(new Uint32Array(1));
  const seeds = Array.from({ length: freshSize }, (_, n) => spotSeed("practice", key, salt, n));
  const session = { seeds, ...newSession() };
  return hydrateFresh(key, session) ? session : null;
}

function freshSession(key) {
  if (freshSessions[key] && !freshData.has(freshSessions[key]) && !hydrateFresh(key, freshSessions[key])) {
    freshSessions[key] = null;
    freshWarnings[key] = "fresh";
  }
  if (!freshSessions[key] && !dealFailed[key]) {
    freshSessions[key] = dealFresh(key);
    dealFailed[key] = !freshSessions[key];
    saveFresh();
  }
  return freshSessions[key];
}

// The session on screen, or null when there is nothing playable. The skills check keeps its own sets.
function activeSession() {
  if (source === "skills") return null;
  if (source === "fresh") return freshSession(mode);
  return validFormats[mode] ? sessions[mode] : null;
}

function validFreshState(state) {
  return Boolean(state) && Array.isArray(state.seeds) && state.seeds.length === freshSize &&
    state.seeds.every((seed) => Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) &&
    Boolean(validRound(state.main, freshSize)) && typeof state.reviewing === "boolean" &&
    (state.review === null ? !state.reviewing : Boolean(validRound(state.review, 3)));
}

function restoreFresh() {
  let raw;
  try {
    raw = localStorage.getItem(freshKey);
    freshSaved = raw;
    freshAvailable = Boolean(navigator.locks);
  } catch {
    return;
  }
  if (raw === null) return;
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  if (saved?.source === "fresh") source = "fresh";
  if (saved?.version !== GENERATOR_VERSION || !sources.includes(saved.source) || !saved.sessions) {
    // Warn only where something was saved; an unreadable record warns on the format on screen.
    for (const key of Object.keys(freshSessions)) {
      if (saved?.sessions ? saved.sessions[key] : key === mode) freshWarnings[key] = "fresh";
    }
    return;
  }
  for (const key of Object.keys(freshSessions)) {
    const state = saved.sessions[key];
    if (state === null) continue;
    if (validFreshState(state)) freshSessions[key] = state;
    else freshWarnings[key] = "fresh";
  }
}

async function saveFresh() {
  // "skills" is never a saved source: a reload lands on Fixed or Fresh.
  if (source === "skills" || freshConflict || freshSaved === undefined || !navigator.locks) return;
  const savedSource = source;
  try {
    await navigator.locks.request(freshKey, () => {
      if (freshConflict || localStorage.getItem(freshKey) !== freshSaved) {
        freshConflict = true;
        freshAvailable = false;
        return;
      }
      const raw = JSON.stringify({ version: GENERATOR_VERSION, source: savedSource, sessions: freshSessions, revision: crypto.randomUUID() });
      localStorage.setItem(freshKey, raw);
      freshSaved = raw;
      freshAvailable = true;
    });
  } catch {
    freshAvailable = false;
  }
  renderProgressStatus();
}

// The skills check: a test on unseen hands per river skill, then spaced review of the weak ones.
// Schedule and hand picking are pure functions of their arguments; "day" is a local calendar day number.
const skillsKey = "poker-study-lab-skills-v1";
const skillsVersion = 1;
const skillNames = {
  cash: { "cash-cheap": "Cheap price: ¼ or ⅓ pot", "cash-medium": "Medium price: ½ or ¾ pot", "cash-big": "Big price: pot or more" },
  tournament: { "icm-bust": "A losing call busts you", "icm-cover": "A losing call leaves you chips" },
};
const checkHandsPerSkill = { cash: 4, tournament: 5 };
const reviewHandsPerSkill = 3;
const reviewSkillLimit = 3;
const dealLimit = 600;
const boxDays = [1, 3, 7, 16, 35];
const historyLimit = 10;

// A due day further ahead than the box allows means the clock moved back, so that counts as due too.
function isDue(entry, day) {
  return entry.dueDay <= day || entry.dueDay - day > boxDays[entry.box];
}

// One skill's record after a finished set. Only a check can lift a skill above box 2.
function scheduleSkill(entry, { right, total, loss, guessed }, kind, day) {
  const next = entry ? { ...entry } : { box: 0, dueDay: day, losses: [], checks: 0, first: null, latest: null };
  if (right < total) {
    next.box = 0;
    next.dueDay = day + boxDays[0];
  } else if (!entry || isDue(entry, day)) {
    if (!guessed) next.box = Math.max(next.box, Math.min(next.box + 1, kind === "review" ? 2 : boxDays.length - 1));
    next.dueDay = day + boxDays[next.box];
  }
  next.losses = [...next.losses, loss].slice(-3);
  if (kind === "check") {
    next.checks += 1;
    next.first ??= [right, total];
    next.latest = [right, total];
  }
  return next;
}

// Due skills, the costliest over their last three sets first, then the longest overdue.
function dueSkills(ids, entries, day) {
  const lost = (id) => entries[id].losses.reduce((sum, loss) => sum + loss, 0);
  return ids.filter((id) => entries[id] && isDue(entries[id], day))
    .sort((a, b) => lost(b) - lost(a) || entries[a].dueDay - entries[b].dueDay);
}

function scoreSet(format, key, spots, actions, guesses) {
  const score = { right: 0, total: 0, loss: 0, skills: {} };
  spots.forEach((spot, index) => {
    const id = skillOf(spot, key);
    score.skills[id] ??= { right: 0, total: 0, loss: 0, guessed: false, badCalls: 0, badFolds: 0 };
    const skill = score.skills[id];
    const { loss } = grade(format, spot, actions[index]);
    for (const tally of [score, skill]) {
      tally.total += 1;
      tally.right += loss === 0 ? 1 : 0;
      tally.loss += loss;
    }
    if (loss > 0) skill[actions[index] === "call" ? "badCalls" : "badFolds"] += 1;
    if (guesses[index]) skill.guessed = true;
  });
  return score;
}

function finishSet(track, kind, score, day) {
  const skills = { ...track.skills };
  for (const [id, result] of Object.entries(score.skills)) skills[id] = scheduleSkill(skills[id], result, kind, day);
  if (kind !== "check") return { skills, history: track.history, set: null };
  const perSkill = Object.fromEntries(Object.entries(score.skills)
    .map(([id, { right, total, loss }]) => [id, { right, total, loss }]));
  const entry = { day, right: score.right, total: score.total, loss: score.loss, skills: perSkill };
  return { skills, history: [...track.history, entry].slice(-historyLimit), set: null };
}

// Seeds for one set: each skill gets a fixed split of call and fold answers, so no single habit passes.
// Checks use assessment seeds, which practice never sees. Null when the quotas cannot be filled.
function dealSkillSeeds(key, kind, ids, salt) {
  const random = rng(seedFrom(["skills", kind, key, salt].join("|")));
  const count = kind === "check" ? checkHandsPerSkill[key] : reviewHandsPerSkill;
  const open = {};
  for (const id of ids) {
    open[id] = { call: Math.floor(count / 2), fold: Math.floor(count / 2) };
    if (count % 2) open[id][random() < 0.5 ? "call" : "fold"] += 1;
  }
  const stream = kind === "check" ? "assessment" : "practice";
  const seeds = [];
  for (let n = 0; n < dealLimit && seeds.length < ids.length * count; n += 1) {
    const seed = spotSeed(stream, key, salt, n);
    const spot = generateSpot(key, seed);
    if (!spot || !validSpot(spot, key === "tournament")) continue;
    const slots = open[skillOf(spot, key)];
    const answer = formats[key].math(spot).delta > 0 ? "call" : "fold";
    if (!slots || !slots[answer]) continue;
    slots[answer] -= 1;
    seeds.push(seed);
  }
  if (seeds.length < ids.length * count) return null;
  for (let i = seeds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [seeds[i], seeds[j]] = [seeds[j], seeds[i]];
  }
  return seeds;
}

function dayNumber(date) {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
}

function today() {
  return dayNumber(new Date());
}

const newTrack = () => ({ skills: {}, history: [], set: null });
const skillsTracks = { cash: newTrack(), tournament: newTrack() };
const skillsData = new WeakMap(); // set -> spots; rebuilt from the seeds, never stored
const skillsWarnings = { cash: null, tournament: null };
const skillsWarningText = {
  skills: "Some saved skills check progress couldn’t be restored. That part starts clean. Your drill progress is not affected.",
  set: "The unfinished set couldn’t be restored. Your skills and past checks are kept.",
  both: "Some saved skills check progress couldn’t be restored, including the unfinished set. Those parts start clean. Your drill progress is not affected.",
};
let skillsAvailable = false;
let skillsSaved;
let skillsConflict = false;
// Which skills screen is open. It is not saved: an unfinished set is resumed from the home panel.
let skillsView = { screen: "home" };
let guessing = false;

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;
const isLoss = (value) => Number.isFinite(value) && value >= 0;
const isScore = (value) => Array.isArray(value) && value.length === 2 && value.every(isCount);
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

function validSkills(key, skills) {
  return isObject(skills) && Object.entries(skills).every(([id, entry]) =>
    Object.hasOwn(skillNames[key], id) && isObject(entry) && isCount(entry.box) && entry.box < boxDays.length &&
    Number.isSafeInteger(entry.dueDay) && Array.isArray(entry.losses) && entry.losses.length <= 3 &&
    entry.losses.every(isLoss) && isCount(entry.checks) &&
    (entry.checks === 0 ? entry.first === null && entry.latest === null : isScore(entry.first) && isScore(entry.latest)));
}

function validHistory(key, history) {
  const tally = (item) => isObject(item) && isCount(item.right) && isCount(item.total) && isLoss(item.loss);
  return Array.isArray(history) && history.length <= historyLimit && history.every((check) =>
    tally(check) && Number.isSafeInteger(check.day) && isObject(check.skills) &&
    Object.entries(check.skills).every(([id, item]) => Object.hasOwn(skillNames[key], id) && tally(item)));
}

function validSet(key, set) {
  if (!isObject(set) || (set.kind !== "check" && set.kind !== "review") || !Array.isArray(set.seeds)) return false;
  const length = set.seeds.length;
  const sized = set.kind === "check"
    ? length === checkHandsPerSkill[key] * Object.keys(skillNames[key]).length
    : length > 0 && length <= reviewHandsPerSkill * reviewSkillLimit && length % reviewHandsPerSkill === 0;
  // Assessment seeds have the top bit set and practice seeds do not.
  return sized && set.seeds.every((seed) => Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff &&
      (seed >= 0x80000000) === (set.kind === "check")) &&
    Boolean(validRound(set, length)) && set.index < length && Array.isArray(set.guesses) &&
    set.guesses.length === set.actions.length && set.guesses.every((guess) => typeof guess === "boolean");
}

function restoreSkills() {
  let raw;
  try {
    raw = localStorage.getItem(skillsKey);
    skillsSaved = raw;
    skillsAvailable = Boolean(navigator.locks);
  } catch {
    return;
  }
  if (raw === null) return;
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    saved = null;
  }
  for (const [key, track] of Object.entries(skillsTracks)) {
    const state = saved?.version === skillsVersion ? saved.tracks?.[key] : null;
    if (!isObject(state)) {
      skillsWarnings[key] = "skills";
      continue;
    }
    if (validSkills(key, state.skills)) track.skills = state.skills;
    else skillsWarnings[key] = "skills";
    if (validHistory(key, state.history)) track.history = state.history;
    else skillsWarnings[key] = "skills";
    if (state.set === null) continue;
    // A new generator would deal different hands from the same seeds, so only the unfinished set goes.
    if (saved.generatorVersion === GENERATOR_VERSION && validSet(key, state.set)) track.set = state.set;
    else skillsWarnings[key] = skillsWarnings[key] ? "both" : "set";
  }
}

async function saveSkills() {
  if (skillsConflict || skillsSaved === undefined || !navigator.locks) return;
  try {
    await navigator.locks.request(skillsKey, () => {
      if (skillsConflict || localStorage.getItem(skillsKey) !== skillsSaved) {
        skillsConflict = true;
        skillsAvailable = false;
        return;
      }
      const raw = JSON.stringify({ version: skillsVersion, generatorVersion: GENERATOR_VERSION,
        tracks: skillsTracks, revision: crypto.randomUUID() });
      localStorage.setItem(skillsKey, raw);
      skillsSaved = raw;
      skillsAvailable = true;
    });
  } catch {
    skillsAvailable = false;
  }
  renderProgressStatus();
}

// The unfinished set's spots. A set whose seeds no longer give usable spots is dropped.
function skillSpots(key) {
  const set = skillsTracks[key].set;
  if (!set) return null;
  if (!skillsData.has(set)) {
    const spots = set.seeds.map((seed) => generateSpot(key, seed));
    if (!spots.every((spot) => validSpot(spot, key === "tournament"))) {
      skillsTracks[key].set = null;
      skillsWarnings[key] = "set";
      saveSkills(); // or the dead set comes back, with its warning, on every reload
      return null;
    }
    skillsData.set(set, spots);
  }
  return skillsData.get(set);
}

// Saves whichever record the current hand belongs to.
function persist() {
  if (source === "skills") {
    skillsWarnings[mode] = null;
    return saveSkills();
  }
  if (source !== "fresh") return saveProgress();
  freshWarnings[mode] = null;
  return saveFresh();
}

function currentRound(format, session) {
  return session.reviewing
    ? { round: session.review, spots: reviewList(format, session, session.main.actions) }
    : { round: session.main, spots: freshData.get(session)?.spots ?? format.spots };
}

function renderCards(id, codes, kind = "is-dealt") {
  const node = byId(id);
  // The same cards again (for example after you answer) are left alone, so they are not dealt twice.
  if (node.dataset.cards === codes) return;
  node.dataset.cards = codes;
  const suits = { "♣": "clubs", "♦": "diamonds", "♥": "hearts", "♠": "spades" };
  const ranks = { A: "ace", K: "king", Q: "queen", J: "jack", T: "10" };
  const cards = codes.split(" ").map(([rank, suit]) => {
    const card = document.createElement("span");
    card.className = (suit === "♦" || suit === "♥" ? "card red " : "card ") + kind;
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
  cards.forEach((card, index) => { card.style.animationDelay = index * 20 + "ms"; });
  node.replaceChildren(...cards);
}

function renderProgressBar(answered, count) {
  const bar = byId("progress-bar");
  bar.setAttribute("aria-valuemax", String(count));
  bar.setAttribute("aria-valuenow", String(answered));
  bar.setAttribute("aria-valuetext", answered + " of " + count + " answered");
  byId("progress-fill").style.transform = "scaleX(" + (count ? answered / count : 0) + ")";
}

function renderSession(format, session, round, spots) {
  const count = spots.length;
  const answered = round.actions.length;
  if (source === "skills") {
    const isCheck = session.kind === "check";
    write("session-title", isCheck ? "Skills check" : "Review of due skills");
    write("progress", "Hand " + (round.index + 1) + " of " + count);
    renderProgressBar(answered, count);
    // A check shows no running score: the score nodes stay hidden and empty.
    byId("side-score").hidden = isCheck;
    if (isCheck) return;
  }
  const grades = round.actions.map((action, index) => grade(format, spots[index], action));
  const correct = grades.filter(({ loss }) => loss === 0).length;
  const totalLoss = grades.reduce((sum, { loss }) => sum + loss, 0);
  const score = correct + " / " + answered;
  if (source === "skills") {
    write("correct", answered ? score : "–");
    write("lost", format.score(totalLoss));
    return;
  }
  const done = round.index === count;
  write("session-title", session.reviewing ? "Missed-hand review" : "Your session");
  write("progress", done ? "All " + count + " decisions complete" : "Decision " + (round.index + 1) + " of " + count);
  renderProgressBar(answered, count);
  write("correct", answered ? score : "–");
  write("lost", format.score(totalLoss));
  byId("leave-review").hidden = !session.reviewing || done;
  if (done) {
    write("summary-title", session.reviewing ? "Review complete" : "Session complete");
    write("summary-correct", score);
    write("summary-lost", format.score(totalLoss));
    const reviewSize = session.reviewing ? 0 : reviewList(format, session, round.actions).length;
    byId("start-review").hidden = reviewSize === 0;
    write("restart", source === "fresh" ? "Deal new hands" : "Practise again");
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
    const tied = spot.ties > 0;
    write("takeaway", best === "either"
      ? "Call or fold. Your " + percent(result.equity) + (tied ? " equity, counting a tie as half a win," : " chance to win") +
        " is exactly what you need to break even."
      : (best === "call" ? "Call. " : "Fold. ") + (tied
        ? "Your equity is " + percent(result.equity) + ", counting a tie as half a win, and you need " +
          percent(result.threshold) + " to break even."
        : "You win " + percent(result.equity) + " of the time and need " + percent(result.threshold) + " to break even."));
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

// The table: cards, chips, stacks and the range line for one spot.
function renderSpot(format, spot) {
  const isTournament = format === formats.tournament;
  write("spot", spot.title);
  write("format", format.label);
  renderCards("board", spot.board, "is-turned");
  renderCards("hand", spot.hand);
  write("pot", spot.pot + " bb");
  write("bet", spot.bet + " bb");
  write("final-pot", spot.pot + 2 * spot.bet + " bb");
  write("range", spot.template
    ? "Illustrative range. " + templateLabel(spot.template, spot.board) + " You beat " + spot.wins +
      ", tie " + spot.ties + " and lose to " + spot.losses + ". These are suit-by-suit combinations, counted equally."
    : "Illustrative range: " + spot.wins + " equally weighted entries you beat and " + spot.losses + " that beat you. These are grouped range entries, not suit-by-suit combinations.");
  byId("tournament-context").hidden = !isTournament;
  if (isTournament) {
    write("hero-stack", spot.hero + " bb");
    write("villain-stack", spot.villain + " bb");
    write("third-stack", spot.third + " bb");
  }
}

const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");

function dueText(entry, day) {
  if (!entry) return "Not checked yet";
  return isDue(entry, day) ? "Due now" : "Due in " + plural(entry.dueDay - day, "day");
}

function dayText(day) {
  return new Date(day * 86400000).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
}

// One list row: a bold first line, then a muted line for each further text.
function skillRow(title, ...lines) {
  const item = document.createElement("li");
  item.append(...[title, ...lines].filter(Boolean).map((text, index) => {
    const line = document.createElement(index ? "span" : "strong");
    line.textContent = text;
    return line;
  }));
  return item;
}

// Empties every place an answer or a score can be read, hidden or not.
function clearAnswerText() {
  for (const id of ["your-action", "verdict", "takeaway", "threshold-label", "threshold", "equity", "ev-label",
    "call-ev", "decision-loss", "correct", "lost", "summary-correct", "summary-lost"]) write(id, "");
  byId("math-steps").replaceChildren();
}

function renderSkillsHome(format) {
  const track = skillsTracks[mode];
  const day = today();
  const ids = Object.keys(skillNames[mode]);
  byId("skills-list").replaceChildren(...ids.map((id) => {
    const entry = track.skills[id];
    let result = "";
    if (entry?.checks === 1) result = "Last check " + entry.latest.join(" of ");
    if (entry?.checks > 1) result = "First check " + entry.first.join(" of ") + ", latest " + entry.latest.join(" of ");
    return skillRow(skillNames[mode][id], dueText(entry, day), result);
  }));
  write("skills-intro", "A check is " + ids.length * checkHandsPerSkill[mode] +
    " hands you haven’t practised. Answers show at the end.");
  const unfinished = Boolean(track.set);
  byId("skills-take").hidden = unfinished;
  byId("skills-review").hidden = unfinished || !dueSkills(ids, track.skills, day).length;
  byId("skills-resume").hidden = !unfinished;
  byId("skills-past").hidden = !track.history.length;
  byId("skills-history").replaceChildren(...[...track.history].reverse().map((check) => {
    const item = document.createElement("li");
    item.textContent = dayText(check.day) + ": " + check.right + " of " + check.total + " right, " +
      format.score(check.loss) + " given up";
    return item;
  }));
}

function renderSkillsResult(format) {
  const { kind, score } = skillsView;
  const track = skillsTracks[mode];
  const day = today();
  write("result-title", kind === "check" ? "Check result" : "Review result");
  write("result-total", score.right + " of " + score.total + " right, " + format.score(score.loss) + " given up");
  byId("result-list").replaceChildren(...Object.keys(skillNames[mode]).filter((id) => score.skills[id]).map((id) => {
    const skill = score.skills[id];
    return skillRow(skillNames[mode][id],
      skill.right + " of " + skill.total + " right, " + format.score(skill.loss) + " given up",
      "Calls that should have been folds: " + skill.badCalls + ". Folds that should have been calls: " + skill.badFolds + ".",
      dueText(track.skills[id], day));
  }));
  byId("see-missed").hidden = kind !== "check" || !skillsView.misses.length;
}

// The skills branch of render(). Returns the heading that takes the focus.
function renderSkills(format) {
  const track = skillsTracks[mode];
  const spots = skillSpots(mode);
  if (skillsView.screen === "set" && !spots) skillsView = { screen: "home" };
  const { screen } = skillsView;
  const table = screen === "set" || screen === "misses";
  renderProgressStatus();
  byId("skills-home").hidden = screen !== "home";
  byId("skills-result").hidden = screen !== "result";
  byId("pack-error").hidden = screen !== "failed";
  byId("table-panel").hidden = !table;
  byId("session-sidebar").hidden = !table;
  for (const id of ["summary", "saved", "guess", "feedback", "review-prompt", "leave-review", "side-score"]) {
    byId(id).hidden = true;
  }
  clearAnswerText();

  if (screen === "home") {
    renderSkillsHome(format);
    return "skills-title";
  }
  if (screen === "result") {
    renderSkillsResult(format);
    return "result-title";
  }
  if (screen === "failed") {
    write("pack-error-title", "Couldn’t deal this set");
    write("pack-error-help", "One of the hands didn’t come out clear enough to grade. Deal again for a new set.");
    byId("redeal").hidden = false;
    return "pack-error-title";
  }
  if (screen === "misses") {
    const { misses, index } = skillsView;
    const { spot, action } = misses[index];
    renderSpot(format, spot);
    write("session-title", "What you missed");
    write("progress", "Missed hand " + (index + 1) + " of " + misses.length);
    renderProgressBar(index + 1, misses.length);
    byId("call").disabled = byId("fold").disabled = true;
    byId("feedback").hidden = false;
    byId("inspect-spot").hidden = false;
    renderFeedback(spot, format, grade(format, spot, action));
    write("next-label", index + 1 === misses.length ? "Back to result" : "Next missed hand");
    return "spot";
  }

  const { set } = track;
  const spot = spots[set.index];
  const action = set.actions[set.index];
  const isCheck = set.kind === "check";
  const last = set.index + 1 === spots.length;
  renderSpot(format, spot);
  renderSession(format, set, set, spots);
  byId("call").disabled = byId("fold").disabled = Boolean(action);
  byId("inspect-spot").hidden = isCheck;
  if (isCheck) {
    const guess = byId("guess");
    guess.hidden = false;
    guess.disabled = Boolean(action);
    guess.setAttribute("aria-pressed", String(action ? set.guesses[set.index] : guessing));
    byId("saved").hidden = !action;
    write("saved-next-label", last ? "See check result" : "Next hand");
  } else if (action) {
    byId("feedback").hidden = false;
    renderFeedback(spot, format, grade(format, spot, action));
    write("next-label", last ? "See review result" : "Next hand");
  }
  return "spot";
}

function render() {
  const format = formats[mode];
  const session = activeSession();
  const available = Boolean(session);

  for (const button of modeButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
  for (const button of sourceButtons) {
    button.setAttribute("aria-pressed", String(button.dataset.source === source));
  }
  if (byId("mode-description").textContent !== format.description) {
    write("mode-description", format.description);
  }
  renderProgressStatus();
  write("mode-context", format.context);
  if (source === "skills") return renderSkills(format);
  for (const id of ["skills-home", "skills-result", "saved", "guess"]) byId(id).hidden = true;
  byId("side-score").hidden = false;
  byId("inspect-spot").hidden = false;
  byId("pack-error").hidden = available;
  byId("session-sidebar").hidden = !available;
  if (!available) {
    byId("table-panel").hidden = true;
    byId("summary").hidden = true;
    const isFresh = source === "fresh";
    write("pack-error-title", isFresh ? "Couldn’t deal a fresh round" : format.name + " drills unavailable");
    write("pack-error-help", isFresh
      ? "One of the hands didn’t come out clear enough to grade. Deal again for a new set."
      : "This drill pack contains invalid data. You can switch to the other format.");
    byId("redeal").hidden = !isFresh;
    return "pack-error-title";
  }

  const { round, spots } = currentRound(format, session);
  const spot = spots[round.index];
  const done = !spot;
  byId("table-panel").hidden = done;
  byId("summary").hidden = !done;
  renderSession(format, session, round, spots);
  if (done) return "summary-title";

  renderSpot(format, spot);
  byId("review-prompt").hidden = !session.reviewing;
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

function chooseInSet(action) {
  const set = skillsTracks[mode].set;
  if (skillsView.screen !== "set" || !set || set.actions[set.index]) return;
  const isCheck = set.kind === "check";
  set.actions.push(action);
  set.guesses.push(isCheck && guessing);
  if (action === "call") {
    Motion.chip(byId("call"), byId("final-pot"));
    Motion.pop(byId("final-pot"));
  }
  persist();
  render();
  byId(isCheck ? "saved-title" : "verdict").focus();
  Motion.enter(byId(isCheck ? "saved" : "feedback"));
}

// Moves to the next hand of the set, or finishes it: only then does the schedule change.
function nextInSet() {
  if (skillsView.screen === "misses") {
    if (skillsView.index + 1 < skillsView.misses.length) skillsView.index += 1;
    else skillsView = { ...skillsView, screen: "result" };
    return showScreen();
  }
  const track = skillsTracks[mode];
  const set = track.set;
  if (skillsView.screen !== "set" || !set || !set.actions[set.index]) return;
  guessing = false;
  if (set.index + 1 < set.seeds.length) {
    set.index += 1;
  } else {
    const format = formats[mode];
    const spots = skillSpots(mode);
    const score = scoreSet(format, mode, spots, set.actions, set.guesses);
    const misses = spots.map((spot, index) => ({ spot, action: set.actions[index] }))
      .filter(({ spot, action }) => grade(format, spot, action).loss > 0);
    skillsTracks[mode] = finishSet(track, set.kind, score, today());
    skillsView = { screen: "result", kind: set.kind, score, misses, index: 0 };
  }
  persist();
  showScreen();
}

function startSet(kind) {
  const track = skillsTracks[mode];
  if (source !== "skills" || track.set) return;
  const ids = Object.keys(skillNames[mode]);
  const chosen = kind === "check" ? ids : dueSkills(ids, track.skills, today()).slice(0, reviewSkillLimit);
  if (!chosen.length) return;
  const [salt] = crypto.getRandomValues(new Uint32Array(1));
  const seeds = dealSkillSeeds(mode, kind, chosen, salt);
  guessing = false;
  if (seeds) {
    track.set = { kind, seeds, actions: [], guesses: [], index: 0 };
    skillsView = { screen: "set" };
    persist();
  } else {
    skillsView = { screen: "failed", kind };
  }
  showScreen();
}

// The spot "Explore this spot" may open in the skills check: never one from a check still being taken.
function exploreSkillSpot() {
  if (skillsView.screen === "misses") return skillsView.misses[skillsView.index].spot;
  const set = skillsTracks[mode].set;
  if (skillsView.screen !== "set" || set?.kind !== "review" || !set.actions[set.index]) return null;
  return skillSpots(mode)[set.index];
}

function choose(action) {
  if (source === "skills") return chooseInSet(action);
  const format = formats[mode];
  const session = activeSession();
  if (!session) return;
  const { round, spots } = currentRound(format, session);
  if (round.actions[round.index] || round.index >= spots.length) return;
  round.actions.push(action);
  if (action === "call") {
    Motion.chip(byId("call"), byId("final-pot"));
    Motion.pop(byId("final-pot"));
  }
  persist();
  render();
  byId("verdict").focus();
  Motion.enter(byId("feedback"));
}

// Renders, moves focus to the screen's heading and gives the panel a short reveal.
function showScreen() {
  byId(render()).focus();
  Motion.enter(["summary", "skills-home", "skills-result"].map(byId).find((panel) => !panel.hidden) ?? byId("table-panel"));
}

for (const button of modeButtons) {
  button.addEventListener("click", () => {
    if (mode === button.dataset.mode) return;
    mode = button.dataset.mode;
    skillsView = { screen: "home" };
    if (source !== "skills") saveProgress(false);
    showScreen();
  });
}
for (const button of sourceButtons) {
  button.addEventListener("click", () => {
    if (source === button.dataset.source) return;
    source = button.dataset.source;
    skillsView = { screen: "home" };
    showScreen();
    saveFresh(); // writes nothing while the skills check is on screen
  });
}
function dealAgain() {
  freshSessions[mode] = null;
  dealFailed[mode] = false;
  freshWarnings[mode] = null;
  showScreen();
}
byId("redeal").addEventListener("click", () => (source === "skills" ? startSet(skillsView.kind) : dealAgain()));
byId("skills-take").addEventListener("click", () => startSet("check"));
byId("skills-review").addEventListener("click", () => startSet("review"));
byId("skills-resume").addEventListener("click", () => {
  if (!skillsTracks[mode].set) return;
  guessing = false;
  skillsView = { screen: "set" };
  showScreen();
});
byId("guess").addEventListener("click", () => {
  guessing = !guessing;
  byId("guess").setAttribute("aria-pressed", String(guessing));
});
byId("saved-next").addEventListener("click", nextInSet);
byId("see-missed").addEventListener("click", () => {
  if (skillsView.screen !== "result" || !skillsView.misses.length) return;
  skillsView = { ...skillsView, screen: "misses", index: 0 };
  showScreen();
});
byId("result-done").addEventListener("click", () => {
  skillsView = { screen: "home" };
  showScreen();
});
byId("call").addEventListener("click", () => choose("call"));
byId("fold").addEventListener("click", () => choose("fold"));
byId("next").addEventListener("click", () => {
  if (source === "skills") return nextInSet();
  const session = activeSession();
  if (!session) return;
  const { round } = currentRound(formats[mode], session);
  if (!round.actions[round.index]) return;
  round.index += 1;
  persist();
  showScreen();
});
byId("start-review").addEventListener("click", () => {
  const session = activeSession();
  if (!session || byId("start-review").hidden) return;
  session.review ??= newRound();
  session.reviewing = true;
  persist();
  showScreen();
});
function leaveReview() {
  const session = activeSession();
  if (!session) return;
  session.reviewing = false;
  persist();
  showScreen();
}
byId("leave-review").addEventListener("click", leaveReview);
byId("review-done").addEventListener("click", leaveReview);
byId("restart").addEventListener("click", () => {
  if (source === "skills") return;
  if (source === "fresh") return dealAgain();
  sessions[mode] = newSession();
  saveProgress();
  showScreen();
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
  hidePreflop();
  byId("toggle-lab").hidden = false; // hidden if the preflop view was open
  byId("decision-lab").hidden = false;
  Motion.enter(byId("decision-lab"));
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
  byId("toggle-preflop").hidden = false;
  Motion.enter(byId("practice-view"));
  write("toggle-lab", "Decision Lab");
  byId(labReturnFocus).focus();
});
// The answered drill on screen, or null.
function exploreDrillSpot() {
  const session = activeSession();
  if (!session) return null;
  const { round, spots } = currentRound(formats[mode], session);
  return round.actions[round.index] ? spots[round.index] ?? null : null;
}
byId("inspect-spot").addEventListener("click", () => {
  const spot = source === "skills" ? exploreSkillSpot() : exploreDrillSpot();
  if (!spot) return;
  byId("lab-format").value = mode;
  byId("lab-pot").value = spot.pot;
  byId("lab-bet").value = spot.bet;
  const ties = spot.ties ?? 0;
  byId("lab-equity").value = Number((100 * (spot.wins + ties / 2) / (spot.wins + spot.losses + ties)).toFixed(2));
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

// "Show the math" and the other details panels fade their contents in when opened.
for (const details of document.querySelectorAll("details")) {
  details.addEventListener("toggle", () => {
    if (!details.open) return;
    for (const child of details.children) if (child.tagName !== "SUMMARY") Motion.enter(child, 180);
  });
}

restoreProgress();
restoreFresh();
restoreSkills();
const initialHeading = render();
// The progress bar only slides between values after its first paint, so it never animates in from empty.
requestAnimationFrame(() => byId("progress-bar").classList.add("is-moving"));
if (initialHeading === "pack-error-title") byId(initialHeading).focus();
prepareOffline();

// ==== Preflop trainer: six-max, button against big blind ===============================
// The charts, the dealer and the grading are PokerMath.preflop; this block is the screen and its
// saved record. It reads and writes its own key only.

const preKey = "poker-study-lab-preflop-v1";
const preSize = 10;
const preSeats = ["btn", "bb"];
const preSeatNames = { btn: "Button", bb: "Big blind" };
const preSeatActions = { btn: ["fold", "raise"], bb: ["fold", "call", "raise"] };
const preLabels = {
  btn: { fold: "Fold", raise: "Raise to 2.5 bb" },
  bb: { fold: "Fold", call: "Call", raise: "3-bet to 11 bb" },
};
const preAssumptions = {
  btn: "6-max cash, 100 bb, no ante, rake not counted. Folded to you on the button: raise to 2.5 bb or fold (limping is left out).",
  bb: "6-max cash, 100 bb, no ante, rake not counted. The button raised to 2.5 bb and the small blind folded.",
};
// Each chart code: the mark in the cell and what the legend says about it.
const preMarks = {
  btn: { R: ["R", "Raise"], f: ["F", "Fold"], m: ["R/F", "Close: raise or fold. Never asked."] },
  bb: {
    T: ["3B", "3-bet"], c: ["C", "Call"], f: ["F", "Fold"],
    a: ["F/C", "Close: fold or call. Never asked."],
    b: ["C/3B", "Close: call or 3-bet. Never asked."],
    x: ["any", "Close: any of the three. Never asked."],
  },
};
const preUnreadable = "Saved preflop progress couldn’t be read. Preflop starts again.";
const preStale = "The preflop charts have changed, so unfinished rounds were dropped. Your totals are kept.";

const preState = {
  seat: "btn",
  rounds: { btn: null, bb: null },
  totals: { btn: { right: 0, answered: 0 }, bb: { right: 0, answered: 0 } },
};
// The hand on screen for each seat (10 is the summary). Not saved: a reload goes to the next unanswered one.
const prePosition = { btn: 0, bb: 0 };
const preDeals = {};
const preEquities = new Map();
const preSeatButtons = [...document.querySelectorAll("[data-preseat]")];
let preWarning = "";
let preSaved;
let preAvailable = false;
let preConflict = false;

function validPreTotal(total) {
  return Boolean(total) && Number.isSafeInteger(total.right) && Number.isSafeInteger(total.answered) &&
    total.right >= 0 && total.right <= total.answered;
}

function validPreRound(seat, round) {
  return Boolean(round) && Number.isSafeInteger(round.seed) && round.seed >= 0 &&
    Array.isArray(round.answers) && round.answers.length <= preSize &&
    round.answers.every((action) => preSeatActions[seat].includes(action));
}

function restorePre() {
  let raw;
  try {
    raw = localStorage.getItem(preKey);
    preSaved = raw;
    preAvailable = Boolean(navigator.locks);
  } catch {
    return;
  }
  if (raw === null) return;
  let saved;
  try {
    saved = JSON.parse(raw);
  } catch {
    preWarning = preUnreadable;
    return;
  }
  const keepTotal = (seat) => {
    const { right, answered } = saved.totals[seat];
    preState.totals[seat] = { right, answered };
  };
  if (Number.isSafeInteger(saved?.version) && saved.version !== PokerMath.preflop.VERSION) {
    preWarning = preStale;
    if (preSeats.includes(saved.seat)) preState.seat = saved.seat;
    for (const seat of preSeats) if (validPreTotal(saved.totals?.[seat])) keepTotal(seat);
    return;
  }
  const readable = saved?.version === PokerMath.preflop.VERSION && preSeats.includes(saved.seat) &&
    preSeats.every((seat) => validPreTotal(saved.totals?.[seat]) &&
      (saved.rounds?.[seat] === null || validPreRound(seat, saved.rounds?.[seat])));
  if (!readable) {
    preWarning = preUnreadable;
    return;
  }
  preState.seat = saved.seat;
  for (const seat of preSeats) {
    keepTotal(seat);
    const round = saved.rounds[seat];
    preState.rounds[seat] = round && { seed: round.seed, answers: [...round.answers] };
    prePosition[seat] = round ? round.answers.length : 0;
  }
}

async function savePre() {
  if (preConflict || preSaved === undefined || !navigator.locks) return;
  try {
    await navigator.locks.request(preKey, () => {
      if (preConflict || localStorage.getItem(preKey) !== preSaved) {
        preConflict = true;
        preAvailable = false;
        return;
      }
      const raw = JSON.stringify({ version: PokerMath.preflop.VERSION, ...preState });
      localStorage.setItem(preKey, raw);
      preSaved = raw;
      preAvailable = true;
    });
  } catch {
    preAvailable = false;
  }
  renderPreStatus();
}

function renderPreStatus() {
  write("pre-warning", preWarning);
  write("pre-conflict", preConflict
    ? "Preflop progress changed in another tab. This tab’s answers can’t be saved. Reload to resume saved progress."
    : "");
  write("pre-save", preAvailable ? "Progress stays in this browser." : "Progress stays in this tab until it closes or refreshes.");
}

function newPreRound(seat) {
  const [seed] = crypto.getRandomValues(new Uint32Array(1));
  preState.rounds[seat] = { seed, answers: [] };
  prePosition[seat] = 0;
}

function preHands(seat) {
  const { seed } = preState.rounds[seat];
  if (preDeals[seat]?.seed !== seed) preDeals[seat] = { seed, hands: PokerMath.preflop.deal(seat, seed) };
  return preDeals[seat].hands;
}

function preItem(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

// Nothing about the answer stays on the page between hands.
function clearPreAnswer() {
  byId("pre-feedback").hidden = true;
  for (const id of ["pre-verdict", "pre-yours", "pre-reason"]) write(id, "");
  byId("pre-math-steps").replaceChildren();
  byId("pre-chart-body").replaceChildren();
  byId("pre-math").open = false;
  byId("pre-chart").open = false;
}

function preMathLines(seat, hand) {
  const { facts, rawEquity } = PokerMath.preflop;
  if (seat === "btn") {
    return [
      "Arithmetic on the stated sizes: you risk 2.5 bb to win the 1.5 bb in the blinds.",
      "Folds alone pay for this raise only if both blinds fold more than " + percent(facts.btnFoldsNeeded) +
        " of the time (2.5 / 4). Real blinds usually fold less than that, so the hand also has to earn something after it is called.",
    ];
  }
  // A seeded simulation of 20,000 deals: run once for each hand, then remembered.
  if (!preEquities.has(hand.name)) preEquities.set(hand.name, rawEquity(hand.cards));
  const needed = percent(facts.bbBreakEven);
  return [
    "Arithmetic on the stated sizes: you call 1.5 bb to play a 5.5 bb pot, which needs " + needed +
      " if the hand went straight to showdown.",
    "Raw equity against this app's approximate button range: about " + Math.round(100 * preEquities.get(hand.name)) + "%.",
    "Almost any two cards have more than " + needed + " raw equity here, so that number alone does not justify a call. " +
      "Weak hands out of position collect less than their raw share.",
  ];
}

function renderPreChart(seat, name) {
  const { CHARTS, cellClass } = PokerMath.preflop;
  const table = preItem("table", undefined, "pre-chart-table");
  const caption = preItem("caption", preSeatNames[seat] + " chart. Your hand, " + name + ", is outlined. " +
    "Suited hands are above the diagonal, offsuit below, pairs on it. " +
    "Approximate ranges, written for study. Not solver output and not a published chart.");
  const body = preItem("tbody");
  for (let row = 0; row < 13; row += 1) {
    const line = preItem("tr");
    for (let col = 0; col < 13; col += 1) {
      const cls = cellClass(row, col);
      const letter = CHARTS[seat][row][col];
      const here = cls.name === name;
      const cell = preItem("td", undefined, "pre-" + letter + (here ? " pre-here" : ""));
      if (here) cell.setAttribute("aria-current", "true");
      cell.append(preItem("span", cls.name), preItem("span", preMarks[seat][letter][0]));
      line.append(cell);
    }
    body.append(line);
  }
  table.append(caption, body);
  const legend = preItem("ul", undefined, "pre-legend");
  for (const [letter, [mark, meaning]] of Object.entries(preMarks[seat])) {
    const entry = preItem("li");
    entry.append(preItem("span", mark, "pre-swatch pre-" + letter), preItem("span", meaning));
    legend.append(entry);
  }
  byId("pre-chart-body").replaceChildren(table, legend);
}

function renderPreAnswer(seat, hand, action) {
  const { answer, right } = PokerMath.preflop.grade(seat, hand, action);
  write("pre-verdict", right ? "Right." : "Not this one.");
  write("pre-yours", "Your answer: " + preLabels[seat][action] + ". Right answer: " + preLabels[seat][answer] + ".");
  write("pre-reason", PokerMath.preflop.reason(seat, hand.name, answer));
  byId("pre-math-steps").replaceChildren(...preMathLines(seat, hand).map((line) => preItem("li", line)));
  renderPreChart(seat, hand.name);
  byId("pre-feedback").hidden = false;
}

function renderPreSummary(seat) {
  const { answers } = preState.rounds[seat];
  const misses = preHands(seat)
    .map((hand, index) => ({ hand, action: answers[index] }))
    .filter(({ hand, action }) => !PokerMath.preflop.grade(seat, hand, action).right);
  write("pre-score", "You got " + (preSize - misses.length) + " of " + preSize + " right.");
  byId("pre-misses").replaceChildren(...misses.map(({ hand, action }) => preItem("li", hand.name + " (" +
    hand.cards.join(" ") + "): you chose " + preLabels[seat][action] + "; the answer is " + preLabels[seat][hand.answer] + ".")));
  const total = preState.totals[seat];
  write("pre-total", preSeatNames[seat] + " total: " + total.right + " of " + total.answered + " right.");
}

function renderPre() {
  const seat = preState.seat;
  if (!preState.rounds[seat]) newPreRound(seat);
  for (const button of preSeatButtons) button.setAttribute("aria-pressed", String(button.dataset.preseat === seat));
  write("pre-assumptions", preAssumptions[seat]);
  clearPreAnswer();
  const position = prePosition[seat];
  const finished = position >= preSize;
  byId("pre-exercise").hidden = finished;
  byId("pre-summary").hidden = !finished;
  if (finished) {
    renderPreSummary(seat);
  } else {
    const hand = preHands(seat)[position];
    const action = preState.rounds[seat].answers[position];
    write("pre-hand-title", "Hand " + (position + 1) + " of " + preSize);
    renderCards("pre-cards", hand.cards.join(" "));
    byId("pre-decision").hidden = Boolean(action);
    byId("pre-call").hidden = seat === "btn";
    write("pre-raise", preLabels[seat].raise);
    if (action) renderPreAnswer(seat, hand, action);
  }
  renderPreStatus();
}

function answerPre(action) {
  const seat = preState.seat;
  const round = preState.rounds[seat];
  const position = prePosition[seat];
  if (!round || position >= preSize || round.answers.length !== position) return;
  const { right } = PokerMath.preflop.grade(seat, preHands(seat)[position], action);
  round.answers.push(action);
  preState.totals[seat].answered += 1;
  if (right) preState.totals[seat].right += 1;
  preWarning = "";
  savePre();
  renderPre();
  byId("pre-verdict").focus();
  Motion.enter(byId("pre-feedback"));
}

function nextPre() {
  const seat = preState.seat;
  if (prePosition[seat] >= preSize || preState.rounds[seat].answers.length <= prePosition[seat]) return;
  prePosition[seat] += 1;
  renderPre();
  byId(prePosition[seat] >= preSize ? "pre-summary-title" : "pre-hand-title").focus();
}

// Called by showLab too, so it is a declaration: hoisted above this block.
function hidePreflop() {
  byId("preflop").hidden = true;
  byId("toggle-preflop").hidden = true;
  write("toggle-preflop", "Preflop");
}

byId("toggle-preflop").addEventListener("click", () => {
  const opening = byId("preflop").hidden;
  for (const id of ["practice-view", "practice-formats"]) byId(id).hidden = opening;
  for (const id of ["toggle-lab", "toggle-simulator"]) byId(id).hidden = opening;
  byId("preflop").hidden = !opening;
  write("toggle-preflop", opening ? "Back to drills" : "Preflop");
  if (opening) {
    byId("decision-lab").hidden = true;
    byId("simulator").hidden = true;
    renderPre();
    Motion.enter(byId("preflop"));
    byId("pre-title").focus();
  } else {
    Motion.enter(byId("practice-view"));
    byId("toggle-preflop").focus();
  }
});
for (const button of preSeatButtons) {
  button.addEventListener("click", () => {
    if (preState.seat === button.dataset.preseat) return;
    preState.seat = button.dataset.preseat;
    renderPre();
    savePre();
  });
}
for (const action of ["fold", "call", "raise"]) byId("pre-" + action).addEventListener("click", () => answerPre(action));
byId("pre-next").addEventListener("click", nextPre);
byId("pre-new").addEventListener("click", () => {
  const seat = preState.seat;
  if (prePosition[seat] < preSize) return;
  newPreRound(seat);
  renderPre();
  savePre();
  byId("pre-hand-title").focus();
});
restorePre();
// ==== end of preflop trainer ===========================================================
