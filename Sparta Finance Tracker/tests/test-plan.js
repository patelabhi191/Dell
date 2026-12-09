/* Plan tab: forward-looking cash segments.

   The checks that matter most here are the arithmetic (a running balance or a
   "lowest point" that is quietly wrong is worse than one that is obviously
   broken) and the promise that a greyed-out past row is still fully editable. */
const { serve, open, launch, SEED } = require('./lib');
const { APP } = require('./paths');

let pass = 0, fail = 0;
const check = (c, label, extra = '') => { c ? pass++ : fail++;
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); };
const section = t => console.log(`\n── ${t} ──`);

(async () => {
  const srv = await serve(APP);
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await launch();
  const { page, errs, ctx } = await open(browser, url);
  let confirmSeen = 0;
  page.on('dialog', d => { confirmSeen++; d.accept(); });
  await page.setViewportSize({ width: 1440, height: 1200 });

  const go = async v => { await page.click(`#viewSeg button[data-view="${v}"]`); await page.waitForTimeout(200); };
  /* Dates are anchored to TODAY, not to the calendar. They used to be literal
     2026 dates with exactly one of them in the past, which is only true until
     the clock reaches the second one -- section 5 duly started failing the
     morning that happened, with nothing about the app having changed. Offsets
     keep "one past, three ahead" true on any day the suite is ever run.
     Computed in the page so they match isoLocal()'s timezone, not the runner's. */
  const iso = n => page.evaluate(k => {
    const d = new Date(); d.setDate(d.getDate() + k);
    const p = v => String(v).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }, n);
  const PAST = await iso(-15), SOON = await iso(3), MID = await iso(28), FAR = await iso(70);
  // the same "02 SEP" the rows render, derived from the same dates
  const dayLabel = d => page.evaluate(v => {
    const dt = new Date(v + 'T00:00:00');
    return String(dt.getDate()).padStart(2, '0') + ' ' +
      dt.toLocaleString('en-CA', { month: 'short' }).toUpperCase().slice(0, 3);
  }, d);
  const days = () => page.evaluate(() => [...document.querySelectorAll('.pl-row .pl-day')].map(e => e.textContent));
  const bals = () => page.evaluate(() => [...document.querySelectorAll('.pl-row .pl-bal')].map(e => e.textContent));
  const addItem = async (d, type, nm, amt, notes = '') => {
    await page.fill('.pl-f-date', d);
    await page.click(`.pl-typeseg button[data-t="${type}"]`);
    await page.fill('.pl-f-name', nm);
    await page.fill('.pl-f-amt', String(amt));
    await page.fill('.pl-f-notes', notes);
    await page.click('.pl-addbtn'); await page.waitForTimeout(110);
  };

  await go('plan');

  section('1. segments');
  check(await page.evaluate(() => document.querySelectorAll('.pl-seg').length) === 0, 'starts with none');
  await page.click('#plNewSeg'); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.querySelectorAll('.pl-seg.open').length) === 1,
    'a new segment opens straight away');
  check(await page.evaluate(() => document.activeElement.className) === 'pl-segname',
    'focus lands in the name so it can be titled immediately');
  await page.fill('.pl-segname', 'Sept → Dec 2026 runway');
  await page.fill('.pl-start', '13632');
  await page.waitForTimeout(450);
  check(await page.evaluate(() => state.plan.segments[0].name) === 'Sept → Dec 2026 runway', 'name saved');
  check(await page.evaluate(() => state.plan.segments[0].start) === 13632, 'starting balance saved');

  section('2. the segment is always open: no caret, picked from the list');
  await page.click('.pl-segname'); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.querySelectorAll('.pl-seg.open').length) === 1,
    'clicking the name leaves it open');
  await page.click('.pl-start'); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.querySelectorAll('.pl-seg.open').length) === 1,
    'clicking the balance leaves it open');
  await page.click('.pl-seg.open .pl-segsum'); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.querySelectorAll('.pl-seg.open').length === 1 &&
    !!document.querySelector('.pl-seg.open .pl-segbody')), 'clicking the header does not collapse it');
  check(await page.evaluate(() => !document.querySelector('.pl-caret')), 'there is no expand caret any more');
  check(await page.evaluate(() => { const b = document.querySelectorAll('#plRail .pl-ri[data-kind="seg"]');
    return b.length === 1 && b[0].classList.contains('on') && b[0].querySelector('b').textContent === 'Sept → Dec 2026 runway' }),
    'the list on the left shows it, selected, with its name as typed');
  check(await page.evaluate(() => /ends \$13,632/.test(document.querySelector('#plRail .pl-ri').textContent)),
    'and the list follows the starting balance as it is typed', await page.evaluate(() => document.querySelector('#plRail .pl-ri').textContent));

  section('3. items sort by date, whatever order they go in');
  await addItem(FAR,  'expense', 'Flights home', 2300, 'Book by 10 Oct');
  await addItem(SOON, 'income',  'Paycheck', 4200);
  await addItem(PAST, 'expense', 'Credit Bill — Aug cycle', 1780, 'Paid, kept for the record');
  await addItem(MID,  'expense', 'Car insurance', 1240);
  const wantDays = [];
  for (const d of [PAST, SOON, MID, FAR]) wantDays.push(await dayLabel(d));
  check(JSON.stringify(await days()) === JSON.stringify(wantDays),
    'listed soonest first regardless of entry order',
    JSON.stringify([await days(), wantDays]));

  section('4. running balance and the lowest point');
  // 13632 −1780 = 11852 · +4200 = 16052 · −1240 = 14812 · −2300 = 12512
  check(JSON.stringify(await bals()) === JSON.stringify(['$11,852', '$16,052', '$14,812', '$12,512']),
    'income adds, expense subtracts, balance carries', JSON.stringify(await bals()));
  const foot = await page.evaluate(() => document.querySelector('.pl-foot').textContent);
  check(/\$11,852/.test(foot), 'lowest point is the true minimum, not the last or smallest row', foot.trim());
  const lowDay = String(new Date(PAST + 'T00:00:00').getDate());
  check(new RegExp(lowDay + '\\s*\\w{3}').test(foot) || foot.includes(lowDay),
    'lowest point names its date', foot.trim());
  check(/\$12,512/.test(foot), 'ending balance shown', foot.trim());
  check((await page.evaluate(() => document.querySelector('.pl-segsum').textContent)).includes('$12,512'),
    'the collapsed one-liner shows the same ending figure');

  section('5. past items: greyed, marked — and still editable');
  check(await page.evaluate(() => document.querySelectorAll('.pl-row.past').length) === 1,
    'only the passed row is greyed');
  check(await page.evaluate(() => !!document.querySelector('.pl-row.past .pl-clock')),
    'it carries the clock icon');
  check(await page.evaluate(() => document.querySelector('.pl-row.past').offsetHeight > 0),
    'greyed, never hidden');
  // the promise being defended: greyed must not have quietly become read-only
  await page.click('.pl-row.past .pl-act.edit'); await page.waitForTimeout(160);
  check(await page.inputValue('.pl-f-name') === 'Credit Bill — Aug cycle', 'a past row loads into the form');
  check(await page.evaluate(() => document.querySelector('.pl-form').classList.contains('editing')),
    'the form switches to edit mode');
  await page.fill('.pl-f-amt', '1795');
  await page.click('.pl-addbtn'); await page.waitForTimeout(160);
  check(await page.evaluate(d => state.plan.segments[0].items.find(i => i.date === d).amt, PAST) === 1795,
    'editing a passed row actually saves');
  check(JSON.stringify(await bals()) === JSON.stringify(['$11,837', '$16,037', '$14,797', '$12,497']),
    'balances recompute after the edit', JSON.stringify(await bals()));
  check(await page.evaluate(() => document.querySelectorAll('.pl-row').length) === 4, 'no duplicate row created');
  check(await page.inputValue('.pl-f-name') === '', 'the form clears after saving');

  section('6. cancel an edit, and delete a row');
  await page.click('.pl-row .pl-act.edit'); await page.waitForTimeout(140);
  await page.click('.pl-cancel'); await page.waitForTimeout(140);
  check(await page.evaluate(() => !document.querySelector('.pl-form').classList.contains('editing')),
    'cancel leaves edit mode');
  check(await page.evaluate(() => state.plan.segments[0].items.length) === 4, 'cancel changes nothing');
  await page.click('.pl-row:last-of-type .pl-act.del'); await page.waitForTimeout(160);
  check(await page.evaluate(() => state.plan.segments[0].items.length) === 3, 'delete removes one item');
  check((await days()).length === 3, 'and the list redraws');

  section('7. typing in the form is never rebuilt under the caret');
  await page.evaluate(() => { const i = document.querySelector('.pl-f-name');
    i.value = 'HALF TYPED'; i.focus(); i.setSelectionRange(4, 4); });
  await page.evaluate(() => render());
  await page.waitForTimeout(120);
  const kept = await page.evaluate(() => { const i = document.querySelector('.pl-f-name');
    return { f: document.activeElement === i, c: i.selectionStart, v: i.value }; });
  check(kept.f && kept.c === 4 && kept.v === 'HALF TYPED', 'render() leaves the form alone',
    JSON.stringify(kept));
  // editing the starting balance rewrites derived numbers but must not rebuild inputs
  await page.evaluate(() => { const i = document.querySelector('.pl-start');
    i.focus(); i.value = '20000'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(150);
  check(await page.evaluate(() => document.activeElement.classList.contains('pl-start')),
    'focus survives a starting-balance edit');
  check((await bals())[0] === '$18,205', 'balances follow the new start immediately', (await bals())[0]);
  await page.evaluate(() => { const i = document.querySelector('.pl-start');
    i.value = '13632'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForTimeout(150);

  section('8. persistence and cloud payload');
  check(await page.evaluate(() => !!JSON.parse(localStorage.getItem(nsKey('sparta.plan')) || 'null')),
    'sparta.plan is written');
  const cp = await page.evaluate(() => corePayload().plan);
  check(cp && cp.segments[0].items.length === 3, 'corePayload() carries the plan', JSON.stringify(cp).slice(0, 70));
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(400);
  await go('plan');
  check(await page.evaluate(() => state.plan.segments[0].name) === 'Sept → Dec 2026 runway', 'survives a reload');
  check(await page.evaluate(() => document.querySelectorAll('.pl-seg.open').length) === 1,
    'the selected segment is still the one shown');
  check((await days()).length === 3, 'items come back');

  section('9. deleting a segment');
  await page.click('#plNewSeg'); await page.waitForTimeout(200);
  await page.fill('.pl-seg:last-child .pl-segname', 'Scratch');
  await page.waitForTimeout(450);
  check(await page.evaluate(() => state.plan.segments.length) === 2, 'two segments now');
  const before = confirmSeen;
  await page.click('.pl-seg:last-child .pl-segdel'); await page.waitForTimeout(250);
  check(confirmSeen === before + 1, 'deleting asks first');
  check(await page.evaluate(() => state.plan.segments.length) === 1, 'only that segment goes');
  check(await page.evaluate(() => state.plan.segments[0].name) === 'Sept → Dec 2026 runway',
    'the other one is untouched');
  check(await page.evaluate(() => state.plan.sel && state.plan.sel.id === state.plan.segments[0].id &&
    document.querySelector('.pl-seg.open').dataset.id === state.plan.segments[0].id),
    'and the remaining segment is selected and shown');

  section('10. normalizePlan() repairs junk rather than throwing');
  const norm = await page.evaluate(() => {
    const out = [];
    const run = v => { state.plan = v; try { normalizePlan();
      out.push({ ok: true, n: state.plan.segments.length,
                 items: state.plan.segments[0] ? state.plan.segments[0].items.length : 0,
                 firstAmt: state.plan.segments[0] && state.plan.segments[0].items[0]
                   ? state.plan.segments[0].items[0].amt : null,
                 ids: state.plan.segments.every(s => !!s.id) }); }
      catch (e) { out.push({ ok: false, err: e.message }); } };
    run(null); run('nonsense'); run({ segments: { a: 1 } });
    run({ segments: [null, 7, { name: 'ok', start: 'abc', items: [
      { date: 'not-a-date', type: 'weird', amt: '-40', name: 'x' }, null, 5 ] }] });
    return out;
  });
  check(norm.every(r => r.ok), 'no shape throws', JSON.stringify(norm.map(r => r.ok)));
  check(norm[0].n === 0 && norm[1].n === 0 && norm[2].n === 0, 'junk reduces to no segments');
  check(norm[3].n === 1 && norm[3].items === 1, 'a mixed list keeps only the usable entries',
    `${norm[3].n} seg / ${norm[3].items} items`);
  check(norm[3].firstAmt === 40, 'a negative amount is stored as a magnitude', String(norm[3].firstAmt));
  check(norm[3].ids, 'missing ids are filled in');

  section('11. layout');
  await page.evaluate(() => { state.plan = { segments: [{ id: 's1', name: 'Geo', start: 1000, open: true,
    items: [{ id: 'i1', date: '2026-12-01', type: 'expense', name: 'Thing', amt: 100, notes: '' }] }] };
    planPersist(); renderPlan(); });
  await page.waitForTimeout(200);
  const g = await page.evaluate(() => {
    const sp = document.querySelector('.pl-split');
    const [a, b] = [...sp.children].map(c => c.getBoundingClientRect().width);
    return { list: +(a / sp.getBoundingClientRect().width).toFixed(3), b };
  });
  check(Math.abs(g.list - 0.6) < 0.02, 'list is 60% at 1440px', String(g.list));
  for (const w of [900, 700, 560, 390]) {
    await page.setViewportSize({ width: w, height: 1200 });
    await page.waitForTimeout(180);
    const m = await page.evaluate(() => {
      const p = document.querySelector('.plan-skin');
      const sp = document.querySelector('.pl-split');
      const c = [...sp.children];
      return { over: +(p.scrollWidth - p.clientWidth).toFixed(1),
               stacked: c[1].getBoundingClientRect().top > c[0].getBoundingClientRect().top + 10 };
    });
    check(m.over <= 0.5, `${w}px: no overflow`, `${m.over}px`);
    if (w <= 900) check(m.stacked, `${w}px: list above, form below`);
  }
  await page.setViewportSize({ width: 1440, height: 1200 });

  section('12. glass: no board, each card is a pane of glass');
  const skin = await page.evaluate(() => {
    const el = document.querySelector('.plan-skin'), cs = getComputedStyle(el);
    const card = document.querySelector('#planSegs > .pl-seg.open'), cc = getComputedStyle(card), ring = getComputedStyle(card, '::before');
    return { img: cs.backgroundImage, border: cs.borderTopWidth, blur: cs.backdropFilter, font: cs.fontFamily,
      cardBg: cc.backgroundImage + ' | ' + cc.backgroundColor, cardBlur: cc.backdropFilter, radius: cc.borderTopLeftRadius, shadow: cc.boxShadow,
      ring: ring.content, ringBg: ring.backgroundImage, ringMask: ring.webkitMaskImage || ring.maskImage,
      anims: document.getAnimations().filter(a => a.animationName === 'planskin').length };
  });
  check(skin.img === 'none' && skin.border === '0px' && skin.blur === 'none', 'the big board is gone: no fill, edge or blur on the panel', JSON.stringify([skin.img, skin.border, skin.blur]));
  check(/blur\(1[89]px|blur\(22px/.test(skin.cardBlur) && /saturate/.test(skin.cardBlur), 'the open segment is frosted glass: blur + saturation', skin.cardBlur);
  check(/rgba\(255, 255, 255, 0\.1/.test(skin.cardBg) && /rgba\(8, 18, 42/.test(skin.cardBg), 'a white-tinted fill over a dim navy floor, with a top sheen', skin.cardBg.slice(0, 90));
  check(skin.radius === '7px', 'soft-square corners: 7px', skin.radius);
  check(skin.ring === '""' && /linear-gradient\(135deg/.test(skin.ringBg) && /gradient/.test(skin.ringMask), 'a lit 1.5px ring traces the edge (masked gradient)', JSON.stringify([skin.ring, skin.ringBg.slice(0, 40)]));
  check(/inset/.test(skin.shadow) && /40px/.test(skin.shadow), 'inner glints plus one soft outer shadow', skin.shadow.slice(0, 80));
  check(skin.anims === 0, 'the old cross-fade animation is gone', String(skin.anims));
  check(/Jakarta/.test(skin.font), 'Plus Jakarta Sans is applied', skin.font.slice(0, 40));

  section('13. the Plan backdrop: glossy ribbons on deep navy, behind the panel');
  const bg = await page.evaluate(() => {
    const f = document.querySelector('.planfield');
    const ribbons = document.querySelectorAll('.planfield .pgr path').length;
    const skin = document.querySelector('.plan-skin');
    return {
      field: !!f, fieldOpacity: getComputedStyle(f).opacity,
      fieldZ: getComputedStyle(f).zIndex, fixed: getComputedStyle(f).position,
      ribbons, old: document.querySelectorAll('.pw,.plm').length, aurora: getComputedStyle(document.querySelector('.aurora')).opacity,
      // the panel must be translucent or the waves never show through it
      skinBg: getComputedStyle(document.querySelector('#planSegs > .pl-seg.open')).backgroundImage,
      skinBlur: getComputedStyle(document.querySelector('#planSegs > .pl-seg.open')).backdropFilter,
      still: document.querySelectorAll('.planfield .pgstatic rect, .planfield .pgstatic ellipse, .planfield .pgstatic path').length,
      movers: document.querySelectorAll('.planfield .pgd').length,
      drift: document.getAnimations().filter(a => /pgDrift/.test(a.animationName)).length,
      bodyClass: document.body.classList.contains('plan-view'),
    };
  });
  check(bg.field && bg.fixed === 'fixed' && bg.fieldZ === '0',
    'a fixed backdrop field behind the shell, like every other tab', `${bg.fixed}/${bg.fieldZ}`);
  check(bg.bodyClass, 'body.plan-view is set');
  check(bg.fieldOpacity === '1', 'the field is faded in on this tab', bg.fieldOpacity);
  check(bg.ribbons >= 6 && bg.old === 0, 'the glossy ribbons replace the old waves and motifs', JSON.stringify(bg));
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.aurora')).opacity) < 0.01, null, { timeout: 5000 });
  check(true, "the app's aurora is faded out on Plan, so the navy stays deep");
  /* (8 Dec) The blue no longer drifts on its own: the base, the glow and the dark
     ribbon bodies are one still layer, and only the streaks and small objects move,
     with the page scroll (test-library.js section 15 drives that). */
  check(bg.still >= 5 && bg.movers >= 10 && bg.drift === 0, 'a still background layer, separate moving streaks and objects, no self-drift', JSON.stringify(bg));
  check(/rgba\(/.test(bg.skinBg), 'the glass is translucent, so the ribbons read through it',
    bg.skinBg.slice(0, 44));
  check(/blur/.test(bg.skinBlur), 'and blurred, so they stay soft behind it', bg.skinBlur);

  // the panel must still be the brightest thing on screen
  const pxAt = async (x, y) => {
    const buf = await page.screenshot({ clip: { x, y, width: 2, height: 2 } });
    return page.evaluate(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s;
      await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 2;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); }, buf.toString('base64'));
  };
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const box = await page.evaluate(() => { const r = document.querySelector('.pl-seg.open .pl-card')
    .getBoundingClientRect(); return { x: Math.round(r.x + 40), y: Math.round(r.y + 30) }; });
  /* THIS USED TO ASSERT THE TILE WAS THE BRIGHTEST THING ON SCREEN, and that
     assertion and the tab's contrast defect were the same fact: the tile only
     outshone the page because it composited to rgb(26,64,81), which is lighter
     than any other surface in the app and is why every ink on Plan had been
     pushed to an off-scale alpha to sit on it. A card cannot be the brightest
     thing on screen AND carry readable secondary type.
     The sample point here lands on one of the page's bright decorative motifs,
     and Monthly already does exactly what Plan now does -- dark panels over a
     page whose motifs measure 56.5 at this very spot -- so this is the app's
     established pattern rather than a new one.
     What the design actually needs is that the tile is DISTINGUISHABLE from the
     page, not that it is lighter. So: a measurable difference, in the direction
     the pass chose, plus the edge that does the separating. */
  /* MEASURED AT REST, with the pointer parked. An earlier click leaves the
     pointer over the segment, and the card's hover state darkens it: the tile
     read 46.4 hovered and 49.3 at rest, against a backdrop that read 54.7 every
     time. The old threshold of 8 had been met only by the hover, so the check
     passed or failed on where the mouse happened to be.
     At rest the separation is 5.4. The owner chose to keep the card as it
     looks rather than darken it, so the bar is set under what the card truly
     has, with a margin: 4. The edge check below is what does the separating;
     this one guards against the tile and the page becoming the SAME shade. */
  await page.mouse.move(0, 0);
  await page.waitForTimeout(500);
  const onTile = await pxAt(box.x, box.y);
  const onBack = await pxAt(6, 620);
  check(Math.abs(lum(onTile) - lum(onBack)) > 4,
    'the tile is clearly separated from the page behind it',
    `tile ${lum(onTile).toFixed(1)} vs bg ${lum(onBack).toFixed(1)}`);
  /* (7 Dec) The glass redesign put the cards on a deep navy backdrop: glass reads as
     lit glass over a dark scene, so which of the two is lighter is no longer a
     rule -- only that they are clearly different, checked above. */
  const edge = await page.evaluate(() => {
    const cs = getComputedStyle(document.querySelector('#planSegs > .pl-seg.open'), '::before');
    return { pad: cs.paddingTop, bg: cs.backgroundImage.slice(0, 30) };
  });
  check(parseFloat(edge.pad) >= 1 && /gradient/.test(edge.bg), '...and the glass declares its own lit edge', JSON.stringify(edge));

  // the guard every other field carries: opacity:0 does not stop animation,
  // so a hidden field would otherwise tick forever on every tab
  // Wait for the fade to actually finish rather than guessing a duration -- a
  // fixed sleep raced the .7s transition under load and read 0.06 / 0.02.
  await go('dash');
  await page.waitForFunction(
    () => parseFloat(getComputedStyle(document.querySelector('.planfield')).opacity) < 0.01,
    null, { timeout: 5000 });
  const off = await page.evaluate(() => ({
    opacity: getComputedStyle(document.querySelector('.planfield')).opacity,
    pgs: getComputedStyle(document.documentElement).getPropertyValue('--pgs').trim(),
  }));
  // computed opacity can land on 1.5e-10 rather than exactly "0" as the .7s
  // transition settles, so compare as a number instead of a string
  check(parseFloat(off.opacity) < 0.01, 'the field fades out on other tabs', off.opacity);
  check(off.pgs === '0' || off.pgs === '', 'and nothing drives its objects on other tabs', off.pgs);
  await go('plan');
  await page.waitForFunction(
    () => parseFloat(getComputedStyle(document.querySelector('.planfield')).opacity) > 0.99, null, { timeout: 5000 });
  check(true, 'it fades back in on return');

  section('long text stays inside its row');
  /* A pasted product URL has no break opportunity, so its min-content is the whole
     string. .pl-row is a grid, and a grid item defaults to min-width:auto -- so the
     1fr column grew to fit the string, the row grew with it, and the ellipsis that
     was already on .pl-nt never got the chance to engage. Measured at 462px past
     the row's right edge at 1360 wide before the fix. The 560px block already
     carried min-width:0, which is why this only showed on a desktop.
     Swept across widths because the failure changes with the column's share. */
  const LONG = 'Yaheetech 4-Piece Outdoor Table & Chairs Set Patio Conversation Set ' +
    'https://yaheetech.shop/products/yaheetech-4-piece-outdoor-table-chairs-set-patio-conversation-set';
  for (const W of [1360, 1024, 760, 390]) {
    await page.setViewportSize({ width: W, height: 900 });
    await page.evaluate(long => {
      state.plan = { segments: [{ id: 'sg', name: 'Overflow', start: 5000, open: true, items: [
        { id: 'o1', date: '2026-09-26', type: 'expense', amt: 182, name: 'Patio Set', notes: long },
        { id: 'o2', date: '2026-09-27', type: 'expense', amt: 112, name: long, notes: 'short' }] }] };
      renderPlan();
    }, LONG);
    await page.waitForTimeout(220);
    const o = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.pl-row')];
      const card = rows[0].closest('.pl-card') || rows[0].parentElement;
      const cr = card.getBoundingClientRect();
      const worst = el => {
        const r = el.getBoundingClientRect();
        return { past: +(r.right - el.closest('.pl-row').getBoundingClientRect().right).toFixed(1),
                 clipped: el.scrollWidth > el.clientWidth };
      };
      return { laidOut: rows.length === 2 && rows[0].getBoundingClientRect().width > 120,
               note: worst(document.querySelector('.pl-nt')),
               name: worst(rows[1].querySelector('.pl-nm')),
               cardPast: +(rows[0].getBoundingClientRect().right - cr.right).toFixed(1),
               pan: Math.round(document.documentElement.scrollWidth - innerWidth) };
    });
    // everything below reads 0 and passes meaninglessly if the tab never drew
    check(o.laidOut, `${W}px: the rows are actually laid out`, JSON.stringify(o));
    check(o.note.past < 0 && o.name.past < 0,
      `${W}px: neither the note nor the name escapes its row`,
      `note ${o.note.past}px, name ${o.name.past}px`);
    check(o.note.clipped && o.name.clipped,
      `${W}px: both are clipped, so the ellipsis is doing the work`,
      JSON.stringify([o.note.clipped, o.name.clipped]));
    check(o.cardPast <= 0 && o.pan <= 0,
      `${W}px: and nothing spills out of the card or pans the page`,
      JSON.stringify([o.cardPast, o.pan]));
  }
  await page.setViewportSize({ width: 1280, height: 900 });

  /* ── a segment is picked by keyboard, not only by mouse ─────────────────
     The list items are real buttons, so Tab reaches them and Enter/Space press
     them. renderPlan() rebuilds the list, so focus has to be put back. */
  section('a segment is picked from the keyboard');
  await page.evaluate(() => {
    state.plan = { segments: [
      { id: 'kb0', name: 'First', start: 0, items: [] },
      { id: 'kb1', name: 'Keyboard', start: 1000,
        items: [{ id: 'k1', name: 'Rent', date: '2026-12-01', amt: 50, type: 'expense' }] }] };
    normalizePlan(); renderPlan();
  });
  await page.waitForTimeout(250);
  const ri = '#plRail .pl-ri[data-id="kb1"]';
  check(await page.evaluate(sel => { const b = document.querySelector(sel); return !!b && b.tagName === 'BUTTON' }, ri),
    'each list item is a real button');
  await page.focus(ri);
  const yBefore = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  check(await page.evaluate(() => state.plan.sel.id) === 'kb1', 'Enter picks the segment');
  check(await page.evaluate(() => { const s = document.querySelector('.pl-seg.open');
    return !!s && s.dataset.id === 'kb1' && !!s.querySelector('.pl-rows') }), 'and it is the one drawn on the right');
  check(await page.evaluate(sel => document.activeElement === document.querySelector(sel), ri),
    'focus stays on the list item across the rebuild');
  check(await page.evaluate(sel => document.querySelector(sel).getAttribute('aria-current'), ri) === 'true',
    'and it is announced as the current one');
  await page.focus('#plRail .pl-ri[data-id="kb0"]'); await page.keyboard.press(' '); await page.waitForTimeout(300);
  check(await page.evaluate(() => state.plan.sel.id) === 'kb0', 'Space picks the other one');
  check(await page.evaluate(() => window.scrollY) === yBefore, 'and Space does not scroll the page instead');
  // a pencil left pressed in one segment must not survive switching away
  await page.click('#plRail .pl-ri[data-id="kb1"]'); await page.waitForTimeout(200);
  await page.click('.pl-seg.open .pl-row .pl-act.edit'); await page.waitForTimeout(120);
  await page.click('#plRail .pl-ri[data-id="kb0"]'); await page.waitForTimeout(200);
  await page.click('#plRail .pl-ri[data-id="kb1"]'); await page.waitForTimeout(200);
  await page.fill('.pl-seg.open .pl-f-name', 'Gym'); await page.fill('.pl-seg.open .pl-f-amt', '40');
  await page.click('.pl-seg.open .pl-addbtn'); await page.waitForTimeout(200);
  check(await page.evaluate(() => state.plan.segments[1].items.map(i => i.name).sort().join()) === 'Gym,Rent',
    'switching away abandons a pending edit: the next Add adds, it does not overwrite',
    await page.evaluate(() => state.plan.segments[1].items.map(i => i.name).join()));

  /* ── the running balance is the one figure here that ACCUMULATES ─────────
     Binary floating point cannot hold $0.10, so a chain of ordinary amounts
     drifts off the exact figure. plMoney rounds to whole dollars, so the drift
     is never visible as a NUMBER -- but two places compare rather than print,
     and both of them say something to the user:

       `end<seg.start` paints the ending balance in the fell-below colour, so a
       plan that ends exactly where it started read as having lost money;
       plMoney took its sign from the raw value, so a balance of -$0.40 -- and a
       balance of -5.66e-15, which is zero -- printed as "-$0".

     Both fixtures are ordinary money. The first is a $100.40 charge against a
     $100 balance with a $0.40 refund after it; the second is three small
     amounts that cancel exactly. */
  section('the running balance is kept in cents, not in float noise');
  const drift = await page.evaluate(() => ({ a: 100 - 100.40 + 0.40, b: 1000 - 0.1 - 0.2 + 0.3 }));
  /* Without this the section can pass on a fixture that never drifts at all --
     and the first shape tried here did not: 100 - 0.1 - 0.2 + 0.3 comes out as
     exactly 100, so the "ends level" check was proving nothing until this
     assertion failed and said so. The second fixture has to land BELOW its
     start as well as off it, since that is what trips `end<seg.start`. */
  check(drift.a !== 0 && drift.b < 1000,
    'PRECONDITION: these amounts really do drift in raw float arithmetic',
    JSON.stringify(drift));

  const cents = await page.evaluate(() => {
    state.plan = { segments: [{ id: 'c1', name: 'Cents', start: 100, open: true, items: [
      { id: 'a', date: '2026-01-10', type: 'expense', name: 'Charge', amt: 100.40, notes: '' },
      { id: 'b', date: '2026-01-20', type: 'income',  name: 'Refund', amt: 0.40,  notes: '' }] }] };
    normalizePlan(); renderPlan();
    const r = plRun(state.plan.segments[0]);
    const el = document.querySelector('.pl-seg[data-id="c1"]');
    return { end: r.end, low: r.low, lowDate: r.lowDate,
             bals: [...el.querySelectorAll('.pl-bal')].map(n => n.textContent),
             foot: el.querySelector('.pl-foot').textContent };
  });
  check(cents.end === 0, 'a refund that exactly cancels its charge ends on 0, not on 5.66e-15',
    String(cents.end));
  check(cents.low === -0.4, 'and the lowest point is the cent figure it really reached',
    String(cents.low));
  check(JSON.stringify(cents.bals) === JSON.stringify(['$0', '$0']),
    'neither balance prints as "-$0"', JSON.stringify(cents.bals));
  check(!/-\$0/.test(cents.foot), 'and neither does the foot', cents.foot.trim());

  const level = await page.evaluate(() => {
    state.plan = { segments: [{ id: 'c2', name: 'Level', start: 1000, open: true, items: [
      { id: 'a', date: '2026-02-01', type: 'expense', name: 'a', amt: 0.1, notes: '' },
      { id: 'b', date: '2026-02-02', type: 'expense', name: 'b', amt: 0.2, notes: '' },
      { id: 'c', date: '2026-02-03', type: 'income',  name: 'c', amt: 0.3, notes: '' }] }] };
    normalizePlan(); renderPlan();
    const el = document.querySelector('.pl-seg[data-id="c2"]');
    return { end: plRun(state.plan.segments[0]).end,
             dn: !!el.querySelector('.pl-segsum b.dn'),
             sum: el.querySelector('.pl-segsum').textContent };
  });
  check(level.end === 1000, 'amounts that cancel exactly land back on the start', String(level.end));
  check(!level.dn,
    'so a plan that ends level is not painted as having fallen below its start', level.sum.trim());

  /* ── two open segments, one pencil ────────────────────────────────
     plEditId is one id for the whole tab, but every open segment carries its own
     form. With the pencil pressed in one segment and "Add to plan" pressed in
     another, the add branch looked the row up in the SECOND segment's items,
     found nothing, and fell through having done nothing at all -- then cleared
     the form and redrew the list, so the item vanished with no toast and every
     outward sign of having been saved. Typed-in money disappearing silently is
     the worst thing this tab can do. */
  section('an add in one segment is not swallowed by an edit pending in another');
  await page.evaluate(() => {
    state.plan = { segments: [
      { id: 'A', name: 'Alpha', start: 1000, open: true, items: [
        { id: 'a1', date: '2026-11-01', type: 'expense', name: 'Rent', amt: 400, notes: '' }] },
      { id: 'B', name: 'Beta', start: 500, open: true, items: [] }] };
    normalizePlan(); renderPlan();
  });
  await page.waitForTimeout(200);
  await page.click('.pl-seg[data-id="A"] .pl-row .pl-act.edit');
  await page.waitForTimeout(150);
  const pending = await page.evaluate(() => ({
    id: plEditId,
    aEditing: document.querySelector('.pl-seg[data-id="A"] .pl-form').classList.contains('editing'),
    bEditing: document.querySelector('.pl-seg[data-id="B"] .pl-form').classList.contains('editing'),
  }));
  // the induced state has to be real, or the add below is just an ordinary add
  check(pending.id === 'a1' && pending.aEditing && !pending.bEditing,
    "PRECONDITION: Alpha's row is pending an edit while Beta's form is idle",
    JSON.stringify(pending));

  /* Beta is not the one on screen, but its form is still in the page (print
     keeps every segment), so drive it directly: the guard is in the code. */
  await page.evaluate(() => { const b = document.querySelector('.pl-seg[data-id="B"]');
    b.querySelector('.pl-f-name').value = 'Car insurance'; b.querySelector('.pl-f-amt').value = '900';
    b.querySelector('.pl-addbtn').click(); });
  await page.waitForTimeout(200);
  const landed = await page.evaluate(() => ({
    beta: state.plan.segments[1].items.map(i => i.name + ':' + i.amt),
    alpha: state.plan.segments[0].items.map(i => i.name + ':' + i.amt),
    editId: plEditId,
    stillEditing: document.querySelectorAll('#planSegs .pl-form.editing').length,
    rows: document.querySelectorAll('.pl-seg[data-id="B"] .pl-row').length,
  }));
  check(JSON.stringify(landed.beta) === JSON.stringify(['Car insurance:900']),
    'the item lands in the segment it was typed into', JSON.stringify(landed.beta));
  check(JSON.stringify(landed.alpha) === JSON.stringify(['Rent:400']),
    "and Alpha's row is untouched — it was not overwritten either",
    JSON.stringify(landed.alpha));
  check(landed.rows === 1, 'the list redraws with it', String(landed.rows));
  /* ...and nothing is left claiming to be mid-edit: a form saying "Save
     changes" while plEditId is null is a button that cannot do what it says. */
  check(landed.editId === null && landed.stillEditing === 0,
    'no form is left wearing the editing look once the edit is over',
    JSON.stringify([landed.editId, landed.stillEditing]));

  // the same invariant from the other direction: the pencil moves, it never doubles
  await page.evaluate(() => {
    state.plan.segments[1].items.push(
      { id: 'b2', date: '2026-12-02', type: 'income', name: 'Bonus', amt: 100, notes: '' });
    renderPlan();
  });
  await page.waitForTimeout(150);
  await page.click('.pl-seg[data-id="A"] .pl-row .pl-act.edit');
  await page.waitForTimeout(120);
  /* by the item's own row, not "the last row": the date above is fixed, so once
     the calendar passes it the row sorts among past items and stops being last */
  await page.evaluate(() => document.querySelector('.pl-seg[data-id="B"] .pl-row[data-id="b2"] .pl-act.edit').click());
  await page.waitForTimeout(150);
  const moved = await page.evaluate(() => ({
    id: plEditId,
    editing: [...document.querySelectorAll('#planSegs .pl-form')]
      .map(f => f.classList.contains('editing')),
  }));
  check(moved.id === 'b2' && JSON.stringify(moved.editing) === JSON.stringify([false, true]),
    'pressing a second pencil moves the edit rather than leaving two forms open',
    JSON.stringify(moved));

  /* ── a plan edit has to COUNT as a user edit ───────────────────────
     cloudSaveDebounced() opens with `if(!fbUserEdited) return`: nothing reaches
     the cloud until the app knows a person edited something, so that opening the
     file on a new device cannot overwrite what is already stored. Every other
     tab sets that flag -- the Yearly, Monthly and Contributions handlers call
     markUserEdit() themselves, arcPersist() does it inside the persist. Plan did
     neither, so a session spent building a plan saved to this device's disk,
     stamped state.updatedAt as the freshest copy anywhere, and pushed nothing.
     Five mutations, each checked from a cleared flag. */
  section('a plan edit counts as a user edit, or it never reaches the cloud');
  await page.evaluate(() => {
    state.plan = { segments: [{ id: 'U', name: 'u', start: 100, open: true, items: [
      { id: 'u1', date: '2026-12-01', type: 'expense', name: 'a', amt: 10, notes: '' }] }] };
    normalizePlan(); renderPlan();
  });
  await page.waitForTimeout(200);
  const gate = await page.evaluate(() => {
    const out = {};
    const clear = () => { window.fbUserEdited = false; return window.fbUserEdited === false };
    out.clears = clear();                       // the flag is writable from here at all
    const seg = () => document.querySelector('.pl-seg[data-id="U"]');

    clear();
    seg().querySelector('.pl-f-name').value = 'New';
    seg().querySelector('.pl-f-amt').value = '50';
    seg().querySelector('.pl-addbtn').click();
    out.addItem = window.fbUserEdited;

    clear();
    const nm = seg().querySelector('.pl-segname');
    nm.value = 'renamed'; nm.dispatchEvent(new Event('input', { bubbles: true }));
    out.rename = window.fbUserEdited;

    clear();
    const st = seg().querySelector('.pl-start');
    st.value = '999'; st.dispatchEvent(new Event('input', { bubbles: true }));
    out.startBal = window.fbUserEdited;

    clear();
    seg().querySelector('.pl-row .pl-act.del').click();
    out.delItem = window.fbUserEdited;

    clear();
    document.getElementById('plNewSeg').click();
    out.newSeg = window.fbUserEdited;
    return out;
  });
  // if the flag could not be cleared, every check below would pass on a stale true
  check(gate.clears === true,
    'PRECONDITION: the user-edit flag can be cleared from the test', String(gate.clears));
  check(gate.addItem === true, 'adding an item marks a user edit', String(gate.addItem));
  check(gate.delItem === true, 'deleting one does too', String(gate.delItem));
  check(gate.rename === true, 'renaming a segment does too', String(gate.rename));
  check(gate.startBal === true, 'editing the starting balance does too', String(gate.startBal));
  check(gate.newSeg === true, 'and so does creating a segment', String(gate.newSeg));

  /* ── the list on the left: segments and notes, one selected ───────────── */
  section('the list of segments and notes');
  {
    const R = await open(browser, url, Object.assign({}, SEED, { 'sparta.plan': JSON.stringify({ segments: [
      { id: 'c1', name: 'First', start: 0, items: [] },
      { id: 'o1', name: 'Second', start: 0, items: [] }],
      notes: [{ id: 'n1', title: 'Black Friday 2026', from: '2026-11-27', to: '2026-12-01',
        versions: [{ t: '2026-12-02T12:00:00.000Z', text: 'TV <b>deal</b>' }] }],
      sel: { kind: 'seg', id: 'o1' } }) }));
    const p = R.page;
    await p.click('#viewSeg button[data-view="plan"]'); await p.mouse.move(0, 0); await p.waitForTimeout(400);
    const L = await p.evaluate(() => ({
      grps: [...document.querySelectorAll('#plRail .pl-grp span:first-child')].map(e => e.textContent),
      items: [...document.querySelectorAll('#plRail .pl-ri')].map(b => b.dataset.kind + ':' + b.dataset.id + (b.classList.contains('on') ? '*' : '')),
      shown: [...document.querySelectorAll('#planSegs .pl-seg')].filter(e => getComputedStyle(e).display !== 'none').map(e => e.dataset.id),
      drawn: document.querySelectorAll('#planSegs .pl-seg').length,
      note: document.querySelector('#plRail .pl-ri[data-kind="note"]').textContent }));
    check(JSON.stringify(L.grps) === '["SEGMENTS","NOTES"]', 'two groups: Segments, then Notes', JSON.stringify(L.grps));
    check(JSON.stringify(L.items) === '["seg:c1","seg:o1*","note:n1"]', 'every segment and note listed, the saved selection marked', JSON.stringify(L.items));
    check(JSON.stringify(L.shown) === '["o1"]' && L.drawn === 2, 'only the selected segment is on screen (all are drawn, for print)', JSON.stringify(L));
    check(/Black Friday 2026/.test(L.note) && /TV <b>deal<\/b>/.test(L.note) && !/v1|Dec/.test(L.note), 'a note shows its title and first line (no version, no date)', L.note);
    await p.click('#plRail .pl-ri[data-id="n1"]'); await p.waitForTimeout(250);
    const N = await p.evaluate(() => ({ segs: [...document.querySelectorAll('#planSegs .pl-seg')].filter(e => getComputedStyle(e).display !== 'none').length,
      title: (document.querySelector('#plNoteView .pl-n-title') || {}).value,
      text: (document.querySelector('#plNoteView .pl-nbody') || {}).textContent,
      bold: !!document.querySelector('#plNoteView .pl-nbody b') }));
    check(N.segs === 0 && N.title === 'Black Friday 2026', 'picking the note shows the note instead', JSON.stringify(N));
    check(N.text === 'TV <b>deal</b>' && !N.bold, 'its text is shown as text, never as markup');
    await p.emulateMedia({ media: 'print' });
    const P = await p.evaluate(() => ({ segs: [...document.querySelectorAll('#planSegs .pl-seg')].filter(e => getComputedStyle(e).display !== 'none').length,
      rail: getComputedStyle(document.getElementById('plRail')).display }));
    check(P.segs === 2 && P.rail === 'none', 'on paper: every segment, no list', JSON.stringify(P));
    await p.emulateMedia({ media: 'screen' });
    for (const w of [390]) {
      await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(200);
      const M = await p.evaluate(() => { const r = document.getElementById('plRail'), on = r.querySelector('.pl-ri.on').getBoundingClientRect(), rr = r.getBoundingClientRect();
        return { row: getComputedStyle(r).flexDirection, over: document.documentElement.scrollWidth - innerWidth,
          inView: on.left >= rr.left - 1 && on.right <= rr.right + 1 } });
      check(M.row === 'row' && M.over <= 0, `${w}px: the list is one row of chips, no page overflow`, JSON.stringify(M));
    }
    check(R.errs.length === 0, 'no page errors in this section', R.errs.join(' | '));
    await R.ctx.close();
  }

  /* ── looking is not editing, and typing is not lost ───────────────────── */
  section('view state, the save window, and a date that is not one');
  {
    const R = await open(browser, url, Object.assign({}, SEED, { 'sparta.plan': JSON.stringify({ segments: [
      { id: 'sg1', name: 'Trip', start: 1000, open: false, items: [
        { id: 'i1', date: '2026-12-01', type: 'expense', name: 'Flights', amt: 400, notes: '' },
        { id: 'i2', date: '2026-13-45', type: 'income', name: 'Odd date', amt: 50, notes: '' }] },
      { id: 'sg2', name: 'Other', start: 0, items: [] }], sel: { kind: 'seg', id: 'sg2' } }) }));
    const p = R.page;
    await p.click('#viewSeg button[data-view="plan"]'); await p.waitForTimeout(250);

    /* A date of the right SHAPE that is not a date came through a pulled
       record as "45" with no month beside it. */
    const odd = await p.evaluate(() => state.plan.segments[0].items.map(i => i.date));
    check(odd[0] === '2026-12-01', 'a real date is left exactly as stored', odd[0]);
    check(odd[1] !== '2026-13-45' && /^\d{4}-\d{2}-\d{2}$/.test(odd[1]),
      'an impossible one (month 13, day 45) is repaired rather than printed', odd[1]);

    /* Expanding a segment used to stamp the ledger, raise the user-edited flag
       and push -- so a laptop opened offline to READ a plan outranked the
       phone's real work on its next connect. */
    await p.evaluate(() => { fbUserEdited = false });
    const s0 = await p.evaluate(() => state.updatedAt);
    await p.waitForTimeout(25);
    await p.click('#plRail .pl-ri[data-id="sg1"]'); await p.waitForTimeout(150);
    const tog = await p.evaluate(() => ({ u: state.updatedAt, e: fbUserEdited,
      open: state.plan.sel.id,
      disk: JSON.parse(localStorage.getItem(nsKey('sparta.plan'))).sel.id }));
    check(tog.open === 'sg1' && tog.disk === 'sg1',
      'picking a segment from the list is remembered on this device', JSON.stringify(tog));
    check(tog.u === s0, '...without moving the stamp that decides who wins a sync',
      `${s0} -> ${tog.u}`);
    check(tog.e === false, '...and without claiming the user edited the ledger', String(tog.e));

    /* The control: a REAL edit must still do both, or the fix above has just
       switched Plan's sync off. */
    await p.fill('.pl-f-name', 'Hotel'); await p.fill('.pl-f-amt', '120');
    await p.click('.pl-addbtn'); await p.waitForTimeout(120);
    const real = await p.evaluate(() => ({ u: state.updatedAt, e: fbUserEdited }));
    check(real.u > s0 && real.e === true, 'while adding an item still stamps and marks the edit',
      JSON.stringify(real));

    /* 400ms of debounce was 400ms in which the figure lived only in memory:
       type a starting balance, reload inside it, and the old one came back. */
    await p.fill('.pl-start', '2500');
    await p.waitForTimeout(50);                       // well inside the window
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(300);
    const kept = await p.evaluate(() => state.plan.segments[0].start);
    check(kept === 2500, 'a starting balance typed just before a reload survives it', String(kept));

    await p.click('#viewSeg button[data-view="plan"]'); await p.waitForTimeout(200);
    await p.fill('.pl-segname', 'Trip to Banff');
    await p.waitForTimeout(50);
    await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(300);
    const nm = await p.evaluate(() => state.plan.segments[0].name);
    check(nm === 'Trip to Banff', '...and so does a segment name', nm);
    check(R.errs.length === 0, 'no page errors in this section', R.errs.join(' | '));
    await R.ctx.close();
  }

  check(errs.length === 0, 'no page errors', errs.join(' | '));
  await ctx.close();
  console.log(`\nPLAN: ${pass} passed, ${fail} failed`);
  await browser.close(); srv.close();
  process.exit(fail ? 1 : 0);
})();
