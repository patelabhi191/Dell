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

  await browser.close(); srv.close();
  console.log(`\nACCOUNTS: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
