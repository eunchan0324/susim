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

test('하루 3개는 서로 다른 분야다', () => {
  for (let i = 0; i < deck.order.length; i += 3) {
    const topics = deck.order.slice(i, i + 3).map((id) => byId.get(id).topic);
    assert.equal(new Set(topics).size, topics.length, topics.join());
  }
});

for (const c of cards) {
  test(`카드 형식: ${c.id}`, () => {
    for (const k of ['topic', 'title', 'question']) assert.ok(c[k]?.trim(), k);
    assert.ok(c.answer.length >= 3 && c.answer.length <= 5);
    assert.ok(c.keywords.length >= 3 && c.keywords.length <= 5);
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
