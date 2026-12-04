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

  check(errs.length === 0, 'no page errors', JSON.stringify(errs));
  await ctx.close(); await browser.close(); srv.close();
  console.log(`\nLibrary: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
