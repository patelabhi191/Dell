/* RRSP and the account switches (owner, 2026-12-01).

   RRSP is a fourth account beside TFSA, FHSA and Other, for ABI and POO, off
   until the owner opens one. FHSA is on until they buy a home. Each can be
   switched in Settings; a switched-off account goes from every Dashboard
   surface. The Contributions tab keeps its own RRSP log with no link to
   Dashboard cash, the same as TFSA and FHSA. */
const { serve, launch, open, SEED } = require('./lib');
const { APP } = require('./paths');

let pass = 0, fail = 0;
const check = (ok, label, extra = '') => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
};
const section = t => console.log(`\n── ${t} ──`);

(async () => {
  const srv = await serve(APP);
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await launch();

  /* ── 1. the data underneath ───────────────────────────────────────────── */
  section('1. RRSP cash, the switches, the history chart and sync');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    const r = await p.evaluate(() => {
      const out = {};
      out.cashKeys = Object.keys(state.cash).sort().join(',');
      out.defaults = JSON.stringify(state.acctOn);
      out.body = [document.body.classList.contains('rrsp-off'), document.body.classList.contains('fhsa-off')];
      out.bad = JSON.stringify(cash3({ RRSP: 'x', TFSA: '5' }));
      // RRSP cash counts in All accounts
      const before = cashAll(); state.cash.RRSP = 250; out.allDelta = cashAll() - before;
      state.filter = 'RRSP'; out.scope = cashInScope(); state.filter = 'ALL';
      // the history point carries RRSP, and an old four-slot point still decodes
      snapshot(true); const last = state.history[state.history.length - 1];
      out.snapRRSP = last.v.RRSP;
      out.enc = JSON.stringify(encPoint(last.v)).split(',').length;
      out.old = JSON.stringify(histPts([{ t: 1, v: decPoint([10, 4, 3, 3]) }])[0].v);
      out.round = decPoint(encPoint({ ALL: 9, TFSA: 1, FHSA: 2, Other: 3, RRSP: 3 })).RRSP;
      // sync carries the switches, and a pulled payload applies them
      out.payload = JSON.stringify(corePayload().acctOn);
      applyPayload(Object.assign(corePayload(), { acctOn: { FHSA: false, RRSP: true } }));
      out.pulled = JSON.stringify(state.acctOn);
      out.pulledBody = [document.body.classList.contains('rrsp-off'), document.body.classList.contains('fhsa-off')];
      out.stored = localStorage.getItem(nsKey('sparta.dash.acctOn'));
      return out;
    });
    check(r.cashKeys === 'FHSA,Other,RRSP,TFSA', '1: cash has an RRSP bucket', r.cashKeys);
    check(r.defaults === '{"FHSA":true,"RRSP":false}', '1: FHSA starts on, RRSP starts off', r.defaults);
    check(r.body[0] === true && r.body[1] === false, '1: <body> says RRSP is off, FHSA on', JSON.stringify(r.body));
    check(r.bad === '{"TFSA":5,"FHSA":0,"RRSP":0,"Other":0}', '1: a bad RRSP figure is coerced to 0', r.bad);
    check(Math.abs(r.allDelta - 250) < 1e-9, '1: RRSP cash counts in All accounts', String(r.allDelta));
    check(r.scope === 250, '1: the RRSP filter sees RRSP cash', String(r.scope));
    check(typeof r.snapRRSP === 'number' && r.snapRRSP >= 250, '1: a history point records RRSP', String(r.snapRRSP));
    check(r.enc === 5, '1: the cloud point carries RRSP as a fifth slot', String(r.enc));
    check(!/RRSP/.test(r.old), '1: an old four-slot point decodes with no RRSP figure, not a zero', r.old);
    check(r.round === 3, '1: RRSP survives a cloud round trip', String(r.round));
    check(r.payload === '{"FHSA":true,"RRSP":false}', '1: sync sends the switches', r.payload);
    check(r.pulled === '{"FHSA":false,"RRSP":true}' && r.pulledBody[0] === false && r.pulledBody[1] === true,
      '1: a pulled payload applies them', r.pulled + ' ' + JSON.stringify(r.pulledBody));
    check(r.stored === '{"FHSA":false,"RRSP":true}', '1: and they are saved on this device', String(r.stored));
    check(O.errs.length === 0, '1: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 2. the Dashboard panels ─────────────────────────────────────────── */
  section('2. RRSP in Available balance, the drop-downs and the filter; FHSA hides with its switch');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(300);
    const vis = sel => p.evaluate(s => { const e = document.querySelector(s); return !!(e && e.offsetParent) }, sel);
    const opts = id => p.evaluate(i => [...document.getElementById(i).options].filter(o => !o.disabled && !o.hidden).map(o => o.value).join(','), id);
    const order = await p.evaluate(() => [...document.getElementById('addCard').parentElement.children].map(e => e.id).filter(Boolean).slice(0, 3).join(','));
    check(order === 'statRow,addCard,cashCard', '2: Add a position sits above Available balance', order);
    // RRSP off (the default)
    check(!(await vis('#cashR')), '2: RRSP off -- no RRSP cash row');
    check((await opts('cashAcct')) === 'TFSA,FHSA,Other' && (await opts('fAcct')) === 'TFSA,FHSA,Other',
      '2: RRSP off -- not offered in the Account drop-downs', await opts('cashAcct'));
    check(!(await vis('#acctSeg [data-acct="RRSP"]')), '2: RRSP off -- not in the account filter');
    // RRSP on
    await p.evaluate(() => { state.acctOn.RRSP = true; acctApply(); render() });
    check(await vis('#cashR'), '2: RRSP on -- its cash row shows');
    const rows = await p.evaluate(() => [...document.querySelectorAll('#cashCard .cashrow')].filter(e => e.offsetParent)
      .map(e => e.querySelector('.acct-tag').textContent.toUpperCase()).join(','));
    check(rows === 'TFSA,FHSA,RRSP,OTHER', '2: ...between FHSA and Other', rows);
    check((await opts('cashAcct')) === 'TFSA,FHSA,RRSP,Other' && (await opts('fAcct')) === 'TFSA,FHSA,RRSP,Other'
      && (await opts('impAcct')) === 'TFSA,FHSA,RRSP,Other', '2: ...and in all three Account drop-downs', await opts('fAcct'));
    // add and withdraw RRSP money
    await p.selectOption('#cashAcct', 'RRSP'); await p.fill('#cashAmt', '500'); await p.click('#addCash');
    await p.waitForTimeout(150);
    await p.selectOption('#cashAcct', 'RRSP'); await p.fill('#cashAmt', '120'); await p.click('#rmCash');
    await p.waitForTimeout(150);
    const rc = await p.evaluate(() => [state.cash.RRSP, document.getElementById('cashR').textContent]);
    /* cash is kept in USD and shown in CAD at the seed's 1.37 */
    check(rc[1] === 'C$380.00' && Math.abs(rc[0] * 1.37 - 380) < 1e-6, '2: Add money and Withdraw work on RRSP', JSON.stringify(rc));
    // buy into RRSP
    await p.evaluate(() => { state.cash.RRSP = 10000; render() });
    await p.fill('#fSym', 'XEQT'); await p.selectOption('#fAcct', 'RRSP'); await p.fill('#fQty', '10'); await p.fill('#fPrice', '30');
    await p.click('#addHolding'); await p.waitForTimeout(300);
    const h = await p.evaluate(() => { const x = state.holdings.find(h => h.sym === 'XEQT'); return x ? [x.acct, state.cash.RRSP] : null });
    check(h && h[0] === 'RRSP' && h[1] < 10000, '2: a position can be bought into RRSP from RRSP cash', JSON.stringify(h));
    // the filter
    await p.click('#acctSeg [data-acct="RRSP"]'); await p.waitForTimeout(200);
    const f = await p.evaluate(() => [state.filter, document.getElementById('heroLabel').textContent,
      document.querySelector('#acctSeg [data-acct="RRSP"]').className]);
    check(f[0] === 'RRSP' && /RRSP/.test(f[1]) && /active rrsp/.test(f[2]), '2: the RRSP filter selects and paints orange', JSON.stringify(f));
    // the import maps an RRSP account only while RRSP is on
    const m = await p.evaluate(() => { const on = mapAccount('RRSP Self-directed', 'TFSA');
      state.acctOn.RRSP = false; acctApply(); const off = mapAccount('RRSP Self-directed', 'TFSA'); return [on, off, state.filter] });
    check(m[0] === 'RRSP' && m[1] === 'Other', '2: an imported RRSP row lands in RRSP when on, Other when off', JSON.stringify(m));
    check(m[2] === 'ALL', '2: switching RRSP off with its filter selected falls back to All', m[2]);
    // FHSA off
    await p.evaluate(() => { state.acctOn.FHSA = false; acctApply(); render() });
    check(!(await vis('#cashF')) && !(await vis('#acctSeg [data-acct="FHSA"]')) && (await opts('fAcct')) === 'TFSA,Other',
      '2: FHSA off -- its row, filter button and options go', await opts('fAcct'));
    check(O.errs.length === 0, '2: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 3. the switches in Settings ─────────────────────────────────────── */
  section('3. Show FHSA / Show RRSP, Base RRSP, and what turning one off does');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(300);
    let dialogs = [], accept = true;
    p.on('dialog', d => { dialogs.push(d.message()); accept ? d.accept() : d.dismiss() });
    await p.click('#settingsBtn'); await p.waitForTimeout(250);
    const sw = await p.evaluate(() => [document.getElementById('swFHSA').checked, document.getElementById('swRRSP').checked]);
    check(sw[0] === true && sw[1] === false, '3: the boxes start as FHSA ticked, RRSP not', JSON.stringify(sw));
    const row = () => p.evaluate(() => { const v = [...document.querySelectorAll('.basegrid > *')].filter(e => e.offsetParent);
      return { n: v.length, tops: Math.max(...v.map(e => e.getBoundingClientRect().top)) - Math.min(...v.map(e => e.getBoundingClientRect().top)) } });
    let r = await row();
    check(r.n === 4, '3: RRSP off -- two amount/button pairs', JSON.stringify(r));
    await p.check('#swRRSP'); await p.waitForTimeout(250);
    r = await row();
    check(r.n === 6 && r.tops < 4, '3: RRSP on -- three pairs, all on one row', JSON.stringify(r));
    check(await p.evaluate(() => state.acctOn.RRSP === true && !document.body.classList.contains('rrsp-off')),
      '3: ticking Show RRSP turns RRSP on');
    // Base RRSP
    await p.fill('#baseR', '1000'); await p.click('#setBaseR'); await p.waitForTimeout(200);
    check(await p.evaluate(() => document.getElementById('cashR').textContent) === 'C$1,000.00', '3: Base RRSP sets the RRSP balance');
    // RRSP off: cancel keeps everything
    await p.evaluate(() => { state.holdings.push({ id: 'rr1', sym: 'XEQT', acct: 'RRSP', qty: 5, avg: 30, ccy: 'CAD', nat: true, price: 31, manual: true });
      state.contribs.push({ id: 'rc1', t: Date.now(), y: new Date().getFullYear(), acct: 'RRSP', amt: 500, cad: true, who: 'ABI' }); render() });
    accept = false; dialogs = [];
    await p.click('#swRRSP'); await p.waitForTimeout(250);   // click, not uncheck: Cancel re-ticks it
    const kept = await p.evaluate(() => [state.acctOn.RRSP, document.getElementById('swRRSP').checked, state.holdings.some(h => h.id === 'rr1')]);
    check(dialogs.length === 1 && /1 RRSP position/.test(dialogs[0]) && /1 RRSP deposit/.test(dialogs[0]) && /\$1,000\.00/.test(dialogs[0]),
      '3: unticking RRSP asks first, naming the cash, positions and deposits', dialogs.join(' | ').replace(/\n/g, ' '));
    check(kept.every(Boolean), '3: ...and Cancel changes nothing, the box re-ticks', JSON.stringify(kept));
    // RRSP off: confirm
    accept = true;
    await p.uncheck('#swRRSP'); await p.waitForTimeout(250);
    const gone = await p.evaluate(() => [state.acctOn.RRSP, state.cash.RRSP, state.holdings.some(h => h.acct === 'RRSP'),
      state.contribs.some(c => c.acct === 'RRSP'), document.body.classList.contains('rrsp-off')]);
    check(gone[0] === false && gone[1] === 0 && !gone[2] && !gone[3] && gone[4],
      '3: confirmed -- RRSP cash $0, its positions and deposits removed, RRSP hidden', JSON.stringify(gone));
    // FHSA off, Cancel
    const fh0 = await p.evaluate(() => [state.cash.FHSA, state.holdings.filter(h => h.acct === 'FHSA').length]);
    await p.uncheck('#swFHSA'); await p.waitForTimeout(200);
    const dlg = await p.evaluate(() => [document.getElementById('fhsaOffModal').classList.contains('open'),
      document.getElementById('foRRSP').checked, document.getElementById('foSub').textContent]);
    check(dlg[0] && dlg[1] && /1 position/.test(dlg[2]), '3: unticking FHSA opens the where-should-it-go dialog, RRSP picked', JSON.stringify(dlg));
    await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    const esc = await p.evaluate(() => [document.getElementById('fhsaOffModal').classList.contains('open'), state.acctOn.FHSA, document.getElementById('swFHSA').checked]);
    check(!esc[0] && esc[1] && esc[2], '3: Escape cancels -- FHSA stays on, box re-ticked', JSON.stringify(esc));
    // FHSA -> RRSP (RRSP is off now, so this turns it on)
    await p.uncheck('#swFHSA'); await p.waitForTimeout(150);
    await p.click('#foConfirm'); await p.waitForTimeout(250);
    const mv = await p.evaluate(() => [state.acctOn.FHSA, state.acctOn.RRSP, state.cash.FHSA, state.cash.RRSP,
      state.holdings.filter(h => h.acct === 'FHSA').length, state.holdings.filter(h => h.acct === 'RRSP').length,
      state.contribs.some(c => c.acct === 'FHSA'), document.getElementById('swRRSP').checked]);
    check(mv[0] === false && mv[1] === true && mv[2] === 0 && Math.abs(mv[3] - fh0[0]) < 1e-9 && mv[4] === 0 && mv[5] === fh0[1],
      '3: Move to RRSP -- cash and positions land in RRSP, and RRSP is switched on', JSON.stringify(mv));
    check(mv[6] === true, '3: ...and past FHSA deposits are kept');
    check(mv[7] === true, '3: ...and the RRSP box shows ticked');
    // FHSA -> TFSA, merging a same-symbol position
    await p.evaluate(() => { state.acctOn.FHSA = true; state.cash.FHSA = 100;
      state.holdings.push({ id: 'f1', sym: 'AAPL', acct: 'FHSA', qty: 10, avg: 200, ccy: 'USD', nat: true, price: 212.4, manual: true });
      acctApply(); acctSwitchSync(); render() });
    const t0 = await p.evaluate(() => { const a = state.holdings.find(h => h.acct === 'TFSA' && h.sym === 'AAPL'); return [a.qty, a.avg, state.cash.TFSA] });
    await p.uncheck('#swFHSA'); await p.waitForTimeout(150);
    await p.check('#foTFSA'); await p.click('#foConfirm'); await p.waitForTimeout(250);
    const t1 = await p.evaluate(() => { const a = state.holdings.filter(h => h.acct === 'TFSA' && h.sym === 'AAPL'); return [a.length, a[0].qty, a[0].avg, state.cash.TFSA] });
    const wantAvg = (t0[0] * t0[1] + 10 * 200) / (t0[0] + 10);
    check(t1[0] === 1 && t1[1] === t0[0] + 10 && Math.abs(t1[2] - wantAvg) < 1e-9 && Math.abs(t1[3] - t0[2] - 100) < 1e-9,
      '3: Move to TFSA -- a same-symbol position merges at the weighted average, cash adds', JSON.stringify([t0, t1, wantAvg]));
    // FHSA -> Gone
    await p.evaluate(() => { state.acctOn.FHSA = true; state.cash.FHSA = 50;
      state.holdings.push({ id: 'f2', sym: 'ZZZ', acct: 'FHSA', qty: 1, avg: 1, ccy: 'CAD', nat: true, price: 1, manual: true });
      acctApply(); acctSwitchSync(); render() });
    const before = await p.evaluate(() => [state.cash.TFSA, state.cash.RRSP]);
    await p.uncheck('#swFHSA'); await p.waitForTimeout(150);
    await p.check('#foGone'); await p.click('#foConfirm'); await p.waitForTimeout(250);
    const g2 = await p.evaluate(() => [state.cash.FHSA, state.holdings.some(h => h.id === 'f2'), state.cash.TFSA, state.cash.RRSP,
      document.body.classList.contains('fhsa-off'), !!document.querySelector('#fhsaVal').offsetParent]);
    check(g2[0] === 0 && !g2[1] && g2[2] === before[0] && g2[3] === before[1] && g2[4] && !g2[5],
      '3: Gone -- FHSA cash $0, positions removed, nothing moved elsewhere, FHSA hidden', JSON.stringify(g2));
    // ticking FHSA back on
    await p.check('#swFHSA'); await p.waitForTimeout(200);
    check(await p.evaluate(() => state.acctOn.FHSA && !!document.querySelector('#fhsaVal').offsetParent), '3: ticking FHSA again brings it back');
    check(O.errs.length === 0, '3: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  await browser.close(); srv.close();
  console.log(`\nACCOUNTS: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
