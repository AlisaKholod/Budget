import test from 'node:test';
import assert from 'node:assert/strict';
import { shoppingList, fmtQty, stars } from '../js/logic.js';
import { RECIPES, GROUP_ORDER, MEALS } from '../js/recipes.js';

const R = [
  { id: 'a', name: 'А', ing: [['Яйца', 2, 'шт.', 'Молочное и яйца'], ['Картофель', 600, 'г', 'Овощи и зелень'], ['Соль', null, '', 'Специи и масло']] },
  { id: 'b', name: 'Б', ing: [['яйца', 3, 'шт.', 'Молочное и яйца'], ['Картофель', 4, 'шт.', 'Овощи и зелень'], ['Соль', 1, 'ч. л.', 'Специи и масло']] },
];

test('shoppingList складывает одинаковые продукты и учитывает кратность', () => {
  const g = shoppingList({ a: 2, b: 1 }, R, GROUP_ORDER);
  assert.deepEqual(g.map((x) => x.name), ['Овощи и зелень', 'Молочное и яйца', 'Специи и масло']);
  const eggs = g[1].items;
  assert.equal(eggs.length, 1);
  assert.equal(eggs[0].q, 7);
  assert.deepEqual(eggs[0].from, ['А', 'Б']);
  const potato = g[0].items.map((i) => fmtQty(i.q, i.u));
  assert.deepEqual(potato.sort(), ['1,2 кг', '4 шт.']); // разные единицы не смешиваем
});

test('shoppingList: невыбранные рецепты не попадают, «по вкусу» помечается', () => {
  assert.deepEqual(shoppingList({}, R), []);
  const g = shoppingList({ a: 1 }, R, GROUP_ORDER);
  const salt = g.find((x) => x.name === 'Специи и масло').items[0];
  assert.equal(fmtQty(salt.q, salt.u, salt.any), 'по вкусу');
});

test('fmtQty и stars', () => {
  assert.equal(fmtQty(0.7, 'л'), '700 мл');
  assert.equal(fmtQty(1.5, 'л'), '1,5 л');
  assert.equal(fmtQty(0.25, 'пучка'), '0,25 пучка');
  assert.equal(stars(4), '★★★★☆');
});

test('данные рецептов корректны', () => {
  const ids = new Set();
  for (const r of RECIPES) {
    assert.ok(!ids.has(r.id), 'повтор id ' + r.id);
    ids.add(r.id);
    assert.ok(MEALS.includes(r.meal), r.id + ': тип блюда');
    assert.ok(Number.isInteger(r.score) && r.score >= 1 && r.score <= 5, r.id + ': оценка');
    assert.ok(r.why && r.steps.length && r.ing.length, r.id + ': пустые поля');
    for (const i of r.ing) assert.ok(GROUP_ORDER.includes(i[3]), r.id + ': группа ' + i[3]);
  }
});
