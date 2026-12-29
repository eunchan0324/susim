import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => JSON.parse(readFileSync(new URL(`../cards/${f}.json`, import.meta.url)));
const deck = read('order');
const cards = deck.files.flatMap(read);
const byId = new Map(cards.map((c) => [c.id, c]));

test('순서 목록과 카드가 정확히 맞는다', () => {
  assert.equal(byId.size, cards.length, '중복 id');
  assert.deepEqual([...deck.order].sort(), [...byId.keys()].sort());
});

test('이틀 연속으로 같은 분야를 배우지 않는다', () => {
  for (let i = 1; i < deck.order.length; i++) assert.notEqual(byId.get(deck.order[i]).topic, byId.get(deck.order[i - 1]).topic, deck.order[i]);
});

test('먼저 알아야 하는 카드가 앞에 온다', () => {
  for (const [a, b] of [['net-tcp-udp', 'net-handshake'], ['net-tcp-udp', 'net-https'], ['os-process-thread', 'os-context-switch'], ['java-jvm', 'java-gc'], ['spring-di', 'spring-bean']]) {
    assert.ok(deck.order.indexOf(a) < deck.order.indexOf(b), `${a} → ${b}`);
  }
});

for (const c of cards) {
  test(`카드 형식: ${c.id}`, () => {
    for (const k of ['topic', 'title', 'question']) assert.ok(c[k]?.trim(), k);
    assert.ok(c.answer.length >= 3 && c.answer.length <= 5);
    assert.ok(c.keywords.length >= 3 && c.keywords.length <= 5);
    // the daily card has to fit on one phone screen
    assert.equal(c.brief.points.length, 3);
    for (const pair of c.brief.points) assert.ok(pair.length === 2 && pair.every((x) => x.trim()));
    assert.ok(c.brief.what.trim() && c.brief.example.trim());
    const size = [c.brief.what, c.brief.example, ...c.brief.points.flat()].join('').length;
    assert.ok(size <= 340, `요약이 너무 길어요: ${size}자`);
    assert.ok(c.study.pitfall?.trim());
    assert.ok(c.study.sections.length >= 3);
    assert.equal(c.study.sections[0].h, '먼저 알아둘 말');
    for (const s of c.study.sections) {
      assert.ok(s.h?.trim());
      assert.ok(s.p?.length || s.terms?.length || s.steps?.length || s.code?.length, s.h);
      for (const pair of [...(s.terms ?? []), ...(s.steps ?? [])]) assert.ok(pair.length === 2 && pair.every((x) => x.trim()), s.h);
    }
    if (c.study.table) for (const r of c.study.table.rows) assert.equal(r.length, c.study.table.head.length);
    assert.ok(c.follow.length >= 2 && c.follow.length <= 5);
    for (const f of c.follow) for (const k of ['q', 'key', 'a', 'why']) assert.ok(f[k]?.trim(), k);
    for (const l of c.links) { assert.ok(l.t); assert.match(l.u, /^https:\/\//); }
  });
}
