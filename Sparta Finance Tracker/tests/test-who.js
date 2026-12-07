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

  /* ── 3. the forms ─────────────────────────────────────────────────────── */
  section('3. Who on Add a position and on Add money / Withdraw; ABI | POO cash columns');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1100 }); await p.waitForTimeout(300);
    const heads = await p.evaluate(() => [...document.querySelectorAll('#cashCard .cashhead span')].map(e => e.textContent).join('|'));
    check(heads === '|ABI|POO', '3: Available balance is headed ABI | POO', heads);
    const row1 = await p.evaluate(() => ['fSym', 'fAcct', 'fWho'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().top)));
    check(new Set(row1).size === 1, '3: Symbol, Account and Who share the first line', JSON.stringify(row1));
    // POO adds money, withdraws some
    await p.selectOption('#cashAcct', 'TFSA'); await p.selectOption('#cashWho', 'POO');
    await p.fill('#cashAmt', '1000'); await p.click('#addCash'); await p.waitForTimeout(150);
    await p.selectOption('#cashWho', 'POO'); await p.fill('#cashAmt', '250'); await p.click('#rmCash'); await p.waitForTimeout(150);
    const c = await p.evaluate(() => [document.getElementById('cashTP').textContent, document.getElementById('cashT').textContent, state.cashPoo.TFSA * 1.37]);
    check(c[0] === 'C$750.00' && Math.abs(c[2] - 750) < 1e-6, "3: POO's Add money and Withdraw move POO's cash, shown in POO's column", JSON.stringify(c));
    check(c[1] === 'C$3,425.69', "3: ...and ABI's is untouched", c[1]);
    // withdrawing more than POO has is refused, even though ABI has plenty
    await p.selectOption('#cashWho', 'POO'); await p.fill('#cashAmt', '2000'); await p.click('#rmCash'); await p.waitForTimeout(150);
    check(await p.evaluate(() => document.getElementById('cashTP').textContent) === 'C$750.00', "3: POO cannot withdraw from ABI's money");
    // POO buys from POO's cash; a buy by ABI of the same symbol stays a separate position
    await p.fill('#fSym', 'VFV'); await p.selectOption('#fAcct', 'TFSA'); await p.selectOption('#fWho', 'POO');
    await p.fill('#fQty', '2'); await p.fill('#fPrice', '150'); await p.click('#addHolding'); await p.waitForTimeout(250);
    const b = await p.evaluate(() => ({ poo: state.holdings.filter(h => h.sym === 'VFV' && h.who === 'POO').map(h => h.qty),
      abi: state.holdings.filter(h => h.sym === 'VFV' && h.who === 'ABI').map(h => h.qty), cash: document.getElementById('cashTP').textContent }));
    check(b.poo.join() === '2' && b.abi.join() === '25', "3: POO's buy is POO's own position, ABI's VFV untouched", JSON.stringify(b));
    check(b.cash === 'C$450.00', "3: ...paid from POO's cash", b.cash);
    check(O.errs.length === 0, '3: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 4. POO's tiles and the Who filter ────────────────────────────────── */
  section("4. POO's column shows POO's money; the Who filter scopes the total and holdings, not the chart");
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1100 }); await p.waitForTimeout(300);
    await p.evaluate(() => { state.cashPoo.TFSA = 1200 / state.fx;
      state.holdings.push({ id: 'pp', sym: 'XEQT', acct: 'TFSA', who: 'POO', qty: 100, avg: 30, ccy: 'CAD', nat: true, price: 31, manual: true }); render() });
    const t = await p.evaluate(() => ['pooVal', 'pooTVal', 'pooTCash', 'pooFVal'].map(id => document.getElementById(id).textContent));
    check(t.join('|') === 'C$4,300.00|C$4,300.00|Cash C$1,200.00|C$0.00', "4: POO's tiles show POO's positions and cash", t.join(' | '));
    check(await p.evaluate(() => !document.querySelector('#statRow .ph')), '4: no greyed placeholders left');
    const vis = await p.evaluate(() => !!document.getElementById('dWhoSeg').offsetParent);
    check(vis, '4: the Who filter shows on the Dashboard');
    const hero = () => p.evaluate(() => [document.getElementById('heroLabel').textContent, document.getElementById('heroValue').textContent,
      [...document.querySelectorAll('#holdingsCard tbody tr .sym')].map(e => e.textContent.trim().split(/\s/)[0]).join(','),
      state.history.length ? state.history[state.history.length - 1].v.ALL : null]);
    const all = await hero();
    await p.click('#dWhoSeg [data-who="POO"]'); await p.waitForTimeout(200);
    const poo = await hero();
    check(/· POO$/.test(poo[0]) && poo[1] === 'C$4,300.00' && /^XEQT/.test(poo[2]) && !poo[2].includes(','), '4: POO picked -- the total and holdings are POO\'s alone', JSON.stringify(poo));
    await p.click('#dWhoSeg [data-who="ABI"]'); await p.waitForTimeout(200);
    const abi = await hero();
    check(!/XEQT/.test(abi[2]) && abi[2].split(',').length === 4, '4: ABI picked -- ABI\'s holdings only', abi[2]);
    await p.evaluate(() => snapshot(true));
    const h = await p.evaluate(() => { const v = state.history[state.history.length - 1].v; return Math.abs(v.ALL - (marketVal(state.holdings) + cashAll())) < 1e-6 });
    check(h, '4: the history chart stays the household whatever the filter says');
    await p.click('#dWhoSeg [data-who="ALL"]'); await p.waitForTimeout(200);
    check((await hero())[1] === all[1], '4: All brings back the household total', all[1]);
    await p.evaluate(() => applyView('yearly'));
    check(!(await p.evaluate(() => !!document.getElementById('dWhoSeg').offsetParent)), '4: ...and it is not shown on other tabs');
    check(O.errs.length === 0, '4: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 5. the holdings list and the import ─────────────────────────────── */
  section('5. A / P marks, one row when both hold it, Sell and Remove ask whose, import per person');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    let dialogs = 0; p.on('dialog', d => { dialogs++; d.accept() });
    await p.setViewportSize({ width: 1440, height: 1100 }); await p.waitForTimeout(300);
    await p.evaluate(() => { state.holdings.push({ id: 'pv', sym: 'VFV', acct: 'TFSA', who: 'POO', qty: 5, avg: 140, ccy: 'CAD', nat: true, price: 148.9, manual: true }); render() });
    const rows = await p.evaluate(() => [...document.querySelectorAll('#hbody tr')].map(tr => ({
      sym: tr.querySelector('.sym').childNodes[1].textContent.trim(), marks: [...tr.querySelectorAll('.ap b')].map(b => b.textContent).join(''),
      sub: tr.querySelector('.sym small').textContent, qty: tr.children[1].textContent.trim(), ids: tr.querySelector('.rm.sell').dataset.id })));
    const vfv = rows.filter(r => /VFV/.test(r.sym));
    check(vfv.length === 1 && vfv[0].marks === 'AP' && vfv[0].qty === '30', '5: VFV held by both is ONE row, marked A P, shares added', JSON.stringify(vfv));
    check(rows.filter(r => r.marks === 'A').length === 3, '5: positions only ABI holds carry a blue A', JSON.stringify(rows.map(r => r.marks)));
    check(rows.every(r => !/\b(CAD|USD)\b/.test(r.sub)), '5: no CAD / USD on the sub-line (the C$ / $ on the figures says it)', rows.map(r => r.sub).join(' | '));
    const css = await p.evaluate(() => { const a = document.querySelector('.ap b.a'), b = document.querySelector('.ap b.p');
      return [getComputedStyle(a).color, getComputedStyle(b).color] });
    check(css[0] === 'rgb(125, 211, 252)' && css[1] === 'rgb(216, 180, 254)', '5: A is blue, P is purple', JSON.stringify(css));
    // Sell on the shared row asks whose
    await p.click('#hbody tr:has(.ap b.p) .rm.sell'); await p.waitForTimeout(150);
    const pick = await p.evaluate(() => [document.getElementById('whoPickModal').classList.contains('open'),
      [...document.querySelectorAll('#wpBtns button')].map(b => b.textContent).join(' / ')]);
    check(pick[0] && /ABI/.test(pick[1]) && /POO/.test(pick[1]), '5: Sell on a shared row asks whose shares', pick[1]);
    const ink = await p.evaluate(() => [...document.querySelectorAll('#wpBtns button > span')].map(e => e.className).join(','));
    check(ink === 'who-abi,who-poo' || ink === 'who-poo,who-abi', '5: ...with ABI and POO in their colours', ink);
    await p.click('#wpBtns [data-wp="pv"]'); await p.waitForTimeout(150);
    const sell = await p.evaluate(() => [document.getElementById('sellModal').classList.contains('open'), sellId]);
    check(sell[0] && sell[1] === 'pv', "5: ...picking POO opens the sale for POO's shares", JSON.stringify(sell));
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    // Remove on the shared row asks whose, then removes only that one
    await p.click('#hbody tr:has(.ap b.p) .rm:not(.sell)'); await p.waitForTimeout(150);
    await p.keyboard.press('Escape'); await p.waitForTimeout(100);
    check(await p.evaluate(() => !document.getElementById('whoPickModal').classList.contains('open') && state.holdings.some(h => h.id === 'pv')),
      '5: Escape cancels the picker and changes nothing');
    await p.click('#hbody tr:has(.ap b.p) .rm:not(.sell)'); await p.waitForTimeout(150);
    await p.click('#wpBtns [data-wp="pv"]'); await p.waitForTimeout(200);
    const rm = await p.evaluate(() => state.holdings.filter(h => h.sym === 'VFV').map(h => h.who + ':' + h.qty).join(','));
    check(rm === 'ABI:25', "5: Remove picks POO's -- ABI's VFV is untouched", rm);
    // import: Who beside Select account; a POO import touches only POO's positions
    const line = await p.evaluate(() => [document.getElementById('impAcct'), document.getElementById('impWho')].map(e => Math.round(e.getBoundingClientRect().top)));
    check(line[0] === line[1], '5: Select account and Who share one line in Import', JSON.stringify(line));
    const imp = await p.evaluate(() => {
      document.getElementById('impWho').value = 'POO'; document.getElementById('impAcct').value = 'TFSA';
      document.getElementById('impPrune').checked = true;
      handleCSV('Symbol,Quantity,Average Cost\nXEQT,12,30\n');
      applyImport();
      return { poo: state.holdings.filter(h => h.who === 'POO').map(h => h.sym + ':' + h.acct + ':' + h.qty).join(','),
        abi: state.holdings.filter(h => h.who === 'ABI').length };
    });
    check(imp.poo === 'XEQT:TFSA:12' && imp.abi === 4, "5: a POO import adds POO's position and prunes nothing of ABI's", JSON.stringify(imp));
    check(O.errs.length === 0, '5: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 6. Available balance on a narrow phone ─────────────────────────── */
  section('6. phone: ABI and POO cash stay apart and nothing runs into anything');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    for (const w of [390, 360]) {
      await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(250);
      const r = await p.evaluate(() => { state.cashPoo.TFSA = 1200 / state.fx; render();
        const ink = id => { const g = document.createRange(); g.selectNodeContents(document.getElementById(id)); return g.getBoundingClientRect() };
        const rows = [...document.querySelectorAll('#cashCard .cashrow')].filter(e => e.offsetParent);
        const lab = rows.map(r => r.firstElementChild.getBoundingClientRect().right), fig = rows.map(r => r.children[1].getBoundingClientRect().left);
        const g2 = document.createRange(); g2.selectNodeContents(rows[0].children[1]);
        return { gap: Math.round(ink('cashTP').left - ink('cashT').right),
          clear: rows.every((r, i) => { const t = r.querySelector('.acct-tag').getBoundingClientRect(); return t.right <= g2.getBoundingClientRect().left || i > 0 }),
          heights: new Set(rows.map(r => Math.round(r.getBoundingClientRect().height))).size,
          over: document.getElementById('cashCard').scrollWidth - document.getElementById('cashCard').clientWidth,
          ph: document.getElementById('cashAmt').placeholder } });
      check(r.gap >= 14 && r.clear && r.heights === 1 && r.over <= 0 && r.ph === '500',
        `6: ${w}px -- figures ${r.gap}px apart, labels clear of them, rows one height, no overflow`, JSON.stringify(r));
    }
    check(O.errs.length === 0, '6: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 7. the Total foot says how much Other it holds ──────────────────── */
  section('7. Total tiles: "incl. Other" when that person has Other money');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    const r = await p.evaluate(() => { render();
      const a = document.getElementById('totFoot').textContent, b = document.getElementById('pooCash').textContent;
      const want = fmt(marketVal(heldBy('ABI', 'Other')) + state.cash.Other);
      state.cashPoo.Other = 100 / state.fx; render();
      return { a, b, want, b2: document.getElementById('pooCash').textContent } });
    check(r.a === 'incl. Other ' + r.want, "7: ABI's Total foot says how much Other it includes", JSON.stringify(r));
    check(r.b === 'All accounts' && r.b2 === 'incl. Other C$100.00', "7: POO's says All accounts until POO has Other money", JSON.stringify([r.b, r.b2]));
    await O.ctx.close();
  }

  /* ── 8. phone tables: pinned first column and an edge fade ────────────── */
  section('8. phone: Holdings and yearly totals keep their first column; a fade says there is more');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 390, height: 900 }); await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(500);
    const st = sel => p.evaluate(sel => { const w = document.querySelector(sel).closest('.tscroll');
      const c = document.querySelector(sel + ' tbody td:first-child').getBoundingClientRect();
      return { more: w.classList.contains('more'), x: Math.round(c.left), w: Math.round(w.getBoundingClientRect().left), can: w.scrollWidth > w.clientWidth } }, sel);
    const a = await st('#htable');
    await p.evaluate(() => { const w = document.getElementById('htable').closest('.tscroll'); w.scrollLeft = w.scrollWidth; w.dispatchEvent(new Event('scroll')) });
    await p.waitForTimeout(150);
    const b = await st('#htable');
    check(a.can && a.more && !b.more, '8: Holdings fades at the right edge until scrolled to the end', JSON.stringify([a, b]));
    check(Math.abs(b.x - b.w) <= 1, '8: ...and its Symbol column stays at the left edge while the figures scroll', JSON.stringify(b));
    await p.evaluate(() => { applyView('contrib'); render() }); await p.waitForTimeout(150);
    const c = await p.evaluate(() => { const td = document.querySelector('#ytable tbody td:first-child'); return td ? getComputedStyle(td).position : null });
    check(c === 'sticky', '8: the yearly totals table pins its Year column too', String(c));
    await p.evaluate(() => applyView('dash')); await p.waitForTimeout(150);
    const rows = await p.evaluate(() => [...document.querySelectorAll('#hbody tr')].map(tr => Math.round(tr.getBoundingClientRect().height)));
    const man = await p.evaluate(() => getComputedStyle(document.querySelector('#hbody .man')).display);
    check(new Set(rows).size === 1 && man === 'none', '8: phone -- every holdings row one height; the arrow stays with its %, "manual" hidden', JSON.stringify([rows, man]));
    await p.setViewportSize({ width: 1440, height: 900 }); await p.evaluate(() => applyView('dash')); await p.waitForTimeout(200);
    const d = await p.evaluate(() => getComputedStyle(document.querySelector('#htable tbody td:first-child')).position);
    check(d !== 'sticky', '8: desktop is unchanged (nothing pinned)', d);
    check(await p.evaluate(() => getComputedStyle(document.querySelector('#hbody .man')).display !== 'none'), '8: desktop still says "manual"');
    check(O.errs.length === 0, '8: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 9. a phone's month charts open where the data is ─────────────────── */
  section('9. phone: the Yearly chart opens on the latest month with entries');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 390, height: 900 }); await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(400);
    await p.click('#viewSeg button[data-view="yearly"]'); await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const months = (state.yf.txns || []).filter(t => t.tab !== 'me' && String(t.date).slice(0, 4) === String(state.yfYear))
        .map(t => parseInt(t.date.slice(5, 7), 10) - 1);
      const last = Math.min(Math.max(...months), state.yfYear === new Date().getFullYear() ? new Date().getMonth() : 11);
      const sc = document.getElementById('yfChart').parentElement, v = sc.getBoundingClientRect();
      const bars = [...document.querySelectorAll('#yfChart .yfb')].filter(b => +b.dataset.m === last).map(b => b.getBoundingClientRect());
      return { last, can: sc.scrollWidth > sc.clientWidth, seen: bars.length > 0 && bars.every(b => b.left >= v.left - 1 && b.right <= v.right + 1) };
    });
    check(r.can && r.seen, '9: the latest month with entries is in view when the chart opens', JSON.stringify(r));
    check(O.errs.length === 0, '9: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 10. Monthly: the Add expense button comes after its fields ──────── */
  section('10. Monthly: Add expense sits after every field it submits');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    for (const w of [1440, 390]) {
      await p.setViewportSize({ width: w, height: 1200 }); await p.evaluate(() => applyView('monthly')); await p.waitForTimeout(300);
      const r = await p.evaluate(() => { const b = id => document.getElementById(id).getBoundingClientRect();
        const btn = b('meSave'); return { btn: Math.round(btn.top), last: Math.max(...['meAmt', 'meDesc', 'meAllot', 'meWho', 'meCat'].map(id => Math.round(b(id).top))) } });
      check(r.btn >= r.last, `10: ${w}px -- the button is not above any field`, JSON.stringify(r));
    }
    await O.ctx.close();
  }

  /* ── 11. phone: Contributions' controls are one size ───────────────────── */
  section("11. phone: Contributions' boxes and drop-downs share one height and a 16px font");
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 390, height: 1100 }); await p.evaluate(() => applyView('contrib')); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const ids = ['depAmtT', 'depWhoT', 'depYrT', 'limT', 'depAmtF', 'depWhoF', 'depYrF', 'limF'];
      return { h: [...new Set(ids.map(id => Math.round(document.getElementById(id).getBoundingClientRect().height)))],
        f: [...new Set(ids.map(id => getComputedStyle(document.getElementById(id)).fontSize))] } });
    check(r.h.length === 1 && r.f.join() === '16px', '11: one height, 16px everywhere (no iOS zoom on tap)', JSON.stringify(r));
    await O.ctx.close();
  }

  /* ── 12. Monthly import: the two fields share a bottom line ──────────── */
  section('12. phone: Monthly import fields line up');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    for (const w of [390, 360]) {
      await p.setViewportSize({ width: w, height: 1100 }); await p.evaluate(() => applyView('monthly')); await p.waitForTimeout(300);
      const r = await p.evaluate(() => { const a = document.getElementById('meImpAllot'), b = document.getElementById('meImpSrc');
        a.closest('details') && (a.closest('details').open = true);
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return { shown: !!(a.offsetParent && b.offsetParent), bottom: [Math.round(ra.bottom), Math.round(rb.bottom)], h: [Math.round(ra.height), Math.round(rb.height)],
          label: document.querySelector('label[for="meImpSrc"]').textContent } });
      check(r.shown && r.bottom[0] === r.bottom[1] && r.h[0] === r.h[1] && /^Source/.test(r.label),
        `12: ${w}px -- "Allot all to" and "Source (optional)" share a bottom line and a height`, JSON.stringify(r));
    }
    await O.ctx.close();
  }

  /* ── 13. one main-button look everywhere ─────────────────────────────── */
  section("13. Monthly's and Plan's main buttons match the app's main button");
  {
    const O = await open(browser, url); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1100 }); await p.waitForTimeout(300);
    const ref = await p.evaluate(() => { const c = getComputedStyle(document.getElementById('addCash')); return [c.backgroundImage, c.color] });
    await p.evaluate(() => applyView('monthly')); await p.waitForTimeout(200);
    const me = await p.evaluate(() => ['meSave', 'meApply'].map(id => { const c = getComputedStyle(document.getElementById(id)); return [c.backgroundImage, c.color] }));
    await p.evaluate(() => applyView('plan')); await p.waitForTimeout(200); await p.click('#plNewSeg'); await p.waitForTimeout(250);
    const pl = await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.pl-addbtn')); return [c.backgroundImage, c.color] });
    /* (7 Dec) Plan is the glass pilot: its main button is a teal glass pill on purpose.
       Monthly still has to match the app's main button; Plan's has to be the glass one. */
    check(/rgba\(94, 234, 212, 0\.34\)/.test(pl[0]), '13: Plan\'s Add to plan is the teal glass pill (glass pilot)', pl[0]);
    check(me.every(x => x[0] === ref[0] && x[1] === ref[1]), '13: Add expense and Add to expenses use the shared main-button look',
      JSON.stringify({ ref, me, pl }).slice(0, 300));
    check(O.errs.length === 0, '13: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 14. Monthly's panels sit like every other tab's ─────────────────── */
  section("14. Monthly: panels 20px apart, with the app's soft glass edge");
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1300 }); await p.evaluate(() => applyView('monthly')); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const ps = [...document.querySelectorAll('#monthlyView>.skeu-panel')].filter(e => e.offsetParent);
      const b = ps.map(e => e.getBoundingClientRect());
      return { gaps: [...new Set(b.slice(1).map((x, i) => Math.round(x.top - b[i].bottom)))], shadow: getComputedStyle(ps[0]).boxShadow } });
    check(r.gaps.join() === '20' && !/0\.5\)/.test(r.shadow), '14: every gap is 20px and the bright .50 rim is gone', JSON.stringify(r).slice(0, 200));
    await O.ctx.close();
  }

  /* ── 15. Available balance names each account once ──────────────────── */
  section('15. Available balance: "Cash" + the account tag, tags in one column');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(250);
    const r = await p.evaluate(() => { const rows = [...document.querySelectorAll('#cashCard .cashrow')].filter(e => e.offsetParent);
      return { words: [...new Set(rows.map(r => r.querySelector('.cl').textContent))], x: [...new Set(rows.map(r => Math.round(r.querySelector('.acct-tag').getBoundingClientRect().left)))] } });
    check(r.words.join() === 'Cash' && r.x.length === 1, '15: each row says "Cash" once, and the tags line up', JSON.stringify(r));
    await O.ctx.close();
  }

  /* ── 16. no native spinner in dialog number boxes ────────────────────── */
  section('16. the Sell box has no light native spinner');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    const r = await p.evaluate(() => { sellHolding(state.holdings[0].id); const c = getComputedStyle(document.getElementById('sellQty'));
      const sp = getComputedStyle(document.getElementById('sellQty'), '::-webkit-inner-spin-button'); closeSell();
      return [c.appearance, sp.webkitAppearance || sp.appearance] });
    check(r[0] === 'textfield', '16: the quantity box is a plain text field (no spinner)', JSON.stringify(r));
    await O.ctx.close();
  }

  /* ── 17. Archives empty state in a panel ─────────────────────────────── */
  section('17. Archives: the empty message sits in a panel');
  {
    const O = await open(browser, url); const p = O.page;
    const r = await p.evaluate(() => { applyView('archive'); state.archives = []; renderArchives();
      const e = document.querySelector('#arcList .arc-empty'); return e ? [e.classList.contains('panel'), /No years archived yet/.test(e.textContent)] : null });
    check(r && r[0] && r[1], '17: "No years archived yet" is inside a panel', JSON.stringify(r));
    await O.ctx.close();
  }

  /* ── 18. Monthly matrix heading: no stray dark block on desktop ─────── */
  section('18. Monthly: the CATEGORY heading carries no dark block where the table fits');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    const bg = async w => { await p.setViewportSize({ width: w, height: 900 }); await p.evaluate(() => applyView('monthly')); await p.waitForTimeout(200);
      return p.evaluate(() => { const th = document.querySelector('.me-matrix th'); return th ? getComputedStyle(th).backgroundImage : null }) };
    const d = await bg(1440), m = await bg(390);
    check(d === 'none' && /gradient/.test(m || ''), '18: plain on desktop, filled on a phone (where it scrolls)', JSON.stringify([d, (m || '').slice(0, 30)]));
    await O.ctx.close();
  }

  /* ── 19. Settings tab-order arrows are real tap targets ──────────────── */
  section('19. Settings: the tab-order arrows are at least 24px across');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.click('#settingsBtn'); await p.waitForTimeout(250);
    const r = await p.evaluate(() => [...document.querySelectorAll('.taborder-row .mv')].map(b => { const x = b.getBoundingClientRect(); return [Math.round(x.width), Math.round(x.height)] }));
    check(r.length > 0 && r.every(([w, h]) => w >= 24 && h >= 24), '19: every arrow is a 24px target', JSON.stringify(r.slice(0, 4)));
    await O.ctx.close();
  }

  /* ── 20. Import's quote-link label fits one line on a phone ─────────── */
  section('20. phone: the Quote link label is one line, its explanation kept as a tooltip');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 360, height: 900 }); await p.waitForTimeout(250);
    const r = await p.evaluate(() => { const l = document.querySelector('label[for="quoteUrl"]');
      return { t: l.textContent, h: Math.round(l.getBoundingClientRect().height), tip: document.getElementById('quoteUrl').title } });
    check(r.t === 'Quote link' && r.h < 20 && /ticker/.test(r.tip), '20: one short line, explanation in the tooltip', JSON.stringify(r));
    await O.ctx.close();
  }

  /* ── 21. Monthly's empty messages are in view on a phone ──────────────── */
  section("21. phone: Monthly's empty chart and table messages are in view");
  {
    const O = await open(browser, url); const p = O.page;
    for (const w of [390, 360]) {
      await p.setViewportSize({ width: w, height: 900 }); await p.evaluate(() => applyView('monthly')); await p.waitForTimeout(300);
      const r = await p.evaluate(() => { const vw = innerWidth;
        const t = [...document.querySelectorAll('#meChart text')].find(e => /No data/.test(e.textContent)), tb = t && t.getBoundingClientRect();
        const m = document.getElementById('meMatrixEmpty'), mb = m.getBoundingClientRect();
        return { chart: !!tb && tb.left >= 0 && tb.right <= vw, matrix: m.offsetParent !== null && mb.left >= 0 && mb.right <= vw && /No expenses/.test(m.textContent),
          table: getComputedStyle(document.getElementById('meMatrix')).display } });
      check(r.chart && r.matrix && r.table === 'none', `21: ${w}px -- both "nothing yet" messages sit fully on screen`, JSON.stringify(r));
    }
    await O.ctx.close();
  }

  /* ── 22. phone sizing: header filter, 16px fields, button heights, dates ── */
  section('22. phone: filters fit at 360, every field is 16px, buttons match fields, dates on one line');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 360, height: 900 });
    await p.evaluate(() => { state.acctOn.RRSP = true; acctApply(); applyView('dash') }); await p.waitForTimeout(250);
    const seg = await p.evaluate(() => { const s = document.getElementById('acctSeg'); return [s.scrollWidth, s.clientWidth] });
    check(seg[0] <= seg[1] + 1, '22: 360px -- all five account options fit the header filter', JSON.stringify(seg));
    const small = [];
    for (const v of ['dash', 'contrib', 'yearly', 'monthly', 'plan']) {
      await p.evaluate(v => applyView(v), v); await p.waitForTimeout(200);
      if (v === 'plan') { await p.click('#plNewSeg').catch(() => {}); await p.waitForTimeout(200); }
      small.push(...await p.evaluate(v => [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]),select,textarea')]
        .filter(e => e.offsetParent && !e.closest('#pinGate,.drawer')).filter(e => parseFloat(getComputedStyle(e).fontSize) < 16)
        .map(e => v + ':' + (e.id || e.className || e.tagName)), v));
    }
    check(small.length === 0, '22: every field on every tab is 16px (no iOS zoom on tap)', JSON.stringify(small.slice(0, 8)));
    await p.evaluate(() => applyView('dash')); await p.waitForTimeout(200);
    const h = await p.evaluate(() => ['addCash', 'addHolding'].map(id => Math.round(document.getElementById(id).getBoundingClientRect().height)));
    check(h.every(x => x >= 42), '22: Add money and Add to portfolio stand as tall as the fields', JSON.stringify(h));
    await p.evaluate(() => applyView('yearly')); await p.waitForTimeout(250);
    const d = await p.evaluate(() => [...document.querySelectorAll('#yfTxBody tr td:first-child')].filter(td => td.offsetParent)
      .map(td => { const r = document.createRange(); r.selectNodeContents(td); return r.getClientRects().length }));
    check(d.length > 0 && d.every(n => n === 1), '22: every transaction date is on one line', JSON.stringify(d.slice(0, 6)));
    await O.ctx.close();
  }

  /* ── 23. phone charts keep their $ scale in view ─────────────────────── */
  section('23. phone: a scrolling chart keeps its $ scale on screen');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 390, height: 900 }); await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(400);
    for (const [v, id] of [['contrib', 'cChart'], ['yearly', 'yfChart']]) {
      await p.click(`#viewSeg button[data-view="${v}"]`); await p.waitForTimeout(500);
      const r = await p.evaluate(id => { const sc = document.getElementById(id).parentElement; sc.scrollLeft = sc.scrollWidth; sc.dispatchEvent(new Event('scroll'));
        const pin = document.querySelector('.yaxis-pin[data-for="' + id + '"]'); if (!pin) return null;
        const pr = pin.getBoundingClientRect(), sr = sc.getBoundingClientRect();
        return { labels: [...pin.children].map(s => s.textContent), inside: pr.left >= sr.left - 1 && pr.left < sr.left + 10, outside: !sc.contains(pin) } }, id);
      check(r && r.labels.length >= 2 && r.labels.every(t => /\$/.test(t)) && r.inside && r.outside,
        `23: ${v} -- its $ labels stay over the left edge, scrolled to the end`, JSON.stringify(r));
    }
    await p.setViewportSize({ width: 1440, height: 900 }); await p.evaluate(() => { applyView('contrib'); chartAxisPinAll() }); await p.waitForTimeout(250);
    check(await p.evaluate(() => !document.querySelector('.yaxis-pin[data-for="cChart"]')), '23: desktop draws no copy (nothing scrolls)');
    check(O.errs.length === 0, '23: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 24. Archives key, empty panel, FHSA-off focus ring ─────────────── */
  section('24. Archives bars have a key; its empty panel is a real panel; the FHSA dialog focus ring is round-safe');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1000 });
    const r = await p.evaluate(() => { applyView('archive'); state.archives = []; const d = arcDummyRec(2019); d.id = 'k';
      state.archives.push(d); normalizeArchives(); arcOpen.add('k'); renderArchives();
      const key = [...document.querySelectorAll('.ay[data-id="k"] .arc-key > span')].map(s => [s.textContent, getComputedStyle(s.querySelector('i')).backgroundColor]);
      state.archives = []; renderArchives(); const e = getComputedStyle(document.querySelector('.arc-empty'));
      return { key, radius: e.borderTopLeftRadius, blur: e.backdropFilter } });
    check(r.key.length === 2 && r.key[0][0] === 'Income' && r.key[1][0] === 'Spent' && r.key[0][1] !== r.key[1][1],
      '24: Month by month has an Income / Spent key in the two bar colours', JSON.stringify(r.key));
    check(r.radius === '22px' && /blur/.test(r.blur), '24: the empty state is a standard glass panel', JSON.stringify(r));
    await p.click('#settingsBtn'); await p.waitForTimeout(200); await p.click('#swFHSA'); await p.waitForTimeout(250);
    const f = await p.evaluate(() => { const i = document.getElementById('foRRSP'); i.focus();
      return [getComputedStyle(i).outlineStyle, getComputedStyle(i.closest('.fo-opt')).outlineStyle] });
    await p.keyboard.press('Escape');
    check(f[0] === 'none', '24: the round radio draws no square focus box', JSON.stringify(f));
    await O.ctx.close();
  }

  /* ── 25. phone: Plan header two lines; Monthly tiles two by two ─────── */
  section('25. phone: Plan segment header is two lines; Monthly tiles sit two by two');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    for (const w of [390, 360]) {
      await p.setViewportSize({ width: w, height: 900 }); await p.evaluate(() => applyView('plan')); await p.waitForTimeout(200);
      if (!(await p.$('.pl-seghead'))) { await p.click('#plNewSeg'); await p.waitForTimeout(250); }
      const r = await p.evaluate(() => { const h = document.querySelector('.pl-seghead'), c = k => h.querySelector(k).getBoundingClientRect();
        const lines = new Set(['.pl-segname', '.pl-startwrap', '.pl-segdel'].map(k => Math.round(c(k).top / 20))).size;
        return { lines, delOnStartLine: Math.abs(c('.pl-segdel').top - c('.pl-startwrap').top) < 20, none: (document.querySelector('.pl-none') || {}).textContent } });
      check(r.delOnStartLine && !/on the right/.test(r.none || ''), `25: ${w}px -- name, then Start + summary + bin on one line; no "on the right"`, JSON.stringify(r));
      await p.evaluate(() => applyView('monthly')); await p.waitForTimeout(200);
      const m = await p.evaluate(() => new Set([...document.querySelectorAll('.me-cards > section')].map(e => Math.round(e.getBoundingClientRect().top))).size);
      check(m === 2, `25: ${w}px -- Monthly's four tiles sit in two rows`, String(m));
    }
    await O.ctx.close();
  }

  await browser.close(); srv.close();
  console.log(`\nWHO: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
