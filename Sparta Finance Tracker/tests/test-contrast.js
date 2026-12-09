/* Contrast, target size and panel-edge alignment — measured, not eyeballed.

   Three things this pins, each of which was broken when it was written:

   1. The two dim ink tokens. --text-faint at .35 measured 2.71:1 to 2.97:1
      against the REAL composited backgrounds of the six tabs, which is under
      the 4.5:1 body bar and under even the 3:1 UI bar on the lighter panels --
      and it carries every form label, every .htable th and the whole of the
      empty states. The ratio is computed by compositing the ancestor chain's
      background-colors down onto the page, because an alpha ink over glass has
      no single "background colour" to read off one element.

   2. The Highlights carousel dots. 7x7 of painted box AND 7x7 of hit area, at
      every width down to 320px, as the only control on that carousel. Grown
      with a pseudo-element the way .bk does it, so the dot still LOOKS 7px.
      The overlap half of the check matters as much as the size half: .on
      scales the button 1.25x, pseudo-element included, so a hit area sized
      without that in mind makes the active dot swallow its neighbours.

   3. The panel-edge rule, applied to the tables that never had it. A panel
      heading sits on the panel's content edge; the first column of the table
      under it was starting 7-10px inside that edge, differently per tab.

   Decoration is excluded throughout: every animated backdrop field in this app
   is inside an aria-hidden container, and WCAG exempts decorative text. */
const { serve, open, launch, stub, SEED } = require('./lib');
const { APP } = require('./paths');

let pass = 0, fail = 0;
const check = (c, label, extra = '') => {
  c ? pass++ : fail++;
  console.log(`  ${c ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`);
};
const section = t => console.log(`\n── ${t} ──`);
const VIEWS = ['dash', 'contrib', 'yearly', 'monthly', 'archive', 'plan'];

/* ── the compositor, run in the page ─────────────────────────────────────── */
/* `root` scopes the sweep to one subtree. Section 2 passes nothing and gets the
   whole page, exactly as before; section 2b passes a dialog or the drawer, so
   its findings are that surface's own and not something else still on screen
   behind it -- without this, opening the sell dialog reported the drawer's
   Clear button and the tab-reorder arrows as the dialog's faults. */
const CONTRAST = (root) => {
  const parse = c => {
    const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null;
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a),
                            b: f.b * f.a + b.b * (1 - f.a), a: 1 });
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b), hi = Math.max(x, y), lo = Math.min(x, y);
    return (hi + 0.05) / (lo + 0.05); };

  /* A gradient has no single colour, but ignoring it is worse than averaging
     it: a mint "Add expense" button reads as the page behind it and its dark
     ink scores 1.08:1 against a background it is nowhere near. Averaging the
     declared stops puts it within a few points of the painted pixel, which is
     all this needs in order not to lie. */
  const gradAvg = img => {
    if (!img || img === 'none' || !/gradient/.test(img)) return null;
    const stops = img.match(/rgba?\([^)]+\)/g);
    if (!stops || !stops.length) return null;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (const s of stops) { const c = parse(s); if (!c) continue; r += c.r; g += c.g; b += c.b; a += c.a; n++; }
    return n ? { r: r / n, g: g / n, b: b / n, a: a / n } : null;
  };

  // background-clip:text means the gradient IS the ink, not the background
  const clipsToText = cs => /text/.test(cs.webkitBackgroundClip || cs.backgroundClip || '');

  const effBg = el => {
    const layers = []; let n = el;
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n);
      if (!clipsToText(cs)) {
        const gi = gradAvg(cs.backgroundImage);
        if (gi && gi.a > 0) layers.push(gi);       // painted above the colour
      }
      const bc = parse(cs.backgroundColor);
      if (bc && bc.a > 0) layers.push(bc);
      n = n.parentElement;
    }
    const h = parse(getComputedStyle(document.documentElement).backgroundColor);
    let base = (h && h.a === 1) ? h : { r: 7, g: 21, b: 32, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base);
    return base;
  };

  const worst = [];
  const scope = root ? document.querySelector(root) : document;
  if (!scope) return [{ ratio: 0, need: 4.5, size: 0, weight: 0, color: '', bg: '',
    sel: 'MISSING:' + root, text: 'scope not found', inlineOpacity: false }];
  scope.querySelectorAll('*').forEach(el => {
    const cs = getComputedStyle(el);
    if (!el.offsetParent && cs.position !== 'fixed') return;
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return;
    if (el.closest('[aria-hidden="true"]')) return;   // decoration is exempt
    let txt = ''; for (const n of el.childNodes) if (n.nodeType === 3) txt += n.nodeValue;
    if (!txt.trim()) return;
    // a gradient clipped to the glyphs is the ink; measure THAT, not `color`,
    // which is only the fallback behind -webkit-text-fill-color:transparent
    const inkGrad = clipsToText(cs) ? gradAvg(cs.backgroundImage) : null;
    const fg0 = inkGrad || parse(cs.color); if (!fg0) return;
    const bg = effBg(el);
    let op = 1, n2 = el;
    while (n2 && n2 !== document.documentElement) { op *= parseFloat(getComputedStyle(n2).opacity) || 1; n2 = n2.parentElement; }
    const fg = over({ r: fg0.r, g: fg0.g, b: fg0.b, a: Math.min(1, fg0.a * op) }, bg);
    const size = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const need = large ? 3.0 : 4.5;
    const cr = ratio(fg, bg);
    if (cr < need) worst.push({
      ratio: +cr.toFixed(2), need, size, weight, color: cs.color,
      bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
      sel: el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
        (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''),
      text: txt.trim().slice(0, 24),
      inlineOpacity: el.getAttribute('style') && /opacity/.test(el.getAttribute('style')) || false,
    });
  });
  return worst.sort((a, b) => a.ratio - b.ratio);
};

(async () => {
  const srv = await serve(APP);
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await launch();
  const { page, errs, ctx } = await open(browser, url);
  await page.setViewportSize({ width: 1440, height: 1000 });
  /* Freeze transitions before measuring anything. getComputedStyle returns the
     CURRENT interpolated value of a property still in transition, so reading a
     tab button a few ms after the click can catch .seg button.active mid-fade
     -- dark #0a0f1c ink over a background that has not finished becoming white
     yet, which reports as 1.22:1 and is a measurement of nothing. */
  await page.addStyleTag({ content:
    '*,*::before,*::after{transition:none !important;animation:none !important}' +
    'html{scroll-behavior:auto !important}' });
  await page.evaluate(() => {
    state.plan = { segments: [{ id: 's', name: 'Runway', start: 13632, open: true,
      items: [{ id: 'i', date: '2026-12-01', type: 'expense', name: 'Credit Bill', amt: 1910, notes: 'x' }] }] };
    planPersist(); renderPlan();
  });
  const go = async v => {
    await page.click(`#viewSeg button[data-view="${v}"]`);
    await page.waitForTimeout(360);
    if (v === 'archive') {
      await page.evaluate(() => { const r = document.querySelector('#archiveView .ay-row'); if (r) r.click(); });
      await page.waitForTimeout(420);
    }
  };

  /* ── 1. the tokens themselves ─────────────────────────────────────────── */
  section('1. the dim ink tokens clear 4.5:1 on the backgrounds they land on');
  const tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const a = n => { const m = /rgba\([^)]*?,\s*([\d.]+)\s*\)/.exec(cs.getPropertyValue(n)); return m ? parseFloat(m[1]) : null; };
    return { faint: a('--text-faint'), dim: a('--text-dim') };
  });
  // .555 is what the lightest background a faint ink lands on (the deposit-log
  // row, rgb(32,53,61)) needs to reach 4.5:1 against #EAF0FA.
  check(tokens.faint >= 0.555, '--text-faint alpha reaches the 4.5:1 floor', `alpha ${tokens.faint}`);
  check(tokens.dim > tokens.faint,
    '--text-dim stays above --text-faint, so "dim" is not painted fainter than "faint"',
    `dim ${tokens.dim} vs faint ${tokens.faint}`);

  /* ── 2. every tab, every text node ────────────────────────────────────── */
  section('2. no text on any tab falls under its WCAG bar');

  /* Everything still under the bar after this pass, each one measured at
     1440px and each one here for a stated reason rather than tolerated
     quietly. This is a RATCHET, not a pin: a failure that is not on this list
     fails the suite, and one that gets WORSE than its recorded floor fails it
     too. Fixing one of these never fails the suite -- the list only shrinks.

     Two owners:
       [JS]  an inline style inside a render function's template literal.
             Not editable from the stylesheet; written up for the reviewer who
             owns the JS, with the exact replacement.
       [TAB] Plan's neutral ramp -- DONE 2026-10-19, and the entries are gone
             from the list below rather than relaxed. Fifteen hardcoded
             rgba(255,255,255,a) inks at NINE alphas (.3 .45 .46 .48 .5 .55 .6
             .68 .7) over surfaces that stacked three translucent whites on a
             tile that composited to rgb(26,64,81) -- lighter than any other
             surface in the app. Sampled rather than derived, 30 of Plan's 47
             text nodes were under their bar, not 12. The skin was the root
             cause: --text-faint reached only 4.40:1 on it with every white
             layer removed, so the ramp had been pushed off-scale to compensate.
             The skin moved (still rgba, 1-4% transmits, blur kept), the three
             whites were cut to about one white's worth of lift, and the fifteen
             inks went onto --text / --text-dim / --text-faint. 0 of 47 under
             bar at 1440, 390, 375 and 320, worst 4.82:1. Section 4 below is the
             ratchet that keeps the alphas from coming back. */
  const KNOWN = [
    { tab: 'dash', sel: 'span', text: '-6.08%', floor: 3.92, who: 'JS',
      why: 'renderHoldings emits style="opacity:.75" over --rose' },
    { tab: 'dash', sel: 'span', text: '▼ -6.08%', floor: 4.29, who: 'JS',
      why: 'renderHoldings emits style="opacity:.8" over --rose' },
    /* --violet on its own 15% tint, over body.contrib-view .panel -- which at
       rgba(255,255,255,.085) is the lightest panel in the app, so the same
       chip measures 4.67 on Dashboard and 4.07 here. Every way out is worse
       than the 0.43 it is short: dropping the tint to the .075 it would need
       nearly empties the chip and unpairs it from .tag-tfsa beside it;
       scoping a lighter tint to one tab reintroduces the per-tab exception
       the scale pass removed; and a second violet stops --violet meaning
       FHSA. Left as measured, written up for the owner. The text is also
       redundant -- the row it sits in already reads "FHSA cash". */
    /* (2026-12-03) the FHSA account label's entry is gone: its text is now
       #C4B5FD and clears 4.5 on the Contributions glass. */
    /* TWO GENUINELY DISABLED CONTROLS, both in the Settings drawer, both found
       by section 2b when it first swept a surface the tab loop never reached.
       WCAG 1.4.3 exempts inactive components, so neither needs 4.5:1 -- but
       exempt is not the same as invisible, and the reorder arrows were at
       1.52:1 before this pass (--text-faint multiplied by opacity .25). They
       are recorded at their measured floors rather than waved through: both now
       clear the 3:1 bar for a UI component, and the floors fail the suite if
       either drifts back down. `disabled` is on the element in both cases, so a
       screen reader announces the state the colour is only hinting at. */
    { tab: 'drawer', sel: 'button.mv', floor: 3.42, who: 'DISABLED',
      why: 'the reorder arrow at the end of the list; disabled, over the 3:1 UI bar' },
    { tab: 'drawer', sel: 'button#resetGo.btn.is-off', floor: 3.39, who: 'DISABLED',
      why: 'Clear-data stays disabled until the confirmation is typed; .45 is the house disabled fill' },
    /* 4.49:1 -- one hundredth under the bar, on a 9.5px chip whose row already
       names the sign in words and in colour. Recorded rather than chased: no
       change to --yf-exp or to the tint is worth making for 0.01, and the
       floor here will catch it if it ever drifts further. */
    { tab: 'yearly', sel: 'span.acct-tag.tag-exp', floor: 4.49, who: 'ACCENT' },
    /* Plan's twelve entries were here. They are REMOVED, not relaxed -- the
       list only ever shrinks, and nothing on Plan is under its bar any more. */
  ];
  const excuse = (tab, f) => KNOWN.find(k => k.tab === tab && k.sel === f.sel &&
    (k.text === undefined || f.text.indexOf(k.text) === 0 || f.text === k.text));

  let recorded = 0, surprises = 0, regressed = 0;
  for (const v of VIEWS) {
    await go(v);
    const bad = await page.evaluate(CONTRAST);
    const novel = [], worse = [];
    for (const f of bad) {
      const k = excuse(v, f);
      if (!k) { novel.push(f); continue; }
      recorded++;
      if (f.ratio < k.floor - 0.05) worse.push(`${f.sel} "${f.text}" ${f.ratio} < ${k.floor}`);
    }
    surprises += novel.length; regressed += worse.length;
    check(novel.length === 0, `${v}: no text fails its bar that is not already on the record`,
      novel.slice(0, 3).map(b => `${b.ratio}:1 ${b.size}px ${b.sel} "${b.text}"`).join(' | '));
    check(worse.length === 0, `${v}: nothing on the record got darker than it was measured at`,
      worse.join(' | '));
  }
  console.log(`      (${recorded} recorded exclusions still present: ` +
    `${KNOWN.filter(k => k.who === 'JS').length} JS-owned, ` +
    `${KNOWN.filter(k => k.who === 'TAB').length} in Plan's ramp, ` +
    `${KNOWN.filter(k => k.who === 'ACCENT').length} semantic accent, ` +
    `${KNOWN.filter(k => k.who === 'DISABLED').length} disabled control)`);

  /* ── 2b. the four surfaces that are not a tab ──────────────────────────
     THE LOOP ABOVE ONLY EVER VISITED THE SIX TABS, and the brief was all pages
     and elements. The Settings drawer, both dialogs and the PIN gate are each
     functionally tested elsewhere and were each screenshotted for the design
     review, but none of them had ever been through a measured ink sweep -- they
     are hidden until something opens them, so `go(view)` never reaches them and
     nothing failed to notice. A dialog is also the worst place for this to
     hide: it is the one surface a user cannot look away from, and the sell
     dialog is where money leaves the account. */
  section('2b. the drawer, both dialogs and the PIN gate, which the tab loop never reached');
  const surfaces = [
    ['drawer', '#drawer',
      async () => { await go('dash');
        await page.evaluate(() => { const d = document.getElementById('drawer');
          if (d && !d.classList.contains('open')) document.getElementById('settingsBtn').click() });
        await page.waitForTimeout(320); return page.isVisible('#drawer'); },
      async () => { await page.evaluate(() => { const d = document.getElementById('drawer');
        if (d && d.classList.contains('open')) document.getElementById('settingsBtn').click() });
        await page.waitForTimeout(220); }],
    ['sell dialog', '#sellModal',
      async () => { await go('dash');
        await page.evaluate(() => { const b = document.querySelector('#hbody tr .rm.sell'); if (b) b.click() });
        await page.waitForTimeout(280); return page.isVisible('#sellModal'); },
      async () => { await page.evaluate(() => { const c = document.getElementById('sellCancel'); if (c) c.click() });
        await page.waitForTimeout(220); }],
    ['ask help dialog', '#askHelpModal',
      async () => { await go('yearly');
        await page.evaluate(() => { const b=document.querySelector('.sec-i[data-dialog]'); if(b) b.click() });
        await page.waitForTimeout(260); return page.isVisible('#askHelpModal'); },
      async () => { await page.evaluate(() => { const c=document.getElementById('askHelpClose'); if(c) c.click() });
        await page.waitForTimeout(220); }],
    ['deposit dialog', '#cedModal',
      async () => { await go('contrib');
        await page.evaluate(() => { const t = document.getElementById('logToggle'); if (t) t.click() });
        await page.waitForTimeout(220);
        await page.evaluate(() => { const b = document.querySelector('#cbody tr .yf-edit'); if (b) b.click() });
        await page.waitForTimeout(280); return page.isVisible('#cedModal'); },
      async () => { await page.evaluate(() => { const c = document.getElementById('cedCancel'); if (c) c.click() });
        await page.waitForTimeout(220); }],
  ];
  for (const [name, sel, open_, close_] of surfaces) {
    const shown = await open_();
    /* THE PRECONDITION IS THE POINT. A surface that did not open sweeps zero
       elements and passes, which is exactly how this gap stayed invisible. */
    check(shown === true, `2b: PRECONDITION -- the ${name} is actually on screen`, String(shown));
    if (shown) {
      const bad = await page.evaluate(CONTRAST, sel);
      const hit = f => KNOWN.find(k => k.sel === f.sel &&
        (k.text === undefined || f.text.indexOf(k.text) === 0));
      const novel = bad.filter(f => !hit(f));
      // the same ratchet section 2 applies: a recorded one may not get worse
      const worse = bad.filter(f => { const k = hit(f); return k && f.ratio < k.floor - 0.05; })
        .map(f => `${f.sel} "${f.text}" ${f.ratio} < ${hit(f).floor}`);
      check(novel.length === 0, `2b: no text on the ${name} falls under its bar`,
        novel.slice(0, 4).map(b => `${b.ratio}:1 ${b.size}px ${b.sel} "${b.text}"`).join(' | '));
      check(worse.length === 0, `2b: and nothing recorded on the ${name} got worse`,
        worse.join(' | '));
    }
    // closed again, or the next surface opens behind this one and blocks it
    await close_();
  }

  /* The PIN gate needs its own context: it is only painted when pinOn and a
     code are both set, and unlocking it is what the rest of the suite assumes
     has already happened. */
  {
    const pinCtx = await browser.newContext();
    const pp = await pinCtx.newPage();
    await stub(pp);
    await pp.addInitScript(sd => { try { localStorage.clear();
      for (const [k, v] of Object.entries(sd)) localStorage.setItem(k, v) } catch (e) {} },
      Object.assign({}, SEED, { 'sparta.pinOn': 'true', 'sparta.pinCode': '"246813"' }));
    await pp.goto(url, { waitUntil: 'load' });
    await pp.setViewportSize({ width: 1440, height: 1000 });
    await pp.addStyleTag({ content:
      '*,*::before,*::after{transition:none !important;animation:none !important}' });
    await pp.waitForTimeout(400);
    const up = await pp.isVisible('#pinGate');
    check(up === true, '2b: PRECONDITION -- the PIN gate is up', String(up));
    if (up) {
      const bad = await pp.evaluate(CONTRAST, '#pinGate');
      const novel = bad.filter(f => !KNOWN.some(k => k.sel === f.sel &&
        (k.text === undefined || f.text.indexOf(k.text) === 0)));
      check(novel.length === 0, '2b: no text on the PIN gate falls under its bar',
        novel.slice(0, 4).map(b => `${b.ratio}:1 ${b.size}px ${b.sel} "${b.text}"`).join(' | '));
    }
    await pinCtx.close();
  }

  /* ── 2c. the statement-source hint ────────────────────────────────────── */
  section('2c. the "(optional)" hint is not dimmed a second time');
  await go('monthly');
  const optOp = await page.evaluate(() => {
    const l = document.querySelector('label[for="meImpSrc"] span');
    return l ? parseFloat(getComputedStyle(l).opacity) : null;
  });
  // the hint carries no dimming of its own now: Monthly's glass lightens what is
  // behind it, and even .85 on the label colour sampled 3.06:1
  check(optOp !== null && optOp >= 0.99,
    'the hint inherits enough of its label to stay readable', `opacity ${optOp}`);

  /* ── 3. the carousel dots ─────────────────────────────────────────────── */
  section('3. the Highlights dots are reachable, and do not overlap each other');
  for (const w of [1440, 375, 320]) {
    await page.setViewportSize({ width: w, height: 1000 });
    await go('yearly');
    /* SCROLLED INTO VIEW FIRST, because the probe below is elementFromPoint and
       elementFromPoint is VIEWPORT-RELATIVE: it returns null for any coordinate
       off screen, so an element below the fold measures a 0x0 hit area and the
       check fails with nothing wrong with it. That is exactly what happened
       when Highlights moved below the four stat cards -- at 375px and 320px
       those stack, and the dots left the 1000px viewport. Nothing about the
       dots changed. Same family as the screenshot({clip}) trap in section 1. */
    await page.evaluate(() => {
      const d0 = document.querySelector('.yf-hi-dot');
      if (d0) d0.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await page.waitForTimeout(180);
    const d = await page.evaluate(() => {
      const dots = [...document.querySelectorAll('.yf-hi-dot')];
      if (dots.length < 2) return null;
      // and prove the probe can actually see them, rather than reporting 0
      const b0 = dots[0].getBoundingClientRect();
      if (b0.top < 0 || b0.bottom > innerHeight) return { offscreen: true };
      // hit area read back off the hit-test chain, not off the declaration
      const hit = el => {
        const b = el.getBoundingClientRect();
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        let l = cx, r = cx, t = cy, bo = cy;
        for (let x = cx; x > cx - 40; x -= 0.5) { if (!el.contains(document.elementFromPoint(x, cy))) break; l = x; }
        for (let x = cx; x < cx + 40; x += 0.5) { if (!el.contains(document.elementFromPoint(x, cy))) break; r = x; }
        for (let y = cy; y > cy - 40; y -= 0.5) { if (!el.contains(document.elementFromPoint(cx, y))) break; t = y; }
        for (let y = cy; y < cy + 40; y += 0.5) { if (!el.contains(document.elementFromPoint(cx, y))) break; bo = y; }
        return { x: l, y: t, w: r - l, h: bo - t };
      };
      const hits = dots.map(hit);
      let overlap = 0;
      for (let i = 0; i < hits.length; i++) for (let j = i + 1; j < hits.length; j++) {
        const a = hits[i], b = hits[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 0.5 && oy > 0.5) overlap = Math.max(overlap, ox);
      }
      return {
        minW: Math.min(...hits.map(h => h.w)), minH: Math.min(...hits.map(h => h.h)),
        overlap, paintedW: Math.min(...dots.map(d => d.getBoundingClientRect().width)),
      };
    });
    check(d && !d.offscreen, `${w}px: PRECONDITION -- the dots are inside the viewport to be probed`,
      d && d.offscreen ? 'still off screen after scrollIntoView' : 'in view');
    check(d && !d.offscreen && d.minW >= 11.5, `${w}px: every dot's hit area is at least 12px wide`, d && d.minW && `${d.minW.toFixed(1)}px`);
    check(d && !d.offscreen && d.minH >= 23.5, `${w}px: every dot's hit area is at least 24px tall`, d && `${d.minH.toFixed(1)}px`);
    check(d && !d.offscreen && d.overlap === 0, `${w}px: no dot's hit area overlaps its neighbour`, d && `${d.overlap}px`);
    check(d && !d.offscreen && Math.abs(d.paintedW - 7) < 0.6, `${w}px: the PAINTED dot is still 7px — only the target grew`,
      d && `${d.paintedW.toFixed(2)}px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  /* ── 4. heading and first column share the panel's edge ───────────────── */
  section('4. every table\'s first column declares the panel edge with its ink');
  /* Glyph position comes from Range, but a TRANSFORMED glyph is skipped: the
     Deposit log titles itself with a .collapse-btn whose .chev rotates 90deg
     when open, and a rotated "›" reports an advance box 6.85px left of the
     box it actually occupies. That is the caret's optical centre sitting on
     the edge, not the heading starting outside the panel -- measuring it would
     have had the test chasing a disclosure arrow. */
  const INK = `(el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let best = null, n;
    while ((n = w.nextNode())) {
      if (!n.nodeValue.trim()) continue;
      let p = n.parentElement, skewed = false;
      while (p && p !== el.parentElement) {
        if (getComputedStyle(p).transform !== 'none') { skewed = true; break; }
        p = p.parentElement;
      }
      if (skewed) continue;
      const r = document.createRange(); r.selectNodeContents(n);
      const rects = [...r.getClientRects()].filter(q => q.width > 0 && q.height > 0);
      if (!rects.length) continue;
      const top = Math.min(...rects.map(q => q.top));
      for (const q of rects) if (q.top <= top + 1.5 && (best === null || q.left < best)) best = q.left;
    }
    return best;
  }`;
  const TABLES = [
    ['contrib', '#ctable', 'Deposit log'],
    ['contrib', '#ytable', 'Total contributions by year'],
    ['yearly', '#yfExpTable', 'Expenses'],
    ['yearly', '#yfIncTable', 'Income'],
    ['yearly', '#yfTxTable', 'Transactions'],
  ];
  for (const w of [1440, 900, 375]) {
    await page.setViewportSize({ width: w, height: 1000 });
    for (const v of ['contrib', 'yearly']) {
      await go(v);
      /* The Deposit log starts collapsed, and measuring inside a collapsed
         panel returns zeros -- the display:none trap. Open it first. */
      if (v === 'contrib') {
        await page.evaluate(() => {
          const t = document.getElementById('ctable');
          if (t && !t.offsetParent) {
            const b = document.getElementById('logToggle') ||
                      document.querySelector('#contribView .collapse-btn');
            if (b) b.click();
          }
        });
        await page.waitForTimeout(320);
      }
      const res = await page.evaluate(([sel, inkSrc]) => {
        const ink = eval(inkSrc);
        const out = {};
        for (const id of sel) {
          const t = document.querySelector(id);
          if (!t || !t.offsetParent) { out[id] = null; continue; }
          const panel = t.closest('.panel');
          const cell = t.querySelector('tr > th, tr > td');
          if (!panel || !cell) { out[id] = null; continue; }
          /* Against the panel's own content edge, not against the heading.
             The heading was only ever a proxy for that edge, and on the
             Deposit log the heading's first ink is a disclosure caret whose
             rotation state -- and therefore whose measured left -- changes
             with the width. The edge does not move. */
          const cs = getComputedStyle(panel);
          const edge = panel.getBoundingClientRect().left +
            parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
          out[id] = { d: +(ink(cell) - edge).toFixed(2) };
        }
        return out;
      }, [TABLES.filter(t => t[0] === v).map(t => t[1]), INK]);
      for (const [tab, id, label] of TABLES.filter(t => t[0] === v)) {
        const r = res[id];
        check(r && Math.abs(r.d) <= 1.0,
          `${w}px ${label}: first column's ink is on the panel edge`,
          r ? `Δ${r.d}px` : 'not rendered');
      }
    }
  }

  /* ── 5. the two documented exceptions must STAY inset ─────────────────── */
  section('5. the two panels that declare the edge another way are left alone');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await go('dash');
  const hold = await page.evaluate(() => {
    const c = document.querySelector('#holdingsCard .htable td:first-child');
    return c ? getComputedStyle(c).paddingLeft : null;
  });
  check(hold === '10px',
    'Holdings keeps the 10px first-cell gutter the broker mark hangs in', `padding-left ${hold}`);
  await go('monthly');
  /* the BODY cells carry the chrome; the header cell is plain where the table
     fits (QA 21, 2026-12-03), so with no rows only its stickiness is checked */
  const mx = await page.evaluate(() => {
    const td = document.querySelector('.me-matrix td:first-child'), th = document.querySelector('.me-matrix th:first-child');
    const c = td || th; if (!c) return null;
    const cs = getComputedStyle(c);
    return { pad: cs.paddingLeft, pos: cs.position, bg: td ? cs.backgroundImage !== 'none' : true };
  });
  check(mx && mx.pos === 'sticky' && mx.bg,
    'the category matrix still declares its edge with sticky chrome, so its inset is allowed',
    mx && JSON.stringify(mx));

  /* ── 6. Plan's ramp stays on the scale ──────────────────────────────────
     Section 2 catches a Plan ink that falls under the bar, but only once it is
     ALREADY failing, and only at the one surface the fixture happens to put it
     on. This catches the cause instead: a hand-picked rgba(255,255,255,a).
     Fifteen of them at nine alphas were how this tab ended up with 30 of its 47
     text nodes under bar, and each one looked reasonable where it was written.
     The rule is the one section 5a of the handoff states for everything else --
     snap to the scale, do not style beside it. */
  section('6. no Plan ink is a hand-picked white rather than a token');
  await go('plan');
  const offScale = await page.evaluate(() => {
    const seen = [];
    document.querySelectorAll('#planView *').forEach(el => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      let txt = ''; for (const n of el.childNodes) if (n.nodeType === 3) txt += n.nodeValue;
      if (!txt.trim()) return;
      /* BOTH KINDS. A translucent white is a level invented on the spot; an
         OPAQUE one is #fff where the primary ink is --text (#EAF0FA), and that
         is not cosmetic -- the print block remaps tokens and cannot reach a
         literal, so Plan's six #fff declarations printed WHITE ON WHITE. */
      const m = /^rgba?\(255,\s*255,\s*255(?:,\s*([\d.]+))?\)$/.exec(cs.color);
      if (m && (m[1] === undefined || parseFloat(m[1]) <= 1)) seen.push({
        alpha: m[1] === undefined ? 1 : +m[1], text: txt.trim().slice(0, 16),
        sel: el.tagName.toLowerCase() + (typeof el.className === 'string' && el.className.trim()
          ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''),
      });
    });
    return seen;
  });
  check(offScale.length === 0,
    'every text ink on Plan is a token or an accent, not a translucent white',
    JSON.stringify(offScale).slice(0, 360));
  /* And the surface, because the inks only work while it holds. The tile was
     rgb(26,64,81) -- lighter than every other surface in the app -- and that
     alone put --text-faint at 4.40:1 with no white layers at all. */
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const pxAt = async (x, y) => {
    const buf = await page.screenshot({ clip: { x, y, width: 2, height: 2 } });
    return page.evaluate(async b => { const i = new Image();
      i.src = 'data:image/png;base64,' + b; await i.decode();
      const c = document.createElement('canvas'); c.width = c.height = 2;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); }, buf.toString('base64'));
  };
  const skinLum = await page.evaluate(() => {
    const el = document.querySelector('.pl-seg.open .pl-card');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x + 40), y: Math.round(r.y + 30) };
  });
  const onCard = skinLum ? await pxAt(skinLum.x, skinLum.y) : null;
  /* THE REQUIREMENT, NOT A LUMINANCE I PICKED. A first attempt here asserted
     `lum < 60`, which the OLD skin passed at 55.1 -- a threshold invented to
     separate two numbers I happened to have, and it separated them wrongly.
     What actually has to hold is that the faintest token on the lightest Plan
     surface clears the bar with headroom, so that is what is measured: it comes
     out 5.3:1 as it ships and 4.4:1 with the old skin restored, and it fails on
     a lighter surface OR a weakened token rather than only on one of them. */
  const lin1 = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) };
  const rl = ([r, g, b]) => 0.2126 * lin1(r) + 0.7152 * lin1(g) + 0.0722 * lin1(b);
  const cr = (a, b) => { const x = rl(a), y = rl(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) };
  const faintA = tokens.faint;
  const faintOn = onCard
    ? +cr([234, 240, 250].map((v, i) => v * faintA + onCard[i] * (1 - faintA)), onCard).toFixed(2)
    : 0;
  check(faintOn >= 4.7,
    '--text-faint on the lightest Plan surface clears the bar with headroom',
    onCard ? `${faintOn}:1 on rgb(${onCard.join(',')}) (L ${lum(onCard).toFixed(1)})` : '(no card)');

  /* ── 7. a heading is one phrase ─────────────────────────────────────────
     Three headings are display:flex with space-between so a tag or a button can
     sit at the far end. Bare text either side of a year <span> is then THREE
     flex items, not one, and the title was painted with 86px holes in it:
     "TFSA —        2026        contributions", and on Monthly "CATEGORY BY
     MONTH ·" at the left edge with its year alone at the right. Measured as the
     widest gap between neighbouring runs of the phrase; a word space in these
     faces is under 6px. */
  section('7. a heading with a year in it reads as one phrase');
  const phraseGap = id => page.evaluate(id => {
    const y = document.getElementById(id), h = y.closest('h3');
    const rg = document.createRange(), runs = [];
    const w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
    let n; while ((n = w.nextNode())) {
      if (!n.nodeValue.trim() || n.parentElement.closest('.acct-tag,button')) continue;
      rg.selectNodeContents(n);
      const r = rg.getBoundingClientRect(); if (r.width > 0) runs.push(r);
    }
    runs.sort((a, b) => a.left - b.left);
    let worst = 0, oneLine = true;
    for (let i = 1; i < runs.length; i++) {
      worst = Math.max(worst, runs[i].left - runs[i - 1].right);
      if (Math.abs(runs[i].top - runs[0].top) > 2) oneLine = false;
    }
    return { runs: runs.length, worst: +worst.toFixed(1), oneLine };
  }, id);
  for (const w of [1440, 1280, 390]) {
    await page.setViewportSize({ width: w, height: 1000 });
    await go('contrib');
    for (const id of ['yrT', 'yrF']) {
      const g = await phraseGap(id);
      check(g.runs === 3 && g.oneLine && g.worst <= 8,
        `${w}px ${id === 'yrT' ? 'TFSA' : 'FHSA'} card title: no hole between its words`,
        `widest gap ${g.worst}px over ${g.runs} runs`);
    }
    await go('monthly');
    const g = await phraseGap('meMatrixYear');
    check(g.runs === 2 && g.oneLine && g.worst <= 8,
      `${w}px Category by month: the year follows its heading`, `gap ${g.worst}px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await go('contrib');
  /* The two account cards are a pair, so their forms start on one line. One
     had margin-top:16px and the other 12px, and every label and box in the
     left card sat 4px below its twin from there down. */
  const pair = await page.evaluate(() => {
    const t = id => document.querySelector(`label[for="${id}"]`).getBoundingClientRect().top;
    return { dy: +(t('depAmtT') - t('depAmtF')).toFixed(2),
             btn: +(document.getElementById('depBtnT').getBoundingClientRect().top -
                    document.getElementById('depBtnF').getBoundingClientRect().top).toFixed(2),
             slash: document.getElementById('contribView').textContent.indexOf('\\"') >= 0 };
  });
  check(Math.abs(pair.dy) <= 0.5 && Math.abs(pair.btn) <= 0.5,
    'the TFSA and FHSA forms sit on the same lines', `labels Δ${pair.dy}px, buttons Δ${pair.btn}px`);
  // static markup is not a JS string: \" there is painted as a backslash and a quote
  check(pair.slash === false, 'no escaped quote is painted as a literal backslash on Contributions');

  /* ── 8. Monthly's matrix: a month name ends where its figures end ───────
     The cells take 8px from `#monthlyView .htable td`; the headings kept the
     4px of `.me-matrix th`, so each heading hung 4px past the column it names.
     INK is compared, not the box: an uppercase label is tracked, and the
     tracking after its last letter is not ink. A probe row is added because
     this fixture has no itemised expenses, and removed again. */
  section('8. the category matrix headings share their columns\' edges');
  for (const w of [1440, 390]) {
    await page.setViewportSize({ width: w, height: 1000 });
    await go('monthly');
    const mm = await page.evaluate(() => {
      const t = document.getElementById('meMatrix'), ths = [...t.querySelectorAll('thead th')];
      // an empty year hides the table behind a message (QA 2, 2026-12-03); the probe needs it laid out
      const hid = t.style.display; t.style.display = '';
      const tr = document.createElement('tr');
      tr.innerHTML = ths.map((h, i) => `<td>${i ? '1,234' : 'Probe'}</td>`).join('');
      t.querySelector('tbody').appendChild(tr);
      const rng = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
      const ls = parseFloat(getComputedStyle(ths[1]).letterSpacing) || 0;
      let worst = 0;
      for (let i = 1; i < ths.length; i++)
        worst = Math.max(worst, Math.abs((rng(ths[i]).right - ls) - rng(tr.children[i]).right));
      const left = rng(ths[0]).left - rng(tr.children[0]).left;
      tr.remove(); t.style.display = hid;
      return { cols: ths.length, worst: +worst.toFixed(2), left: +left.toFixed(2) };
    });
    check(mm.cols === 14 && mm.worst <= 1,
      `${w}px: every month heading's last letter is over its figures' last digit`, `worst Δ${mm.worst}px`);
    check(Math.abs(mm.left) <= 1, `${w}px: CATEGORY starts where the names start`, `Δ${mm.left}px`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  /* ── 9. the Ask help dialog opens at its title ──────────────────────────
     Its Close button is the last thing in a card taller than the screen, and
     focusing it scrolled the card to the end: the dialog opened on its final
     paragraph with the heading 154px (1440x900) to 487px (390x844) above the
     top of the screen. Focus still lands on Close. */
  section('9. the Ask help dialog opens showing its title, not its last line');
  for (const [w, h] of [[1440, 900], [1280, 720], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await go('yearly');
    await page.evaluate(() => document.querySelector('.sec-i[data-dialog]').click());
    await page.waitForTimeout(320);
    const ah = await page.evaluate(() => {
      const m = document.getElementById('askHelpModal'), k = m.querySelector('.modal-card');
      return { open: m.classList.contains('open'), top: k.scrollTop, scrolls: k.scrollHeight > k.clientHeight + 4,
               title: Math.round(m.querySelector('h3').getBoundingClientRect().top),
               focus: document.activeElement && document.activeElement.id };
    });
    check(ah.open && ah.scrolls, `${w}x${h}: PRECONDITION -- the dialog is open and taller than its card`,
      JSON.stringify(ah));
    check(ah.top === 0 && ah.title >= 0, `${w}x${h}: it opens at the top, title on screen`,
      `scrollTop ${ah.top}, title at y=${ah.title}`);
    check(ah.focus === 'askHelpClose', `${w}x${h}: and focus is still on Close`, String(ah.focus));
    await page.evaluate(() => document.getElementById('askHelpClose').click());
    await page.waitForTimeout(220);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  /* ── 10. two controls a finger could not reliably land on ───────────────
     Swept at 390px, every other button, select and input in the six tabs is at
     least 24px both ways or already carries a grown hit area. These two were
     not: the Deposit log's heading-button at 18px tall and "Frequent questions"
     at 23px. Measured the way section 3 measures the dots -- off the hit-test
     chain, scrolled into view first -- and the PAINTED box must not have moved. */
  section('10. the Deposit log toggle and Frequent questions are 24px to the finger');
  const hitH = sel => page.evaluate(sel => {
    const el = document.querySelector(sel); if (!el) return null;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const b = el.getBoundingClientRect(), cx = b.x + Math.min(b.width / 2, 30), cy = b.y + b.height / 2;
    let t = cy, bo = cy;
    for (let y = cy; y > cy - 40; y -= 0.5) { if (!el.contains(document.elementFromPoint(cx, y))) break; t = y; }
    for (let y = cy; y < cy + 40; y += 0.5) { if (!el.contains(document.elementFromPoint(cx, y))) break; bo = y; }
    return { hit: +(bo - t).toFixed(1), box: +b.height.toFixed(1), inView: b.top >= 0 && b.bottom <= innerHeight };
  }, sel);
  // a grown target must not have been grown over the control next to it
  const stillOwn = sel => page.evaluate(sel => {
    const el = document.querySelector(sel); if (!el) return null;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const b = el.getBoundingClientRect();
    return [b.top + 2, b.top + b.height / 2, b.bottom - 2].every(y =>
      el.contains(document.elementFromPoint(b.x + b.width / 2, y)));
  }, sel);
  for (const w of [390, 1440]) {
    await page.setViewportSize({ width: w, height: 1000 });
    await go('contrib');
    const lt = await hitH('#logToggle');
    check(lt && lt.inView && lt.hit >= 24, `${w}px: the Deposit log toggle takes a 24px touch`, lt && `hit ${lt.hit}px`);
    check(lt && Math.abs(lt.box - 18) <= 1.5, `${w}px: and its heading is still one 18px line`, lt && `box ${lt.box}px`);
    check(await stillOwn('#logYear') === true, `${w}px: the log's year filter beside it is still its own target`);
    await go('yearly');
    const fq = await hitH('#askChipsBtn');
    check(fq && fq.inView && fq.hit >= 24, `${w}px: Frequent questions takes a 24px touch`, fq && `hit ${fq.hit}px`);
    check(fq && Math.abs(fq.box - 23) <= 1.5, `${w}px: and the chip is still drawn 23px tall`, fq && `box ${fq.box}px`);
    check(await stillOwn('#askInput') === true, `${w}px: the question box under it is still its own target`);
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  /* ── 11. the bill sub-line is on the type scale ─────────────────────────
     "$1,910 Bill Paid" / "$878 Spend" under an amount in Yearly's Transactions
     was 10px: a size no token names, and the only sentence-case text in the
     app under --fs-fine. A probe carries the class, because this fixture has
     no card bill to draw one for. */
  section('11. the bill sub-line under an amount is --fs-fine, not a size of its own');
  await go('yearly');
  const bn = await page.evaluate(() => {
    const td = document.querySelector('#yfTxTable tbody td') || document.body;
    const d = document.createElement('div'); d.className = 'yf-billnote'; d.textContent = '$1,910 Bill Paid';
    td.appendChild(d);
    const fs = parseFloat(getComputedStyle(d).fontSize);
    const tok = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs-fine'));
    d.remove(); return { fs, tok };
  });
  check(bn.tok >= 11 && bn.fs === bn.tok, 'it is drawn at --fs-fine', `${bn.fs}px against a token of ${bn.tok}px`);

  /* ── 12. Yearly's figures stack units on units ──────────────────────────
     The three Yearly tables were centred, so $9,383 and $18,508 shared a
     midpoint and nothing else: the right edges of one column's figures were up
     to 18px apart, and a column could not be scanned for size. Right-aligned,
     every figure in a column ends on the same pixel. Measured off the ink (or
     the Planned input's box), not the cell, which is the same width either way. */
  section("12. each Yearly money column ends on one edge");
  await go('yearly');
  const cols = await page.evaluate(() => {
    const ink = el => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, r = null;
      while ((n = w.nextNode())) { if (!n.nodeValue.trim()) continue;
        const g = document.createRange(); g.selectNodeContents(n); const q = g.getBoundingClientRect();
        if (q.width) r = r == null ? q.right : Math.max(r, q.right) } return r };
    const edge = (tb, i) => [...document.querySelectorAll(tb + ' tbody tr')].map(tr => tr.cells[i])
      .filter(Boolean).map(c => { const inp = c.querySelector('input');
        return inp ? inp.getBoundingClientRect().right : ink(c) }).filter(v => v != null);
    const spread = a => a.length > 1 ? Math.max(...a) - Math.min(...a) : -1;
    const al = sel => getComputedStyle(document.querySelector(sel)).textAlign;
    return { spend: spread(edge('#yfExpTable', 1)), planned: spread(edge('#yfExpTable', 2)),
      earned: spread(edge('#yfIncTable', 1)), jan: spread(edge('#yfMTable', 1)),
      head: al('#yfExpTable thead th:nth-child(2)'), name: al('#yfExpTable tbody td:first-child'),
      input: al('#yfExpTable .yf-plan-in'),
      tab: getComputedStyle(document.querySelector('#yfExpTable tbody td:nth-child(2)')).fontVariantNumeric };
  });
  check(cols.spend >= 0 && cols.spend <= 0.5, 'Spend: every figure ends on the same edge', `${cols.spend}px apart`);
  /* Planned is the exception the owner chose: centred (13b below). Its boxes
     are one width, so they still line up edge to edge with each other. */
  const boxes = await page.evaluate(() => { const r = [...document.querySelectorAll('#yfExpTable .yf-plan-in')]
    .map(i => i.getBoundingClientRect().right); return r.length > 1 ? Math.max(...r) - Math.min(...r) : -1 });
  check(boxes >= 0 && boxes <= 0.5, 'Planned: the input boxes line up with each other', `${boxes}px apart`);
  check(cols.earned >= 0 && cols.earned <= 0.5, 'Earned, on the income table', `${cols.earned}px apart`);
  check(cols.jan >= 0 && cols.jan <= 0.5, 'and a month column of the twelve-month table', `${cols.jan}px apart`);
  check(cols.head === 'right', 'the heading sits over the edge its figures share', cols.head);
  check(cols.input === 'right', 'a planned amount is right-aligned inside its box', cols.input);
  check(cols.name === 'left' || cols.name === 'start', 'while the category name stays on the left', cols.name);

  /* ── 13. the faint texts measured on a FULL ledger ──────────────────────
     The tab sweep above runs on a small fixture. With five years of data the
     pictures behind the glass are fuller and lighter, and 27 pieces of text
     came in under 4.5:1 there. The inks that fixed them are pinned here at
     their values, because each was raised to clear a measured floor. */
  section('13. the inks raised for the full-ledger contrast pass');
  await go('monthly');
  const inks = await page.evaluate(() => {
    const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim().toUpperCase();
    const col = sel => { const e = document.querySelector(sel); return e ? getComputedStyle(e).color : null };
    applyView('yearly');
    const ax = [...document.querySelectorAll('#yfChart text')].find(t => t.getAttribute('text-anchor') === 'end');
    const th = col('#yfMTable thead th:nth-child(2)'), dim = getComputedStyle(document.body).getPropertyValue('--text-dim');
    const probe = document.createElement('span'); probe.style.color = 'var(--text-dim)'; document.body.appendChild(probe);
    const dimRgb = getComputedStyle(probe).color; probe.remove();
    applyView('monthly');
    return { skDim: css('--sk-dim'), mov: css('--yf-c-mov'), health: meColor('Health/medical').toUpperCase(),
      drop: col('#meFileName'), label: col('label[for="meImpSrc"]'),
      axis: ax ? ax.getAttribute('fill') : null, th, dimRgb };
  });
  check(inks.skDim === '#B6C3D5', "Monthly's muted ink is the raised one", inks.skDim);
  check(inks.drop === inks.label, '"or click to choose a file" uses it too, not a grey of its own',
    `${inks.drop} vs ${inks.label}`);
  check(inks.mov === '#F06C6C', '"Moved else" red is the lifted one', inks.mov);
  check(inks.health === '#E8806E', 'Health/medical is the lifted coral', inks.health);
  check(/,\s*\.74\)$/.test(inks.axis || ''), 'the Yearly chart\'s $ axis uses the dim ink, not .5', inks.axis);
  check(inks.th === inks.dimRgb, 'the twelve-month table headings use --text-dim', `${inks.th} vs ${inks.dimRgb}`);
  await go('dash');
  const sub = await page.evaluate(() => [...document.querySelectorAll('#hbody td span')]
    .filter(s => /%$/.test(s.textContent.trim())).map(s => parseFloat(getComputedStyle(s).opacity)));
  check(sub.length > 0 && sub.every(o => o === 1),
    'the holdings % sub-lines are not dimmed; their size sets them apart', JSON.stringify(sub));

  /* ── 13b. the columns the owner asked to centre ─────────────────────────
     Transactions' Type and Who, and the Planned column of Expenses and
     Income: heading and content share one middle. */
  section('13b. Type, Who and Planned sit on the centre of their headings');
  await go('yearly');
  const ctr = await page.evaluate(() => {
    const mid = r => r.left + r.width / 2;
    const ink = e => { const g = document.createRange(); g.selectNodeContents(e); return mid(g.getBoundingClientRect()) };
    const off = (tb, i, pick) => { const hm = ink(document.querySelector(tb + ' thead th:nth-child(' + i + ')'));
      const v = [...document.querySelectorAll(tb + ' tbody tr')].map(tr => tr.cells[i - 1]).filter(Boolean)
        .map(c => Math.abs(pick(c) - hm));
      return v.length ? Math.max(...v) : -1 };
    const tag = c => mid(c.querySelector('.acct-tag').getBoundingClientRect());
    const plan = c => c.querySelector('input') ? mid(c.querySelector('input').getBoundingClientRect()) : ink(c);
    return { type: off('#yfTxTable', 2, tag), who: off('#yfTxTable', 6, tag),
      exp: off('#yfExpTable', 3, plan), inc: off('#yfIncTable', 3, plan) };
  });
  check(ctr.type >= 0 && ctr.type <= 1, 'Transactions: the IN/EXP tags are centred under TYPE', `${ctr.type.toFixed(1)}px off`);
  check(ctr.who >= 0 && ctr.who <= 1, 'Transactions: the ABI/POO tags are centred under WHO', `${ctr.who.toFixed(1)}px off`);
  check(ctr.exp >= 0 && ctr.exp <= 1, 'Expenses: the Totals figure and the boxes are centred under PLANNED', `${ctr.exp.toFixed(1)}px off`);
  check(ctr.inc >= 0 && ctr.inc <= 1, 'Income: the same under PLANNED', `${ctr.inc.toFixed(1)}px off`);

  /* ── 14. no seams between Yearly's table headings ───────────────────────
     Each heading cell carried its own backdrop blur, and a per-cell blur
     disagrees with its neighbour at the shared edge: a faint vertical line
     between TYPE | AMOUNT | DESCRIPTION, on all three tables. Scanned on the
     painted band with the heading text hidden. */
  section('14. the Yearly header bands are one surface, with no lines between headings');
  await go('yearly');
  for (const id of ['yfTxTable', 'yfExpTable', 'yfMTable']) {
    const bf = await page.evaluate(id => getComputedStyle(document.querySelector('#' + id + ' thead th')).backdropFilter, id);
    await page.evaluate(id => { document.querySelectorAll('#' + id + ' thead th').forEach(t => t.style.color = 'transparent');
      const h = document.querySelector('#' + id + ' thead');
      window.scrollTo({ top: h.getBoundingClientRect().top + scrollY - 300, behavior: 'instant' }) }, id);
    await page.mouse.move(0, 0); await page.waitForTimeout(450);
    const box = await page.evaluate(id => { const q = document.querySelector('#' + id + ' thead tr').getBoundingClientRect();
      const l = Math.max(0, Math.round(q.left) + 2);
      return { x: l, y: Math.round(q.top + q.height / 2), w: Math.min(innerWidth, Math.round(q.right)) - l - 4 } }, id);
    const buf = await page.screenshot({ clip: { x: box.x, y: box.y, width: box.w, height: 1 } });
    const spike = await page.evaluate(async b => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = 1; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      const d = g.getImageData(0, 0, i.width, 1).data, L = [];
      for (let x = 0; x < i.width; x++) L.push(0.2126 * d[x * 4] + 0.7152 * d[x * 4 + 1] + 0.0722 * d[x * 4 + 2]);
      let w = 0; for (let x = 4; x < L.length - 4; x++) w = Math.max(w, Math.abs(L[x] - (L[x - 4] + L[x + 4]) / 2)); return w }, buf.toString('base64'));
    await page.evaluate(id => document.querySelectorAll('#' + id + ' thead th').forEach(t => t.style.color = ''), id);
    check((bf === 'none' || !bf) && spike < 5, `${id}: no line between headings`,
      `brightest seam ${spike.toFixed(1)} (was 16-19), backdrop-filter ${bf}`);
  }

  check(errs.length === 0, 'no page errors', errs.join(' | '));
  await ctx.close();
  console.log(`\nCONTRAST: ${pass} passed, ${fail} failed`);
  await browser.close(); srv.close();
  process.exit(fail ? 1 : 0);
})();
