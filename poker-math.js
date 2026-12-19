"use strict";

// Pure poker maths for the Lab, ported from Table Pace (Kotlin): seeded random numbers, a fast
// hand evaluator, the 169 starting-hand classes ranked by the Chen formula with their percentiles
// and tiers, the preflop chart and verdict rules the coach uses, and Monte Carlo equity against
// weighted ranges. No dependencies; runs in the browser and in Node.
// Sources: engine/Preflop.kt, engine/Equity.kt, coach/Coach.kt (Spots, verdicts),
// bots/RangeModel.kt (chart factors). Cards use the Lab format: rank then suit, e.g. "A♠", "T♥".

const PokerMath = (() => {
  const RANKS = "23456789TJQKA";
  const SUITS = "♣♦♥♠";

  // ---- random numbers ------------------------------------------------------------------

  /** mulberry32: a small seeded generator returning floats in [0, 1). */
  function rng(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state + 0x6D2B79F5) | 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** FNV-1a over the text's UTF-16 code units: a 32-bit unsigned seed. */
  function seedFrom(text) {
    let hash = 0x811c9dc5;
    const source = String(text);
    for (let index = 0; index < source.length; index += 1) {
      hash ^= source.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
  }

  // ---- cards ---------------------------------------------------------------------------

  // Card index = rank index (0 for 2 .. 12 for A) x 4 + suit index (order of SUITS).
  const CARD_NAMES = [];
  const CARD_INDEX = Object.create(null);
  for (let rank = 0; rank < 13; rank += 1) {
    for (let suit = 0; suit < 4; suit += 1) {
      const name = RANKS[rank] + SUITS[suit];
      CARD_INDEX[name] = CARD_NAMES.length;
      CARD_NAMES.push(name);
    }
  }

  function cardIndex(card) {
    if (typeof card === "number") return card;
    const index = CARD_INDEX[card];
    if (index === undefined) throw new RangeError(`Not a card: ${card}`);
    return index;
  }

  const rankValue = (index) => (index >> 2) + 2;
  const suitIndex = (index) => index & 3;

  // ---- hand evaluation -----------------------------------------------------------------

  // Bit r of a rank mask is rank index r. Tables over all 8,192 masks.
  const HIGH_BIT = new Int8Array(8192);
  const BIT_COUNT = new Int8Array(8192);
  const STRAIGHT_HIGH = new Int8Array(8192);
  HIGH_BIT[0] = -1;
  for (let mask = 1; mask < 8192; mask += 1) {
    HIGH_BIT[mask] = 31 - Math.clz32(mask);
    BIT_COUNT[mask] = BIT_COUNT[mask >> 1] + (mask & 1);
    let high = 0;
    for (let top = 12; top >= 4 && !high; top -= 1) {
      const run = 0x1F << (top - 4);
      if ((mask & run) === run) high = top + 2;
    }
    if (!high && (mask & 0x100F) === 0x100F) high = 5; // A-2-3-4-5
    STRAIGHT_HIGH[mask] = high;
  }

  /** The k highest ranks of a mask, as rank values packed four bits each. */
  function topRanks(mask, k) {
    let value = 0;
    for (let i = 0; i < k; i += 1) {
      if (mask === 0) { value <<= 4; continue; }
      const high = HIGH_BIT[mask];
      value = (value << 4) | (high + 2);
      mask &= ~(1 << high);
    }
    return value;
  }

  // Value = category << 20 | up to five rank values (2..14) of four bits each, in the order
  // Holdem.bestOf lists them, so numeric order is the Lab's order.
  function evaluateIndices(cards, count) {
    let seen1 = 0; let seen2 = 0; let seen3 = 0; let seen4 = 0;
    let suit0 = 0; let suit1 = 0; let suit2 = 0; let suit3 = 0;
    for (let i = 0; i < count; i += 1) {
      const card = cards[i];
      const bit = 1 << (card >> 2);
      if (seen1 & bit) {
        if (seen2 & bit) { if (seen3 & bit) seen4 |= bit; else seen3 |= bit; } else seen2 |= bit;
      } else seen1 |= bit;
      switch (card & 3) {
        case 0: suit0 |= bit; break;
        case 1: suit1 |= bit; break;
        case 2: suit2 |= bit; break;
        default: suit3 |= bit;
      }
    }
    let flush = 0;
    if (BIT_COUNT[suit0] >= 5) flush = suit0;
    else if (BIT_COUNT[suit1] >= 5) flush = suit1;
    else if (BIT_COUNT[suit2] >= 5) flush = suit2;
    else if (BIT_COUNT[suit3] >= 5) flush = suit3;
    // With seven cards or fewer a flush leaves no room for four of a kind or a full house.
    if (flush) {
      const high = STRAIGHT_HIGH[flush];
      return high ? (8 << 20) | (high << 16) : (5 << 20) | topRanks(flush, 5);
    }
    if (seen4) {
      const quad = HIGH_BIT[seen4];
      return (7 << 20) | ((quad + 2) << 16) | ((HIGH_BIT[seen1 & ~(1 << quad)] + 2) << 12);
    }
    if (seen3) {
      const trips = HIGH_BIT[seen3];
      const pairs = seen2 & ~(1 << trips);
      if (pairs) return (6 << 20) | ((trips + 2) << 16) | ((HIGH_BIT[pairs] + 2) << 12);
    }
    const straight = STRAIGHT_HIGH[seen1];
    if (straight) return (4 << 20) | (straight << 16);
    if (seen3) {
      const trips = HIGH_BIT[seen3];
      return (3 << 20) | ((trips + 2) << 16) | (topRanks(seen1 & ~(1 << trips), 2) << 8);
    }
    if (seen2) {
      const pair = HIGH_BIT[seen2];
      const pairBit = 1 << pair;
      const second = seen2 & ~pairBit;
      if (second) {
        const low = HIGH_BIT[second];
        const lowBit = 1 << low;
        return (2 << 20) | ((pair + 2) << 16) | ((low + 2) << 12) | ((HIGH_BIT[seen1 & ~pairBit & ~lowBit] + 2) << 8);
      }
      return (1 << 20) | ((pair + 2) << 16) | (topRanks(seen1 & ~pairBit, 3) << 4);
    }
    return topRanks(seen1, 5);
  }

  const scratch = new Int32Array(7);

  /** 5 to 7 cards (Lab strings or card indices) -> one number; higher is better, equal ties. */
  function evaluate(cards) {
    const count = cards.length;
    if (count < 5 || count > 7) throw new RangeError("evaluate needs 5 to 7 cards");
    for (let i = 0; i < count; i += 1) scratch[i] = cardIndex(cards[i]);
    return evaluateIndices(scratch, count);
  }

  /** 0 high card .. 8 straight flush, as in holdem.js. */
  function category(value) {
    return value >> 20;
  }

  // ---- starting-hand classes (Preflop.kt) ----------------------------------------------

  const classes = [];
  const CLASS_GRID = new Array(169); // [hi][lo] suited, [lo][hi] offsuit, [r][r] pair (rank indices)
  for (let hi = 14; hi >= 2; hi -= 1) {
    for (let lo = hi; lo >= 2; lo -= 1) {
      const kinds = hi === lo ? [false] : [true, false];
      for (const suited of kinds) {
        const pair = hi === lo;
        const name = RANKS[hi - 2] + RANKS[lo - 2] + (pair ? "" : suited ? "s" : "o");
        const cards = [];
        for (let s1 = 0; s1 < 4; s1 += 1) {
          for (let s2 = 0; s2 < 4; s2 += 1) {
            const take = pair ? s2 > s1 : suited ? s1 === s2 : s1 !== s2;
            if (take) cards.push([RANKS[hi - 2] + SUITS[s1], RANKS[lo - 2] + SUITS[s2]]);
          }
        }
        const cls = { index: classes.length, name, hi, lo, suited, pair, combos: pair ? 6 : suited ? 4 : 12, cards };
        classes.push(cls);
        const row = suited || pair ? hi - 2 : lo - 2;
        const column = suited || pair ? lo - 2 : hi - 2;
        CLASS_GRID[row * 13 + column] = cls;
      }
    }
  }

  /** The Chen formula score (rounded up, as Table Pace). */
  function chen(cls) {
    const points = (rank) => (rank === 14 ? 10 : rank === 13 ? 8 : rank === 12 ? 7 : rank === 11 ? 6 : rank / 2);
    let score = points(cls.hi);
    if (cls.pair) return Math.max(5, score * 2);
    if (cls.suited) score += 2;
    const gap = cls.hi - cls.lo - 1;
    score -= gap === 0 ? 0 : gap === 1 ? 1 : gap === 2 ? 2 : gap === 3 ? 4 : 5;
    if (gap <= 1 && cls.hi < 12) score += 1; // connected or one-gap below a queen
    return Math.ceil(score);
  }

  /** Best first. Ties: pairs first, then higher top card, higher second card, suited first. */
  const ranked = classes.slice().sort((a, b) => chen(b) - chen(a)
    || Number(b.pair) - Number(a.pair) || b.hi - a.hi || b.lo - a.lo || Number(b.suited) - Number(a.suited));

  const PERCENTILE = new Float64Array(169);
  {
    let cumulative = 0;
    for (const cls of ranked) { cumulative += cls.combos; PERCENTILE[cls.index] = cumulative * 100 / 1326; }
  }

  const classByName = Object.create(null);
  for (const cls of classes) classByName[cls.name] = cls;
  const asClass = (cls) => (typeof cls === "string" ? classByName[cls] : cls);

  /** Percent of all 1,326 combos at or above this class (Lab class object or name). */
  function percentile(cls) {
    return PERCENTILE[asClass(cls).index];
  }

  function classOf(c1, c2) {
    const a = cardIndex(c1);
    const b = cardIndex(c2);
    const hi = Math.max(rankValue(a), rankValue(b));
    const lo = Math.min(rankValue(a), rankValue(b));
    const suited = hi !== lo && suitIndex(a) === suitIndex(b);
    return suited || hi === lo ? CLASS_GRID[(hi - 2) * 13 + (lo - 2)] : CLASS_GRID[(lo - 2) * 13 + (hi - 2)];
  }

  /** Tier cut-offs in cumulative percent of combos. Tier 1 is the strongest. */
  const TIER_CUTS = [3, 6, 10, 15, 21, 28, 36, 46, 60, 100];

  function tierOfPercentile(p) {
    for (let i = 0; i < TIER_CUTS.length; i += 1) if (p <= TIER_CUTS[i] + 1e-9) return i + 1;
    return TIER_CUTS.length;
  }

  function tierOf(c1, c2) {
    return tierOfPercentile(PERCENTILE[classOf(c1, c2).index]);
  }

  /** The weakest tier a chart that plays the top pct% includes (Preflop.maxTierForPercent). */
  function maxTierForPercent(pct) {
    for (let i = 0; i < TIER_CUTS.length; i += 1) if (pct <= TIER_CUTS[i] + 1e-9) return i + 1;
    return TIER_CUTS.length;
  }

  /** Classes in the top pct% (a class straddling the edge is included). */
  function topClasses(pct) {
    const out = [];
    let cumulative = 0;
    for (const cls of ranked) {
      if (cumulative >= pct - 1e-9) break;
      out.push(cls);
      cumulative += cls.combos * 100 / 1326;
    }
    return out;
  }

  // ---- ranges --------------------------------------------------------------------------

  /** A uniform range over topClasses(pct), pct held to 0.5..100 as ComboRange.topPercent. */
  function rangeTop(pct) {
    const held = Math.min(100, Math.max(0.5, pct));
    return topClasses(held).flatMap((cls) => cls.cards.map((cards) => ({ cards: cards.slice(), weight: 1 })));
  }

  function allCombos() {
    return classes.flatMap((cls) => cls.cards.map((cards) => ({ cards: cards.slice(), weight: 1 })));
  }

  /**
   * BoardFilteredRange.connects: the hole cards make at least a pair using a hole card (a pocket
   * pair counts), or hold a four-card flush draw or better with a hole card.
   */
  function connects(c1, c2, board) {
    const h0 = cardIndex(c1);
    const h1 = cardIndex(c2);
    const r0 = rankValue(h0);
    const r1 = rankValue(h1);
    if (r0 === r1) return true;
    const s0 = suitIndex(h0);
    const s1 = suitIndex(h1);
    const same = s0 === s1 ? 1 : 0;
    let count0 = 1 + same;
    let count1 = 1 + same;
    for (const card of board) {
      const c = cardIndex(card);
      const r = rankValue(c);
      if (r === r0 || r === r1) return true;
      if (suitIndex(c) === s0) count0 += 1;
      if (suitIndex(c) === s1) count1 += 1;
    }
    return count0 >= 4 || count1 >= 4;
  }

  // ---- equity (Equity.kt) --------------------------------------------------------------

  const now = typeof performance !== "undefined" && typeof performance.now === "function"
    ? () => performance.now() : () => Date.now();

  /** Card indices and cumulative weights of a range; combos of weight 0 or less are never drawn. */
  function prepareRange(range) {
    const size = range.length;
    const first = new Int32Array(size);
    const second = new Int32Array(size);
    const cumulative = new Float64Array(size);
    let total = 0;
    let uniform = true;
    for (let i = 0; i < size; i += 1) {
      const combo = range[i];
      first[i] = cardIndex(combo.cards[0]);
      second[i] = cardIndex(combo.cards[1]);
      const weight = combo.weight === undefined ? 1 : Math.max(0, Number(combo.weight) || 0);
      if (weight !== 1) uniform = false;
      total += weight;
      cumulative[i] = total;
    }
    return { size, first, second, cumulative, total, uniform };
  }

  function anyTwo(random, dead, out, at) {
    let a;
    do { a = (random() * 52) | 0; } while (dead[a]);
    let b;
    do { b = (random() * 52) | 0; } while (b === a || dead[b]);
    out[at] = a; out[at + 1] = b;
  }

  function pickIndex(range, u) {
    if (range.uniform) return Math.min(range.size - 1, (u * range.size) | 0);
    const target = u * range.total;
    let low = 0;
    let high = range.size - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (range.cumulative[mid] > target) high = mid; else low = mid + 1;
    }
    return low;
  }

  /**
   * Draws a combo by weight avoiding dead cards: 200 tries, then any two unseen cards. Returns true
   * when it fell back to any two.
   */
  function sampleCombo(range, random, dead, out, at) {
    if (range.size === 0 || !(range.total > 0)) { anyTwo(random, dead, out, at); return true; }
    for (let attempt = 0; attempt < 200; attempt += 1) {
      const i = pickIndex(range, random());
      const a = range.first[i];
      const b = range.second[i];
      if (!dead[a] && !dead[b]) { out[at] = a; out[at + 1] = b; return false; }
    }
    anyTwo(random, dead, out, at);
    return true;
  }

  /**
   * Monte Carlo equity of hero's two cards on a board of 0 to 5 cards against opponents, each a
   * range [{cards: [c1, c2], weight}]. A tie at the top with k opponents scores 1 / (k + 1).
   * options: trials (3000), rng (Math.random), timeLimitMs (clock checked every 100 trials).
   */
  function equity(hero, board, opponents, options = {}) {
    if (!hero || hero.length !== 2 || !board || board.length > 5 || !opponents || opponents.length === 0) {
      throw new RangeError("equity needs two hero cards, at most five board cards and at least one opponent");
    }
    const trials = options.trials === undefined ? 3000 : options.trials;
    const random = options.rng || Math.random;
    const limit = options.timeLimitMs;
    const h0 = cardIndex(hero[0]);
    const h1 = cardIndex(hero[1]);
    const dead = new Uint8Array(52);
    dead[h0] = 1; dead[h1] = 1;
    const seven = new Int32Array(7);
    const known = board.length;
    for (let i = 0; i < known; i += 1) { seven[2 + i] = cardIndex(board[i]); dead[seven[2 + i]] = 1; }
    const ranges = opponents.map(prepareRange);
    const players = ranges.length;
    const held = new Int32Array(players * 2);
    const added = new Int32Array(players * 2 + 5);
    const start = limit === undefined || limit === null ? 0 : now();
    let share = 0;
    let wins = 0;
    let ties = 0;
    let done = 0;
    for (let trial = 0; trial < trials; trial += 1) {
      if (limit !== undefined && limit !== null && trial > 0 && trial % 100 === 0 && now() - start >= limit) break;
      let marked = 0;
      for (let k = 0; k < players; k += 1) {
        sampleCombo(ranges[k], random, dead, held, k * 2);
        const a = held[k * 2];
        const b = held[k * 2 + 1];
        dead[a] = 1; dead[b] = 1;
        added[marked++] = a; added[marked++] = b;
      }
      for (let i = 2 + known; i < 7; i += 1) {
        let c;
        do { c = (random() * 52) | 0; } while (dead[c]);
        seven[i] = c;
        dead[c] = 1;
        added[marked++] = c;
      }
      seven[0] = h0; seven[1] = h1;
      const mine = evaluateIndices(seven, 7);
      let best = -1;
      let bestCount = 0;
      for (let k = 0; k < players; k += 1) {
        seven[0] = held[k * 2]; seven[1] = held[k * 2 + 1];
        const value = evaluateIndices(seven, 7);
        if (value > best) { best = value; bestCount = 1; } else if (value === best) bestCount += 1;
      }
      if (mine > best) { share += 1; wins += 1; } else if (mine === best) { share += 1 / (bestCount + 1); ties += 1; }
      for (let i = 0; i < marked; i += 1) dead[added[i]] = 0;
      done += 1;
    }
    return { equity: share / done, win: wins / done, tie: ties / done, trials: done };
  }

  /** Share of random run-outs of the board for which predicate(value of hero's seven cards) holds. */
  function runoutProbability(hero, board, trials, random = Math.random, predicate = () => false) {
    const dead = new Uint8Array(52);
    const seven = new Int32Array(7);
    seven[0] = cardIndex(hero[0]); seven[1] = cardIndex(hero[1]);
    dead[seven[0]] = 1; dead[seven[1]] = 1;
    for (let i = 0; i < board.length; i += 1) { seven[2 + i] = cardIndex(board[i]); dead[seven[2 + i]] = 1; }
    const first = 2 + board.length;
    let count = 0;
    for (let trial = 0; trial < trials; trial += 1) {
      for (let i = first; i < 7; i += 1) {
        let c;
        do { c = (random() * 52) | 0; } while (dead[c]);
        seven[i] = c;
        dead[c] = 1;
      }
      if (predicate(evaluateIndices(seven, 7))) count += 1;
      for (let i = first; i < 7; i += 1) dead[seven[i]] = 0;
    }
    return count / trials;
  }

  // ---- decision equity: shared samples (Table Pace parity) -----------------------------
  //
  // One seeded set of samples (the other seats' cards plus the run-out) per decision; any hero combo
  // is scored against it, skipping the samples that use one of its cards. A live decision and the
  // coach's table therefore give the same number for the same combo. A heads-up river is enumerated.

  const DECISION_TRIALS = 800;
  const SETS_KEPT = 64;
  const sampleSets = new Map();

  // Combo id of two card indices a < b: b(b-1)/2 + a, 0..1325.
  const comboId = (a, b) => (a < b ? (b * (b - 1)) / 2 + a : (a * (a - 1)) / 2 + b);
  const COMBO_LOW = new Int32Array(1326);
  const COMBO_HIGH = new Int32Array(1326);
  for (let b = 1; b < 52; b += 1) {
    for (let a = 0; a < b; a += 1) { COMBO_LOW[comboId(a, b)] = a; COMBO_HIGH[comboId(a, b)] = b; }
  }

  const comboWeight = (range, i) => range.cumulative[i] - (i ? range.cumulative[i - 1] : 0);

  function hashRanges(ranges) {
    let hash = 0x811c9dc5;
    const mix = (value) => { hash = Math.imul(hash ^ value, 0x01000193); };
    for (const range of ranges) {
      mix(range.size);
      for (let i = 0; i < range.size; i += 1) {
        mix(range.first[i]);
        mix(range.second[i]);
        mix((comboWeight(range, i) * 1e6) | 0);
      }
    }
    return hash >>> 0;
  }

  /**
   * trials samples: each range's cards in seat order, then the run-out. No seat is ever left out
   * (see sampleCombo). blocked cards are never dealt. low/high are the dealt cards as a 52-bit mask.
   */
  function drawSamples(seed, board, ranges, trials, blocked = []) {
    const random = rng(seed);
    const players = ranges.length;
    const held = new Int32Array(trials * players * 2);
    const run = new Int32Array(trials * 5);
    const best = new Int32Array(trials);
    const tied = new Int32Array(trials);
    const low = new Int32Array(trials);
    const high = new Int32Array(trials);
    const dead = new Uint8Array(52);
    const seven = new Int32Array(7);
    let fallbacks = 0;
    for (let s = 0; s < trials; s += 1) {
      dead.fill(0);
      for (const card of board) dead[card] = 1;
      for (const card of blocked) dead[card] = 1;
      const mark = (card) => {
        dead[card] = 1;
        if (card < 32) low[s] |= 1 << card; else high[s] |= 1 << (card - 32);
      };
      for (let k = 0; k < players; k += 1) {
        const at = (s * players + k) * 2;
        if (sampleCombo(ranges[k], random, dead, held, at)) fallbacks += 1;
        mark(held[at]);
        mark(held[at + 1]);
      }
      for (let i = 0; i < 5; i += 1) {
        let card = board[i];
        if (i >= board.length) {
          do { card = (random() * 52) | 0; } while (dead[card]);
          mark(card);
        }
        run[s * 5 + i] = card;
        seven[2 + i] = card;
      }
      let top = -1;
      let count = 0;
      for (let k = 0; k < players; k += 1) {
        const at = (s * players + k) * 2;
        seven[0] = held[at];
        seven[1] = held[at + 1];
        const value = evaluateIndices(seven, 7);
        if (value > top) { top = value; count = 1; } else if (value === top) count += 1;
      }
      best[s] = top;
      tied[s] = count;
    }
    return { trials, held, run, best, tied, low, high, fallbacks, dealt: board.length };
  }

  /**
   * Shares and sample counts of the combos in ids against drawn samples. Loops over samples outside:
   * unless the two cards complete a flush with the run-out, a value depends only on their ranks, so it
   * is evaluated once per rank pair and sample.
   */
  function scoreSamples(drawn, ids, equities, counts) {
    const size = ids.length;
    const first = new Int32Array(size);
    const second = new Int32Array(size);
    const low = new Int32Array(size);
    const high = new Int32Array(size);
    const ranks = new Int32Array(size);
    for (let i = 0; i < size; i += 1) {
      const a = COMBO_LOW[ids[i]];
      const b = COMBO_HIGH[ids[i]];
      first[i] = a;
      second[i] = b;
      if (a < 32) low[i] |= 1 << a; else high[i] |= 1 << (a - 32);
      if (b < 32) low[i] |= 1 << b; else high[i] |= 1 << (b - 32);
      ranks[i] = (a >> 2) * 13 + (b >> 2);
    }
    const share = new Float64Array(size);
    const hits = new Int32Array(size);
    // With four or five board cards dealt, a run-out is known by its river card (or is the only one),
    // so a value is kept and reused by every sample with that river. With fewer, run-outs rarely repeat.
    const late = drawn.dealt >= 4;
    const known = new Int32Array(late ? 52 * 169 : 169);
    const knownAt = new Int32Array(known.length);
    const flushed = late ? new Int32Array((drawn.dealt === 5 ? 1 : 52) * size) : null; // 0: not yet worked out
    const seven = new Int32Array(7);
    const suits = new Int32Array(4);
    for (let s = 0; s < drawn.trials; s += 1) {
      suits.fill(0);
      let flush = -1;
      for (let i = 0; i < 5; i += 1) {
        const card = drawn.run[s * 5 + i];
        seven[2 + i] = card;
        suits[card & 3] += 1;
        if (suits[card & 3] === 3) flush = card & 3;
      }
      // Cards of that suit a hand needs to make the flush; with no such suit, never reached.
      const needed = flush < 0 ? 3 : 5 - suits[flush];
      const usedLow = drawn.low[s];
      const usedHigh = drawn.high[s];
      const top = drawn.best[s];
      const split = 1 / (drawn.tied[s] + 1);
      const river = drawn.dealt === 4 ? drawn.run[s * 5 + 4] : 0;
      const row = late ? river * 169 : 0;
      const mark = late ? 1 : s + 1;
      for (let i = 0; i < size; i += 1) {
        if ((usedLow & low[i]) | (usedHigh & high[i])) continue;
        const a = first[i];
        const b = second[i];
        let value;
        if (((a & 3) === flush) + ((b & 3) === flush) >= needed) {
          value = late ? flushed[river * size + i] : 0;
          if (value === 0) {
            seven[0] = a;
            seven[1] = b;
            value = evaluateIndices(seven, 7);
            if (late) flushed[river * size + i] = value;
          }
        } else {
          const pair = row + ranks[i];
          if (knownAt[pair] !== mark) {
            seven[0] = a;
            seven[1] = b;
            known[pair] = evaluateIndices(seven, 7);
            knownAt[pair] = mark;
          }
          value = known[pair];
        }
        if (value > top) share[i] += 1; else if (value === top) share[i] += split;
        hits[i] += 1;
      }
    }
    for (let i = 0; i < size; i += 1) {
      equities[ids[i]] = hits[i] ? share[i] / hits[i] : 0;
      counts[ids[i]] = hits[i];
    }
  }

  /** Heads-up river: every opposing combo by weight; if the hero blocks them all, any two unseen. */
  function scoreRiver(set, ids) {
    const range = set.ranges[0];
    const seven = new Int32Array(7);
    for (let i = 0; i < 5; i += 1) seven[2 + i] = set.board[i];
    const valueOf = (a, b) => { seven[0] = a; seven[1] = b; return evaluateIndices(seven, 7); };
    const onBoard = new Uint8Array(52);
    for (const card of set.board) onBoard[card] = 1;
    if (!set.foes) {
      set.foes = [];
      for (let i = 0; i < range.size; i += 1) {
        const a = range.first[i];
        const b = range.second[i];
        const weight = comboWeight(range, i);
        if (weight > 0 && !onBoard[a] && !onBoard[b]) set.foes.push({ a, b, weight, value: valueOf(a, b) });
      }
    }
    let anyTwoHands = null;
    for (const id of ids) {
      const x = COMBO_LOW[id];
      const y = COMBO_HIGH[id];
      const mine = valueOf(x, y);
      let share = 0;
      let total = 0;
      let n = 0;
      const meet = ({ a, b, weight, value }) => {
        if (a === x || a === y || b === x || b === y) return;
        total += weight;
        n += 1;
        if (mine > value) share += weight; else if (mine === value) share += weight / 2;
      };
      set.foes.forEach(meet);
      if (n === 0) {
        if (!anyTwoHands) {
          anyTwoHands = [];
          for (let j = 0; j < 1326; j += 1) {
            const a = COMBO_LOW[j];
            const b = COMBO_HIGH[j];
            if (!onBoard[a] && !onBoard[b]) anyTwoHands.push({ a, b, weight: 1, value: valueOf(a, b) });
          }
        }
        anyTwoHands.forEach(meet);
      }
      set.equities[id] = share / total;
      set.counts[id] = n;
    }
  }

  /** Fills the set's rows for any of ids not yet scored. */
  function scoreMissing(set, ids) {
    const missing = ids.filter((id) => !set.have[id]);
    if (missing.length === 0) return;
    if (set.exact) scoreRiver(set, missing);
    else {
      scoreSamples(set, missing, set.equities, set.counts);
      // A combo that clashes with nearly every sample gets samples of its own, dealt around it.
      const floor = Math.max(1, set.trials >> 4);
      for (const id of missing) {
        if (set.counts[id] >= floor) continue;
        const own = drawSamples(seedFrom(`${set.name}#${id}`), set.board, set.ranges, set.trials,
          [COMBO_LOW[id], COMBO_HIGH[id]]);
        scoreSamples(own, [id], set.equities, set.counts);
      }
    }
    for (const id of missing) set.have[id] = 1;
  }

  /**
   * The samples for one decision. key (text or number) seeds them: pass everything that identifies
   * the decision. board: 0 to 5 cards. ranges: one [{cards, weight}] per other live seat, in a fixed
   * order (weight defaults to 1; 0 is never dealt). The last 64 sets are kept with their scores.
   */
  function decisionSamples(key, board, ranges, trials = DECISION_TRIALS) {
    if (!board || board.length > 5 || !ranges || ranges.length === 0 || !(Number.isInteger(trials) && trials > 0)) {
      throw new RangeError("decisionSamples needs a board of at most five cards, a range and a trial count");
    }
    const cards = board.map(cardIndex);
    const prepared = ranges.map(prepareRange);
    const name = `${key}|${cards.join(",")}|${trials}|${hashRanges(prepared)}`;
    let set = sampleSets.get(name);
    if (set) sampleSets.delete(name);
    else {
      const exact = cards.length === 5 && prepared.length === 1;
      set = {
        name, board: cards, ranges: prepared, exact, fallbacks: 0,
        ...(exact ? { trials } : drawSamples(seedFrom(key), cards, prepared, trials)),
        equities: new Float64Array(1326), counts: new Int32Array(1326), have: new Uint8Array(1326),
      };
      if (sampleSets.size >= SETS_KEPT) sampleSets.delete(sampleSets.keys().next().value);
    }
    sampleSets.set(name, set);
    return set;
  }

  /** The combo id of two cards, or -1 when they repeat or are on the board. */
  function liveId(set, cards) {
    const a = cardIndex(cards[0]);
    const b = cardIndex(cards[1]);
    return a === b || set.board.includes(a) || set.board.includes(b) ? -1 : comboId(a, b);
  }

  /** {equity, n, exact} of one hand: n is the samples (or, exact, the opposing combos) counted. */
  function equityAgainst(set, cards) {
    const id = liveId(set, cards);
    if (id < 0) throw new RangeError("equityAgainst needs two different cards that are not on the board");
    scoreMissing(set, [id]);
    return { equity: set.equities[id], n: set.counts[id], exact: set.exact };
  }

  /**
   * equityAgainst for every combo of a range, aligned with it: null where the weight is 0 or a card
   * is on the board, otherwise {equity, n, exact}.
   */
  function equityTable(set, range) {
    const ids = range.map((entry) => (entry.weight === undefined || entry.weight > 0 ? liveId(set, entry.cards) : -1));
    scoreMissing(set, [...new Set(ids.filter((id) => id >= 0))]);
    return ids.map((id) => (id < 0 ? null : { equity: set.equities[id], n: set.counts[id], exact: set.exact }));
  }

  function clearDecisionCache() {
    sampleSets.clear();
  }

  // ---- preflop chart (RangeModel.kt, Coach.kt Spots) -----------------------------------

  const OPEN_PCT = 26;
  const CONTINUE_PCT = 17;
  const RERAISED_PCT = 4;
  const SHORT_BB = 12; // Spots.SHORT_BB = RangeModel.PUSH_BB
  const FULL_TABLE = 6;
  const LAST_GROUP_FROM = 80;

  /** Opening share by seats still to act behind (to the big blind). */
  function openFactor(behind) {
    return behind === 0 ? 1 : behind === 1 ? 1.25 : behind === 2 ? 1 : behind === 3 ? 0.8 : behind === 4 ? 0.65 : 0.55;
  }

  function shortFactor(players) {
    return players <= 2 ? 1.9 : players === 3 ? 1.3 : players === 4 ? 1.1 : 1;
  }

  function pushShort(players) {
    return players <= 2 ? 1.3 : players === 3 ? 1.1 : 1;
  }

  function callShort(players) {
    return players <= 2 ? 2.4 : players === 3 ? 1.3 : players === 4 ? 1.1 : 1;
  }

  /** All-in-or-fold share for behind seats to act at effBB big blinds. */
  function pushPct(behind, effBB, scale = 1, players = FULL_TABLE) {
    const base = behind === 0 ? 70 : behind === 1 ? 55 : behind === 2 ? 40 : behind === 3 ? 30 : behind === 4 ? 24 : 20;
    return base * Math.sqrt(10 / Math.max(1, effBB)) * scale * pushShort(players);
  }

  /** Facing one raise of raiseBB big blinds: tighter against a bigger raise, at most x1.2. */
  function raiseTight(raiseBB) {
    return Math.min(1.2, Math.pow(3 / raiseBB, 0.7));
  }

  /** The blinds call raises wider. seatKind: "bb", "sb" or "other"; players dealt in. */
  function callPrice(seatKind, players) {
    return (seatKind === "bb" ? 1.5 : seatKind === "sb" ? 1.1 : 1) * callShort(players);
  }

  /** Spots.openingPct: nobody has raised; limpers came in for the blind. */
  function openingPct(effBB, behind, players, limpers, bigBlind) {
    if (effBB <= SHORT_BB) return pushPct(behind, effBB, 1, players) * (limpers > 0 ? 0.75 : 1);
    const open = Math.min(95, OPEN_PCT * openFactor(behind) * shortFactor(players));
    return open * (limpers > 0 || bigBlind ? 1.1 : 1);
  }

  /**
   * Spots.chartPercent: the top percent of hands the chart plays here. raises and limpers count
   * preflop raises and calls so far; raiseBB is the largest preflop bet total in big blinds.
   */
  function chartPercent({ raises = 0, limpers = 0, effBB, behind, players = FULL_TABLE, heroIsBB, seatKind = "other", raiseBB } = {}) {
    const bigBlind = heroIsBB === undefined ? seatKind === "bb" : Boolean(heroIsBB);
    let pct;
    if (raises === 0) {
      pct = openingPct(effBB, behind, players, limpers, bigBlind);
    } else {
      const tight = raiseTight(raiseBB);
      const price = callPrice(seatKind, players);
      pct = raises === 1 ? CONTINUE_PCT * tight * price : RERAISED_PCT * price;
    }
    return Math.min(100, Math.max(3, pct));
  }

  /** The weakest tier the chart plays; the last tier (60-100%) counts only from 80%. */
  function maxTierFor(pct) {
    const tier = maxTierForPercent(pct);
    return tier === TIER_CUTS.length && pct < LAST_GROUP_FROM ? tier - 1 : tier;
  }

  /** The smaller of the hero's chips and the biggest other stack still in, in big blinds. */
  function effectiveBB(mine, others, bigBlind) {
    let other = 0;
    for (const chips of others) other = Math.max(other, chips);
    return Math.min(mine, other) / bigBlind;
  }

  // ---- verdicts (Coach.kt companion) ---------------------------------------------------

  const MARGIN = 0.05;
  const EPS = 1e-9;

  /** Played more than one tier outside the chart: risky. Folded a hand inside it: too cautious. */
  function preflopVerdict(played, tier, maxTier) {
    if (played && tier > maxTier + 1) return { verdict: "risky", close: false };
    if (played) return { verdict: "good", close: tier === maxTier + 1 };
    if (tier <= maxTier) return { verdict: "tooCautious", close: false };
    return { verdict: "good", close: tier === maxTier + 1 };
  }

  /** More than 5 points short and calling: risky. More than 5 points over and folding: too cautious. */
  function facingVerdict(called, eq, needed) {
    const gap = eq - needed;
    const close = Math.abs(gap) <= MARGIN + EPS;
    if (called && gap < -MARGIN - EPS) return { verdict: "risky", close: false };
    if (!called && gap > MARGIN + EPS) return { verdict: "tooCautious", close: false };
    return { verdict: "good", close };
  }

  /** Fold chance times the pot, plus otherwise the equity share of the bigger pot minus what was risked. */
  function bettingEv(fold, pot, eq, bigger, risked) {
    return fold * pot + (1 - fold) * (eq * bigger - risked);
  }

  function bettingVerdict(ev, pot) {
    if (ev >= 0) return { verdict: "good", close: false };
    if (ev >= -0.1 * pot - EPS) return { verdict: "good", close: true };
    return { verdict: "risky", close: false };
  }

  // ---- river call maths (the drills and the lab) -----------------------------------------

  /** A tie returns half the final pot. With ties 0 this is the plain win/loss sum. */
  function cashMath({ pot, bet, wins, losses, ties = 0 }) {
    const combos = wins + losses + ties;
    const finalPot = pot + 2 * bet;
    return {
      threshold: bet / finalPot,
      equity: (wins + ties / 2) / combos,
      delta: ((2 * wins + ties) * finalPot - 2 * bet * combos) / (2 * combos),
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

  // ---- drill generator -------------------------------------------------------------------

  /** A generated spot is kept only when its answer is this clear. */
  const CLEAR_LIMITS = { margin: 0.03, minEquity: 0.10, maxEquity: 0.90 };
  /** A quarter-pot fold is the hardest draw; 200 attempts left it empty in over 0.5% of cash seeds. */
  const MAX_ATTEMPTS = 400;
  /** Bump whenever the same seed would give a different spot. */
  const GENERATOR_VERSION = 1;

  const POTS = [12, 24, 36];
  // [numerator, denominator] of the pot: every bet is a whole number for every pot above.
  const BET_SIZES = [
    [1, 4, "a quarter-pot bet"], [1, 3, "a third-pot bet"], [1, 2, "a half-pot bet"],
    [3, 4, "a three-quarter-pot bet"], [1, 1, "a pot-sized bet"], [3, 2, "a 150% pot bet"],
    [2, 1, "a double-pot bet"],
  ];
  const VALUE_SETS = { two: "two pair or better", top: "top pair or better", trips: "trips or better" };
  const BLUFF_SETS = {
    flush: "missed flush draws", straight: "missed straight draws", draws: "missed flush and straight draws",
  };
  // Every pairing but two: flush draws alone are too few beside "top pair" or "two pair" value, so
  // those ranges could almost only ever say fold.
  const TEMPLATES = Object.entries(VALUE_SETS).flatMap(([value, valueText]) =>
    Object.entries(BLUFF_SETS).map(([bluff, bluffText]) =>
      ({ id: `${value}-${bluff}`, label: `Value: ${valueText}. Bluffs: ${bluffText}.` })))
    .filter(({ id }) => id !== "two-flush" && id !== "top-flush");

  /**
   * The label for a template on one board. On a paired board "two pair" and "top pair" both mean
   * overpairs, hands pairing the highest unpaired board card, and trips or better (a small pocket
   * pair or a low card paired is left out), so the label says that instead.
   */
  function templateLabel(templateId, board) {
    const template = TEMPLATES.find(({ id }) => id === templateId);
    const [valueSet, bluffSet] = templateId.split("-");
    const counts = new Array(13).fill(0);
    for (const card of indicesOf(board)) counts[card >> 2] += 1;
    if (valueSet === "trips" || !counts.includes(2)) return template.label;
    const rank = RANKS[counts.lastIndexOf(1)].replace("T", "10");
    return `Value: overpairs, hands that pair the ${rank}, and trips or better. Bluffs: ${BLUFF_SETS[bluffSet]}.`;
  }
  // Five-rank windows as rank masks, the ace-low one first.
  const WINDOWS = [0x100f, ...Array.from({ length: 9 }, (_, low) => 0x1f << low)];

  const indicesOf = (cards) => (typeof cards === "string" ? cards.split(" ") : cards).map(cardIndex);
  const nameOf = (indices) => indices.map((index) => CARD_NAMES[index]).join(" ");

  /** The unseen two-card combos in a template's value set and bluff set, as card-index pairs. */
  function rangeParts(board, hand, templateId) {
    if (!TEMPLATES.some(({ id }) => id === templateId)) throw new RangeError(`Not a template: ${templateId}`);
    const [valueSet, bluffSet] = templateId.split("-");
    const boardCategory = category(evaluateIndices(board, 5));
    const rankCounts = new Array(13).fill(0);
    const suitCounts = [0, 0, 0, 0];
    const turnSuitCounts = [0, 0, 0, 0];
    let boardMask = 0;
    let turnMask = 0; // ranks on the flop and turn, before the river
    board.forEach((card, position) => {
      rankCounts[card >> 2] += 1;
      suitCounts[card & 3] += 1;
      boardMask |= 1 << (card >> 2);
      if (position < 4) {
        turnSuitCounts[card & 3] += 1;
        turnMask |= 1 << (card >> 2);
      }
    });
    const highest = HIGH_BIT[boardMask];
    const topFree = rankCounts.lastIndexOf(1);
    const missedFlushSuit = suitCounts.map((count, suit) => count === 2 && turnSuitCounts[suit] === 2);
    const dead = new Set([...board, ...hand]);
    const unseen = [];
    for (let card = 0; card < 52; card += 1) if (!dead.has(card)) unseen.push(card);

    const value = [];
    const bluff = [];
    const seven = [...board, 0, 0];
    for (let a = 0; a < unseen.length - 1; a += 1) {
      for (let b = a + 1; b < unseen.length; b += 1) {
        const first = unseen[a];
        const second = unseen[b];
        seven[5] = first;
        seven[6] = second;
        const made = category(evaluateIndices(seven, 7));
        const r0 = first >> 2;
        const r1 = second >> 2;
        const pocket = r0 === r1;
        const overpairOrTop = pocket ? r0 > highest : r0 === topFree || r1 === topFree;
        const trips = made >= 3 && made > boardCategory;
        const two = trips || (made === 2 && (boardCategory === 0 || overpairOrTop));
        const inValue = valueSet === "trips" ? trips : valueSet === "two" ? two : two || overpairOrTop;
        if (inValue) {
          value.push([first, second]);
          continue;
        }
        const holeMask = (1 << r0) | (1 << r1);
        if (made !== boardCategory || pocket || (boardMask & holeMask)) continue;
        const flushDraw = (first & 3) === (second & 3) && missedFlushSuit[first & 3];
        const straightDraw = () => WINDOWS.some((window) =>
          (window & holeMask & ~turnMask) !== 0 && BIT_COUNT[window & (turnMask | holeMask)] >= 4);
        if ((bluffSet !== "straight" && flushDraw) || (bluffSet !== "flush" && straightDraw())) {
          bluff.push([first, second]);
        }
      }
    }
    return { value, bluff };
  }

  /** Every unseen combo in the template's range, as pairs of card strings. */
  function rangeFor(board, hand, templateId) {
    const { value, bluff } = rangeParts(indicesOf(board), indicesOf(hand), templateId);
    return value.concat(bluff).map((combo) => combo.map((index) => CARD_NAMES[index]));
  }

  /** Exact river result of the hand against each combo. */
  function scoreRange(board, hand, combos) {
    const cards = indicesOf(board);
    const hero = evaluate([...cards, ...indicesOf(hand)]);
    const seven = [...cards, 0, 0];
    const score = { wins: 0, losses: 0, ties: 0 };
    for (const [first, second] of combos) {
      seven[5] = cardIndex(first);
      seven[6] = cardIndex(second);
      const villain = evaluateIndices(seven, 7);
      if (hero > villain) score.wins += 1;
      else if (hero < villain) score.losses += 1;
      else score.ties += 1;
    }
    return score;
  }

  const mathFor = (spot, format) => (format === "tournament" ? tournamentMath(spot) : cashMath(spot));

  /** "call" or "fold" when the spot is inside the clear limits, otherwise null. */
  function clearAnswer(spot, format) {
    // A chopped pot has its own payout value, which one equity number cannot express.
    if (format === "tournament" && spot.ties !== 0) return null;
    const { equity, threshold } = mathFor(spot, format);
    if (equity < CLEAR_LIMITS.minEquity || equity > CLEAR_LIMITS.maxEquity ||
        !(Math.abs(equity - threshold) >= CLEAR_LIMITS.margin)) return null;
    return equity > threshold ? "call" : "fold";
  }

  /** Practice seeds have the top bit clear and assessment seeds have it set, so they never meet. */
  function spotSeed(stream, format, salt, n) {
    if (stream !== "practice" && stream !== "assessment") throw new RangeError(`Not a stream: ${stream}`);
    const low = seedFrom([stream, format, salt, n].join("|")) >>> 1;
    return stream === "assessment" ? (low | 0x80000000) >>> 0 : low;
  }

  /** The same format and seed always give the same spot; null if no attempt was clear enough. */
  function generateSpot(format, seed) {
    if (format !== "cash" && format !== "tournament") throw new RangeError(`Not a format: ${format}`);
    const random = rng(seed);
    const below = (n) => Math.floor(random() * n);
    // Drawn before any cards, so neither the bet size nor the answer can be read from the other.
    const pot = POTS[below(POTS.length)];
    const [numerator, denominator, sizeText] = BET_SIZES[below(BET_SIZES.length)];
    const bet = (pot * numerator) / denominator;
    const wanted = below(2) === 0 ? "call" : "fold";

    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const deck = Array.from({ length: 52 }, (_, card) => card);
      for (let i = 0; i < 7; i += 1) {
        const j = i + below(52 - i);
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      const board = deck.slice(0, 5);
      if (category(evaluateIndices(board, 5)) > 1) continue;
      const template = TEMPLATES[below(TEMPLATES.length)].id;
      const hand = deck.slice(5, 7);
      const stacks = format === "tournament" ? {
        hero: random() < 0.25 ? bet : bet + 1 + below(40),
        villain: random() < 0.15 ? 0 : 1 + below(50),
        third: 1 + below(40),
      } : {};

      const { value, bluff } = rangeParts(board, hand, template);
      if (!value.length || !bluff.length) continue;
      // The hero must be a bluff-catcher: beats 90% of the bluffs and at most 25% of the value.
      const againstBluffs = scoreRange(board, hand, bluff);
      if (againstBluffs.wins * 10 < bluff.length * 9) continue;
      const againstValue = scoreRange(board, hand, value);
      if (againstValue.wins * 4 > value.length) continue;

      const spot = {
        title: "Facing " + sizeText,
        board: nameOf(board),
        hand: nameOf(hand),
        pot,
        bet,
        wins: againstBluffs.wins + againstValue.wins,
        losses: againstBluffs.losses + againstValue.losses,
        ties: againstBluffs.ties + againstValue.ties,
        template,
        seed: seed >>> 0,
        ...stacks,
      };
      if (clearAnswer(spot, format) === wanted) return spot;
    }
    return null;
  }

  /**
   * The same cards and chips against another template's range: the first clear one that changes
   * the answer, else the first clear one, else null.
   */
  function reviewSpot(spot, format) {
    const original = mathFor(spot, format).delta > 0 ? "call" : "fold";
    let fallback = null;
    for (const { id } of TEMPLATES) {
      if (id === spot.template) continue;
      const { value, bluff } = rangeParts(indicesOf(spot.board), indicesOf(spot.hand), id);
      if (!value.length || !bluff.length) continue;
      const candidate = { ...spot, ...scoreRange(spot.board, spot.hand, value.concat(bluff)), template: id };
      const answer = clearAnswer(candidate, format);
      if (!answer) continue;
      if (answer !== original) return candidate;
      fallback = fallback || candidate;
    }
    return fallback;
  }

  /**
   * The river skill a spot tests. Cash goes by the price (bet against pot): a third or less is cheap,
   * up to three quarters is medium, anything larger is big. ICM goes by what a losing call costs.
   */
  function skillOf({ pot, bet, hero }, format) {
    if (format === "tournament") return hero === bet ? "icm-bust" : "icm-cover";
    if (bet * 3 <= pot) return "cash-cheap";
    return bet * 4 <= pot * 3 ? "cash-medium" : "cash-big";
  }

  // ---- preflop trainer: six-max, button against big blind ------------------------------

  // Approximate ranges, written for study. Not solver output and not a published chart.
  // Rows and columns run A..2: the diagonal is pairs, above it suited, below it offsuit.
  // Button: R raise, f fold, m close. Big blind: T 3-bet, c call, f fold; close codes are
  // a (fold or call), b (call or 3-bet) and x (any of the three).
  const preflop = (() => {
    const VERSION = 1;

    const CHARTS = Object.freeze({
      btn: Object.freeze([
        "RRRRRRRRRRRRR",
        "RRRRRRRRRRRmm",
        "RRRRRRRRRRmmm",
        "RRRRRRRRmmmff",
        "RRRRRRRRmffff",
        "RRRmmRRRmffff",
        "RmmmmmRRRmfff",
        "RmffffmRRRmff",
        "RmfffffmRRRmf",
        "RmffffffmRRRm",
        "RffffffffmRmf",
        "mffffffffffRf",
        "mfffffffffffR",
      ]),
      bb: Object.freeze([
        "TTTbbccccbbcc",
        "TTbbcccccccaa",
        "bbTbccccccaaa",
        "bbcTbcccaaaaa",
        "bcccbcccaaaaa",
        "cccccbcccaaaa",
        "caaaaaccccaaa",
        "caaaaaacccaaa",
        "aaaaaaaacccaa",
        "xaaaaaaaaccca",
        "xaaffffffacaa",
        "aafffffffffca",
        "aaffffffffffc",
      ]),
    });

    const ACTIONS = { btn: ["fold", "raise"], bb: ["fold", "call", "raise"] };
    const CODE_ACTIONS = {
      R: ["raise"], T: ["raise"], c: ["call"], f: ["fold"],
      m: ["fold", "raise"], a: ["fold", "call"], b: ["call", "raise"], x: ["fold", "call", "raise"],
    };
    // Each round of ten mixes the answers evenly; a real table folds far more often.
    const ROUND = { btn: [["raise", 5], ["fold", 5]], bb: [["call", 4], ["fold", 3], ["raise", 3]] };
    const facts = Object.freeze({ btnFoldsNeeded: 2.5 / 4, bbBreakEven: 1.5 / 5.5 });

    function chartOf(seat) {
      if (seat !== "btn" && seat !== "bb") throw new RangeError(`Not a seat: ${seat}`);
      return CHARTS[seat];
    }

    /** The class in a chart cell, row and column counted from the ace. */
    const cellClass = (row, col) => CLASS_GRID[(12 - row) * 13 + (12 - col)];

    /** The chart letter of a class (object or name) for a seat. */
    function code(seat, cls) {
      const { hi, lo, suited, pair } = asClass(cls);
      const upper = suited || pair;
      return chartOf(seat)[14 - (upper ? hi : lo)][14 - (upper ? lo : hi)];
    }

    function allowed(letter) {
      if (!Object.prototype.hasOwnProperty.call(CODE_ACTIONS, letter)) throw new RangeError(`Not a chart code: ${letter}`);
      return CODE_ACTIONS[letter].slice();
    }

    /** The single right action, or null for a close cell. */
    function clearAnswer(seat, cls) {
      const actions = allowed(code(seat, cls));
      return actions.length === 1 ? actions[0] : null;
    }

    function isEdge(chart, row, col) {
      for (let r = row - 1; r <= row + 1; r += 1) {
        for (let c = col - 1; c <= col + 1; c += 1) {
          if (r >= 0 && r < 13 && c >= 0 && c < 13 && chart[r][c] !== chart[row][col]) return true;
        }
      }
      return false;
    }

    /** Ten clear hands {name, cards, answer}, the same for the same seat and seed. */
    function deal(seat, seed) {
      const chart = chartOf(seat);
      const random = rng(seedFrom(`preflop ${VERSION} ${seat} ${seed}`));
      const hands = [];
      for (const [answer, count] of ROUND[seat]) {
        const pool = [];
        for (let row = 0; row < 13; row += 1) {
          for (let col = 0; col < 13; col += 1) {
            const cls = cellClass(row, col);
            if (clearAnswer(seat, cls) !== answer) continue;
            pool.push({ cls, weight: cls.combos * (isEdge(chart, row, col) ? 3 : 1) });
          }
        }
        for (let n = 0; n < count; n += 1) {
          let target = random() * pool.reduce((sum, entry) => sum + entry.weight, 0);
          let at = 0;
          while (at < pool.length - 1 && target >= pool[at].weight) { target -= pool[at].weight; at += 1; }
          const [{ cls }] = pool.splice(at, 1);
          const cards = cls.cards[(random() * cls.cards.length) | 0].slice();
          hands.push({ name: cls.name, cards, answer });
        }
      }
      for (let i = hands.length - 1; i > 0; i -= 1) {
        const j = (random() * (i + 1)) | 0;
        [hands[i], hands[j]] = [hands[j], hands[i]];
      }
      return hands;
    }

    /** hand: a dealt hand, a class or a class name. Close hands are never graded. */
    function grade(seat, hand, action) {
      chartOf(seat);
      if (!ACTIONS[seat].includes(action)) throw new RangeError(`Not an action for ${seat}: ${action}`);
      const name = typeof hand === "string" ? hand : hand.name;
      const answer = clearAnswer(seat, name);
      if (answer === null) throw new RangeError(`Close hand, not graded: ${name}`);
      return { right: action === answer, answer };
    }

    /** The button's opening range as weighted combos for equity(); close hands count half. */
    function buttonRange() {
      return classes.flatMap((cls) => {
        const letter = code("btn", cls);
        const weight = letter === "R" ? 1 : letter === "m" ? 0.5 : 0;
        return weight ? cls.cards.map((cards) => ({ cards: cards.slice(), weight })) : [];
      });
    }

    /** Share of the pot at showdown against buttonRange(); one figure per hand class. */
    function rawEquity(cards) {
      const cls = classOf(cards[0], cards[1]);
      return equity(cls.cards[0], [], [buttonRange()], { trials: 20000, rng: rng(seedFrom(cls.name)) }).equity;
    }

    // One sentence per seat, answer and hand type; each must hold for every hand dealt under it.
    const REASONS = {
      btn: {
        raise: {
          pair: "A pair is already a made hand before the flop, and with only the blinds left to act that is strong enough to raise.",
          suitedAce: "You hold an ace with a card of the same suit, so you have the top card and a chance at the highest flush in that suit; raise.",
          offsuitAce: "Your ace is the highest card and makes it harder for the blinds to hold one, so this is good enough to raise.",
          suitedClose: "The cards share a suit and sit close together, so they can make both flushes and straights; raise, which can also win the blinds at once.",
          suitedOther: "Sharing a suit lets this hand make a flush as well as pair its higher card, and with only the blinds left that is enough to raise.",
          bigOffsuit: "Both cards are high, so they can make good pairs and straights, which is enough to raise with only the blinds left to act.",
          middleOffsuit: "A high card with a middling side card is still good enough to raise when only the blinds are left to act.",
        },
        fold: {
          suitedClose: "They share a suit and sit close together, but both cards are so low that the pairs and flushes they make are easy to beat; fold.",
          suitedOther: "Sharing a suit helps a little, but the lower card is small and this hand is too weak to raise; fold.",
          weakOffsuit: "The cards are different suits and the lower one is small, so there is too little here to raise; fold.",
        },
      },
      bb: {
        raise: {
          pair: "A big pair is one of the strongest starting hands, so re-raise and build the pot with it.",
          suitedAce: "An ace with a big card of the same suit can make strong top pairs and the highest flush in that suit, so re-raise.",
          offsuitAce: "Ace and king are the two highest cards, so a pair made with either one is very strong; re-raise.",
        },
        call: {
          pair: "With chips already in the pot a pair is worth a call, but a middle or small pair is not strong enough here to re-raise.",
          suitedAce: "An ace with a card of the same suit can make the highest flush in that suit, so call, but the side card is not big enough to re-raise for strength.",
          offsuitAce: "An ace is worth a call at this price, but with this side card you can easily be behind a bigger ace, so do not re-raise.",
          suitedClose: "The cards share a suit and sit close together, so they can make straights and flushes, which is worth a call at this price.",
          suitedOther: "Sharing a suit lets this hand make a flush as well as pairs, and with chips already in the pot that is worth a call.",
          bigOffsuit: "Two high cards can make good pairs and straights, which is worth a call at this price but not enough to re-raise.",
          middleOffsuit: "These cards are different suits but both fairly high, so with chips already in the pot they are worth a call, not a re-raise.",
        },
        fold: {
          weakOffsuit: "The cards are different suits, the lower one is small and you would act first after the flop, so fold even at this price.",
        },
      },
    };

    function handType({ hi, lo, pair, suited }) {
      if (pair) return "pair";
      if (hi === 14) return suited ? "suitedAce" : "offsuitAce";
      if (suited) return hi - lo <= 2 ? "suitedClose" : "suitedOther";
      if (lo >= 10) return "bigOffsuit";
      return lo === 9 ? "middleOffsuit" : "weakOffsuit";
    }

    function reason(seat, cls, answer) {
      const found = asClass(cls);
      if (clearAnswer(seat, found) !== answer) throw new RangeError(`Not the answer for ${found.name}: ${answer}`);
      return REASONS[seat][answer][handType(found)];
    }

    return Object.freeze({
      VERSION, CHARTS, cellClass, code, allowed, deal, grade, buttonRange, rawEquity, facts, reason,
    });
  })();

  return {
    preflop,
    cashMath, payoutOptions, payoutEquity, tournamentDecision, tournamentMath, skillOf,
    CLEAR_LIMITS, MAX_ATTEMPTS, GENERATOR_VERSION, TEMPLATES, templateLabel, spotSeed, generateSpot, rangeFor, scoreRange, reviewSpot,
    RANKS, SUITS, rng, seedFrom, cardIndex, cardNames: CARD_NAMES.slice(),
    evaluate, evaluateIndices, category,
    classes, chen, ranked, percentile, classOf, tierOf, tierOfPercentile, maxTierForPercent, topClasses, TIER_CUTS,
    rangeTop, allCombos, connects, equity, runoutProbability,
    decisionSamples, equityAgainst, equityTable, clearDecisionCache, DECISION_TRIALS,
    openFactor, shortFactor, pushShort, callShort, pushPct, raiseTight, callPrice, openingPct, chartPercent,
    maxTierFor, effectiveBB, preflopVerdict, facingVerdict, bettingEv, bettingVerdict,
    OPEN_PCT, CONTINUE_PCT, RERAISED_PCT, SHORT_BB, LAST_GROUP_FROM, MARGIN, EPS,
  };
})();

if (typeof module !== "undefined") module.exports = PokerMath;
