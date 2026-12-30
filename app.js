import * as srs from './srs.js?v=6';
import { createCharacter } from './character.js?v=2';

const KEY = 'susim';
const OLD_KEY = 'cs-card'; // the first version's record: read once, then left untouched
const KEPT_KEY = 'susim-before-reset'; // the record as it was before starting again, in the backup format
const root = document.getElementById('app');
let deck = null;      // { stages: [{ title, cards }], order, total, byId }
let state = null;
const wide = matchMedia('(min-width: 1000px)');
const EXPERIMENT = ['lab', 'desk']; // time here is not part of the daily five minutes
// today | progress | settings | peek, then desk (a computer: every card, its theory and experiment)
// or lab (a phone: the experiment to read).
// Not saved, so reopening always lands on today's card.
let view = { name: 'today' };
let undo = null;      // one step back, in memory only
let shownAt = Date.now(); // when the current screen appeared, for the time spent
let ticking = null;
let mascot = null;
let sinking = false;  // the day was finished just now

// ---------- small helpers ----------

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false && k !== ''));
  return el;
}

const ICONS = {
  settings: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(svg.namespaceURI, 'path');
  for (const [k, v] of Object.entries({ d: ICONS[name], fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
  svg.append(p);
  return svg;
}

function toast(text) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

const btn = (label, onclick, cls = '', sub = '') => h('button', { type: 'button', class: `btn ${cls}`, onclick }, label, sub && h('small', {}, sub));
const show = (v) => { lap(); view = v; render(); };
const today = () => srs.dayKey();
const card = (id) => deck.byId.get(id);
const stageOf = (id) => deck.stages.findIndex((s) => s.cards.includes(id));
const place = (id) => `${stageOf(id) + 1}단계 · ${card(id).topic}`;
const learnedIn = (stage) => stage.cards.filter((id) => state.cards[id] && !state.cards[id].relearn).length;
const item = () => state.session.queue[state.session.pos];

// ---------- storage ----------

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('기록을 저장하지 못했어요. 저장 공간을 확인해 주세요.'); }
}

function load() {
  const text = localStorage.getItem(KEY);
  try {
    if (!text) {
      const old = JSON.parse(localStorage.getItem(OLD_KEY));
      return old?.version === 1 && old.cards ? srs.migrate(old) : srs.newState();
    }
    const s = JSON.parse(text);
    if (s?.version === 2 && s.cards && s.settings && s.days) {
      s.labs ??= {};
      for (const l of Object.values(s.labs)) l.past = [].concat(l.past ?? []);
      return s;
    }
  } catch { /* fall through */ }
  if (text) localStorage.setItem(`${KEY}-broken`, text);
  return srs.newState();
}

// Another tab wrote a newer record. Without this, that tab's reset would be undone when this one saves.
function follow(e) {
  if (e.key !== KEY || !e.newValue) return;
  state = load();
  undo = null;
  applyTheme();
  ensureSession();
  render();
}

const begun = ({ queue, pos, phase }) => pos > 0 || phase !== srs.firstPhase(queue[0]);

function ensureSession() {
  const t = today();
  const old = state.session;
  const fits = old?.date === t && old.queue.every((q) => card(q.id));
  if (fits && (old.started || begun(old))) return false;
  const fresh = srs.buildSession(state, deck.order, t); // a day not begun yet follows the current card order
  if (fits && JSON.stringify(old.queue) === JSON.stringify(fresh.queue)) return false;
  state.session = fresh;
  undo = null;
  save();
  return true;
}

// ---------- actions ----------

// Add the time on this screen to today's total. A screen left open counts for three minutes at most.
function lap() {
  const s = state.session;
  const now = Date.now();
  if (s.started && s.pos < s.queue.length && !EXPERIMENT.includes(view.name)) s.spent += Math.min(now - shownAt, 180000);
  shownAt = now;
}

function go(patch) {
  lap();
  Object.assign(state.session, patch);
  save();
  render();
}

function remember() {
  const { id } = item();
  undo = structuredClone({ id, card: state.cards[id] ?? null, session: state.session, days: state.days });
}

function doUndo() {
  if (undo.card) state.cards[undo.id] = undo.card; else delete state.cards[undo.id];
  state.session = undo.session;
  state.days = undo.days;
  undo = null;
  save();
  render();
  toast('방금 한 것을 되돌렸어요.');
}

function nextCard() {
  lap();
  const s = state.session;
  const pos = s.pos + 1;
  const fresh = pos >= s.queue.length && !state.days[s.date];
  if (fresh) srs.finishDay(state, s.date, s.queue.filter((q) => q.kind !== 'extra').length, Math.round(s.spent / 1000));
  sinking = fresh;
  go({ pos, phase: srs.firstPhase(s.queue[pos]) });
  sinking = false;
}

function finishLearning() {
  remember();
  state.firstDay ??= today();
  state.cards[item().id] = srs.learnCard(today(), state.cards[item().id]);
  nextCard();
}

function grade(result) {
  remember();
  const { id, kind, follow } = item();
  state.cards[id] = kind === 'extra' ? srs.gradeExtra(state.cards[id], follow, result, today()) : srs.gradeCard(state.cards[id], result, today());
  const sure = kind !== 'extra' && state.cards[id].sure;
  nextCard();
  if (sure) toast(`${card(id).title}, 이제 확실해요.`);
}

// ---------- shared pieces ----------

const KIND = { new: '새 개념', review: '복습', extra: '하나 더' };
const followOf = ({ id, kind, follow }) => (kind === 'extra' ? follow : srs.askedFollow(state.cards[id])); // null: the main question

// On a card: the way home, what this card is, undo, and one bar per card so the end is always in sight.
function cardHeader() {
  const { queue, pos } = state.session;
  const daily = queue.filter((q) => q.kind !== 'extra').length;
  return h('header', {},
    h('div', { class: 'bar' },
      h('button', { type: 'button', class: 'back', onclick: () => go({ started: false }) }, icon('back'), '홈'),
      h('span', { class: 'where' }, state.cards[queue[pos].id]?.relearn ? '다시 배우기' : KIND[queue[pos].kind]),
      undoButton()),
    pos < daily && h('div', { class: 'segs', role: 'img', 'aria-label': `오늘 ${daily}장 중 ${pos + 1}번째` },
      Array.from({ length: daily }, (_, i) => h('i', { class: i < pos ? 'on' : i === pos ? 'now' : '' }))));
}

const undoButton = () => undo && h('button', { type: 'button', class: 'text', onclick: doUndo }, '되돌리기');

const homeHeader = (withUndo) => h('header', {}, h('div', { class: 'bar' },
  h('button', { type: 'button', class: 'where', onclick: () => show({ name: 'progress' }) }, '내 진도', h('span', { 'aria-hidden': 'true' }, ' ›')),
  withUndo && undoButton(),
  h('button', { type: 'button', class: 'icon', 'aria-label': '설정', onclick: openSettings }, icon('settings'))));

const openSettings = () => show({ name: 'settings', back: view });

function subHeader(title, back = { name: 'today' }) {
  return h('header', {}, h('div', { class: 'bar' },
    h('button', { type: 'button', class: 'back', 'aria-label': `${title}, 돌아가기`, onclick: () => show(back) }, icon('back'), title)));
}

const foot = (cls, above, ...buttons) => h('footer', {}, above, h('div', { class: `row ${cls}` }, buttons));
const character = (mood) => h('canvas', { class: 'mascot', 'data-mood': mood, 'aria-hidden': 'true' });
const answerText = (c) => c.answer.map((t) => h('p', {}, t));
const depth = (n, total) => h('span', { class: 'depth', 'aria-hidden': 'true' }, Array.from({ length: total }, (_, i) => h('i', { class: i < n ? 'on' : '' })));
const niceTime = (sec) => [sec >= 60 && `${Math.floor(sec / 60)}분`, sec % 60 > 0 && `${sec % 60}초`].filter(Boolean).join(' ');

function planText(when, { fresh, review }) {
  const plan = [review && `복습 ${review}장`, fresh && `새 개념 ${fresh}개`].filter(Boolean).join(', ');
  return plan && `${when} ${plan}${fresh ? '예요' : '이에요'}.`;
}

// The depth counts up by one day's worth, only right after finishing.
function meterCount(deep) {
  const out = h('span', {}, String(deep));
  if (!sinking || matchMedia('(prefers-reduced-motion: reduce)').matches) return out;
  const from = Date.now();
  ticking = setInterval(() => {
    const t = Math.min(1, (Date.now() - from) / 900);
    out.textContent = String(Math.round(deep - srs.METERS * (1 - t) ** 2));
    if (t === 1) clearInterval(ticking);
  }, 40);
  out.textContent = String(deep - srs.METERS);
  return out;
}

// Everything the three reviews will ask, on one screen.
const briefBody = ({ brief }) => [
  h('p', { class: 'what' }, brief.what),
  h('ol', { class: 'steps' }, brief.points.map(([t, d]) => h('li', {}, h('b', {}, t), h('span', {}, d)))),
  h('p', { class: 'example' }, h('small', {}, '예를 들면'), brief.example),
];

// One part of an explanation: text, then new words, code or numbered steps, then what follows from them.
function studySection({ h: title, p = [], terms, code, steps, after = [] }, again) {
  const text = (list) => list.map((t) => h('p', {}, t));
  return h('section', { class: again ? 'part again' : 'part' }, h('h2', {}, title, again && h('small', {}, '다시 읽기')), text(p),
    terms && h('dl', { class: 'terms' }, terms.map(([t, d]) => h('div', {}, h('dt', {}, t), h('dd', {}, d)))),
    code && h('pre', { tabindex: 0 }, code.join('\n')),
    steps && h('ol', { class: 'steps' }, steps.map(([t, d]) => h('li', {}, h('b', {}, t), h('span', {}, d)))),
    text(after));
}

function studyBody(c, again = []) {
  const { sections, table, pitfall } = c.study;
  return [
    c.before.length > 0 && h('p', { class: 'before' }, h('span', {}, '먼저 알면 좋은 카드'),
      c.before.map((id) => h('button', { type: 'button', class: 'link', onclick: () => (view.name === 'desk' ? openCard(id) : show({ name: 'peek', id, open: true, back: view })) }, card(id).title))),
    sections.map((s) => studySection(s, again.includes(s.h))),
    table && [h('h2', {}, '한눈에 비교'), h('table', {},
      h('thead', {}, h('tr', {}, table.head.map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, table.rows.map((r) => h('tr', {}, r.map((t, i) => (i ? h('td', {}, t) : h('th', { scope: 'row' }, t)))))))],
    h('h2', {}, '헷갈리기 쉬운 점'), h('p', {}, pitfall),
    h('div', { class: 'group' },
      h('details', {}, h('summary', {}, `꼬리질문 ${c.follow.length}개`),
        c.follow.map((f, i) => h('details', {}, h('summary', {}, `${i + 1}. ${f.q}`), h('div', {}, h('p', {}, f.a), h('p', { class: 'muted' }, f.why))))),
      h('details', {}, h('summary', {}, `더 읽을 글 ${c.links.length}개`),
        h('ul', { class: 'links' }, c.links.map((l) => h('li', {}, h('a', { href: l.u, target: '_blank', rel: 'noopener' }, l.t)))))),
  ];
}

function safariNotice() {
  const ios = /iPhone|iPad/.test(navigator.userAgent);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (!ios || standalone) return null;
  return h('p', { class: 'notice' }, '먼저 공유 버튼에서 "홈 화면에 추가"를 눌러 주세요. Safari와 홈 화면 앱은 기록이 따로 저장돼요.');
}

const peekBody = (c, open) => [h('h1', { class: 'small' }, c.title), briefBody(c),
  c.lab && h('button', { type: 'button', class: 'line lab-link', onclick: () => openLab(c.id) }, h('span', { class: 'strong' }, '직접 해보기', h('small', {}, `${wide.matches ? '' : 'PC에서 '}${c.lab.minutes}분, ${c.lab.title}`)), icon('next')),
  h('details', { class: 'full', open }, h('summary', {}, '더 자세한 설명'), h('div', {}, studyBody(c)))];

// ---------- experiments and the desk ----------

async function copy(text, done) {
  let ok = await navigator.clipboard?.writeText(text).then(() => true, () => false);
  if (!ok) { // some browsers refuse the call above but still allow copying a selection
    const from = document.activeElement;
    const box = h('textarea', { style: 'position:fixed;opacity:0' });
    box.value = text;
    document.body.append(box);
    box.select();
    ok = document.execCommand('copy');
    box.remove();
    from?.focus({ preventScroll: true });
  }
  toast(ok ? done : '복사하지 못했어요. 직접 선택해서 복사해 주세요.');
}

// So the experiment opens on the computer without searching for it.
async function sendToComputer(id) {
  const url = new URL(`#${id}`, location.href).href;
  if (!navigator.share) return copy(url, '주소를 복사했어요.');
  try { await navigator.share({ url }); } catch { /* closed without sending */ }
}

const codeBlock = (code) => h('div', { class: 'code' }, h('pre', { tabindex: 0 }, code.join('\n')),
  wide.matches && h('button', { type: 'button', class: 'act', onclick: () => copy(code.join('\n'), '복사했어요.') }, '복사'));

const steps = (list) => list.map((s) => [h('h3', {}, s.h), s.p.map((t) => h('p', {}, t)), s.code && codeBlock(s.code)]);
// What to look at while running it, and afterwards what each thing that was seen means.
const watchFor = ({ watch }) => h('p', { class: 'key' }, h('small', {}, '이걸 보면 돼요'), watch);
const learned = ({ learned: rows, compare }) => [
  h('table', {}, h('thead', {}, h('tr', {}, ['내가 본 것', '알게 된 것'].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, rows.map(([saw, means]) => h('tr', {}, h('th', { scope: 'row' }, saw), h('td', {}, means))))),
  h('p', { class: 'key' }, h('small', {}, '한 줄로 하면'), compare),
];
const digDeeper = ({ more }) => [h('h2', {}, '더 파보기'),
  more.map((m) => h('details', {}, h('summary', {}, m.q), h('div', {}, h('p', {}, m.a), m.code && codeBlock(m.code))))];
const said = (title, text) => text?.trim() && [h('h3', {}, title), h('p', { class: 'said' }, text.trim())];
const written = (note) => [said('내 예상', note.guess), said('내 결과', note.actual), said('내가 쓴 이유', note.why)];
const earlier = (past) => past.length > 0 && [h('h2', {}, '지난 기록'),
  past.toReversed().map((note) => h('details', {}, h('summary', {}, niceDay(note.done)), h('div', {}, written(note))))];

// Guess, run, compare, run again, explain. The phone shows the same steps to read; only a computer can run and write.
function labBody(c) {
  const { lab, id } = c;
  const mine = { guess: '', actual: '', why: '', done: null, past: [], ...state.labs[id] };
  const keep = () => { state.labs[id] = mine; save(); };
  const boxes = {};
  const field = (key, label, hint) => {
    if (!wide.matches) return h('p', {}, label);
    const box = h('textarea', { rows: key === 'actual' ? 2 : 3, maxlength: 2000, placeholder: hint, oninput: () => { mine[key] = box.value; keep(); } });
    box.value = mine[key];
    boxes[key] = box;
    return h('label', { class: 'field' }, label, box);
  };
  const finish = () => {
    const missing = ['guess', 'why'].find((k) => !mine[k].trim());
    if (missing) {
      boxes[missing].focus();
      toast(missing === 'guess' ? '1번에 예상을 한 줄 적어 주세요.' : '5번에 이유를 한 줄 적어 주세요.');
      return;
    }
    mine.done = today();
    keep();
    openCard(id);
    root.querySelector('.again')?.scrollIntoView();
  };
  const markDone = () => { mine.done = today(); keep(); show(view.back ?? { name: 'today' }); toast('해봤음으로 표시했어요.'); };
  return [
    h('p', { class: 'meta' }, `직접 해보기 · 약 ${lab.minutes}분`),
    h('h1', { class: 'small' }, lab.title),
    !wide.matches && h('div', { class: 'notice' }, h('p', {}, '실행은 PC에서 해요. 폰에서는 어떤 실험인지 미리 읽어 보세요.'), btn('PC로 주소 보내기', () => sendToComputer(id), 'main')),
    watchFor(lab),
    h('h2', {}, '1. 먼저 예상하기'), field('guess', lab.guess, '틀려도 괜찮아요. 그렇게 생각한 이유도 적어 보세요.'),
    h('h2', {}, '2. 실행하기'), h('p', { class: 'muted' }, lab.need), steps(lab.steps),
    h('h2', {}, wide.matches ? '3. 결과 적기' : '3. 결과 보기'), wide.matches && field('actual', '화면에 나온 결과를 적어 두세요.', '그대로 붙여 넣어도 돼요.'),
    h('details', {}, h('summary', {}, '예시 결과 보기'), h('div', {}, lab.result.p.map((t) => h('p', {}, t)), h('pre', {}, lab.result.code.join('\n')))),
    h('h2', {}, `4. ${lab.again.h}`), steps(lab.again.steps),
    h('h2', {}, '5. 이유를 내 말로 쓰기'), field('why', lab.explain, '한두 줄이면 충분해요.'),
    !wide.matches && h('details', {}, h('summary', {}, '그래서 뭘 배우나요?'), h('div', {}, learned(lab))),
    wide.matches ? btn('다 했어요', finish, 'main', '설명과 비교하고 이론을 다시 읽어요') : !mine.done && btn('PC에서 해봤어요', markDone),
    digDeeper(lab),
    wide.matches && earlier(mine.past),
  ];
}

// A finished experiment: what was written, next to the theory it explains.
function labNotes(c) {
  const { lab, id } = c;
  const mine = state.labs[id];
  return [
    h('p', { class: 'meta' }, `직접 해보기 · ${niceDay(mine.done)}에 해봤어요`),
    h('h1', { class: 'small' }, lab.title),
    h('p', {}, `왼쪽에 표시한 이론을 다시 읽어 보세요. ${lab.reread.note}`),
    written(mine),
    h('h2', {}, '그래서 뭘 배웠나요?'), learned(lab),
    btn('다시 해보기', () => startOver(id), '', '지금 적은 내용은 지난 기록에 남아요'),
    digDeeper(lab),
    earlier(mine.past ?? []),
    h('h2', {}, '실험 방법'),
    h('details', {}, h('summary', {}, '다시 보기'), h('div', {}, steps(lab.steps), steps(lab.again.steps))),
  ];
}

// Empty boxes for another try; everything written before is kept.
function startOver(id) {
  const { past = [], ...note } = state.labs[id];
  state.labs[id] = { guess: '', actual: '', why: '', done: null, past: [...past, note] };
  save();
  openCard(id);
}

// The computer's one place to look things up: progress, theory and experiment, side by side.
function deskScreen() {
  const c = card(view.id);
  const level = (x) => (!state.cards[x] ? ['rest', '아직 안 봄'] : state.cards[x].sure ? ['sure', '확실함'] : ['learning', '공부 중']);
  const done = c.lab && state.labs[c.id]?.done;
  return [
    subHeader('홈'),
    h('nav', { 'aria-label': '전체 카드' }, totals(), deck.stages.map((s, n) => [h('h2', {}, `${n + 1}. ${s.title}`, h('small', {}, `${learnedIn(s)} / ${s.cards.length}`)),
      s.cards.map((x) => h('button', { type: 'button', 'aria-current': x === c.id && 'true', onclick: () => openCard(x) },
        h('i', { class: level(x)[0], role: 'img', 'aria-label': level(x)[1] }), h('span', {}, card(x).title),
        card(x).lab && h('small', {}, srs.tried(state, x) ? '해봤음' : '실험')))])),
    h('main', {}, h('div', { class: 'read' }, h('p', { class: 'meta' }, place(c.id)), h('h1', {}, c.title), briefBody(c), studyBody(c, done ? c.lab.reread.parts : []))),
    c.lab && h('section', { class: 'lab', 'aria-label': '직접 해보기' }, done ? labNotes(c) : labBody(c)),
  ].filter(Boolean);
}

function openCard(id) {
  const top = root.querySelector('nav')?.scrollTop ?? 0; // keep the list where it was
  show({ name: 'desk', id });
  root.querySelector('nav').scrollTop = top;
  root.querySelector('[aria-current]').scrollIntoView({ block: 'nearest' });
}

const openLab = (id) => (wide.matches ? openCard(id) : show({ name: 'lab', id, back: view }));

const allCards = () => wide.matches && h('button', { type: 'button', class: 'line all', onclick: () => openCard(deck.order[0]) },
  h('span', { class: 'strong' }, '전체 카드 보기', h('small', {}, '진도, 이론, 실험을 한곳에서 봐요')), icon('next'));

// How far all the planned cards have come: one bar and its legend.
function totals() {
  const { sure, learning } = srs.summary(state, deck.order);
  const pct = (n) => `width:${(n / deck.total) * 100}%`;
  const label = (cls, text, n) => h('span', {}, h('i', { class: cls, 'aria-hidden': 'true' }), `${text} `, h('b', {}, String(n)));
  return [
    h('div', { class: 'split', 'aria-hidden': 'true' },
      sure > 0 && h('div', { class: 'sure', style: pct(sure) }), learning > 0 && h('div', { class: 'learning', style: pct(learning) }), h('div', { class: 'rest' })),
    h('p', { class: 'legend' }, label('sure', '확실함', sure), label('learning', '공부 중', learning), label('rest', '아직 안 봄', deck.total - sure - learning)),
  ];
}

// ---------- screens ----------

const stageText = (n) => {
  const s = deck.stages[n];
  return `${n + 1}단계 ${s.title}, ${s.cards.length}장 중 ${learnedIn(s)}장 배웠어요.`;
};

const GOAL = 30; // seconds; a target to speak within, never a limit

const screens = {
  // Shown before today's first card, and whenever the user leaves a card. The card waits where it was.
  home() {
    const { queue, pos } = state.session;
    const resumed = begun(state.session);
    const left = queue.slice(pos);
    const fresh = left.find((q) => q.kind === 'new');
    const daily = left.some((q) => q.kind !== 'extra');
    const deep = srs.meters(state);
    return [
      h('main', { class: 'start' }, safariNotice(), character('idle'),
        h('p', { class: 'meta' }, `${srs.dayNumber(state, today())}일째${deep ? ` · 수심 ${deep}m` : ''}`),
        h('h1', {}, resumed ? `${left.length}장 남았어요` : `오늘 ${left.length}장, 약 ${srs.minutes(left)}분`),
        daily && h('p', { class: 'muted' }, `${resumed ? `약 ${srs.minutes(left)}분이면 끝나고, ` : ''}마치면 수심 ${deep + srs.METERS}m로 내려가요.`),
        fresh ? [h('h2', {}, '오늘 배울 것'), h('p', { class: 'strong' }, card(fresh.id).question), h('p', { class: 'hint' }, stageText(stageOf(fresh.id)))]
          : daily && [h('h2', {}, '오늘은 복습만 해요'), h('p', { class: 'strong' }, left.map((q) => card(q.id).title).join(', '))],
        !state.firstDay && [h('h2', {}, '이렇게 해요'), h('p', {}, '한 화면을 읽고, 가린 다음 말해봐요. 내일부터는 배운 것을 짧게 복습해요.')],
        allCards()),
      foot('', null, btn(resumed ? '이어하기' : '시작하기', () => go({ started: true }), 'main')),
    ];
  },

  // A new card: read one screen, hide it, say it, compare.
  learn() {
    const { id } = item();
    const c = card(id);
    return [
      h('main', { class: 'learn' }, h('p', { class: 'meta' }, place(id)), h('h1', { class: 'small' }, c.question), briefBody(c),
        h('button', { type: 'button', class: 'link', onclick: () => show({ name: 'peek', id, open: true }) }, '더 자세한 설명')),
      foot('', null, btn('가리고 말해보기', () => go({ phase: 'recall' }), 'main')),
    ];
  },

  recall() {
    const c = card(item().id);
    return [
      h('main', { class: 'ask' }, h('p', { class: 'meta' }, c.topic), h('h1', {}, c.question),
        h('p', { class: 'muted', style: 'margin-top:12px' }, '방금 본 내용을 내 말로 말해보세요.')),
      foot('lead', null, btn('다시 보기', () => go({ phase: 'learn' })), btn('답 보기', () => go({ phase: 'recallAnswer' }), 'main')),
    ];
  },

  recallAnswer() {
    const { queue, pos } = state.session;
    const c = card(item().id);
    return [
      h('main', {}, h('h1', { class: 'small' }, c.question), answerText(c),
        h('p', { class: 'muted' }, '면접에서는 이렇게 말하면 돼요. 외우지 않아도 괜찮아요. 내일 짧게 다시 물어볼게요.')),
      foot('lead', null, btn('다시 보기', () => go({ phase: 'learn' })), btn(pos + 1 < queue.length ? '다음' : '오늘 끝내기', finishLearning, 'main')),
    ];
  },

  // A review, or "하나 더": one question, two buttons.
  question() {
    const c = card(item().id);
    const f = followOf(item());
    const next = btn('답 보기', () => go({ phase: 'answer' }), 'main');
    if (f != null) return [h('main', { class: 'ask' }, h('p', { class: 'meta' }, `${c.topic} · ${c.title}`), h('h1', { class: 'ask' }, c.follow[f].q)), foot('', null, next)];
    const time = h('span', {}, '0초');
    const fill = h('div');
    ticking = setInterval(() => {
      const s = (Date.now() - shownAt) / 1000;
      time.textContent = `${Math.floor(s)}초`;
      fill.style.width = `${Math.min(100, (s / GOAL) * 100)}%`;
    }, 1000);
    return [
      h('main', { class: 'ask' }, h('p', { class: 'meta' }, `${c.topic} · 마지막 확인`), h('h1', {}, c.question)),
      foot('', h('div', { class: 'timer', 'aria-hidden': 'true' }, h('div', { class: 'track' }, fill), h('p', {}, time, h('span', {}, `목표 ${GOAL}초`))), next),
    ];
  },

  answer() {
    const { id, kind } = item();
    const c = card(id);
    const f = followOf(item());
    const extra = kind === 'extra';
    const days = extra ? 0 : srs.goodDays(state.cards[id], today());
    return [
      h('main', {},
        f == null
          ? [h('h1', { class: 'small' }, c.question), answerText(c), h('h2', {}, '이 말이 들어갔나요?'), h('ul', { class: 'words' }, c.keywords.map((k) => h('li', {}, k)))]
          : [h('h1', { class: 'small' }, c.follow[f].q), h('p', { class: 'key' }, h('small', {}, '이걸 말했으면 됐어요'), c.follow[f].key), h('p', {}, c.follow[f].a)],
        h('button', { type: 'button', class: 'link', onclick: () => show({ name: 'peek', id }) }, '개념 다시 보기')),
      foot('', null, btn('막힘', () => grade('again'), '', extra ? '다음에 다시' : '내일 다시'),
        btn('말했음', () => grade('good'), '', extra ? '한 단계 깊게' : days ? `${days}일 뒤에` : '확실함')),
    ];
  },

  done() {
    const t = today();
    const { queue } = state.session;
    const day = state.days[t];
    const empty = !day && queue.length === 0 && !srs.studyDays(state)[t];
    const base = state.lastBackup ?? state.firstDay;
    const needBackup = base && srs.addDays(base, 7) <= t;
    const stuck = srs.stuckOn(state, deck.order, t);
    const extra = srs.pickExtra(state, deck.order, t, (id) => card(id).follow.length);
    const lab = srs.pickLab(state, deck.order, (id) => !!card(id).lab);
    const deep = srs.meters(state);
    const more = extra && btn('하나 더', () => { queue.push(extra); go({ started: true, phase: 'question' }); }, '', `${card(extra.id).title}, 더 깊은 질문`);
    return [
      h('main', { class: 'done' }, character(empty ? 'rest' : 'happy'),
        empty ? h('h1', {}, '오늘은 할 카드가 없어요') : [h('p', { class: 'meta' }, '오늘 끝'), h('h1', {}, '수심 ', meterCount(deep), 'm')],
        day?.sec > 0 && h('p', { class: 'muted' }, `${day.cards}장, ${niceTime(day.sec)} 걸렸어요.`),
        h('p', { class: 'muted' }, planText('내일은', srs.preview(state, deck.order, t)) || '내일은 쉬어도 돼요.'),
        srs.summary(state, deck.order).unseen === 0 && h('p', { class: 'muted' }, `지금 준비된 카드 ${deck.order.length}개를 모두 배웠어요. 새 카드가 추가되면 이어서 나와요.`),
        needBackup && h('p', { class: 'notice', style: 'margin-top:14px' }, `${state.lastBackup ? '백업한 지 7일이 지났어요.' : '아직 백업하지 않았어요.'} 설정에서 진도를 저장해 두세요.`),
        stuck.length > 0 && [h('h2', {}, '오늘 막힌 질문'), stuck.map(({ id, follow }) => h('button', { type: 'button', class: 'line', onclick: () => show({ name: 'peek', id }) },
          h('span', { class: 'strong' }, h('small', {}, card(id).title), follow == null ? card(id).question : card(id).follow[follow].q), icon('next')))],
        lab && [h('h2', {}, '배운 것을 직접 해보기'), h('p', { class: 'strong' }, card(lab).lab.title), h('p', { class: 'hint' }, '여유 있는 날에만 해도 돼요. 안 해도 쌓이지 않아요.')],
        allCards()),
      foot('', null, more, lab && btn('직접 해보기', () => openLab(lab), 'main', `${card(lab).title}, ${wide.matches ? '' : 'PC에서 '}${card(lab).lab.minutes}분`),
        !more && !lab && btn('내 진도 보기', () => show({ name: 'progress' }))),
    ];
  },
};

const THEME_NAMES = { auto: '자동', light: '라이트', dark: '다크' };

function applyTheme() {
  const theme = state.settings.theme ?? 'auto';
  document.documentElement.dataset.theme = theme;
  // the strip behind the iPhone clock follows the same choice
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    m.content = (theme === 'auto' ? m.media.includes('dark') : theme === 'dark') ? '#0e1329' : '#ffffff';
  }
}

function settingsScreen() {
  const pending = view.pending;
  const source = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  return [
    subHeader('설정', view.back),
    h('main', {},
      h('h2', { style: 'margin-top:0', id: 'theme-title' }, '화면 모드'),
      h('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': 'theme-title' }, srs.THEMES.map((t) => h('label', {},
        h('input', { type: 'radio', name: 'theme', value: t, checked: (state.settings.theme ?? 'auto') === t, onchange: () => { state.settings.theme = t; save(); applyTheme(); } }), THEME_NAMES[t]))),
      h('p', { class: 'hint' }, '자동은 아이폰 설정을 따라가요.'),
      h('h2', {}, '기록'),
      h('div', { class: 'line' }, h('span', {}, '진도 백업', h('small', {}, state.lastBackup ? `마지막 백업 ${niceDay(state.lastBackup)}` : '아직 백업하지 않았어요')),
        h('button', { type: 'button', class: 'act', onclick: backup }, '저장')),
      h('div', { class: 'line' }, h('span', {}, '진도 복원'),
        h('label', { class: 'file act' }, '파일 선택', h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', onchange: pickBackup }))),
      pending && h('div', { class: 'notice', style: 'margin-top:14px' },
        h('p', {}, `카드 ${Object.keys(pending.cards).length}개의 기록으로 바꿀까요? 지금 기록(카드 ${Object.keys(state.cards).length}개)은 사라져요.`),
        h('div', { class: 'row' }, btn('취소', () => show({ ...view, pending: null })), btn('바꾸기', restore, 'main'))),
      h('h2', {}, '출처'),
      h('p', { class: 'hint' }, '질문은 ', source('https://github.com/ksundong/backend-interview-question', 'ksundong/backend-interview-question'),
        '(CC BY-NC 2.0 KR)을 바탕으로 했고, 답과 설명은 공식 문서를 참고해 새로 썼어요.'),
      h('p', { class: 'hint', style: 'margin-top:8px' }, '더 읽을 글은 ', source('https://github.com/Integerous/goQuality-dev-contents', 'Integerous/goQuality-dev-contents'), '(MIT)에서 골랐어요.'),
      resetSection()),
  ];
}

const niceDay = (key) => `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일`;

function whenText(c, t) {
  if (c.done) return '복습 끝';
  if (c.relearn) return '차례가 되면 다시 배워요';
  if (c.due <= t) return '오늘 복습';
  return c.due === srs.addDays(t, 1) ? '내일 복습' : `${niceDay(c.due)} 복습`;
}

function progressScreen() {
  const t = today();
  const days = srs.studyDays(state);
  const average = srs.averageTime(state);
  const recent = Array.from({ length: 14 }, (_, i) => srs.addDays(t, i - 13));
  const most = Math.max(1, ...recent.map((d) => days[d] ?? 0));
  const reached = (id) => (state.cards[id].next ?? 0) / card(id).follow.length;
  const seen = deck.order.filter((id) => state.cards[id]).sort((a, b) => reached(a) - reached(b));
  return [
    subHeader('내 진도'),
    h('main', {},
      h('h1', {}, `수심 ${srs.meters(state)}m`),
      h('p', { class: 'meta' }, state.firstDay ? `${srs.dayNumber(state, t)}일째예요. 하루를 마칠 때마다 ${srs.METERS}m씩 내려가고, 쉬어도 줄지 않아요.` : '첫 카드를 배우면 기록이 시작돼요.'),
      totals(),
      h('p', { class: 'hint', style: 'margin-top:8px' }, '확실함은 배운 지 15일쯤 뒤에도 30초로 설명한 카드예요.'),
      h('h2', {}, '최근 2주, 하루에 푼 카드'),
      h('ol', { class: 'days' }, recent.map((d) => h('li', { class: `${days[d] ? 'on' : ''}${d === t ? ' now' : ''}`, 'aria-label': `${niceDay(d)}, ${days[d] ? `카드 ${days[d]}개` : '공부 안 함'}` },
        days[d] ? String(days[d]) : '·', h('i', { style: `height:${days[d] ? Math.round((days[d] / most) * 44) : 2}px` })))),
      h('p', { class: 'hint between', style: 'min-height:0' }, h('span', {}, niceDay(recent[0])), h('span', {}, '오늘')),
      average && h('p', { class: 'hint', style: 'margin-top:8px' }, `최근에는 하루 평균 ${niceTime(average)} 걸렸어요.`),
      seen.length > 0 && [h('h2', {}, '얕은 카드부터'), seen.map((id) => {
        const c = state.cards[id];
        const total = card(id).follow.length;
        return h('button', { type: 'button', class: 'line', onclick: () => show({ name: 'peek', id, back: { name: 'progress' } }) },
          h('span', { class: 'strong' }, card(id).title, h('small', {}, `${c.sure ? '확실함 · ' : ''}${whenText(c, t)}`)),
          h('span', { class: 'end' }, `깊이 ${c.next ?? 0} / ${total}`, depth(c.next ?? 0, total)));
      })],
      h('h2', {}, '배우는 순서'), deck.stages.map((s, n) => h('div', { class: 'line stage' },
        h('span', {}, `${n + 1}단계 ${s.title}`, h('small', {}, s.cards.map((id) => card(id).title).join(' · '))),
        h('span', { class: 'end' }, `${learnedIn(s)} / ${s.cards.length}`)))),
  ];
}

const asBackup = () => JSON.stringify({ app: 'cs-card', saved: today(), state: { ...state, session: null } });

async function backup() {
  const text = asBackup();
  const name = `susim-${today()}`;
  const touch = matchMedia('(pointer: coarse)').matches;
  const file = [new File([text], `${name}.json`, { type: 'application/json' }), new File([text], `${name}.txt`, { type: 'text/plain' })]
    .find((f) => touch && navigator.canShare?.({ files: [f] }));
  try {
    if (file) await navigator.share({ files: [file] });
    else {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      h('a', { href: url, download: `${name}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
  } catch (e) {
    if (e.name !== 'AbortError') toast('백업을 저장하지 못했어요. 다시 시도해 주세요.');
    return;
  }
  state.lastBackup = today();
  save();
  render();
  toast('백업을 저장했어요.');
}

async function pickBackup(e) {
  const f = e.target.files[0];
  if (!f) return;
  try { view = { ...view, name: 'settings', pending: srs.parseBackup(await f.text()) }; render(); }
  catch (err) { e.target.value = ''; toast(err.message); }
}

// Replace the whole record and go back to the first screen.
function replaceState(next, done) {
  state = next;
  undo = null;
  applyTheme();
  view = { name: 'today' };
  ensureSession();
  save();
  render();
  toast(done);
}

// experiment notes live on the computer, so a phone's backup must not erase them
const restore = () => replaceState({ ...view.pending, lastBackup: today(), labs: { ...view.pending.labs, ...state.labs } }, '진도를 복원했어요.');

function keptRecord() {
  try { return srs.parseBackup(localStorage.getItem(KEPT_KEY)); } catch { return null; }
}

// Keep the current record aside. False when it could not be stored, so nothing is erased without a copy.
function keepRecord() {
  try { localStorage.setItem(KEPT_KEY, asBackup()); return true; }
  catch { toast('지금 기록을 보관하지 못해서 그대로 뒀어요.'); return false; }
}

function reset() {
  if (keepRecord()) replaceState(srs.startAgain(state), '처음부터 다시 시작해요.');
}

// The two records change places, so this can be undone the same way.
function bringBack() {
  const old = keptRecord();
  if (Object.keys(state.cards).length === 0) localStorage.removeItem(KEPT_KEY);
  else if (!keepRecord()) return;
  replaceState({ ...old, settings: state.settings, labs: { ...old.labs, ...state.labs } }, '지운 기록을 되살렸어요.');
}

// Ask first, right where the button was.
function ask(name) {
  show({ ...view, pending: null, ask: name });
  root.querySelector('.ask')?.scrollIntoView({ block: 'center' });
}

const amount = (s) => `카드 ${Object.keys(s.cards).length}개, 수심 ${srs.meters(s)}m`;

function resetSection() {
  const old = keptRecord();
  const empty = Object.keys(state.cards).length === 0;
  const confirm = (text, label, action) => h('div', { class: 'notice ask', style: 'margin-top:14px' }, h('p', {}, text),
    h('div', { class: 'row' }, btn('취소', () => ask(null)), btn(label, action, 'main')));
  return [
    h('h2', {}, '처음부터'),
    h('div', { class: 'line' }, h('span', {}, '처음부터 다시 시작', h('small', {}, empty ? '아직 지울 기록이 없어요' : `지금 기록: ${amount(state)}`)),
      !empty && h('button', { type: 'button', class: 'act', onclick: () => ask('reset') }, '지우기')),
    view.ask === 'reset' && confirm('이 기기의 카드 진도와 복습 날짜, 수심을 지우고 1단계 첫 카드부터 시작할까요? 실험에 적은 내용은 남아요.', '다시 시작', reset),
    old && h('div', { class: 'line' }, h('span', {}, '지운 기록 되살리기', h('small', {}, `지우기 전 기록: ${amount(old)}`)),
      h('button', { type: 'button', class: 'act', onclick: () => ask('bringBack') }, '되살리기')),
    old && view.ask === 'bringBack' && confirm(empty ? '지우기 전 기록으로 돌아갈까요?' : '지우기 전 기록으로 돌아갈까요? 지금 기록은 대신 여기에 보관해요.', '되살리기', bringBack),
  ];
}

// ---------- render ----------

function render() {
  clearInterval(ticking);
  shownAt = Date.now();
  mascot?.destroy();
  mascot = null;
  document.querySelector('.toast')?.remove();
  let parts;
  if (view.name === 'settings') parts = settingsScreen();
  else if (view.name === 'progress') parts = progressScreen();
  else if (view.name === 'desk') parts = deskScreen();
  else if (view.name === 'lab') parts = [subHeader('직접 해보기', view.back), h('main', { class: 'lab-read' }, labBody(card(view.id)))];
  else if (view.name === 'peek') parts = [subHeader('공부하기', view.back), h('main', {}, peekBody(card(view.id), view.open))];
  else {
    const s = state.session;
    const phase = s.pos >= s.queue.length ? 'done' : !s.started ? 'home' : s.phase;
    if (!screens[phase]) return nextCard(); // a screen that an older version saved
    parts = [phase === 'home' || phase === 'done' ? homeHeader(phase === 'done') : cardHeader(), ...screens[phase]()];
  }
  root.className = view.name === 'desk' ? 'desk' : '';
  // the address names the open card, so a reload or a link sent from the phone comes back to it
  const hash = view.name === 'desk' ? `#${view.id}` : '';
  if (location.hash !== hash) history.replaceState(null, '', hash || location.pathname);
  root.replaceChildren(...parts);
  const canvas = root.querySelector('canvas.mascot');
  if (canvas) {
    try { mascot = createCharacter(canvas, { mood: canvas.dataset.mood }); } catch { /* the page works without it */ }
    if (!mascot) canvas.remove();
  }
  const main = root.querySelector('main');
  main.tabIndex = -1;
  main.focus({ preventScroll: true });
}

async function start() {
  const get = async (f) => {
    // ask the server every time, so new cards are never mixed with ones the phone remembered
    const r = await fetch(`cards/${f}.json`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(f);
    return r.json();
  };
  const order = await get('order');
  const cards = (await Promise.all(order.files.map(get))).flat();
  deck = { stages: order.stages, order: order.stages.flatMap((s) => s.cards), total: order.total, byId: new Map(cards.map((c) => [c.id, c])) };
  state = load();
  applyTheme();
  ensureSession();
  const followLink = () => {
    const id = location.hash.slice(1);
    if (wide.matches && deck.byId.has(id)) view = { name: 'desk', id };
    render();
  };
  followLink();
  addEventListener('hashchange', followLink);
  addEventListener('storage', follow);
  wide.addEventListener('change', () => {
    if (view.name === (wide.matches ? 'lab' : 'desk')) { // the same card in the other layout
      if (card(view.id).lab) openLab(view.id); else show({ name: 'peek', id: view.id });
    } else render();
  });
  navigator.storage?.persist?.().catch(() => {});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { lap(); save(); return; }
    shownAt = Date.now();
    if (ensureSession()) { if (!EXPERIMENT.includes(view.name)) show({ name: 'today' }); }
    else if (mascot?.lost()) render(); // iOS may drop the drawing while the app is in the background
  });
}

start().catch(() => {
  root.replaceChildren(h('main', { class: 'center' }, h('h1', {}, '카드를 불러오지 못했어요'),
    h('p', { class: 'muted', style: 'margin:10px 0 20px' }, '인터넷 연결을 확인하고 다시 열어 주세요.'), btn('다시 시도', () => location.reload(), 'main')));
});
