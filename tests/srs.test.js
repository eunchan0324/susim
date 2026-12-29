import test from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../srs.js';

const D = '2026-12-22';
const ids = (n) => Array.from({ length: n }, (_, i) => `c-${i}`);
// Learn on day D, then answer each review on its due date.
const run = (steps) => {
  let c = s.learnCard(D), day = D;
  for (const r of steps) { day = c.due; c = s.gradeCard(c, r, day); }
  return { c, day };
};

test('하루는 새벽 4시에 바뀐다', () => {
  assert.equal(s.dayKey(new Date(2026, 11, 23, 3, 59)), '2026-12-22');
  assert.equal(s.dayKey(new Date(2026, 11, 23, 4, 0)), '2026-12-23');
});

test('날짜 더하기는 월과 연도를 넘긴다', () => {
  assert.equal(s.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(s.addDays('2028-02-28', 1), '2028-02-29');
});

test('배운 뒤 1, 5, 15일째에 나오고, 세 번 말하면 확실함', () => {
  assert.equal(run([]).c.due, s.addDays(D, 1));
  assert.equal(run(['good']).c.due, s.addDays(D, 5));
  assert.equal(run(['good', 'good']).c.due, s.addDays(D, 15));
  const { c, day } = run(['good', 'good', 'good']);
  assert.equal(day, s.addDays(D, 15));
  assert.deepEqual([c.sure, c.done, c.due], [true, true, null]);
});

test('복습마다 다른 질문: 꼬리질문 1, 꼬리질문 2, 본 질문', () => {
  assert.equal(s.askedFollow(run([]).c), 0);
  assert.equal(s.askedFollow(run(['good']).c), 1);
  assert.equal(s.askedFollow(run(['good', 'good']).c), null);
});

test('막히면 내일 같은 질문이 다시 나온다', () => {
  const { c, day } = run(['good', 'again']);
  assert.equal(c.due, s.addDays(day, 1));
  assert.equal(s.askedFollow(c), 1);
  assert.equal(s.askedFollow(s.gradeCard(c, 'good', c.due)), null);
});

test('마지막 복습에서 막히면, 다음 날 말해도 10일을 다시 기다려야 확실함', () => {
  const { c, day } = run(['good', 'good', 'again', 'good']);
  assert.equal(c.sure, false);
  assert.equal(c.due, s.addDays(day, 10));
  assert.equal(s.gradeCard(c, 'good', c.due).sure, true);
});

test('채점은 원래 값을 바꾸지 않는다 (되돌리기용)', () => {
  const c = s.learnCard(D);
  const copy = structuredClone(c);
  s.gradeCard(c, 'good', D); s.gradeCard(c, 'again', D); s.gradeExtra(c, 2, 'again', D); s.gradeExtra(c, 2, 'good', D);
  assert.deepEqual(c, copy);
});

test('버튼에 적힌 날짜는 실제 복습일과 같다', () => {
  let c = s.learnCard(D);
  const shown = [];
  while (!c.done) { shown.push(s.goodDays(c, c.due)); c = s.gradeCard(c, 'good', c.due); }
  assert.deepEqual(shown, [4, 10, null]);
});

test('하루는 최대 4장: 복습 3장까지는 새 개념 1개가 함께 나온다', () => {
  const st = s.newState();
  const order = ids(10);
  assert.deepEqual(s.buildSession(st, order, D).queue, [{ id: 'c-0', kind: 'new' }]);
  assert.equal(s.buildSession(st, order, D).phase, 'learn');
  for (let i = 0; i < 3; i++) st.cards[`c-${i}`] = s.learnCard(D);
  const { queue, phase } = s.buildSession(st, order, s.addDays(D, 1));
  assert.deepEqual(queue.map((q) => q.kind), ['review', 'review', 'review', 'new']);
  assert.equal(phase, 'question');
});

test('며칠 쉬어서 복습이 밀려도 4장이고, 오래 밀린 것부터 나온다', () => {
  const st = s.newState();
  for (let i = 0; i < 9; i++) st.cards[`c-${i}`] = { ...s.learnCard(D), due: s.addDays(D, 9 - i) };
  const { queue } = s.buildSession(st, ids(20), s.addDays(D, 30));
  assert.deepEqual(queue.map((q) => q.id), ['c-8', 'c-7', 'c-6', 'c-5']);
  assert.ok(queue.every((q) => q.kind === 'review'));
});

test('같은 날 다시 만들면 남은 만큼만 준다', () => {
  const st = s.newState();
  for (let i = 0; i < 6; i++) st.cards[`c-${i}`] = s.learnCard(D);
  const day = s.addDays(D, 1);
  st.cards['c-0'] = s.gradeCard(st.cards['c-0'], 'good', day);
  assert.equal(s.buildSession(st, ids(10), day).queue.length, 3);
  for (let i = 1; i < 4; i++) st.cards[`c-${i}`] = s.gradeCard(st.cards[`c-${i}`], 'again', day);
  assert.equal(s.buildSession(st, ids(10), day).queue.length, 0);
});

test('오늘 새 개념을 배웠으면 다시 만들어도 또 주지 않는다', () => {
  const st = s.newState();
  st.cards['c-0'] = s.learnCard(D);
  assert.equal(s.buildSession(st, ids(5), D).queue.length, 0);
  assert.deepEqual(s.preview(st, ids(5), D), { fresh: 1, review: 1 });
});

test('매일 다 말하면 104개를 104일에 배우고, 하루 4장을 넘지 않는다', () => {
  const st = s.newState();
  const order = ids(104);
  let day = D, learned = 0;
  for (let d = 1; d <= 130; d++, day = s.addDays(day, 1)) {
    const { queue } = s.buildSession(st, order, day);
    assert.ok(queue.length <= s.DAILY);
    for (const { id, kind } of queue) {
      if (kind === 'new') { st.cards[id] = s.learnCard(day); learned = d; } else st.cards[id] = s.gradeCard(st.cards[id], 'good', day);
    }
  }
  assert.equal(learned, 104);
  assert.equal(s.summary(st, order).sure, 104);
});

test('자주 막혀도 새 개념이 완전히 끊기지 않는다', () => {
  const st = s.newState();
  const order = ids(104);
  let day = D, n = 0;
  for (let d = 1; d <= 60; d++, day = s.addDays(day, 1)) {
    for (const { id, kind } of s.buildSession(st, order, day).queue) {
      st.cards[id] = kind === 'new' ? s.learnCard(day) : s.gradeCard(st.cards[id], n++ % 3 === 0 ? 'again' : 'good', day);
    }
  }
  assert.ok(Object.keys(st.cards).length >= 30); // at least one every other day
});

test('예상 시간: 복습 3장과 새 개념 1개면 약 5분', () => {
  const r = { kind: 'review' };
  assert.equal(s.minutes([r, r, r, { kind: 'new' }]), 5);
  assert.equal(s.minutes([r]), 1);
});

test('하나 더: 앞의 꼬리질문 2개를 말한 카드만, 얕은 카드부터, 하루 한 번', () => {
  const st = s.newState();
  st.cards.a = { ...s.learnCard(D), next: 1 };
  st.cards.b = { ...s.learnCard(D), next: 3 };
  st.cards.c = { ...s.learnCard(D), next: 2 };
  const total = () => 5;
  assert.deepEqual(s.pickExtra(st, ['a', 'b', 'c'], D, total), { id: 'c', kind: 'extra', follow: 2 });
  st.cards.c = s.gradeExtra(st.cards.c, 2, 'again', D);
  assert.deepEqual([st.cards.c.next, st.cards.c.blocked, st.cards.c.due], [2, 2, s.addDays(D, 1)]);
  assert.equal(s.pickExtra(st, ['a', 'b', 'c'], D, total).id, 'b');
  assert.equal(s.pickExtra(st, ['a', 'b', 'c'], s.addDays(D, 1), total).id, 'c');
  st.cards.c = s.gradeExtra(st.cards.c, 2, 'good', D);
  assert.deepEqual([st.cards.c.next, st.cards.c.blocked], [3, null]);
  assert.equal(s.pickExtra(st, ['a'], D, total), null);
});

test('수심은 마친 날마다 10m, 쉬어도 줄지 않고 같은 날 두 번 세지 않는다', () => {
  const st = s.newState();
  s.finishDay(st, D, 4, 280);
  s.finishDay(st, D, 5, 900);
  s.finishDay(st, s.addDays(D, 9), 4, 320);
  assert.equal(s.meters(st), 20);
  assert.equal(st.days[D].sec, 280);
  assert.equal(s.averageTime(st), 300);
  assert.equal(s.averageTime(s.newState()), null);
});

test('며칠째는 공부한 날만 세고, 쉬어도 끊기지 않는다', () => {
  const st = s.newState();
  assert.equal(s.dayNumber(st, D), 1);
  st.cards.a = s.learnCard(D);
  st.cards.b = s.learnCard(D);
  assert.deepEqual(s.studyDays(st), { [D]: 2 });
  assert.equal(s.dayNumber(st, D), 1);
  assert.equal(s.dayNumber(st, s.addDays(D, 5)), 2);
});

test('오늘 막힌 질문은 물어본 그 질문으로 보여준다', () => {
  const st = s.newState();
  const day = s.addDays(D, 1);
  st.cards.a = s.gradeCard(s.learnCard(D), 'again', day);
  st.cards.b = s.gradeCard({ ...s.learnCard(D), stage: s.LAST }, 'again', day);
  st.cards.c = s.gradeCard(s.learnCard(D), 'good', day);
  st.cards.d = s.gradeExtra({ ...s.learnCard(D), next: 2 }, 2, 'again', day);
  const order = ['a', 'b', 'c', 'd'];
  assert.deepEqual(s.stuckOn(st, order, day), [{ id: 'a', follow: 0 }, { id: 'b', follow: null }, { id: 'd', follow: 2 }]);
  assert.deepEqual(s.stuckOn(st, order, s.addDays(day, 1)), []);
});

// A record as the first version of the app saved it.
const old = {
  version: 1, settings: { newPerDay: 3, theme: 'dark' }, firstDay: D, lastBackup: null,
  session: { date: '2026-12-23', queue: [{ id: 'a', kind: 'retry' }], pos: 0, phase: 'followAnswer' },
  cards: {
    a: { stage: 0, due: '2026-12-24', rewait: false, sure: false, done: false, next: 0, blocked: null, last: 'again', log: [[D, 'again'], [D, 'retry-good'], ['2026-12-23', 'again']] },
    b: { stage: 2, due: '2026-12-29', rewait: false, sure: false, done: false, next: 3, blocked: 3, last: 'good', log: [[D, 'good']] },
    c: { stage: 3, due: '2027-01-05', rewait: true, sure: false, done: false, next: 5, blocked: null, last: 'hard', log: [[D, 'hard']] },
    d: { stage: 4, due: '2027-02-05', rewait: false, sure: true, done: false, next: 5, blocked: null, last: 'good', log: [[D, 'good']] },
  },
};

test('예전 기록을 옮겨도 카드, 날짜, 기록이 그대로 남는다', () => {
  const st = s.migrate(old);
  assert.equal(st.settings.theme, 'dark');
  assert.equal(st.session, null);
  assert.deepEqual(Object.values(st.cards).map((c) => c.stage), [0, 1, 2, 2]);
  assert.deepEqual(['a', 'b', 'c'].map((id) => st.cards[id].due), ['2026-12-24', '2026-12-29', '2027-01-05']);
  assert.equal(st.cards.d.done, true);
  assert.deepEqual(st.cards.a.log, old.cards.a.log);
  assert.equal(st.cards.b.next, 3);
  assert.equal(s.meters(st), 20);
  assert.equal(s.dayNumber(st, '2026-12-29'), 3);
});

test('예전에 설명하지 못한 카드는 복습 대신 하루 한 장씩 다시 배운다', () => {
  const st = s.migrate(old);
  const order = ['a', 'e', 'b', 'c', 'd'];
  const day = '2026-12-29';
  assert.deepEqual(s.buildSession(st, order, day).queue, [{ id: 'b', kind: 'review' }, { id: 'a', kind: 'new' }]);
  st.cards.a = s.learnCard(day, st.cards.a);
  assert.equal(st.cards.a.relearn, undefined);
  assert.equal(st.cards.a.due, '2026-12-30');
  assert.equal(st.cards.a.log.length, 4);
  assert.deepEqual(s.buildSession(st, order, day).queue.map((q) => q.id), ['b']);
  assert.ok(s.buildSession(st, order, '2026-12-30').queue.some((q) => q.id === 'e' && q.kind === 'new'));
});

test('다시 배울 카드도 배우는 순서를 앞지르지 않는다', () => {
  const st = s.newState();
  st.cards.c = { ...s.learnCard('2026-12-22'), relearn: true };
  const fresh = (day) => s.buildSession(st, ['a', 'b', 'c', 'd'], day).queue.find((q) => q.kind === 'new').id;
  assert.equal(fresh('2026-12-29'), 'a');
  st.cards.a = s.learnCard('2026-12-29');
  assert.equal(fresh('2026-12-30'), 'b');
  st.cards.b = s.learnCard('2026-12-30');
  assert.equal(fresh('2026-12-31'), 'c');
  st.cards.c = s.learnCard('2026-12-31', st.cards.c);
  assert.equal(fresh('2027-01-01'), 'd');
});

test('백업은 그대로 복원되고, 예전 백업도 읽는다', () => {
  const st = { ...s.migrate(old), lastBackup: null };
  s.finishDay(st, '2026-12-29', 4, 250);
  st.cards.a = s.gradeCard(st.cards.a, 'again', '2026-12-29');
  const wrap = (state) => JSON.stringify({ app: 'cs-card', state });
  assert.deepEqual(s.parseBackup(wrap(st)), st);
  assert.deepEqual(s.parseBackup(wrap(old)), s.migrate(old));
});

test('이상한 백업 파일은 거절한다', () => {
  const card = (c, version = 2) => JSON.stringify({ app: 'cs-card', state: { version, cards: { a: c } } });
  for (const bad of ['', '{}', 'null', '[]', card({ stage: 3, due: D }), card({ stage: 5, due: D }, 1), card({ stage: 1, due: '내일' }), card(null)]) {
    assert.throws(() => s.parseBackup(bad), /백업 파일/, bad);
  }
});

test('모르는 화면 모드는 자동으로 돌아간다', () => {
  const back = (theme) => s.parseBackup(JSON.stringify({ app: 'cs-card', state: { ...s.newState(), settings: { theme } } })).settings.theme;
  assert.deepEqual([back('dark'), back('pink'), back(undefined)], ['dark', 'auto', 'auto']);
});

test('실험 메모도 백업되고, 이상한 값은 걸러진다', () => {
  const labs = { 'os-process-thread': { guess: '200만', actual: '1103592', why: '겹쳐서 사라진다', done: '2026-12-29', past: [] } };
  const back = (l) => s.parseBackup(JSON.stringify({ app: 'cs-card', state: { ...s.newState(), labs: l } })).labs;
  assert.deepEqual(back(labs), labs);
  assert.deepEqual(back(undefined), {});
  assert.deepEqual(back({ a: { guess: 1, why: 'x'.repeat(3000), done: 'soon' }, '<b>': {} }), { a: { guess: '', actual: '', why: 'x'.repeat(2000), done: null, past: [] } });
});

test('실험은 가장 최근에 배운 카드 하나만 추천한다', () => {
  const st = s.newState();
  const has = (id) => id !== 'c';
  const pick = () => s.pickLab(st, ['a', 'b', 'c', 'd'], has);
  assert.equal(pick(), null, '배운 카드가 없음');
  st.cards.a = s.learnCard('2026-12-28');
  st.cards.b = s.learnCard('2026-12-29');
  st.cards.c = s.learnCard('2026-12-30');
  assert.equal(pick(), 'b', '실험이 없는 c는 건너뜀');
  st.labs.b = { guess: '쓰다 만 메모', actual: '', why: '', done: null };
  assert.equal(pick(), 'b', '끝내지 않은 실험은 계속 추천');
  st.labs.b.done = '2026-12-30';
  assert.equal(pick(), 'a');
  st.cards.a.relearn = true;
  assert.equal(pick(), null, '다시 배울 카드는 아직');
});

test('다시 시작한 실험은 해본 것으로 남고, 지난 기록이 모두 백업된다', () => {
  const st = s.newState();
  st.cards.a = s.learnCard('2026-12-29');
  st.labs.a = { guess: '', actual: '', why: '', done: null, past: [
    { guess: '예상 1', actual: '결과 1', why: '이유 1', done: '2026-12-29' }, { guess: '예상 2', actual: '', why: '이유 2', done: '2026-12-30' }] };
  assert.equal(s.pickLab(st, ['a'], () => true), null);
  assert.deepEqual(s.parseBackup(JSON.stringify({ app: 'cs-card', state: st })).labs, st.labs);
});

test('처음부터 다시 시작하면 진도만 지워지고 실험 메모와 화면 모드는 남는다', () => {
  const st = { ...s.migrate(old), lastBackup: '2026-12-28' };
  s.finishDay(st, '2026-12-29', 4, 250);
  st.labs.a = { guess: '예상', actual: '결과', why: '이유', done: '2026-12-29', past: [] };
  const before = structuredClone(st);
  const again = s.startAgain(st);
  assert.deepEqual(again, { ...s.newState(), settings: { theme: 'dark' }, labs: st.labs });
  assert.equal(s.meters(again), 0);
  assert.equal(s.dayNumber(again, '2026-12-29'), 1);
  assert.deepEqual(s.buildSession(again, ['e', 'a'], '2026-12-29').queue, [{ id: 'e', kind: 'new' }], '같은 날에도 첫 카드부터');
  assert.deepEqual(st, before, '원래 기록은 바뀌지 않는다');
});
