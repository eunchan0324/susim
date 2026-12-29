// Review rules only: no DOM, no storage. Dates are 'YYYY-MM-DD' strings.

export const DAILY = 4; // cards a day, whatever has piled up
export const INTERVALS = [1, 4, 10]; // so a card comes back 1, 5 and 15 days after it was learned
export const LAST = INTERVALS.length - 1; // this review asks the main question; passing it makes the card "확실함"
export const DAY_START_HOUR = 4;
export const METERS = 10; // how much deeper one finished day goes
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

// `days` holds the finished days: { '2026-12-29': { cards: 4, sec: 280 } }
// `labs` holds what was written during an experiment: { 'os-process-thread': { guess, actual, why, done: day or null, past: [earlier tries] } }
export function newState() {
  return { version: 2, settings: { theme: 'auto' }, cards: {}, days: {}, labs: {}, session: null, lastBackup: null, firstDay: null };
}

// From the first card again. What was written during experiments and the screen mode stay.
export const startAgain = (state) => ({ ...newState(), settings: state.settings, labs: state.labs });

// Finished at least once, even if it was started over since.
export const tried = (state, id) => !!(state.labs[id]?.done || state.labs[id]?.past?.length);

// The one experiment to suggest: the card learned most recently that has one and has not been tried.
// Nothing piles up: skipping it only means it is offered again.
export function pickLab(state, order, hasLab) {
  const learnedOn = (id) => state.cards[id].log.filter((l) => l[1] === 'learn').at(-1)?.[0] ?? '';
  return order.filter((id) => state.cards[id] && !state.cards[id].relearn && hasLab(id) && !tried(state, id))
    .sort((a, b) => learnedOn(b).localeCompare(learnedOn(a)))[0] ?? null;
}

// ---------- one card ----------
// { stage, due, rewait, sure, done, next, blocked, last, log }
// relearn: only on cards from version 1 that were never explained; they are taught again when their turn in the order comes.
// next: how many follow-up questions were answered in a row. blocked: the deep one that was missed, or null.

export function learnCard(today, before) {
  const card = { stage: 0, due: addDays(today, INTERVALS[0]), rewait: false, sure: false, done: false, next: 0, blocked: null, last: 'good', log: [[today, 'learn']] };
  return before ? { ...card, next: before.next, log: [...before.log, ...card.log] } : card;
}

// Which question this review asks: the first follow-up, then the second, then the main question (null).
export const askedFollow = (card) => (card.stage < LAST ? card.stage : null);

// result: 'good' | 'again'. Returns the next card state; never changes the input.
export function gradeCard(card, result, today) {
  const c = { ...card, last: result, log: [...card.log, [today, result]] };
  // Missed: the same question tomorrow. The last interval was not really passed, so it must be waited out again.
  if (result === 'again') return { ...c, rewait: card.stage === LAST, due: addDays(today, 1) };
  if (card.stage === LAST) {
    if (card.rewait) return { ...c, rewait: false, due: addDays(today, INTERVALS[LAST]) };
    return { ...c, sure: true, done: true, due: null };
  }
  const stage = card.stage + 1;
  return { ...c, stage, next: Math.max(card.next, stage), due: addDays(today, INTERVALS[stage]) };
}

// Days until the card comes back if this answer is 'good'; null when it graduates.
export function goodDays(card, today) {
  const { due } = gradeCard(card, 'good', today);
  if (!due) return null;
  return Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
}

// ---------- "하나 더": deeper follow-ups, outside the daily four ----------

// `total(id)` is how many follow-ups a card has. The shallowest card first; a question is offered once a day.
export function pickExtra(state, order, today, total) {
  const open = order.filter((id) => {
    const c = state.cards[id];
    return c && c.next > LAST - 1 && c.next < total(id) && !c.log.some(([d, r]) => d === today && r.startsWith('extra'));
  });
  open.sort((a, b) => state.cards[a].next - state.cards[b].next);
  return open.length ? { id: open[0], kind: 'extra', follow: state.cards[open[0]].next } : null;
}

// Extra practice never moves the review schedule.
export function gradeExtra(card, follow, result, today) {
  const log = [...card.log, [today, `extra-${result}`]];
  return result === 'good' ? { ...card, next: Math.max(card.next, follow + 1), blocked: null, log } : { ...card, blocked: follow, log };
}

// ---------- one day ----------

export function buildSession(state, order, today) {
  // Rebuilding on the same day (after a restore) must not hand out a second batch.
  const logs = Object.values(state.cards).map((c) => c.log.filter(([d, r]) => d === today && !r.startsWith('extra')));
  const slots = Math.max(0, DAILY - logs.filter((l) => l.length).length);
  const learned = Object.values(state.cards).some((c) => c.log.some(([d, r]) => d === today && r === 'learn'));
  const queue = order
    .filter((id) => state.cards[id] && !state.cards[id].done && !state.cards[id].relearn && state.cards[id].due <= today)
    .sort((a, b) => (state.cards[a].due < state.cards[b].due ? -1 : state.cards[a].due > state.cards[b].due ? 1 : 0))
    .slice(0, slots)
    .map((id) => ({ id, kind: 'review' }));
  // A new card only when the reviews leave room for it.
  const fresh = order.find((id) => !state.cards[id] || state.cards[id].relearn); // always in learning order, taught again or not
  if (fresh && !learned && queue.length < slots) queue.push({ id: fresh, kind: 'new' });
  return { date: today, started: false, queue, pos: 0, phase: firstPhase(queue[0]), spent: 0 };
}

export const firstPhase = (item) => (item?.kind === 'new' ? 'learn' : 'question');

// A guess to show before starting: 40 seconds for a review, two and a half minutes for a new card.
export function minutes(items) {
  const sec = items.reduce((sum, { kind }) => sum + (kind === 'new' ? 150 : 40), 0);
  return Math.max(1, Math.round(sec / 60));
}

export function preview(state, order, today) {
  const { queue } = buildSession(state, order, addDays(today, 1));
  return { fresh: queue.filter((q) => q.kind === 'new').length, review: queue.filter((q) => q.kind === 'review').length };
}

// The first finish of the day counts; going on with "하나 더" does not change it.
export function finishDay(state, today, cards, sec) {
  if (!state.days[today]) state.days[today] = { cards, sec };
}

export const meters = (state) => Object.keys(state.days).length * METERS;

// Average seconds over the last 7 days that were timed, or null.
export function averageTime(state) {
  const timed = Object.keys(state.days).sort().map((d) => state.days[d].sec).filter((s) => s > 0).slice(-7);
  return timed.length ? Math.round(timed.reduce((a, b) => a + b, 0) / timed.length) : null;
}

// ---------- overview ----------

export function summary(state, order) {
  const seen = order.filter((id) => state.cards[id]);
  const sure = seen.filter((id) => state.cards[id].sure).length;
  return { sure, learning: seen.length - sure, unseen: order.length - seen.length };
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

// Questions missed on that day. `follow` is null when it was the main question.
export function stuckOn(state, order, day) {
  return order.flatMap((id) => {
    const c = state.cards[id];
    if (!c || c.log.at(-1)?.[0] !== day) return [];
    if (c.last === 'again') return [{ id, follow: askedFollow(c) }];
    return c.blocked != null && c.log.at(-1)[1] === 'extra-again' ? [{ id, follow: c.blocked }] : [];
  });
}

// ---------- older records and backups ----------

// Version 1 had five steps (1, 3, 7, 14, 30 days) and three grades. Due dates and history are kept.
export function migrate(old) {
  const out = newState();
  if (THEMES.includes(old.settings?.theme)) out.settings.theme = old.settings.theme;
  out.firstDay = old.firstDay ?? null;
  out.lastBackup = old.lastBackup ?? null;
  for (const [id, c] of Object.entries(old.cards)) {
    const known = !!(c.sure || c.done);
    out.cards[id] = {
      stage: known ? LAST : [0, 1, 1, LAST, LAST][c.stage], due: known ? null : c.due, rewait: false, sure: known, done: known,
      next: c.next ?? 0, blocked: c.blocked ?? null, last: 'good', log: c.log ?? [],
    };
    if (!known && c.stage === 0) out.cards[id].relearn = true;
  }
  for (const [day, cards] of Object.entries(studyDays(out))) out.days[day] = { cards, sec: null };
  return out;
}

const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isCount = (v) => Number.isInteger(v) && v >= 0;

// Accept only the shape we wrote ourselves; throws with a message for the user.
export function parseBackup(text) {
  const bad = () => new Error('이 앱의 백업 파일이 아니에요.');
  let raw;
  try { raw = JSON.parse(text); } catch { throw bad(); }
  const from = raw?.state;
  if (raw?.app !== 'cs-card' || ![1, 2].includes(from?.version) || typeof from.cards !== 'object' || !from.cards) throw bad();
  const steps = from.version === 1 ? 5 : INTERVALS.length;
  const cards = {};
  for (const [id, c] of Object.entries(from.cards)) {
    if (!/^[a-z0-9-]+$/.test(id) || !c || !isCount(c.stage) || c.stage >= steps) throw bad();
    if (!c.done && !isDay(c.due)) throw bad();
    cards[id] = {
      ...(c.relearn && { relearn: true }),
      stage: c.stage, due: c.done ? null : c.due, rewait: !!c.rewait, sure: !!c.sure, done: !!c.done,
      next: isCount(c.next) ? c.next : 0, blocked: isCount(c.blocked) ? c.blocked : null,
      last: c.last === 'again' ? 'again' : 'good',
      log: Array.isArray(c.log) ? c.log.filter((l) => Array.isArray(l) && isDay(l[0]) && typeof l[1] === 'string') : [],
    };
  }
  const clean = { settings: { theme: from.settings?.theme }, firstDay: isDay(from.firstDay) ? from.firstDay : null, cards };
  if (from.version === 1) return migrate(clean);
  const out = { ...newState(), firstDay: clean.firstDay, cards };
  if (THEMES.includes(clean.settings.theme)) out.settings.theme = clean.settings.theme;
  for (const [day, d] of Object.entries(from.days ?? {})) {
    if (isDay(day)) out.days[day] = { cards: isCount(d?.cards) ? d.cards : 0, sec: isCount(d?.sec) ? d.sec : null };
  }
  const note = (t) => (typeof t === 'string' ? t.slice(0, 2000) : '');
  const attempt = (l) => ({ guess: note(l.guess), actual: note(l.actual), why: note(l.why), done: isDay(l.done) ? l.done : null });
  for (const [id, l] of Object.entries(from.labs ?? {})) {
    if (/^[a-z0-9-]+$/.test(id) && l) out.labs[id] = { ...attempt(l), past: (Array.isArray(l.past) ? l.past : []).filter((x) => isDay(x?.done)).map(attempt) };
  }
  return out;
}
