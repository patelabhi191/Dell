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
      empty: p.notes[1].versions.length, emptyText: p.notes[1].versions[0].text,
      id2: typeof p.notes[1].id === 'string' && p.notes[1].id.length > 0,
      sel: p.sel, latest: plNoteText(p.notes[0]) };
  });
  check(n1.n === 2, 'non-objects dropped, two notes kept', n1.n);
  check(JSON.stringify(n1.tags) === '["cards","7"]', 'tags trimmed, blanks dropped', JSON.stringify(n1.tags));
  check(n1.from === '' && n1.to === '2026-12-01', 'impossible date cleared, real one kept');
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
  check(rt.from === '2026-11-27', 'date range survives');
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
    text: plNoteText(n), shown: document.querySelector('#plNoteView .pl-ntext').textContent,
    rail: document.querySelector('#plRail .pl-ri[data-kind="note"]').textContent,
    disk: (store.get('sparta.plan', {}).notes || []).length } });
  check(a2.title === 'Credit card points value' && JSON.stringify(a2.tags) === '["credit cards","points","rewards"]', 'title and tags saved', JSON.stringify(a2));
  check(a2.v === 1 && a2.text === 'First draft', 'the first save is v1 (no blank version before it)');
  check(a2.shown === 'First draft' && /Credit card points value/.test(a2.rail) && /v1/.test(a2.rail), 'shown on the right and in the list');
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
  const a4 = await page.evaluate(() => ({ text: document.querySelector('#plNoteView .pl-ntext').textContent,
    banner: (document.querySelector('.pl-oldver') || {}).textContent || '' }));
  check(a4.text === 'First draft' && /Showing v1/.test(a4.banner), 'clicking v1 shows the older text with a banner', JSON.stringify(a4));
  await page.click('.pl-nrestore'); await page.waitForTimeout(200);
  const a5 = await page.evaluate(() => { const n = state.plan.notes[0]; return { v: n.versions.length, text: plNoteText(n),
    v2: n.versions[1].text, banner: !!document.querySelector('.pl-oldver') } });
  check(a5.v === 3 && a5.text === 'First draft' && a5.v2.startsWith('Amex'), 'restore brings v1 back as a new v3; v2 is kept', JSON.stringify(a5));
  check(!a5.banner, 'and the view is back on the latest');

  await page.click('.pl-nedbtn'); await page.waitForTimeout(150);
  await page.fill('.pl-n-from', '2026-12-01'); await page.fill('.pl-n-to', '2026-11-27');
  await page.click('.pl-nsave'); await page.waitForTimeout(200);
  const a6 = await page.evaluate(() => { const n = state.plan.notes[0]; return { from: n.from, to: n.to, v: n.versions.length,
    rail: document.querySelector('#plRail .pl-ri[data-kind="note"]').textContent } });
  check(a6.from === '2026-11-27' && a6.to === '2026-12-01', 'From/To saved, swapped when entered backwards', JSON.stringify(a6));
  check(a6.v === 3 && /SPEND/.test(a6.rail), 'dates alone add no version; the list tags it SPEND');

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
    document.querySelector('.pl-n-text').value === '<script>window.__p=1</script>' && !window.__p), 'and come back exactly in the edit form');
  await page.click('.pl-ncancel');

  check(errs.length === 0, 'no page errors', JSON.stringify(errs));
  await ctx.close(); await browser.close(); srv.close();
  console.log(`\nLibrary: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
