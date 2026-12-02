import * as L from './logic.js';
import * as S from './store.js';
import { RECIPES, MEALS, SOURCES, GROUP_ORDER, PANTRY_GROUPS, HOME_GROUPS } from './recipes.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') || /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u || '') ? u : '');

const today = new Date();
const nowIdx = L.monthIndex(today);
const OWNERS = ['Я', 'Муж', 'Даня'];
const WHEN = ['1–3 мес', '3–6 мес', '6–12 мес', 'Позже'];

const ui = {
  tab: 'home', recTab: 'list', meal: 'all', recSrc: 'all', recQ: '', recSort: 'score', kidOnly: false, country: 'IL', monthOff: 0, dtab: 'exp', showAll: false,
  shopTab: 'weeks', shopOff: 0, openWeek: null, owner: 'Я', wishView: 'list', sOwner: 'Я', sKind: 'Референс', sCat: '', onlySale: false, trip: null,
};

// ---------- Мелкие помощники ----------

const img = (url, label, cls = 'ph') => {
  const u = safeUrl(url);
  return u
    ? `<div class="${cls}"><img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer"></div>`
    : `<div class="${cls} empty" aria-hidden="true">${esc(String(label || '?').replace(/^\[/, '').charAt(0).toUpperCase())}</div>`;
};

const bar = (pct, over = false) => `<div class="bar"><div style="width:${Math.max(0, Math.min(100, pct))}%;background:${over ? 'var(--bad)' : 'var(--accent)'}"></div></div>`;
const badge = (text, kind = '') => `<span class="b ${kind}">${esc(text)}</span>`;

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
}

// ---------- Главная ----------

const SECTIONS = [
  ['budget', '💰', 'Бюджет', 'Израиль и Россия, план и факт'],
  ['shop', '🛒', 'Покупки', 'Недели, список и скидки'],
  ['recipes', '🥗', 'Рецепты', 'Выбрать блюда и собрать список'],
  ['wish', '🎁', 'Вишлист', 'Хотелки и накопления'],
  ['travel', '✈️', 'Путешествия', 'Поездки, жильё, маршруты'],
];

// Блоки главной. Пока это заголовки, содержимое добавим по пунктам.
const HOME_BLOCKS = [
  ['Деньги в этом месяце', 'Здесь появится короткая сводка бюджета.'],
  ['Покупки на неделю', 'Здесь будет план закупки и что осталось купить.'],
  ['Что готовим', 'Здесь будут выбранные рецепты на неделю.'],
  ['Ближайшая поездка', 'Здесь будет обратный отсчёт и бюджет поездки.'],
  ['Хотелки', 'Здесь будет прогресс накоплений.'],
  ['Заметки семьи', 'Место для общих напоминаний.'],
];

function greeting() {
  const h = today.getHours();
  return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
}

function viewHome() {
  const date = today.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  return `
  <section class="hero">
    <span class="hero-sun" aria-hidden="true"></span>
    <svg class="hero-art" viewBox="0 0 400 160" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 118 C70 84 130 94 200 112 S330 138 400 98 V160 H0Z" fill="#9CCFC4" opacity=".55"/>
      <path d="M0 138 C90 108 170 124 250 138 S360 150 400 128 V160 H0Z" fill="#4F46E5" opacity=".32"/>
    </svg>
    <div class="hero-txt"><span class="m cap">${esc(date)}</span><h2 class="hero-h">${greeting()}!</h2><span class="m">Наш дом: деньги, покупки, еда и планы</span></div>
  </section>
  <section class="home-sec"><h2 class="sec-h">Разделы</h2>
    <div class="tiles">${SECTIONS.map(([v, ic, t, d]) => `<button class="tile" data-act="nav" data-v="${v}"><span class="tile-ic" aria-hidden="true">${ic}</span><b>${t}</b><span class="m">${d}</span></button>`).join('')}</div>
  </section>
  <section class="home-sec"><h2 class="sec-h">Сводка</h2>
    <div class="blocks">${HOME_BLOCKS.map(([t, d]) => `<div class="c block"><h2>${esc(t)}</h2><div class="m">${esc(d)}</div></div>`).join('')}</div>
  </section>`;
}

// ---------- Рецепты ----------

// Выбор рецептов и «есть дома» хранятся на этом устройстве.
const REC_LS = 'budget.recipes.v1';
const rec = (() => {
  try { return Object.assign({ sel: {}, have: {} }, JSON.parse(localStorage.getItem(REC_LS) || '{}')); } catch (e) { return { sel: {}, have: {} }; }
})();
const saveRec = () => { try { localStorage.setItem(REC_LS, JSON.stringify(rec)); } catch (e) { /* хранилище недоступно */ } };
const recById = (id) => RECIPES.find((r) => r.id === id);
const selCount = () => Object.values(rec.sel).filter((k) => k > 0).length;

const scoreBadge = (n) => `<span class="stars s${n}" title="Полезность ${n} из 5" aria-label="Полезность ${n} из 5">${L.stars(n)}</span>`;

function viewRecipes() {
  const n = selCount();
  const tabs = `<div class="f"><button class="p ${ui.recTab === 'list' ? 'on' : ''}" data-act="recTab" data-v="list">Рецепты · ${RECIPES.length}</button><button class="p ${ui.recTab === 'shop' ? 'on' : ''}" data-act="recTab" data-v="shop">🧺 Список покупок${n ? ' · ' + n + ' блюд' : ''}</button></div>`;
  return tabs + (ui.recTab === 'shop' ? recShop() : recList());
}

const recTime = (r) => (r.approx ? '≈' : '') + r.time + ' мин';
const recSrc = (r) => r.src + (r.ref ? ', ' + r.ref : '');

function recFiltered() {
  const q = ui.recQ.trim().toLowerCase();
  const list = RECIPES.filter((r) => (ui.meal === 'all' || r.meal === ui.meal) && (ui.recSrc === 'all' || r.src === ui.recSrc) && (!ui.kidOnly || r.kid)
    && (!q || r.name.toLowerCase().includes(q) || r.ing.some((i) => i[0].toLowerCase().includes(q))));
  return list.sort((a, b) => (ui.recSort === 'score' ? b.score - a.score || a.time - b.time : a.time - b.time || b.score - a.score));
}

function recCards() {
  const list = recFiltered();
  const cards = list.map((r) => {
    const k = rec.sel[r.id] || 0;
    return `<div class="c rc clk ${k ? 'picked' : ''}" role="button" tabindex="0" data-act="recOpen" data-v="${r.id}" aria-label="Открыть рецепт: ${esc(r.name)}">
      <div class="row"><span class="b">${esc(r.meal)}</span>${scoreBadge(r.score)}</div>
      <b class="rc-name">${esc(r.name)}</b>
      <div class="m">⏱ ${recTime(r)} · ${r.serves} порц.${r.kid ? ' · 👶' : ''}</div>
      <div class="m">${esc(r.why)}</div>
      <div class="m sub">${esc(recSrc(r))}</div>
      ${k
        ? `<div class="f qty"><button class="q" data-act="recMinus" data-v="${r.id}" aria-label="Меньше">−</button><b>В списке${k > 1 ? ' ×' + k : ''}</b><button class="q" data-act="recPlus" data-v="${r.id}" aria-label="Больше">+</button></div>`
        : `<button class="o sm" data-act="recPlus" data-v="${r.id}">+ В список покупок</button>`}
    </div>`;
  }).join('');
  return `<div class="m">Найдено: ${list.length}</div>` + (cards || '<div class="m">Под эти фильтры рецептов нет.</div>');
}

function recList() {
  const chip = (act, cur, v, t) => `<button class="p sm ${cur === v ? 'on' : ''}" data-act="${act}" data-v="${esc(v)}">${esc(t)}</button>`;
  const search = `<label class="fld search"><span class="sr">Поиск рецепта</span><input type="search" id="recQ" placeholder="🔎 Блюдо или продукт: курица, чечевица…" value="${esc(ui.recQ)}" autocomplete="off"></label>`;
  const meals = `<div class="f chips">${[['all', 'Все'], ...MEALS.map((m) => [m, m])].map(([v, t]) => chip('recMeal', ui.meal, v, t)).join('')}</div>`;
  const srcs = `<div class="f chips">${[['all', 'Все источники'], ...SOURCES.map((x) => [x, x])].map(([v, t]) => chip('recSrcSet', ui.recSrc, v, t)).join('')}</div>`;
  const opts = `<div class="f"><button class="p sm ${ui.kidOnly ? 'on' : ''}" data-act="recKid">👶 Подходит сыну</button><button class="p sm" data-act="recSort">Сортировка: ${ui.recSort === 'score' ? 'по полезности' : 'по времени'}</button></div>`;
  const note = '<div class="m">Оценка полезности 1–5 — по правилам курса: овощи, белок, клетчатка, меньше соли и сахара. «≈» — время примерное, в брошюре его нет.</div>';
  return search + meals + srcs + opts + `<div class="cards" id="recCards">${recCards()}</div>` + note;
}

function recShop() {
  const chosen = RECIPES.filter((r) => rec.sel[r.id] > 0);
  if (!chosen.length) return '<section class="c"><h2>Список пока пуст</h2><div class="m">Открой вкладку «Рецепты» и нажми «+ В список покупок» у блюд, которые хочешь приготовить.</div><button class="o" data-act="recTab" data-v="list">Выбрать рецепты</button></section>';
  const groups = L.shoppingList(rec.sel, RECIPES, GROUP_ORDER);
  const buy = groups.filter((g) => !PANTRY_GROUPS.includes(g.name) && !HOME_GROUPS.includes(g.name));
  const pantry = groups.filter((g) => PANTRY_GROUPS.includes(g.name));
  const home = groups.filter((g) => HOME_GROUPS.includes(g.name));
  const left = buy.reduce((s, g) => s + g.items.filter((i) => !rec.have[i.key]).length, 0);
  const line = (i) => `<label class="sl ${rec.have[i.key] ? 'done' : ''}"><input type="checkbox" data-act="recHave" data-v="${esc(i.key)}" ${rec.have[i.key] ? 'checked' : ''}><span class="grow">${esc(i.name)}<span class="m sub">${esc(i.from.join(', '))}</span></span><b>${esc(L.fmtQty(i.q, i.u, i.any))}</b></label>`;
  const block = (g) => `<div class="m top cap">${esc(g.name)}</div>${g.items.map(line).join('')}`;
  return `
  <section class="c"><div class="row"><h2>Выбрано блюд: ${chosen.length}</h2><button class="o sm" data-act="recClear">Очистить</button></div>
    <div class="f">${chosen.map((r) => `<span class="b">${esc(r.name)}${rec.sel[r.id] > 1 ? ' ×' + rec.sel[r.id] : ''}</span>`).join('')}</div></section>
  <section class="c"><div class="row"><h2>Купить</h2><span class="m">осталось ${left}</span></div>
    <div class="m">Отметь, что уже есть дома или куплено.</div>
    ${buy.map(block).join('') || '<div class="m">Покупать ничего не нужно.</div>'}
    <div class="f top"><button class="primary" data-act="recCopy">📋 Скопировать список</button>${navigator.share ? '<button class="o" data-act="recShare">Отправить</button>' : ''}</div>
  </section>
  ${pantry.length ? `<section class="c"><h2>Проверь дома</h2><div class="m">Специи и масло обычно есть, проверь, хватит ли.</div>${pantry.map((g) => g.items.map(line).join('')).join('')}</section>` : ''}
  ${home.length ? `<section class="c"><h2>Из заготовок</h2><div class="m">Это не покупаем: берём из холодильника или морозилки.</div>${home.map((g) => g.items.map((i) => `<div class="row"><span>${esc(i.name)}<span class="m sub">${esc(i.from.join(', '))}</span></span><b>${esc(L.fmtQty(i.q, i.u, i.any))}</b></div>`).join('')).join('')}</section>` : ''}`;
}

function recText() {
  const groups = L.shoppingList(rec.sel, RECIPES, GROUP_ORDER).filter((g) => !HOME_GROUPS.includes(g.name));
  const lines = ['Список покупок'];
  for (const g of groups) {
    const items = g.items.filter((i) => !rec.have[i.key]);
    if (!items.length) continue;
    lines.push('', g.name + (PANTRY_GROUPS.includes(g.name) ? ' (проверить дома)' : '') + ':');
    for (const i of items) lines.push('— ' + i.name + (L.fmtQty(i.q, i.u, i.any) ? ' — ' + L.fmtQty(i.q, i.u, i.any) : ''));
  }
  return lines.join('\n');
}

function openRecipe(r) {
  const k = rec.sel[r.id] || 0;
  const m = $('#modal');
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(r.name)}">
    <div class="row"><h2>${esc(r.name)}</h2><button type="button" class="x" data-act="close" aria-label="Закрыть">×</button></div>
    <div class="f"><span class="b">${esc(r.meal)}</span><span class="b">⏱ ${recTime(r)}</span><span class="b">${r.serves} порц.</span></div>
    <div class="c in"><div class="row"><b>Полезность</b>${scoreBadge(r.score)}</div><div class="m">${esc(r.why)}</div></div>
    ${r.kidNote ? `<div class="m">${r.kid ? '👶' : '⚠️'} ${esc(r.kidNote)}</div>` : ''}
    <h2>Ингредиенты</h2>
    <div class="items">${r.ing.map(([n, q, u]) => `<div class="it"><span class="nm">${esc(n)}</span><span class="pf">${esc(L.fmtQty(q, u, q == null))}</span></div>`).join('')}</div>
    <h2>Как готовить</h2>
    <ol class="steps">${r.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
    ${r.note ? `<div class="m">ℹ️ ${esc(r.note)}</div>` : ''}
    <div class="m">Источник: ${esc(recSrc(r))}</div>
    <button class="primary" data-act="recToggle" data-v="${r.id}">${k ? '✓ В списке — убрать' : '+ В список покупок'}</button>
  </div>`;
  m.hidden = false;
}

// ---------- Бюджет ----------

function viewBudget() {
  const d = S.data;
  const idx = nowIdx + ui.monthOff;
  const cur = L.CUR[ui.country];
  const t = L.totals(d.ops, ui.country, idx);
  const modes = ['IL', 'RU'].map((c) => {
    const tt = L.totals(d.ops, c, idx);
    return `<button class="mode ${c === ui.country ? 'on' : ''}" data-act="country" data-v="${c}"><span>${c === 'IL' ? 'Израиль' : 'Россия'}</span><b>Остаток ${L.fmt(tt.balance, L.CUR[c])}</b></button>`;
  }).join('');

  const type = ui.dtab === 'exp' ? 'Расход' : 'Доход';
  const cats = L.byCategory(d.ops, ui.country, idx, type);
  const maxCat = Math.max(1, ...cats.map((c) => c.total));
  const detail = cats.length
    ? cats.map((c) => `<div class="row col"><div class="row"><span>${esc(c.name)}</span><b>${L.fmt(c.total, cur)}</b></div>${bar((c.total / maxCat) * 100)}${c.subs.length ? `<div class="m">${c.subs.map((s) => esc(s.name) + ' ' + L.fmt(s.total)).join(' · ')}</div>` : ''}</div>`).join('')
    : '<div class="m">В этом месяце записей нет.</div>';

  const fut = L.futureItems(d.future, ui.country, nowIdx);
  const maxOff = Math.max(1, ...fut.map((f) => f.off));
  const groups = L.futureGroups(fut, ui.showAll ? maxOff : 1, nowIdx);
  const visible = fut.filter((f) => f.off <= (ui.showAll ? maxOff : 1)).reduce((s, f) => s + f.amount, 0);
  const hidden = fut.filter((f) => f.off >= 2);
  const tiles = L.futureTiles(fut, nowIdx).map((x) => `<div class="k">${esc(x.title)}<b>${L.fmt(x.total, cur)}</b></div>`).join('');
  const res = L.reserve(fut);

  const PAL = ['#4F46E5', '#D85A30', '#0E7490', '#BA7517', '#D4537E', '#7C3AED', '#1D9E75', '#5D5F66'];
  const catSum = cats.reduce((a, c) => a + c.total, 0);
  let acc = 0;
  const stops = cats.map((c, k) => { const a = acc; acc += (c.total / (catSum || 1)) * 100; return `${PAL[k % PAL.length]} ${a.toFixed(2)}% ${Math.min(100, acc).toFixed(2)}%`; }).join(',');
  const donut = cats.length && catSum > 0
    ? `<div class="donut-row"><div class="donut" role="img" aria-label="Доли категорий" style="background:conic-gradient(${stops})"><div><b>${L.fmt(catSum, cur)}</b></div></div><div class="legend">${cats.slice(0, 8).map((c, k) => `<div><span class="dot" style="background:${PAL[k % PAL.length]};margin:0 6px 0 0"></span>${esc(c.name)} ${Math.round((c.total / catSum) * 100)}%</div>`).join('')}</div></div>`
    : '';
  const series = L.monthlySeries(d.ops, ui.country, idx, 6);
  const mx = Math.max(1, ...series.map((s) => Math.max(s.expense, s.saved)));
  const chart = series.map((s, i) => {
    const x = 12 + i * 54;
    const he = Math.round((s.expense / mx) * 100);
    const hs = Math.round((s.saved / mx) * 100);
    return `<rect x="${x}" y="${110 - he}" width="18" height="${he}" rx="3" fill="var(--ink)"/><rect x="${x + 20}" y="${110 - hs}" width="18" height="${hs}" rx="3" fill="var(--accent)"/><text x="${x + 19}" y="128" text-anchor="middle" font-size="11" fill="var(--muted)">${s.label}</text>`;
  }).join('');

  return `
  <div class="monthnav"><button data-act="monthPrev" aria-label="Предыдущий месяц">‹</button><b>${L.monthTitle(idx, true)}</b><button data-act="monthNext" aria-label="Следующий месяц" ${ui.monthOff >= 0 ? 'disabled' : ''}>›</button></div>
  <div class="f">${modes}</div>
  <div class="f"><div class="k">Расходы<b>${L.fmt(t.expense, cur)}</b></div><div class="k">Доходы<b>${L.fmt(t.income, cur)}</b></div><div class="k">Остаток<b>${L.fmt(t.balance, cur)}</b></div></div>
  <section class="c"><h2>Детализация</h2>
    <div class="f"><button class="p ${ui.dtab === 'exp' ? 'on' : ''}" data-act="dtab" data-v="exp">Расходы</button><button class="p ${ui.dtab === 'inc' ? 'on' : ''}" data-act="dtab" data-v="inc">Доходы</button></div>
    ${donut}
    ${detail}
    ${ui.dtab === 'exp' ? `<div class="m top">Запланировано на ближайшие месяцы</div><div class="f">${tiles}</div>` : ''}
  </section>
  <section class="c"><div class="row"><h2>Будущие расходы</h2><b>${L.fmt(visible, cur)}</b></div>
    <div class="m">Показаны ближайшие 2 месяца, остальное хранится дальше.</div>
    ${groups.length ? groups.map((g) => `<div class="row top"><b>${esc(g.title)}</b><b>${L.fmt(g.total, cur)}</b></div>${g.items.map((i) => `<div class="row"><span>${esc(i.name)}<span class="m sub">${L.ddmm(i.d)} · ${esc(i.source)}${i.note ? ' · ' + esc(i.note) : ''}</span></span><b>${L.fmt(i.amount, cur)}</b></div>`).join('')}`).join('') : '<div class="m">Запланированных расходов нет.</div>'}
    ${!ui.showAll ? `<div class="m">${hidden.length ? `На дальний срок хранится: ${hidden.length} шт. на ${L.fmt(hidden.reduce((s, f) => s + f.amount, 0), cur)}` : 'На дальний срок ничего не запланировано'}</div>` : ''}
    <button class="o" data-act="showAll">${ui.showAll ? 'Скрыть дальние' : 'Показать весь горизонт'}</button>
    <button class="o" data-act="addFuture">+ Будущий расход</button>
  </section>
  ${res.rows.length ? `<section class="c hl"><div class="row"><h2>Отложить на большую трату</h2><b>${L.fmt(res.perMonth, cur)}/мес</b></div><div class="m">Откладываем равными частями каждый месяц, чтобы набрать к сроку.</div>${res.rows.map((r) => `<div class="row"><span>${esc(r.name)}<span class="m sub">к ${L.ddmm(L.parseDate(r.date))}.${String(L.parseDate(r.date).getFullYear()).slice(2)} · ${r.months} мес.</span></span><b>${L.fmt(r.perMonth, cur)}/мес</b></div>`).join('')}</section>` : ''}
  <section class="c"><h2>Расходы и накопления</h2>
    <svg viewBox="0 0 330 136" role="img" aria-label="Расходы и накопления по месяцам" class="chart">${chart}</svg>
    <div class="m"><span class="dot ink"></span>расходы <span class="dot acc"></span>накопления, ${cur}</div>
  </section>`;
}

// ---------- Покупки ----------

function viewShop() {
  const tabs = `<div class="f"><button class="p ${ui.shopTab === 'weeks' ? 'on' : ''}" data-act="shopTab" data-v="weeks">Недели</button><button class="p ${ui.shopTab === 'deals' ? 'on' : ''}" data-act="shopTab" data-v="deals">Скидки</button></div>`;
  return ui.shopTab === 'weeks' ? tabs + shopWeeks() : tabs + shopDeals();
}

function weekPlan(w) {
  const key = L.iso(w.start);
  const rows = S.data.planWeeks.filter((p) => p.weekStart === key);
  const budgetRow = [...rows].reverse().find((r) => r.name === '(бюджет)');
  const budget = budgetRow ? budgetRow.budget : Math.max(0, ...rows.map((r) => r.budget || 0));
  return { key, budget, items: rows.filter((r) => r.name !== '(бюджет)') };
}

const isDesktop = () => window.matchMedia('(min-width:900px)').matches;

// Содержимое недели: список по плану и факту, траты вне списка, кнопки.
function weekBody(w, wp, pf) {
  const cls = (r) => (r.diff == null ? '' : r.diff > 0 ? 'bad-t' : r.diff < 0 ? 'ok-t' : '');
  const rows = pf.rows.map((r) => `<div class="it"><span class="nm">${esc(r.name)}</span><span class="pf"><span class="m">план</span> ${L.fmt(r.plan)} <span class="m">факт</span> <b class="${cls(r)}">${r.fact == null ? '—' : L.fmt(r.fact)}</b></span></div>`).join('');
  const extras = pf.extras.map((x) => `<div class="it"><span class="nm">${esc(x.name)}${x.sub ? `<span class="m sub">${esc(x.sub)}</span>` : ''}</span><span class="pf"><span class="m">факт</span> <b>${L.fmt(x.fact)}</b></span></div>`).join('');
  return `
    <div class="m top">По списку</div>
    ${rows ? `<div class="items">${rows}</div>` : '<div class="m">Список недели пуст.</div>'}
    ${extras ? `<div class="m top">Вне списка</div><div class="items">${extras}</div>` : ''}
    <div class="row top"><span class="m">План по списку</span><b>${L.fmt(pf.planTotal, '₪')}</b></div>
    <div class="f"><button class="o" data-act="addPlan" data-v="${w.n}">+ Позиция</button><button class="o" data-act="setBudget" data-v="${w.n}">Бюджет недели</button></div>`;
}

function shopWeeks() {
  const sm = new Date(today.getFullYear(), today.getMonth() + ui.shopOff, 1);
  const weeks = L.weeksOfMonth(sm.getFullYear(), sm.getMonth());
  const curWeek = weeks.find((w) => today >= w.start && today <= w.end);
  // на компьютере всегда показана какая-то неделя справа
  const sel = weeks.some((w) => w.n === ui.openWeek) ? ui.openWeek : (curWeek || weeks[0]).n;
  let panel = '';
  const cards = weeks.map((w) => {
    const wp = weekPlan(w);
    const pf = L.planFact(wp.items.map((i) => ({ name: i.name, plan: i.plan })), S.data.ops, w, 'IL');
    const hasFact = pf.factTotal !== 0;
    const over = wp.budget > 0 && pf.factTotal > wp.budget;
    const open = ui.openWeek === w.n;
    const diffBadge = !hasFact ? badge('чеков ещё нет') : wp.budget > 0 ? (over ? badge('Перерасход ' + L.fmt(pf.factTotal - wp.budget, '₪'), 'bad') : badge('Осталось ' + L.fmt(wp.budget - pf.factTotal, '₪'), 'ok')) : badge('Бюджет не задан');
    const summary = `${bar(wp.budget > 0 ? (pf.factTotal / wp.budget) * 100 : 0, over)}
      <div class="row"><span class="m">${hasFact ? 'Факт ' + L.fmt(pf.factTotal, '₪') + (wp.budget > 0 ? ' из бюджета ' + L.fmt(wp.budget, '₪') : '') : wp.budget > 0 ? 'Бюджет ' + L.fmt(wp.budget, '₪') : 'Бюджет не задан'}</span>${diffBadge}</div>`;
    if (w.n === sel) {
      panel = `<section class="c wk-panel"><div class="row"><h2>Неделя ${w.n} · ${L.ddmm(w.start)} – ${L.ddmm(w.end)}</h2>${diffBadge}</div>${summary}${weekBody(w, wp, pf)}</section>`;
    }
    const rp = wp.budget > 0 ? Math.round((pf.factTotal / wp.budget) * 100) : pf.planTotal > 0 ? Math.round((pf.factTotal / pf.planTotal) * 100) : 0;
    const ring = `<span class="ring" style="--p:${Math.min(100, rp)}%;--c:${over ? 'var(--bad)' : 'var(--accent)'}"><i>${hasFact ? rp + '%' : '–'}</i></span>`;
    return `<section class="c wk ${w.n === sel ? 'sel' : ''}"><button class="hd" data-act="openWeek" data-v="${w.n}" aria-expanded="${open}"><span class="f" style="flex-wrap:nowrap;gap:12px">${ring}<span>Неделя ${w.n}<span class="m sub">${L.ddmm(w.start)} – ${L.ddmm(w.end)}</span></span></span><span class="chev">${open ? '▾' : '▸'}</span></button>
      ${summary}
      ${open ? `<div class="wk-inline">${weekBody(w, wp, pf)}</div>` : ''}</section>`;
  }).join('');
  const nav = `<div class="row"><button class="o sm" data-act="shopMonth" data-v="-1" aria-label="Предыдущий месяц">‹</button><b>${L.monthTitle(L.monthIndex(sm))}</b><button class="o sm" data-act="shopMonth" data-v="1" aria-label="Следующий месяц">›</button></div>`;
  return `${nav}<div class="m">Факт берётся из трат «Продукты» по Израилю за неделю (недели с воскресенья по субботу).</div><div class="weeks-layout"><div class="weeks-list">${cards}</div>${panel}</div>`;
}

function shopDeals() {
  const list = S.data.tracked;
  return `<div class="m">Товары, которые ты часто берёшь. Цены обновляю по твоей просьбе в чате.</div>
  ${list.length ? '<div class="cards">' + list.map((t) => {
    const low = t.last > 0 && t.threshold > 0 && t.last <= t.threshold;
    return `<section class="c"><div class="f">${img(t.image, t.name)}<div class="grow"><div class="row"><h2>${esc(t.name)}</h2>${t.onSale ? badge('Акция', 'ok') : badge('Без акции')}</div>
      <div class="m">${esc(t.store)}${t.branch ? ' · ' + esc(t.branch) : ''}</div>
      <div class="row"><span>${t.last ? 'Сейчас ' + L.fmt(t.last, '₪') : 'Цена ещё не проверена'}</span>${low ? badge('Ниже порога', 'ok') : ''}</div>
      <div class="m">Порог ${t.threshold ? L.fmt(t.threshold, '₪') : '—'}${t.checked ? ' · проверено ' + esc(t.checked) : ''}</div></div></div></section>`;
  }).join('') + '</div>' : '<div class="m">Пока ничего не отслеживаем.</div>'}
  <button class="o" data-act="addTracked">+ Отслеживать товар</button>`;
}

// ---------- Вишлист ----------

function viewSmall(tabs) {
  const cards = S.data.smalls.map((x, i) => `<section class="c"><div class="f">${img(x.image, x.name)}<div class="grow"><h2>${esc(x.name)}</h2>
      ${x.desc ? `<div class="m">${esc(x.desc)}</div>` : ''}
      <div class="m">${x.who ? esc(x.who) + ' · ' : ''}${esc(x.date)}</div></div></div>
      <div class="f"><button class="o sm" data-act="smallEdit" data-v="${i}">Изменить</button><button class="o sm" data-act="smallDel" data-v="${i}">Удалить</button></div></section>`).join('');
  return `<div class="f">${tabs}</div>
  <div class="m">Просто список того, что нужно купить: без цен и проверки скидок.</div>
  <div class="f"><button class="primary grow" data-act="addSmall">+ Добавить в список</button></div>
  <div class="cards">${cards || '<div class="m">Список пуст.</div>'}</div>`;
}

function viewWish() {
  const tabs = OWNERS.map((o) => `<button class="p ${ui.owner === o ? 'on' : ''}" data-act="owner" data-v="${o}">${o}</button>`).join('')
    + `<button class="p ${ui.owner === 'small' ? 'on' : ''}" data-act="owner" data-v="small">🛒 Мелкие покупки${S.data.smalls.length ? ' · ' + S.data.smalls.length : ''}</button>`;
  if (ui.owner === 'small') return viewSmall(tabs);
  const mine = S.data.wishes.map((w, i) => ({ w, i })).filter(({ w }) => w.owner === ui.owner);
  const done = mine.filter(({ w }) => w.bought);
  const views = `<div class="f"><button class="p ${ui.wishView === 'list' ? 'on' : ''}" data-act="wishView" data-v="list">Хотелки</button><button class="p ${ui.wishView === 'done' ? 'on' : ''}" data-act="wishView" data-v="done">🏆 Достижения${done.length ? ' · ' + done.length : ''}</button></div>`;
  if (ui.wishView === 'done') {
    const total = {};
    done.forEach(({ w }) => { total[w.currency] = (total[w.currency] || 0) + (L.wishGoal(w) || L.num(w.price)); });
    const sum = Object.entries(total).map(([c, v]) => L.fmt(v, c)).join(' + ');
    const cards = done.map(({ w, i }) => `<section class="c"><div class="f">${img(w.image, w.name)}<div class="grow"><div class="row"><h2>${esc(w.name)}</h2>${badge('Куплено', 'ok')}</div>
      <div class="m">${esc(w.bought)} · ${L.fmt(L.wishGoal(w) || L.num(w.price), w.currency)}</div>
      ${w.desc ? `<div class="m">${esc(w.desc)}</div>` : ''}</div></div>
      <div class="f"><button class="o sm" data-act="wishUnbuy" data-v="${i}">Вернуть в хотелки</button><button class="o sm" data-act="wishEdit" data-v="${i}">Изменить</button><button class="o sm" data-act="wishDel" data-v="${i}">Удалить</button></div></section>`).join('');
    return `<div class="f">${tabs}</div>${views}
      ${done.length ? `<div class="m">Исполнено желаний: <b>${done.length}</b> на сумму <b>${sum}</b></div>` : ''}
      <div class="cards">${cards || '<div class="m">Пока пусто. Нажми «Куплено» на карточке, когда купите.</div>'}</div>`;
  }
  const list = mine.filter(({ w }) => !w.bought && (!ui.onlySale || (L.wishSite(w) && L.wishSite(w).gain > 0)));
  const tiles = list.map(({ w, i }, n) => {
    const ws = L.wishSite(w);
    const u = safeUrl(w.image);
    const hue = [...String(w.name)].reduce((a, c) => a + c.charCodeAt(0), 0) % WALL_COLORS.length;
    const photo = u
      ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
      : `<div class="wph" style="height:${WALL_H[n % WALL_H.length]}px;background:${WALL_COLORS[hue]}">${esc(String(w.name || '?').charAt(0).toUpperCase())}</div>`;
    const price = L.num(w.price) ? L.fmt(L.num(w.price), w.currency) : '';
    return `<button class="wt" data-act="wishOpen" data-v="${i}" aria-label="${esc(w.name)}">
      <div class="wp">${photo}${price ? `<span class="wpr">${esc(price)}</span>` : ''}${ws && ws.gain > 0 ? `<span class="wsl">−${esc(L.fmt(ws.gain, w.currency))}</span>` : ''}</div>
      <div class="wn">${esc(w.name)}</div></button>`;
  }).join('');
  return `<div class="f">${tabs}</div>${views}
  <div class="f"><button class="primary grow" data-act="addWish">+ Добавить хотелку</button><button class="p ${ui.onlySale ? 'on' : ''}" data-act="onlySale">Только выгодные</button></div>
  ${tiles ? `<div class="wall">${tiles}</div>` : '<div class="m">Здесь пока пусто.</div>'}`;
}

const WALL_COLORS = ['#7F77DD', '#D85A30', '#1D9E75', '#D4537E', '#378ADD', '#BA7517', '#534AB7', '#0F6E56'];
const WALL_H = [200, 130, 160, 120, 180, 150];

// Карточка хотелки: всё подробное спрятано сюда
function openWishCard(i) {
  const w = S.data.wishes[i];
  if (!w) return;
  const goal = L.wishGoal(w);
  const ws = L.wishSite(w);
  const link = safeUrl(w.link);
  const u = safeUrl(w.image);
  const hue = [...String(w.name)].reduce((a, c) => a + c.charCodeAt(0), 0) % WALL_COLORS.length;
  const m = $('#modal');
  m.innerHTML = `<div class="sheet wcard" role="dialog" aria-modal="true" aria-label="${esc(w.name)}">
    <div class="wbig">${u ? `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer">` : `<div class="wph" style="height:220px;background:${WALL_COLORS[hue]}">${esc(String(w.name || '?').charAt(0).toUpperCase())}</div>`}<button type="button" class="x" data-act="close" aria-label="Закрыть">×</button></div>
    <div class="row"><h2>${esc(w.name)}</h2>${badge(w.priority || 'Средний')}</div>
    <div class="m">Моя цена ${L.fmt(L.num(w.price), w.currency)}</div>
    ${ws ? `<div class="m">${esc(w.saleStore || 'Цена на сайте')}: <b>${L.fmt(ws.site, w.currency)}</b></div>${ws.gain > 0 ? badge(`Выгода ${L.fmt(ws.gain, w.currency)} (${ws.pct}%)`, 'ok') : ws.gain < 0 ? badge(`Дороже на ${L.fmt(-ws.gain, w.currency)}`, 'bad') : badge('Как у тебя в плане')}` : badge('Цена на сайте не указана')}
    ${w.desc ? `<div class="m">${esc(w.desc)}</div>` : ''}
    ${w.when ? badge('Купить: ' + w.when) : ''}
    ${link ? `<a class="lnk" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ссылка на магазин ↗</a>` : ''}
    ${bar(L.wishProgress(w))}
    <div class="row"><span class="m">Накоплено ${L.fmt(L.num(w.saved), w.currency)} из ${L.fmt(goal, w.currency)}</span><button class="o sm" data-act="wcPlus" data-v="${i}">+100 ${esc(w.currency)}</button></div>
    <div class="f"><button class="primary sm" data-act="wcDo" data-v="wishBuy:${i}">✓ Куплено</button><button class="o sm" data-act="wcDo" data-v="wishEdit:${i}">Изменить</button>${link ? `<button class="o sm" data-act="wcRefresh" data-v="${i}">↻ Цена</button>` : ''}<button class="o sm" data-act="wcDo" data-v="wishDel:${i}">Удалить</button></div></div>`;
  m.hidden = false;
}

// ---------- Путешествия ----------

const ruDate = (s) => { const d = L.parseDate(s); return d ? L.ddmm(d) + '.' + d.getFullYear() : ''; };

// «10.05.2027 – 19.05.2027 · 10 дней / 9 ночей»
function tripWhen(t) {
  const sp = L.tripSpan(t.start, t.end);
  const range = t.start ? ruDate(t.start) + (t.end ? ' – ' + ruDate(t.end) : '') : '';
  return [range, sp ? `${L.daysWord(sp.days)} / ${L.nightsWord(sp.nights)}` : ''].filter(Boolean).join(' · ');
}

function tripLodging(id) {
  return S.data.lodging.map((x, i) => ({ x, i })).filter(({ x }) => x.tripId === id).sort((p, q) => String(p.x.from).localeCompare(String(q.x.from)));
}

function tripPlaces(id) {
  return S.data.places.filter((p) => p.tripId === id).sort((a, b) => a.n - b.n);
}

function viewTravel() {
  const trip = S.data.trips.find((t) => t.id === ui.trip);
  return trip ? tripDetail(trip) : tripList();
}

// Заглушка для поездки без фото: небо, солнце, облака и самолёт
function planeArt(h, seed) {
  const sky = [['#4F46E5', '#F4A38C'], ['#2B6CB0', '#F6D6A8'], ['#7C3AED', '#F9B4C8'], ['#0E7490', '#FCE2B0']][seed % 4];
  const id = 'sk' + seed;
  return `<svg viewBox="0 0 200 ${h}" height="${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>
    <rect width="200" height="${h}" fill="url(#${id})"/><circle cx="150" cy="${Math.round(h * 0.68)}" r="22" fill="#fff" opacity=".35"/>
    <g fill="#fff" opacity=".85"><ellipse cx="45" cy="${Math.round(h * 0.78)}" rx="34" ry="9"/><ellipse cx="68" cy="${Math.round(h * 0.74)}" rx="24" ry="9"/><ellipse cx="150" cy="${Math.round(h * 0.3)}" rx="28" ry="7"/></g>
    <g transform="translate(100 ${Math.round(h * 0.42)}) rotate(-28)" fill="#fff"><path d="M-34 0 L26 -6 Q38 0 26 6 Z"/><path d="M-6 -2 L-18 -26 L-8 -26 L12 -4Z"/><path d="M-6 2 L-18 26 L-8 26 L12 4Z"/><path d="M-32 -1 L-40 -12 L-32 -12 L-24 -2Z"/></g></svg>`;
}

function tripList() {
  const trips = S.data.trips;
  const tiles = trips.map((t, n) => {
    const u = safeUrl(t.image);
    const h = WALL_H[(n + 1) % WALL_H.length] + 40;
    const art = u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : planeArt(h, n);
    return `<button class="wt trip" data-act="trip" data-v="${esc(t.id)}" aria-label="${esc(t.name)}"><div class="wp">${art}${t.fareDrop > 0 ? `<span class="wsl">Билеты −${t.fareDrop}%</span>` : ''}<div class="wcap"><b>${esc(t.name)}</b><span>${esc(tripWhen(t).split(' · ')[0] || 'Даты не заданы')}</span></div></div></button>`;
  }).join('');
  return `${tiles ? `<div class="wall">${tiles}</div>` : '<div class="m">Поездок пока нет.</div>'}
  <button class="primary" data-act="addTrip">+ Новая поездка</button>`;
}

function routeMap(rows) {
  const n = rows.length;
  const ys = [100, 50, 110, 45, 95, 55, 105, 50];
  const pts = rows.map((_, k) => ({ x: n > 1 ? 30 + (k * 260) / (n - 1) : 160, y: ys[k % 8] }));
  return `<svg viewBox="0 0 320 160" class="map" role="img" aria-label="Схема маршрута"><rect width="320" height="160" rx="12" fill="var(--map)"/><polyline points="${pts.map((p) => Math.round(p.x) + ',' + p.y).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="6 4" stroke-linejoin="round"/>${pts.map((p, k) => `<circle cx="${Math.round(p.x)}" cy="${p.y}" r="11" fill="var(--accent)" stroke="#fff" stroke-width="2"/><text x="${Math.round(p.x)}" y="${p.y + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${k + 1}</text>`).join('')}<text x="8" y="152" font-size="11" fill="var(--muted)">Схема порядка, не карта</text></svg>`;
}

function tripDetail(t) {
  const places = tripPlaces(t.id);
  const td = L.tripDates(t.start, places);
  const lodgingList = tripLodging(t.id).map((o) => o.x);
  const stay = L.tripStay(t, lodgingList);
  const costs = [['Авиабилеты', t.flights], [stay.fromList ? `Жильё (сумма по списку: ${lodgingList.length})` : 'Жильё', stay.amount], ['Питание', t.food], ['Транспорт', t.transport], ['Развлечения', t.fun]];
  const names = places.map((p) => p.name);
  return `
  <button class="o" data-act="tripBack">← Все поездки</button>
  <div class="clk" role="button" tabindex="0" data-act="tripEdit" aria-label="Изменить поездку">${img(t.image, t.name, 'tp hero')}<span class="chip">✎ Изменить</span></div>
  <div><h1>${esc(t.name)}</h1><div class="m">${esc(tripWhen(t) || 'Даты не заданы')}</div><div class="m">Лучшие месяцы: ${esc(t.best || '—')}</div></div>
  <div class="f"><button class="o sm" data-act="tripDel">Удалить поездку</button></div>
  ${t.fareDrop > 0 ? `<section class="c hl"><b>Билеты дешевле обычного на ${t.fareDrop}%</b></section>` : ''}
  ${flightCard(t)}
  <section class="c"><div class="row"><h2>Детализация цен</h2><b>≈ ${L.fmt(L.tripBudget(t, lodgingList), t.currency)}</b></div>${costs.map(([n, v]) => `<div class="row"><span>${n}</span><span>${L.fmt(L.num(v), t.currency)}</span></div>`).join('')}${Object.keys(stay.other).length ? `<div class="m">Жильё в другой валюте не вошло в сумму: ${Object.entries(stay.other).map(([c, v]) => L.fmt(v, c)).join(' + ')}.</div>` : ''}</section>
  <section class="c"><div class="row"><h2>Маршрут и даты</h2><span class="m">${places.length ? 'Всего ' + L.nightsWord(td.nights) : ''}</span></div>
    ${places.length ? routeMap(td.rows) : '<div class="m">Мест пока нет.</div>'}
    ${places.length ? `<a class="gm" href="${esc(L.gmapsDirUrl(names))}" target="_blank" rel="noopener noreferrer">Открыть в Google Maps ↗</a>` : ''}
    ${(() => { const sp = L.tripSpan(t.start, t.end); return sp && places.length && sp.nights !== td.nights ? `<div class="m">В маршруте ${L.nightsWord(td.nights)}, а в поездке ${L.nightsWord(sp.nights)}.</div>` : ''; })()}
    ${td.rows.map((p, k) => `<div class="row"><span><b>${k + 1}. ${esc(p.name)}</b><span class="m sub">${L.ddmm(p.from)} – ${L.ddmm(p.to)} · ${L.nightsWord(p.nights)}</span><a class="lnk" href="${esc(L.gmapsPlaceUrl(p.name))}" target="_blank" rel="noopener noreferrer">На карте ↗</a></span><span class="f"><button class="q" data-act="nights" data-v="${k}" data-d="-1" aria-label="Меньше ночей">−</button><button class="q" data-act="nights" data-v="${k}" data-d="1" aria-label="Больше ночей">+</button><button class="q" data-act="placeEdit" data-v="${k}" aria-label="Изменить место">✎</button><button class="q" data-act="placeDel" data-v="${k}" aria-label="Удалить место">×</button></span></div>`).join('')}
    <div class="f"><button class="o grow" data-act="addPlace">+ Место</button><button class="o grow" data-act="importRoute">Загрузить из Google Maps</button></div>
  </section>
  ${lodgingCard(t)}`;
}

function flightCard(t) {
  const link = safeUrl(t.flightLink);
  const cur = t.flightCur || t.currency;
  const diff = t.flightMin > 0 && t.flights > 0 && cur === t.currency ? L.round2(t.flights - t.flightMin) : null;
  return `<section class="c"><div class="row"><h2>Авиабилеты</h2>${t.flightMin > 0 ? badge('от ' + L.fmt(t.flightMin, cur), 'ok') : ''}</div>
    ${t.flightMin > 0 ? `<div class="m">Минимальная цена по ссылке${t.flightChecked ? ', проверено ' + esc(ruDate(t.flightChecked)) : ''}</div>` : `<div class="m">${link ? 'Цена ещё не проверялась.' : 'Добавь ссылку на билеты (кнопка «Изменить поездку»), и я подтяну минимальную цену.'}</div>`}
    ${diff != null ? (diff >= 0 ? badge('Дешевле бюджета на ' + L.fmt(diff, t.currency), 'ok') : badge('Дороже бюджета на ' + L.fmt(-diff, t.currency), 'bad')) : ''}
    <div class="f">${link ? `<a class="gm grow" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Открыть билеты ↗</a><button class="o" data-act="flightRefresh">↻ Цена</button>` : ''}</div></section>`;
}

function lodgingCard(t) {
  const list = tripLodging(t.id);
  const tot = L.lodgingTotals(list.map(({ x }) => x));
  const sum = Object.entries(tot.byCur).map(([c, v]) => L.fmt(v, c)).join(' + ');
  const sp = L.tripSpan(t.start, t.end);
  const gap = sp && list.length && tot.nights !== sp.nights ? `<div class="m">Жильём закрыто ${L.nightsWord(tot.nights)} из ${sp.nights}.</div>` : '';
  const items = list.map(({ x, i }) => {
    const s = L.tripSpan(x.from, x.to);
    const link = safeUrl(x.link);
    return `<div class="c in clk" role="button" tabindex="0" data-act="lodgingEdit" data-v="${i}" aria-label="Изменить: ${esc(x.name)}"><div class="f">${img(x.image, x.name)}<div class="grow"><b>${esc(x.name)}</b>
      <div class="m">${x.from ? esc(ruDate(x.from)) : '—'} – ${x.to ? esc(ruDate(x.to)) : '—'}${s ? ' · ' + L.nightsWord(s.nights) : ''}</div>
      <div>${x.price ? L.fmt(x.price, x.currency) : 'Цена не указана'}</div>
      ${link ? `<a class="lnk" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ссылка ↗</a>` : ''}</div></div>
      <div class="f"><button class="o sm" data-act="lodgingDel" data-v="${i}">Удалить</button></div></div>`;
  }).join('');
  return `<section class="c"><div class="row"><h2>Жильё</h2>${list.length ? `<b>${sum}</b>` : ''}</div>${gap}
    ${items ? '<div class="m">Нажми на карточку, чтобы изменить.</div>' + items : '<div class="m">Вариантов жилья пока нет.</div>'}
    <button class="o" data-act="addLodging">+ Жильё</button></section>`;
}

// ---------- Отрисовка ----------

// ---------- Стиль: референсы, покупки одежды, сайты ----------
const STYLE_KINDS = [['Референс', 'Референсы'], ['Покупка', 'Покупки'], ['Сайт', 'Сайты']];
const STYLE_CATS = ['Образы', 'Верх', 'Низ', 'Платья', 'Верхняя одежда', 'Обувь', 'Сумки и аксессуары', 'Другое'];

function viewStyle() {
  const all = S.data.style.map((x, i) => ({ x, i })).filter(({ x }) => x.owner === ui.sOwner);
  const owners = OWNERS.map((o) => `<button class="p ${ui.sOwner === o ? 'on' : ''}" data-act="sOwner" data-v="${o}">${o}</button>`).join('');
  const kinds = STYLE_KINDS.map(([k, t]) => `<button class="p ${ui.sKind === k ? 'on' : ''}" data-act="sKind" data-v="${k}">${t} · ${all.filter(({ x }) => x.kind === k).length}</button>`).join('');
  const ofKind = all.filter(({ x }) => x.kind === ui.sKind);
  const cats = [...new Set(ofKind.map(({ x }) => x.category).filter(Boolean))];
  if (ui.sCat && !cats.includes(ui.sCat)) ui.sCat = '';
  const list = ofKind.filter(({ x }) => !ui.sCat || x.category === ui.sCat);
  const chips = ui.sKind !== 'Сайт' && cats.length > 1
    ? `<div class="f wrap"><button class="p ${ui.sCat ? '' : 'on'}" data-act="sCat" data-v="">Все</button>${cats.map((c) => `<button class="p ${ui.sCat === c ? 'on' : ''}" data-act="sCat" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>`
    : '';
  const addLabel = { Референс: '+ Добавить референс', Покупка: '+ Добавить покупку', Сайт: '+ Добавить сайт' }[ui.sKind];
  let summary = '';
  if (ui.sKind === 'Покупка' && ofKind.length) {
    const tot = {};
    ofKind.forEach(({ x }) => { if (x.price > 0) tot[x.currency] = L.round2((tot[x.currency] || 0) + x.price); });
    const sum = Object.entries(tot).map(([c, v]) => L.fmt(v, c)).join(' + ');
    if (sum) summary = `<div class="m">Куплено: <b>${ofKind.length}</b>, потрачено <b>${sum}</b></div>`;
  }
  const card = ({ x, i }) => {
    const link = safeUrl(x.link);
    const host = link ? link.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0] : '';
    const open = link ? `<a class="lnk" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(host)} ↗</a>` : '';
    const cat = x.category ? badge(x.category) : '';
    const act = `<div class="f"><button class="o sm" data-act="styleDel" data-v="${i}">Удалить</button></div>`;
    if (x.kind === 'Референс') {
      return `<section class="c sref clk" role="button" tabindex="0" data-act="styleEdit" data-v="${i}" aria-label="Изменить: ${esc(x.name)}">${img(x.image, x.name, 'sphoto')}<div class="row"><h2>${esc(x.name)}</h2>${cat}</div>${x.desc ? `<div class="m">${esc(x.desc)}</div>` : ''}${open}${act}</section>`;
    }
    if (x.kind === 'Покупка') {
      return `<section class="c clk" role="button" tabindex="0" data-act="styleEdit" data-v="${i}" aria-label="Изменить: ${esc(x.name)}"><div class="f">${img(x.image, x.name)}<div class="grow"><div class="row"><h2>${esc(x.name)}</h2>${cat}</div>
        <div class="m">${[x.store, x.size ? 'размер ' + x.size : '', x.date ? ruDate(x.date) : ''].filter(Boolean).map(esc).join(' · ')}</div>
        ${x.price > 0 ? `<div><b>${L.fmt(x.price, x.currency)}</b></div>` : ''}
        ${x.desc ? `<div class="m">${esc(x.desc)}</div>` : ''}${open}</div></div>${act}</section>`;
    }
    return `<section class="c clk" role="button" tabindex="0" data-act="styleEdit" data-v="${i}" aria-label="Изменить: ${esc(x.name)}"><div class="f">${img(x.image, x.name)}<div class="grow"><h2>${esc(x.name)}</h2>${x.desc ? `<div class="m">${esc(x.desc)}</div>` : ''}${open}</div></div>${act}</section>`;
  };
  const tile = ({ x, i }, n) => {
    const u = safeUrl(x.image);
    const hue = [...String(x.name)].reduce((a, c) => a + c.charCodeAt(0), 0) % WALL_COLORS.length;
    const photo = u ? `<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="wph" style="height:${WALL_H[n % WALL_H.length]}px;background:${WALL_COLORS[hue]}">${esc(String(x.name || '?').charAt(0).toUpperCase())}</div>`;
    const price = x.kind === 'Покупка' && x.price > 0 ? `<span class="wpr">${esc(L.fmt(x.price, x.currency))}</span>` : '';
    return `<button class="wt" data-act="styleEdit" data-v="${i}" aria-label="Изменить: ${esc(x.name)}"><div class="wp">${photo}${price}${x.category ? `<span class="wsl">${esc(x.category)}</span>` : ''}</div><div class="wn">${esc(x.name)}</div></button>`;
  };
  const body = ui.sKind === 'Сайт'
    ? `<div class="cards">${list.map(card).join('') || '<div class="m">Пока пусто.</div>'}</div>`
    : list.length ? `<div class="wall">${list.map(tile).join('')}</div>` : '<div class="m">Пока пусто.</div>';
  return `<div class="f">${owners}</div><div class="f">${kinds}</div>${chips}
    <div class="f"><button class="primary grow" data-act="addStyle">${addLabel}</button></div>${summary}
    ${body}`;
}

function formStyle(x) {
  const edit = !!x;
  const kind = edit ? x.kind : ui.sKind;
  const cur = x || {};
  const common = [
    { name: 'name', label: kind === 'Сайт' ? 'Название сайта' : 'Название', required: true, value: cur.name || '' },
    { name: 'link', label: kind === 'Референс' ? 'Ссылка на источник' : kind === 'Покупка' ? 'Ссылка на товар' : 'Ссылка на сайт', type: 'url', value: cur.link || '', placeholder: 'https://...', required: kind === 'Сайт' },
  ];
  const photo = { name: 'image', label: kind === 'Сайт' ? 'Картинка (необязательно)' : 'Фото', type: 'photo', value: cur.image || '' };
  const desc = { name: 'desc', label: kind === 'Сайт' ? 'Чем полезен' : 'Описание', value: cur.desc || '' };
  const category = { name: 'category', label: 'Категория', type: 'select', options: ['', ...STYLE_CATS], value: cur.category || '' };
  const fields = kind === 'Покупка'
    ? [...common, photo, category, { name: 'store', label: 'Магазин', value: cur.store || '' }, { name: 'price', label: 'Цена', type: 'number', value: cur.price || '' }, { name: 'currency', label: 'Валюта', type: 'select', options: ['₪', '₽', '$', '€'], value: cur.currency || '₪' }, { name: 'size', label: 'Размер', value: cur.size || '' }, { name: 'date', label: 'Дата покупки', type: 'date', value: cur.date || L.iso(today) }, desc]
    : kind === 'Референс' ? [...common, photo, category, desc]
      : [...common, desc, photo];
  openForm({
    title: edit ? `Изменить: ${cur.name}` : { Референс: 'Новый референс', Покупка: 'Новая покупка', Сайт: 'Новый сайт' }[kind],
    submit: edit ? 'Сохранить изменения' : 'Сохранить',
    fields,
    onSubmit: (v) => {
      const data = { kind, name: v.name.trim(), link: (v.link || '').trim(), image: (v.image || '').trim(), desc: (v.desc || '').trim(), category: v.category || '', store: (v.store || '').trim(), price: L.num(v.price), currency: v.currency || '₪', size: (v.size || '').trim(), date: v.date || '' };
      return edit ? S.updateStyle(x, data) : S.addStyle({ owner: ui.sOwner, ...data });
    },
    onOpen: (form) => {
      if (!edit) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'o'; b.textContent = 'Удалить';
      b.dataset.act = 'styleDel'; b.dataset.v = String(S.data.style.indexOf(x));
      form.appendChild(b);
    },
  });
}

const VIEWS = { home: viewHome, budget: viewBudget, shop: viewShop, recipes: viewRecipes, wish: viewWish, travel: viewTravel, style: viewStyle };
const TITLES = { home: 'Главная', budget: 'Бюджет', shop: 'Покупки', recipes: 'Рецепты', wish: 'Вишлист', travel: 'Путешествия', style: 'Стиль' };

function render() {
  const scroll = window.scrollY;
  $('#title').textContent = TITLES[ui.tab];
  $('#view').innerHTML = VIEWS[ui.tab]();
  document.querySelectorAll('.nav button').forEach((b) => b.classList.toggle('on', b.dataset.v === ui.tab));
  const banner = S.status.offline
    ? `<div class="banner bad">Нет связи с таблицей, показаны последние сохранённые данные. ${esc(S.status.error)}</div>`
    : S.status.mode === 'sheet' && S.status.checked && (S.status.missing.length || S.status.scriptVersion < S.REQUIRED_SCRIPT_VERSION) ? `<div class="banner bad">Скрипт в таблице устарел${S.status.missing.length ? ': он не отдаёт листы «' + esc(S.status.missing.join('», «')) + '»' : ''}, часть данных может не сохраняться. Вставь свежий Code.gs и создай новую версию развёртывания (apps-script/README.md).</div>`
    : S.status.mode === 'demo' ? '<div class="banner">Демо-данные. Они хранятся только на этом устройстве. Таблицу можно подключить в настройках (⚙).</div>' : '';
  $('#banners').innerHTML = banner;
  $('#fab').hidden = !['budget', 'shop'].includes(ui.tab);
  window.scrollTo(0, scroll);
}

// ---------- Формы ----------

function field(f) {
  const id = 'f_' + f.name;
  const req = f.required ? 'required' : '';
  let input;
  if (f.type === 'select') input = `<select id="${id}" name="${f.name}" ${req}>${f.options.map((o) => `<option value="${esc(o)}" ${o === f.value ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  else if (f.type === 'photo') {
    return `<div class="fld photo" data-photo="${f.name}">${esc(f.label)}
      <input type="hidden" name="${f.name}" value="${esc(f.value || '')}">
      <div class="pv" hidden><img alt="" class="pvimg"><button type="button" class="o sm" data-photo-clear>Убрать</button></div>
      <label class="o filebtn">📷 Выбрать фото<input type="file" accept="image/*" hidden data-photo-file></label>
      <input type="url" class="pu" placeholder="или вставь ссылку на картинку" data-photo-url>
      <div class="m" data-photo-msg></div></div>`;
  }
  else if (f.type === 'textarea') input = `<textarea id="${id}" name="${f.name}" rows="4" placeholder="${esc(f.placeholder || '')}" ${req}></textarea>`;
  else input = `<input id="${id}" name="${f.name}" type="${f.type || 'text'}" ${f.type === 'number' ? 'inputmode="decimal" step="any"' : ''} value="${esc(f.value ?? '')}" placeholder="${esc(f.placeholder || '')}" ${req}>`;
  return `<label class="fld" for="${id}">${esc(f.label)}${input}</label>`;
}

function openForm({ title, fields, submit = 'Сохранить', hint = '', onSubmit, onOpen }) {
  const m = $('#modal');
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="row"><h2>${esc(title)}</h2><button type="button" class="x" data-act="close" aria-label="Закрыть">×</button></div>${hint ? `<div class="m">${esc(hint)}</div>` : ''}<form novalidate>${fields.map(field).join('')}<button class="primary" type="submit">${esc(submit)}</button></form></div>`;
  m.hidden = false;
  const form = m.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    const v = Object.fromEntries(new FormData(form));
    closeModal();
    const err = await onSubmit(v);
    if (err) toast(err);
    render();
  });
  wirePhotos(form);
  if (onOpen) onOpen(form);
  const first = form.querySelector('input,select,textarea');
  if (first) first.focus();
}

// Уменьшаем фото до небольшой миниатюры, чтобы оно влезло в ячейку таблицы (лимит 50 000 знаков).
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      URL.revokeObjectURL(url);
      for (const [side, q] of [[360, 0.75], [300, 0.7], [240, 0.65], [180, 0.6]]) {
        const k = Math.min(1, side / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * k));
        c.height = Math.max(1, Math.round(im.height * k));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(im, 0, 0, c.width, c.height);
        const d = c.toDataURL('image/jpeg', q);
        if (d.length < 40000) return resolve(d);
      }
      reject(new Error('Фото слишком сложное, выбери другое.'));
    };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Не удалось открыть это фото.')); };
    im.src = url;
  });
}

function wirePhotos(form) {
  form.querySelectorAll('[data-photo]').forEach((box) => {
    const hidden = box.querySelector('input[type=hidden]');
    const pv = box.querySelector('.pv');
    const pimg = box.querySelector('.pvimg');
    const msg = box.querySelector('[data-photo-msg]');
    const urlIn = box.querySelector('[data-photo-url]');
    const set = (v) => {
      hidden.value = v;
      pv.hidden = !v;
      if (v) pimg.src = v;
    };
    set(hidden.value);
    box.querySelector('[data-photo-file]').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      msg.textContent = 'Обрабатываю…';
      try { set(await shrinkImage(f)); urlIn.value = ''; msg.textContent = ''; } catch (err) { msg.textContent = err.message; }
    });
    urlIn.addEventListener('input', () => set(safeUrl(urlIn.value.trim())));
    box.querySelector('[data-photo-clear]').addEventListener('click', () => { set(''); urlIn.value = ''; });
  });
}

function closeModal() {
  $('#modal').hidden = true;
  $('#modal').innerHTML = '';
}

const isoToday = () => L.iso(new Date());

function formOp() {
  const country = ui.country;
  const cur = L.CUR[country];
  openForm({
    title: 'Новая операция',
    fields: [
      { name: 'type', label: 'Тип', type: 'select', options: ['Расход', 'Доход'], value: 'Расход' },
      { name: 'amount', label: 'Сумма', type: 'number', required: true },
      { name: 'currency', label: 'Валюта', type: 'select', options: ['₪', '₽'], value: cur },
      { name: 'category', label: 'Категория', type: 'select', options: [''] },
      { name: 'sub', label: 'Подкатегория', type: 'select', options: [''] },
      { name: 'desc', label: 'Описание', type: 'text', placeholder: 'например, такси' },
      { name: 'date', label: 'Дата', type: 'date', value: isoToday(), required: true },
    ],
    onOpen(form) {
      const fill = () => {
        const type = form.type.value;
        const c = L.COUNTRY_BY_CUR[form.currency.value];
        const cats = S.catsFor(type, c);
        const prev = form.category.value;
        form.category.innerHTML = cats.map((x) => `<option>${esc(x.name)}</option>`).join('');
        if (cats.some((x) => x.name === prev)) form.category.value = prev;
        const subs = (cats.find((x) => x.name === form.category.value) || { subs: [] }).subs;
        form.sub.innerHTML = '<option value=""></option>' + subs.map((s) => `<option>${esc(s)}</option>`).join('');
        form.sub.closest('label').hidden = subs.length === 0;
      };
      form.type.addEventListener('change', fill);
      form.currency.addEventListener('change', fill);
      form.category.addEventListener('change', fill);
      if (ui.tab === 'shop' && form.type.value === 'Расход') {
        form.currency.value = '₪';
        fill();
        if ([...form.category.options].some((o) => o.value === 'Продукты')) { form.category.value = 'Продукты'; fill(); }
      } else fill();
    },
    onSubmit: (v) => {
      const amount = L.num(v.amount);
      if (!(amount > 0)) return 'Сумма должна быть больше нуля.';
      const d = L.parseDate(v.date);
      const res = S.addOp({ date: v.date, type: v.type, country: L.COUNTRY_BY_CUR[v.currency], category: v.category, sub: v.sub || '', desc: v.desc || v.category, amount, currency: v.currency });
      return Promise.resolve(res).then((r) => {
        if (d && v.type === 'Расход' && v.category === 'Продукты' && v.currency === '₪') {
          ui.shopOff = (d.getFullYear() - today.getFullYear()) * 12 + d.getMonth() - today.getMonth();
          const w = L.weeksOfMonth(d.getFullYear(), d.getMonth()).find((x) => d >= x.start && L.iso(d) <= L.iso(x.end));
          if (w) { ui.openWeek = w.n; toast(`Записано в неделю ${w.n} (${L.ddmm(w.start)} – ${L.ddmm(w.end)})`); }
        }
        return typeof r === 'string' ? r : undefined;
      });
    },
  });
}

function formFuture() {
  openForm({
    title: 'Будущий расход',
    fields: [
      { name: 'name', label: 'Название', required: true },
      { name: 'amount', label: 'Сумма', type: 'number', required: true },
      { name: 'currency', label: 'Валюта', type: 'select', options: ['₪', '₽'], value: L.CUR[ui.country] },
      { name: 'date', label: 'Дата', type: 'date', required: true },
      { name: 'source', label: 'Источник', type: 'select', options: ['Налог', 'Вишлист', 'Путешествия', 'Покупки', 'Другое'], value: 'Налог' },
    ],
    onSubmit: (v) => S.addFuture({ date: v.date, name: v.name, amount: L.num(v.amount), currency: v.currency, source: v.source, note: '' }),
  });
}

function formWeekItem(w) {
  openForm({
    title: `Позиция на неделю ${w.n}`,
    fields: [{ name: 'name', label: 'Что купить', required: true }, { name: 'plan', label: 'Плановая цена, ₪', type: 'number', required: true }],
    onSubmit: (v) => S.addPlanItem({ weekStart: L.iso(w.start), name: v.name.trim(), plan: L.num(v.plan), currency: '₪', category: 'Продукты', sub: '', budget: weekPlan(w).budget }),
  });
}

function formBudget(w) {
  openForm({
    title: `Бюджет недели ${w.n}`,
    fields: [{ name: 'budget', label: 'Бюджет на закупку, ₪', type: 'number', required: true, value: weekPlan(w).budget || '' }],
    onSubmit: (v) => S.addPlanItem({ weekStart: L.iso(w.start), name: '(бюджет)', plan: 0, currency: '₪', category: '', sub: '', budget: L.num(v.budget) }),
  });
}

function formTracked() {
  openForm({
    title: 'Отслеживать товар',
    fields: [
      { name: 'name', label: 'Товар', required: true },
      { name: 'store', label: 'Магазин', value: 'Кешет Таамим' },
      { name: 'branch', label: 'Филиал', value: 'Кирьят-Хаим' },
      { name: 'threshold', label: 'Порог цены, ₪', type: 'number' },
      { name: 'image', label: 'Фото (необязательно)', type: 'photo' },
    ],
    onSubmit: (v) => S.addTracked({ name: v.name.trim(), store: v.store, branch: v.branch, threshold: L.num(v.threshold), last: 0, onSale: false, checked: '', image: (v.image || '').trim() }),
  });
}

function formSmall(x) {
  const edit = !!x;
  const cur = x || {};
  openForm({
    title: edit ? `Изменить: ${cur.name}` : 'Что нужно купить',
    submit: edit ? 'Сохранить изменения' : 'Добавить',
    fields: [
      { name: 'name', label: 'Название', required: true, value: cur.name || '' },
      { name: 'desc', label: 'Описание', value: cur.desc || '', placeholder: 'размер, цвет, где искать' },
      { name: 'image', label: 'Фото (необязательно)', type: 'photo', value: cur.image || '' },
    ],
    onSubmit: (v) => {
      const data = { name: v.name.trim(), desc: v.desc.trim(), image: v.image.trim() };
      return edit ? S.updateSmall(x, data) : S.addSmall(data);
    },
  });
}

const CUR_BY_CODE = { ILS: '₪', NIS: '₪', RUB: '₽' };

// Спрашивает цену на сайте по ссылке и приводит ответ к виду для хотелки.
async function sitePrice(link, cur) {
  const r = await S.lookupPrice(link);
  if (!r.ok) return { ok: false, msg: r.error || 'Не получилось узнать цену.' };
  const code = CUR_BY_CODE[String(r.currency || '').toUpperCase()];
  if (r.currency && !code) return { ok: false, msg: `Цена на странице в ${r.currency}, пересчитывать не умею. Впиши вручную.` };
  if (code && code !== cur) return { ok: false, msg: `Цена на странице ${L.fmt(r.price, code)}, а у хотелки валюта ${cur}. Смени валюту или впиши вручную.` };
  const note = r.several ? ' (на странице несколько вариантов, взята самая низкая, проверь)' : '';
  return { ok: true, price: r.price, store: r.host, title: r.title, image: r.image, msg: `Цена на сайте ${r.host}: ${L.fmt(r.price, cur)}${note}` };
}

function formWish(w) {
  const edit = !!w;
  const cur = w || {};
  openForm({
    title: edit ? `Изменить: ${cur.name}` : `Новая хотелка: ${ui.owner}`,
    submit: edit ? 'Сохранить изменения' : 'Сохранить',
    fields: [
      { name: 'name', label: 'Название', required: true, value: cur.name },
      { name: 'price', label: 'Моя цена (на сколько копим)', type: 'number', value: cur.price || '' },
      { name: 'currency', label: 'Валюта', type: 'select', options: ['₪', '₽'], value: cur.currency || '₪' },
      { name: 'salePrice', label: 'Цена на сайте (если знаешь)', type: 'number', value: cur.salePrice || '' },
      { name: 'saleStore', label: 'Магазин (где эта цена)', value: cur.saleStore || '' },
      { name: 'link', label: 'Ссылка на магазин', value: cur.link || '' },
      { name: 'image', label: 'Фото (необязательно)', type: 'photo', value: cur.image || '' },
      { name: 'desc', label: 'Описание', value: cur.desc || '' },
      { name: 'when', label: 'Когда планируешь купить', type: 'select', options: WHEN, value: cur.when || WHEN[0] },
      { name: 'priority', label: 'Приоритет', type: 'select', options: ['Высокий', 'Средний', 'Низкий'], value: cur.priority || 'Средний' },
    ],
    onOpen(form) {
      const lab = form.link.closest('label');
      const box = document.createElement('div');
      box.className = 'fld';
      box.innerHTML = '<button type="button" class="o">🔎 Узнать цену по ссылке</button><div class="m" data-price-msg></div>';
      lab.after(box);
      const msg = box.querySelector('[data-price-msg]');
      let last = '';
      let busy = false;
      const run = async () => {
        if (busy) return;
        busy = true;
        try { await go(); } finally { busy = false; }
      };
      const go = async () => {
        const link = form.link.value.trim();
        if (!link) { msg.textContent = 'Сначала вставь ссылку.'; return; }
        last = link;
        msg.textContent = 'Смотрю цену…';
        const r = await sitePrice(link, form.currency.value);
        msg.textContent = r.msg;
        if (!r.ok) return;
        form.salePrice.value = r.price;
        if (!form.saleStore.value) form.saleStore.value = r.store;
        if (!form.name.value && r.title) form.name.value = r.title.slice(0, 80);
        if (!form.price.value) form.price.value = r.price;
        const hid = form.querySelector('input[type=hidden][name=image]');
        if (hid && !hid.value && /^https?:/i.test(r.image || '')) {
          hid.value = r.image;
          const pv = form.querySelector('.pv');
          pv.hidden = false;
          pv.querySelector('.pvimg').src = r.image;
        }
      };
      box.querySelector('button').addEventListener('click', run);
      form.link.addEventListener('change', () => { if (S.isSheetMode() && form.link.value.trim() && form.link.value.trim() !== last && !form.salePrice.value) run(); });
    },
    onSubmit: (v) => {
      const data = { name: v.name.trim(), price: L.num(v.price), currency: v.currency, salePrice: L.num(v.salePrice), saleStore: (v.saleStore || '').trim(), link: v.link.trim(), desc: v.desc.trim(), when: v.when, priority: v.priority, image: v.image.trim() };
      return edit ? S.updateWish(w, data) : S.addWish({ owner: ui.owner, ...data });
    },
  });
}

const FLIGHT_CUR = { ILS: '₪', NIS: '₪', RUB: '₽', USD: '$', EUR: '€' };

// Минимальная цена билета по ссылке. Возвращает { ok, price, cur, msg }.
async function flightPrice(link) {
  const r = await S.lookupPrice(link, 'min');
  if (!r.ok) return { ok: false, msg: r.error || 'Не получилось узнать цену.' };
  const cur = FLIGHT_CUR[String(r.currency || '').toUpperCase()] || r.currency || '';
  const note = r.approx ? ' (взята самая низкая цена из текста страницы, проверь по ссылке)' : r.several ? ' (на странице несколько вариантов, взята самая низкая)' : '';
  return { ok: true, price: r.price, cur, msg: `Минимальная цена: ${L.fmt(r.price, cur)}${note}` };
}

function formTrip(t) {
  const edit = !!t;
  const cur = t || {};
  let found = null;
  openForm({
    title: edit ? `Изменить: ${cur.name}` : 'Новая поездка',
    submit: edit ? 'Сохранить изменения' : 'Сохранить',
    fields: [
      { name: 'name', label: 'Направление', required: true, value: cur.name || '' },
      { name: 'best', label: 'Лучшие месяцы', placeholder: 'например, апр – июн', value: cur.best || '' },
      { name: 'start', label: 'Дата начала', type: 'date', value: cur.start || '' },
      { name: 'end', label: 'Дата завершения', type: 'date', value: cur.end || '' },
      { name: 'currency', label: 'Валюта', type: 'select', options: ['₪', '₽'], value: cur.currency || '₪' },
      { name: 'flights', label: 'Авиабилеты (бюджет)', type: 'number', value: cur.flights || '' },
      { name: 'flightLink', label: 'Ссылка на авиабилеты', type: 'url', value: cur.flightLink || '', placeholder: 'https://...' },
      { name: 'stay', label: 'Жильё (бюджет)', type: 'number', value: cur.stay || '' },
      { name: 'food', label: 'Питание', type: 'number', value: cur.food || '' },
      { name: 'transport', label: 'Транспорт', type: 'number', value: cur.transport || '' },
      { name: 'fun', label: 'Развлечения', type: 'number', value: cur.fun || '' },
      { name: 'image', label: 'Фото (необязательно)', type: 'photo', value: cur.image || '' },
    ],
    onOpen(form) {
      const syncEnd = () => { form.end.min = form.start.value || ''; };
      form.start.addEventListener('change', syncEnd);
      syncEnd();
      const box = document.createElement('div');
      box.className = 'fld';
      box.innerHTML = '<button type="button" class="o">🔎 Узнать минимальную цену по ссылке</button><div class="m" data-price-msg></div>';
      form.flightLink.closest('label').after(box);
      const msg = box.querySelector('[data-price-msg]');
      let busy = false;
      box.querySelector('button').addEventListener('click', async () => {
        const link = form.flightLink.value.trim();
        if (!link) { msg.textContent = 'Сначала вставь ссылку.'; return; }
        if (busy) return;
        busy = true;
        msg.textContent = 'Смотрю цену…';
        const r = await flightPrice(link);
        busy = false;
        msg.textContent = r.msg;
        found = r.ok ? r : null;
        if (r.ok && !form.flights.value && (r.cur === form.currency.value)) form.flights.value = r.price;
      });
    },
    onSubmit: (v) => {
      const sp = v.start && v.end ? L.tripSpan(v.start, v.end) : true;
      if (!sp) return 'Дата завершения раньше даты начала.';
      const data = { name: v.name.trim(), best: v.best, start: v.start, end: v.end, currency: v.currency, flights: L.num(v.flights), flightLink: v.flightLink.trim(), stay: L.num(v.stay), food: L.num(v.food), transport: L.num(v.transport), fun: L.num(v.fun), image: v.image.trim() };
      if (found) Object.assign(data, { flightMin: found.price, flightCur: found.cur, flightChecked: isoToday() });
      if (edit) return S.updateTrip(t, data);
      return S.addTrip({ id: 'T' + Date.now().toString(36), fareDrop: 0, flightMin: 0, flightCur: '', flightChecked: '', ...data });
    },
  });
}

function formPlace(k) {
  const edit = Number.isInteger(k);
  const places = tripPlaces(ui.trip).map((p) => ({ name: p.name, nights: p.nights }));
  const cur = edit ? places[k] : {};
  openForm({
    title: edit ? 'Изменить место' : 'Новое место',
    hint: 'Лучше с городом, например «Колизей, Рим», тогда ссылка в Google Maps найдёт точное место.',
    fields: [{ name: 'name', label: 'Название', required: true, value: cur.name || '' }, { name: 'nights', label: 'Ночей', type: 'number', value: cur.nights || 2, required: true }],
    onSubmit: (v) => {
      const p = { name: v.name.trim(), nights: Math.max(1, Math.round(L.num(v.nights))) };
      if (edit) places[k] = p; else places.push(p);
      return S.setPlaces(ui.trip, places);
    },
  });
}

function formLodging(x) {
  const edit = !!x;
  const cur = x || {};
  const trip = S.data.trips.find((t) => t.id === ui.trip) || {};
  openForm({
    title: edit ? `Изменить: ${cur.name}` : 'Новое жильё',
    submit: edit ? 'Сохранить изменения' : 'Сохранить',
    fields: [
      { name: 'name', label: 'Название', required: true, value: cur.name || '' },
      { name: 'from', label: 'Заезд', type: 'date', value: cur.from || trip.start || '' },
      { name: 'to', label: 'Выезд', type: 'date', value: cur.to || trip.end || '' },
      { name: 'price', label: 'Цена за всё проживание', type: 'number', value: cur.price || '' },
      { name: 'currency', label: 'Валюта', type: 'select', options: ['₪', '₽', '$', '€'], value: cur.currency || trip.currency || '₪' },
      { name: 'link', label: 'Ссылка', type: 'url', value: cur.link || '', placeholder: 'https://...' },
      { name: 'image', label: 'Картинка', type: 'photo', value: cur.image || '' },
    ],
    onOpen(form) {
      const nextDay = (s) => { const d = L.parseDate(s); if (!d) return ''; d.setDate(d.getDate() + 1); return L.iso(d); };
      const sync = (auto) => {
        const min = nextDay(form.from.value);
        form.to.min = min;
        // выезд всегда позже заезда: подставляем следующий день, чтобы календарь открывался рядом с нужной датой
        if (min && (!form.to.value || form.to.value < min || auto === 'force')) form.to.value = min;
      };
      form.from.addEventListener('change', () => sync(form.from.value >= form.to.value ? 'force' : ''));
      sync('');
    },
    onSubmit: (v) => {
      if (v.from && v.to && !(v.to > v.from)) return 'Выезд должен быть позже заезда.';
      const data = { name: v.name.trim(), from: v.from, to: v.to, price: L.num(v.price), currency: v.currency, link: v.link.trim(), image: v.image.trim() };
      return edit ? S.updateLodging(x, data) : S.addLodging({ tripId: ui.trip, ...data });
    },
  });
}

function formRoute() {
  openForm({
    title: 'Маршрут из Google Maps',
    hint: 'Построй маршрут в Google Maps, скопируй длинную ссылку из адресной строки и вставь сюда. Можно и список мест, по одному в строке. Список мест заменится.',
    fields: [{ name: 'raw', label: 'Ссылка или список', type: 'textarea', placeholder: 'https://www.google.com/maps/dir/...', required: true }],
    submit: 'Импортировать',
    onSubmit: (v) => {
      const r = L.parseRoute(v.raw);
      if (r.error) return r.error;
      toast('Загружено мест: ' + r.names.length + '. Ночи выставлены по 2, поправь кнопками.');
      return S.setPlaces(ui.trip, r.names.map((name) => ({ name, nights: 2 })));
    },
  });
}

function formSettings() {
  openForm({
    title: 'Настройки',
    hint: S.isSheetMode() ? 'Подключена Google Таблица.' : 'Сейчас демо-режим. Вставь адрес и ключ из инструкции apps-script/README.md.',
    fields: [
      { name: 'who', label: 'Кто пользуется этим телефоном', type: 'select', options: ['Я', 'Муж'], value: S.settings.who },
      { name: 'url', label: 'Адрес скрипта (Apps Script)', value: S.settings.url, placeholder: 'https://script.google.com/macros/s/.../exec' },
      { name: 'key', label: 'Секретный ключ', type: 'password', value: S.settings.key },
    ],
    submit: 'Сохранить и перезагрузить',
    onSubmit: (v) => {
      S.saveSettings({ who: v.who, url: v.url.trim(), key: v.key.trim() });
      location.reload();
      return '';
    },
    onOpen(form) {
      if (S.isSheetMode()) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'o';
        b.textContent = '🔗 Ссылка для другого устройства';
        const note = document.createElement('div');
        note.className = 'm';
        note.textContent = 'Ссылка содержит доступ к таблице. Отправь её только мужу, в личном сообщении, и никому больше.';
        b.addEventListener('click', async () => {
          const payload = btoa(unescape(encodeURIComponent(JSON.stringify({ url: S.settings.url, key: S.settings.key, who: S.settings.who === 'Я' ? 'Муж' : 'Я' })))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          const link = location.origin + location.pathname + '#setup=' + payload;
          try { await navigator.clipboard.writeText(link); toast('Ссылка скопирована. Отправь её мужу.'); } catch (e) { window.prompt('Скопируй ссылку:', link); }
        });
        form.appendChild(b);
        form.appendChild(note);
      }
      if (!S.isSheetMode()) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'o';
        b.textContent = 'Сбросить демо-данные';
        b.addEventListener('click', () => { S.resetDemo(); closeModal(); render(); toast('Демо-данные восстановлены.'); });
        form.appendChild(b);
      }
    },
  });
}

// ---------- События ----------

const weekByN = (n) => L.weeksOfMonth(today.getFullYear(), today.getMonth()).find((w) => w.n === +n);

const ACTIONS = {
  close: () => closeModal(),
  nav: (v) => { ui.tab = v; ui.trip = null; render(); },
  country: (v) => { ui.country = v; render(); },
  monthPrev: () => { ui.monthOff -= 1; render(); },
  monthNext: () => { if (ui.monthOff < 0) ui.monthOff += 1; render(); },
  dtab: (v) => { ui.dtab = v; render(); },
  showAll: () => { ui.showAll = !ui.showAll; render(); },
  addOp: () => formOp(),
  addFuture: () => formFuture(),
  shopTab: (v) => { ui.shopTab = v; render(); },
  shopMonth: (v) => { ui.shopOff += +v; ui.openWeek = null; render(); },
  openWeek: (v) => { ui.openWeek = isDesktop() || ui.openWeek !== +v ? +v : 0; render(); },
  addPlan: (v) => formWeekItem(weekByN(v)),
  setBudget: (v) => formBudget(weekByN(v)),
  addTracked: () => formTracked(),
  owner: (v) => { ui.owner = v; render(); },
  onlySale: () => { ui.onlySale = !ui.onlySale; render(); },
  addWish: () => formWish(),
  sOwner: (v) => { ui.sOwner = v; ui.sCat = ''; render(); },
  sKind: (v) => { ui.sKind = v; ui.sCat = ''; render(); },
  sCat: (v) => { ui.sCat = v; render(); },
  addStyle: () => formStyle(),
  styleEdit: (v) => { const x = S.data.style[+v]; if (x) formStyle(x); },
  styleDel: (v) => {
    const x = S.data.style[+v];
    if (!x) return;
    openForm({ title: `Удалить «${x.name}»?`, fields: [], submit: 'Удалить', hint: 'Запись будет удалена из списка и из таблицы.', onSubmit: () => S.deleteStyle(x) });
  },
  addSmall: () => formSmall(),
  smallEdit: (v) => { const x = S.data.smalls[+v]; if (x) formSmall(x); },
  smallDel: (v) => {
    const x = S.data.smalls[+v];
    if (!x) return;
    openForm({
      title: `Удалить «${x.name}»?`, fields: [], submit: 'Удалить',
      hint: 'Запись будет удалена из списка и из таблицы.',
      onSubmit: () => S.deleteSmall(x),
    });
  },
  wishEdit: (v) => { const w = S.data.wishes[+v]; if (w) formWish(w); },
  wishRefresh: async (v) => {
    const w = S.data.wishes[+v];
    if (!w || !w.link) return;
    toast('Смотрю цену…');
    const r = await sitePrice(w.link, w.currency);
    if (!r.ok) { toast(r.msg); return; }
    const err = await S.updateWish(w, { salePrice: r.price, saleStore: w.saleStore || r.store });
    toast(err || r.msg);
    render();
  },
  wishView: (v) => { ui.wishView = v; render(); },
  wishOpen: (v) => openWishCard(+v),
  wcDo: (v) => { const [act, i] = String(v).split(':'); closeModal(); ACTIONS[act](i); },
  wcPlus: async (v) => { await ACTIONS.wishPlus(v); openWishCard(+v); },
  wcRefresh: async (v) => { await ACTIONS.wishRefresh(v); openWishCard(+v); },
  wishBuy: async (v) => {
    const w = S.data.wishes[+v];
    if (!w) return;
    const err = await S.setWishBought(w, isoToday());
    toast(err || `«${w.name}» куплено! Смотри во вкладке «Достижения»`);
    render();
  },
  wishUnbuy: async (v) => {
    const w = S.data.wishes[+v];
    if (!w) return;
    const err = await S.setWishBought(w, '');
    if (err) toast(err);
    render();
  },
  wishDel: (v) => {
    const w = S.data.wishes[+v];
    if (!w) return;
    openForm({
      title: `Удалить «${w.name}»?`, fields: [], submit: 'Удалить',
      hint: 'Хотелка будет удалена из списка и из таблицы. Это нельзя отменить.',
      onSubmit: () => S.deleteWish(w),
    });
  },
  wishPlus: async (v) => {
    const w = S.data.wishes[+v];
    if (!w) return;
    const err = await S.setWishSaved(w, Math.min(L.wishGoal(w) || Infinity, L.num(w.saved) + 100));
    if (err) toast(err);
    render();
  },
  trip: (v) => { ui.trip = v; window.scrollTo(0, 0); render(); },
  tripEdit: () => { const t = S.data.trips.find((x) => x.id === ui.trip); if (t) formTrip(t); },
  tripDel: () => {
    const t = S.data.trips.find((x) => x.id === ui.trip);
    if (!t) return;
    openForm({
      title: `Удалить поездку «${t.name}»?`, fields: [], submit: 'Удалить',
      hint: 'Вместе с поездкой удалятся её места и варианты жилья. Это нельзя отменить.',
      onSubmit: async () => { const err = await S.deleteTrip(t); if (!err) ui.trip = null; return err; },
    });
  },
  flightRefresh: async () => {
    const t = S.data.trips.find((x) => x.id === ui.trip);
    if (!t || !t.flightLink) return;
    toast('Смотрю цену…');
    const r = await flightPrice(t.flightLink);
    if (!r.ok) { toast(r.msg); return; }
    const sameCur = !t.flightCur || t.flightCur === r.cur;
    const drop = sameCur && t.flightMin > 0 && r.price < t.flightMin ? Math.round((1 - r.price / t.flightMin) * 100) : 0;
    const patch = { flightMin: r.price, flightCur: r.cur, flightChecked: isoToday(), fareDrop: drop };
    if (!t.flights && r.cur === t.currency) patch.flights = r.price;
    const err = await S.updateTrip(t, patch);
    toast(err || r.msg + (drop ? ` Дешевле, чем в прошлый раз, на ${drop}%.` : ''));
    render();
  },
  addLodging: () => formLodging(),
  lodgingEdit: (v) => { const x = S.data.lodging[+v]; if (x) formLodging(x); },
  lodgingDel: (v) => {
    const x = S.data.lodging[+v];
    if (!x) return;
    openForm({ title: `Удалить «${x.name}»?`, fields: [], submit: 'Удалить', hint: 'Вариант жилья будет удалён.', onSubmit: () => S.deleteLodging(x) });
  },
  placeEdit: (v) => formPlace(+v),
  placeDel: (v) => {
    const places = tripPlaces(ui.trip).map((p) => ({ name: p.name, nights: p.nights }));
    const p = places[+v];
    if (!p) return;
    openForm({ title: `Удалить место «${p.name}»?`, fields: [], submit: 'Удалить', onSubmit: () => { places.splice(+v, 1); return S.setPlaces(ui.trip, places); } });
  },
  tripBack: () => { ui.trip = null; render(); },
  addTrip: () => formTrip(),
  addPlace: () => formPlace(),
  importRoute: () => formRoute(),
  nights: async (v, el) => {
    const places = tripPlaces(ui.trip).map((p) => ({ name: p.name, nights: p.nights }));
    const k = +v;
    if (!places[k]) return;
    places[k].nights = Math.max(1, places[k].nights + +el.dataset.d);
    const err = await S.setPlaces(ui.trip, places);
    if (err) toast(err);
    render();
  },
  recTab: (v) => { ui.recTab = v; render(); },
  recMeal: (v) => { ui.meal = v; render(); },
  recSrcSet: (v) => { ui.recSrc = v; render(); },
  recKid: () => { ui.kidOnly = !ui.kidOnly; render(); },
  recSort: () => { ui.recSort = ui.recSort === 'score' ? 'time' : 'score'; render(); },
  recOpen: (v) => { const r = recById(v); if (r) openRecipe(r); },
  recPlus: (v) => { rec.sel[v] = (rec.sel[v] || 0) + 1; saveRec(); render(); },
  recMinus: (v) => { rec.sel[v] = Math.max(0, (rec.sel[v] || 0) - 1); if (!rec.sel[v]) delete rec.sel[v]; saveRec(); render(); },
  recToggle: (v) => { if (rec.sel[v]) delete rec.sel[v]; else rec.sel[v] = 1; saveRec(); closeModal(); render(); toast(rec.sel[v] ? 'Добавлено в список покупок.' : 'Убрано из списка.'); },
  recHave: (v, el) => { if (el.checked) rec.have[v] = true; else delete rec.have[v]; saveRec(); render(); },
  recClear: () => openForm({ title: 'Очистить список?', fields: [], submit: 'Очистить', hint: 'Выбранные блюда и отметки «есть дома» сбросятся.', onSubmit: () => { rec.sel = {}; rec.have = {}; saveRec(); return ''; } }),
  recCopy: async () => {
    try { await navigator.clipboard.writeText(recText()); toast('Список скопирован.'); } catch (e) { toast('Не получилось скопировать: браузер не дал доступ к буферу.'); }
  },
  recShare: async () => { try { await navigator.share({ title: 'Список покупок', text: recText() }); } catch (e) { /* отменено */ } },
  settings: () => formSettings(),
};

document.addEventListener('click', (e) => {
  if (e.target.closest('a')) return; // ссылки внутри карточек работают как ссылки
  const el = e.target.closest('[data-act]');
  if (el && ACTIONS[el.dataset.act]) ACTIONS[el.dataset.act](el.dataset.v, el);
  else if (e.target.id === 'modal') closeModal();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'recQ') return;
  ui.recQ = e.target.value;
  const box = $('#recCards');
  if (box) box.innerHTML = recCards();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
  const el = e.target.closest && e.target.closest('[role=button][data-act]');
  if (el && el === e.target && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); el.click(); }
});

document.querySelectorAll('.nav button').forEach((b) => { b.dataset.act = 'nav'; });

// Подключение устройства по ссылке «#setup=…» (из настроек другого устройства).
function setupFromLink() {
  const m = location.hash.match(/^#setup=([^&\s]+)/);
  if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search); // ключ не оставляем в адресной строке
  let cfg;
  try {
    const b64 = decodeURIComponent(m[1]).replace(/-/g, '+').replace(/_/g, '/');
    cfg = JSON.parse(decodeURIComponent(escape(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)))));
  } catch (e) { cfg = null; }
  if (!cfg || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(cfg.url || '') || !cfg.key) {
    toast('Ссылка для подключения повреждена или обрезана. Попроси отправить её заново.');
    return false;
  }
  openForm({
    title: 'Подключить это устройство?',
    hint: `Приложение будет работать с общей таблицей (скрипт …${cfg.url.slice(-14, -5)}). Подключай только по ссылке, которую прислал тебе близкий человек.`,
    fields: [],
    submit: 'Подключить',
    onSubmit: () => {
      S.saveSettings({ url: cfg.url, key: String(cfg.key), who: cfg.who === 'Муж' ? 'Муж' : 'Я' });
      location.reload();
      return '';
    },
  });
  return true;
}

(async function start() {
  const cw = L.weeksOfMonth(today.getFullYear(), today.getMonth()).find((w) => today >= w.start && today <= w.end);
  ui.openWeek = cw ? cw.n : null;
  render();
  setupFromLink();
  if (S.initFast()) {
    // данные с прошлого раза показываем сразу, свежие подгружаются в фоне
    $('#loading').hidden = true;
    render();
    $('#sync').hidden = false;
    await S.refresh();
    render();
    $('#sync').hidden = true;
  } else {
    await S.init();
    $('#loading').hidden = true;
    render();
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
