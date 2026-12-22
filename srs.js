// Review rules only: no DOM, no storage. Dates are 'YYYY-MM-DD' strings.

export const INTERVALS = [1, 3, 7, 14, 30];
export const SURE_STAGE = 3; // passing the 14-day review makes a card "확실함"
export const KNOWN_STAGE = 2; // explained on the very first try: skip to 7 days
export const MAX_REVIEWS = 12;
export const DAY_START_HOUR = 4;
export const THEMES = ['auto', 'light', 'dark'];

export function dayKey(now = new Date()) {
  const d = new Date(now);
  d.setHours(d.getHours() - DAY_START_HOUR);
  return format(d);
}

export function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  return format(new Date(y, m - 1, d + days));
}

function format(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function newState() {
  return { version: 1, settings: { newPerDay: 3, theme: 'auto' }, cards: {}, session: null, lastBackup: null, firstDay: null };
}

// result: 'again' | 'hard' | 'good'. `card` is null the first time a card is seen.
// Returns the next card state; never changes the input.
export function gradeCard(card, result, today) {
  const first = !card;
  const c = first
    ? { stage: 0, due: today, rewait: false, sure: false, done: false, next: 0, blocked: null, log: [] }
    : { ...card, log: [...card.log] };
  c.log.push([today, result]);
  c.last = result;

  if (result === 'again') {
    return { ...c, stage: 0, rewait: false, sure: false, done: false, due: addDays(today, 1) };
  }
  if (result === 'hard') {
    // The interval was not really passed, so it must be waited out again after tomorrow.
    return { ...c, rewait: c.stage > 0, due: addDays(today, 1) };
  }
  if (first) return { ...c, stage: KNOWN_STAGE, due: addDays(today, INTERVALS[KNOWN_STAGE]) };
  if (c.rewait) return { ...c, rewait: false, due: addDays(today, INTERVALS[c.stage]) };
  if (c.stage === SURE_STAGE) c.sure = true;
  if (c.stage === INTERVALS.length - 1) return { ...c, done: true, due: null };
  const stage = c.stage + 1;
  return { ...c, stage, due: addDays(today, INTERVALS[stage]) };
}

// The end-of-day repeat is practice: it is logged but does not move the schedule.
export function gradeRetry(card, result, today) {
  return { ...card, last: result, log: [...card.log, [today, `retry-${result}`]] };
}

// Did this 'good' just pass the 14-day review? Then every follow-up is asked from the top.
export function isFullRun(before, result) {
  return result === 'good' && !!before && before.stage === SURE_STAGE && !before.rewait;
}

// Start one before where we stopped, so an answer given once is recalled again on another day.
export function followStart(card, total, full) {
  if (total === 0) return null;
  if (full) return 0;
  return Math.min(Math.max(0, (card.next ?? 0) - 1), total - 1);
}

// Returns { card, nextIndex }; nextIndex is null when the chain ends.
export function gradeFollow(card, index, result, total) {
  if (result === 'blocked') return { card: { ...card, next: index, blocked: index }, nextIndex: null };
  const next = Math.max(card.next ?? 0, index + 1);
  const blocked = card.blocked != null && card.blocked <= index ? null : card.blocked;
  return { card: { ...card, next, blocked }, nextIndex: index + 1 < total ? index + 1 : null };
}

export function buildSession(state, order, today) {
  const due = order
    .filter((id) => state.cards[id] && !state.cards[id].done && state.cards[id].due <= today)
    .sort((a, b) => (state.cards[a].due < state.cards[b].due ? -1 : state.cards[a].due > state.cards[b].due ? 1 : 0))
    .slice(0, MAX_REVIEWS);
  // Rebuilding on the same day (after a restore) must not hand out a second batch of new cards.
  const startedToday = Object.values(state.cards).filter((c) => c.log?.[0]?.[0] === today).length;
  const fresh = order.filter((id) => !state.cards[id]).slice(0, Math.max(0, state.settings.newPerDay - startedToday));
  const queue = [...due.map((id) => ({ id, kind: 'review' })), ...fresh.map((id) => ({ id, kind: 'new' }))];
  return { date: today, started: false, queue, pos: 0, phase: 'question', checks: [], follow: 0 };
}

// What tomorrow will bring, for the "오늘 완료" screen.
export function preview(state, order, today) {
  const s = buildSession(state, order, addDays(today, 1));
  return {
    fresh: s.queue.filter((q) => q.kind === 'new').length,
    review: s.queue.filter((q) => q.kind === 'review').length,
  };
}

export function summary(state, order) {
  const seen = order.filter((id) => state.cards[id]);
  return {
    sure: seen.filter((id) => state.cards[id].sure).length,
    learning: seen.filter((id) => !state.cards[id].sure).length,
    unseen: order.length - seen.length,
  };
}

// Days on which at least one card was graded, with how many different cards: { '2026-12-22': 3 }
export function studyDays(state) {
  const days = {};
  for (const c of Object.values(state.cards)) {
    for (const day of new Set((c.log ?? []).map((l) => l[0]))) days[day] = (days[day] ?? 0) + 1;
  }
  return days;
}

// "n일째" counts days actually studied, so a missed day never resets it.
export function dayNumber(state, today) {
  return Object.keys(studyDays(state)).filter((d) => d < today).length + 1;
}

// Questions to look at again, most recent day first. `follow` is null when the main question was the problem.
export function stuckList(state, order) {
  return order.flatMap((id) => {
    const c = state.cards[id];
    const main = c && (c.last === 'again' || c.last === 'hard');
    if (!main && c?.blocked == null) return [];
    return [{ id, follow: main ? null : c.blocked, day: c.log.at(-1)?.[0] ?? '' }];
  }).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

// Days until the card comes back if this answer is 'good'; null when it graduates.
export function goodDays(card, today) {
  const { due } = gradeCard(card, 'good', today);
  if (!due) return null;
  return Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
}

// Accept only the shape we wrote ourselves; throws with a message for the user.
export function parseBackup(text) {
  const bad = () => new Error('이 앱의 백업 파일이 아니에요.');
  let raw;
  try { raw = JSON.parse(text); } catch { throw bad(); }
  if (!raw || raw.app !== 'cs-card' || raw.state?.version !== 1 || typeof raw.state.cards !== 'object' || !raw.state.cards) throw bad();
  const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const out = newState();
  const n = raw.state.settings?.newPerDay;
  if (Number.isInteger(n) && n >= 1 && n <= 5) out.settings.newPerDay = n;
  if (THEMES.includes(raw.state.settings?.theme)) out.settings.theme = raw.state.settings.theme;
  if (isDay(raw.state.firstDay)) out.firstDay = raw.state.firstDay;
  for (const [id, c] of Object.entries(raw.state.cards)) {
    if (!/^[a-z0-9-]+$/.test(id) || !c || !Number.isInteger(c.stage) || c.stage < 0 || c.stage >= INTERVALS.length) throw bad();
    if (!c.done && !isDay(c.due)) throw bad();
    out.cards[id] = {
      stage: c.stage, due: c.done ? null : c.due, rewait: !!c.rewait, sure: !!c.sure, done: !!c.done,
      next: Number.isInteger(c.next) && c.next >= 0 ? c.next : 0,
      blocked: Number.isInteger(c.blocked) && c.blocked >= 0 ? c.blocked : null,
      last: ['again', 'hard', 'good'].includes(c.last) ? c.last : 'good',
      log: Array.isArray(c.log) ? c.log.filter((l) => Array.isArray(l) && isDay(l[0]) && typeof l[1] === 'string') : [],
    };
  }
  return out;
}
