/* Plan tab: Segments + Notes (the "library"). Notes live inside state.plan,
   carry dated versions, can have a From/To range, and are searchable. */
const { serve, open, launch, SEED } = require('./lib');
const { APP } = require('./paths');
const SAMPLE = require('./lib-sample');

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
      vers: p.notes[0].versions.length, t2ok: !isNaN(Date.parse(p.notes[0].versions[0].t)),
      empty: p.notes[1].versions.length, emptyText: plVerText(p.notes[1].versions[0]),
      id2: typeof p.notes[1].id === 'string' && p.notes[1].id.length > 0,
      sel: p.sel, latest: plNoteText(p.notes[0]) };
  });
  check(n1.n === 2, 'non-objects dropped, two notes kept', n1.n);
  check(JSON.stringify(n1.tags) === '["cards","7"]', 'tags trimmed, blanks dropped', JSON.stringify(n1.tags));
  check(n1.from === undefined && n1.to === undefined, 'old From/To dates are dropped (dates were taken off notes)');
  check(n1.vers === 1 && n1.t2ok, 'a note is one page: only the latest is kept (bad time repaired)');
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
  check(rt.title === 'Credit card points value' && rt.vers === 1 && rt.last === 'v2', 'the note and its latest page survive', JSON.stringify(rt));
  check(rt.sel && rt.sel.kind === 'note' && rt.sel.id === 'n9', 'selection survives');
  check(rt.stored === 1, 'notes are written to storage');

  section('3. Notes: type straight in, autosave, versions, restore, delete');
  let confirms = 0; page.on('dialog', d => { confirms++; d.accept(); });
  await page.evaluate(() => { state.plan = { segments: [{ id: 's1', name: 'Dec', start: 0, items: [] }] };
    normalizePlan(); planPersist(); applyView('plan'); renderPlan(); });
  await page.waitForTimeout(200);
  const typeIn = async (sel, text) => { await page.click(sel); await page.keyboard.type(text); };
  await page.click('#plNewNote'); await page.waitForTimeout(200);
  const a1 = await page.evaluate(() => ({ n: state.plan.notes.length, sel: state.plan.sel.kind,
    ed: !!document.querySelector('#plNoteView .pl-ned .ne-body[contenteditable="true"]'), focus: document.activeElement.classList.contains('pl-n-title'),
    noButtons: !document.querySelector('#plNoteView .pl-nsave, #plNoteView .pl-nedbtn'), bar: document.querySelectorAll('#plNoteView .ne-bar button[data-cmd]').length,
    segShown: !!document.querySelector('#planSegs .pl-seg.open') }));
  check(a1.n === 1 && a1.sel === 'note' && a1.ed && a1.noButtons, '+ New note opens a page you type straight into (no Edit/Save)', JSON.stringify(a1));
  check(a1.focus && !a1.segShown && a1.bar === 11, 'focus lands in the title; the formatting toolbar is there', JSON.stringify(a1));
  await page.click('#plRail .pl-ri[data-kind="seg"]'); await page.waitForTimeout(200);
  check(await page.evaluate(() => state.plan.notes.length) === 0, 'leaving a note with nothing in it throws it away');

  await page.click('#plNewNote'); await page.waitForTimeout(200);
  await page.keyboard.type('Credit card points value');
  await page.fill('.pl-n-tags', 'credit cards, points ,, rewards');
  await typeIn('.ne-body', 'First draft');
  check(await page.evaluate(() => document.querySelector('.ne-saved').textContent) === 'Saving…', 'typing shows "Saving…"');
  await page.waitForTimeout(1000);
  const a2 = await page.evaluate(() => { const n = state.plan.notes[0]; return { title: n.title, tags: n.tags, v: n.versions.length,
    text: plNoteText(n), saved: document.querySelector('.ne-saved').textContent,
    rail: document.querySelector('#plRail .pl-ri[data-kind="note"]').textContent,
    disk: ((store.get('sparta.plan', {}).notes || [])[0] || {}).title } });
  check(a2.title === 'Credit card points value' && JSON.stringify(a2.tags) === '["credit cards","points","rewards"]', 'title and tags save on their own', JSON.stringify(a2));
  check(a2.v === 1 && a2.text === 'First draft' && a2.saved === 'Saved', 'the page saves itself a moment after typing stops; it just says "Saved" (no version, no time)', JSON.stringify(a2));
  check(/Credit card points value/.test(a2.rail) && a2.disk === 'Credit card points value', 'the list and storage follow');
  await typeIn('.ne-body', ' and more'); await page.waitForTimeout(1000);
  check(await page.evaluate(() => state.plan.notes[0].versions.length === 1 && plNoteText(state.plan.notes[0]) === 'First draft and more'),
    'more typing updates the same page');

  // toolbar: a heading and a bulleted list
  await page.click('.ne-body'); await page.keyboard.press('End'); await page.keyboard.press('Enter');
  await page.keyboard.type('Findings'); await page.click('.ne-bar [data-cmd="h2"]');
  await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.click('.ne-bar [data-cmd="p"]');
  await page.keyboard.type('- Amex to Aeroplan');
  await page.keyboard.press('Enter'); await page.keyboard.type('Aventura flight chart');
  await page.click('.ne-bar [data-cmd="bold"]'); await page.keyboard.type(' bold');
  await page.waitForTimeout(1000);
  const a3 = await page.evaluate(() => { const T = document.createElement('template'); T.innerHTML = plVerHTML(state.plan.notes[0].versions[0]);
    return { h2: (T.content.querySelector('h2') || {}).textContent, li: [...T.content.querySelectorAll('ul > li')].map(l => l.textContent), b: (T.content.querySelector('li b') || {}).textContent,
      h2on: document.querySelector('.ne-bar [data-cmd="ul"]').classList.contains('on') } });
  check(a3.h2 === 'Findings', 'H2 in the toolbar makes a heading', JSON.stringify(a3));
  check(JSON.stringify(a3.li) === '["Amex to Aeroplan","Aventura flight chart bold"]' && a3.b === ' bold', '"- " starts a bulleted list; Bold works mid-line', JSON.stringify(a3));
  check(a3.h2on, 'the toolbar shows the list button on while the caret is in the list');

  // many edits are still one page, with no version list or dates anywhere
  await page.click('#plRail .pl-ri[data-kind="seg"]'); await page.waitForTimeout(150);
  await page.click('#plRail .pl-ri[data-kind="note"]'); await page.waitForTimeout(150);
  await page.click('.ne-body'); await page.keyboard.press('Control+End'); await page.keyboard.press('Enter'); await page.keyboard.type('Second visit');
  await page.click('.pl-n-tags'); await page.click('#plAsk'); await page.waitForTimeout(150);
  const a4 = await page.evaluate(() => ({ v: state.plan.notes[0].versions.length, txt: plNoteText(state.plan.notes[0]),
    chips: document.querySelectorAll('#plNoteView .pl-ver, .pl-vers, .pl-nrestore').length,
    dates: /\b(v\d+|\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))\b/.test(document.getElementById('plNoteView').textContent.replace(document.querySelector('.ne-body').textContent, '') + document.getElementById('plRail').textContent) }));
  check(a4.v === 1 && /Second visit/.test(a4.txt), 'another visit edits the same page (clicking away saves it)', JSON.stringify(a4));
  check(a4.chips === 0 && !a4.dates, 'no version chips, no restore, no dates in the note or the list', JSON.stringify(a4));
  check(await page.evaluate(() => /^Findings|^First draft/.test(document.querySelector('#plRail .pl-ri[data-kind="note"] small').textContent)),
    'the list shows the first line of the page under the title', await page.evaluate(() => document.querySelector('#plRail .pl-ri[data-kind="note"] small').textContent));

  // leaving the tab mid-typing saves; switching items saves
  await page.click('.ne-body'); await page.keyboard.press('Control+End'); await page.keyboard.type(' tail');
  await page.evaluate(() => applyView('yearly'));
  check(await page.evaluate(() => / tail$/.test(plNoteText(state.plan.notes[0]))), 'leaving the Plan tab mid-typing saves at once');
  await page.evaluate(() => applyView('plan')); await page.waitForTimeout(150);

  const fb = await page.evaluate(() => { fbUserEdited = false; document.getElementById('plNewNote').click(); return { e: fbUserEdited } });
  check(fb.e === true, 'creating a note counts as a user edit (so it syncs)');
  await page.click('#plRail .pl-ri[data-kind="note"]'); await page.waitForTimeout(150);
  check(await page.evaluate(() => state.plan.notes.length) === 1, 'the untouched new note was thrown away on leaving it');
  const c0 = confirms;
  await page.click('.pl-ndel'); await page.waitForTimeout(200);
  check(confirms === c0 + 1 && await page.evaluate(() => state.plan.notes.length) === 0, 'delete asks first, then removes the note');
  check(await page.evaluate(() => state.plan.sel && state.plan.sel.kind === 'seg'), '...and the segment is shown again');

  // markup typed as text stays text
  await page.evaluate(() => { state.plan.notes = [{ id: 'x1', title: '<img src=x onerror=window.__p=1>', tags: ['<b>t</b>'],
    versions: [{ t: '2026-12-01T00:00:00Z', text: '<script>window.__p=1</script>' }] }]; state.plan.sel = { kind: 'note', id: 'x1' };
    normalizePlan(); renderPlan(); });
  await page.waitForTimeout(200);
  check(await page.evaluate(() => !window.__p && !document.querySelector('#plNoteView img, #plRail img, #plNoteView script') &&
    document.querySelector('.pl-n-title').value === '<img src=x onerror=window.__p=1>' && document.querySelector('.pl-n-tags').value === '<b>t</b>' &&
    document.querySelector('.ne-body').textContent === '<script>window.__p=1</script>'), 'titles, tags and text with markup are shown, and kept, as text');

  for (const w of [390, 320]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
    const F = await page.evaluate(t => { state.plan.notes = [{ id: 'w', title: 'Wide', tags: [], versions: [{ t: '2026-12-04T00:00:00Z', text: t }] }];
      state.plan.sel = { kind: 'note', id: 'w' }; normalizePlan(); renderPlan();
      const card = document.querySelector('#plNoteView .pl-nview').getBoundingClientRect(), sec = document.querySelector('#planView > section').getBoundingClientRect(),
        tb = document.querySelector('.ne-body table');
      return { inside: card.right <= sec.right + 1, scrolls: tb.scrollWidth > tb.clientWidth, over: document.documentElement.scrollWidth - innerWidth } }, SAMPLE);
    check(F.inside && F.scrolls && F.over <= 0, `${w}px: a wide table scrolls inside the note; the note stays inside the page`, JSON.stringify(F));
  }
  await page.setViewportSize({ width: 1440, height: 1200 });

  section('3b. Paste from Excel, Word and plain text');
  const paste = (html, text) => page.evaluate(([h, t]) => { const ed = document.querySelector('.ne-body'); ed.focus();
    const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    const dt = new DataTransfer(); if (h) dt.setData('text/html', h); if (t) dt.setData('text/plain', t);
    ed.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return ed.innerHTML }, [html, text]);
  await page.evaluate(() => { state.plan.notes = [{ id: 'pp', title: 'Paste', tags: [], versions: [{ t: '2026-12-04T00:00:00Z', html: '<p>Start</p>' }] }];
    state.plan.sel = { kind: 'note', id: 'pp' }; normalizePlan(); renderPlan(); });
  await page.waitForTimeout(150);
  const P1 = await paste('<html><body><!--StartFragment--><table><col width=96 style="width:72pt"><tr><td class=xl65 style="background:#ff0">Program</td><td>Cash</td></tr><tr><td>CIBC Aventura</td><td onclick="x()">0.63¢</td></tr></table><!--EndFragment--></body></html>',
    'Program\tCash\nCIBC Aventura\t0.63¢');
  check(/<table>/.test(P1) && /CIBC Aventura<\/td><td>0\.63¢/.test(P1) && !/xl65|background|onclick|StartFragment/.test(P1), 'pasting an Excel range drops in a clean, editable table', P1.slice(0, 220));
  const P2 = await paste('<h1 style="mso-x">Heading</h1><p class=MsoListParagraph style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">·</span>Point</p>', 'Heading\nPoint');
  check(/<h1>Heading<\/h1>/.test(P2) && /<ul><li>Point<\/li><\/ul>/.test(P2) && !/Mso|mso-/.test(P2), 'pasting from Word keeps the heading and the bullet, not the styling', P2.slice(-160));
  const P3 = await paste('', 'Card\tValue\nScene+\t1¢');
  check(/<table>.*Scene\+.*1¢/.test(P3), 'pasting tab-separated plain text makes a table', P3.slice(-160));
  await page.waitForTimeout(1000);
  check(await page.evaluate(() => { const T = document.createElement('template'); T.innerHTML = plVerHTML(state.plan.notes[0].versions[state.plan.notes[0].versions.length - 1]);
    return T.content.querySelectorAll('table').length === 2 && !!T.content.querySelector('h1') }), 'and the pasted page saves itself');
  check(await page.evaluate(() => { const A = plAsk('cibc venture cash'); return A && A.best && A.best.label === 'CIBC Aventura' }), 'Ask finds a row in the pasted table');

  section('4. Reading a pasted note');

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
    return { rows: v.querySelectorAll('table tbody tr').length, th: v.querySelectorAll('table th').length,
      rn: [...v.querySelectorAll('.pl-nbody p > b:first-child')].map(b => b.textContent).length,
      links: [...v.querySelectorAll('.pl-nbody a')].map(a => [a.textContent, a.target, a.rel]),
      h5: (v.querySelector('.pl-nbody h2') || {}).textContent, stars: /\*\*/.test(v.textContent),
      over: document.documentElement.scrollWidth - innerWidth } });
  check(V.rows === 7 && V.th === 5, 'the note shows a real 7-row table', JSON.stringify(V));
  check(V.rn === 7 && !V.stars, 'explanations lead with the program name, no ** left over');
  check(V.links.length === 2 && V.links[0][0] === 'https://creditcardgenius.ca/blog/points-value' && V.links[0][1] === '_blank' && /noopener/.test(V.links[0][2]),
    'web addresses are links (target _blank, noopener)', JSON.stringify(V.links));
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
  check(C && /^CIBC Aventura/.test(C.hd) && /Credit card points value/.test(C.hd) && !/saved|Dec/.test(C.hd), 'the row name and the note it came from (no date)', C && C.hd);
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
    renderPlan(); const form = !!document.querySelector('#plNoteView input[type="date"]');
    return { keys: Object.keys(n).sort().join(), spend: !!document.querySelector('.pl-spend'), tag: /SPEND/.test(document.getElementById('plRail').textContent), form } });
  check(D.keys === 'id,tags,title,versions', 'a note carries no From/To', D.keys);
  check(!D.spend && !D.tag && !D.form, 'no spend card, no SPEND tag, no date boxes in the form', JSON.stringify(D));

  section('8. Header: no title or sub-line; the New buttons sit on the navigation line (9 Dec)');
  for (const w of [1440, 1024, 390]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
    const H = await page.evaluate(() => { const nav = document.querySelector('nav.tabbar'), nr = nav.getBoundingClientRect(), seg = document.getElementById('viewSeg').getBoundingClientRect(),
      a = document.getElementById('plNewSeg').getBoundingClientRect(), b = document.getElementById('plNewNote').getBoundingClientRect(),
      ask = document.getElementById('plAskForm').getBoundingClientRect(), det = document.querySelector('.pl-detail').getBoundingClientRect(),
      h = document.getElementById('plTitle'), hr = h.getBoundingClientRect();
      const mid = r => r.top + r.height / 2;
      return { inNav: nav.contains(document.getElementById('plNewSeg')) && nav.contains(document.getElementById('plNewNote')),
        sameLine: Math.abs(mid(a) - mid(seg)) < 12 && Math.abs(mid(b) - mid(seg)) < 12, right: Math.round(nr.right - b.right), order: a.right <= b.left && Math.abs(mid(a) - mid(b)) < 2,
        inside: a.left >= nr.left - 0.5 && b.right <= nr.right + 0.5, srOnly: /Plan/.test(h.textContent) && hr.width <= 1 && hr.height <= 1,
        noSub: !document.querySelector('#planView .pl-sub') && !document.querySelector('#planView .pl-head'),
        askFull: Math.abs(ask.width - det.width) < 2, over: document.documentElement.scrollWidth - innerWidth } });
    check(H.inNav && H.order && H.inside && (w < 1024 || (H.sameLine && H.right <= 1)), `${w}px: + New segment and + New note are in the navigation${w >= 1024 ? ', on its line at the right end' : ''}`, JSON.stringify(H));
    check(H.srOnly && H.noSub, `${w}px: no visible Plan title or sub-line; the heading stays for screen readers`, JSON.stringify(H));
    check(H.askFull && H.over <= 0, `${w}px: the ask box has the row to itself; no overflow`, JSON.stringify(H));
  }
  for (const v of ['dash', 'monthly', 'archive']) { await page.evaluate(v => applyView(v), v);
    check(await page.evaluate(() => getComputedStyle(document.getElementById('plBar')).display === 'none'), `the New buttons are hidden on ${v}`); }
  await page.evaluate(() => applyView('plan'));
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
    return { kinds: n.versions.map(v => typeof v.html + '/' + (v.text === undefined)), rows: document.querySelectorAll('#plNoteView table tbody tr').length,
      stored: (store.get('sparta.plan', {}).notes[0].versions[0].html || '').slice(0, 7) } }, SAMPLE);
  check(JSON.stringify(MG.kinds) === '["string/true"]', 'an old plain-text note becomes rich text (its latest page)', JSON.stringify(MG));
  check(MG.rows === 7 && MG.stored === '<h2>Cre', '...its table is a real table, and the change is saved', JSON.stringify(MG));

  const QX = await page.evaluate(x => { state.plan.notes = [{ id: 'xl', title: 'From Excel', tags: [], versions: [{ t: '2026-12-04T00:00:00Z',
      html: x + '<p><b>CIBC Aventura</b>: flight chart gives 2.29¢.</p>' }] }]; normalizePlan();
    const A = plAsk('Whats CIBC venture redemption value'); return A && A.best && { label: A.best.label, kind: A.best.kind,
      note: (A.best.table.notes[A.best.r] || [])[0], card: plAnswerHTML(A).includes('0.63¢') } }, EXCEL);
  check(QX && QX.kind === 'row' && QX.label === 'CIBC Aventura' && /flight chart/.test(QX.note) && QX.card,
    'Ask answers from a pasted Excel table: the Aventura row, its explanation, its values', JSON.stringify(QX));

  section('10. Table tools: rows, columns, Tab, drag to resize');
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.evaluate(() => { state.plan = { segments: [], notes: [{ id: 'tt', title: 'Tables', tags: [], versions: [{ t: '2026-12-04T00:00:00Z', html: '<p>Intro</p>' }] }],
    sel: { kind: 'note', id: 'tt' } }; normalizePlan(); renderPlan(); });
  await page.waitForTimeout(150);
  check(await page.evaluate(() => document.querySelector('.ne-tt').hidden), 'the table strip is hidden while the caret is not in a table');
  await page.click('.ne-body p'); await page.keyboard.press('End');
  await page.click('.ne-bar [data-cmd="table"]'); await page.waitForTimeout(150);
  const shape = () => page.evaluate(() => { const t = document.querySelector('.ne-body table'); if (!t) return null;
    return { rows: t.querySelectorAll('tr').length, cols: Math.max(...[...t.querySelectorAll('tr')].map(r => r.children.length)), th: t.querySelectorAll('th').length,
      strip: !document.querySelector('.ne-tt').hidden } });
  check(JSON.stringify(await shape()) === '{"rows":3,"cols":3,"th":3,"strip":false}', 'Table inserts 3 columns: a header row and two rows', JSON.stringify(await shape()));
  await page.click('.ne-body tbody tr:first-child td:first-child'); await page.waitForTimeout(100);
  check((await shape()).strip, 'with the caret in a cell, the strip shows');
  await page.keyboard.type('CIBC Aventura'); await page.keyboard.press('Tab'); await page.keyboard.type('0.63¢');
  check(await page.evaluate(() => [...document.querySelectorAll('.ne-body tbody tr:first-child td')].map(c => c.textContent).slice(0, 2).join('|')) === 'CIBC Aventura|0.63¢',
    'Tab moves to the next cell');
  await page.keyboard.press('Shift+Tab'); await page.keyboard.type('!');
  check(await page.evaluate(() => document.querySelector('.ne-body tbody td').textContent) === 'CIBC Aventura!', 'Shift+Tab moves back');
  await page.click('.ne-body tbody tr:last-child td:last-child'); await page.keyboard.press('Tab');
  check((await shape()).rows === 4, 'Tab in the last cell adds a row', JSON.stringify(await shape()));
  await page.click('.ne-tt [data-tt="addrow"]'); check((await shape()).rows === 5, '+ Row adds a row');
  await page.click('.ne-body tbody tr:first-child td:first-child'); await page.click('.ne-tt [data-tt="addcol"]');
  const c4 = await page.evaluate(() => { const t = document.querySelector('.ne-body table'); return { cols: [...t.querySelectorAll('tr')].map(r => r.children.length), head: t.querySelector('thead tr').children[1].tagName,
    after: t.querySelector('tbody tr').children[1].textContent, colEls: t.querySelectorAll('colgroup col').length } });
  check(c4.cols.every(n => n === 4) && c4.head === 'TH' && c4.after === '' && c4.colEls === 4, '+ Column adds an empty column right of the caret, in every row (a heading cell in the header)', JSON.stringify(c4));
  await page.click('.ne-tt [data-tt="delcol"]'); check((await shape()).cols === 3, '− Column removes it');
  await page.click('.ne-body tbody tr:last-child td'); await page.click('.ne-tt [data-tt="delrow"]'); check((await shape()).rows === 4, '− Row removes the row');

  // drag the right edge of the first column -- the edge is measured fresh before every drag
  const edgeAt = () => page.evaluate(() => { const c = document.querySelector('.ne-body thead th'); const r = c.getBoundingClientRect(); return { x: r.right - 2, y: r.top + r.height / 2, w: r.width } });
  const drag = async dx => { const e = await edgeAt(); await page.mouse.move(e.x, e.y); await page.mouse.down();
    await page.mouse.move(e.x + dx, e.y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(50); };
  const box = await edgeAt();
  await page.mouse.move(box.x, box.y);
  check(await page.evaluate(() => document.querySelector('.ne-body').classList.contains('ne-resize')), 'the cursor turns into a column-resize arrow at a cell edge');
  await drag(90);
  const after = await page.evaluate(() => { const c = document.querySelector('.ne-body thead th'); return { w: c.getBoundingClientRect().width, col: document.querySelector('.ne-body colgroup col').style.width } });
  check(after.w > box.w + 60 && /^\d+px$/.test(after.col), 'dragging the edge widens the column', JSON.stringify([box.w, after]));
  await drag(-600);
  check(await page.evaluate(() => document.querySelector('.ne-body colgroup col').style.width) === '40px', 'and narrower, never under 40px');
  await drag(110);
  await page.waitForTimeout(1000);
  const saved = await page.evaluate(() => { const h = plVerHTML(state.plan.notes[0].versions[state.plan.notes[0].versions.length - 1]);
    return { col: (h.match(/<col style="width:(\d+)px">/) || [])[1], rows: (h.match(/<tr>/g) || []).length, cell: /CIBC Aventura!/.test(h), cls: /class=|ne-resize/.test(h) } });
  check(+saved.col === 150 && saved.rows === 4 && saved.cell && !saved.cls, 'the width, the rows and the typing are saved with the page (no editor leftovers)', JSON.stringify(saved));
  await page.evaluate(() => { renderPlan(); });
  check(await page.evaluate(() => Math.round(document.querySelector('.ne-body thead th').getBoundingClientRect().width)) === 150, 'and the column comes back at that width');
  await page.click('.ne-body tbody td'); await page.click('.ne-tt [data-tt="deltable"]'); await page.waitForTimeout(100);
  check(await shape() === null && await page.evaluate(() => document.querySelector('.ne-tt').hidden), 'Delete table removes it and the strip goes');

  section('11. Sarjan QA 3: looks and motion');
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.evaluate(t => { state.plan = { segments: [{ id: 's1', name: 'Dec', start: 100, items: [] }],
    notes: [{ id: 'cc', title: 'Credit card points value', tags: [], versions: [{ t: '2026-12-04T00:00:00Z', text: t }] }], sel: { kind: 'note', id: 'cc' } };
    normalizePlan(); renderPlan(); }, SAMPLE);
  await page.waitForTimeout(250);
  await page.waitForTimeout(400);
  const y0 = await page.evaluate(() => document.querySelector('.ne-body').getBoundingClientRect().top);
  await page.click('.ne-body tbody tr:first-child td'); await page.waitForTimeout(200);
  const y1 = await page.evaluate(() => ({ top: document.querySelector('.ne-body').getBoundingClientRect().top, tt: !document.querySelector('.ne-tt').hidden,
    inBar: !!document.querySelector('.ne-bar .ne-tt') }));
  check(y1.tt && y1.inBar && Math.abs(y1.top - y0) < 1, 'the table tools appear in the toolbar; the page does not jump', JSON.stringify([y0, y1]));
  check(await page.evaluate(() => getComputedStyle(document.querySelector('#plNoteView > .pl-nview')).animationName) === 'plIn', 'a note fades in when opened');
  check(await page.evaluate(() => document.querySelector('.ne-saved').textContent) === '', 'an opened note shows no status until something changes');
  await page.fill('#plAsk', 'cibc venture'); await page.click('#plAskBtn'); await page.waitForTimeout(150);
  check(await page.evaluate(() => getComputedStyle(document.querySelector('.pl-ans')).animationName) === 'plIn', 'the answer card fades in');
  await page.click('#plAnswer [data-open]'); await page.waitForTimeout(200);
  check(await page.evaluate(() => !!document.querySelector('#plAnswer .pl-ans')), '"Open the note" keeps the answer up');
  await page.click('#plRail .pl-ri[data-kind="seg"]'); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.getElementById('plAnswer').innerHTML === ''), 'picking something else clears the old answer');
  const fr = await page.evaluate(() => { const b = document.querySelector('#plRail .pl-ri'); b.focus(); const st = getComputedStyle(b); return st.outlineStyle + ' ' + st.outlineColor });
  await page.keyboard.press('Tab');
  check(/solid/.test(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)), 'list items show the teal focus ring from the keyboard');
  // empty state
  await page.evaluate(() => { state.plan = { segments: [], notes: [] }; normalizePlan(); renderPlan(); });
  const E = await page.evaluate(() => ({ card: getComputedStyle(document.getElementById('plBlank')).display, btns: document.querySelectorAll('#plBlank [data-new]').length,
    ask: getComputedStyle(document.getElementById('plActRow')).display }));
  check(E.card === 'block' && E.btns === 2 && E.ask === 'none', 'empty: a card with both New buttons; no ask box yet', JSON.stringify(E));
  await page.click('#plBlank [data-new="note"]'); await page.waitForTimeout(200);
  check(await page.evaluate(() => state.plan.notes.length === 1 && getComputedStyle(document.getElementById('plActRow')).display !== 'none'), 'its + New note works; the ask box comes back');
  // phone widths: header buttons inside, chips scroll with a fade, notes after a divider
  await page.evaluate(() => { state.plan = { segments: [{ id: 'a', name: 'December bills', start: 0, items: [] }, { id: 'b', name: 'Japan trip 2027', start: 0, items: [] }],
    notes: [{ id: 'n', title: 'Credit card points value', tags: [], versions: [{ t: '2026-12-04T00:00:00Z', html: '<p>x</p>' }] }], sel: { kind: 'seg', id: 'a' } }; normalizePlan(); renderPlan(); });
  for (const w of [390, 320]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
    const H = await page.evaluate(() => { const sec = document.querySelector('nav.tabbar').getBoundingClientRect(), b = document.getElementById('plNewNote').getBoundingClientRect();
      const r = document.getElementById('plRail'); return { inside: b.right <= sec.right + 0.5,   /* (glass) no board edge any more: within the content column */ mask: getComputedStyle(r).maskImage || getComputedStyle(r).webkitMaskImage,
        div: getComputedStyle(document.querySelector('.pl-ri.pl-firstnote'), '::before').content, over: document.documentElement.scrollWidth - innerWidth } });
    check(H.inside && H.over <= 0, `${w}px: the New buttons fit inside the panel`, JSON.stringify(H));
    check(/gradient/.test(H.mask) && H.div === '""', `${w}px: the chip row fades at its edges; notes start after a divider`, JSON.stringify(H));
  }
  await page.evaluate(() => { state.plan.segments[0].items = [{ id: 'r', date: '2026-12-10', type: 'expense', name: 'Rent', amt: 2100, notes: '' }];
    state.plan.segments[0].start = 6200; state.plan.sel = { kind: 'seg', id: 'a' }; renderPlan(); });
  for (const w of [360, 320]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150);
    const O2 = await page.evaluate(() => { const r = document.querySelector('.pl-seg.open .pl-row'), bal = r.querySelector('.pl-bal').getBoundingClientRect(),
      acts = r.querySelector('.pl-acts').getBoundingClientRect(); return { clear: bal.right <= acts.left + 1 || bal.top >= acts.bottom - 1 } });
    check(O2.clear, `${w}px: a planned row's balance no longer runs under its buttons`, JSON.stringify(O2));
  }
  await page.setViewportSize({ width: 1440, height: 1200 });

  section('12. Glass: rows read like a transaction list; the sidebar is glass');
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.evaluate(() => { state.plan = { segments: [{ id: 'g', name: 'Glass', start: 100, items: [
      { id: 'a', date: '2026-12-20', type: 'expense', name: 'Rent', amt: 50, notes: '' }, { id: 'b', date: '2026-12-21', type: 'income', name: 'Pay', amt: 80, notes: '' }] }],
    notes: [], sel: { kind: 'seg', id: 'g' } }; normalizePlan(); renderPlan(); });
  await page.waitForTimeout(300);
  const G = await page.evaluate(() => { const rows = [...document.querySelectorAll('.pl-seg.open .pl-row')], c = r => getComputedStyle(r);
    const rail = getComputedStyle(document.getElementById('plRail')), on = getComputedStyle(document.querySelector('#plRail .pl-ri.on')),
      ic = getComputedStyle(document.querySelector('#plRail .pl-ri'), '::after');
    return { bg: c(rows[0]).backgroundColor, radius: c(rows[0]).borderTopLeftRadius, line: c(rows[0]).borderBottomWidth, lastLine: c(rows[1]).borderBottomWidth,
      railBlur: rail.backdropFilter, onBg: on.backgroundImage.slice(0, 16), icon: (ic.webkitMaskImage || ic.maskImage || '').slice(0, 20),
      btnR: getComputedStyle(document.getElementById('plNewSeg')).borderTopLeftRadius,
      well: getComputedStyle(document.querySelector('.pl-seg.open .pl-f-name')).boxShadow.includes('inset') } });
  check(G.bg === 'rgba(0, 0, 0, 0)' && G.radius === '0px' && G.line === '1px' && G.lastLine === '0px', 'planned rows are lines with a hairline between, not boxes', JSON.stringify(G));
  check(/blur/.test(G.railBlur) && /gradient/.test(G.onBg) && /url\(/.test(G.icon), 'the list is a glass sidebar: icons, the chosen item a raised pane', JSON.stringify(G));
  check(G.btnR === '999px' && G.well, 'the New buttons are round pills like the rest of the navigation (9 Dec); text boxes are inset wells', JSON.stringify(G));

  section('13. Gap under the tabs, phone placement, readability (8 Dec)');
  for (const w of [1440, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    const gaps = {};
    for (const v of ['archive', 'plan']) { await page.evaluate(v => applyView(v), v); await page.waitForTimeout(700);   // let any fade finish
      gaps[v] = await page.evaluate(v => { const nav = document.querySelector('nav.tabbar').getBoundingClientRect().bottom;
        const el = v === 'plan' ? document.querySelector('#planView > section') : [...document.querySelectorAll('#archiveView > *')].find(e => e.getBoundingClientRect().height > 0);
        return Math.round(el.getBoundingClientRect().top - nav) }, v); }
    check(gaps.plan === gaps.archive, `${w}px: Plan starts the same distance under the tabs as Archives`, JSON.stringify(gaps));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const lift = await page.evaluate(() => { const s = document.querySelector('#planView > section'); return getComputedStyle(s).transform });
  await page.hover('#plRail'); await page.waitForTimeout(400);
  check(await page.evaluate(() => getComputedStyle(document.querySelector('#planView > section')).transform) === 'none', 'hovering Plan does not lift the whole page (the old panel hover)', lift);
  await page.setViewportSize({ width: 390, height: 900 }); await page.evaluate(() => applyView('plan')); await page.waitForTimeout(200);
  const T = await page.evaluate(() => { const sc = document.getElementById('viewSeg'), b = sc.querySelector('button.active').getBoundingClientRect(), r = sc.getBoundingClientRect();
    return { inView: b.left >= r.left - 1 && b.right <= r.right + 1 } });
  check(T.inView, '390px: the Plan tab is scrolled into view in the tab strip', JSON.stringify(T));
  const B = await page.evaluate(() => { state.plan = { segments: [{ id: 'big', name: 'Big', start: 1234567.89, items: [] }], notes: [], sel: { kind: 'seg', id: 'big' } }; normalizePlan(); renderPlan();
    const st = document.querySelector('.pl-seg.open .pl-start'); return { fits: st.scrollWidth <= st.clientWidth + 1, val: st.value } });
  check(B.fits, '390px: a $1,234,567.89 starting balance is not cut off', JSON.stringify(B));
  await page.setViewportSize({ width: 1440, height: 1200 }); await page.waitForTimeout(150);
  await page.focus('#plAsk'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  check(/0px 0px 0px 2px/.test(await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow)), 'the ask box shows a teal focus ring from the keyboard', await page.evaluate(() => document.activeElement.id + ' ' + getComputedStyle(document.activeElement).boxShadow));
  const S2 = await page.evaluate(() => { state.plan = { segments: [], notes: [{ id: 'q', title: 'Q', tags: [], versions: [{ t: '2026-12-01T00:00:00Z', html: '<table><tr><th>P</th><th>V</th></tr><tr><td>CIBC Aventura</td><td>1</td></tr></table>' }] }], sel: { kind: 'note', id: 'q' } };
    normalizePlan(); renderPlan(); plShowAnswer(plAsk('cibc aventura')); const had = !!document.querySelector('#plAnswer .pl-ans');
    state.plan.notes = []; renderPlan(); return { had, now: document.getElementById('plAnswer').innerHTML } });
  check(S2.had && S2.now === '', 'an answer whose note is deleted is cleared', JSON.stringify(S2));
  const HC = await page.evaluate(() => { state.plan = { segments: [], notes: [{ id: 'h', title: 'H', tags: [], versions: [{ t: '2026-12-01T00:00:00Z', html: '<h1>Big</h1><h2>Small</h2>' }] }], sel: { kind: 'note', id: 'h' } };
    normalizePlan(); renderPlan(); const c = s => getComputedStyle(document.querySelector('.ne-body ' + s)).color; return { h1: c('h1'), h2: c('h2') } });
  const rgb = c => c.match(/\d+/g).map(Number);
  check(HC.h1 !== HC.h2 && (([r, g, b]) => b > r + 60 && b > g + 20)(rgb(HC.h1)), 'note H1 is blue, a different colour from the teal H2', JSON.stringify(HC));

  section('14. Polish 2: lighter note tables, the current cell, the empty screen');
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.evaluate(() => { state.plan = { segments: [], notes: [{ id: 'tb', title: 'T', tags: [], versions: [{ t: '2026-12-01T00:00:00Z', html: '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr><tr><td>3</td><td>4</td></tr></table>' }] }], sel: { kind: 'note', id: 'tb' } }; normalizePlan(); renderPlan(); });
  await page.waitForTimeout(300);
  await page.click('.ne-body tr:nth-child(2) td:nth-child(2)'); await page.waitForTimeout(150);
  const PT2 = await page.evaluate(() => { const td = document.querySelector('.ne-body tr:nth-child(2) td:nth-child(2)'), c = getComputedStyle(td), first = getComputedStyle(document.querySelector('.ne-body tr:nth-child(2) td'));
    return { cur: td.classList.contains('ne-cur'), rim: /1\.5px/.test(c.boxShadow), only: document.querySelectorAll('.ne-body .ne-cur').length, rowLine: first.borderBottomWidth, colLine: first.borderRightColor, top: first.borderTopWidth } });
  check(PT2.cur && PT2.rim && PT2.only === 1, 'the cell with the caret wears a teal rim (just that one)', JSON.stringify(PT2));
  check(PT2.rowLine === '1px' && PT2.top === '0px' && /0\.035/.test(PT2.colLine), 'rows divided by a hairline, columns by a whisper, no full grid', JSON.stringify(PT2));
  await page.waitForTimeout(1000);
  check(await page.evaluate(() => !/ne-cur|class=/.test(plVerHTML(state.plan.notes[0].versions[0]))), 'the rim is never saved into the note');
  await page.evaluate(() => { state.plan = { segments: [], notes: [] }; normalizePlan(); renderPlan(); });
  const EB = await page.evaluate(() => { const b = document.getElementById('plBlank'); return { ic: !!b.querySelector('svg.pl-blank-ic'), pad: getComputedStyle(b).paddingTop, max: getComputedStyle(b.querySelector('span')).maxWidth } });
  check(EB.ic && EB.pad === '40px' && /ch|px/.test(EB.max) && EB.max !== 'none', 'the empty screen has an icon, more air and a shorter line', JSON.stringify(EB));

  section('15. Plan backdrop moves with the scroll, and comes back');
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.evaluate(() => { const items = []; for (let k = 0; k < 30; k++) items.push({ id: 'r' + k, date: '2026-12-' + String(10 + (k % 18)).padStart(2, '0'), type: 'expense', name: 'Row ' + k, amt: 10, notes: '' });
    state.plan = { segments: [{ id: 'long', name: 'Long', start: 1000, items }], notes: [], sel: { kind: 'seg', id: 'long' } }; normalizePlan(); applyView('plan'); renderPlan(); window.scrollTo(0, 0); });
  await page.waitForTimeout(300);
  const at = () => page.evaluate(() => [...document.querySelectorAll('.pgd')].map(g => { const m = new DOMMatrix(getComputedStyle(g).transform);
    return [Math.round(m.e), Math.round(m.f), Math.round(Math.atan2(m.b, m.a) * 1800 / Math.PI) / 10] }));
  const still = () => page.evaluate(() => [...document.querySelectorAll('.pgstatic, .pgr')].map(g => getComputedStyle(g).transform));
  const top0 = await at();
  check(top0.length >= 14, 'the backdrop has at least 14 moving ribbons and objects', String(top0.length));
  const COL = await page.evaluate(() => { const L = h => { const n = parseInt(h.slice(1), 16), r = (n >> 16) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      let hue = 0; if (d) hue = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return { h: hue * 60, l, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0 } };
    const svg = document.querySelector('.pgr'), cols = [...svg.querySelectorAll('stop')].map(s => s.getAttribute('stop-color')).concat([...svg.querySelectorAll('[fill^="#"]')].map(e => e.getAttribute('fill'))).filter(c => /^#[0-9a-f]{6}$/i.test(c));
    const hsl = cols.map(L), bright = hsl.filter(x => x.l > 0.5 && x.s > 0.3);
    return { n: cols.length, maxL: Math.max(...hsl.map(x => x.l)), white: cols.filter((c, k) => hsl[k].l > 0.8), hues: [...new Set(bright.map(x => Math.round(x.h / 30) % 12))].length } });
  check(COL.n > 10 && COL.white.length === 0, 'no white or near-white in the backdrop (every colour at 80% lightness or less)', JSON.stringify(COL));
  check(COL.hues >= 4, 'the backdrop uses at least four colours (violet, blue, teal, amber, pink)', JSON.stringify(COL));
  check(top0.length >= 10 && top0.every(([x, y, r]) => x === 0 && y === 0 && r === 0), 'at the top every streak and object sits where it starts', JSON.stringify(top0));
  await page.mouse.move(700, 400); await page.mouse.wheel(0, 800); await page.waitForTimeout(400);
  const down = await at(), sy = await page.evaluate(() => scrollY);
  check(sy > 400 && (await still()).every(t => t === 'none'), 'the blue, the glow and the dark ribbon bodies never move', JSON.stringify(await still()));
  const dirs = new Set(down.map(([x, y]) => Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down')));
  check(dirs.size >= 4, 'scrolling sends them different ways: up, down, left and right', JSON.stringify([...dirs]));
  check(new Set(down.map(v => v[0] + ',' + v[1])).size >= 8, 'each moves at its own speed', JSON.stringify(down));
  check(down.some(v => Math.abs(v[2]) >= 2), 'some turn a little as they travel', JSON.stringify(down.map(v => v[2])));
  check(down.some(([x, y]) => Math.hypot(x, y) > 200), 'the movement is big enough to see', JSON.stringify(down.map(([x, y]) => Math.round(Math.hypot(x, y)))));
  await page.mouse.wheel(0, -400); await page.waitForTimeout(400);
  const half = await at();
  const mag = v => Math.hypot(v[0], v[1]);
  check(half.every((v, k) => mag(v) <= mag(down[k]) + 1) && half.some(v => mag(v) > 0), 'scrolling back up brings them part of the way back', JSON.stringify(half));
  await page.mouse.wheel(0, -2000); await page.waitForTimeout(400);
  check((await at()).every(([x, y, r]) => x === 0 && y === 0 && r === 0), 'all the way up: back exactly where they started');
  await page.evaluate(() => { window.scrollTo(0, 600); applyView('dash'); });
  await page.waitForTimeout(200);
  check(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--pgs').trim()) === '0', 'other tabs do not drive the Plan ribbons');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { applyView('plan'); window.scrollTo(0, 600); }); await page.waitForTimeout(300);
  check((await at()).every(([x, y, r]) => x === 0 && y === 0 && r === 0), 'with reduce motion on, everything stays put');
  await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.evaluate(() => window.scrollTo(0, 0));

  section('16. One field look across tabs; teal checkboxes');
  const F = {};
  for (const [v, sel] of [['dash', '#dashView input:not([type=checkbox])'], ['yearly', '#yearlyView input:not([type=checkbox])'], ['monthly', '#monthlyView input:not([type=checkbox])']]) {
    await page.evaluate(v => applyView(v), v); await page.waitForTimeout(250);
    F[v] = await page.evaluate(sel => { const e = [...document.querySelectorAll(sel)].find(x => x.getBoundingClientRect().height > 0); return e ? getComputedStyle(e).backgroundColor : null }, sel);
  }
  const dark = c => /^rgba\(0, 0, 0, 0\.2[6-8]\)$/.test(c || '');
  check(dark(F.dash) && dark(F.yearly) && dark(F.monthly), 'Dashboard, Yearly and Monthly text boxes share the dark well', JSON.stringify(F));
  await page.evaluate(() => applyView('dash'));
  const ac = await page.evaluate(() => [...document.querySelectorAll('#drawer input[type=checkbox]')].map(c => c.id + ':' + getComputedStyle(c).accentColor));
  check(ac.some(x => /rgb\(94, 234, 212\)/.test(x)) && ac.some(x => /^swFHSA:rgb\(167, 139, 250\)/.test(x)), 'checkboxes take the teal; the FHSA switch keeps its own violet', JSON.stringify(ac).slice(0, 200));

  check(errs.length === 0, 'no page errors', JSON.stringify(errs));
  await ctx.close(); await browser.close(); srv.close();
  console.log(`\nLibrary: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
