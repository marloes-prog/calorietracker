'use strict';
// ---------- Bakje Geluk weekmenu's ----------
// De recepten zijn betaalde content en staan daarom niet in deze (openbare) repo. Marloes leest ze
// eenmalig in uit een bestand; ze staan daarna alleen in localStorage op haar telefoon.
// Wordt vóór app.js geladen: hier alleen functies, die pas bij aanroep S, save() enz. gebruiken.

const BG_KEY = 'calorietracker.bakjegeluk';
const DINER_PERSONEN = 3; // 2 volwassenen en 2 kinderen; de kinderen tellen samen als 1
const SLOTS = [
  { id: 'ontbijt', name: 'Ontbijt', lijst: 'Ontbijt', meal: 'breakfast', icon: '🍳' },
  { id: 'tuss1', name: 'Tussendoortje ochtend', lijst: 'Tussendoortje', meal: 'snack', icon: '🍎' },
  { id: 'lunch', name: 'Lunch', lijst: 'Lunch', meal: 'lunch', icon: '🥪' },
  { id: 'tuss2', name: 'Tussendoortje middag', lijst: 'Tussendoortje', meal: 'snack', icon: '🥕' },
  { id: 'diner', name: 'Diner', lijst: 'Diner', meal: 'dinner', icon: '🍝', persons: DINER_PERSONEN },
  { id: 'bakje', name: 'Bakje Geluk', lijst: 'Bakje Geluk', meal: 'snack', icon: '🍨' },
];
const slotOf = id => SLOTS.find(s => s.id === id);

let BG = null;
function bg() {
  if (!BG) {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(BG_KEY)); } catch { }
    const list = d?.gerechten || [];
    BG = { list, byId: Object.fromEntries(list.map(g => [g.id, g])), weekmenus: d?.weekmenus || [] };
  }
  return BG;
}
const plan = () => (S.plan ||= {});
const dishAt = (day, slot) => bg().byId[plan()[day]?.[slot]];
const eatenEntry = (day, slot) => (S.diary[day] || []).find(e => e.menu?.slot === slot);
// De week loopt van zaterdag t/m vrijdag: AH bezorgt de boodschappen op vrijdagavond.
const weekStart = k => shiftDay(k, -((toDate(k).getDay() + 1) % 7));
const weekLabel = wk => [wk, shiftDay(wk, 6)].map(k => toDate(k).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' })).join(' t/m ');
const plannedKcal = (day, except) => SLOTS.reduce((s, sl) => s + (sl.id !== except && dishAt(day, sl.id)?.kcal || 0), 0);
const dayTitle = k => toDate(k).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'short' });

// Voedingswaarden van één portie. Het bestand geeft per ingrediënt de hoeveelheid voor 1 portie (q), gram per
// eenheid (g) en kcal/eiwit/kh/vet per 100 g (n); "vast" telt per portie mee, los van de hoeveelheden.
// qs = aangepaste hoeveelheden {index: q}. Oude bestanden zonder items geven alleen de kcal.
const DN = ['kcal', 'protein', 'carbs', 'fat'];
function dishN(d, qs) {
  if (!d.items) return { kcal: d.kcal };
  const n = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const add = (v, f) => DN.forEach((k, j) => { n[k] += v[j] * f; });
  d.items.forEach((it, i) => { if (it.q != null) add(it.n, (qs?.[i] ?? it.q) * it.g / 100); });
  if (d.vast) add(d.vast, 1);
  return n;
}

// Dagboekregels van vóór de macro's hadden alleen kcal. Zodra het bestand items heeft, vullen we ze aan,
// in dezelfde verhouding, zodat de kcal blijft wat er gelogd is (gezinsdiners logden toen jouw portie).
function fillDishMacros() {
  let changed = false;
  for (const day of Object.values(S.diary)) for (const e of day) {
    const d = e.menu && bg().byId[e.menu.dishId];
    if (!d?.items || e.n?.protein !== undefined) continue;
    const n = dishN(d, e.menu.qs), f = e.n?.kcal && n.kcal ? e.n.kcal / n.kcal : 1;
    e.n = Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v * f]));
    changed = true;
  }
  if (changed) save();
}

// Afvinken als gegeten: één dagboekregel met de waarden van 1 portie uit het weekmenu. Nog een keer = weghalen.
function toggleEaten(day, slot) {
  const had = eatenEntry(day, slot);
  if (had) {
    S.diary[day] = S.diary[day].filter(e => e !== had);
    if (!S.diary[day].length) delete S.diary[day];
    save();
    return toast('Weggehaald uit je dagboek');
  }
  const d = dishAt(day, slot);
  if (!d) return;
  const sl = slotOf(slot);
  (S.diary[day] ||= []).push({
    id: uid(), t: Date.now(), meal: sl.meal, name: d.naam, brand: '', unit: 'g', qty: 100, serving: null,
    n: dishN(d), menu: { slot, dishId: d.id },
  });
  save();
  persistOnce();
  toast(`In je dagboek bij ${mealName(sl.meal)}`);
}

// Kaart op het dagboek met wat er voor deze dag gepland staat.
function menuTodayHtml(day) {
  const rows = SLOTS.map(sl => ({ sl, d: dishAt(day, sl.id) })).filter(x => x.d);
  if (!rows.length) return '';
  const eaten = rows.filter(x => eatenEntry(day, x.sl.id));
  return `<section class="card">
    <div class="meal-head"><div class="meal-ic">📅</div>
      <div class="t"><h3>Weekmenu</h3><small class="num">${plannedKcal(day)} kcal gepland · ${eaten.length} van ${rows.length} gegeten</small></div>
      <button class="icon-btn" data-act="menu" aria-label="Weekmenu openen">${ic('right')}</button></div>
    <ul class="entries">${rows.map(({ sl, d }) => {
      const on = !!eatenEntry(day, sl.id);
      return `<li class="entry" data-md="${sl.id}"><div class="t"><b>${esc(d.naam)}</b><small>${sl.icon} ${esc(sl.name)} · ${d.kcal} kcal</small></div>
        <button class="eat${on ? ' on' : ''}" data-eat="${sl.id}">${ic('check')}${on ? 'Gegeten' : 'Eet'}</button></li>`;
    }).join('')}</ul></section>`;
}

// Details van een gerecht. Met day+slot hoort het bij de planning; met pick kies je het;
// met add (een eetmoment) zet je het in het dagboek; met entry pas je een dagboekregel aan.
function openDish({ day, slot, dishId, pick, add, entry }) {
  const d = bg().byId[dishId] || dishAt(day, slot);
  if (!d) return toast('Dit gerecht staat niet meer in je weekmenu-bestand');
  const sl = slotOf(slot);
  const planned = day && plan()[day]?.[slot] === d.id;
  const on = planned && !!eatenEntry(day, slot);
  const log = add || entry;
  // Bij toevoegen en aanpassen: per ingrediënt een invulveld, vooraf ingevuld met het recept.
  const items = log && d.items?.some(it => it.q != null) ? d.items : null;
  const qs = { ...(entry?.menu?.qs || {}) };
  const unitText = it => (it.u === 'g' || it.u === 'ml' ? it.u : `${it.u} (${fmtN(it.g)} g)`);
  const loose = items ? items.filter(it => it.q == null).map(it => it.t) : [];
  const el = sheet(`
    <h2 class="dish-title">${esc(d.naam)}</h2>
    <small>${d.kcal} kcal${sl ? ' · ' + esc(sl.name) : ''}${day ? ' · ' + esc(dayTitle(day)) : ''}</small>
    ${d.bord ? `<p class="hint" style="text-align:left"><b>Suggestie voor jouw bord</b> (ca. ${d.bord.kcal} kcal, ${d.bord.eiwit} g eiwit): ${esc(d.bord.tekst.join('; '))}.</p>` : ''}
    ${log ? `<label class="field">Porties<input id="por" type="text" inputmode="decimal" value="${fmtIn(entry ? entry.qty / 100 : 1)}" autocomplete="off"></label>
      ${items ? `<div class="section-title">Ingrediënten voor 1 portie</div>
        <div class="list" id="ing">${items.map((it, i) => (it.q == null ? '' : `<div class="ing" data-i="${i}">
          <div class="ing-top"><b>${esc(it.t)}</b><span class="k num"></span></div>
          <div class="ing-amt"><input type="text" inputmode="decimal" value="${fmtIn(qs[i] ?? it.q)}" data-q autocomplete="off" aria-label="${esc(it.t)}">
            <span class="u">${esc(unitText(it))}</span></div></div>`)).join('')}</div>
        ${loose.length || d.vast ? `<p class="hint">${[loose.length ? `Zonder hoeveelheid: ${esc(loose.join(', '))}.` : '',
          d.vast ? `Plus ${r0(d.vast[0])} kcal per portie voor wat niet te wegen is (sauzen, kleine dingen).` : ''].filter(Boolean).join(' ')}</p>` : ''}
        <button class="link" id="reset" type="button">Hoeveelheden terug naar het recept</button>`
        : d.items ? '' : '<p class="hint">Lees het nieuwe weekmenu-bestand in via Profiel, dan kun je hier de hoeveelheden aanpassen en tellen eiwit, koolhydraten en vet mee.</p>'}
      <div class="result" id="result"></div>
      <button class="btn" id="log" type="button">${entry ? 'Opslaan' : `Toevoegen aan ${esc(mealName(add))}`}</button>
      ${entry ? '<button class="btn danger" id="del" type="button">Verwijderen</button>' : ''}` : ''}
    ${items ? '' : `<div class="section-title">Ingrediënten${d.soort === 'gezin' && !d.items ? ' van het gezinsgerecht' : d.lijst === 'Diner' ? ' voor 1 persoon' : ''}</div>
    <ul class="ingl">${d.ingredienten.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`}
    ${d.bereiding.length ? `<div class="section-title">Bereiding</div><ol class="steps">${d.bereiding.map(s => `<li>${esc(s.replace(/^\d+\.\s*/, ''))}</li>`).join('')}</ol>` : ''}
    <p class="hint">${{ protein: 'Protein volume · ', gezin: 'Gezinsdiner, ' }[d.soort] || 'Uit Bakje Geluk '}${esc(d.bronnen.join(', '))}</p>
    ${pick ? '<button class="btn" id="pick" type="button">Kiezen</button>' : ''}
    ${planned ? `<button class="btn${on ? ' ghost' : ''}" id="eat" type="button">${on ? 'Toch niet gegeten' : 'Gegeten, zet in dagboek'}</button>
      <button class="btn ghost" id="other" type="button">Ander gerecht kiezen</button>
      <button class="btn danger" id="rm" type="button">Weghalen uit weekmenu</button>` : ''}`);
  const refresh = () => layers[layers.length - 1]?._refresh?.();
  $('#pick', el)?.addEventListener('click', () => pick(d));
  $('#eat', el)?.addEventListener('click', () => { toggleEaten(day, slot); closeLayers(1, refresh); });
  $('#other', el)?.addEventListener('click', () => closeLayers(1, () => openPicker(day, slot)));
  $('#rm', el)?.addEventListener('click', () => {
    delete plan()[day][slot];
    if (!Object.keys(plan()[day]).length) delete plan()[day];
    save();
    closeLayers(1, () => { refresh(); toast('Weggehaald'); });
  });
  if (log) {
    const por = $('#por', el);
    // Alleen wat afwijkt van het recept bewaren; leeg = niets aangepast.
    const changed = () => {
      const o = {};
      for (const [i, q] of Object.entries(qs)) if (q !== d.items[i].q) o[i] = q;
      return Object.keys(o).length ? o : undefined;
    };
    const show = () => {
      if (items) el.querySelectorAll('#ing [data-i]').forEach(row => {
        const it = items[row.dataset.i];
        $('.k', row).textContent = `${r0((qs[row.dataset.i] ?? it.q) * it.g / 100 * it.n[0])} kcal`;
      });
      const n = dishN(d, qs), p = num(por.value) > 0 ? num(por.value) : 0;
      const v = Object.fromEntries(Object.entries(n).map(([k, x]) => [k, x * p]));
      $('#result', el).innerHTML = `${donut(v)}<div class="rows">${d.items ? MACROS.map(m => `<div><i class="dot" style="background:${m.c}"></i><span>${m.l}</span><b class="num">${fmtN(v[m.k])} g</b></div>`).join('') : ''}
        <div><small>${p === 1 ? 'Voor 1 portie' : `Voor ${fmtN(p)} porties`}${changed() ? ', aangepast' : ''}. Recept: ${d.kcal} kcal per portie</small></div></div>`;
    };
    por.addEventListener('input', show);
    $('#ing', el)?.addEventListener('input', e => {
      if (!e.target.matches('[data-q]')) return;
      const i = e.target.closest('[data-i]').dataset.i;
      const q = num(e.target.value);
      qs[i] = q >= 0 ? q : 0;
      show();
    });
    $('#reset', el)?.addEventListener('click', () => {
      for (const k of Object.keys(qs)) delete qs[k];
      el.querySelectorAll('#ing [data-i]').forEach(row => { $('[data-q]', row).value = fmtIn(items[row.dataset.i].q); });
      show();
    });
    show();
    $('#log', el).addEventListener('click', () => {
      const p = num(por.value);
      if (!(p > 0)) return toast('Vul in hoeveel porties je eet');
      const q = changed();
      if (entry) {
        entry.qty = 100 * p;
        entry.n = dishN(d, q);
        if (q) entry.menu.qs = q;
        else delete entry.menu.qs;
      } else logDish(d, add, p, q);
      save();
      persistOnce();
      closeAll(() => toast(entry ? 'Opgeslagen' : `Toegevoegd aan ${mealName(add)}`));
    });
    $('#del', el)?.addEventListener('click', () => {
      S.diary[cur] = (S.diary[cur] || []).filter(x => x !== entry);
      if (!S.diary[cur].length) delete S.diary[cur];
      save();
      closeAll(() => toast('Verwijderd'));
    });
  }
  openLayer(el);
}

// Een gerecht als één dagboekregel: n = waarden van 1 portie, qty 100 = 1 portie, menu.qs = aangepaste hoeveelheden.
// Staat het vandaag op het weekmenu bij dit eetmoment en is het nog niet afgevinkt, dan telt dit als afvinken.
function logDish(d, meal, porties, qs) {
  const slot = SLOTS.find(sl => sl.meal === meal && plan()[cur]?.[sl.id] === d.id && !eatenEntry(cur, sl.id))?.id;
  const menu = slot ? { slot, dishId: d.id } : { dishId: d.id };
  if (qs) menu.qs = qs;
  (S.diary[cur] ||= []).push({
    id: uid(), t: Date.now(), meal, name: d.naam, brand: '', unit: 'g', qty: 100 * porties, serving: null,
    n: dishN(d, qs), menu,
  });
}

// ---------- Maaltijden kiezen bij het invullen ----------
// Eigen maaltijden plus alle gerechten uit het weekmenu-bestand, die van dit eetmoment bovenaan.
const MEAL_LISTS = { breakfast: ['Ontbijt'], lunch: ['Lunch'], dinner: ['Diner'], snack: ['Tussendoortje', 'Bakje Geluk'] };
const SOORT_NAME = { bakjegeluk: 'Bakje Geluk', protein: 'Protein', gezin: 'Gezin' };
const soortName = id => (bg().byId[id] ? SOORT_NAME[soortOf(bg().byId[id])] : 'Weekmenu');
function dishesFor(meal, keep) {
  const own = MEAL_LISTS[meal] || [];
  return bg().list.filter(keep)
    .sort((a, b) => own.includes(b.lijst) - own.includes(a.lijst) || a.naam.localeCompare(b.naam, 'nl'));
}
function dishItemHtml(d) {
  return `<div class="item" data-dish="${esc(d.id)}"><div class="thumb">${SLOTS.find(s => s.lijst === d.lijst)?.icon || '🍽️'}</div>
    <div class="t"><b>${esc(d.naam)}</b><small>${d.kcal} kcal · ${esc(d.lijst)} · ${SOORT_NAME[soortOf(d)]}</small></div>
    <span class="plus">${ic('plus')}</span></div>`;
}

let mealsSoort = 'alle'; // onthouden tussen keren, net als in de weekmenu-kiezer
function openMeals(meal) {
  const kinds = [['alle', 'Alles'], ['eigen', 'Eigen'], ...Object.entries(SOORT_NAME)]
    .filter(([k]) => k === 'alle' || k === 'eigen' || bg().list.some(d => soortOf(d) === k));
  if (!kinds.some(([k]) => k === mealsSoort)) mealsSoort = 'alle';
  const left = goals().kcal - total(S.diary[cur] || []).kcal;
  const el = screen('Maaltijden', `
    <p class="muted pick-info">Voor ${esc(mealName(meal).toLowerCase())} · nog <b class="num">${r0(left)}</b> kcal over vandaag</p>
    <button class="btn ghost slim" id="make" type="button">${ic('plus')} Maaltijd maken</button>
    <form class="search" id="sf"><input id="q" type="search" placeholder="Zoek op naam of ingrediënt" enterkeyhint="search" autocomplete="off"></form>
    <div class="seg auto" id="soort">${kinds.map(([k, t]) => `<button type="button" data-k="${k}" class="${k === mealsSoort ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div id="lst"></div>`);
  const q = $('#q', el);
  const section = (title, html) => `<div class="section-title">${title}</div><div class="list">${html}</div>`;
  const draw = () => {
    const term = norm(q.value.trim());
    const match = s => !term || norm(s).includes(term);
    let html = '';
    if (mealsSoort === 'alle' || mealsSoort === 'eigen') {
      const recipes = Object.values(S.recipes).filter(r => match(r.name)).sort((a, b) => (b.used || 0) - (a.used || 0));
      if (recipes.length) html += section('Mijn maaltijden', recipes.map(recipeItemHtml).join(''));
    }
    if (mealsSoort !== 'eigen') {
      const own = MEAL_LISTS[meal] || [];
      const dishes = dishesFor(meal, d => (mealsSoort === 'alle' || soortOf(d) === mealsSoort)
        && match(`${d.naam} ${d.ingredienten.join(' ')}`));
      const here = dishes.filter(d => own.includes(d.lijst)), rest = dishes.filter(d => !own.includes(d.lijst));
      if (here.length) html += section(`Bij ${esc(mealName(meal).toLowerCase())}`, here.map(dishItemHtml).join(''));
      if (rest.length) html += section('Andere eetmomenten', rest.map(dishItemHtml).join(''));
    }
    if (!bg().list.length && mealsSoort !== 'eigen') html += `<div class="notice">Lees de weekmenu's in via Profiel,
      dan staan hier ook alle Bakje Geluk-, protein- en gezinsgerechten.</div>`;
    $('#lst', el).innerHTML = html || `<div class="list" style="margin-top:14px"><div class="empty">${mealsSoort === 'eigen' && !term
      ? 'Nog geen eigen maaltijden. Tik op Maaltijd maken.' : 'Niets gevonden.'}</div></div>`;
  };
  el._refresh = draw;
  q.addEventListener('input', draw);
  $('#sf', el).addEventListener('submit', e => { e.preventDefault(); q.blur(); });
  $('#soort', el).addEventListener('click', e => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    mealsSoort = b.dataset.k;
    el.querySelectorAll('#soort button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  $('#make', el).addEventListener('click', () => openRecipe({ meal }));
  $('#lst', el).addEventListener('click', e => {
    const rec = e.target.closest('[data-recipe]');
    if (rec) return openRecipe({ recipe: S.recipes[rec.dataset.recipe], meal });
    const dish = e.target.closest('[data-dish]');
    if (dish) openDish({ dishId: dish.dataset.dish, add: meal });
  });
  draw();
  openLayer(el);
}

// Een gerecht kiezen voor één eetmoment op één dag. Tik = kiezen, het rondje rechts = eerst bekijken.
// Gerechten zonder soort komen uit het oude Bakje Geluk-bestand.
const soortOf = d => d.soort || 'bakjegeluk';
let pickSoort = 'alle'; // onthouden tussen keuzes, zodat je niet elke keer opnieuw filtert
function openPicker(day, slot) {
  const sl = slotOf(slot);
  let sort = 'naam';
  const room = goals().kcal - plannedKcal(day, slot);
  // Alleen de soorten die bij dit eetmoment voorkomen; "Gezin" bestaat bijvoorbeeld alleen bij het diner.
  const kinds = [['bakjegeluk', 'Bakje Geluk'], ['protein', 'Protein'], ['gezin', 'Gezin']]
    .filter(([k]) => bg().list.some(d => d.lijst === sl.lijst && soortOf(d) === k));
  if (!kinds.some(([k]) => k === pickSoort)) pickSoort = 'alle';
  const segCls = { 3: ' three', 2: ' two' }[kinds.length + 1] || '';
  const el = screen(sl.name, `
    <p class="muted pick-info">${esc(dayTitle(day))} · nog <b class="num">${r0(room)}</b> kcal ruimte in je dagdoel</p>
    <form class="search" id="sf"><input id="q" type="search" placeholder="Zoek op naam of ingrediënt" enterkeyhint="search" autocomplete="off"></form>
    ${kinds.length > 1 ? `<div class="seg${segCls}" id="soort">${[['alle', 'Alles'], ...kinds]
      .map(([k, t]) => `<button type="button" data-k="${k}" class="${k === pickSoort ? 'on' : ''}">${t}</button>`).join('')}</div>` : ''}
    <div class="seg two" id="sort"><button type="button" data-s="naam" class="on">Op naam</button><button type="button" data-s="kcal">Minste kcal</button></div>
    <div class="list" id="lst" style="margin-top:14px"></div>`);
  const q = $('#q', el);
  const draw = () => {
    const term = norm(q.value.trim());
    const list = bg().list
      .filter(d => d.lijst === sl.lijst && (pickSoort === 'alle' || soortOf(d) === pickSoort)
        && (!term || norm(`${d.naam} ${d.ingredienten.join(' ')}`).includes(term)))
      .sort((a, b) => (sort === 'kcal' ? a.kcal - b.kcal : 0) || a.naam.localeCompare(b.naam, 'nl'));
    $('#lst', el).innerHTML = list.length ? list.map(d => `<div class="item" data-d="${d.id}">
      <div class="t"><b>${esc(d.naam)}</b><small><span class="num${d.kcal > room ? ' over-txt' : ''}">${d.kcal} kcal</span> · ${esc(d.ingredienten.slice(0, 3).join(', '))}</small></div>
      <button class="plus" type="button" data-info aria-label="Bekijken">${ic('search')}</button></div>`).join('')
      : '<div class="empty">Niets gevonden.</div>';
  };
  const choose = (d, n) => {
    (plan()[day] ||= {})[slot] = d.id;
    save();
    persistOnce();
    closeLayers(n, () => { layers[layers.length - 1]?._refresh?.(); toast(`${d.naam} op ${dayTitle(day)}`); });
  };
  q.addEventListener('input', draw);
  $('#sf', el).addEventListener('submit', e => { e.preventDefault(); q.blur(); });
  $('#sort', el).addEventListener('click', e => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    sort = b.dataset.s;
    el.querySelectorAll('#sort button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  $('#soort', el)?.addEventListener('click', e => {
    const b = e.target.closest('[data-k]');
    if (!b) return;
    pickSoort = b.dataset.k;
    el.querySelectorAll('#soort button').forEach(x => x.classList.toggle('on', x === b));
    draw();
  });
  $('#lst', el).addEventListener('click', e => {
    const row = e.target.closest('[data-d]');
    if (!row) return;
    const d = bg().byId[row.dataset.d];
    if (e.target.closest('[data-info]')) openDish({ dishId: d.id, slot, pick: x => choose(x, 2) });
    else choose(d, 1);
  });
  draw();
  openLayer(el);
}

// Inlezen van het bestand uit Dropbox: "Weekmenu voor calorietracker.json" in de map "Protein recepten"
// (Bakje Geluk + protein-recepten + kant-en-klare weekmenu's). Het oude Bakje Geluk-bestand werkt ook nog.
function menuImportHtml() {
  const n = bg().list.length, w = bg().weekmenus.length;
  return `<div class="form-card"><h3>Bakje Geluk weekmenu's</h3>
    <p class="muted" style="font-size:14px;margin-top:4px">${n ? `${n} gerechten${w ? ` en ${w} weekmenu's` : ''} ingelezen.` : 'Nog niet ingelezen.'}
      Kies het bestand <b>Weekmenu voor calorietracker.json</b> uit de Dropbox-map Protein recepten. De recepten blijven alleen op deze telefoon.</p>
    <button class="btn ghost" id="bgimp" type="button">${n ? 'Opnieuw inlezen' : 'Bestand inlezen'}</button>
    <input type="file" id="bgf" hidden></div>`;
}
function wireMenuImport(el, done) {
  $('#bgimp', el).addEventListener('click', () => $('#bgf', el).click());
  $('#bgf', el).addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const d = JSON.parse(await file.text());
      if (d?.soort !== 'bakjegeluk-weekmenus' || !Array.isArray(d.gerechten)) throw new Error();
      localStorage.setItem(BG_KEY, JSON.stringify({ gerechten: d.gerechten, weekmenus: d.weekmenus || [] }));
      BG = null;
      fillDishMacros();
      persistOnce();
      toast(`${d.gerechten.length} gerechten ingelezen`);
      done?.();
    } catch {
      toast('Dit is niet het weekmenu-bestand');
    }
  });
}

// Het weekoverzicht: per dag de zes eetmomenten.
function openWeekMenu() {
  let wk = weekStart(cur);
  const el = screen('Weekmenu', '<div id="wm"></div>');
  const box = $('#wm', el);
  const draw = () => {
    if (!bg().list.length) {
      box.innerHTML = `<div class="notice">Lees eerst de weekmenu's in. Het bestand staat in Dropbox in de map
        <b>Protein recepten</b>.</div>${menuImportHtml()}`;
      wireMenuImport(box, draw);
      return;
    }
    const goal = goals().kcal;
    const days = [...Array(7)].map((_, i) => shiftDay(wk, i));
    box.innerHTML = `
      <div class="weeknav"><button class="icon-btn" data-w="-7" aria-label="Vorige week">${ic('left')}</button>
        <b>${esc(weekLabel(wk))}</b>
        <button class="icon-btn" data-w="7" aria-label="Volgende week">${ic('right')}</button></div>
      <button class="btn ghost" id="shop" type="button">${ic('cart')} Boodschappenlijst</button>
      ${bg().weekmenus.map((m, i) => `<button class="btn ghost slim" data-fill="${i}" type="button">${ic('plus')} ${esc(m.naam)} invullen</button>`).join('')}
      ${days.some(day => plan()[day]) ? `<button class="btn danger" id="clear" type="button">${ic('minus')} Week leegmaken</button>` : ''}
      ${days.map(day => {
        const tot = plannedKcal(day);
        return `<section class="card"><div class="day-head"><h3>${esc(dayTitle(day))}</h3>
          <small class="num${tot > goal ? ' over-txt' : ''}">${tot} / ${goal} kcal</small></div>
          ${SLOTS.map(sl => {
            const d = dishAt(day, sl.id);
            const on = d && eatenEntry(day, sl.id);
            return `<div class="slot" data-day="${day}" data-slot="${sl.id}"><span class="si">${sl.icon}</span>
              <div class="t"><small>${esc(sl.name)}</small><b class="${d ? '' : 'leeg'}">${d ? esc(d.naam) : 'Kies een gerecht'}</b></div>
              <span class="k num">${d ? `${on ? '✓ ' : ''}${d.kcal}` : ic('plus')}</span></div>`;
          }).join('')}</section>`;
      }).join('')}`;
  };
  el._refresh = draw;
  box.addEventListener('click', e => {
    const w = e.target.closest('[data-w]');
    if (w) { wk = shiftDay(wk, +w.dataset.w); return draw(); }
    if (e.target.closest('#shop')) return openShopping(wk);
    const f = e.target.closest('[data-fill]');
    if (f) return fillWeek(wk, bg().weekmenus[+f.dataset.fill], draw);
    if (e.target.closest('#clear')) return clearWeek(wk, draw);
    const s = e.target.closest('[data-slot]');
    if (!s) return;
    if (dishAt(s.dataset.day, s.dataset.slot)) openDish({ day: s.dataset.day, slot: s.dataset.slot });
    else openPicker(s.dataset.day, s.dataset.slot);
  });
  draw();
  openLayer(el);
}

// Een kant-en-klaar weekmenu (week A of B) in de getoonde week zetten. Dagen gaan op weekdag
// (menu.dagen is geïndexeerd op getDay(), 0 = zondag), dus het klopt ook met een week die op zaterdag begint.
// Alleen de eetmomenten uit het menu worden overschreven; tussendoortjes blijven staan.
function fillWeek(wk, menu, done) {
  const todo = [];
  for (let i = 0; i < 7; i++) {
    const day = shiftDay(wk, i);
    for (const [slot, id] of Object.entries(menu.dagen[toDate(day).getDay()] || {})) {
      if (bg().byId[id]) todo.push([day, slot, id]);
    }
  }
  const replaced = todo.filter(([day, slot, id]) => plan()[day]?.[slot] && plan()[day][slot] !== id).length;
  if (replaced && !confirm(`${replaced} gerechten in deze week worden vervangen door ${menu.naam}. Doorgaan?`)) return;
  for (const [day, slot, id] of todo) (plan()[day] ||= {})[slot] = id;
  save();
  persistOnce();
  done();
  toast(`${menu.naam} ingevuld`);
}

// Alle geplande gerechten van de getoonde week weghalen. Wat al gegeten en in het dagboek staat blijft.
function clearWeek(wk, done) {
  const days = [...Array(7)].map((_, i) => shiftDay(wk, i)).filter(day => plan()[day]);
  const n = days.reduce((s, day) => s + Object.keys(plan()[day]).length, 0);
  if (!n || !confirm(`Alle ${n} gerechten van ${weekLabel(wk)} weghalen? Wat je al als gegeten hebt afgevinkt blijft in je dagboek.`)) return;
  for (const day of days) delete plan()[day];
  save();
  persistOnce();
  done();
  toast('Week leeggemaakt');
}

// ---------- Boodschappen ----------
const FRAC = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3 };
const UNITS = { gr: 'g', g: 'g', gram: 'g', ml: 'ml', el: 'el', tl: 'tl' };
// "125 gr gerookte kip" -> {qty:125, unit:'g', name:'gerookte kip'}. Zonder getal: qty null.
function parseIng(line) {
  const m = line.match(/^(\d+(?:[.,]\d+)?(?:\/\d+)?|[½¼¾⅓])\s*(gr|gram|g|ml|el|tl)?\.?\s+(.+)$/i);
  if (!m) return { qty: null, unit: '', name: line.trim() };
  const [a, b] = m[1].split('/');
  const qty = FRAC[m[1]] ?? (b ? num(a) / num(b) : num(a));
  return { qty, unit: UNITS[(m[2] || '').toLowerCase()] || '', name: m[3].trim() };
}
function shoppingList(wk) {
  const items = new Map();
  for (let i = 0; i < 7; i++) {
    const day = shiftDay(wk, i);
    for (const sl of SLOTS) {
      const d = dishAt(day, sl.id);
      if (!d) continue;
      for (const line of d.ingredienten) {
        const p = parseIng(line);
        // Tips en uitleg die tussen de ingrediënten staan horen niet op de lijst.
        if (/^(tip|optioneel)/i.test(p.name) || (p.qty === null && p.name.split(/\s+/).length > 5)) continue;
        const base = p.name.split(/[,(]/)[0].trim();
        const key = `${norm(base)}|${p.qty === null ? '-' : p.unit}`;
        const it = items.get(key) || { key, name: base, unit: p.unit, qty: p.qty === null ? null : 0, voor: new Set() };
        if (it.qty !== null) it.qty += p.qty * (sl.persons || 1);
        it.voor.add(d.naam);
        items.set(key, it);
      }
    }
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'nl'));
}
function openShopping(wk) {
  const done = ((S.shop ||= {})[wk] ||= {});
  const el = screen('Boodschappen', `<p class="muted pick-info">${esc(weekLabel(wk))}.
    Diner voor ${DINER_PERSONEN} personen, de rest voor 1.</p><div id="sl"></div>`);
  const amount = it => (it.qty === null ? '' : it.unit ? `${fmtN(it.qty)} ${it.unit}` : `${fmtN(it.qty)}×`);
  const row = it => `<div class="item${done[it.key] ? ' done' : ''}" data-k="${esc(it.key)}"><span class="tick">${ic('check')}</span>
    <div class="t"><b>${esc(it.name)}</b><small>${esc([amount(it), [...it.voor].join(', ')].filter(Boolean).join(' · '))}</small></div></div>`;
  const draw = () => {
    const list = shoppingList(wk);
    const todo = list.filter(it => !done[it.key]), got = list.filter(it => done[it.key]);
    $('#sl', el).innerHTML = !list.length ? '<div class="list"><div class="empty">Nog niets gepland in deze week.</div></div>'
      : `<div class="list">${todo.length ? todo.map(row).join('') : '<div class="empty">Alles is binnen.</div>'}</div>
        ${got.length ? `<div class="section-title">In huis</div><div class="list">${got.map(row).join('')}</div>` : ''}`;
  };
  $('#sl', el).addEventListener('click', e => {
    const r = e.target.closest('[data-k]');
    if (!r) return;
    if (done[r.dataset.k]) delete done[r.dataset.k];
    else done[r.dataset.k] = 1;
    save();
    draw();
  });
  draw();
  openLayer(el);
}
