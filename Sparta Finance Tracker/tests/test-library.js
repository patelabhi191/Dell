/* Plan tab: Segments + Notes (the "library"). Notes live inside state.plan,
   carry dated versions, can have a From/To range, and are searchable. */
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
  const { page, errs, ctx } = await open(browser, url, SEED);
  await page.setViewportSize({ width: 1440, height: 1200 });

  section('1. Data: notes and selection are normalised');
  const n1 = await page.evaluate(() => {
    state.plan = { segments: [{ id: 's1', name: 'Dec', start: 100, items: [] }],
      notes: [
        { id: 'n1', title: 'Points', tags: [' cards ', '', 7], from: '2026-13-45', to: '2026-12-01',
          versions: [{ t: '2026-12-01T10:00:00.000Z', text: 'a' }, { t: 'junk', text: 'b' }, null] },
        null, 'x', { title: 'No versions' }],
      sel: { kind: 'note', id: 'gone' } };
    normalizePlan();
    const p = state.plan;
    return { n: p.notes.length, tags: p.notes[0].tags, from: p.notes[0].from, to: p.notes[0].to,
      vers: p.notes[0].versions.length, t2ok: !isNaN(Date.parse(p.notes[0].versions[1].t)),
      empty: p.notes[1].versions.length, emptyText: plVerText(p.notes[1].versions[0]),
      id2: typeof p.notes[1].id === 'string' && p.notes[1].id.length > 0,
      sel: p.sel, latest: plNoteText(p.notes[0]) };
  });
  check(n1.n === 2, 'non-objects dropped, two notes kept', n1.n);
  check(JSON.stringify(n1.tags) === '["cards","7"]', 'tags trimmed, blanks dropped', JSON.stringify(n1.tags));
  check(n1.from === undefined && n1.to === undefined, 'old From/To dates are dropped (dates were taken off notes)');
  check(n1.vers === 2 && n1.t2ok, 'bad version time repaired, null version dropped');
  check(n1.empty === 1 && n1.emptyText === '' && n1.id2, 'note without versions gets one empty version and an id');
  check(n1.sel && n1.sel.kind === 'seg' && n1.sel.id === 's1', 'stale selection falls back to the first segment', JSON.stringify(n1.sel));
  check(n1.latest === 'b', 'plNoteText is the newest version');

  const n2 = await page.evaluate(() => {
    state.plan.sel = { kind: 'note', id: 'n1' }; normalizePlan(); const a = state.plan.sel;
    state.plan = { segments: [], notes: [{ id: 'z', title: 'Only', versions: [] }] }; normalizePlan(); const b = state.plan.sel;
    state.plan = null; normalizePlan(); const c = state.plan;
    return { a, b, c: { s: c.segments.length, n: c.notes.length, sel: c.sel } };
  });
  check(n2.a.kind === 'note' && n2.a.id === 'n1', 'a valid note selection is kept');
  check(n2.b && n2.b.kind === 'note' && n2.b.id === 'z', 'no segments: falls back to the first note');
  check(n2.c.s === 0 && n2.c.n === 0 && n2.c.sel === null, 'empty plan: no notes, nothing selected');

  section('2. Sync round-trip keeps notes');
  const rt = await page.evaluate(() => {
    state.plan = { segments: [{ id: 's1', name: 'Dec', start: 0, items: [] }],
      notes: [{ id: 'n9', title: 'Credit card points value', tags: ['points'], from: '2026-11-27', to: '2026-12-01',
        versions: [{ t: '2026-12-01T10:00:00.000Z', text: 'v1' }, { t: '2026-12-03T10:00:00.000Z', text: 'v2' }] }],
      sel: { kind: 'note', id: 'n9' } };
    normalizePlan();
    const pay = JSON.parse(JSON.stringify(corePayload()));
    state.plan = { segments: [] }; normalizePlan();
    applyPayload(pay);
    const n = state.plan.notes[0];
    const stored = store.get('sparta.plan', {});
    return { title: n && n.title, vers: n && n.versions.length, last: n && plNoteText(n), from: n && n.from,
      sel: state.plan.sel, stored: stored.notes && stored.notes.length };
  });
  check(rt.title === 'Credit card points value' && rt.vers === 2 && rt.last === 'v2', 'notes and both versions survive', JSON.stringify(rt));
  check(rt.sel && rt.sel.kind === 'note' && rt.sel.id === 'n9', 'selection survives');
  check(rt.stored === 1, 'notes are written to storage');

  section('3. Notes: new, save, versions, restore, delete');
  let confirms = 0; page.on('dialog', d => { confirms++; d.accept(); });
  await page.evaluate(() => { state.plan = { segments: [{ id: 's1', name: 'Dec', start: 0, items: [] }] };
    normalizePlan(); planPersist(); applyView('plan'); renderPlan(); });
  await page.waitForTimeout(200);
  await page.click('#plNewNote'); await page.waitForTimeout(200);
  const a1 = await page.evaluate(() => ({ n: state.plan.notes.length, sel: state.plan.sel.kind,
    form: !!document.querySelector('#plNoteView .pl-nedit'), focus: document.activeElement.id,
    segShown: !!document.querySelector('#planSegs .pl-seg.open') }));
  check(a1.n === 1 && a1.sel === 'note' && a1.form, '+ New note adds one, selects it and opens the edit form', JSON.stringify(a1));
  check(a1.focus === 'plNTitle' && !a1.segShown, 'focus lands in the title; the segment is off screen');
  await page.click('.pl-ncancel'); await page.waitForTimeout(200);
  check(await page.evaluate(() => state.plan.notes.length) === 0, 'Cancel on a note with nothing in it throws it away');
  check(await page.evaluate(() => state.plan.sel.kind) === 'seg', '...and goes back to the segment');

  await page.click('#plNewNote'); await page.waitForTimeout(200);
  await page.fill('.pl-n-title', 'Credit card points value');
  await page.fill('.pl-n-tags', 'credit cards, points ,, rewards');
  await page.fill('.pl-n-text', 'First draft');
  await page.click('.pl-nsave'); await page.waitForTimeout(200);
  const a2 = await page.evaluate(() => { const n = state.plan.notes[0]; return { title: n.title, tags: n.tags, v: n.versions.length,
    text: plNoteText(n), shown: document.querySelector('#plNoteView .pl-nbody').textContent,
    rail: document.querySelector('#plRail .pl-ri[data-kind="note"]').textContent,
    disk: (store.get('sparta.plan', {}).notes || []).length } });
  check(a2.title === 'Credit card points value' && JSON.stringify(a2.tags) === '["credit cards","points","rewards"]', 'title and tags saved', JSON.stringify(a2));
  check(a2.v === 1 && a2.text === 'First draft', 'the first save is v1 (no blank version before it)');
  check(a2.shown === 'First draft' && /Credit card points value/.test(a2.rail) && /v1/.test(a2.rail), 'shown on the right and in the list', JSON.stringify(a2) + JSON.stringify(errs));
  check(a2.disk === 1, 'saved to storage');

  await page.click('.pl-nedbtn'); await page.waitForTimeout(150);
  await page.click('.pl-nsave'); await page.waitForTimeout(150);
  check(await page.evaluate(() => state.plan.notes[0].versions.length) === 1, 'saving the same text does not add a version');
  await page.evaluate(() => { const v = state.plan.notes[0].versions[0]; v.t = '2026-12-01T12:00:00.000Z'; });
  await page.click('.pl-nedbtn'); await page.waitForTimeout(150);
  await page.fill('.pl-n-text', 'Amex MR\t1¢\nCIBC Aventura\t0.63¢');
  await page.click('.pl-nsave'); await page.waitForTimeout(200);
  const a3 = await page.evaluate(() => ({ v: state.plan.notes[0].versions.length,
    chips: [...document.querySelectorAll('#plNoteView .pl-ver')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')) }));
  check(a3.v === 2, 'changed text adds a dated v2');
  check(a3.chips.length === 2 && /^v2 · .*\*$/.test(a3.chips[0]) && a3.chips[1] === 'v1 · 1 Dec 2026', 'version chips, newest first, v2 selected', JSON.stringify(a3.chips));
  await page.click('#plNoteView .pl-ver[data-i="0"]'); await page.waitForTimeout(150);
  const a4 = await page.evaluate(() => ({ text: document.querySelector('#plNoteView .pl-nbody').textContent,
    banner: (document.querySelector('.pl-oldver') || {}).textContent || '' }));
  check(a4.text === 'First draft' && /Showing v1/.test(a4.banner), 'clicking v1 shows the older text with a banner', JSON.stringify(a4));
  await page.click('.pl-nrestore'); await page.waitForTimeout(200);
  const a5 = await page.evaluate(() => { const n = state.plan.notes[0]; return { v: n.versions.length, text: plNoteText(n),
    v2: plVerText(n.versions[1]), banner: !!document.querySelector('.pl-oldver') } });
  check(a5.v === 3 && a5.text === 'First draft' && a5.v2.startsWith('Amex'), 'restore brings v1 back as a new v3; v2 is kept', JSON.stringify(a5));
  check(!a5.banner, 'and the view is back on the latest');

  // switching away from an open edit keeps the note, drops the unsaved typing
  await page.click('.pl-nedbtn'); await page.waitForTimeout(150);
  await page.fill('.pl-n-text', 'unsaved');
  await page.click('#plRail .pl-ri[data-kind="seg"]'); await page.waitForTimeout(200);
  check(await page.evaluate(() => state.plan.notes.length === 1 && plNoteText(state.plan.notes[0]) === 'First draft'),
    'picking something else while editing keeps the saved note, not the unsaved text');

  const fb = await page.evaluate(() => { fbUserEdited = false; const u = state.updatedAt;
    document.getElementById('plNewNote').click(); return { e: fbUserEdited } });
  check(fb.e === true, 'creating a note counts as a user edit (so it syncs)');
  await page.click('.pl-ncancel'); await page.waitForTimeout(150);

  await page.click('#plRail .pl-ri[data-kind="note"]'); await page.waitForTimeout(150);
  const c0 = confirms;
  await page.click('.pl-ndel'); await page.waitForTimeout(200);
  check(confirms === c0 + 1 && await page.evaluate(() => state.plan.notes.length) === 0, 'delete asks first, then removes the note');
  check(await page.evaluate(() => state.plan.sel && state.plan.sel.kind === 'seg'), '...and the segment is shown again');

  // a title with markup is text
  await page.evaluate(() => { state.plan.notes = [{ id: 'x1', title: '<img src=x onerror=window.__p=1>', tags: ['<b>t</b>'],
    versions: [{ t: '2026-12-01T00:00:00Z', text: '<script>window.__p=1</script>' }] }]; state.plan.sel = { kind: 'note', id: 'x1' };
    normalizePlan(); renderPlan(); });
  await page.waitForTimeout(200);
  check(await page.evaluate(() => !window.__p && !document.querySelector('#plNoteView img, #plRail img, #plNoteView .pl-ntags b')),
    'titles, tags and text with markup are shown as text');
  await page.click('.pl-nedbtn'); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.querySelector('.pl-n-title').value === '<img src=x onerror=window.__p=1>' &&
    document.querySelector('.pl-n-text').textContent === '<script>window.__p=1</script>' && !document.querySelector('.pl-n-text script') && !window.__p),
    'and come back exactly, as text, in the edit form');
  await page.click('.pl-ncancel');

  section('4. Reading a pasted note');
  const SAMPLE = require('./lib-sample');
  const P = await page.evaluate(t => { const p = plParse(t); return { tables: p.tables.length, head: p.tables[0] && p.tables[0].head,
    rows: p.tables[0] && p.tables[0].rows.map(r => r[0]), aventura: p.tables[0] && p.tables[0].rows[3],
    notes: p.tables[0] && Object.keys(p.tables[0].notes).length, avNote: p.tables[0] && (p.tables[0].notes[3] || [])[0],
    sources: p.sources, h: p.blocks.filter(b => b.k === 'h').map(b => b.text) } }, SAMPLE);
  check(P.tables === 1 && P.rows.length === 7, 'the sample reads as one table of 7 programs', JSON.stringify(P.rows));
  check(JSON.stringify(P.head) === '["Program","Cash / bill payment","Best use","60K as cash","60K at best use"]', 'with its header row; the --- rule is skipped', JSON.stringify(P.head));
  check(JSON.stringify(P.aventura) === '["CIBC Aventura","0.63¢","up to 2.29¢","$378","up to $1,374"]', 'the CIBC Aventura row, cell by cell', JSON.stringify(P.aventura));
  check(P.notes === 7 && /^Pay with Points gives 0\.63¢/.test(P.avNote), 'each "**Name**: ..." line is attached to its row', JSON.stringify([P.notes, P.avNote]));
  check(JSON.stringify(P.sources) === '["https://creditcardgenius.ca/blog/points-value","https://www.princeoftravel.com/points-valuations/"]', 'links become sources, trailing punctuation dropped', JSON.stringify(P.sources));
  check(JSON.stringify(P.h) === '["Credit card points value (Canada)"]', 'a # line is a heading');

  const T2 = await page.evaluate(() => { const p = plParse('Program\tCash\tBest\nAmex MR\t1¢\nRBC Avion\t0.58¢\t2.33¢\n\nRBC Avion — great on flights\nRBC: not a row\nnot | a table'); return {
    rows: p.tables[0].rows, n: p.tables.length, att: p.blocks.filter(b => b.row).map(b => b.name), paras: p.blocks.filter(b => b.k === 'p').length } });
  check(T2.n === 1 && JSON.stringify(T2.rows) === '[["Amex MR","1¢",""],["RBC Avion","0.58¢","2.33¢"]]', 'tab-separated rows read too; short rows padded', JSON.stringify(T2.rows));
  check(JSON.stringify(T2.att) === '["RBC Avion"]', '"Name — text" attaches; a name that is not a row does not', JSON.stringify(T2.att));
  check(T2.paras === 1, 'a single line with one pipe is text, not a table', String(T2.paras));

  await page.evaluate(t => { state.plan.notes = [{ id: 'cc', title: 'Credit card points value', tags: ['credit cards', 'points'],
    versions: [{ t: '2026-12-01T12:00:00Z', text: 'old' }, { t: '2026-12-03T12:00:00Z', text: t }] }];
    state.plan.sel = { kind: 'note', id: 'cc' }; normalizePlan(); renderPlan(); }, SAMPLE);
  await page.waitForTimeout(200);
  const V = await page.evaluate(() => { const v = document.querySelector('#plNoteView');
    return { rows: v.querySelectorAll('.pl-ntbl tbody tr').length, th: v.querySelectorAll('.pl-ntbl th').length,
      rn: [...v.querySelectorAll('.pl-nbody p > b:first-child')].map(b => b.textContent).length,
      links: [...v.querySelectorAll('.pl-nbody a')].map(a => [a.textContent, a.target, a.rel]),
      h5: (v.querySelector('.pl-nbody h2') || {}).textContent, stars: /\*\*/.test(v.textContent),
      over: document.documentElement.scrollWidth - innerWidth } });
  check(V.rows === 7 && V.th === 5, 'the note shows a real 7-row table', JSON.stringify(V));
  check(V.rn === 7 && !V.stars, 'explanations lead with the program name, no ** left over');
  check(V.links.length === 2 && V.links[0][0] === 'https://creditcardgenius.ca/blog/points-value' && V.links[0][1] === '_blank' && /noopener/.test(V.links[0][2]),
    'web addresses are links that open safely in a new tab', JSON.stringify(V.links));
  check(V.h5 === 'Credit card points value (Canada)', 'the heading is shown');
  await page.setViewportSize({ width: 390, height: 900 }); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '390px: the table scrolls inside the note, the page does not');
  await page.setViewportSize({ width: 1440, height: 1200 }); await page.waitForTimeout(150);
  const X = await page.evaluate(() => plNoteBodyHTML('a | <img src=x onerror=window.__q=1> | b\n| c | d |\n[x](javascript:alert(1)) https://ok.ca/"><b>x</b>'));
  check(!/<img/.test(X) && !/href="javascript/i.test(X) && !/"><b>/.test(X), 'markup in a pasted note stays text, in cells, text and links', X.slice(0, 160));

  section('5. Ask');
  await page.evaluate(t => {
    state.plan = { segments: [{ id: 'jp', name: 'Japan trip 2027', start: 3000,
        items: [{ id: 'f1', date: '2027-01-13', type: 'expense', name: 'Flights', amt: 2400, notes: '' }] }],
      notes: [
        { id: 'cc', title: 'Credit card points value', tags: ['credit cards', 'points'], versions: [{ t: '2026-12-03T12:00:00Z', text: t }] },
        { id: 'bp', title: 'Best Points redemption', tags: [], versions: [{ t: '2026-11-02T12:00:00Z', text: 'Transfer to Aeroplan for business class.' }] },
        { id: 'bf', title: 'Black Friday 2026', tags: ['shopping'], from: '2026-11-27', to: '2026-12-01', versions: [{ t: '2026-12-02T12:00:00Z', text: 'TV at Best Buy, $899.' }] }],
      sel: { kind: 'seg', id: 'jp' } };
    normalizePlan(); renderPlan(); }, SAMPLE);
  await page.waitForTimeout(200);
  const ask = q => page.evaluate(q => { const A = plAsk(q); return A && { best: A.best && { kind: A.best.kind, label: A.best.label, id: (A.best.n || A.best.seg).id },
    weak: A.weak && A.weak.label, more: A.more.map(h => h.label) } }, q);
  const q1 = await ask('Whats CIBC venture redemption value');
  check(q1.best && q1.best.kind === 'row' && q1.best.label === 'CIBC Aventura', '"Whats CIBC venture redemption value" -> the CIBC Aventura row', JSON.stringify(q1));
  const q2 = await ask('Credit Card points');
  check(q2.best && q2.best.kind === 'note' && q2.best.id === 'cc', '"Credit Card points" -> the credit card note', JSON.stringify(q2));
  const q2b = await ask('best points redemptions');
  check(q2b.best && ['cc', 'bp'].includes(q2b.best.id) && [q2b.best.label].concat(q2b.more).includes('Best Points redemption'),
    '"best points redemptions" finds "Best Points redemption" (plural, any case)', JSON.stringify(q2b));
  const q3 = await ask('rbc avoin best use');
  check(q3.best && q3.best.label === 'RBC Avion', 'a typo ("avoin") still finds RBC Avion', JSON.stringify(q3));
  const q4 = await ask('japan travel');
  check(q4.best && q4.best.kind === 'seg' && q4.best.id === 'jp', 'segments are searched too ("japan travel")', JSON.stringify(q4));
  const q5 = await ask('black friday spending');
  check(q5.best && q5.best.id === 'bf', '"black friday spending" -> the Black Friday note', JSON.stringify(q5));
  const q6 = await ask('mortgage renewal');
  check(q6 && !q6.best, 'something never saved gets no answer', JSON.stringify(q6));
  check(await page.evaluate(() => plAsk('what is the') === null), 'a question of only filler words is not searched');

  await page.fill('#plAsk', 'Whats CIBC venture redemption value');
  await page.click('#plAskBtn'); await page.waitForTimeout(200);
  const C = await page.evaluate(() => { const a = document.querySelector('#plAnswer .pl-ans');
    return a && { q: a.querySelector('.q').textContent, hd: a.querySelector('.hd').textContent,
      kv: [...a.querySelectorAll('.pl-kv div')].map(d => d.querySelector('span').textContent + '=' + d.querySelector('b').textContent),
      p: (a.querySelector('p') || {}).textContent, src: (a.querySelector('.src a') || {}).textContent } });
  check(C && /“venture” read as Aventura/.test(C.q), 'the card says how the question was read', C && C.q);
  check(C && /^CIBC Aventura/.test(C.hd) && /Credit card points value/.test(C.hd) && /saved 3 Dec 2026/.test(C.hd), 'the row name, the note and the date it was saved', C && C.hd);
  check(C && JSON.stringify(C.kv) === '["Cash / bill payment=0.63¢","Best use=up to 2.29¢","60K as cash=$378","60K at best use=up to $1,374"]', 'every value in the row, under its column name', JSON.stringify(C && C.kv));
  check(C && /^Pay with Points gives 0\.63¢/.test(C.p) && C.src === 'creditcardgenius.ca', 'with the explanation and the source', JSON.stringify(C));
  await page.click('#plAnswer [data-open]'); await page.waitForTimeout(250);
  const O = await page.evaluate(() => ({ sel: state.plan.sel, hit: [...document.querySelectorAll('#plNoteView tr.hit td')].map(t => t.textContent)[0] }));
  check(O.sel.kind === 'note' && O.sel.id === 'cc' && O.hit === 'CIBC Aventura', '"Open the note" shows it with the row highlighted', JSON.stringify(O));
  await page.click('#plRail .pl-ri[data-id="jp"]'); await page.waitForTimeout(150);
  await page.click('#plRail .pl-ri[data-id="cc"]'); await page.waitForTimeout(150);
  check(await page.evaluate(() => !document.querySelector('#plNoteView tr.hit')), 'the highlight goes once you browse away');
  await page.fill('#plAsk', 'mortgage renewal'); await page.press('#plAsk', 'Enter'); await page.waitForTimeout(200);
  check(await page.evaluate(() => /Nothing in your plans or notes answers/.test(document.querySelector('#plAnswer').textContent)), 'Enter asks too; no match says so plainly');
  await page.click('#plAnswer .x'); await page.waitForTimeout(150);
  check(await page.evaluate(() => document.querySelector('#plAnswer').innerHTML === '' && document.getElementById('plAsk').value === ''), 'the × clears the answer and the box');
  const X2 = await page.evaluate(() => { state.plan.notes.push({ id: 'xx', title: '<img src=x onerror=window.__r=1>', tags: [], versions: [{ t: '2026-12-01T00:00:00Z', text: 'a' }] });
    normalizePlan(); return plAnswerHTML(plAsk('img onerror')) });
  check(!/<img/.test(X2), 'a title with markup is text in the answer too');

  section('6. Phone: segment header stays two lines with a real balance');
  for (const w of [414, 390, 360, 320]) {
    await page.setViewportSize({ width: w, height: 900 });
    const r = await page.evaluate(() => { state.plan.segments = [{ id: 'db', name: 'December bills', start: 16200, items: [] }];
      state.plan.sel = { kind: 'seg', id: 'db' }; normalizePlan(); renderPlan();
      const h = document.querySelector('.pl-seg.open .pl-seghead'), c = k => h.querySelector(k).getBoundingClientRect(), st = h.querySelector('.pl-start');
      return { same: Math.abs(c('.pl-segdel').top - c('.pl-startwrap').top) < 20, fits: st.scrollWidth <= st.clientWidth + 1 } });
    check(r.same && r.fits, `${w}px: Start, summary and bin share one line; "$16,200" fits its box`, JSON.stringify(r));
  }
  await page.setViewportSize({ width: 1440, height: 1200 });

  section('7. No dates on notes any more');
  await page.evaluate(() => { state.plan = { segments: [], notes: [{ id: 'bf', title: 'Black Friday 2026', tags: [], from: '2026-11-27', to: '2026-12-01',
      versions: [{ t: '2026-12-02T12:00:00Z', text: 'Waited for the TV deal.' }] }], sel: { kind: 'note', id: 'bf' } }; normalizePlan(); renderPlan(); });
  await page.waitForTimeout(150);
  const D = await page.evaluate(() => { const n = state.plan.notes[0];
    plNoteEditId = 'bf'; renderPlan(); const form = !!document.querySelector('#plNoteView input[type="date"]'); plNoteEditId = null; renderPlan();
    return { keys: Object.keys(n).sort().join(), spend: !!document.querySelector('.pl-spend'), tag: /SPEND/.test(document.getElementById('plRail').textContent), form } });
  check(D.keys === 'id,tags,title,versions', 'a note carries no From/To', D.keys);
  check(!D.spend && !D.tag && !D.form, 'no spend card, no SPEND tag, no date boxes in the form', JSON.stringify(D));

  section('8. Header: the New buttons sit on the Plan title row');
  for (const w of [1440, 1024, 390]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
    const H = await page.evaluate(() => { const h = document.querySelector('#planView h3').getBoundingClientRect(),
      a = document.getElementById('plNewSeg').getBoundingClientRect(), b = document.getElementById('plNewNote').getBoundingClientRect(),
      sec = document.querySelector('#planView > section').getBoundingClientRect(), ask = document.getElementById('plAskForm').getBoundingClientRect(),
      det = document.querySelector('.pl-detail').getBoundingClientRect();
      const mid = r => r.top + r.height / 2;
      return { row: Math.abs(mid(a) - mid(h)) < 12 && Math.abs(mid(b) - mid(h)) < 12, right: sec.right - b.right < 40 && a.right <= b.left,
        askFull: Math.abs(ask.width - det.width) < 2, over: document.documentElement.scrollWidth - innerWidth } });
    check(H.row && H.right, `${w}px: + New segment and + New note are on the title row, at the right`, JSON.stringify(H));
    check(H.askFull && H.over <= 0, `${w}px: the ask box has the row below to itself; no overflow`, JSON.stringify(H));
  }
  await page.setViewportSize({ width: 1440, height: 1200 });

  section('9. Rich notes: cleaned, migrated, still answerable');
  const EXCEL = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>.xl65{mso-number-format:"0.00"}</style></head><body>
<table border=0 cellpadding=0 cellspacing=0 width=256 style='border-collapse:collapse;width:192pt'>
<col width=96 style='width:72pt'><col width=80 span=2 style='width:60pt'>
<tr height=20 style='height:15.0pt'><td class=xl65 height=20 width=96 style='height:15.0pt;width:72pt'><b>Program</b></td><td class=xl65 width=80>Cash</td><td width=80 style='background:#ff0'>Best use</td></tr>
<tr height=20><td height=20>CIBC Aventura</td><td align=right>0.63¢</td><td>up to 2.29¢</td></tr>
<tr height=20><td height=20 onclick="alert(1)">RBC Avion</td><td align=right>0.58¢</td><td>2.33¢</td></tr>
</table></body></html>`;
  const WORD = `<html xmlns:w="urn:schemas-microsoft-com:office:word"><body lang=EN-CA>
<!--[if gte mso 9]><xml><w:WordDocument></w:WordDocument></xml><![endif]-->
<h1 style='mso-style-name:x'><span style='font-family:Calibri'>Trip research</span></h1>
<p class=MsoNormal>Booked <b>flights</b> early.<o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><span style='font-family:Symbol;mso-list:Ignore'>·<span>&nbsp;&nbsp;</span></span>Hotel near station</p>
<p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l0 level1 lfo1'><span style='font-family:Symbol;mso-list:Ignore'>·<span>&nbsp;&nbsp;</span></span>JR pass</p>
<p class=MsoListParagraph style='mso-list:l1 level1 lfo2'><span style='mso-list:Ignore'>1.<span> </span></span>First step</p>
</body></html>`;
  const CL = await page.evaluate(([x, w]) => {
    const ex = plClean(x), wd = plClean(w);
    const bad = plClean('<p onclick="alert(1)" style="position:fixed">a</p><script>window.__z=1</script><img src=x onerror="window.__z=1"><a href="javascript:alert(1)">j</a><a href="https://ok.ca/x">ok</a><iframe src="https://x"></iframe><div style="width:9999px"><b>b</b></div>');
    const T = document.createElement('template'); T.innerHTML = ex; const tb = T.content.querySelector('table');
    const W = document.createElement('template'); W.innerHTML = wd;
    return { ex, wd, bad,
      cells: tb && [...tb.querySelectorAll('tr')].map(r => [...r.children].map(c => c.textContent.trim())),
      cols: tb && [...tb.querySelectorAll('col')].map(c => c.getAttribute('style') + '|' + (c.getAttribute('span') || '')),
      h1: (W.content.querySelector('h1') || {}).textContent, ul: [...W.content.querySelectorAll('ul > li')].map(l => l.textContent.trim()),
      ol: [...W.content.querySelectorAll('ol > li')].map(l => l.textContent.trim()), bold: !!W.content.querySelector('p b'),
      z: !!window.__z };
  }, [EXCEL, WORD]);
  check(JSON.stringify(CL.cells) === '[["Program","Cash","Best use"],["CIBC Aventura","0.63¢","up to 2.29¢"],["RBC Avion","0.58¢","2.33¢"]]', 'an Excel range is a table with the same cells', JSON.stringify(CL.cells));
  check(!/class=|onclick|background|height|border=|<style|mso-/i.test(CL.ex), "Excel's classes, colours, sizes and handlers are gone", CL.ex.slice(0, 200));
  check(JSON.stringify(CL.cols) === '["width:96px|","width:80px|2"]', 'column widths are kept (72pt = 96px), with their span', JSON.stringify(CL.cols));
  check(CL.h1 === 'Trip research' && CL.bold, 'Word: the heading and the bold are kept', CL.wd.slice(0, 160));
  check(JSON.stringify(CL.ul) === '["Hotel near station","JR pass"]' && JSON.stringify(CL.ol) === '["First step"]', "Word's bullets become a real list (numbered stays numbered), without the typed marks", JSON.stringify([CL.ul, CL.ol]));
  check(!/MsoNormal|mso-|<o:p|xml|font-family|\[if/i.test(CL.wd), "Word's classes, fonts and hidden blocks are gone", CL.wd.slice(0, 200));
  check(!/onclick|position|<script|<img|javascript|<iframe|9999/i.test(CL.bad) && /<a href="https:\/\/ok\.ca\/x" target="_blank" rel="noopener noreferrer">ok<\/a>/.test(CL.bad) && !CL.z,
    'scripts, handlers, images, frames, javascript: links and stray styles are removed; safe links kept', CL.bad);

  const MG = await page.evaluate(t => { state.plan = { segments: [], notes: [{ id: 'old', title: 'Old', tags: [],
      versions: [{ t: '2026-11-01T00:00:00Z', text: 'first' }, { t: '2026-12-01T00:00:00Z', text: t }] }], sel: { kind: 'note', id: 'old' } };
    normalizePlan(); renderPlan(); const n = state.plan.notes[0];
    return { kinds: n.versions.map(v => typeof v.html + '/' + (v.text === undefined)), rows: document.querySelectorAll('#plNoteView .pl-ntbl tbody tr').length,
      v1: plVerText(n.versions[0]), stored: (store.get('sparta.plan', {}).notes[0].versions[1].html || '').slice(0, 7) } }, SAMPLE);
  check(JSON.stringify(MG.kinds) === '["string/true","string/true"]' && MG.v1 === 'first', 'an old plain-text note becomes rich text, every version, history kept', JSON.stringify(MG));
  check(MG.rows === 7 && MG.stored === '<h2>Cre', '...its table is a real table, and the change is saved', JSON.stringify(MG));

  const QX = await page.evaluate(x => { state.plan.notes = [{ id: 'xl', title: 'From Excel', tags: [], versions: [{ t: '2026-12-04T00:00:00Z',
      html: x + '<p><b>CIBC Aventura</b>: flight chart gives 2.29¢.</p>' }] }]; normalizePlan();
    const A = plAsk('Whats CIBC venture redemption value'); return A && A.best && { label: A.best.label, kind: A.best.kind,
      note: (A.best.table.notes[A.best.r] || [])[0], card: plAnswerHTML(A).includes('0.63¢') } }, EXCEL);
  check(QX && QX.kind === 'row' && QX.label === 'CIBC Aventura' && /flight chart/.test(QX.note) && QX.card,
    'Ask answers from a pasted Excel table: the Aventura row, its explanation, its values', JSON.stringify(QX));

  check(errs.length === 0, 'no page errors', JSON.stringify(errs));
  await ctx.close(); await browser.close(); srv.close();
  console.log(`\nLibrary: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
