import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => JSON.parse(readFileSync(new URL(`../cards/${f}.json`, import.meta.url)));
const deck = read('order');
const cards = deck.files.flatMap(read);
const order = deck.stages.flatMap((s) => s.cards);
const byId = new Map(cards.map((c) => [c.id, c]));

test('순서 목록과 카드가 정확히 맞는다', () => {
  assert.equal(byId.size, cards.length, '중복 id');
  assert.deepEqual([...order].sort(), [...byId.keys()].sort());
});

test('단계마다 제목과 카드가 있다', () => {
  for (const s of deck.stages) assert.ok(s.title.trim() && s.cards.length);
  assert.ok(deck.total >= order.length);
});

test('먼저 알아야 하는 카드가 앞에 온다', () => {
  for (const c of cards) for (const id of c.before) {
    assert.ok(byId.has(id), id);
    assert.ok(order.indexOf(id) < order.indexOf(c.id), `${id} → ${c.id}`);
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
    if (c.lab) {
      for (const k of ['title', 'need', 'watch', 'guess', 'explain', 'compare']) assert.ok(c.lab[k]?.trim(), k);
      assert.ok(c.lab.minutes >= 5 && c.lab.minutes <= 15);
      for (const s of [...c.lab.steps, ...c.lab.again.steps, c.lab.result]) assert.ok(s.p.length && (!s.code || s.code.length));
      assert.ok(c.lab.learned.length >= 2 && c.lab.learned.every((r) => r.length === 2 && r.every((t) => t.trim())), 'learned');
      assert.ok(c.lab.again.h.trim() && c.lab.reread.note.trim() && c.lab.reread.parts.length);
      for (const p of c.lab.reread.parts) assert.ok(c.study.sections.some((s) => s.h === p), p);
      for (const m of c.lab.more) assert.ok(m.q.trim() && m.a.trim());
    }
    for (const l of c.links) { assert.ok(l.t); assert.match(l.u, /^https:\/\//); }
  });
}
