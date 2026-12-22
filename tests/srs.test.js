import test from 'node:test';
import assert from 'node:assert/strict';
import * as s from '../srs.js';

const D = '2026-12-22';
const run = (steps) => {
  let c = null, day = D;
  for (const r of steps) { if (c) day = c.due; c = s.gradeCard(c, r, day); }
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

test('처음에 바로 설명하면 7일 뒤로 건너뛰고, 최소 21일에 확실함', () => {
  const a = run(['good']);
  assert.equal(a.c.due, '2026-12-29');
  const b = run(['good', 'good']);
  assert.equal(b.c.sure, false);
  const c = run(['good', 'good', 'good']);
  assert.equal(c.c.sure, true);
  assert.equal(c.day, s.addDays(D, 21));
});

test('처음에 몰랐으면 1, 3, 7, 14일을 거쳐 25일에 확실함, 30일 뒤 졸업', () => {
  const { c, day } = run(['again', 'good', 'good', 'good', 'good']);
  assert.equal(c.sure, true);
  assert.equal(day, s.addDays(D, 25));
  const end = run(['again', 'good', 'good', 'good', 'good', 'good']);
  assert.equal(end.c.done, true);
  assert.equal(end.c.due, null);
});

test('애매함은 단계를 지키고, 다음 날 맞혀도 간격을 건너뛰지 않는다', () => {
  const { c } = run(['good', 'good', 'hard']); // 14일 단계에서 애매함
  assert.equal(c.stage, 3);
  const next = s.gradeCard(c, 'good', c.due);
  assert.equal(next.sure, false);
  assert.equal(next.stage, 3);
  assert.equal(next.due, s.addDays(c.due, 14));
  assert.equal(s.gradeCard(next, 'good', next.due).sure, true);
});

test('확실한 카드도 모르면 처음부터, 확실함도 취소', () => {
  const { c } = run(['good', 'good', 'good', 'again']);
  assert.deepEqual([c.stage, c.sure, c.done], [0, false, false]);
});

test('채점은 원래 값을 바꾸지 않는다 (되돌리기용)', () => {
  const c = s.gradeCard(null, 'again', D);
  const copy = structuredClone(c);
  s.gradeCard(c, 'good', D); s.gradeRetry(c, 'good', D); s.gradeFollow(c, 0, 'blocked', 5);
  assert.deepEqual(c, copy);
});

test('오늘 마지막 연습은 일정을 바꾸지 않는다', () => {
  const c = s.gradeCard(null, 'again', D);
  const r = s.gradeRetry(c, 'good', D);
  assert.deepEqual([r.stage, r.due], [c.stage, c.due]);
});

test('꼬리질문: 막히면 끝나고 다음에는 바로 앞 질문부터', () => {
  let c = s.gradeCard(null, 'good', D);
  assert.equal(s.followStart(c, 5, false), 0);
  let r = s.gradeFollow(c, 0, 'answered', 5); assert.equal(r.nextIndex, 1);
  r = s.gradeFollow(r.card, 1, 'answered', 5); assert.equal(r.nextIndex, 2);
  r = s.gradeFollow(r.card, 2, 'blocked', 5); assert.equal(r.nextIndex, null);
  assert.equal(r.card.next, 2);
  assert.equal(s.followStart(r.card, 5, false), 1);
  assert.equal(s.followStart(r.card, 5, true), 0);
  r = s.gradeFollow(r.card, 1, 'answered', 5); assert.equal(r.card.blocked, 2);
  r = s.gradeFollow(r.card, 2, 'answered', 5); assert.equal(r.card.blocked, null);
});

test('꼬리질문: 끝까지 답하면 마지막 질문을 다시 확인한다', () => {
  const c = { ...s.gradeCard(null, 'good', D), next: 5 };
  assert.equal(s.gradeFollow(c, 4, 'answered', 5).nextIndex, null);
  assert.equal(s.followStart(c, 5, false), 4);
});

test('14일 복습을 통과한 날만 꼬리질문을 처음부터 묻는다', () => {
  const { c } = run(['good', 'good']);
  assert.equal(s.isFullRun(c, 'good'), true);
  assert.equal(s.isFullRun(c, 'hard'), false);
  assert.equal(s.isFullRun({ ...c, rewait: true }, 'good'), false);
  assert.equal(s.isFullRun(null, 'good'), false);
});

test('하루 목록: 오래 밀린 복습 먼저, 최대 12개, 새 질문은 쌓이지 않음', () => {
  const st = s.newState();
  const order = Array.from({ length: 30 }, (_, i) => `c-${i}`);
  for (let i = 0; i < 15; i++) st.cards[`c-${i}`] = { stage: 0, due: s.addDays(D, -i), done: false };
  const q = s.buildSession(st, order, s.addDays(D, 9)).queue;
  assert.equal(q.filter((x) => x.kind === 'review').length, 12);
  assert.equal(q[0].id, 'c-14');
  assert.deepEqual(q.slice(12).map((x) => x.id), ['c-15', 'c-16', 'c-17']);
});

test('같은 날 다시 만들어도 새 질문을 더 주지 않는다', () => {
  const st = s.newState();
  st.cards.a = s.gradeCard(null, 'good', D);
  const order = ['a', 'b', 'c', 'd', 'e'];
  assert.equal(s.buildSession(st, order, D).queue.length, 2);
  assert.equal(s.preview(st, order, D).fresh, 3);
});

test('며칠째는 공부한 날만 세고, 쉬어도 끊기지 않는다', () => {
  const st = s.newState();
  assert.equal(s.dayNumber(st, D), 1);
  st.cards.a = s.gradeRetry(s.gradeCard(null, 'again', D), 'good', D);
  st.cards.b = s.gradeCard(null, 'good', D);
  assert.deepEqual(s.studyDays(st), { [D]: 2 });
  assert.equal(s.dayNumber(st, D), 1);
  assert.equal(s.dayNumber(st, s.addDays(D, 5)), 2);
});

test('졸업한 카드는 나오지 않는다', () => {
  const st = s.newState();
  st.cards.a = { stage: 4, due: null, done: true };
  assert.equal(s.buildSession(st, ['a'], D).queue.length, 0);
});

test('백업은 그대로 복원되고, 이상한 파일은 거절한다', () => {
  const st = s.newState();
  st.cards['net-tcp-udp'] = s.gradeCard(null, 'again', D);
  const text = JSON.stringify({ app: 'cs-card', state: st });
  assert.deepEqual(s.parseBackup(text).cards, st.cards);
  for (const bad of ['', '{}', 'null', '[]', '{"app":"cs-card","state":{"version":1,"cards":{"a":{"stage":9,"due":"2026-01-01"}}}}',
    '{"app":"cs-card","state":{"version":1,"cards":{"a":{"stage":1,"due":"내일"}}}}']) assert.throws(() => s.parseBackup(bad), /백업 파일/);
});

test('매일 풀면 104개를 35일에 한 바퀴, 복습은 12개를 넘지 않는다', () => {
  const st = s.newState();
  const order = Array.from({ length: 104 }, (_, i) => `c-${i}`);
  let day = D, last = 0, max = 0;
  for (let d = 1; d <= 60; d++, day = s.addDays(day, 1)) {
    const q = s.buildSession(st, order, day).queue;
    max = Math.max(max, q.filter((x) => x.kind === 'review').length);
    if (q.some((x) => x.kind === 'new')) last = d;
    for (const { id, kind } of q) st.cards[id] = s.gradeCard(st.cards[id] ?? null, kind === 'new' ? 'again' : 'good', day);
  }
  assert.equal(last, 35);
  assert.ok(max <= 12);
});

test('막힌 질문은 최근 날짜부터, 막힌 꼬리질문의 번호와 함께', () => {
  const st = s.newState();
  st.cards.a = { ...s.gradeCard(null, 'good', '2026-12-20'), blocked: 2 };
  st.cards.b = s.gradeCard(null, 'again', '2026-12-21');
  st.cards.c = s.gradeCard(null, 'good', '2026-12-21');
  assert.deepEqual(s.stuckList(st, ['a', 'b', 'c', 'new']), [
    { id: 'b', follow: null, day: '2026-12-21' },
    { id: 'a', follow: 2, day: '2026-12-20' },
  ]);
});

test('버튼에 적힌 날짜는 실제 복습일과 같다', () => {
  assert.equal(s.goodDays(null, D), 7);
  let c = s.gradeCard(null, 'again', D);
  const shown = [];
  while (!c.done) { shown.push(s.goodDays(c, c.due)); c = s.gradeCard(c, 'good', c.due); }
  assert.deepEqual(shown, [3, 7, 14, 30, null]);
});

test('화면 모드는 백업에 남고, 모르는 값은 자동으로 돌아간다', () => {
  const back = (theme) => s.parseBackup(JSON.stringify({ app: 'cs-card', state: { ...s.newState(), settings: { newPerDay: 3, theme } } })).settings.theme;
  assert.equal(back('dark'), 'dark');
  assert.equal(back('pink'), 'auto');
  assert.equal(back(undefined), 'auto');
});
