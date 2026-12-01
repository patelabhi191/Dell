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

  await browser.close(); srv.close();
  console.log(`\nACCOUNTS: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
