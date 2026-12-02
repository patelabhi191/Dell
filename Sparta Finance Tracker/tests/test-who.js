/* Whose money: ABI or POO (owner, 2026-12-02).

   Positions and sales carry who:'ABI'|'POO'; ABI's cash stays in state.cash
   and POO's sits in state.cashPoo. Everything that existed before is ABI's.
   The portfolio history and the big total are the household -- both people. */
const { serve, launch, open, SEED } = require('./lib');
const { APP } = require('./paths');

let pass = 0, fail = 0;
const check = (ok, label, extra = '') => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
};
const section = t => console.log(`\n── ${t} ──`);
const near = (a, b) => Math.abs(a - b) < 1e-6;

(async () => {
  const srv = await serve(APP);
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await launch();

  /* ── 1. the data ───────────────────────────────────────────────────────── */
  section('1. owners on positions and sales, POO cash, household totals, sync');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    p.on('dialog', d => d.accept());
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const near = (a, b) => Math.abs(a - b) < 1e-6;
      const out = {};
      out.allAbi = state.holdings.every(h => h.who === 'ABI');
      out.pooCash = JSON.stringify(state.cashPoo);
      // household vs per person
      state.cashPoo.TFSA = 100; state.cashPoo.Other = 50;
      out.all = cashAll(); out.abi = cashAll('ABI'); out.poo = cashAll('POO');
      out.acct = cashAcct('TFSA') - state.cash.TFSA;
      state.filter = 'TFSA'; out.scope = cashInScope() - state.cash.TFSA; state.filter = 'ALL';
      // a POO position: in the household total, not in ABI's tiles
      state.holdings.push({ id: 'p1', sym: 'XEQT', acct: 'TFSA', who: 'POO', qty: 10, avg: 30, ccy: 'CAD', nat: true, price: 30, manual: true });
      render();
      out.abiTile = document.getElementById('tfsaVal').textContent;
      out.abiWant = fmt(marketVal(heldBy('ABI', 'TFSA')) + state.cash.TFSA);
      out.abiTot = document.getElementById('totVal').textContent === fmt(marketVal(heldBy('ABI')) + cashAll('ABI'));
      snapshot(true); const v = state.history[state.history.length - 1].v;
      out.hist = near(v.ALL, marketVal(state.holdings) + cashAll()) && near(v.TFSA, marketVal(state.holdings.filter(h => h.acct === 'TFSA')) + cashAcct('TFSA'));
      // a POO sale credits POO's cash and records POO; undoing it puts it back
      const t0 = state.cashPoo.TFSA, a0 = state.cash.TFSA;
      sellHolding('p1'); document.getElementById('sellQty').value = '4'; document.getElementById('sellPrice').value = '40'; confirmSell();
      const rec = state.sells[state.sells.length - 1];
      out.sale = [rec.who, near(state.cashPoo.TFSA - t0, natToBase(160, 'CAD')), state.cash.TFSA === a0, state.holdings.find(h => h.id === 'p1').qty];
      deleteSell(rec.id);
      out.undo = [near(state.cashPoo.TFSA, t0), state.holdings.find(h => h.sym === 'XEQT' && h.who === 'POO').qty];
      // sync
      out.payload = JSON.stringify(corePayload().cashPoo);
      const keep = JSON.stringify(state.cashPoo);
      const pl = corePayload(); delete pl.cashPoo; applyPayload(pl);
      out.kept = JSON.stringify(state.cashPoo) === keep;
      applyPayload(Object.assign(corePayload(), { cashPoo: { TFSA: 7 } }));
      out.pulled = state.cashPoo.TFSA;
      out.stored = JSON.parse(localStorage.getItem(nsKey('sparta.dash.cashPoo')) || 'null');
      return out;
    });
    check(r.allAbi, '1: every existing position is ABI\'s');
    check(r.pooCash === '{"TFSA":0,"FHSA":0,"RRSP":0,"Other":0}', '1: POO starts with $0 in every account', r.pooCash);
    check(near(r.all, r.abi + r.poo) && near(r.poo, 150), '1: household cash = ABI + POO', JSON.stringify([r.all, r.abi, r.poo]));
    check(near(r.acct, 100) && near(r.scope, 100), '1: an account\'s cash and the account filter count both people', JSON.stringify([r.acct, r.scope]));
    check(r.abiTile === r.abiWant && r.abiTot, "1: ABI's tiles leave out POO's positions and cash", r.abiTile + ' / ' + r.abiWant);
    check(r.hist, '1: the history chart records the household, both people');
    check(r.sale[0] === 'POO' && r.sale[1] && r.sale[2] && r.sale[3] === 6, "1: selling POO's shares pays POO's cash and records POO", JSON.stringify(r.sale));
    check(r.undo[0] && r.undo[1] === 10, "1: undoing it takes it back out of POO's cash and returns POO's shares", JSON.stringify(r.undo));
    check(/"TFSA":/.test(r.payload), '1: sync sends POO\'s cash', r.payload);
    check(r.kept, '1: a payload from before POO had cash leaves this device\'s alone');
    check(r.pulled === 7, '1: a payload carrying it applies it', String(r.pulled));
    check(r.stored && r.stored.TFSA === 7, '1: and it is saved on this device', JSON.stringify(r.stored));
    check(O.errs.length === 0, '1: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 2. switching an account off covers both people ───────────────────── */
  section('2. RRSP off and FHSA off handle POO\'s money too');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    p.on('dialog', d => d.accept());
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const near = (a, b) => Math.abs(a - b) < 1e-6;
      state.acctOn.RRSP = true; state.cashPoo.RRSP = 300; state.cash.RRSP = 200; acctApply(); acctSwitchSync(); render();
      rrspTurnOff();
      const rr = [state.cash.RRSP, state.cashPoo.RRSP];
      // FHSA -> TFSA: each person's cash and positions stay theirs
      state.cashPoo.FHSA = 40; const pt = state.cashPoo.TFSA, at = state.cash.TFSA, af = state.cash.FHSA;
      state.holdings.push({ id: 'pf', sym: 'NVDA', acct: 'FHSA', who: 'POO', qty: 1, avg: 900, ccy: 'USD', nat: true, price: 845.25, manual: true });
      document.getElementById('foTFSA').checked = true; fhsaOffConfirm();
      const nv = state.holdings.filter(h => h.sym === 'NVDA');
      return { rr, poo: near(state.cashPoo.TFSA - pt, 40), abi: near(state.cash.TFSA - at, af),
        nv: nv.map(h => h.acct + ':' + h.who + ':' + h.qty).sort().join(',') };
    });
    check(r.rr[0] === 0 && r.rr[1] === 0, "2: RRSP off zeroes both people's RRSP cash", JSON.stringify(r.rr));
    check(r.poo && r.abi, "2: FHSA moved to TFSA -- each person's cash lands in their own TFSA", JSON.stringify(r));
    check(r.nv === 'TFSA:ABI:4,TFSA:POO:1', "2: ...and positions keep their owner, never merging across people", r.nv);
    check(O.errs.length === 0, '2: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  await browser.close(); srv.close();
  console.log(`\nWHO: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
