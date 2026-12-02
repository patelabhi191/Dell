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

  /* ── 4. Contributions and Archives ───────────────────────────────────── */
  section('4. RRSP on Contributions (no link to the Dashboard) and in Archives');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1100 }); await p.waitForTimeout(300);
    await p.evaluate(() => applyView('contrib')); await p.waitForTimeout(250);
    const vis = sel => p.evaluate(s => { const e = document.querySelector(s); return !!(e && e.offsetParent) }, sel);
    check(!(await vis('#cRrspAmt')), '4: RRSP off -- no RRSP card');
    const bars0 = await p.evaluate(() => document.querySelectorAll('#cChart rect.bar[data-acct="RRSP"]').length);
    check(bars0 === 0, '4: ...and no RRSP bars');
    await p.evaluate(() => { state.acctOn.RRSP = true; acctApply(); render() }); await p.waitForTimeout(200);
    check(await vis('#cRrspAmt'), '4: RRSP on -- the RRSP card shows');
    const cards = await p.evaluate(() => { const v = [...document.querySelectorAll('.statrow.cstat > section')].filter(e => e.offsetParent);
      return { n: v.length, rows: new Set(v.map(e => Math.round(e.getBoundingClientRect().top))).size } });
    check(cards.n === 3 && cards.rows === 1, '4: TFSA, FHSA and RRSP cards share one row', JSON.stringify(cards));
    check(/No limit set/.test(await p.evaluate(() => document.getElementById('cRrspRoom').textContent)), '4: RRSP has no default limit -- it says so');
    /* the three cards keep their bars and buttons in line whatever each says */
    const line = await p.evaluate(() => { const t = id => Math.round(document.getElementById(id).getBoundingClientRect().top);
      return [['cTfsaBar', 'cFhsaBar', 'cRrspBar'].map(t), ['depBtnT', 'depBtnF', 'depBtnR'].map(t)] });
    check(new Set(line[0]).size === 1 && new Set(line[1]).size === 1, '4: the three cards\' bars and buttons line up', JSON.stringify(line));
    await p.evaluate(() => { state.contribs.push({ id: 'ov', t: Date.now(), y: state.cYear, acct: 'TFSA', amt: 99999, cad: true, who: 'ABI' }); render() });
    const over = await p.evaluate(() => { const t = id => Math.round(document.getElementById(id).getBoundingClientRect().top);
      return ['cTfsaBar', 'cFhsaBar', 'cRrspBar'].map(t) });
    check(new Set(over).size === 1, '4: ...even when one card carries the long over-limit warning', JSON.stringify(over));
    await p.evaluate(() => { state.contribs = state.contribs.filter(c => c.id !== 'ov'); render() });
    const cash0 = await p.evaluate(() => JSON.stringify(state.cash));
    await p.fill('#limR', '12000'); await p.dispatchEvent('#limR', 'change');
    await p.fill('#depAmtR', '2000'); await p.click('#depBtnR'); await p.waitForTimeout(200);
    await p.selectOption('#depWhoR', 'POO'); await p.fill('#depAmtR', '500'); await p.click('#depBtnR'); await p.waitForTimeout(200);
    const c = await p.evaluate(() => ({ amt: document.getElementById('cRrspAmt').textContent, room: document.getElementById('cRrspRoom').textContent,
      abi: contributedBy('RRSP', state.cYear, 'ABI'), poo: contributedBy('RRSP', state.cYear, 'POO'), cash: JSON.stringify(state.cash),
      bars: document.querySelectorAll('#cChart rect.bar[data-acct="RRSP"]').length,
      log: [...document.querySelectorAll('#cbody .tag-rrsp')].length, sum: document.getElementById('cContribSummary').textContent }));
    check(c.amt === 'C$2,500.00' && /C\$9,500\.00 room left of C\$12,000\.00/.test(c.room), '4: deposits add up against the limit you set', c.amt + ' / ' + c.room);
    check(c.abi === 2000 && c.poo === 500, '4: each deposit is filed under its contributor', JSON.stringify([c.abi, c.poo]));
    check(c.cash === cash0, '4: an RRSP deposit does NOT touch Dashboard cash', c.cash);
    check(c.bars >= 1 && c.log === 2, '4: RRSP bars in the chart and orange tags in the log', JSON.stringify([c.bars, c.log]));
    check(/ABI C\$/.test(c.sum), '4: the summary line counts RRSP', c.sum);
    // FHSA off: its card goes, its deposits stay
    await p.evaluate(() => { state.acctOn.FHSA = false; acctApply(); render() }); await p.waitForTimeout(200);
    const f = await p.evaluate(() => [!!document.getElementById('cFhsaAmt').offsetParent, state.contribs.some(x => x.acct === 'FHSA'),
      document.querySelectorAll('#cChart rect.bar[data-acct="FHSA"]').length]);
    check(!f[0] && f[1] && f[2] >= 1, '4: FHSA off -- its entry card hides, its deposits and bars stay', JSON.stringify(f));
    // Archives
    const a = await p.evaluate(() => { const r = arcSnapshot(state.cYear);
      const d = arcDummyRec(2019); d.id = 'r3'; d.contrib = { abiT: 1, abiF: 2, pooT: 3, pooF: 4, abiR: 500, pooR: 0 };
      const two = arcContribLine({ abiT: 1, abiF: 2, pooT: 3, pooF: 4 });
      return { R: [r.contrib.abiR, r.contrib.pooR], three: arcContribLine(d.contrib), two } });
    check(a.R[0] === 2000 && a.R[1] === 500, '4: a sealed year keeps each person\'s RRSP', JSON.stringify(a.R));
    check(/RRSP/.test(a.three) && !/RRSP/.test(a.two), '4: Archives shows an RRSP column only in a year with RRSP money', a.two.length + '');
    check(O.errs.length === 0, '4: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }
  /* the three-account line fits a phone by dropping RRSP under TFSA */
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 360, height: 800 }); await p.waitForTimeout(250);
    const r = await p.evaluate(() => { applyView('archive'); state.archives = []; const d = arcDummyRec(2019); d.id = 'x';
      d.contrib = { abiT: 7000, abiF: 16000, pooT: 0, pooF: 8000, abiR: 31560, pooR: 0 };
      state.archives.push(d); normalizeArchives(); arcOpen.add('x'); renderArchives();
      const l = document.querySelector('.ay-contrib .l'), x = s => Math.round(l.querySelector(s).getBoundingClientRect().left);
      return { sw: l.scrollWidth, cw: l.clientWidth, kt: x('.kt'), kr: x('.kr') } });
    check(r.sw <= r.cw && r.kt === r.kr, '4: 360px -- three accounts fit, RRSP lined up under TFSA', JSON.stringify(r));
    await O.ctx.close();
  }

  /* ── 5. account labels are a soft rectangle; other tags keep the pill ── */
  section('5. account labels: soft rectangle, scoped to accounts');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1000 }); await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      state.acctOn.RRSP = true; acctApply(); render();
      const rad = e => getComputedStyle(e).borderTopLeftRadius;
      const acct = [...document.querySelectorAll('#statRow .acct-tag, #cashCard .acct-tag')].filter(e => e.offsetParent);
      applyView('contrib'); render();
      const contrib = [...document.querySelectorAll('#contribView .cstat h3 .acct-tag, #cbody .acct-tag.is-acct')].filter(e => e.offsetParent);
      applyView('yearly'); render();
      const who = document.querySelector('#yfTxBody td:nth-child(6) .acct-tag');
      const io = document.querySelector('#yfTxBody td:nth-child(2) .acct-tag');
      return { acct: [...new Set(acct.map(rad))], nAcct: acct.length, contrib: [...new Set(contrib.map(rad))], nContrib: contrib.length,
        who: who && rad(who), io: io && rad(io), log: document.querySelectorAll('#cbody td:nth-child(3) .acct-tag.is-acct').length,
        logAll: document.querySelectorAll('#cbody td:nth-child(3) .acct-tag').length };
    });
    check(r.nAcct === 10 && r.acct.join() === '5px', '5: 6 account tiles + 4 balance rows: every account label has soft 5px corners', JSON.stringify(r));
    check(r.nContrib >= 3 && r.contrib.join() === '5px', '5: ...and on Contributions (card headers and the log)', JSON.stringify(r.contrib));
    check(r.log > 0 && r.log === r.logAll, '5: the deposit log marks every Account cell as an account label', JSON.stringify([r.log, r.logAll]));
    check(r.who && r.who !== '5px' && r.io && r.io !== '5px', '5: ABI/POO and IN/EXP tags keep their pill', JSON.stringify([r.who, r.io]));
    check(O.errs.length === 0, '5: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 6. the yearly totals table and the legend follow the switches ───── */
  section('6. Total contributions by year and the chart legend follow the account switches');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    await p.setViewportSize({ width: 1440, height: 1100 }); await p.waitForTimeout(300);
    const look = () => p.evaluate(() => { applyView('contrib'); render();
      return { head: [...document.querySelectorAll('#yhead th')].map(t => t.textContent).join('|'),
        years: [...document.querySelectorAll('#ybody tr .sym')].map(e => parseInt(e.textContent, 10)),
        lgF: getComputedStyle(document.getElementById('lgF')).display, lgR: getComputedStyle(document.getElementById('lgR')).display } });
    let r = await look();
    check(/FHSA · Abi/.test(r.head) && !/RRSP/.test(r.head) && r.lgR === 'none', '6: default -- TFSA and FHSA columns, no RRSP column or legend', JSON.stringify(r));
    await p.evaluate(() => { state.acctOn.RRSP = true; acctApply();
      state.contribs.push({ id: 'ry', t: Date.UTC(2021, 5, 1), y: 2021, acct: 'RRSP', amt: 3000, cad: true, who: 'POO' }) });
    r = await look();
    check(/RRSP · Abi \(C\$\)\|RRSP · Poo/.test(r.head) && r.lgR === 'flex', '6: RRSP on -- RRSP columns and legend', r.head);
    check(r.years.includes(2021), '6: a year with only RRSP money is listed', JSON.stringify(r.years));
    const cell = await p.evaluate(() => { const tr = [...document.querySelectorAll('#ybody tr')].find(t => /2021/.test(t.textContent));
      return [...tr.children].map(td => td.textContent.trim()) });
    check(cell[6] === 'C$3,000.00', "6: ...with POO's RRSP in POO's column", JSON.stringify(cell));
    // a draft row offers RRSP boxes, and saving writes RRSP deposits
    await p.evaluate(() => { state.yearly.push({ id: 'd1', y: 2015, tfsaAbi: 0, tfsaPoo: 0, fhsaAbi: 0, fhsaPoo: 0 }); render() });
    await p.fill('#ybody tr[data-rid="d1"] [data-f="rrspAbi"]', '1500');
    await p.evaluate(() => saveYearly());
    const saved = await p.evaluate(() => state.contribs.filter(c => c.y === 2015 && c.acct === 'RRSP').map(c => c.who + ':' + c.amt).join(','));
    check(saved === 'ABI:1500', '6: a saved yearly entry can carry RRSP', saved);
    // FHSA off with FHSA history: its columns stay; with none: they go
    await p.evaluate(() => { state.acctOn.FHSA = false; acctApply() });
    r = await look();
    check(/FHSA/.test(r.head), '6: FHSA off but with past deposits -- its columns stay (the history is kept)', r.head);
    await p.evaluate(() => { state.contribs = state.contribs.filter(c => c.acct !== 'FHSA') });
    r = await look();
    check(!/FHSA/.test(r.head) && r.lgF === 'none', '6: FHSA off with no FHSA money -- no FHSA column or legend', JSON.stringify(r));
    check(O.errs.length === 0, '6: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  /* ── 7. the history chart with two points at one moment ───────────────── */
  section('7. two history points in the same millisecond do not break the chart');
  {
    const O = await open(browser, url, SEED); const p = O.page;
    const r = await p.evaluate(() => { const t = Date.now();
      state.history = [{ t, k: String(t), v: { ALL: 100, TFSA: 50 } }, { t, k: t + 'b', v: { ALL: 120, TFSA: 60 } }];
      state.range = '1D'; render();
      return { empty: getComputedStyle(document.getElementById('chartEmpty')).display,
        nan: /NaN/.test(document.getElementById('chart') ? document.getElementById('chart').innerHTML : '') } });
    check(r.empty !== 'none' && !r.nan, '7: shown as "not enough history yet", nothing drawn at NaN', JSON.stringify(r));
    check(O.errs.length === 0, '7: no page errors', O.errs.join(' | '));
    await O.ctx.close();
  }

  await browser.close(); srv.close();
  console.log(`\nACCOUNTS: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
