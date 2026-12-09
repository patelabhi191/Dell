# Sparta FIN AP — Project Reference

**File:** `Sparta ap stock tracker.html` — single self-contained HTML file (~405KB, ~7050 lines). No build step, no dependencies, no server. Opens directly in a browser or via any static host (Netlify, GitHub Pages, `file://`).

Current build stamp: `build 2026-09-30B` (footer, bottom of page). **Bump the letter suffix on every change** (`...14c` → `...14d`). If the day changes, bump the date and reset to `a`.

> An optimisation + dead-code pass was applied on 2026-08-14 (load time −57%, running animations −58%). See `OPTIMIZATION-NOTES.md` for what changed and why. The suite in `tests/` has grown well past that pass — see §9 for the current count.

This doc exists to onboard a new coding session (e.g. Claude Code) quickly. Read this before touching the file.

---

## 0. What the two money tabs are FOR

Get this wrong and the rest of the design goes wrong with it.

**Yearly Finance — the overall view.** The basics, big amounts only: Rent, Credit Bill,
Income. The question it answers is *where did the money go this year, and how much did
I save?*

**Monthly Expense — deep tracking.** Where the money actually goes week to week: am I
spending too much on Dining Out, on Entertainment? The question it answers is *what are
my habits?*

**They are separate components that happen to share one transaction ledger
(`state.yf.txns`).** Sharing the ledger is deliberate — a Monthly expense is genuinely
part of the year, and it is what makes bills/allocations work. Sharing the CATEGORY
LISTS is not:

- Yearly's list is `state.yf.cats.exp`, editable by the user on the Yearly tab.
- Monthly's list is `ME_CATS`, a fixed constant in the file.
- **Neither ever writes into or reads from the other.** A name can appear on both and it
  is still two different categories: Yearly's Rent is Yearly's, Monthly's is Monthly's.
- Do not "helpfully" auto-populate one from the other. That was the original behaviour
  and it leaked Yearly's Food / Rent / Credit Bill onto the Monthly picker.

### How the shared ledger is kept apart

Every expense row carries **`t.tab`** — `'yf'` if it was typed on Yearly, `'me'` if it was
typed or imported on Monthly (every allocation is `'me'`). Ownership is **stored, not
inferred**, because a name cannot decide it: both tabs may legitimately have a "Rent".

| | Yearly shows | Monthly shows |
|---|---|---|
| `tab:'yf'` (a bill) | yes — one row, its full amount | in the **list** only, so it can be itemised — never in the bar graph or the trend |
| `tab:'me'` | **never**, in any form | yes — list, bars and trend |

So a $1,500 credit-card bill is one $1,500 row on Yearly however finely Monthly broke it
down. Itemising never shrinks a bill and never makes it negative.

What Monthly has done is reported on the bill's own line in **TRANSACTIONS** as
**two separate facts**, each sitting beside the money it explains — never in the EXPENSES
table, which stays numbers only like every other row:

| Column | Note | What it is |
|---|---|---|
| **Amount** | `$2,240 Spend` | everything filed against this bill **except** the payments. Refunds are ordinary negative rows and count into it, so it can come out below zero and is printed signed |
| **Description** | `$1,449 Bill Paid` | the Bill Payment rows filed against this bill, flipped positive to read |

Each appears only when it has something to report: no rows of that kind, no line. A bill
nothing has been filed against carries neither.

There used to be a third figure, **`Itemised`**, which was the two netted together. It is
gone. Netting only reconciles if you also hold the *previous* month's bill in your head —
August's $750 balance is $1,250 of charges less the $500 that cleared July — and a single
number that needs another statement to justify it is worse than two numbers that need
nothing. It also carried a bug of its own: it bailed out when the net came to zero or
less, so the bills least accounted for were the ones that said nothing at all.

The arithmetic still holds, it is just not printed: `Spend − Bill Paid` is the balance on
the PDF. The over-allotment warning on import is the one place that still uses the net,
because "more has been filed here than this bill can explain" is exactly that comparison.

A bill reports **only the lines pointing at its own `id`** (see `allot` in §2), and
allocations are filed by `allotM`, so a December purchase counts toward January's bill.

The only thing that crosses over is **"Allot to"**, which reads Yearly's bills for the
month — **one option per bill row**, labelled by its description (`Credit Amex — $1,000`),
not one merged option per category. Nothing else crosses.

### Bill Payment — how a card statement reconciles

July's bill is $500, August's is $750. August's statement lists $1,250 of purchases **and
the $500 that cleared July**, because that payment appeared on the August cycle. The user
types $750 off the PDF, and the arithmetic has to agree with that.

It does, and both halves of it stay on screen rather than being collapsed into one:

```
$1,250  Spend        every charge allotted to August's bill, under its own Monthly category
 -$500  Bill Paid    the July balance that cleared, category "Bill Payment"
 ------
  $750               = the balance on the PDF, which is what the user typed in
```

**Bill Payment is not spending.** It is a balance being cleared, so it is left out of the
top bar graph, the 12-month trend, Category by month, the table's category filter and the
month total. The one place it appears is **This Month's list**, where every payment against
one bill draws as a **single line pinned directly under that bill**: "Previous Month Bill
×2", dated the earliest of them, summed, attributed to whoever the *bill* belongs to. The
rows behind it are untouched — re-importing the same statement still recognises each one —
and the `⌄` toggle opens them for editing.

Rules that hold everywhere:

* the amount is **forced negative**, however the statement states it (some cards file a
  payment as a credit, some as a positive line);
* a payment must name a bill — refused on Add Expense without one, because a negative row
  in no total at all is worse than no row;
* `Bill Payment` sits **last** on every category picker, after the A–Z spending ones;
* only **card**-payment wordings route here (`payment thank you`, `autopay`, `pre-auth
  payment`, `online payment`, `payment received`, `cc payment`, `bill payment`). **Bank
  transfers** (`transfer to`, `transfer from`, `e-transfer`) are still dropped on import —
  importing one double-counts money already on the statement as the charge it paid for.

Caveat worth knowing: the merged line always reads "Previous Month Bill", which is the
common case but not always literally true (a mid-cycle payment, or one clearing an older
balance). Expanding the line shows each row's real description.

On Add Expense a Monthly category and an "Allot to" may be set **together** — what the
charge was, and what paid for it, the same pair an import writes. What may never be set
together is a **Yearly** category and an "Allot to": the bill already *is* a Yearly
category, so the row would be filed against Yearly twice. Only reachable while editing a
row saved under a Yearly name, and refused on save.

A Yearly bill listed on Monthly is **read-only there** — a YEARLY marker replaces the edit
and delete buttons. It is on that tab to be itemised against, not edited. Deleting a bill
on Yearly **detaches** whatever Monthly itemised into it, turning those rows back into
ordinary Monthly expenses; orphaning them would leave their money in no total at all.

Consequence, and it is deliberate: Yearly's total counts Yearly's rows only. Spending
typed straight onto Monthly is not in it. Yearly is the coarse view — big things — and
the credit-card bill is how card spending reaches it.

---

### The planned-vs-actual tables read differently on each side, on purpose

Column order is **Category, Spend/Earned, Planned, Diff** (plus **Monthly** on Expenses).
The money you actually moved comes first; the plan you are judging it against sits beside
it. "Actual" is called **Spend** on Expenses and **Earned** on Income.

**Diff is NOT the same formula on the two tables.**

| | Diff | The question it answers |
|---|---|---|
| Expenses | `Planned − Monthly` | am I off my monthly rate? |
| Income | `Planned − Earned` | am I off the year to date? |

That is deliberate and both are pinned in `test-yf-highlights` §8c, because one table
silently adopting the other's formula would look perfectly reasonable on screen.

**`Monthly` is `actual / nowM`**, where `nowM` is the months elapsed — the current month
number, or 12 for a year already past.

**Planned is entered as a MONTHLY figure** from 2026-09-30 onward. That is what makes
`Planned − Monthly` compare like with like.

**The overview bars above the tables annualise it** (`expPlanT*12`), because they sit
against the *year's* Spend and Earned. `paMax` is computed from the annualised figures too —
scaling the bars off the monthly sum while printing the annual one would leave them in the
wrong proportion, which is subtler than the bug it replaced. Those bars are labelled
**Spend** and **Earned** to match the tables. Before this, a monthly plan drew the plan bar
at ~8% of the track whatever the budget said, reading as a catastrophic overspend on every
category. Expect small rounding: 1,167 × 12 is 14,004, not 14,000.

**Still not handled:** **Income's Diff subtracts the year-to-date total**, so a monthly plan
against an annual figure reads hugely negative (a 3,300 plan against 41,800 earned shows
about −$38,500). Income needs the same monthly basis, which means giving it a Monthly
column. The bars are right; the table under them is not.

**Totals rows share the category rows' renderer.** They used to build their own Diff cell,
which is how the income total printed `$-7,200` the first time that number could go
negative — the `−$n` handling lived only in the row path. `diffCell()` now serves both.

**Do not read these columns by position in a test.** `test-bills.js` did (`children[2]`) and
reported a totals bug when the columns were reordered and it started parsing an `<input>`.
Find the column by its heading.

---

## 1. Architecture

One `<html>` file, three parts in order:
1. `<style>` — all CSS, including per-tab theme overrides (see §5)
2. Markup — header, tab bar, six view `<div>`s (`dashView`, `contribView`, `yearlyView`, `monthlyView`, `archiveView`, `planView`), modals, PIN gate
3. `<script>` — two script blocks:
   - **First block**: the editable `FIREBASE SETUP` config (see §4) — kept separate and clearly marked so a user can edit just this without touching logic
   - **Second block**: all application JS (state, render functions, event wiring)

No frameworks. No build tooling. Vanilla JS, template literals for HTML generation, direct DOM manipulation (`$('id')` helper = `document.getElementById`).

### Editing workflow used throughout this project
Edits are made via Python scripts that do targeted `str.replace()` on the HTML source, then:
1. `node --check` on the extracted `<script>` block to catch syntax errors
2. Targeted `grep -c` to confirm a replacement actually landed (silent no-op replacements are the #1 recurring bug — see §8)
3. Functional verification only when explicitly requested (see §9 — testing policy has changed)

---

## 2. State & Data Model

### The `state` object (defined ~line 2281)
```js
let state = {
  holdings, cash, history,              // Dashboard
  ccy, fx,                              // display currency + live USD→CAD rate
  contribs, limits, limitsY, yearly,    // Contributions
  cYear, logYear, cWho,                 // Contributions: viewed year / log filter / contributor filter ('ALL'|'Abi'|'Poo')
  fbOn, apiKey, updatedAt, bootStamp,   // sync + live prices + sync bookkeeping
  filter, range                         // Dashboard: account filter / chart range
};
state.yf = {...}      // Yearly Finance — see below (set ~line 3724, separately from the block above)
state.me = {...}      // Monthly Expense — see below (set ~line 4125)
```

#### `state.history` — normalise on the way IN, never test the shape on the way out

A point is `{t, v:{ALL,TFSA,FHSA,Other}, k}`: one figure per account filter, so switching the
Dashboard's scope redraws the chart from the same array. Builds from before that filter existed
wrote a **single number** instead — as `v`, or as `total` — and the comment on the loader still
described that older shape long after it stopped being written.

Four readers each assumed the current shape, and three of the five shapes they could actually be
handed **threw**:

| what is in storage | before |
|---|---|
| `{t, v:{ALL,…}}` | draws |
| `{t, v: 10000}` | dropped silently — the chart just looked empty |
| `{t, total: 10000}` | **`TypeError: Cannot read properties of undefined (reading 'ALL')`** |
| `{t, v: null}` | **throws** |
| `{t}` | **throws** |

It threw as an *uncaught startup error* at `drawChart`, so the chart was dead for the session and
clicking a range threw again. The default `1D` span filter hid it from a first look — legacy points
dated months back are removed before the map — but any such point inside the span, or one click on
**ALL**, reaches it.

**The fix is one choke point, not five guards.** `histPts()` normalises at the three places history
enters the app — the loader, `applyPayload`, and `decodeHistory` — so nothing downstream carries a
shape test. It also drops a non-finite figure, which would otherwise take the whole axis with it,
and fills a missing `k`.

**A legacy number becomes `{ALL: n}` and nothing else.** It knew the total; it never knew the split.
So it draws on **ALL** and the three account scopes show the honest empty state rather than a line
diving to a zero nobody recorded. `encPoint` therefore writes a **one-slot** array for such a point
and `decPoint` no longer coerces a missing slot to `0` — otherwise a cloud round trip would
manufacture exactly the three zeros the normaliser was careful not to invent.

`tests/lib.js`'s `SEED` carried `v: 10000` for a long time, so every suite but `test-ui`'s own chart
section loaded a history the app then dropped entirely. It is the real shape now.

### Four independent data domains — **currency rules differ by domain**
| Domain | Storage keys (localStorage) | Currency |
|---|---|---|
| **Dashboard** | `sparta.dash.holdings`, `sparta.dash.cash`, `sparta.dash.history` | Native per-holding (`h.ccy`), converts to CAD/USD on display via `state.fx` |
| **Contributions** | `sparta.contrib.entries`, `sparta.contrib.limitsY`, `sparta.contrib.yearly` | **CAD only** — no conversion, ever |
| **Yearly Finance** | `sparta.yf.data` → `{txns, planned, start, cats}` | **CAD only** |
| **Monthly Expense** | `sparta.me` → `{rules, imported, chartCats}` | **CAD only** — reads/writes the **same** `state.yf.txns` array as Yearly Finance (no separate expense store) |
| **Archives** | *(none yet — placeholder)* | Should be **CAD only** if it touches money, consistent with Yearly/Monthly/Contributions |

**Rule, stated explicitly because it was violated and fixed twice in this project:** Dashboard is the only tab that converts currency. Contributions, Yearly Finance, Monthly Expense, and (going forward) Archives must store and display amounts exactly as entered, in CAD, with zero multiplication by `state.fx`. A past bug stored Contributions in USD base and re-converted on every render, causing values to visibly drift whenever the exchange rate moved. Do not reintroduce this pattern.

### Contributor tracking (Abi / Poo)
Every `state.contribs` entry carries a `who: 'Abi'|'Poo'` field, hardcoded (not Settings-configurable) directly in the `<select>` markup — no `CONTRIBUTORS` constant, matching every other short account-style select in this file. `contributedBy(acct,y,who)` sums by contributor; `contributed(acct,y)` (unchanged) still sums the household total and remains the only thing the TFSA/FHSA hero cards, room-remaining bars, and CRA-limit math ever read. `state.yearly` draft rows carry 4 amounts (`tfsaAbi`/`tfsaPoo`/`fhsaAbi`/`fhsaPoo`) instead of 2. A tab-local `state.cWho` ('ALL'|'Abi'|'Poo', session-only — not in `persist()`, same as `state.filter`/`state.range`) drives an "All/Abi/Poo" `.seg` filter at the top of the Contributions tab; it scopes **only** the deposit log and the contribution chart (which stacks Abi-bottom/Poo-top per account) — never the hero cards, room bars, or the yearly backfill table, since CRA room is a single pooled per-year figure, not a per-person split. All deposits logged before this feature existed migrated to `who:'Abi'` (a non-destructive, idempotent default-fill at the same two sites as the existing id/year migration — no flag needed, unlike the flag-guarded `migrateContribCAD`).

The same `who` field extends to `state.yf.txns` (income **and** expense), which Yearly Finance and Monthly Expense both read/write — one migration site instead of two, since `normalizeYF()` is already called defensively at the top of every render/save path on both tabs (`renderYF`, `renderME`, `yfSaveTx`, `meSaveTx`, `meApplyImport`, and after every Firebase pull via the `applyPayload()`→render cascade), so `y.txns.forEach(t=>{ if(!t.who) t.who='Abi'; })` inside it alone is sufficient. Each tab keeps its **own** session-only filter (`yfWhoFilter` on Yearly Finance, `meWhoFilter` on Monthly Expense — bare top-level `let`s, not on `state`, matching `yfFilter`/`yfChartMode`/`yfTxMonth`) rather than sharing one, mirroring how `yfYear` and `meMonth` are already independent per-tab view state despite sharing `state.yf.txns`. Scope, deliberately narrow like Contributions: Yearly Finance's filter touches only `#yfTxBody` — category planned/actual tables, the summary cards, and the monthly income/expense chart stay combined (budgets aren't per-person). Monthly Expense's filter is applied inside `meTxns()` itself, so it correctly scopes everything that has no budget/cap to protect — Total Spent, count, average, top category, the category bars, and the transaction table — plus the "vs previous month" comparison (which bypasses `meTxns()` and needed its own copy of the filter clause). The 12-month trend chart and category-by-month matrix stay unfiltered on both tabs. CSV-imported expenses default to `who:'Abi'` (no per-batch contributor picker); reassign via the normal edit flow.

### Full localStorage key inventory
```
sparta.ccy  sparta.fx  sparta.key  sparta.limits  sparta.fbOn  sparta.updatedAt  sparta.tabOrder
sparta.dash.holdings  sparta.dash.cash  sparta.dash.history
sparta.contrib.entries  sparta.contrib.limitsY  sparta.contrib.yearly  sparta.contrib.cadFixed
sparta.yf.data  sparta.me  sparta.plan  sparta.notes
sparta.localOff

Everything above except the DEVICE keys is filed under a database fingerprint:
  sparta.<DB_ID>.yf.data      e.g. sparta.9c72kx1.yf.data
Device keys (bare, never namespaced): localOff, pinOn, pinCode, pinHash,
  tabOrder, ccy, fx, key, fbOn, fbConfig, fbSyncKey
sparta.pinOn  sparta.pinCode  (sparta.pinHash — legacy, cleared on read, do not reuse)
```

### One drawer per database — `DB_ID` / `nsKey()`

Every **per-database** key is filed under a short fingerprint of the Firebase config:

```
sparta.9c72kx1.yf.data      production
sparta.a3f1m0p.yf.data      dev
sparta.local.yf.data        no cloud configured
```

Switching the config in the file switches drawers. Nothing is compared, merged or
overwritten — the other drawer is simply not opened, and is intact if you switch back.

**Why this exists.** Testing against a dummy database left dummy rows in localStorage
stamped *just now*. Pointing the file at production and reloading in the same browser made
them look **newer** than the real data, so `fbConnect` pushed them over it. The timestamp
was never the problem: recency answers *"which is more recent"*, and the question that
mattered was *"does this copy belong to this database at all"*. The dummy data was not
stale — it was **foreign**.

- `dbFingerprint(projectId, databaseURL, syncKey)` — FNV-1a over the three values,
  normalised (trimmed, lowercased, trailing slash stripped) so a capital or a slash added
  months later cannot orphan a drawer.
- **`SYNC_KEY` must stay in the hash.** Three nodes inside one project share a `projectId`
  and a `databaseURL`; the key is the only thing telling Test from Dev from Prod.
- **Not cryptographic, deliberately.** It is a *name*, not a secret, and it must be
  computed synchronously before the first `store.get()` builds `state`. `crypto.subtle` is
  async and undefined outside a secure context — which includes double-clicking the file.
- `STORE_DEVICE` lists what stays unnamespaced: the PIN, tab order, currency, the Finnhub
  key, the sync switch and the Firebase config. Namespacing those would mean your PIN
  vanishing every time you changed environment.
- `nsKey()` is applied inside `store` only, so nothing else in the app knows a fingerprint
  exists.

**Adoption runs once per database.** Keys written before namespacing carry no fingerprint,
so their origin is unknowable; they are copied into the current drawer, and `DB_ADOPTED`
then makes `fbConnect` treat them as having **no claim** for that one connect — the cloud
wins if it holds anything, and they are pushed only when the cloud is empty. A wrong guess
costs a pull rather than the ledger.

### `store` has two backings

`store` (get/set/del) is the single choke point every other part of the app writes
through. Normally it is `localStorage`. With **keep-data-here switched off**
(`sparta.localOff`) it is an in-memory `Map` instead: the browser keeps nothing of its own,
the cloud is the only copy, and closing the tab forgets everything. That mode exists so a
browser used for trying things out cannot leave rows behind that later look, to the cloud
merge, exactly like real work.

`STORE_EXEMPT` names the keys that always reach the disk regardless — and it is exactly
two things, neither of which is data:

| Key | Why it is exempt |
|---|---|
| `sparta.localOff` | the switch itself. Held in the store it controls, it could not survive the reload it is a setting for |
| `sparta.pinOn`, `sparta.pinCode` | read by the inline script at the top of `<body>`, **before** the app script exists — that is the only reason there is no flash of unlocked content (§7). A credential, not a row |

**The switch is locked shut unless cloud sync is connected** (`localCanTurnOff()`). With no
cloud and no local storage, a reload starts blank and the work is gone — worse than
anything the switch prevents. Turning it on erases the `sparta.*` keys already on disk;
leaving them would make the switch a lie, and would resurrect a stale copy over the cloud
if it were ever switched back.

### Clearing data — `RESET_ROWS` / `spartaReset()`

Settings → **Clear data** is a checklist — **one tick per tab, in tab-bar order**, all six
on a single row — and only what is ticked is emptied. `RESET_ROWS` is the single table the
checkbox list, the handler and the tests all read.

Two consequences of keying it to tabs rather than stores:

- **The notepad has no tick.** It is a panel on Dashboard and Contributions, not a tab, so
  folding it into either would be arbitrary. `sparta.notes` therefore survives every
  combination and has to be cleared from the panel itself. `RESET_CLEAR` has no `notes`
  entry; add one alongside a tick if that changes.
- **Archives has a tick but no store.** `RESET_CLEAR.archive()` is a deliberate no-op so
  the list mirrors the tab bar and the id is reserved — when Archives gets data, that
  function is the only place that needs to learn about it.

Yearly Finance and Monthly Expense are **row filters, not keys** — they share one ledger
(`state.yf.txns`) and are told apart by `t.tab` (§0). Clearing Yearly alone leaves
Monthly's allocations pointing at bills that no longer exist; `normalizeYF()` already
detaches those, turning them back into ordinary Monthly expenses, so nothing lands in no
total at all.

Never touched by any tick, because they are credentials and preferences: `sparta.pinOn`,
`sparta.pinCode`, `sparta.fbConfig`, `sparta.fbSyncKey`, `sparta.fbOn`, `sparta.tabOrder`,
`sparta.ccy`, `sparta.fx`, `sparta.key`. `sparta.contrib.cadFixed` is also left set — it is
a migration marker, and clearing it would let a later cloud pull of already-CAD figures be
multiplied by the FX rate a second time.

**A clear defaults to this browser only.** Every persist path ends in
`cloudSaveDebounced()`, so without a guard a local clear would be pushed straight up and
take the cloud copy with it. `fbLocalOnly` suppresses that for the duration. It is
deliberately *not* `fbApplying` — that one means "we are applying cloud data", and
overloading it reads as a bug later. "Also clear the cloud" is a separate, explicitly
ticked box.

### Yearly Finance data shape
```js
state.yf = {
  txns: [{
    id, type:'income'|'expense', date:'YYYY-MM-DD', amt, desc, cat, who:'ABI'|'POO',
    tab:'yf'|'me',   // WHICH TAB OWNS THE ROW — see §0. Never guess this from the
                     // category name; both tabs may have a "Rent".
    allot,           // optional: the ID of the Yearly expense row this line is
                     // itemised into. NOT its category name -- a month can hold two
                     // bills under one name (a $1,000 Amex and a $500 PC card, both
                     // "Credit Bill"), and a name made them one shared pool, so each
                     // reported the pair's combined figure against its own amount.
                     // Resolve it with yfBillOf(t) / yfBillById(id); yfKidsOf(id) is
                     // every line filed against one bill.
    allotM,          // 'YYYY-MM' — the bill month it is filed under, which may sit
                     // in a different year than `date` (a December statement line
                     // on January's bill)
    mOnly,           // true for a month-only entry typed on Add Expense (no day picked)
    src              // optional: the statement source typed at import time
  }],
  planned: { '2026': {CategoryName: amount, ...} },   // per-year planned amounts
  start: { '2026': amount },                          // per-year opening balance (set in Settings)
  cats: { exp: [...15 default categories], inc: [...6 default categories] }   // user-editable
}
```
`normalizeYF()` (called on load and before every save-critical function) guarantees this shape exists even if a Firebase pull delivers a partial/corrupt object — **do not remove this guard**, it fixed a real crash (see §8).

### Monthly Expense data shape
```js
state.me = {
  rules: { 'merchant key': 'Category' },   // learned from user corrections, keyed by first 3 words of description
  imported: [ 'fingerprint', ... ],        // dedup fingerprints from CSV imports, capped at 5000
  chartCats: ['Groceries','Indoor Entertainment','Health/medical','General']  // default trend selection
}
```
Monthly Expense shares the **ledger** (`state.yf.txns`) but not the **category list**.
It has its own fixed `ME_CATS` constant; Yearly's `state.yf.cats.exp` is a separate,
user-editable list. Neither is ever written to from the other side. See §0 and §6.

### Archives data shape — `state.archives`, `sparta.archives`

One record per sealed year, newest first. A record is a **snapshot**, not a view: it holds
the figures it was taken with, and the ledger moving underneath it must not change them.
That is the whole point of the tab, and it is the thing to protect when editing anything
here.

```js
{ id, year, sealedAt, sealed,                 // sealed === year < this year
  stats:{ start, end, invested, moved, saved, offPaper, growth },
  entries,                                    // every row in the year, BOTH tabs
  entriesYf, entriesMe,                       // ...and the split, so the card can say which
  exp:[{c,v}], inc:[{c,v}],                   // category tables, biggest first
  mInc:[12], mExp:[12],                       // the month-by-month bars
  meInc:[12],                                 // Monthly income, counted in no total
  contrib:{ abiT, abiF, pooT, pooF },         // stored, NOT re-derived on render
  highlights:[{key,title,line,tone}],         // Yearly's cards, frozen
  byCat:{ cat:[12] },                         // Monthly's category grid
  dummy, edited }                             // both absent-means-false
```

`entries === entriesYf + entriesMe` always: `arcSnapshot` partitions the year's rows into
the two tabs exactly, and the meta line prints all three. A record that breaks the identity
reads "93 entries · 18 yearly · 22 monthly" on its own card, which is how the dummy
generator's drift was found.

`sealedAt` is **write-only** — stored by both `arcSnapshot` and `arcDummyRec`, read nowhere.
Nothing on a card says when the year was sealed. Left in because removing a stored field
from existing records buys nothing.

**Everything is computed by the functions the live tabs use** — `yfTxns`, `yfActual`,
`yfCats`, `yfHighlights`, `meMonthlyByCat`, `contributedBy`. `arcSnapshot()` swaps
`state.yfYear` in a `try/finally` rather than re-implementing "which rows belong to this
year", because two copies of that filter is exactly how an archive ends up disagreeing with
the year it came from.

Three things that have already bitten here:

- **`meMonthlyByCat(year)` wants a STRING.** It compares `key.slice(0,4) !== year`, so a
  numeric year matches nothing and the category grid comes back silently empty.
- **`yfCats(type)` is the CONFIGURED list, not the categories in use.** A row can carry a
  name that was renamed or dropped from the list afterwards; building the tables from
  `yfCats()` alone leaves that money out and the table stops adding up to the End figure
  above it. `arcSnapshot` unions the configured names with the ones the year's rows
  actually carry.
- **The contributions line is built and stored, not derived on render.** Contributions keep
  being added after a year is sealed, and an archive that quietly changes is not an archive.

### The year rollover — how a year gets sealed

Sparta is a static file: its code runs only while a tab is open, so "archive it on
31 December" cannot mean a timer. It means **on every load, seal any past year the ledger
holds that has never been sealed** (`arcAutoSeal()`, run from the Archives boot block).
Opening the app on 2 January seals the year that just ended; opening it for the first time
in March still seals it, and sweeps up 2024 and 2025 besides. **+ Add year** is the manual
route and seals *this* year with one press, no prompt.

**Nothing is deleted, ever.** Yearly and Monthly are already scoped to `state.yfYear`,
which is read fresh from the clock at load, so 1 January shows an empty year without
touching a row — and the Yearly tab's year selector still walks back into last year. An
archive is a COPY, not a move.

Three guards, each of which has a test that fails without it:

- A record with `sealed:true` is **final** and is never re-taken.
- A record with `edited:true` — set the moment the pencil corrects a figure — is never
  re-taken either, sealed or not. Without this, a hand correction is silently wiped on the
  next load.
- Only an **unedited preview** of a year that has since ended is re-taken and upgraded to
  sealed, because a preview never claimed to be the last word.

- **A deleted year stays deleted.** `arcAutoSeal` decides what to seal from the ABSENCE of a
  record, so without a tombstone a year the user deleted was rebuilt from today's ledger on
  the very next load — and rebuilt from scratch, losing the hand corrections that were the
  usual reason for deleting it. `sparta.arcDeleted` is a plain list of years
  (`arcBuried` / `arcBury` / `arcUnbury`); **+ Add year** lifts the stone, so deleting is
  respected without being irreversible. `Clear → Archives` buries every year it removes,
  because its confirm says "It cannot be undone" and one reload used to undo it.

`arcCarryStart()` then seeds the new year's opening balance from last year's closing one,
**only when this year has no figure of its own** — `now in state.yf.start`, not a falsy
test, so a deliberately typed `0` survives. It stays editable on the Yearly tab like any
other year's.

Two things it must refuse, and both are doors into the REAL ledger:

- **A dummy year is never carried.** `arcDummyRec`'s own contract is that no ledger row is
  read or written, but its `stats.end` is a deterministic five-figure number — 12 × ~6,400
  income less 12 × ~3,650 expenses on a $6k–$30k start. Pressing **+ Dummy year** twice and
  reloading used to write ~$50,000 of invented money straight into `state.yf.start[now]`,
  where it is the Yearly **Start** tile and the base of End, Saved and Growth. `arcAutoSeal`
  already skipped dummies; this is the other door to the same place.
- **`prev.stats` is guarded.** `normalizeArchives` only requires a `year`, so a truncated
  cloud write or a hand-edited record can arrive without `stats`. The deref threw, and the
  `try/catch` around the whole rollover swallowed it — silently skipping the SEAL as well as
  the carry.

**Both write through the real persistence path**, `automated(() => arcPersist())` and
`automated(() => yfPersist())`, not a bare `store.set`. A bare write left `state.updatedAt`
stale, so `fbRecheckOnWake()` compared it against the remote, the cloud won, and the year
that had just been sealed vanished again mid-session. `automated()` keeps the seal from
counting as a user edit, which is the distinction `persist()` already makes.

## Dashboard

### Closed positions (`state.sells`, `sparta.dash.sells`)

Sells used to be recorded **nowhere**: `confirmSell()` adjusted cash, dropped the holding,
showed the realised P/L in a toast and kept nothing. Everything sold before this shipped is
unrecoverable; the panel fills from the first sale after it.

```js
{ id, t,            // ms timestamp -- the date column
  sym, acct, qty,
  price, avg, ccy } // NATIVE price and average cost, plus the currency they are in
```

**Native figures only, never a converted total** — a record that bakes in today's exchange
rate is wrong tomorrow. Proceeds, cost and P/L are all derived at render time. The row is
written in `confirmSell()` **before** the holding is touched, because a full sale removes the
row and `h.avg` goes with it.

**The USD/CAD switch deliberately does not reach this panel.** A Wealthsimple account holds one
currency per holding: a `.TO` position settles in CAD and a US one in USD, so restating either
would invent a number that was never real. Rows use `fmtNat`; the tiles total **per currency**
and show two figures where both are present, never added together. A currency with no sales is
omitted rather than shown as a zero. Percentages are currency-free and always correct.
`natToBase()` and `fmt()` appear nowhere in `renderSells()`.

### Eye on Stocks

Split out of the shared notepad into `#eyePanel`, which is **Dashboard-only** — a watchlist
with live quotes says nothing on a TFSA/FHSA room tracker. The points stay shared and still
move between the two tabs with `applyView()`. `notes.stocks` was always a separate array from
`notes.points`, so nothing needed migrating, and `notes.text` (the old Strategy box) is left
in storage untouched — the field is gone, nothing deletes the value.

A row expands to three Finnhub calls (`/quote`, `/stock/profile2`, `/stock/metric`), **fetched
on expand and cached for the session**: the free tier is about 60 calls a minute and this is
three per stock, so fetching the list at boot would be rate-limited before the page finished
drawing. Figures are shown in the stock's own currency.

**`.TO` has no data on the free tier**, so for a Canadian holding the row shows the ticker, the
quote link and a sentence saying why. That is the *ordinary* result for this portfolio, not a
failure, and it has to read as deliberate. Note `quote.c === 0` is Finnhub saying it has no
such symbol, not a price of zero.

Expanding a stock is a **read**: it must never call `markUserEdit()` or `touchUpdatedAt()`, or a
tab left on the Dashboard would outrank a phone that was actually used — the data-loss path
closed in §4b/4c of `test-storage.js`.

### The broker mark

Two brokers, each holding a TFSA and an FHSA, so the account alone cannot say where a position
lives. `h.broker` is `''` (Wealthsimple, the default) or `'Q'` (QuestTrade), toggled by a button
to the left of the ticker. It is a **label**: it changes no total, no filter and no figure, and
adding a position under TFSA/FHSA is unaffected. Blank is not invisible — the box keeps its
width so tickers stay aligned whether or not a row is marked, and it is a real `<button>` so it
can be tabbed to. The grey is the `--text-dim` the "Other" account tag uses.

The optional **current price** field is gone from Add a position: a new holding starts at the
buy price with `manual:false` and is left to the live refresh, which is exactly what leaving
that field blank used to do.

### The four account cards

Four cards in a plain 2x2: TFSA, FHSA, Other and **POO's WS value**.

`Other` used to carry `grid-column:1/-1` and span the whole row, which made it read as a
different *kind* of thing rather than simply the third account. With a fourth card beside it the
span is gone and every account is the same shape. Other still hides itself when it holds nothing,
leaving three.

**`#pooCard` is a placeholder, deliberately.** Nothing writes to it, it is in no total, and the
account filter does not know about it — `state.cash` still has three keys. It reads zero, but
through `fmt()` like every other figure, so it follows the USD/CAD switch and shows `C$0.00`
beside the others rather than a bare `0`. Wiring it to real data is a separate piece of work;
until then the tests pin that it stays out of `state` and out of the hero total.

### Past sells: a window, not the whole ledger

A sell ledger only grows, so the panel shows **thirty days to today** by default, changed with
the two date boxes and the Search button. The range is a *view* preference and is deliberately
not stored: it costs nothing to set again, and persisting it would mean a sale could be missing
on the next load with no sign of why. A backwards range is swapped rather than showing nothing.

Two different empty states, because they mean different things: **nothing sold yet**, and
**nothing in these dates**. Showing the first to someone who has sold plenty would read as lost
data.

The Sells and Winners tiles were removed — a count of rows is readable from the rows.

**The table is a fixed five-slot grid: 20 / 20 / 25 / 25 / 10.** Chosen by hand after three
previews. `table-layout:fixed; width:100%`, every column's text left-aligned and starting exactly
on its slot edge — 0, 20%, 40%, 65%, 90%. Measured in the 384px right column, the text starts at
**1 / 77 / 154 / 249** against slot edges of 0 / 77 / 153 / 249.

| attempt | what it did | why it went |
|---|---|---|
| fixed proportions, stretched | gaps 19 / **83** / 58 | the slack piled into one boundary |
| natural width, centred | gaps 18 / 18 / 18 | even, but floating 25–239px inside the panel |
| full width, surplus to the last column | gaps 20 / 22 / 20 | ink still 10px in, ✕ 17px short |
| **five hand-picked slots** | starts on 0 / 20 / 40 / 65% | — |

**Why not five equal fifths.** That was previewed and rejected by measurement. A fixed grid lets no
column borrow from its neighbour, so content that does not fit is *clipped* rather than
accommodated — and the widest real row (`BRK.B · Other · 12345` with a six-figure profit) overflowed
a fifth by 18px. The two figure columns get 25% each, the label columns 20%, the buttons 10%.

**Three details that are each load-bearing:**

- **`padding-left:0` on every cell, not just the first.** A 20% slot puts the *cell edge* on the
  tick; 9px of cell padding then puts the *text* 9px past it. `padding-right` stays at 9px as a
  collision gutter — it cannot move a left-aligned column's text, and without it a column whose
  content fills its slot would touch the next one's.
- **That reset is declared AFTER the `@container` block.** Both selectors are `(1,1,1)`, so source
  order decides. Declared above, it lost at ≤370px and the first column sat 5px inside its slot.
- **The buttons need no pseudo-element.** With the grid left-aligned, `text-align:left` already puts
  the glyph at the box's left edge, which *is* the slot edge once padding-left is 0 — so `.rm` keeps
  a full 28px tap target and the mark still lands on the tick. A pseudo-element target was tried
  first (the way `.bk` does it) and only added 3px of overflow at 320px by hanging past the cell.
  `min-width:0` is still required: the ≤560px block sets `min-width:28px` on every `.rm`.

**Everything is left-aligned, which departs from `.htable` and from every other table here.**
Right-aligned money lines up on the decimal and is easier to scan down a column; that was offered
and declined in favour of the grid. The cost is visible at a wide panel — at 900px, where the
Dashboard collapses to one column, the row buttons sit ~68px inside the right edge because 10% of
798px is far more than a glyph needs.

### Amounts past four figures are shortened

`sellAmt()` is a three-step ladder, because a quarter of the panel will not hold a long figure:

| value | reads |
|---|---|
| ≤ 9,999.99 | `+$9,999.99` — exact to the cent |
| 10,000 | `+$10K` — no trailing `.0` |
| 10,400 / 10,450 | `+$10.4K` |
| 99,999 / 116,043 | `+$100K` / `+$116K` |
| ≥ 999,950 | `+$1.00M`, `+$1.62M` |

**The M branch starts at 999,950, not 1,000,000.** That is the exact point where the K form's one
decimal rounds to `1000.0`, and `+$1000K` sitting a pound short of `+$1.00M` reads like a bug.

`npBig()` already does a K at ≥1e3, but as `10.0K`, and it is shared with Eye on Stocks where market
cap and volume are pinned to that format — so the K is done in `sellAmt` rather than changing a
formatter three other call sites depend on. The M form is computed inline too; `npBig` is reached
only past a billion, for the B and T forms. **The summary tiles deliberately keep full precision**:
they have the room, and a headline total is worth reading to the cent. `sellAmt` is called from the
row and nowhere else.

### The ticker's grey sub-line has the same problem, and needed the same answer

`sellAmt` solved slot 4. Slot 2 holds the ticker *and* `ACCT · qty`, and got nothing — so a
quantity printed raw drew straight over the Profit % cell beside it. Measured in the 384px right
column, where slot 2 is **76px** and the account name alone is ~38px of it:

| sub-line | wanted | over the slot |
|---|---|---|
| `TFSA · 10` | fits | — |
| `Other · 12345` | fits | — |
| `FHSA · 1234.56` | 77px | **10.3px** |
| `FHSA · 0.12345678` | 95px | **28.5px** |

Fractional quantities are ordinary: `confirmSell` stores a `parseFloat` verbatim and `sellReverse`
writes `+(h.qty+dq).toFixed(8)`.

**Two parts, and both are needed.** `sellQty()` shortens the figure so real quantities fit — a whole
lot prints as itself to five digits then goes to K (`987654.321` → `987.7K`), a fraction keeps four
decimals (`0.12345678` → `0.1235`). `overflow:hidden; text-overflow:ellipsis` is the guarantee for
what still does not: at 76px even six characters can be a few pixels long, and a fixed grid clips
silently rather than growing. The exact figure is never lost — it is what the ✎ modal loads and what
every reversal arithmetic uses.

**Clip, not wrap.** A second line per sale is exactly what the `white-space:nowrap` on that element
was added to stop, and it is what *"does not go to another line"* rules out. The tests assert all
five rows stay the same height at nine widths, that nothing is painted outside its slot, and that
where the ellipsis fires it hides at most 16px — a tail, not a figure.

**Measure painted boxes, not `Range` ink, for this.** An element with `overflow:hidden` has a rect
equal to its own box, which is what can land on a neighbour; `Range.getClientRects()` ignores
ancestor clipping and reports an overlap that is not on screen. The same instrument also broke the
*wrap* detector, which counted rects — a clip produces several rects on **one** line, so the fixed
check counts distinct line **tops** instead.

**The fold is a container query, not a media query.** What decides this layout is how wide the
*panel* is, and that is not a function of the window: the same 1280px window gives this panel
382px in the right column and 684px in the left. `#sellsPanel{container-type:inline-size}` with
`@container (max-width:370px)` replaces two viewport bands — one for phones and one for the
901–1100px range that existed only because 1024px is the narrowest two-column case.

Two things that had to be measured rather than reasoned about:

- **Hiding the percentage cells used to need the `<col>` hidden with them.** With only the cells
  hidden the remaining cells mapped onto the wrong columns by position: the amount inherited
  `width:0` and the two buttons were handed 38%. Deleting the `<colgroup>` removed the trap
  along with the widths — with no `<col>` elements, hiding the cells is enough on its own.
- **A container query measures the content box**, so the threshold is compared against the panel
  minus its padding either side — 382px at 1280, not 428px.

**Fitting five columns into the narrow column.** Measured against the worst case it will really
meet: a four-digit quantity, a four-figure amount and a percentage. The date is day and month
over the year, so the column needs no more width than `04 Oct`; the account and quantity are
`white-space:nowrap`, since `FHSA · 8888` was wrapping under the ticker and costing a third row;
the headers are nowrap so `Profit` stays on one line; and the correct and undo buttons stack
rather than sitting side by side. When the **panel** falls under 370px the percentage column folds
under the amount — five columns cannot hold a four-figure amount *and* a percentage at phone width
(measured 328px of table in 248px of panel at 320px), and putting the percentage under the figure is exactly
what the holdings table already does with its P/L. Result: zero sideways scroll from 1440 down
to 320px — with `8px 5px` of padding below the container threshold, since four columns at `9px`
need 252px against the 248px a 320px phone leaves.

**The tests measure what was complained about, which has now been two different things.** An
assertion that short and long content gave identical column widths went when the fixed layout did
— it had passed three times over while the thing on screen got worse. The gap assertions that
replaced it are kept but narrowed to the width the panel is built for, and the primary assertion
is now **alignment**: the table's left and right edges match the summary tiles above it and the
footnote below it to within 1px, at every width, for three data shapes. Measuring against the
panel itself would pass on a table that merely happened to be as wide as the padding box, so it
is measured against the panel's other full-width children. That fails against the centred build
by 25–239px depending on the width. Alongside it: the row's buttons sit within 2px of the right
edge however wide their column gets (fails against the block-level flex), and the gaps between the
figures stay within 12px of each other at 1440 and 1280.

### A note wraps instead of disappearing

The notepad's rows were `<input>`, so a long point ran past the right edge and the rest was
simply invisible. They are `<textarea rows="1">` now, grown to their content by `npAutoSize()`.

Three things that needed care:

1. **scrollHeight counts padding but not the border**, while the height is border-box — setting
   one from the other leaves the box a border short and clips the last line's descenders. The
   difference is added back.
2. **A hidden element measures 0**, so a sizing pass that runs while the tab is off screen
   collapses every row to nothing. Hence the `offsetParent` guard and the second pass from
   `applyView()` when the tab comes back (bug class 14).
3. **Enter must still add the next point**, not a newline — a textarea would do the latter by
   default. `Shift+Enter` is left alone for anyone who does want a break.

`.np-row` aligns to `flex-start` so the bullet and the bin sit beside the first line rather than
floating in the middle of a grown row.

### An overdraft is announced, so the sentence has to be right

Reversing a credit can overdraw an account and that is allowed — refusing would make a real
correction impossible the moment the money had moved on. It is said out loud instead, by
`sellCashNote()`, in the toast from `confirmSellEdit` and `deleteSell`.

That note must use **`fmt`, not `money`**. `money()` strips the sign by design: it exists to be
wrapped by `signed()`. Called bare on a figure it has just proven negative, the one sentence whose
whole job is to announce an overdraft announced a credit — `TFSA cash is now C$412.00` in the same
toast that had just correctly said `−C$1,200.00`, while `#cashT` two inches away read
`C$-412.00` because it uses `fmt`. The same slip was in the Settings → Dashboard-shortcuts
`Set … available balance` confirm, on the figure its own `Math.abs(cur)>0.005` guard admits as
possibly negative, in a dialog that calls itself irreversible. Both now use `fmt`, so the note is
the **same string** the Available-balance panel shows, to the character — which is what the test
asserts.

### Correcting a past sell

A wrong quantity or price used to be permanent, and it was wrong in **two** places: the
history line *and* the portfolio. `sellReverse(rec, q2, p2)` puts both right.

```
dq = rec.qty - q2            // > 0 shares come back, < 0 more leave
cash[acct] += natToBase(q2*p2 - rec.qty*rec.price, rec.ccy)
dq > 0 and the holding exists  ->  avg = (avg*qty + rec.avg*dq) / (qty+dq);  qty += dq
dq > 0 and it is gone          ->  re-create it at rec.avg, rec.ccy
dq < 0                         ->  qty += dq, average untouched, remove at zero
rec.qty = q2; rec.price = p2            // rec.avg is NEVER rewritten
```

**`rec.avg` is the cost basis of the shares that were sold**, and no correction touches it —
it is what the P/L is computed from, and those shares cost what they cost.

**It checks before it writes.** Selling more than is held is refused with the holding, the
cash *and* the record all untouched; a half-applied correction that had already moved the cash
would be worse than the original mistake.

**Delete is the same path with `q2 = 0`**, then the record is dropped: the sale is undone, not
merely forgotten.

Two limits, both deliberate:

- **Overdrawing is allowed.** Reversing a credit whose money has since been spent takes the
  balance negative, and the toast says so. Refusing would make a real correction impossible
  exactly when it is most needed.
- **Re-averaging is not perfectly reversible.** If shares were bought in between at another
  price, the returned shares blend in at `rec.avg` — correct going forward, but not the number
  that existed before the sale. That is average-cost accounting, not a bug. 300 at 133.3333
  plus 100 back at 100 gives exactly 400 at 125, and the test asserts that figure.

The dialog is `#sellModal` reused, with `sellMode` switching `sellHolding` / `updateSellPreview`
/ `confirmSell` between selling and correcting, plus one extra summary row the sell path hides.
`closeSell()` resets the mode — otherwise the next ordinary sale would run the correction branch.

### Three layout faults, and what caused each

- **A long watched name moved the whole page.** `.grid` was `1.6fr 1fr`; `1fr` means
  `minmax(auto,1fr)` and that auto floor is the content's **min-content** width, so one long
  company name in Eye on Stocks took the columns from 684/428 to **572/561**. The name was
  already ellipsised — an ellipsis caps the drawn text, not the floor the grid measures. Fixed
  with `minmax(0,1.6fr) minmax(0,1fr)`.
- **The ↗ dropped to its own line** in a narrow column (the first cell is 93px at 560px and
  73px at 390px). `.sym` is now `white-space:nowrap`, with the sub-line free to wrap; the table
  already sits in `.tscroll`, so a cell that needs room scrolls sideways like every other wide
  table here.
- **The broker mark pushed every ticker right**, because it was inline. It is now absolutely
  positioned in the first cell's 10px left padding, so the ticker sits exactly where it did
  before the mark existed and the mark lands flush with the "H" of *Holdings*.

Three things that mark had to get right, each found by measuring:

1. **Anchor it to the ticker, not the cell.** A table cell is vertically centred by default, so
   offsetting from the cell dropped the mark 9px below the ticker as soon as another cell in
   the row was taller. It hangs off `.sym` at `left:-10px`.
2. **Keep the padding at 10px on narrow screens.** The rest of the row tightens to 6px there;
   the gutter cannot, or the glyph is clipped.
   The mark also needs the **same 6px gap the quote arrow has** (`.qlink{margin-left:6px}`), so it
   sits at `left:-16px` — 10px of glyph plus that gap. `.tscroll` would clip the extra 6px, so the
   scroller is given `padding-left:6px` with a matching `margin-left:-6px`: it will now show 6px
   further left while the table does not move a pixel. Measured: the ticker stays 33px from the
   panel edge, and the gap reads 6px on both sides of it.
3. **Grow the hit area, not the box.** 10px wide is unhittable, and widening it would push the
   ticker back out, so a `::before` with negative insets gives ~14x39 at no layout cost.

### Each panel keeps its side

A panel belongs to a column and stays there, moving only up and down as its neighbours grow.

| left | right |
|---|---|
| Hero | Account stats |
| Holdings | Available balance |
| Eye on Stocks | Add a position |
| | Past sells |
| | Notes |
| | Import holdings |

**This replaced a version that placed panels by measured height**, putting each in whichever
column was shorter. That filled the page edge to edge but left a panel's column unfixed — Past
sells could sit left one day and right the next as the holdings list grew — and predictability
was judged worth more than density.

**The cost is known and accepted.** With Past sells on the right the right column runs about
**950px past the bottom of the left** at 1280px (left 1012, right 1964), so there is an empty
strip under Eye on Stocks. Moving Past sells — the largest panel at 491px — to the left would
close it to 30px; that was offered and declined. The strip is the trade, not a regression, and
the tests therefore do **not** check balance.

Because nothing depends on a panel's height any more, the `ResizeObserver` and the `resize`
listener the balancing needed are gone with it, along with the largest-first assignment and the
swap pass. What is left is two static lists and `place()`, which touches the DOM only where it
is already wrong — a no-op after the first call, which is what makes the panels feel nailed
down. There is no breakpoint branch: at ≤900px the grid collapses to one column and the lists
simply stack.

Two things still earn their keep. `applyView()` hands the notepad to `#contribView` and back, so
there is one real move left — hence the caret guard in `dashLayout()`, and the call from
`applyView()` that puts the notepad back between Past sells and Import holdings. Notes takes the
right column's width on Dashboard and is full width on Contributions, where `#contribView` is a
plain block.

### What crosses from Yearly and Monthly into an archive, and what does not

An archive is a **summary**, not a copy of the ledger, and the line between the two is easy
to move by accident. Pinned in `test-archives.js` §10 against a year where every answer is
hand-computable.

The asymmetry is the thing to understand. `yfTxns()` ends in `t.tab!=='me'`, so **everything
derived from it is Yearly-tab only** — `mInc`, `mExp`, `exp`, `inc`, `entries`, every figure
in `stats`, and the highlights. Monthly reaches the card through **exactly one field,
`byCat`**, and through no total at all.

| from | carried as | notes |
|---|---|---|
| `yf.start[year]` | `stats.start` | |
| Yearly rows | `stats.end/saved/invested/moved/offPaper/growth` | End = start + Yearly income − Yearly expenses |
| Yearly rows | `mInc` / `mExp`, twelve months each | allocations excluded from `mExp` |
| Yearly rows | `exp` / `inc`, per category | a category off the configured list is **kept** if money is against it; a configured one with nothing against it is dropped |
| Monthly rows | `byCat`, category × 12 | allocations included, under the **bill's** month; `Bill Payment` excluded, as on the Monthly tab |
| Contributions tab | `contrib` | read at seal time and stored, because contributions keep being added afterwards |
| computed | `highlights` | stored whole, not re-derived |

**Left behind, each one deliberate:**

- **The budget** (`yf.planned[year]`). The highlights were computed from it at seal time, but
  the figures are gone, so a sealed card can never show budget against actual again.
- **All row-level detail** — no dates, descriptions, amounts or who. A summary by design.
- **The configured category lists** (`yf.cats`), so a category that was set up but never used
  leaves no trace.
- **`me.rules`, `me.imported`, `me.chartCats`** — settings rather than data for that year.
  `chartCats` especially: the trend's category choice must not be frozen into the record.

**Three things that were wrong here, and how they were closed:**

1. **`entries` counted Yearly rows only.** A year with 8 Yearly and 8 Monthly rows sealed as
   `entries: 8`, on a card whose own body showed a grid built from the other 8. It now counts
   every row in the year, and `entriesYf` / `entriesMe` keep the split, so the card reads
   "Sealed · 16 entries · 8 yearly · 8 monthly". Records sealed before this keep their old
   number — an archive is a snapshot — and re-archiving the year corrects it.
2. **A Monthly *income* row reached nothing.** `yfTxns()` excludes `tab==='me'` and
   `meMonthlyByCat()` keeps expenses only, so it was in neither `mInc` nor `byCat` nor any
   total. It is now carried in **`meInc`** (twelve months) and stated under the grid, with
   its figure, only when there is some. It is deliberately **not** folded into `mInc`: End
   models a bank balance driven by the Yearly tab, and moving it would make the archive
   disagree with Yearly. Worth knowing that **the Monthly tab also hides these rows** —
   `meTxns()` filters to expenses — so the archive is now the only place that money is
   visible at all. Neither Monthly row-creator can make one (both hardcode `type:'expense'`),
   so it takes an import or an older file.
3. **The card described two pots of money and did not say so.** Monthly spending appears in
   the grid and in no total above it, which is the Yearly model working as intended rather
   than a bug — but nothing on the card said as much, so the two halves looked like they
   should add up. The grid now carries a line: *detail inside the figures above, not spending
   on top of them.*

Both notes use `.ay-bnote` and set **no colour, size or leading of their own**. `#archiveView
p` is an id selector and beats a class, so all prose on this tab is already on one spec;
declaring them again would lose silently and leave two specs claiming one role.

### Tuning the Archives colours by hand

Eleven variables on `:root`, together, so they appear when you inspect `<html>` and can be
edited live in DevTools. **Everything else is derived from them** — nothing about the card,
the bars or the year numerals carries a second copy of a colour.

| variable | what it does | default |
|---|---|---|
| `--arc-bar-in` | the income bar | `var(--yf-inc)` — Yearly's blue |
| `--arc-bar-out` | the expense bar | `var(--yf-exp)` — Yearly's orange |
| `--arc-card-a` | expanded card, gradient stop 1 (top-left) | `rgba(74,110,255,.22)` |
| `--arc-card-b` | expanded card, stop 2 (middle, 46%) | `rgba(52,86,200,.17)` |
| `--arc-card-c` | expanded card, stop 3 (bottom-right) | `rgba(130,165,255,.10)` |
| `--arc-card-sat` | how hard the card saturates what is behind it | `185%` |
| `--arc-yr-col` | the year numerals' colour | `#fff` |
| `--arc-yr-hi` | the year's gradient level at its lit peaks, **open** | `87%` |
| `--arc-yr-lo` | the year's gradient level at its troughs, **open** | `41%` |
| `--arc-yr-hi-row` | the same, for a card that is merely **listed** | `95%` |
| `--arc-yr-lo-row` | ditto | `52%` |
| `--arc-yr-edge` | the hairline outline around the glyphs | `34%` |
| `--arc-yr-angle` | which way the sheen runs across them | `168deg` |

The bars' lit top, translucent body and rim are mixed FROM the two bar colours with
`color-mix()` in `#archiveView`. **They used to be hardcoded `rgba`, which meant changing
the bar colour did nothing** — the frosted fill ignored it. Tune the *look* (how light the
top, how sheer the body) with the percentages in `#archiveView`; tune the *colour* on
`:root`.

**The three gloss percentages are `39 / 62 / 48`** — lit top, body alpha, rim. They started
at `52 / 46 / 62`, which read as glass floating above the card; this is about three fifths
of the way from there to a matte bar, so the bars still have form but sit *on* the surface
rather than over it. Two things learned by rendering the range rather than reasoning about
it: the three must move **together**, because they are one material and sliding the body's
alpha alone stops the bar reading as a single object; and below roughly `43 / 56 / 52` the
change is not visible at all on a card this dark, so the useful steps are large.

**The year numerals are a gradient clipped to the text**, so what reads as glass is the
gradient's *level*: `--arc-yr-hi` where it catches the light, `--arc-yr-lo` where the card
shows through. Raise both and it goes solid white; lower both and it dissolves into the
card; widen the gap and the sheen gets harder. The six stops in `.ay-yr` are mixes of
`--arc-yr-peak` and `--arc-yr-sheer` (derived in `#archiveView`) at the percentages where
each one used to sit between `.41` and `.87`, so the *shape* of the sheen lives in the rule
and its *strength* on `:root`. Keep the colour white unless a tinted year is wanted — the
stops once mixed cool greys (`#E2E8F1`, `#CBD4E1`, `#B0BBCC`) and read muddy rather than
sheer.

**A listed card's year is brighter than an open one, deliberately.** Open, the numerals sit
on glass with a blue card behind them, so sheer troughs read as glass. Shut, there is no
glass behind them at all — only the page — so the same alphas read as grey. `.ay:not(.open)
.ay-yr` therefore swaps in the `-row` pair. The derivation of `--arc-yr-peak`/`--arc-yr-sheer`
had to **move from `#archiveView` onto `.ay-yr`** to make that work: a custom property is
substituted on the element that *declares* it, so peak and sheer resolved on the ancestor
inherit down already fixed and an override of `hi`/`lo` further in does nothing at all.
Declared on the same element the override targets, the cascade settles `hi`/`lo` first and
the two ends follow. Measured both states: shut reads `.95/.52`, open `.87/.41`, and one card
opening leaves the other alone.

**Every card stop needs an alpha.** `--arc-card-a/b/c` are `rgba`, and a value written
without one — `rgb(36 65 119)` — is fully opaque, so the glass stops being glass wherever
that stop dominates. The alpha is load-bearing, not decoration: see the shade-drift note
below before raising it.

`tests/check-yr.js` measures all of this — it diffs the numerals against the previous build
and then moves each knob to prove it is wired. It is a hand-run diagnostic, not part of
`run-all.sh`. Two things it had to learn the hard way: **freeze the animations first**, or
the decorative waves move between two screenshots and ~20 levels of noise look like a
result; and `getComputedStyle` leaves `color-mix()` **unresolved** inside
`background-image`, so a regex over it finds nothing and every assertion built on it passes
vacuously (bug class 18 again). Resolve colours through a probe element's
`background-color` instead.

### How an Archives card is built visually

**One sheet of glass, not four.** The card is a single frosted surface; the header is the
only thing raised off it. Boxing each section turned one card into a stack of four, so the
sections are told apart by a hairline (`.ay-sec + .ay-sec`) and a single heading style
instead. **Highlights is the one exception** — it is commentary rather than figures, so it
keeps a pane of its own (`.ay-hlbox`), one pane around the whole list rather than one per
point.

Three measurements the whole body is built from, and nothing should introduce a fourth:
heading `margin-bottom:12px`, section gap `24px`, column gutter `22px`.

**The card's shade must not depend on what else is open.** A card looked light alone and
rich when a second one was open beside it. **Two explanations were offered and both were
wrong**, which is the part worth remembering:

1. *viewport position against the fixed `.archivefield` art* — disproved: the top card holds
   the same position either way, yet its own pixels moved;
2. *the translucent background letting the backdrop through* — disproved: neutralising the
   blend alone took it from 7.56 to 0.38 with that line untouched.

The cause is **`mix-blend-mode:plus-lighter` on `.ay-yr`**, which blends against the
backdrop root `backdrop-filter` establishes, so the numerals — and the compositing around
them — moved with whatever was behind the card. Pixel-diffing the top card alone against
the top card with another open:

| | mean | max |
|---|---|---|
| as shipped | 7.56 | 25 — the reported bug |
| blend neutralised | **0.55 – 0.96** | 12 – 22 on isolated glyph edges |

`.ay-yr` is now `mix-blend-mode:normal`, and its fill is **pure white at varying alpha**
rather than the cool greys it carried before (`#E2E8F1`, `#CBD4E1`, `#B0BBCC`) — those were
why it read muddy rather than glassy. With the card behind now blue, **the alpha is the
glass**: peaks at `.87` keep it reading white, troughs at `.41` let the blue through. If it
needs tuning, move the alphas, not the colour. It keeps its gradient, clip and bevel; what it
loses is reacting to the backdrop. **The Option B tint is untouched and must stay that
way** — the colour was verified identical to B afterwards, to 0–1 per channel.

Opaque backgrounds were built and measured as an alternative and are **rejected**: they do
stabilise it, but they flatten the card, because the variation across it *is* the art
showing through, and three gradient stops cannot reproduce an image.

**Every `<defs>` id in a bar chart is suffixed with the archive's id.** Two open cards each
emitted `arcGi` / `arcGo` / `arcGlow`, and `url(#arcGi)` resolves to the FIRST match in the
document — so the second card's bars were painted with the first card's gradients. Harmless
only because both cards carry identical tokens; it would break the moment they did not.

**`+ Dummy year`** sits left of `+ Add year` and fabricates a complete, sealed-looking
record — `arcDummyRec(year)` — without reading or writing a single ledger row. It exists to
look at the layout with several years on screen. Three things make it safe:

- the record carries `dummy:true`, and **`arcAutoSeal()` steps over it**, so opening the app
  cannot replace test data with real figures;
- the card says `Dummy · test data only` in amber, so a fabricated year can never be read as
  a sealed one;
- the figures come from `Math.sin` seeded on the year, not `Math.random`, so a year always
  renders identically and two years cannot coincide.

Each press walks back from the newest free year, so presses accumulate rather than fight
over a slot. Clear data → Archives removes them like any other record.

**Only `.ay.open` carries glass.** A collapsed card is a flat `rgba(255,255,255,.022)` with
no `backdrop-filter`, so it is unaffected by any of the above — and it is harder to read
wherever the backdrop's light sweep crosses it. Known, not yet addressed.

**Highlight colours are keyed on what the card SAYS**, via `ARC_HL_TONE`. The `tone` field
`yfHighlights()` emits is too coarse on its own — "Over budget" and "Biggest expense" are
both `exp`, and only the first is a warning. Five colours:

| | tokens | cards |
|---|---|---|
| alarm | `--hl-alarm` red | `deficit`, `over`, `climb` |
| spending | `--hl-spend` amber | `peakExp`, `oddExp`, `topCatExp`, `bigTx` |
| good news | `--hl-good` green | `peakInc`, `lowExp`, `bestSave`, `under`, `topCatInc`, `oddInc` |
| neutral | `--hl-info` blue | `rate`, `who` |
| contributions | `--hl-contrib` teal | the stored contributions line |

`arcSnapshot` keeps each card's `key` for this. Archives sealed before it existed carry no
key, so `arcHlTone()` falls back to `tone`.

**The money pair is `--arc-in` / `--arc-out`, and they ALIAS Yearly's `--yf-inc` /
`--yf-exp`** — the same blue `#38BDF8` and orange `#F97316`, pointed at rather than copied,
so the two tabs cannot drift apart. The `-hi` stops (`#91DBFB` / `#FCB27F`) are those two
mixed 45% toward white, for the bar gradient only.

An earlier note here said *not* to use Yearly's tokens on this panel. That was wrong, and
the trail is worth keeping: cyan/red, emerald/crimson, turquoise/magenta, lime/vermilion and
jade/gold were each built and measured before it became clear the hue was never the problem.

**The surface was the problem, not the palette.** Four separate palettes were rendered and
measured before this was understood. The glass behind the chart samples at **hue 218–222**
— it is blue, not the indigo it looks — and swings **×1.77 in luminance** across one panel
(`#0D1E3B` at its darkest, `#2D457A` where the specular streak crosses). Two consequences:

- every cyan, teal, turquoise and jade tried was a *neighbour* of the background, 20–40°
  away, so it sat in the surface rather than on it;
- no fixed bar colour can hold contrast across a ×1.77 swing — it reads on the left and
  washes out on the right, which is what "dull" and "off track" actually were.

A plate under the chart was built and measured as the fix — `.ay-mid` with a flat dark
background — and it worked: swing **×1.77 → ×1.24**, worst-case contrast **6.64 → 10.58**
(income) and **2.93 → 4.67** (expense), where "worst" is each bar against the *lightest*
point of the surface it sits on.

**It was then removed by request**, because it boxed a section inside a body that is
deliberately one uninterrupted sheet. The numbers above are therefore what the chart
*could* have; what it has is 6.64 / 2.93 on a surface that swings ×1.77. That is an
accepted trade, not an oversight — do not re-add the plate as a "fix" without asking.

What carries the bars instead is independent of the surface, and must not be removed:
**full opacity**, a **vertical gradient** from the `-hi` stop, and a **glow in each bar's
own hue**.

`fill-opacity:.92` was muting every bar by 8% before the glass reached it; a flat mid-tone
fill on a lit surface reads as a painted rectangle however well the colour is chosen. Those
three — full opacity, the gradient, the glow — are what make these bars read. Do not remove
them in the course of changing a colour.

**The 12-month trend draws ONE line**, for one category chosen with radios in the gear
(`sparta.arcChartCat`, a device preference — see the rollover rules above for why it is not
in the record). Default `Groceries`, falling back to the year's biggest category when the
ledger has no such name. Four overlapping lines turned the year into something to decode
rather than read.

### Archives housekeeping

`RESET_CLEAR.archive()` empties the records and **does not touch the ledger** they were
taken from — an archive is a copy, so losing it loses the snapshot and nothing else.
`archives` rides in `corePayload()` / `applyPayload()`, so a phone sees the same sealed
years. Rendering is one delegated listener on `#arcList` guarded by `box.dataset.bound`;
the cards are rebuilt wholesale on every render, so anything bound per-card would both die
with it and stack up.

### `normalizeYF()` / `normalizeME()`
Both are idempotent shape-repair functions. Call them defensively at the top of any new function that reads `state.yf`/`state.me` before the data is guaranteed initialized (e.g. right after a Firebase pull, or in any new Archives function that touches historical transactions).

---

## 3. Tab Navigation

Six tabs: `dash`, `contrib`, `yearly`, `monthly`, `archive`, `plan`.

```js
const TAB_DEFAULT = ['dash','contrib','yearly','monthly','archive','plan'];
```

- **`applyView(view)`** (~line 2897) is the single router. It shows exactly one view container, toggles body theme classes (`dash-view`, `contrib-view`, `yearly-view`, `monthly-view`, `archive-view`, `plan-view`), locks the currency/account selectors on every tab except Dashboard, forces CAD on Contributions, and calls `render()`.
- **Tab order is user-configurable** (Settings → drag chips or ▲▼). `tabOrder()` reads `sparta.tabOrder` from storage, falls back to `TAB_DEFAULT`, and self-heals if a tab is added/removed from the default list later. `applyTabOrder()` physically reorders the DOM buttons via `appendChild`.
- **The app opens on whichever tab is first in the configured order** — `applyView(tabOrder()[0]||'dash')` runs at boot. It does **not** remember the last-viewed tab across reloads (that was removed deliberately per user request).
- Each of Yearly Finance and Monthly Expense has its own year/month selector in the tab bar (`yfYearWrap`, `meMonthWrap`), shown only while that tab is active.

**If adding Archives functionality that needs a year/month selector, follow this same pattern**: a `<div class="yearbar" id="archiveXxxWrap">` toggled via `applyView`, not a new top-level nav element.

---

## 4. Firebase Sync — read this before touching anything sync-related

This has been the single most bug-prone area of the project. The current design, as of build 26n–26p, is the result of three rounds of real bugs found via multi-browser simulation. **Do not revert to timestamp-only comparison.**

### Config lives in the file, not in Settings
Near the top of the second `<script>` block, clearly marked:
```js
const FIREBASE_ENABLED = false;
const FIREBASE_CONFIG = { apiKey, authDomain, databaseURL, projectId, ... };
const SYNC_KEY = "";
const FINNHUB_KEY = "";   // optional, for live stock prices
```
Settings only exposes: on/off toggle, Test connection, Push, Pull, "How do I set this up?", "What is stored?". No credential input fields exist in the UI — this is intentional, per explicit user instruction.

### Cloud shape
```
sparta/<SYNC_KEY>/core                     → { holdings, cash, contribs, yearly finance, pin, updatedAt, ... }
sparta/<SYNC_KEY>/history/<YYYY-MM-DD>/<ts> → [ALL, TFSA, FHSA, Other]   (compact array, one node per day)
```
Per-day history writes replaced full-blob writes specifically to cut Firebase bandwidth (~99.7% reduction, measured). **Never go back to re-uploading the entire history array on every snapshot.**

### The connect/merge algorithm (`fbConnect`, ~line 2733)
On load, before any startup code runs:
- `BOOT_HAD_LOCAL_DATA` — computed by inspecting raw localStorage directly, **before** any migration/normalize function can fabricate a timestamp
- `bootStamp` — `state.updatedAt` frozen at the exact moment of load

Decision table:
| Cloud has data | This browser has data | Action |
|---|---|---|
| Yes | No | **Pull only. Never push.** |
| Yes | Yes, cloud ≥ local | Pull |
| Yes | Yes, local > cloud | Push |
| No | Yes | Push (seed empty cloud) |
| No | No | Do nothing |

### Read-only until a real edit happens
```js
let fbUserEdited = false;
var fbBooting = true;   // var, not let — read across the whole app before its own declaration executes
```
`persist()` only calls `markUserEdit()` (which unlocks writes) if `!fbBooting && !fbApplying`. `fbBooting` flips to `false` only after the initial connect attempt resolves (or after an 8s failsafe timeout). **This means page loads, price refreshes, and startup migrations can never write to Firebase — only genuine user actions can.** This was the fix for a critical bug where opening the app in a fresh/incognito browser would silently overwrite real cloud data with an empty local state.

### A local-only clear parks this tab's cloud writes

`Clear → this browser only` sets `fbLocalOnly` for the duration of the clear, and that was not
enough. `lastCoreJSON` still held the **pre-clear** payload, so the next ordinary `persist()` in
that tab — one holding, one cash move, one sell — saw a payload that differed from it and did
`fbDB.child('core').set(...)` with the emptied `holdings`, `cash` and `sells`. The confirm the user
agreed to says the opposite:

> This clears them in this browser only — the cloud copy is left alone, so a reconnect will pull
> them back.

That held only if they reloaded before touching anything. Worse, the result was a cloud state no
code path intends: `history/` is only wiped by `cloudPushAll()`, which runs on the `alsoCloud`
branch, so the cloud ended up with empty holdings and intact history.

**The guard now stays up for the life of the tab**, and the sync status says so rather than going
quiet — a tab that has silently stopped syncing is worse than one that has been cleared. Parking
also stops `fbRecheckOnWake()` pulling the copy back and undoing the clear the moment the tab
regains focus, so it protects the clear in both directions. **Settings → Pull from cloud is not
gated by it** and is the way back without a reload.

### `sparta.updatedAt` decides who wins a reconnect

`fbConnect` picks a winner with `remoteStamp(remote) >= localStamp`, where `localStamp` is
`state.bootStamp` — the timestamp this browser had **on load**, frozen so startup
migrations cannot fabricate a fresh one. The cloud wins ties.

Every store that can hold user data calls `touchUpdatedAt()`: `persist()`, `yfPersist`,
`mePersist`, `planPersist`, `notesPersist`. **All five, not one.**

**An automated save is not a user edit.** `automated(fn)` raises `fbAutomated` for the
duration, and `persist()` then writes to disk without touching `updatedAt` or calling
`markUserEdit()`. Used by the 60-second price refresh and the hourly history compaction.
Without it a tab left open all day re-stamped itself every minute, so on its next connect
it outranked a phone that had genuinely been used at lunchtime and pushed its stale ledger
over the top — nothing the user did had changed, yet the browser claimed otherwise. Same
principle as `fbBooting`: an automatic action must never masquerade as a deliberate one.
History still reaches the cloud, by its own per-day `cloudSavePoint()` path. It used to be bumped by
`persist()` alone — Dashboard and Contributions — which meant an evening of Yearly work
never moved the stamp, and a trivial Dashboard change on another device outranked that
evening and overwrote it. If you add a sixth store, it calls `touchUpdatedAt()` too.

`BOOT_HAD_LOCAL_DATA` reads `localStorage` **directly**, not through `store`, and that is
deliberate: with keep-data-here switched off it finds nothing, sets `localStamp = 0`, and
the cloud wins unconditionally — exactly right for cloud-only mode.

### Known limitation, by design
**No live listener.** Firebase is read once on connect, not watched continuously. Two devices open simultaneously will not see each other's changes until reload. Last-writer-wins, no merge. This was an explicit trade-off (user confirmed they don't need real-time multi-device sync) — do not add a live listener without discussing bandwidth/conflict implications first.

### SDK loading — do not reintroduce a race
`loadFirebaseSDK()` loads `firebase-app-compat.js` then `firebase-database-compat.js` **strictly sequentially** (second script's creation is chained off the first's real `onload`, not a fixed timer). An earlier version used a hardcoded 150ms delay between the two script loads, which silently failed on slower connections since the second script could execute before `firebase` existed as a global. Fixed with a proper `Promise` chain + a 12s timeout.

---

### A tab left open overnight — a real data-loss incident, and what now stops it

**What happened.** A laptop tab was left open and the machine slept. That evening a phone
added five rows, which went to Firebase correctly. Next morning the laptop woke and those
five rows were gone from the cloud — **with nobody touching the laptop.**

**Why.** Three things lined up:

1. There is **no live listener**, so a tab open since yesterday still holds yesterday's
   ledger and cannot know another device moved on.
2. `fbUserEdited` is **sticky for the life of the tab**. An edit made yesterday morning was
   still authorising writes a day later.
3. `persist()` called `cloudSaveDebounced()` **outside** the `fbAutomated` guard. The
   earlier `automated()` work stopped a background save from *winning* a merge by leaving
   `updatedAt` alone — but it never stopped it *writing*, and `core` is `set()` wholesale.

So the 60-second price timer resumed on wake, `persist()` ran, the sticky flag let it
through, and that tab's stale ledger replaced the phone's work. No interaction required.

**The fix, both halves:**

- **`if(!fbAutomated) cloudSaveDebounced();`** Nothing is lost by holding back:
  `coreHoldings()` strips live prices, so an automated save has nothing new in `core`
  anyway, and history points go up by their own path (`cloudSavePoint`, from `snapshot`).
- **`fbRecheckOnWake()`** on `visibilitychange` and on a bfcache `pageshow`. A tab that has
  been asleep asks the cloud before it is trusted again, and pulls if the cloud is newer.
  It only ever pulls — an older remote is left alone. `cloudSaveDebounced` re-arms while a
  check is in flight, because the write is the destructive direction and must not race it.

**The lesson worth carrying:** *not winning a merge* and *not writing* are different
guarantees. A guard that only touches the timestamp leaves the wholesale write intact.
`test-storage` §4b pins both directions — an automated save writes nothing even with the
edit flag stuck on, **and** the identical change made by a person still syncs, so the check
cannot pass by breaking sync altogether.

---

## 5a. The design scale — snap to it, do not style beside it

An audit across all six tabs (2026-10-01) found that one role — the small uppercase
label — had been implemented twenty-odd times at six sizes with letter-spacing from
.04em to .26em, alongside five corner radii, five panel paddings and five heading specs.
None of it was a decision; it accumulated. The tokens at the top of `:root` are now the
only values, and **new work belongs on the scale rather than beside it**.

| role | token | value |
|---|---|---|
| micro label (dense cards) | `--fs-micro` | 9.5px / 700 / `--ls-label` |
| label (standard) | `--fs-label` | 10.5px / 700 / `--ls-label` |
| lede (above a hero figure) | `--fs-lede` | 11.5px / 600 / `--ls-lede` |
| panel title (sentence case) | `--fs-title` | 15px / 600 / .02em |
| panel eyebrow (uppercase) | `--fs-eyebrow` | 12.5px / 700 / `--ls-label` |
| fine / dense / body / input | `--fs-fine` `--fs-dense` `--fs-body` `--fs-input` | 11 / 12 / 12.5 / 13.5 |
| panel / card radius | `--r-panel` `--r-card` | `var(--radius)` 22px / 14px |
| panel padding | `--pad-panel` | 22px |

Three things to know before changing any of it:

- **`--fs-dense` is a deliberate step, not drift.** A thirteen-column table cannot carry
  reading-size type without wrapping. It is the one place 12px is correct; everything
  prose-shaped belongs on `--fs-body`.
- **`--r-panel` aliases the pre-existing `--radius`.** Two tokens for one shape is exactly
  the duplication the pass removed — do not reintroduce one.
- **`label.dropzone` / `label.skeu-drop` opt out of the caps rule on purpose**, because a
  drop target is a sentence. Stated in the stylesheet rather than left as a silent override.

**Yearly was the biggest outlier**: 15px uppercase section headings where Monthly,
Archives and Settings all used ~12.5 for the identical role, and a third label size again.
The colour classes beside them (`.yf-h-exp` / `.yf-h-inc`) are untouched — there the colour
*is* the information.

**Archives was audited separately on the same day**, because a tab can drift inside itself
even once the global scale is in. It held **22 off-scale font sizes, 24 text colours, 6
radii and 8 gap values** — and had re-invented five greys and two whites that were all
approximations of `--text` / `--text-dim` / `--text-faint`. After: **zero off-scale sizes**,
neutral text on the three tokens, three radii (control 10 / card 14 / the 2px accent rail),
and gaps on a 4px rhythm — 0 / 4 / 8 / 12.

Two stated exceptions in that tab, both deliberate:

- **`.ay-s` keeps `gap:2px`.** A micro label and the figure it names are one unit; the
  rhythm's smallest step reads as two separate things.
- **Amounts are pure `#FFF`**, one step brighter than `--text`. That is emphasis, not drift.

The three display steps — `--fs-figure` 15px, `--fs-display` 30px, `--fs-year` 62px — exist
because a figure is not body text but still has to come off a scale. Archives previously had
14.5 / 30 / 62 sitting beside no system at all.

**`var()` resolves in SVG presentation attributes** in this engine — verified by measuring
computed `fill` on all 29 `<text>` nodes after the fold, since a silent failure there would
have turned every axis label invisible. Do not assume it; re-measure if the charts change.

`tests/audit-design.js` re-runs the audit and prints how many distinct specs are in use per
role. It is a diagnostic, not a test, so it is not in `run-all.sh`. When a count there
climbs, something was styled beside the scale.

## 5. Visual Themes (per tab, deliberately distinct)

### The Settings drawer is a two-column card grid

**The frame and the scroller are two elements, deliberately.** `#drawer` (`.panel.drawer`)
is the frame: `padding:18px` on all four sides, `position:relative`, and it never scrolls.
Inside it `.drawer-grid` is the CSS grid — `repeat(2,minmax(0,1fr))`, `gap:9px`,
`align-content:start` — and it carries `max-height:calc(75vh - 36px); overflow-y:auto`.
The subtraction is the frame's own padding, so the whole block still lands inside 75% of
the screen.

Splitting them is not tidiness, it is what makes the rim light possible: an absolutely
positioned ring inside a scroll container **scrolls away with the content** (bug class 16). The cap is stated rather than aimed
at, because the same markup is 70% of a tall desktop screen and 130% of a laptop one; the
grid is what keeps most screens from needing the scrollbar at all, by halving the height of
the small sections instead of squeezing them.

**Why a grid rather than more trimming.** Seven sections were using five different layout
systems (`.fbrow`, `.reset-line`, `.hform`, `.taborder-line`, `.basegrid`) separated by
`<hr>` rules, so there was no repeating rhythm for the eye to lock onto and every section
carried identical weight. An earlier pass made the panel *shorter*, which is not the same
as *composed* — it removed breathing room without adding structure, which is why it then
read as congested. Two-up rows buy back the room that padding and a real type scale need.

Every section is a `<section class="set-card">`; the `<hr>` rules are gone, because the
cards do that job. `.set-card.wide` spans both columns, and the running order is fixed so
the flow is deterministic:

| Card | Span | Why |
|---|---|---|
| App lock | 1 | one row, with its buttons on the card floor |
| Yearly starting balance | 1 | two rows |
| Tab order | **2** | six pills and the reset on one line |
| Dashboard shortcuts | **2** | keeps the four controls on one line |
| Cloud sync | **2** | a 60/20/20 grid, two rows deep |
| Clear data | **2** | eight items on one line |

Under 760px it collapses to one column and `.set-card.wide` drops back to `grid-column:auto`.

**The gaps were halved, then taken back up by a quarter.** Halving them
(grid 14→7, frame 16→9, card 14/16→11/12, heading 11→6, inner gaps 10→6) took the content
**696px → 580px** and got the panel under the scrollbar. The ×1.25 pass after it
(grid 7→9, card 11/12→14/15, heading 6→8, inner gaps 6→8) put it at **650px** with the
frame's even 18px — which fits from about an **870px-tall window** up rather than 800px.
That trade was made knowingly: the panel reads as one block with room to breathe, and the
windows it costs are ones where the 75% cap was close to binding anyway. `test-storage`
§2c pins `content <= 660`. **Below ~870px of window the cap is itself the binding
constraint** and a scrollbar is unavoidable — that is the cap doing its job, not a layout
fault, so do not chase it by trimming further.

**The rim light.** `.drawer.open::after` is a conic gradient clipped to a 1.5px band by two
masks composited apart (`mask-composite:exclude`) — that paints the *border* rather than the
box, which a gradient background cannot do. It sweeps because the angle lives in a
**registered** custom property (`@property --orbit{syntax:'<angle>'}`); an unregistered
`--var` is a string to the animation engine and would jump from 0 to 360 rather than sweep.
There is a `@supports not` fallback that parks it, and it honours
`prefers-reduced-motion`. It is on `.drawer.open` rather than `.drawer` so nothing animates
behind a closed panel (bug class 8).

**The three Cloud sync buttons sit at 36px**, matching Set PIN, via `.syncgrid>.btn
{align-self:center}` with `.sg-left{align-self:stretch}`. They are grid items in a two-row
grid whose row heights are set by `.sg-left` spanning both, so the default `stretch` made
them ~50px tall — taller than every other button in the drawer for no reason anyone chose.

**Clear data goes last**, where a destructive control belongs, and it no longer carries a
warm border tint — being last says it better than colour did, and `.set-card.danger` is
gone with it. The amber stays on the **Cloud too** tick alone, which is the only control
here that reaches past this browser into the Firebase copy.

**The two paired cards fill to the same floor.** They are grid items, so they *already*
stretch to equal height — which is exactly why asserting `heightA === heightB` proves
nothing and why `test-storage` §2d measures the gap under each card's last child instead
(see bug class 14). The filling is what needed building: `.set-card` is a flex column,
App lock's `.pin-actions` takes `margin-top:auto` to sit on the floor, and Yearly's
`.hrows` takes `flex:1` with `justify-content:space-between` so its two rows spread over
whatever height the row hands it. Without those, App lock trails off into ~9px of dead air
at 820px wide.

**Live prices is no longer a card.** It was a whole section carrying one fact, so it now
reads as `Live prices (Finnhub)  Yes — live` / `No — …` in a `.sec-aside` on the right half
of the Cloud sync heading, with its setup prose folded into that card's help. Both its
buttons went: *Get a free key* was an external link the help text already covers, and
*Refresh prices now* went with it — prices still refresh every 60s and on load. **Deleting
a control means deleting its handler**; `$('refreshNow').onclick` was left behind on the
first pass and threw `Cannot set properties of null` at boot, which stops the whole init
script and leaves the drawer half-built (bug class 15).

**Cloud sync is a 60/20/20 grid** (`.syncgrid`), two rows deep. `.sg-left` spans
`grid-row:1/3` down the 60% column and holds *both* status rows — the connection and
keep-data-here — inside one dark container with a hairline between them, because they are
two halves of one fact rather than two unrelated strips. Test connection takes the
remaining 40% on row 1 (`grid-column:2/-1`); Push and Pull take 20% each on row 2. The old
`.sync-actions` flex-quarters rule is gone.

Three rules make the cards work and are each load-bearing:

- **`.drawer .set-card .fbrow` is flattened** (no border, background or padding). A box
  drawn inside a box reads as clutter, and flattening gives back the padding, which is most
  of what the cards cost in height.
- **`.drawer .set-card .fbrow>div:first-child` is `flex:1 1 auto;min-width:0`** and
  `.row-actions` is `flex:0 0 auto`. The buttons are fixed-size; the label is the part that
  can give. Without this the label held its width, the actions wrapped underneath, and a
  half-width card ended up with its two buttons stacked over a column of dead space.
- **One control height, 36px**, across `.drawer .btn`, inputs, selects, `.reset-row`,
  `.taborder-row` and `.keepdata`. Pills sat at ~34px, buttons ~38 and inputs ~40, and that
  ragged edge was a real part of the untidiness.

Two patterns do the rest of the work, and new sections should follow both:

- **`.sec-head`** — heading, optional `.sec-badge`, and a small `.sec-i` button. Every
  instructional paragraph is a `<p class="note sec-help" id="helpX" hidden>` revealed by
  its button (`data-help="helpX"`). One delegated listener on `#drawer` handles all of
  them, so a new section needs no wiring. The button carries `aria-expanded`.
- **A quiet heading.** `.sec-head h3` is an 11.5px uppercase eyebrow at `--text-dim`, not
  the 15px display type it used to be. This makes *more* hierarchy, not less: the heading
  names the card and then gets out of the way, leaving the row titles as the loudest thing
  inside it.
- **One line per section where it fits.** Clear data puts its six tab pills, the cloud tick
  and the button on a single flex line (`.reset-rows` is `display:contents` so the pills
  join their parent's line rather than forming a nested box). The pills deliberately match
  `.taborder-row`, with a checkbox where Tab order puts its position number, so the two
  lists read as one family. They carry `flex:1 1 auto`, so they **stretch to fill** the
  line with `#resetGo` (`flex:none; min-width:104px`) on the end, the slack shared in
  proportion to each name so "Contributions" stays wider than "Plan" without either
  truncating. **Size the checkbox explicitly** (`width:15px;height:15px;min-height:0`) —
  `.drawer input{min-height:36px}` is a blanket rule and it was sizing the *checkbox*
  inside each pill, which is the real reason these stood 42px tall against Tab order's 35px
  when they were supposed to be the same pill. Dashboard shortcuts pairs each amount
  with its own button in `3fr 2fr 3fr 2fr`, i.e. 30/20/30/20. Cloud sync uses an explicit
  grid rather than flex ratios — see `.syncgrid` above.

**Instructions live in the help panel, not in `alert()`.** `fbSetup` and `fbInfo` were two
popups holding the Firebase setup steps and the stored-shape rundown; both now read as
prose under the Cloud sync `i`, where they can be scanned rather than dismissed. Anything
similar should go the same way rather than adding a button.

**Removed as redundant:** *Clear holdings* (Clear data → Dashboard does it) and *Clear old
history*. The latter trimmed the oldest 20 snapshots off a list `compactHistory()` already
prunes hourly — every past day collapses to one closing point, and `snapshot()` caps the
list at 4,000, which is about eleven years at one point per day.

`.sec-i` is in the 560px tap-target rule, so it keeps a 28px hit area on a phone.

**Scrollbars are glass everywhere**, not the browser's white: `*{scrollbar-width:thin;
scrollbar-color:rgba(255,255,255,.20) transparent}` plus a `::-webkit-scrollbar-thumb` at
`rgba(255,255,255,.15)` with `border:3px solid transparent;background-clip:content-box` for
the inset. It is global rather than drawer-scoped, so every scroller in the app matches.
The thinner bar gives content ~3px more width — enough to move layout pixels, which is why
`test-mobile` §8 compares ribbons against each other rather than remembering numbers
(bug class 12).

**Chips that fill:** Income and Expense on Yearly fill with `--yf-inc` / `--yf-exp` and go
near-black, the same idiom as `.seg button.active.poo`. Both segs carry it — `#yfModeSeg`
in the year bar and `#yfFilterSeg` by the transactions table — since one filled and one not
reads as a bug. **`.seg button` has `transition:all .2s`**, so a test reading
`getComputedStyle().color` straight after a click gets a mid-interpolation value; wait it
out (this cost a real debugging detour — see bug class 11).

| Tab | Theme | Notes |
|---|---|---|
| Dashboard | Glassmorphism, aurora backdrop | Original design |
| Contributions | Glassmorphism | Teal/violet |
| Yearly Finance | Glassmorphism, deeper blur | `#yearlyView .panel` — 24px blur |
| Monthly Expense | iOS-style ultra-transparent glass | `#monthlyView .skeu-panel` (class name is legacy from an earlier skeuomorphic design, now glass — 40px blur, radial highlights, refracted rim) |
| Archives | **Minimal, flat, indigo `#8B93F8` accent** | No blur, no shadow, 1px hairlines. **This is the theme to extend when building Archives out** — do not add glassmorphism here, it was deliberately made distinct |
| Plan | Teal glass over `#071520` | `.plan-skin`, with a `.planfield` backdrop of drifting wave bands and planning motifs |

**Yearly's ribbon is lengthened as ONE object and dissolves at its tail.** All 64 paths end
at `x=1400` in local coordinates, so before this they all stopped at the same place and it
read as a cut. Two additions, and the paths themselves are untouched:

```
transform="scale(1,1.27) rotate(48 980 60) translate(760,0) scale(1.145,1) translate(-760,0)"
                                           ^ pivot the stretch at the paths' own start ^
```

- The inner `scale(1.145,1)` runs **after** the rotate, so it stretches along the ribbon's
  own axis rather than the screen's. `scale(1,1.27)` is unchanged: it is in the parent
  space, post-rotation, and is what gives the vertical reach. The ribbon now reaches **81%**
  down from 71%.
- **The pivot is load-bearing.** A bare `scale(K,1)` works about the origin and slid the
  whole ribbon right (left edge 660 → 711px at K=1.10). Pivoting at local `x=760`, the
  paths' own start, means only the far end travels and the start does not move at all.
- The tail fade is a `<mask>` with a `userSpaceOnUse` gradient on an **inner** `<g>`, so it
  resolves after the rotate and fades along the ribbon. On the outer group it would fade
  along the screen axes instead — which dims the layer near the bottom of the window and
  leaves the hard end exactly where it was.

**A failed attempt worth not repeating:** extending each of the 64 paths along its own exit
tangent. Every path leaves at a different heading (endpoints alone span `y = -57 … 238`), so
extrapolating them independently makes them **stop being parallel offsets of each other** —
they splay into a fan with widening, uneven gaps. The nesting *is* the effect. Anything that
touches the paths individually pulls them apart; `test-mobile` §7 now asserts all 64 carry no
transform of their own, which is what keeps that from coming back.

Each tab has an animated SVG background field (`.tickerfield`, `.cashfield`, `.financefield`, `.monthlyfield`, `.archivefield`, `.planfield`) toggled via body class, opacity-faded in/out over 0.7s. Yearly, Monthly and Archives also carry a fluid wave layer (`.wv-yf`, `.wv-me`, `.wv-arc`); Yearly's is stretched `scale(1,1.27)` ahead of its rotate so it reaches ~70% down the viewport without moving sideways. **Fading a field out is not enough — each also needs `animation-play-state:paused` when hidden** (bug class 8). Icons drift slowly (`tkdrift` keyframe, 30–38s cycles). If Archives gets real content, consider adding a matching `.archivefield` icon set (vault, ledger, filing cabinet motifs already partially exist — check `#archiveField` in markup).

**Each holding carries an open-in-a-new-tab arrow** to that ticker's quote page.
`quoteHref(sym)` builds it from `quoteBase()`, which is `sparta.quoteUrl` or
`https://ca.finance.yahoo.com/quote/` when unset, and strips then re-adds the trailing
slash so `.../quote` and `.../quote/` resolve alike. The base is editable on the Dashboard
beside Import holdings.

Three things it has to keep doing:

- **`rel="noopener noreferrer"` on every one.** `target="_blank"` without it hands the
  opened page a `window.opener` back into this one.
- **The scheme is checked separately from `new URL()`.** That constructor happily accepts
  `javascript:` and `mailto:`, and a `javascript:` href behind a `target="_blank"` anchor is
  not a thing to leave in the page. A rejected value must also leave the previous base
  standing rather than blanking it.
- **It is a device preference, not portfolio data** — in `STORE_DEVICE` beside `sparta.ccy`
  and `sparta.tabOrder`, so it is not namespaced per database and Clear data never takes it.
  The trade is that it does not follow you to another browser, same as the currency.

**The Dashboard chart carries a dot per point and reports its value on hover.**
`compactHistory()` already keeps exactly one closing point per past day, so on 1W / 1M /
All every point *is* a day end — the data needed nothing. Three things make it work:

- **Dots are zero-length paths, not `<circle>`s.** The SVG is `viewBox="0 0 640 190"` with
  `preserveAspectRatio="none"`, so x and y scale **independently** and a circle renders as
  an ellipse — about 10% wide, which nobody notices on one end-of-line dot and everybody
  notices on thirty. A zero-length path with `stroke-linecap:round` draws a dot of diameter
  = stroke-width, and `vector-effect:non-scaling-stroke` measures that width in **screen**
  units, so it stays round at every panel width with nothing to recompute on resize.
- **Hover is a nearest-point lookup over one transparent `<rect>`**, not a listener per dot.
  1D is today's raw intraday snapshots — one a minute with a tab left open — so per-dot hit
  targets would be unusable and dots themselves are suppressed above 40 points.
- **The handlers bind once, to the wrapper.** `drawChart()` replaces `svg.innerHTML` on
  every render *and* every 60s price refresh, so anything bound inside it dies each time and
  re-binding stacks up: measured at **36 listeners after a dozen redraws** with the guard
  removed. `dashPts` / `dashXof` / `dashYof` are module-level and refreshed by each draw,
  which is what lets the handler outlive the markup it reads.

The tooltip formats through `fmt()`, so it cannot disagree with the hero figure above it,
and a point taken **today** is labelled with its time rather than called a close. Every
redraw hides it first — a tooltip surviving a range switch would be a plainly wrong number
sitting on screen. **A day the app was never opened has no snapshot and so no point**; the
line spans the gap rather than inventing a value for it.

**`input[type=date]` is not a text box and must be told so.** iOS Safari renders it as a
native control: it ignores most of the shared padding, sizes itself to its own idea of the
content, centres the value, and lets its min-content push past its grid column. On Yearly's
add-transaction form that meant a date field shorter than the Type select beside it and
spilling over the card's right edge. Three things fix it, all needed:

- `-webkit-appearance:none;appearance:none` plus `text-align:left`, to put it back under the
  same box rules as every other field;
- **`min-width:0` on the input itself**, not only on its `.hform` grid cell — the cell rule
  stops the *column* being pushed wide, but the control's own min-content still overflowed it;
- **an explicit `height:calc(1.25em + 24px)`** (and `+ 22px` in the `<=560px` block, where the
  padding drops to 10). Even with the native appearance off it keeps ~2px of intrinsic content
  height that no pseudo-element rule reaches — `::-webkit-date-and-time-value` and
  `::-webkit-calendar-picker-indicator` were both measured and neither moved it. The `em`
  tracks whichever font-size regime applies (14px, 13.5px, or the 16px used to stop iOS
  zooming on focus), so only the padding constant needs restating.

`line-height:1.25` is now stated on `input,select,textarea` for the same reason: left at
`normal` it resolves from each control's own font metrics, which is how three fields in one
grid ended up three different heights. **`test-mobile` §9 carries a written limit** — the
height and appearance checks fail against the unfixed file, but the overflow one passes
either way, because Chromium's date control has a far smaller min-content width than iOS
Safari's and cannot reproduce it. That case is only confirmable on a device.

**`min-width:0` is the fix for text escaping a grid, and it is needed at EVERY width.**
A grid item defaults to `min-width:auto`, so its min-content can push a `1fr` column past its
share. A pasted URL offers no break opportunity, so its min-content *is* the whole string:
the column grows to fit it and any `overflow:hidden` + `text-overflow:ellipsis` on the child
never gets the chance to engage. Plan's `.pl-row` had exactly this — `.pl-nt` and `.pl-nm`
already carried the ellipsis, and a note ran **462px past the row's right edge at 1360 wide**.
The `@media(max-width:560px)` block had carried `min-width:0` since the phone pass, which is
why it only ever showed on a desktop. It is now on `.pl-row>*` and `.pl-nmrow` unconditionally.
**When a truncation rule appears not to work, suspect the container before the rule** — this
is the third component to hit it, after `.hform` and `input[type=date]`.

**The Yearly monthly chart's axis rounds up to the next 1,000** — `Math.ceil(maxM/1000)*1000`,
with `maxM` floored at 1,000 so an empty year does not collapse. It used to start at 5k and
**double** until it cleared the tallest bar, which meant the only tops on offer were
5k / 10k / 20k / 40k: a $7,237 month was drawn against a 10k ceiling and used **72%** of the
height it had, making the graph look flatter than the numbers were. It now uses 90%. The
midpoint gridline is `top/2` and follows along, so an odd thousand gives a half-thousand
label (`$4.5k`) — that is fine and deliberate, not a rounding bug. `test-yf-highlights` §8b
pins the boundaries (7,237 / exactly 8,000 / 8,001 / a tiny year) and measures the bar's
fill, and every one of those checks fails against the old doubling.

Color tokens used across Yearly/Monthly for financial meaning (reuse these, don't invent new ones):
- Income / Start: `--yf-inc` teal-ish, blue
- Expense / End: `--yf-exp` orange
- Invested: `#4ADE80` · Moved else: `#E55959` · Saved total: `#06B6D4` · Off paper: `#D98D4C`

---

## 6. Category System — two separate lists

**They are not shared.** A name may exist on both tabs and it is still two different
categories. See §0 for why, and guard it: anything keyed on the category *name* alone
will do the wrong thing the moment both tabs have a "Rent".

### Yearly Finance — `state.yf.cats`, user-editable
- **Add**: validated (non-empty, ≤30 chars, case-insensitive dedup)
- **Rename**: rewrites `cat` on every **Yearly** transaction using the old name, across
  all years, and the `planned` amounts. It has **nothing to repoint** — `allot` holds the
  bill row's `id`, so renaming the category it sits under cannot break the link. (When
  `allot` held the *name*, a rename orphaned every allocation: the bill lost its note and
  the money landed in no total.) Monthly rows sharing the name are untouched.
- **Delete**: blocked if a **Yearly** transaction uses it. A Monthly row of the same name
  does not block it and is left alone.
- **Deleting a bill row** (`yfDelete`) names how much Monthly itemised into it and
  **detaches** those rows, turning them back into ordinary Monthly expenses. Orphaning
  them would leave their money in no total anywhere.

Default expense categories (`YF_EXP`, 15): Food, Credit Bill, Health/medical, Home, Transportation, Personal, Grocery, Misc, Travel, Debt, Other, Education\Tuition, Custom category 2, Investment, Other Bank.
Default income categories (`YF_INC`, 6): Gift/Stocks, Paycheck, Bonus, Temp, US/CA Support, Other.

### Monthly Expense — `ME_CATS`, fixed

Monthly Expense has its **own** 13-category list (`ME_CATS`), A–Z and entirely separate from Yearly's — Dining Out, Fees/Subscription, General, Groceries, Health/medical, Household supplies, Indoor Entertainment, Other, Outdoor Entertainment, Shopping, Taxi/Rental, Transit, TV/Phone/Internet. It is the target for both the CSV categoriser and Add Expense. A keyword waterfall (`ME_KEYWORDS`) drives the categoriser.

A **fourteenth** category, `Bill Payment` (`ME_BILLPAY`), is offered on the pickers after
those thirteen but is deliberately **not** in `ME_CATS`: it is not spending. `ME_NONSPEND`
lists it and `meIsNonSpend(c)` is the single test every chart, the month total and the
category filter consult — scattering that check is how a non-spend category leaks onto a
graph. `meIsMonthlyCat(c)` asks the combined question ("is this Monthly's at all?").
See §0 for what it is for. `ME_PAYMENT` routes card-payment wordings into it on import;
`ME_EXCLUDE` still drops bank transfers outright.

The list is **fixed**: it is a constant in the file, not user-editable, and it is never written to from Yearly nor read from it. See §0 for why.

### Monthly Expense specifics

- **Import Statement** and **Add Expense** are full width, one under the other. Add
  Expense is `.me-addform`, two rows of three — *Amount / Description / Allot to*, then
  *Add expense / Contributor / Category* — which halves the height it used to take.
  The chip beside *Add to expenses* names the month being filed into.
- **An import will not commit without a bill.** "Allot all to" starts on none, which used
  to file a whole statement as loose expenses. `meImpGate()` now disables the button and
  shows an amber reminder naming which of the two things is missing: the month has no
  Yearly expense to itemise into, or it has one and none is chosen. `meApplyImport()`
  refuses as well, so the gate is not UI-only.
- **Statement source** is free text, stored as `row.src`, shown as a tag beside the
  `→ bill` tag. There is no sign override — auto-detect reads the convention off the file.
- **"Allot to"** offers only the Yearly expenses that exist for the month being filed into
  — **one option per bill row**, valued by its `id` and labelled `description — $amount`
  (`Credit Amex — $1,000`). They used to be merged by category, so two cards billed in July
  offered a single option and both rows then reported the pair's combined itemisation
  against their own amount. The manual form follows its own Month picker; the importer
  follows the tab's month. It is scoped to `tab!=='me'`, so a Monthly row can never be
  offered as something to itemise into. This is the **only** thing that crosses the tabs.
- **Pairing on Add Expense**: a Monthly category and a bill may be set **together** (what
  the charge was, and what paid for it — the same pair an import writes). A **Yearly**
  category together with a bill is refused; the bill already is a Yearly category, so the
  row would be filed against Yearly twice. At least one of the two is required.
- **The two graphs describe habits**, so they carry `tab==='me'` rows only — a Yearly bill
  appears in the list but on neither graph. The top bar labels are upper-cased and take the
  same `meColor()` the trend chart draws each line in.
- **Import dedup** (`state.me.imported`, fingerprints capped at 5000) is built from
  Monthly's rows only; including a Yearly bill let one swallow an identical CSV row.

### Migrations that run on load

Each is idempotent and safe to leave in place — they repair ledgers written by older builds.

| Where | What |
|---|---|
| `normalizeYF()` | backfills `who`, `allotM` from the row's date, drops the retired `derived` flag, and backfills `tab` by row shape |
| `normalizeYF()` — `allot` repoint | rewrites a name-keyed `allot` to the bill row's `id`. Where one month held two bills under the same name, **the larger takes them** (nothing records which was meant; re-point by editing the row). One naming a bill that no longer exists is **detached**, same as `yfDelete` does, rather than left in no total. Runs *after* the `tab` backfill, which still reads the old shape |
| `meTagImported()` | second stage of the `tab` backfill, using the import log, which only Monthly has loaded |
| `meRecoverImportCats()` | re-derives the category of imported rows a middle build saved without one, keyed on the import log so a deliberate uncategorised note is never swept up |

---

## 7. PIN Lock

Full-screen gate (`#pinGate`), shown only if `sparta.pinOn === 'true'` and `sparta.pinCode` exists (checked synchronously in a tiny inline script right after `<body>`, before the main app script runs — this prevents any flash of unlocked content).

- **Stored as a plain 6-digit code**, not hashed. This was a deliberate reversal from an earlier SHA-256 hash design — the user wants to be able to read/reset the PIN directly in the Firebase console (`core.pin.code`) since there's no "forgot PIN" recovery flow in the UI anymore (removed on request).
- PIN travels in `corePayload()` under `pin: {on, code}` and applies on any cloud pull.
- It's explicitly a **privacy screen, not encryption** — documented as such in Settings copy. Don't oversell it as security in any new UI copy.
- Three animation phases cycle on the lock screen (rain → grow → store money, 10.5s loop) using the same color tokens as the Yearly Finance stat cards.

### The keypad was the one place double-tap zoom bit

Reported as *"entering the same number key fast zooms you in"*, and it was literal. `#pinKeys` is a
grid of plain buttons and `#pinDots` holds **six** of them, so a repeated digit — `112233`, or just
`111111` — is two taps on the **same** key inside Safari's double-tap window, which Safari reads as
*zoom in here*. `#pinGate` is `position:fixed; inset:0; z-index:9999`, so you land zoomed into an
overlay with nothing to pan and no way out, mid-unlock.

**No JS change could have fixed it.** The keypad's only input path is a delegated `click`, so the
gesture never reaches the app. The fix is one CSS rule:

```css
html{touch-action:manipulation}
a,button,label,summary,input,select,textarea,[role="button"]{touch-action:manipulation}
```

`manipulation` is the narrow instrument: per spec it permits panning **and** continuous pinch
zooming, and gives up only double-tap zoom plus the legacy ~300ms tap delay — so the keypad also
stops feeling laggy, which is half of why people tap it twice. It is deliberately **not** `none` and
**not** `pan-y`; either would take pinch with it, and pinch is the only way to read `.arc-svg`
(`min-width:620px`), `.me-matrix` (`840px`) or the sideways-panning body at ≤560px on a phone.
Verified: `.tscroll` still reaches its full 150px scroll extent under the rule.

`touch-action` does not inherit — the UA intersects it down the hit-test chain — so the `html` rule
alone already covers a tap landing in the 16px gutter between two circular keypad buttons. The
element list is restated because Safari has a history of not honouring a root-only declaration, and
because a declaration *on* the element is the only thing `getComputedStyle` can see (`html`'s value
reads back as `auto` on a button), which is what the test asserts.

**Three things deliberately not done, each with a test defending it:**

- **The viewport meta is byte-identical.** `maximum-scale=1` would close iOS zoom-on-focus with no
  visual change at all, but **Android Chrome honours it for pinch too** and would silently kill
  zooming there. §10 of `test-mobile.js` asserts the meta never gains it.
- **Pinch is not blocked.** Removing it fails WCAG 1.4.4, and the two charts above are already wider
  than a phone.
- **No JS.** The instinct is to `preventDefault()` a fast second `touchend` — but that suppresses the
  synthesized `click`, and a PIN of `111111` would then register as `111`. A test taps the same key
  five times and asserts five dots.

**iOS zoom-on-focus is a separate mechanism and is NOT addressed here.** It fires when focus lands on
a control under 16px. Measured at ≤560px: 71 controls, 28 under. But `<select>` and
`input[type=date]` open picker wheels and never zoom, which removes 19 of those — including the six
inline `font-size:13px` selects (so no `!important` is needed) and `#sellFrom`/`#sellTo` at 12.5px.
Only 16 keyboard-raising fields genuinely qualify, and closing them costs 3–4px of height each. A
blanket 16px was measured and rejected outright: it takes the From/To row from 13px of content past
its card to **66px**.

---

## 8. Recurring Bug Classes — check for these before shipping any change

These have each caused real, shipped bugs in this project. When making changes, actively guard against them:

0. **A name used as an identity — now fixed, and worth keeping fixed.** `allot` used to
   store a Yearly *category name*. Rename, delete and the year boundary were three faces
   of that one weakness, each found separately; the fourth was the one that finally forced
   the rewrite — two bills under one name in one month became a single pool, and each
   reported the pair's combined itemisation against its own amount. `allot` now holds the
   bill row's **`id`**, resolved through `yfBillOf(t)` / `yfBillById(id)` / `yfKidsOf(id)`.
   **Do not reintroduce name matching** for anything that identifies a row. A category name
   is a label the user can change and can legitimately reuse; only `id` is identity.

1. **Silent `str.replace()` no-ops.** A string-match edit that doesn't find its target fails silently and leaves stale code + a handler bound to a nonexistent element — which then **aborts the entire init script**, taking down unrelated features. Always `grep -c` to confirm a replacement landed before moving on.
2. **Temporal Dead Zone crashes.** A `let`/`const` referenced before its own declaration line executes (common when one part of init calls a function defined later in the same script) throws and kills everything after it. Several critical flags (`fbBooting`, `legacyFbFound`) are declared with `var` specifically so they're hoisted and safe to reference early. Follow this pattern for new cross-cutting flags.
3. **Partial-object crashes after a cloud pull.** `store.get(key, default)` only applies the default when the key is *entirely absent* — a partial object from a wiped/edited Firebase record bypasses the default and crashes downstream code expecting a full shape. This is why `normalizeYF()`/`normalizeME()` exist and are called defensively in multiple places, not just once at boot.
4. **Currency conversion creeping into CAD-only tabs.** Grep for `state.fx`, `toBase(`, `rate()` in any new Contributions/Yearly/Monthly/Archives code — none of these tabs should reference them.
5. **`min-width:auto` on a grid or flex item.** An item's min-content can push a `1fr`
   column past its share, overflowing the container with nothing to scroll. It has bitten
   Dashboard, Plan and (at 320px only) the Yearly transaction form, where a date input's
   min-content pushed two columns to 248px inside a 243px box. Add `min-width:0` to grid
   children that hold inputs.
6. **Stacking contexts.** A parent with `position:relative;z-index:N` scopes its children's
   z-index. Hit three times — the Plan aurora, the trend-filter popover the chart painted
   over, and the Yearly panels. Fix with matching specificity, not a bigger number.
7. **A test selector that matches nothing passes.** The mobile sweep selected `main *`;
   there is no `<main>` in this file, so it silently passed on every tab at every width
   while proving nothing. Any sweep that iterates a collection should assert the
   collection is non-empty first — `test-mobile.js` §8 does.
8. **`opacity:0` does not stop an animation.** The per-tab backdrop fields need an explicit
   `animation-play-state:paused` when hidden, or every tab's animation runs at once.
9. **A destructive action that quietly reaches the cloud.** Every persist path ends in
   `cloudSaveDebounced()`, so anything that empties local state pushes that emptiness up
   and destroys the cloud copy too. Clearing data defaults to this browser only, behind
   `fbLocalOnly`. Any new bulk operation needs the same guard, and its own dedicated flag
   rather than borrowing `fbApplying`, which means something else.
10. **A label that outgrows what the code does.** "Reset all data" cleared Dashboard and
   Contributions and nothing else, for as long as it took Yearly, Monthly, Plan and Notes
   to be built around it. When a store is added, grep the *reset* and *export* paths as
   well as the render paths — those are the ones with no visible symptom when missed.
11. **Measuring a value that is still animating.** `getComputedStyle().color` read straight
   after a click returns a value part-way through `transition:all .2s`, which cost a real
   debugging detour on the Income/Expense chips: the background looked applied and the text
   colour looked ignored, from one declaration block. Same shape as `scroll-behavior:smooth`
   making `window.scrollTo` measurements read mid-scroll. Wait out the transition, or read
   the rule rather than the computed value.
12. **A measurement pinned to remembered pixels rather than to the property.** The Yearly
   wave test asserted `left === 657 && right === 1346`, which quietly also asserted "the
   viewport is exactly this wide" — so thinning the scrollbar by three pixels failed it,
   with nothing about the wave having changed. It now measures the same ribbon with the
   stretch removed and asserts the horizontal delta is zero, which is the claim being made.
   Sibling of bug class 11: assert the relationship, not a snapshot of the numbers.
13. **A fixture pinned to the calendar rather than to "today".** `test-plan.js` used four
   literal 2026 dates with exactly one of them in the past — true right up until the clock
   reached the second one, at which point the suite failed one morning with nothing about
   the app having changed. Anchor date fixtures to offsets from today, and compute them in
   the page so they match `isoLocal()`'s timezone rather than the runner's.
14. **A measurement taken while the element is `display:none`, or of a value the layout
   pins anyway.** Two shapes of the same mistake — an assertion that cannot fail. Everything
   in the Settings drawer reads 0×0 until it is opened, so a layout assertion there passes
   without meaning anything (the sibling of bug class 7); `test-storage.js` §2b opens the
   drawer and asserts the boxes are real before trusting a single position. The subtler
   shape: two cards in one grid row **always** stretch to equal height, so a
   `heightA === heightB` check for "these cards end level" holds however the content
   behaves. §2d measures the gap under each card's last child instead, which is the claim
   actually being made. Before trusting a layout assertion, break the rule it covers and
   confirm it fails.
15. **An animated overlay inside a scroll container.** The drawer's rim light was an
   absolutely positioned `::after` on the element that also carried `overflow-y:auto`. Its
   containing block is the padding box, but it paints in the scrolled layer, so the moment
   the panel scrolled the light slid out of view and the visible top edge had no border at
   all. A decoration that frames a box has to hang off a box that does not move: the fix
   was to split the frame (`#drawer`) from the scroller (`.drawer-grid`). Check any
   `position:absolute` overlay against a scrolled parent, not just a still one.
16. **Deleting a control without deleting its handler.** Removing the Live prices card left
   `$('refreshNow').onclick=…` pointing at nothing, which threw `Cannot set properties of
   null` during init — and because that runs at the top level, everything after it never ran
   and the drawer came up half-built. A dead `$(id)` is not a dangling no-op, it is a
   boot-stopper. Grep the id before removing its markup; the suite's `no page errors` check
   is what caught it.
17. **`Math.abs()` on an already-formatted string.** `arcPct` read
   `const v = n.toFixed(1); return sign + Math.abs(v) + '%'` — `toFixed` returns a string,
   `Math.abs` parses it back to a number, and the decimal place it had just added was
   thrown away. Every percentage on the Archives cards printed as `+100%` rather than
   `+100.0%`, which looks deliberate and is not. Format last: take the absolute value of
   the number, then `toFixed`.
18. **A parity check that cannot fail.** The first version of the stacked-listener guard in
   `test-archives.js` rebound twelve times and then asserted the card ended up toggled.
   Twelve stacked listeners toggle twelve times and land back where they started — but the
   binder had already run once at boot, so thirteen fired, the parity came out *right*, and
   the check passed against a build with the guard deliberately removed. Count the
   invocations, never the final state, whenever the failure mode is "it ran N times".

---

## 9. Testing Policy

**Unit tests, not regression sweeps** — that is the standing instruction. In practice the
suite under `tests/` has become the only thing making a 6,400-line single file safe to
change, so it is kept green rather than skipped.

- `cd "Sparta Finance Tracker/tests" && ./run-all.sh` — sixteen suites, **1,704 checks**.
  Needs `node_modules` (Playwright); link it, run, then remove the link.
- Add a check when behaviour is pinned down, especially arithmetic. Every money rule in
  §0 has one, because each was re-litigated at least once.
- `node --check` on the extracted `<script>` blocks after every edit. That is not testing,
  it is confirming the file still parses.
- **Verify against the app, not against the tests written beside it.** Three audits in a
  row found bugs the suite was blind to, all in paths nobody had written a test for.

---

### Measuring contrast on this app: sample the pixel, do not derive the background

Every surface here is translucent glass over an animated decorative field, often with a
`backdrop-filter`. That breaks the obvious instrument, and it broke it twice in one review:

- **Walking the ancestors for an opaque background finds none.** Each glass layer is about `.03`
  alpha, so a walk that waits for alpha > .9 falls through to the page. The holdings P/L sub-line
  reads **6.86:1 undimmed and 4.73:1 at `opacity:.8`** against the page `#071520` — comfortable,
  and wrong. The pixel actually under those glyphs is **rgb(19,32,43)**, the panel, where the same
  ink is 6.15:1 and **4.36:1 at .8**, which fails. A fix was landed on the derived figure and a
  test certified it, because the test derived the background the same way. It is now `.85`
  (4.77:1), and `test-ui.js` **samples the painted pixel** with the glyphs hidden.
- **`opacity` composites the whole element**, and `getComputedStyle().color` still reports the
  full-strength value — which is exactly why an opacity failure reads as fine.
- Sampling also survives `backdrop-filter`, which *blurs* what is behind rather than layering it,
  so even a correct compositor gets that case wrong.
- Two sampling traps of its own: a per-element `screenshot({clip})` throws as soon as the row is
  below the fold, so take ONE `fullPage` capture and index it by page-relative coordinates; and the
  app sets `scroll-behavior:smooth`, so a rect read straight after `scrollIntoView()` is still the
  pre-scroll rect.
- **A LAYOUT BUDGET WITH A FEW PIXELS OF HEADROOM IS NOT ENVIRONMENT-PORTABLE**, and this cost a
  real debugging session. `test-storage` section 2c caps the Settings drawer's content at 660px so
  it needs no scrollbar on a laptop. The suite passed at 655px in one cloud container and failed at
  **677px in the next, with byte-identical code** — proven by checking out the passing commit and
  watching it fail. The cause was an 82-character string in `#fbStatus` (every other status there is
  8–43 characters): it fitted one line on one container's font metrics and wrapped on another's,
  taking the Cloud sync card's heading from 19px to 41px. **A string that long in an inline status
  slot is a layout risk, not just copy.** When a figure sits within ~20px of a layout budget, expect
  it to flip between environments, and when it does flip, check the commit that passed before
  assuming the code moved.

- **The sampled backdrop is not one colour, so a thin margin is not a pass.** It is an animated
  field under glass and it varies with time *and* position: ten samples of one pixel over four
  seconds gave three distinct values, and across rows of the same table the backdrop ranged from
  rgb(14,34,48) to rgb(14,37,54). That is enough to move a ratio by ~0.15. The holdings sub-lines
  went to `.9` (~5.05:1) rather than the `.85` that also clears the bar, because `.85` left the
  worst row on 4.54:1 — compliant by four hundredths, on a background that moves. **Anything
  measured within ~0.2 of its bar on a glass surface should be treated as failing**, and a fix
  should be chosen for headroom rather than for the smallest number that passes today.

`tests/test-contrast.js` carries the other half of the instrument — folding ancestor backgrounds
*and gradients* down, reading `background-clip:text` as ink rather than backdrop, and freezing
transitions, which matters because a mid-transition read differs from the settled one.

### For PAPER, sampling a screenshot is not enough — rasterise the real PDF

A screenshot always paints backgrounds. **A printer does not**: Chromium's own default is
background graphics OFF, and that single difference is the entire print defect — the dark page
every figure is legible against is CSS, so it goes, and `--text` #EAF0FA lands on a white sheet at
1.14:1. `emulateMedia({media:'print'})` plus a screenshot will not show you that; it hands back the
dark app and a comfortable ratio, the same way the derived-background instrument did.

So `tests/test-print.js` does both, and each covers what the other cannot:

- **Per-element contrast** comes from the emulated screenshot, which is the only way to read the
  pixel under one specific figure. It is valid **only because the suite also asserts every sampled
  surface is white** (`r,g,b ≥ 245`): once that holds, ink-against-sampled *is* ink-against-paper.
  If a future change lets the decorative field or the glass paint again, that check fails first and
  says so, before the ratios go comfortable and meaningless.
- **The whole-document claim** comes from `page.pdf({format:'Letter'})` at Chromium's defaults,
  rasterised with `pdftoppm -r 72` and counted by luminance bucket. No DOM-to-page coordinate
  mapping is involved, so nothing in it breaks when the content repaginates. Yearly as it ships:
  **14,971 pixels of readable ink (L < 0.25) across three pages; 1,910 with the `@media print`
  block deleted at runtime** — and the ink does not disappear, it washes out, 10,592 mid-tone
  pixels becoming 51,296. That is why this was easy to miss: the page looks printed.

Two things the per-element probe found that no contrast number would have: `background-clip:text`
with a transparent fill prints **blank**, because the gradient doing the painting is a background;
and a palette declared on a VIEW rather than on `:root` (`#archiveView{--arc:…}`,
`#monthlyView{--sk-ink:…}`) is not reached by redefining the root tokens, so it has to be restated
inside the query.

## 9a. WHERE THIS WAS PAUSED — read this first if you are picking the work back up

Paused 2026-10-12, mid-way through a pre-deployment review; resumed and extended since.
**Everything done is committed and pushed**; nothing of value lives only in a container. Build
stamp `2026-10-31`, suite **2,188 passed / 0 failed across 21 files** (`tests/run-all.sh`),
verified on the pushed tree.

**`tests/run-all.sh` now fails loudly when a suite does not finish.** It used to read the summary
line each suite prints and add nothing when there wasn't one, so a startup error that took the
whole app down came back as **"1,236 passed, 1 failed"** — six suites had silently stopped counting
and the single failure read like a detail. A missing summary line is now named and counted.

**Three of the four owner decisions below are now settled** (1, 2 and 3) — see *SETTLED SINCE THE
PAUSE*. Only decision 4, the quota toast, is still open, and it is not blocked on work.

**Branches on origin:**

| branch | what it holds |
|---|---|
| `claude/sparta-finance-tracker-setup-raxi7z` | the work. 43 commits of review. This is the live branch. |
| `claude/sparta-contrast-tokens-HELD` | **one commit deliberately NOT merged** — see decision 2 below. Do not delete it. |

### What the review covered

All six tabs were audited for correctness, one or two at a time, each by a reviewer briefed to fix
only clear defects and to propose anything discretionary. Dashboard, Archives, Contributions,
Monthly Expense, Yearly Finance and Plan are all done.

**Plus the four surfaces that are not a tab, swept 2026-10-21** — the Settings drawer, the sell
dialog, the edit-deposit dialog and the PIN gate. Each was already covered functionally (`test-ui`
opens all four; `test-mobile` covers the keypad) and each was screenshotted for the design review,
but **the measured ink sweep had only ever visited the six tabs**: those four are hidden until
something opens them, so `go(view)` never reached them and nothing failed to notice. A dialog is
the worst place for that to hide — it is the one surface a user cannot look away from, and the sell
dialog is where money leaves the account. `test-contrast` section 2b now opens each one, sweeps it
**scoped to its own subtree** (unscoped, opening the sell dialog reported the drawer's buttons as
the dialog's faults), and closes it again. Both dialogs and the PIN gate were clean. The drawer
held two findings, both on genuinely disabled controls:

- **the tab-reorder arrows at 1.52:1** — `--text-faint` multiplied by `opacity:.25`, the FOURTH
  instance of the "dimmed twice" fault after Monthly's "(optional)" hint, the wired-category
  buttons and a past Plan row. WCAG 1.4.3 exempts inactive components, but exempt is not invisible:
  a user could not see that reordering stops at the ends, only that two buttons were missing. Now
  `.75` → **3.42:1**, over the 3:1 bar for a UI component and still plainly dimmer than the 4.86:1
  enabled pair.
- **the disabled Clear-data button at 3.39:1** — the house disabled fill on a solid button, legible
  and conventional. Left as it is.

Both are now in `KNOWN` under `who:'DISABLED'` **with their measured floors**, so they are recorded
rather than waved through and the suite fails if either drifts back down. Section 2b applies the
same ratchet section 2 does — which is how it caught my own first attempt at the arrow fix failing
to apply. 273 checks were added, and **every fix was
verified by breaking it again and watching its test fail with the old value printed** — that
discipline caught several tests in this repo that were passing vacuously, including one that was
certifying a contrast failure as a pass.

The defects worth knowing about, because they say where this file is weak:

- **Data from outside the form is the recurring gap** (the file's own section 8.3 names it). Five
  separate defects arrived through a cloud pull, an older build or a hand-edited record: a string
  opening balance printing End as **$80,002,450**; a non-string date freezing the Yearly tab *and*
  silently skipping the year seal; `$NaN` sealed permanently into an archive; a string `year`
  creating a duplicate archive card; a legacy history shape throwing at `drawChart`.
  `normalizeYF` and `histPts` are now the choke points — **add new coercions there, not in readers.**
- **Refunds are the second recurring gap.** Six defects were a negative amount meeting code written
  for positives: a dash where a figure belonged, a bar five times its track, a guard refusing to
  save a refund, a Spend bar left describing the previous year, `−$0` in the over-spent colour.
  **Any new display branch keyed on `v > 0` is suspect.**
- **Stored XSS** via a Yearly category name, which rides in `corePayload()` and so executed on every
  synced device. All 34 interpolation sites are now escaped; keep it that way.
- **A silent data-loss path** on a full `localStorage` drawer — rows held in memory, drawn on
  screen, never written, gone on reload, nothing thrown or logged.

### SETTLED SINCE THE PAUSE

**Decision 1 — the two wired category names — settled by fixing the names in place** (`515a622`).
The rename and the delete both refuse, before `markUserEdit`, with a toast naming the tile that
depends on the category; the table's pencil and cross are dimmed on those two rows with the same
`.is-off` token the disabled Clear button uses and carry the reason in their tooltip, and they stay
clickable so the toast can say it out loud. `normalizeYF` puts a missing wired name back, so a
record that already lost one is not stuck at $0 for good — and it moves no money, so rows filed
under the new name stay where they are. Storing the keys and following the rename was the
alternative and was rejected on one ground: **the archives have already copied the old key into
sealed cards that must keep adding up**, so that is a migration with no safe answer for the records
already on disk. Covered by `test-yf-highlights.js` §8o (13 checks).

**Decision 3 — print — settled by writing the stylesheet** (`4e6127d`), and it was worse than the
audit said. Three roles print *blank*, not faint: `.sparkle`, `.sparkle-green` and `.ay-yr` paint
their glyphs by clipping a gradient to the text with a transparent fill, and a gradient is a
background, so the savings-growth figure, the saved-this-year figure and **the year on every
archive card** came out with no ink at all. Two further findings were the same shape as decision 2:
the Archives card had re-typed four of its six money colours as hex literals directly under a
comment promising they were the shared ones (aliased to the tokens, identical values, nothing on
screen moved), and `#93A2B8` was Monthly's dim label grey typed in seven places — a token nobody
had written down, now `--sk-dim`. `tests/test-print.js` (46 checks) covers all five views; its
§3 is the one that keeps the rest honest — it deletes the `@media print` block at runtime and
re-measures the **real PDF**, so a change that breaks the block cannot leave the suite passing on
the screen styles alone.

**The three audit leftovers are done too** (`31d9daa`, `11ee720`), and two of them were the same
rule broken in opposite directions — a figure on screen has to be in something that adds up:

- a row the **month loop cannot place** (date `2026-13-05`) was in the year, in `yfTxns()` and in
  its category's row, and in neither `totExp` nor End, because both were `mInc/mExp.reduce()`.
  Reverting the fix prints it: **Food $1,500 under a Totals line reading $1,300**, a total smaller
  than one of the rows it is the total of. `normalizeYF` leaves an impossible month alone on
  purpose, so `totInc`/`totExp` are now summed over the year's rows by the same two definitions
  `yfActual` uses — over the array already in hand, **not** through `yfActual`, which would have
  added two more full-ledger scans per render to the 25 section 10 already complains about.
- a row with **no category** was the reverse: into Totals via `yfSpendOf`, out of both tables via
  `.filter(Boolean)`. Now `YF_NOCAT`, one definition shared by the tab and `arcSnapshot`, appended
  only when there is money in it, off-list so it has no rename or delete, and reserved against both
  add and rename so a real category cannot collide and double-count. Doing it on both sides at once
  is what the old comment was waiting for.
- `arcSnapshot` now calls `normalizeYF()` itself. `renderYF` always did; the rollover does not, and
  it can seal a year on first load with the Yearly tab never rendered. Without it a string start of
  `"8000"` seals **End $800,002,450 and growth +9999930.6%** into the one record meant to be final.

**Decision 2 — the two dim ink tokens — APPROVED by the owner 2026-10-19 and merged** (`36972cd`).
`--text-dim` .55 → **.74**, `--text-faint` .35 → **.58**. The branch
`claude/sparta-contrast-tokens-HELD` is now merged history; `preview-contrast-tokens.html` and
`screens/` came with it, which also resolves the dangling reference this file had to
`screens/print/yearly-as-printed.png`. That folder is a record of the review, **not of the app** —
both findings it was captured to show are fixed, so its print shot is the old broken output, and
its README now says so.

Measured on today's code, not taken from the branch: with the change reverted, a sweep of the six
tabs counts **150 failing elements** (dash 49, contrib 28, yearly 63, monthly 6, archive 2, plan 2);
with it, **2** — and one of those two is an artefact of the simpler collector used for the sweep
(it folds `backgroundColor` only, so a gradient-filled `.skeu-btn.primary` reads 1.08:1; the real
instrument in `test-contrast.js` handles gradients and passes). **The branch's "65 → 20" is not
comparable** — it counted differently, on a tree two weeks older, before the print-token work,
`--sk-dim`, the Archives literal aliasing and the branch's own four UI commits. The direction and
the magnitude hold; the exact figures do not transfer.

**Plan's per-tab restyle — the last piece of the design review — DONE 2026-10-19.** The record is
down from 17 accepted entries to **5**, and the twelve Plan entries were removed rather than
relaxed. `test-contrast.js` is 47 / 47.

The reviewer's own write-up had the diagnosis right, and the implementation followed it: *the root
cause is the surfaces, not the inks*, and *the "past row" de-emphasis has to be carried by the row
background rather than by dimming text.* Both held up under measurement.

**Sampled, the tab was much worse than the derived figure said: 30 of Plan's 47 text nodes were
under their bar, not 12.** The skin was the cause. At `.74–.90` over the waves with
`saturate(135%)` amplifying them it composited to **rgb(26,64,81)** — lighter than any other
surface in the app — and `--text-faint` reaches only **4.40:1 on it with every white layer
removed**, so no ink on the scale could ever clear 4.5 there. That is why the ramp had been pushed
to nine off-scale alphas in the first place: each was chosen to look right against a surface that
was too light.

What changed:

- **the skin**, to `rgba(7,33,42,.96)` → `rgba(5,13,21,.99)` with `saturate(108%)`. Still `rgba`,
  1–4% still transmits and the blur still carries the drift; it is now a dark card rather than a
  mid-tone one.
- **the three stacked whites** — `.pl-seg` + `.pl-card` + `.pl-row`, which compounded `.10`, `.055`
  and `.07` where every other tab lifts a panel once by `.055` — cut to about one white's worth of
  total lift. The nesting is the design and stays.
- **twenty-one inks onto the scale**: fifteen translucent whites at nine alphas, and six literal
  `#fff` which were a sixteenth hand-picked value *and* the reason Plan printed white-on-white.
- **a past row is one step, not a second dimming**: its day and name go `--text` → `--text-dim`,
  the quiet inks stay put, `opacity:.55` on the amount is gone, and the row's own background
  carries the rest. There is no room under `--text-faint`, so the step is taken at the top.
- **Plan's four accents are tokens on `#planView`** (`--pl-inc/-exp/-pos/-warn`), same hexes, for
  the same reason `#archiveView{--arc}` and `#monthlyView{--sk-ink}` became tokens: as literals
  they printed at 1.48:1 and 1.92:1 because the print block remaps tokens and cannot reach a hex.

**0 of 47 under bar at 1440, 390, 375 and 320, worst 4.85:1**, and Plan is now covered by
`test-print.js` too — it was the one tab that loop never visited, and the only one whose skin the
print block does not flatten.

Two guards were added, because section 2's sweep only catches an ink *after* it is already failing
and only on the one surface the fixture puts it on. Section 6 rejects any hand-picked white on Plan
— translucent or opaque — and asserts `--text-faint` on the lightest Plan surface clears the bar
with headroom (5.33:1 as it ships, 4.54:1 with the old skin restored). The first version of that
second guard asserted `lum < 60`, **a threshold invented to separate two numbers I happened to
have, which the old skin passed at 55.1**. Assert the property, not a number you picked.

**Instrument asymmetry worth knowing:** restoring the old skin makes section 2's derived sweep
report **one** failure. Sampling found **thirty**. The derived background does not include the
decorative field painted behind the glass, and on this tab that field is most of the problem — so
`test-contrast` alone will not catch a Plan surface regression broadly. Section 6's sampled check
is what does.

One thing the merge turned up, fixed with it: `.yf-catbtn.is-off` dimmed the two wired-category
buttons with `opacity:.45`, which is right for the solid Clear-data button and wrong on a 12px
glyph whose ink is already a dim token — it multiplied them to **3.96:1 sampled**. That is the
"dimmed twice" fault this same review fixed on Monthly's "(optional)" hint, in a second place, and
those buttons are not actually disabled: they still take the click so the toast can explain. They
now step one place down the ink scale instead (active `--text-dim`, refusing `--text-faint`), which
is visibly different, clear of the bar, and invents no level.

**Instrument note.** `test-contrast`'s derived folding read those buttons at 2.21:1 where pixel
sampling read 3.96:1 — the two disagree by ~1.8× because the derived background does not include
the decorative field actually painted behind the glass. Both agreed it failed, so nothing turned on
it here, but **do not quote one instrument's number as the other's**: section 9's rule stands, the
sampled pixel is ground truth and the derived figure is the conservative screen.

### OWNER DECISIONS — all four settled (2026-11-27)

1. ~~**`Invested` and `Moved else` are keyed to the literal category names**~~ `'Investment'` and
   `'Other Bank'` (`renderYF`, and `arcSnapshot`). Renaming either category is one click with no
   warning and silently zeroes that tile **and Off-paper**, on the tab and in every future archive,
   while already-sealed cards keep the old figure. Same class as the `allot`-by-name bug this
   project already fixed, with the identity hard-coded instead of stored. Either refuse the rename
   with a toast, or store the two keys in state and follow the rename. **The auditor's recommendation
   was to settle this before release.** — **SETTLED, see above.**
2. ~~**The two dim ink tokens**~~ **APPROVED AND MERGED, see above.** `--text-faint` at alpha .35
   measures **2.71–2.97:1** composited, against a 4.5:1 bar, and it carries every form `label`,
   every `.htable th`, and every empty state — so on a tab with no data the sentence explaining why
   it is empty is the least readable thing on screen. Raising both tokens takes the six tabs from
   **65 failing specs to 20**, and 15 of the remaining 20 are Plan. The decisive evidence is
   internal: **Monthly had already escaped the token by hand**, hardcoding `#93A2B8`/`#8695AB`
   (≈ α .64/.58, measuring 5.4–7.1:1) — five tabs were failing a bar the sixth had already met.
   (`#93A2B8` is now the `--sk-dim` token and `#8695AB` is still four hardcoded rules; **the values
   are unchanged**, so this argument is exactly as it was.)
   Held only because it is the one change that alters how every tab looks, against the standing
   "UI remains constant" rule. **Decide against `preview-contrast-tokens.html`**, which shows eight
   affected roles current-vs-proposed with ratios, plus two whole tabs.
3. ~~**Print is unusable.**~~ **SETTLED, see above.** **0 `@media print` rules** out of ~890. Chrome leaves "Background graphics"
   off by default, so the backgrounds go and the text colours stay: `#EAF0FA` is **1.14:1 on white
   paper**. A year's finances print as a near-blank page on which the decorative `aria-hidden`
   artwork comes out *stronger than the data*. See `screens/print/yearly-as-printed.png`. ~15 lines
   would fix it; left alone because nobody has said they print this.
4. ~~**The quota toast is new user-facing copy.**~~ **SETTLED 2026-11-27: the owner keeps the message.** The `localStorage`-full fix reports once per session
   via the existing toast. Justified (an error path that previously lied by omission) but it does add
   a string to the UI, which the standing rule discourages. Accept, or reduce it to console-only.

### THE LARGE-LEDGER PROFILE — DONE, 2026-10-17

Measured against a deterministic five-years-of-use fixture: **3,441 ledger rows** (986 Yearly,
2,455 Monthly, including a quarterly refund), **4,000 history points** (the cap `snapshot()`
enforces), 260 contributions, 5 sealed archives, 25 holdings, 60 sells, 150 Plan items across 6
segments, a 40-stock watchlist, 40 notepad points and 120 import rules — about **1 MB of seed**.

**Verdict: no performance problem at realistic scale.** Nothing needed fixing.

| | |
|---|---|
| Cold boot to fully booted (`domContentLoaded`) | **~405 ms** (one cold run 1,005 ms, then 352–407) |
| of which network + parse of the 560 KB file | **10 ms** — file size is not the cost |
| `normalizeYF()` on 3,441 rows | 4.3 ms |
| `normalizeME / Plan / Notes / Archives` | ≤ 0.2 ms each |
| `histPts()` on 4,000 raw points | 2.1 ms |
| `compactHistory()` first run, 4,000 raw points | **13.2 ms**, folds 4,000 → 92 |
| `arcAutoSeal()` first run | 15.5 ms, seals 4 years |
| `render()` (Dashboard) | 17.7 ms |
| **`renderYF()`** | **55 ms** at the time — the heaviest thing in the app (29–50 ms since `yfCatIndex`) |
| `renderME()` | 51 ms |
| `renderContribs()` / `renderNotes()` | ~15 ms each |
| `renderArchives()` / `renderPlan()` | 1.0 / 4.4 ms |
| **`snapshot()` + `persist()`** (the 60-second timer) | **0.9 ms** |
| Tab switch, handler + its render | dash 16 · contrib 18 · **yearly 54** · monthly 46 · archive 13 · plan 17 ms |

Every tab switch is inside the 100 ms budget, and the 60-second background timer costs under a
millisecond, so the thing that runs most often is free.

**Typing latency could NOT be measured in the sandbox, and an earlier figure of "126 ms per
keystroke" was the instrument, not the app.** A bare `requestAnimationFrame` doing no work at all
costs **134 ms** in this container — roughly 7 fps when idle. Any per-keystroke figure includes one
of those, so the app's own contribution is below the noise floor (notepad measured 131 ms against a
134 ms floor, i.e. zero). **Measure a frame of nothing first and subtract it, or do not report
typing latency from here at all.** The two real input surfaces, for whoever tries on a real machine,
are the delegated `input` on `#npPoints` and `#sellQty`/`#sellPrice`.

**What would bite first — `renderYF` scales with ROWS × CATEGORIES.** `yfActual(type,cat)`
(`:7541`) calls `yfTxns()` (`:7502`), which filters the **whole** ledger, and `yfActual` is called
once per configured category. Counted, not inferred: one `renderYF()` on the 3,441-row fixture calls
`yfTxns()` **25 times and re-filters 86,025 rows where 3,441 would do — a 25× waste**. The factor is
the category count, which the user can grow without limit: adding 26 categories took it to 51 calls,
175,491 rows and **71–107 ms** (two runs; the higher one had the suite competing for CPU — quote the range, this container is contended). Measured growth of `renderYF` across 860 → 6,882 rows was 4.2 → 84.5 ms
(20× for 8× the rows — super-linear, not quadratic).
**FIXED, 2026-10-18 — `yfCatIndex()`.** It was held back because `yfActual`/`yfTxns` are the
primitives `arcSnapshot` reuses so a sealed card cannot disagree with the year it came from, and
that risk was the right one to respect; the answer was to make the risk measurable rather than to
accept it. `yfActual` is untouched and became the REFERENCE: `test-yf-highlights` 8r sweeps every
name in both tables and asserts the index gives the same figure, on a fixture holding an
allocation, a nameless row, a row carrying the reserved name, a category in the rows but not on the
list, a signed refund and a configured category with no rows. 8d–8l were re-run and pass, as does
the whole suite (2,070 / 0).

One pass now answers for every category: **27 ledger scans → 3, and flat in the category count**
(it was 53 at 46 categories; 8r fails if it ever rises with them again, and reverting one call site
puts it at 28 → 54).

**The wall-clock saving is small, and the claim should stay that size.** The removed scans cost
**2.6 ms per render at 20 categories and 5.0 ms at 46** — median of 31, with the results consumed
so nothing is optimised away — against a whole `renderYF` of 29–50 ms. The earlier "71–107 ms"
range was two contended runs of the whole render, not the cost of the scans, and a straight
before/after of `renderYF` in this container is useless: it measured 46.8–79.4 ms before at 20
categories and 34.2–38.7 ms before at 46, i.e. *faster with more categories*, which cannot be true.
**Time the work you removed, not the function you removed it from.** What actually dominates
`renderYF` is the transaction list's per-row `createElement`; the scan was simply the only part of
it that grew with something a user can add to without limit.

**It is not a cache**, and that was the point: nothing is kept between renders, so there is no
invalidation to get wrong. A memoised `yfTxns()` would have bought the same few milliseconds at the
price of stale money on screen, and 5 ms is not worth that.

**Console: clean.** Nothing is logged at warning or error on an empty ledger, on the standard
fixture, or on five years of data — across all six tabs and through real interaction (Settings, a
help toggle, both currency and account filters, the ALL chart range, the sell dialog, an Archives
card). With **every** outbound request blocked, four entries appear and all four are the browser's
own resource failures for Google Fonts and the Frankfurter FX call; the app logs nothing itself and
handles both (the FX fetch falls back to the stored rate, the font to a system stack). Probe:
`tests/perf/` has the pattern, and `test-mobile`/`test-ui` already fail on any page error.

**`localStorage`: 1.49 MB of 5 MB (30%) — but only 0.50 MB of it is live.** The other **0.99 MB is
the pre-namespace originals, which the adoption block copies and then never deletes.** The sharpest
case is history: the live namespaced copy is folded to 92 points by `compactHistory`, while the
plain `sparta.dash.history` keeps all **4,000 raw points at 504 KB** forever. Keeping the originals
is deliberate — the comment at the adoption block explains they are the safety net if the
fingerprint guess was wrong, so a bad guess costs a pull rather than the cloud — but the permanent
doubling, and an uncompacted history inside it, look like an unconsidered cost rather than an
intended one. **Affects upgraders only**; a ledger that started on a namespaced build has one copy.
Left alone because deleting them removes the safety net that is their whole purpose.

### ARCHITECTURE REVIEW, 2026-11-12 -- what it changed, and what it left

Build stamp `2026-11-12`, suite **2,272 passed / 0 failed across 21 files**. Nothing visible was
restyled; three figures changed because they were wrong.

**Sync -- "only an edit may claim this browser changed"** (`test-storage` 11-13):

- `setCcy`, `fetchFX`, `checkYearRollover`, the sync switch and the load-time `migrateNative` all
  called a bare `persist()`. Init calls `setCcy(state.ccy)` on every load and `fetchFX` runs hourly,
  so **merely opening the app re-stamped `sparta.updatedAt`** and an idle tab pushed `core` every
  hour. All five are `automated()` now.
- `applyPayload` ended in `persist()`, which overwrote the cloud's stamp with "now". A pulled copy
  keeps the cloud's own stamp.
- **A this-browser-only clear was pushed to the cloud on the next load** -- the clear stamped the
  emptied copy "just now", so it won the connect. The stamp is zeroed and `touchUpdatedAt()` does
  nothing while `fbLocalOnly` is up.
- `corePayload()` carries `v:2`. Firebase drops empty arrays, so deleting the LAST sale, plan
  segment or archive never reached another device; with `v>=2` an absent list means emptied.
- A failed `core` write forgets `lastCoreJSON`; switching local storage back on writes the
  archives down too.

**Money:** the Highlights budget card compared a MONTHLY plan with the year to date (it now takes
`months`, via `yfMonthsIn`); `addHolding` averaged a display-currency price into a native-currency
holding; `moveCash` refused to withdraw exactly the balance on screen; moving a bill's date left
its itemised lines' `allotM` in the old month. **Ask:** an amount was read as a year ("over $2000"),
a thousands comma cut the limit to $1, the first category in the list won over the one named, and
a category with punctuation in its name fell through to the year's total.

**Data from outside the form:** `idOk()` -- ids are checked in every normaliser (they go raw into
`data-` attributes); `normalizeDash()` is the missing normaliser for holdings, sells, contributions
and draft years; Monthly's five category renderers escape the name.

**Left alone, each needing a decision:**

- **Cash is held in the USD base and shown converted**, so a CAD balance moves with the exchange
  rate. Same fault Contributions was cured of; fixing it means giving cash a currency.
- **`arcPersist()`/`yfPersist()` stamp even inside `automated()`**, by design (see the rollover
  notes). The first load of a new year, made offline, still leaves a stale ledger stamped fresh.
- **`sparta.arcDeleted` is not in `corePayload()`**, so a deleted archive can be re-sealed by
  another device.
- **An edit made before the first connect resolves can be overwritten by the pull.**
- **Ask: "spent on <something that is not a category>" is answered with the year's total.**

### Two process notes that cost real work here

- **Agents share one session rate limit with the main session.** Three run in parallel exhausted it
  in minutes and produced one commit between them; one run alone completed in 50–85 minutes with a
  full report. **Run them one at a time.**
- **Brief every agent to commit as it confirms each finding**, not to batch to the end. One agent
  lost four proven defects to a mid-task interruption because they were unwritten; another came one
  tool call from losing the single best finding on its tabs.

## 10. Known Gaps / Next Steps (as of this handoff)

- **Archives is built** (build 2026-10-01B): one card per sealed year, on iOS-style glass,
  collapsed to a travel-listing row and expanded to the year's full record — month bars,
  Highlights 45% / Expenses 27.5% / Income 27.5%, Monthly's own 12-month category trend,
  and the category-by-month grid at full width. Sealing is automatic on the first load of
  a new year, with **+ Add year** as the manual route for the year in progress. See §2 for
  the data shape and the rollover rules.
  The trend keeps Monthly's exact behaviour of drawing all twelve months, so a year logged
  only to September shows its line fall to $0 for the rest — correct for a genuinely closed
  year, and accepted as-is for the current-year preview.
- **Plan tab** exists and is built out (segments, dated items, running balance, lowest
  point) — see `tests/test-plan.js` for the behaviour it guarantees.
- **Ask — the question panel in Yearly's reserved slot** (2026-10-30). `#yfBlankPanel` was a
  deliberate empty slot; it now holds a question panel with chips, a free-text box and an `(i)`
  that opens a help dialog listing everything answerable.
  **It is deliberately not a language model.** "What did I spend on groceries" is a query over a
  few thousand local rows: a model would answer it slower, cost money, need the ledger shipped off
  the device, put an API key in client-side HTML, and could get the sum wrong. The matching is a
  bounded grammar (`ASK_INTENTS`), and **the arithmetic is never done in the panel** — every figure
  comes back from `yfSpendOf` / `yfCatIndex` / `yfIdx` / `yfCatOf`, each of which already takes a
  LIST, so a three-month window reuses them unchanged. If the panel and the table beside it could
  disagree, the panel would be worthless.
  Three things the design turns on:
  - **`ORDER IS BEHAVIOUR`.** First match wins, so specific intents precede general ones —
    "biggest single **expense**" would otherwise be answered as the year's total, and "at this rate
    … **end** the year" as the balance. An intent that matches but is not really the question
    returns `undefined` and the search continues; `null` means "this IS the question and there is
    nothing to say". Two outcomes were not enough.
  - **Every answer names its source.** Yearly is *money that left the bank*, Monthly is *where it
    went*, and an answer that mixed them would be the double count §8 keeps warning about.
  - **No data is said, never printed as `$0`.** A guard returning a figure would be an answer, and
    a wrong one.
  `yfPlanned()` reads the global `state.yfYear`, so the budget intent reads
  `state.yf.planned[askedYear]` directly — otherwise a question about 2025 is answered against the
  plan of the year on screen. Pinned by `test-ask.js` §6.
- **The `.sec-i` listener was bound to `#drawer`, not the document.** Every info button in the app
  happened to live in the Settings drawer, so the next one added anywhere else would have rendered
  correctly and done nothing at all, with no error to find it by. Now delegated from the document
  and handling two behaviours: `data-help` toggles the sibling disclosure (the drawer's six),
  `data-dialog` opens a modal. `test-ask.js` §7 pins both.
- **Archives: who brought it in and who spent it, on the Month by month hover** (2026-11-27).
  Pointing at (or tapping) a bar shows the month, its figure, and the ABI / POO split, e.g.
  "Mar income $6,500 / ABI $4,000 · POO $2,500"; spending bars say "spent".
  - `arcSnapshot` now stores `mIncWho` / `mExpWho` (`{ABI:[12],POO:[12]}`) from the same loop and
    test as `mInc` / `mExp`, so the two people always add up to the bar. `arcDummyRec` invents a
    split that adds up. `normalizeArchives` coerces it, or deletes a malformed one.
  - Records sealed before this have no split. `arcWho()` derives one from the ledger rows for that
    year (they are never pruned), cached until the list is redrawn, and `arcBarTip()` shows a
    month's split ONLY where it still adds up to the sealed bar; otherwise the total alone. A sealed
    card stays a point-in-time record.
  - The tip (`.arc-bartip`) sits in `.ay-mid`, outside the phone's `.ay-scroll`, so it is not
    clipped, and is placed from the bar's own box. Scrolling the bars hides it.
  Pinned in `test-archives.js` §14.
- **Archives: the edit button edits Start and Life things only** (2026-11-27). The ✎ on a year card
  used to ask for six figures in six `prompt()` boxes. It now opens the card in an editing state
  (`arcEditId` / `arcDraft`): Start becomes a field in the header and Life things becomes a line
  editor (an H / bullet / text switch per line, a growing text box, a remove cross, + Add line,
  Cancel, Save). Escape cancels. End, Invested, Moved else, Saved total and Off paper sav are not
  offered: they are tied to the ledger and to each other (the owner's call).
  - **Start moves End with it.** End is Start plus the year's leftover, so Save shifts End by the
    same amount; Saved total, Off paper sav, Invested and Moved else do not move; growth is
    recomputed. A changed Start sets `rec.edited` as before, so the seal will not overwrite it.
    Saving only Life things does NOT set it, so the current year's preview is still sealed from the
    ledger at the year end.
  - The edit works on a draft, so Cancel is a true undo and a re-render mid-edit redraws the editor
    from what was typed. While editing, the card header is a `<div>` rather than its toggle
    `<button>`, because an input cannot live inside a button.
  - A Start that is not a number is refused with a toast and the editor stays open.
  `test-archives.js` §6's six-prompt check is replaced by checks for the editor.
- **Archives: Life things** (2026-11-27). Every year card (sealed, the current year's preview and
  dummy years) has a LIFE THINGS box under Expenses and Income, across both columns: the year in
  the owner's own words. Stored as `rec.life`, a list of `{t,x}` lines where `t` is `'h'` heading,
  `'b'` bullet or `'p'` paragraph. `arcLifeClean()` (called from `normalizeArchives`) folds an
  unknown type to `'p'`, trims, drops blanks and non-objects, and caps at 80 lines of 400
  characters. `arcLifeHTML()` groups consecutive bullets into one list and escapes everything.
  - **Kept across a re-snapshot.** `arcAddYear` (replacing the current year) and `arcAutoSeal`
    (sealing a preview at the year end) re-take the figures from the ledger; both now carry the old
    record's `life` across, so notes written during the year survive the seal.
  - Styles carry `#archiveView` because the tab's `#archiveView p` (an id selector) otherwise paints
    the `<p>` headings and paragraphs in the dim prose ink at 12.5px.
  - Empty years show a hint to press the edit button. Editing comes in the next step.
  Pinned in `test-archives.js` §13; §4 and §11 now expect the extra section.
- **Archives: Contributions moves into Highlights** (2026-11-27). This REVERSES the earlier choice
  to keep Contributions out of the highlights list, under Expenses and Income. The owner moved it to
  free that space for Life things, and asked for it to stand out: it is now the first thing in the
  Highlights pane, on its own tile (`.ay-hlbox .ay-contrib`), not one more point in the list.
  `test-archives.js` §4 updated to pin the new placement. The tile started teal; at the owner's
  request it is ice grey-blue (`--hl-contrib` `#2DD4BF` -> `#B3C6DF`, tint and edge to match),
  clear of every highlight tone. The heading measures 5.4:1 on the painted tile.
- **Plan: a bigger segment triangle** (2026-11-27). The open/closed caret was the "▸" glyph at 11px,
  about 6px of ink. It is now a drawn 14px triangle (`PL_TRI`) in a 28px target with a hover tint,
  pointing right when closed and turning 90deg to point down when open. The narrow-width header
  offsets moved from 30px to 40px to match the wider caret. Pinned in `test-plan.js`.
  The owner also floated, then dropped, a link from a Yearly note to a Plan segment: following it
  would switch tabs and lose their place on Yearly.
- **The note box loses its accent edge** (2026-11-27). The owner asked for the teal left bar on an
  opened transaction note to go. `.yf-note-text` now uses the app's plain inset box (the Past sells
  summary tiles' fill, `--stroke` hairline and `--r-ctl` corner). Pinned in `test-ui.js`.
- **Centred columns, by the owner's choice** (2026-11-27). Transactions' Type and Who (heading and
  tags) and the Planned column of Expenses and Income (heading, Totals figure and the input boxes)
  are centred. Planned is now the one centred figure column on Yearly; its boxes are one width, so
  they still line up with each other, and digits stay right-aligned inside each box. Monthly's own
  Who column is untouched. Pinned in `test-contrast.js` §13b; §12's Planned check now asserts the
  boxes line up rather than the column being right-aligned.
- **Ask: no extra space under the input** (2026-11-27). With Frequent questions open and no answer
  yet, the form's 10px of room for an answer left 33px under the input against 23px above the
  heading. `.ask-form:has(+ .ask-out:empty)` drops that margin; both are 23px now. Pinned in
  `test-ask.js` §7b.
- **Plan: no white in the backdrop, more colour, blue H1, buttons on the navigation line** (2026-12-09).
  The white streaks clashed with white text. `pgC` is now violet (centre `#A893F5`), the `pgO` orb blue to
  indigo, `pgT`'s centre `#7FE3D3`, and two new gradients add amber (`pgA`) and pink (`pgP`) to the
  diamond, a capsule, a short streak and the glints. Every backdrop colour stays at 80% lightness or
  less. There are four more moving groups (`pgd-6` amber ribbon, `pgd-7` pink ribbon, `pga-9` violet ring,
  `pga-10` amber capsule), 16 in all, on the same `--pgx/--pgy/--pgr` scroll vars. Note H1 is sky blue
  `#7CB8FF` beside the teal H2. The "Plan" title and the sub-line are gone (an off-screen
  `h3.pl-srh#plTitle` keeps the heading for screen readers), so the list starts 22px under the
  navigation, as Archives does. `+ New segment` / `+ New note` moved into `nav.tabbar` as `#plBar`,
  shown by `applyView` on Plan only (ids unchanged). The old `.pl-head`/`.pl-sub`/`.pl-newbtns` CSS has
  been removed, and print now hides `#plBar`. `test-library.js` §8, §11–§13 and §15 updated (no-white and
  four-hue checks, at least 14 moving groups, H1 blue). With the title gone the segment's inner cards sit
  higher, over a slightly lighter part of the blue, so their white wash dropped from .03 to .015 to keep
  `--text-faint` at 4.77:1 (`test-contrast.js` §6).
- **Plan backdrop: still blue, moving streaks and objects** (2026-12-08). The owner's reference video: the
  background stays put and objects travel. The base blue, the glow and every ribbon's wide dark body are
  one still layer (`.pgstatic`); the 70s `pgDrift` of the whole SVG is gone. Only the bright streaks and
  eight small objects (`.pgd-2…5`, `.pga-1…8`: rings, an orb, a diamond, capsules, a streak, glints)
  move, each with its own direction and speed from `--pgx`/`--pgy` and a slight turn from `--pgr`,
  times the page scroll (`--pgs`, capped at 1400px). Directions are mixed: left, right, up and down;
  several start off-screen and slide into the side margins. At the top everything is exactly where it
  starts; other tabs and reduced motion keep it still. Supersedes the earlier "moves with the scroll"
  speeds. `test-library.js` §15 and `test-plan.js` §13 updated.
- **One field look; teal checkboxes (Sarjan QA 4, other tabs)** (2026-12-08). Yearly's and Monthly's
  text boxes were light grey fills (.07 / .05 white) while Dashboard, Contributions and Plan use dark
  wells; both now use the dark well (`rgba(0,0,0,.26)`, a .16 edge, an inner shade). Checkboxes and
  radios take the app teal through `:where(...){accent-color}` (no specificity, so the FHSA violet and
  RRSP orange switches keep theirs). Checked, not changed: Sarjan read Settings as a modal missing a
  backdrop and close button, but it is the header's slide-down drawer (`#drawer`, toggled by the
  Settings button), so that is by design. `test-library.js` §16.
- **Plan backdrop moves with the scroll** (2026-12-08, owner's idea). The ribbons are grouped by depth
  (`.pgd-1…5`: the far glow, then four ribbon groups). Scrolling a long Plan page slides each group at
  its own speed (0.02–0.10 px per px of scroll, a touch sideways for two of them), capped at 1500px of
  scroll so the nearest moves at most ~150px; scrolling back reverses it and at the top every group is
  back exactly where it started. `plDepth()` writes `--pgs` (the page scroll) on `scroll`, throttled to
  one frame, only while `body.plan-view` and not under reduced motion; `applyView` resets it (0 on
  other tabs). Every ribbon path was extended well past the frame so sliding never shows an end.
  `test-library.js` §15 drives a real wheel scroll down, part way up, and all the way up.
- **Plan glass polish 2** (2026-12-08). Note tables (editor and read-only) lose the full spreadsheet grid:
  a hairline between rows, a whisper between columns, a faint header band, soft 5px corners and a
  hairline outline, sized to their columns (`width:max-content`). The cell holding the caret wears a
  teal rim (`.ne-cur`, set in `plBarState`, dropped by `plClean` so it is never saved). The empty
  screen has a calendar icon, 40px padding and a shorter line. `test-library.js` §14.
- **Plan glass polish 1 (Sarjan QA 4)** (2026-12-08). Inside a segment the two panes ("Planned", "Add to
  this plan") are flat insets now (no second blur), the iOS way of grouping inside one sheet. Every
  Plan pill sits on the glass navy floor, so a ribbon behind it can no longer tint it (that is why
  "+ New segment" read blue); neutral glass for the New buttons, teal only for actions that commit
  (Ask, Add to plan). The chosen Income/Expense side is tinted in its own colour with a rim instead
  of grey. "Open the note" is a 28px teal glass pill; "Also" chips are wells.
  Also found by the gap check: every `.panel` lifts 3px on hover, and with no board that lifted the
  whole Plan page whenever the mouse came over it; turned off for `#planView .plan-skin`.
- **Plan: gap under the tabs, phone check, Sarjan QA 4 bugs** (2026-12-08). The owner saw extra space
  under the navigation on Plan: it was the old board's top padding (22px) left behind when the board
  went, so Plan's title sat 44px under the tabs against 22px everywhere else. Top padding is now 0 (all
  widths). A phone stress test (390/360/320, data typed in through the UI: long names, $1.2M balances,
  8 items, a past one, an edit, a pasted wide table, long links and tags, an answer) found nothing
  outside the screen; one real problem fixed: the phone Start box cut off a big balance, so it now
  grows to fit (`field-sizing:content`, 96–160px; 88–132px at ≤380). From Sarjan's QA 4: on a phone
  the tab strip now scrolls the active tab into view (`applyView`); the sub-line says "pick one below"
  on phones (`.pl-wide`/`.pl-narrow`); the title and sub-line carry a dark halo and the tab bar a
  deeper glass floor on Plan, since the white ribbon behind them took the sub-line to ~1.9:1; wells
  get the teal focus ring (the ask box showed none); an answer whose note or segment was deleted is
  cleared on rebuild. `test-library.js` §13.
- **Plan glass · step 4: rows as a transaction list** (2026-12-07). Planned rows are plain lines on the
  segment's pane, as in the first reference: no box per row, a hairline (`--gl-line`) between, a faint
  lift on hover; same data, controls and order. Done: the glass pilot is complete on Plan only.
  `test-library.js` §12 checks the rows, the glass sidebar, 5px pills and inset wells; `test-who.js`
  §13 now expects Plan's Add to plan to be the teal glass pill (Monthly still matches the app's main
  button).
- **Plan glass · step 3: sidebar, pills, wells, switch, toolbar** (2026-12-07). The list (`#plRail`) is a
  glass sidebar like the second reference: quiet rows with a calendar (segment) or page (note) icon
  drawn by `::after` masks, the chosen one a brighter raised pane (`--gl-fill-hi` + lit rim); on a phone
  it is a glass bar of chips. Buttons in Plan are glass pills with a lit rim (5px corners); Ask and Add
  to plan carry the teal. Text boxes, the segment name and start are wells pressed into the glass
  (`--gl-well` + `--gl-in-well`); the start keeps its teal tint. Income/Expense is a glass segmented
  switch, the note toolbar a glass bar, the answer card's value tiles wells. All scoped to `#planView`.
- **Plan glass · step 2: no board, glass cards** (2026-12-07). The Plan panel gives up its fill, edge and
  blur (padding kept; side padding 0 so content lines up with the tabs). The open segment, the note,
  the answer card, the ask bar and the empty card are each a pane of glass: `--gl-fill` (a light
  white gradient over a navy floor at .66) plus a top sheen, `--gl-blur`, `--gl-in` glints + `--gl-out`
  shadow, 7px corners, and a lit 1.5px ring drawn by a masked `::before` (`--gl-ring`). Segment and
  note also get the `#glBend` edge bend where `backdrop-filter:url()` is supported. Inner `.pl-card`s
  are a faint lift with a hairline. The floor was raised from .34 because a bright ribbon behind the
  glass took `--text-faint` to 4.06:1; at .66 it holds 4.78:1 (contrast test's 4.7 bar). Print: no
  glass on paper. `test-plan.js` §12 now asserts the glass (no board, blur, fill, 7px, ring, shadow).
- **Plan glass · step 1: backdrop, tokens, edge-bend filter** (2026-12-07). The owner chose an iOS-style
  glass look for Plan (pilot; other tabs unchanged), soft-square corners a touch softer than 6/4px (7px
  cards, 5px controls). The Plan backdrop (`.planfield`) is now deep navy with glossy chrome and teal
  ribbons drawn in one inline SVG (`.pgr`, 70s `pgDrift`, paused on other tabs and under reduced
  motion); the old waves `.pw-*` and motifs `.plm-*` are gone, and the app aurora fades out on Plan.
  Glass tokens on `#planView` (`--gl-fill`, `--gl-fill-hi`, `--gl-well`, `--gl-blur`, `--gl-ring`,
  `--gl-in`, `--gl-in-well`, `--gl-out`, `--gl-line`, `--gl-r` 7px, `--gl-r-sm` 5px) follow the
  open-source liquid-glass recipes (rdev/liquid-glass-react, liquid-glass-effect-macos). One hidden
  SVG filter `#glBend` (feTurbulence → blur → feDisplacementMap 38) is ready for the edge bend in
  Chromium. `test-plan.js` §13 now checks the ribbons and their pause/resume.
- **Plan · Sarjan QA 3: looks and motion** (2026-12-04). From Sarjan's report-only review (13 items),
  all done:
  - **Motion:** `plIn` (fade + 4px rise) on the answer card (.22s), an opened note or segment (.18s),
    the table tools and the empty card; hover/press/focus transitions on list items, toolbar and
    answer buttons; all off under `prefers-reduced-motion`.
  - **No jumping:** the table tools now sit at the end of the toolbar (`.ne-bar .ne-tt`), so they
    appear without pushing the page down.
  - **Answer card:** picking something else, `+ New note` or `+ New segment` clears it; "Open the note"
    keeps it (`plSelect(kind,id,keepAnswer)`).
  - **Status:** "Saving…" (dimmed) / "Saved" sits beside the bin, blank until something changes.
  - **Focus:** the teal focus ring is on list items, toolbar and answer buttons.
  - **Hover:** answer card ✕ / Open / Also buttons have hover states; the active toolbar button is
    stronger; undo/redo are drawn icons.
  - **Phones:** the chip row and toolbar fade at their edges to show they scroll; notes start after a
    divider (`.pl-firstnote`); at ≤380px the two New buttons wrap under the title and share the
    row; at ≤360px a planned row's balance drops under its amount instead of running under the
    buttons.
  - **Empty state:** a dashed card with both New buttons; the ask box waits until there is something
    to ask about; the list's "0" counts are hidden.
  - **Tags and alignment:** the tags placeholder reads "e.g. …" in a fainter colour; the label uses
    the shared micro size; the list's first label lines up with the ask box.
  - Tests: `test-library.js` §11.
- **Notes: no versions, no dates** (2026-12-04). The owner edits too often for per-visit versions to
  mean anything: a note is now one page. `normalizePlan` keeps only the latest version (older copies
  are let go), every save replaces it, and the version chips, read-only old view, Restore,
  `plNoteSess`/`plNoteVer` and their CSS are gone. The status just says "Saving…" / "Saved". The list
  shows the first line of the page under the title instead of "v2 · 3 Dec 2026", and the Ask card
  names the note without a date.
- **Plan round 2 · step 4: table tools** (2026-12-04). With the caret in a table a strip (`.ne-tt`)
  appears under the toolbar: + Row (below the caret's row; from the header, at the top of the body),
  + Column (right of the caret, a heading cell in the header), − Row, − Column (an emptied table
  becomes a paragraph) and Delete table (`plTableOp`). Tab / Shift+Tab walk the cells; Tab in the last
  cell adds a row (`plTabCell`). The last 6px of any cell is a resize handle (the cursor turns into
  col-resize): dragging sets that column's `<col>` width, 40–600px. `plCols` makes one `<col>` per
  column (splitting `span`) from the current widths the first time. Tables with widths use a fixed
  layout; widths are saved with the page (the one style `plClean` keeps) and come back on reopening.
  A table wider than the note scrolls sideways inside it. Tests: `test-library.js` §10 (real clicks,
  Tab presses and mouse drags).
- **Plan round 2 · step 3: the OneNote-style editor** (2026-12-04). No Edit/Save any more: the title
  (`.ne-title`), Tags and the page (`.ne-body`, contenteditable) are live. A toolbar (`.ne-bar`):
  Text · H1 · H2 | B · I · U | bulleted · numbered list | Table (3 columns, header + 2 rows) |
  undo · redo, built on `execCommand` (Ctrl/⌘+B/I/U native); it shows where the caret is (block and
  bold/italic/underline, `plBarState` on `selectionchange`). "- " / "* " at the start of a line starts a
  bulleted list, "1. " a numbered one. Paste (`plPasteHTML`): clipboard html (Excel/Word, the
  `StartFragment` part) goes through `plClean`; plain text alone through `plTextToHTML` (tab rows →
  table). Saving (`plNoteSave`): 0.8s after typing stops ("Saving…" → "Saved · vN · date"), on
  clicking out of the note, on picking something else, on leaving the Plan tab, and before any
  full rebuild. One version per visit (`plNoteSess`): the first change of a visit opens a dated
  version, later changes in it update it; just opening adds nothing. Older versions open read-only
  with Restore (adds it back as a new version). A brand-new note left untouched is thrown away when
  you leave it. Web addresses are links in the page too (Ctrl/⌘+click opens). The list/detail grid
  columns may shrink (`.pl-shell>*{min-width:0}`), so on a phone a wide table scrolls inside the note
  instead of widening the page. Tests: `test-library.js` §3 (typed with the keyboard, real toolbar
  clicks) and §3b (Excel, Word and TSV pastes through a real paste event).
- **Plan round 2 · step 2: rich notes underneath** (2026-12-04). A note version is now `{t, html}`.
  `plClean(html)` rebuilds any html (typed, pasted from Excel/Word, pulled from another device) from a
  short list of tags — p, br, h1–h3 (h4–h6 → h3), b/strong, i/em, u, ul, ol, li, blockquote, table,
  colgroup, col, thead, tbody, tr, th, td (colspan/rowspan ≤ 20), and links (http(s) only, always
  `target=_blank rel="noopener noreferrer"`) — inside a `<template>`, where nothing runs or loads. The
  only style kept is a width in px on col/th/td (pt converted, 40–600). Everything else is unwrapped to
  its words or dropped (scripts, handlers, images, frames, `javascript:` links, Excel/Word classes,
  fonts, colours, `<o:p>`, `<!--[if]-->` blocks). Word bullets (a `<p>` with `mso-list` in its style)
  become real `<ul>`/`<ol>` lists without the typed "·" / "1." marks. `plHtmlText`, `plVerHTML` and
  `plVerText` read a version's html or words. `plParseHTML` gives Ask the same `{blocks, tables,
  sources}` from a rich note, so a pasted Excel table answers "Whats CIBC venture redemption value".
  Old plain-text notes are moved over once by `plMigrateNotes()` (in `renderPlan`, a format change so
  no sync stamp; every version, history kept) via `plTextToHTML`. Shown notes are cleaned every time,
  tables scroll sideways inside the note, and plain web addresses show as links. The Edit form's text
  box is now a rich editable area; the full editor is the next step. Tests: `test-library.js` §9
  with Excel- and Word-shaped clipboard html.
- **Plan round 2 · step 1: New buttons in the header; dates off notes** (2026-12-04). `+ New segment` and
  `+ New note` moved onto the Plan title row, top right (`.pl-head` / `.pl-newbtns`; smaller on phones,
  hidden on paper); the ask box now has its row to itself. At the owner's request notes no longer
  have From/To dates: the date boxes, the "Spend in this range" card, the SPEND tag and
  `plNoteSpend`/`plSpendHTML`/`plRange` are gone, and `normalizePlan` drops any stored `from`/`to`
  (so the step-6 entry below is superseded). Tests: `test-library.js` §7 (no dates) and §8 (header at
  1440/1024/390).
- **Plan · Segments + Notes, step 6: spend for a date range** (2026-12-04). A note with From/To shows
  **Spend in this range** under its text: the total, categories largest first (six, then "N more"),
  then ABI and POO, with the entry count. `plNoteSpend(n)` works it out live from `state.yf.txns`
  (never stored): expenses only, Monthly allocations (`allot`) left out — the same rule as Yearly's
  "Who spent what", so nothing is counted twice; From/To inclusive; From alone runs to today, To alone
  from the start. The list shows the range and total ("27 Nov – 1 Dec 2026 · $1,846.20"); same-month
  ranges read "1 – 2 Jan 2025". Coming back to the Plan tab (`applyView` → `plRefreshLive`) redraws
  the list and an open note, so an entry added on Yearly/Monthly shows up, without touching a form
  being typed in. No spending in the range says so. Tests: `test-library.js` §7.
- **Plan · Segments + Notes, step 5: Ask** (2026-12-04). An ask box (`#plAskForm`/`#plAsk`) sits left of the
  two New buttons; the answer card (`#plAnswer`) appears above the detail. Answers come only from what
  is saved (no AI, nothing leaves the device). `plAsk(q)`: filler words dropped; words stemmed
  (`plStem`); matched loosely (`plMatch`: same stem, prefix, same core once a final vowel is set aside
  — "venture" ≈ "Aventura" — or one/two typos by edit distance); widened through a small finance
  thesaurus (`PL_SYN`: points/rewards/miles, redemption/value/worth/cents, cash/bill, best/max,
  card, trip/travel/flight, spend/expense/shopping, save/goal/budget). Scored: note title ×2, tags
  ×1.5, text ×0.6; a table row only when its NAME was asked about, and then it outranks the note it
  lives in; segments by name and item names. The row answer shows "“venture” read as Aventura", the
  row name, the note and its saved date, every value under its column name, its explanation, the
  sources, **Open the note** (selects it with the row highlighted, `plNoteHit`) and up to four other
  matches. A weak match says "Did you mean …?"; none says so plainly. × clears. Phone segment
  header: the summary's flex basis is 0 so the bin no longer drops to a third line with a real
  balance ("0 items · ends $6,200" at 390px). Tests: `test-library.js` §5–§6.
- **Plan · Segments + Notes, step 4: reading a pasted note** (2026-12-04). `plParse(text)` reads a note
  each time it is shown (nothing extra stored): runs of 2+ tab- or pipe-separated lines become a table
  (first line = header, markdown `---` rules skipped, short rows padded); `#` lines are headings; text
  lines group into paragraphs, but a list item, a line opening in **bold**, or one opening with a table
  row's name starts its own; a paragraph like "CIBC Aventura: …" / "**CIBC Aventura**: …" / "RBC Avion —
  …" is attached to that row (`table.notes[row]`, longest name wins); links are collected as Sources
  (trailing punctuation dropped) and a line that is only links is not repeated. `plNoteBodyHTML`
  renders it: real table (first column left, numbers right, whole words only, scrolls sideways on a
  phone), explanations led by the program name in teal, **bold** kept, Sources as site-name links
  (`target=_blank rel="noopener noreferrer"`). Everything is escaped first. `plNoteHit` is ready to
  highlight an answered row (step 5). Sample note in `tests/lib-sample.js`; tests in
  `test-library.js` §4.
- **Plan · Segments + Notes, step 3: notes** (2026-12-04). `+ New note` (beside `+ New segment`) adds a
  note, selects it and opens the edit form: Title, optional From/To (saved swapped if backwards), Tags
  (comma separated), and a large paste-friendly monospace text box. Save appends a dated version only
  when the text changed (a new note's first save fills its v1). The view shows version chips, newest
  first; picking an older one shows its text under a "Showing v1 …" banner with **Restore this
  version**, which adds the old text back as a new dated version (history is never rewritten). Delete
  asks first and selects the neighbour. Cancel, or picking something else in the list, throws away a
  note that is still completely empty; otherwise unsaved typing is dropped and the saved note kept.
  All note edits are user edits (`planPersist`), so they sync. Titles, tags and text are escaped
  everywhere. `plNoteEditId` / `plNoteVer` hold the edit/version view state. Tests:
  `test-library.js` §3.
- **Plan · Segments + Notes, step 2: one layout** (2026-12-04). The Plan tab is now a list on the left
  (`#plRail`: SEGMENTS with "N items · ends $X", NOTES with version/date or a SPEND tag and date range)
  and the selected item on the right. The selected style is the first Library preview's (teal border +
  soft fill, no side bar). Segments have no caret and are always open: `.pl-seg.open` is the one on
  screen, the others are drawn but hidden (`.pl-off`) so print still shows every segment (and the list,
  buttons and notes are hidden on paper). Picking from the list is view state (`plSelect` →
  `planPersistView`, no sync stamp), and keeps keyboard focus across the rebuild. `+ New segment` sits
  top right and selects the new one. Deleting selects the neighbour. A full `renderPlan()` now clears
  `plEditId` (a pencil left pressed in a segment you switched away from could otherwise turn the next
  Add into an overwrite). Below 1180px the segment's list and form stack. On phones the list is one
  sideways row of chips with the chosen one scrolled into view, and the phone Start box is 96px (78px
  cut off "$3,000"); at ≤380px it is 88px and the "Start" word is hidden (the box keeps its
  aria-label) so the bin stays on the Start line down to 320px. The header's "N segments" count moved into the list. Notes show read-only for
  now. `test-plan.js`: the caret/triangle sections became list sections.
- **Plan · Segments + Notes, step 1: data** (2026-12-04). The Plan tab is becoming one layout: a left
  list of Segments and Notes, the selected one on the right (approved preview). This step only adds the
  data: `state.plan.notes = [{id,title,tags,from,to,versions:[{t,text}]}]` (newest version last;
  `plNoteText(n)`; a note with From/To also shows the spend in that range -- no separate event type) and
  `state.plan.sel = {kind:'seg'|'note', id}` (falls back to the first segment, then note). Both live
  inside `state.plan`, so storage, sync and reset need no change. `normalizePlan` repairs bad dates,
  times, tags and ids. New suite `tests/test-library.js`.
- **Header back to one row** (2026-12-03). The owner wanted the original look (their reference image):
  brand on the left, CAD/USD + accounts + Live + Settings right-aligned beside it. The All / ABI / POO
  filter (`#dWhoSeg`) moved from the top row to the right end of the page-navigation row (Dashboard
  only, the slot Monthly uses for its Month picker), and QA 1's forced own-line `.topctl` was undone at
  desktop widths: the controls sit beside the brand at 1440/1280, with RRSP on and the long "Fetch issue
  — retrying" status, and the navigation stays at one height on every tab. Below 1200px (where they no
  longer fit beside the brand) they take their own line on every tab with 14px above the navigation.
  `test-ui.js` header checks updated.
- **QA2 D · Plan header and Monthly tiles on a phone** (2026-12-03, second pass #10, #12). The Plan
  segment header broke into three ragged lines (a 40px-indented Start pushed the summary and bin down).
  At ≤520px: no indent, 8px gaps, a 78px Start box, 10px summary -- name on one line, Start + summary +
  bin on the next, down to 360px. The empty list says "add your first item with the form" (it said "on
  the right", but on a phone the form is below). Monthly's four summary tiles sit two by two on phones
  instead of four full-width. (Nested-card padding was left as is.) Pinned in `test-who.js` §25.
  This completes the recommended items from Sarjan's second pass; #4 (input fills per tab), #11
  (Contributions chart width) and the minor list were left for the owner.
- **QA2 C · Archives key and empty panel; FHSA dialog focus** (2026-12-03, second pass #7–#9).
  Month by month gets an Income / Spent key (`.arc-key`) in the OWNER's Archives colours (Sarjan
  suggested Yearly's; the owner picked these in October, so they stay). The empty state is the standard
  glass panel (22px radius, blur) instead of Archives' flat inner-panel look. The FHSA-off radios drop
  the global square focus outline; the focused option card is outlined instead. Pinned in
  `test-who.js` §24.
- **QA2 B · the $ scale stays in view on phone charts** (2026-12-03, second pass #3). Phone charts are
  drawn wider than their card and scroll; their y-axis labels scrolled away (Contributions showed no C$
  scale, Yearly opened on Aug–Dec with none). `chartAxisPin(svgId)` lays a copy of the axis labels
  (`.yaxis-pin`, with a fade so bars slide under it) over the scroller's left edge, outside it; drawn
  after each chart render, on resize and on tab switch, and only while the chart actually scrolls.
  (The suggested "scroll Yearly's month table with the chart" was not done.) Pinned in `test-who.js` §23.
- **QA2 A · phone sizing** (2026-12-03, second pass #2, #5, #6 and the #10 leftovers). On phones (≤560px)
  every `input`, `select` and `textarea` is 16px (`!important`, as tabs size their own fields more
  specifically) so iOS never zooms on tap; form buttons (`.cashform/.hform/.calc-actions .btn`,
  `#meSave`, `#sellSearch`) are 42px like the fields; Yearly transaction dates never wrap. At ≤380px the
  header filter buttons tighten so five account options fit 360px. At ≤360px Past sells' two date boxes
  stack (at 16px they no longer fit side by side; `test-mobile.js` 320px reachability caught it).
  Pinned in `test-who.js` §22.
- **QA2 1 · Monthly's empty messages in view on a phone** (2026-12-03, Sarjan's second pass #1). The
  trend chart's "No data" was centred across its 760px phone width (only "No" showed) and the empty
  Category-by-month row across an 877px table. An empty chart's scroller gets `.nodata` (SVG back to
  100% width); an empty matrix is hidden behind `#meMatrixEmpty`, a plain centred message (which also
  removes the dark empty band on desktop). `test-contrast.js` §8's heading probe now shows the table it
  measures; a `test-mobile.js` tooltip check polls for the scroll event instead of waiting 150ms.
  Pinned in `test-who.js` §21.
- **QA 23 · short Quote link label** (2026-12-03, minor). "Quote link — where the ↗ beside a ticker
  goes" wrapped on a phone; it is now "Quote link", with the explanation as the field's tooltip. Pinned
  in `test-who.js` §20. This completes Sarjan's QA list (groups 1–2, the mint buttons and the minor items).
- **QA 22 · tab-order arrows you can hit** (2026-12-03, minor). The ‹ › in Settings → Tab order were
  ~10px, 11px, in the faint ink. They are now 24×24 targets in `--text-dim` at 13px; the pills trim
  their padding (5px 2px 5px 8px, 3px gaps) so they keep the 36px height and still fit one line with
  "Reset to default" (the drawer's no-scroll budget, `test-storage.js`). Pinned in `test-who.js` §19.
- **QA 21 · Category by month heading** (2026-12-03, minor). The pinned CATEGORY header cell's dark fill
  read as a stray block over an empty table. Above 520px (where the matrix fits and nothing scrolls under
  it) the header cell is transparent; a phone keeps the fill. `test-contrast.js`'s matrix-chrome check
  now reads a body cell (header only checked for stickiness). Pinned in `test-who.js` §18.
- **QA 20 · Archives empty state** (2026-12-03, minor). "No years archived yet" was a bare line; it now
  sits centred in a panel (`.arc-empty`), like every other empty state. Pinned in `test-who.js` §17.
- **QA 19 · coloured names in "Sell whose …?"** (2026-12-03, minor). The picker's ABI / POO wear the
  `.who-abi` / `.who-poo` gradient text, as everywhere else Who appears. Pinned in `test-who.js` §5.
- **QA 18 · no spinner in dialogs** (2026-12-03, minor). `.modal input[type=number]` is a plain text field
  (`appearance:textfield`, WebKit spin buttons hidden): the light native spinner in the Sell box sat out
  of the dark theme. Pinned in `test-who.js` §16.
- **QA 17 · "Cash" + tag** (2026-12-03, minor). Available balance rows read "TFSA cash [TFSA]", naming the
  account twice, with the tags at uneven x. Each row's word is now "Cash" (`.cl`), so the coloured tag
  names the account and the tags line up (phones still show the tag alone). Pinned in `test-who.js` §15.
- **QA 16 · FHSA label clears 4.5:1** (2026-12-03, minor). The FHSA account label's text is `#C4B5FD`
  (a step lighter than `--violet`), lifting it from 4.44 to over 4.5:1 on the Contributions glass; the
  `test-contrast.js` exception for it is removed, so the suite now enforces the bar there. The fixed
  hex beat the print palette, so print sets it back to the print `--violet` (a follow-up commit: the
  first one went in with two print checks failing).
- **QA 15 · Monthly's panels sit like the rest** (2026-12-03, minor). Panels were ~8px apart with a bright
  .50 top highlight and side/bottom rims that read as heavier borders. `#monthlyView>.skeu-panel` now
  20px apart (overriding the inline 8px), and `.skeu-panel` uses the shared `--stroke`/`--stroke-top`
  border with a soft .08 inset. Pinned in `test-who.js` §14.
- **QA 14 · one main-button look** (2026-12-03, #8). Monthly's "Add expense" / "Add to expenses"
  (`.skeu-btn.primary`) and Plan's "Add to plan" (`.pl-addbtn`) were bright mint pills with dark text;
  they now use the app's main-button glass gradient (as `.btn.primary`) with light text. Also: a Plan
  test clicked "the last row" for an item dated 2026-12-02, which stopped being last once the calendar
  passed it; it now clicks that item's own row. Pinned in `test-who.js` §13.
- **QA 13 · PIN screen tidy** (2026-12-02, #14). The four floating "+$" figures each animated for the whole
  3.6s cycle from their own spot, so all four overlapped each other and the sparkline. Each now owns a
  0.9s slot (`pinFloat` visible 0–25%, the existing delays hand it on) and rises from one spot above the
  sparkline's end, clear of the ticker. While the gate is up `html.pin-locked` drops the reserved
  scrollbar strip (`overflow:hidden; scrollbar-gutter:auto`); removed on unlock and on every path that
  hides the gate. Pinned in `test-pin.js` §7.
- **QA 12 · Monthly import fields line up** (2026-12-02, #12). "Statement source (optional)" wrapped on a
  phone, putting its box ~13px below "Allot all to". Label now "Source (optional)" and the row is
  `align-items:end`, so the two controls share a bottom line. Pinned in `test-who.js` §12.
- **QA 11 · the ABI | POO tiles come up on a phone** (2026-12-02, #10). In the one-column layout
  (≤900px) the tiles stacked after Holdings, Eye on Stocks and the calculator, ~3 screens down.
  `dashLayout()` now puts `statRow` straight after `heroCard` there (desktop columns unchanged), and a
  `matchMedia` listener re-places on crossing the breakpoint. `test-ui.js` panel-order check updated.
- **QA 10 · one control size on a phone** (2026-12-02, #9). The phone rule raised `.cashform input` and
  `.hform` controls to 16px but not `.cashform select`, so Contributions' drop-downs were 13.5px / 39px
  beside 16px / 42px boxes (and iOS zooms under 16px). `.cashform select` joins the rule; every
  control there is 42px at 16px. Pinned in `test-who.js` §11.
- **QA 9 · Monthly's Add expense after its fields** (2026-12-02, #7). The button's markup sat between
  "Allot to" and Contributor, so on a phone it asked for a submit before half the fields. It now follows
  Category: end of the second row on desktop, last on a phone. Pinned in `test-who.js` §10.
- **QA 8 · month charts open where the data is** (2026-12-02, #4). On a phone the Yearly (and Monthly)
  chart opened centred on this month -- December -- showing empty bars while the table below started at
  JAN. `chartOpenFrac(year, keep)` aims at the latest month holding an entry (capped at this month for
  the current year; January when the year has none). Pinned in `test-who.js` §9.
- **QA 7 · even holdings rows on a phone** (2026-12-02, #2). The live-price arrow dropped onto its own line
  and "· manual" wrapped under the account, so rows had uneven heights. The arrow + percent span
  (`.pxd`) never wraps; "· manual" (`.man`) is hidden at ≤520px and kept on desktop. Also: the Yearly
  highlights hover test now waits for the hover instead of a fixed 200ms (it failed once on timing
  under full-suite load). Pinned in `test-who.js` §8.
- **QA 6 · phone tables** (2026-12-02, #1). Any `.tscroll` wider than its card fades at the right edge
  while more is off to the side (`.more`, set by `tscrollFade()` on render, scroll, resize and tab
  switch). On a phone (≤520px) the Holdings and "Total contributions by year" tables pin their first
  column (`position:sticky`, opaque panel colour, soft right shadow); Holdings pins at `left:-6px` to
  cover the 6px left padding its scroller keeps for the broker mark. Desktop unchanged. Pinned in
  `test-who.js` §8.
- **QA 5 · Total says how much Other it holds** (2026-12-02, #11). ABI's and POO's Total include Other,
  which has no tile (the owner's choice), so the column did not add up by eye. The foot now reads
  "incl. Other C$x" when that person has Other money, "All accounts" otherwise. Pinned in
  `test-who.js` §7.
- **QA 4 · phone cash columns** (2026-12-02, #13). At ≤520px the ABI and POO figures are 16px apart with
  a faint rule before POO's; each account name stays on one line (`.cl`); at ≤420px the name is hidden
  and the coloured tag alone names the row (no room for "TFSA cash" beside two figures). Amount
  placeholder "500" (was cut off at 360). Pinned in `test-who.js` §6.
- **QA 3 · Contributions follow the switches** (2026-12-02, #6). "Total contributions by year" builds
  its columns from `yearlyAccts()`: TFSA always; FHSA and RRSP while switched on or while any deposit in
  them exists (a switched-off FHSA's history keeps its columns until it is empty). RRSP gets ABI/POO
  columns, RRSP-only years are listed again, draft rows offer RRSP boxes and `saveYearly()` writes
  them (`rrspAbi`/`rrspPoo`, coerced with the others). The chart legend shows FHSA and RRSP exactly when
  their bars can show (`#lgF`/`#lgR`); the help text says "each account's totals". Pinned in
  `test-accounts.js` §6.
- **Fix: the history chart drew at NaN with two points in one millisecond** (2026-12-02). `x()` divides
  by the time span, so two snapshots at the same moment gave every path NaN coordinates (a rare page
  error, seen once under full-suite load). Now treated as "not enough history yet". Pinned in
  `test-accounts.js` §7.
- **QA 2 · Contributions cards stay in line** (2026-12-02, #5). The RRSP card's "No limit set — type
  your RRSP room in Annual limit" wrapped and pushed its bar and form ~17px below the others'. Now "No
  limit set — add RRSP room below", and the cards are flex columns with the bar at `margin-top:auto`,
  so a longer message on any card (e.g. the over-limit warning) can no longer misalign them. Pinned in
  `test-accounts.js` §4.
- **QA 1 · the navigation never jumps** (2026-12-02, Sarjan's QA #3). The filter row wrapped under the
  brand only on the Dashboard (its extra filters), so the page navigation moved ~55px between tabs.
  `.topctl` is now always its own line (`width:100%`) with `min-height:42px` (one control high), so on
  desktop the navigation sits at the same height on every tab and account setting. On a phone the
  Dashboard's filters fill several lines; reserving that on every tab would cost half a screen, so the
  phone is left as it was. `run-all.sh` now prints each failing check by name. Pinned in `test-ui.js`.
- **Header: the filter row's gap is back** (2026-12-02). With the All / ABI / POO filter, `.topctl` no
  longer fits beside the brand on desktop and wraps under it; desktop `header` had `gap:0;
  margin-bottom:0` (the tall logo used to provide the spacing), so the page navigation sat flush under
  the filters. Desktop header now `row-gap:14px; margin-bottom:16px` (16px filters→navigation at
  1440/1280/1024; the phone rule is unchanged, 12px). Pinned in `test-ui.js`.
- **Who step 4: holdings marks, shared rows, import per person** (2026-12-02). Each holdings row's
  sub-line starts with a blue **A** and/or purple **P** (`.ap b.a/.p`), then the account and "manual";
  CAD/USD is gone (the C$ / $ on the figures says it). A stock both people hold in the same account,
  currency and broker is ONE row: shares and cost added, average from the total cost, both marks.
  Sell and Remove on such a row open `#whoPickModal` ("Sell whose VFV?", one button per person with
  their share count; Escape/backdrop/Cancel close it); the Q broker toggle applies to both. Import
  has Select account and Who (`#impWho`) on one line; an import matches, updates and (with "remove
  not in file") prunes only that person's positions. Print gets solid teal/violet for the marks and
  the cash-column heads. Pinned in `test-who.js` §5.
- **Who step 3: POO's tiles and the Who filter** (2026-12-02). POO's grid column shows POO's own
  positions and cash (no more greyed placeholders). A Dashboard-only All / ABI / POO filter (`#dWhoSeg`,
  `dWho`) sits beside the account filter: it scopes `inScope()` and `cashInScope()`, so the big total,
  its label ("… · POO") and the holdings list follow it. The history chart stays the household
  whatever it says (owner's choice). Pinned in `test-who.js` §4.
- **Who step 2: the forms** (2026-12-02). Add a position gets a Who drop-down (`#fWho`): Symbol |
  Account | Who on the first line (`.hform.six`; Who takes its own line on a phone), Quantity | Buy
  price below. Available balance shows each account's cash for ABI and POO side by side under
  gradient ABI | POO heads (`.cashhead`; POO figures `#cashTP/#cashFP/#cashRP/#cashOP`), and its form
  gets Who (`#cashWho`) beside Account (`.cashform.three`). A buy of the same symbol by the other
  person is a separate position; a withdrawal can only draw on that person's own cash. Pinned in
  `test-who.js` §3.
- **Who: ABI / POO, step 1: the data** (2026-12-02). Positions and past sells carry `who`
  (`whoOf()`: anything without one is ABI's, so all existing data is ABI's, the owner's call). ABI's
  cash stays in `state.cash` (so older devices and payloads mean the same thing); POO's is
  `state.cashPoo` (`sparta.dash.cashPoo`, synced as `cashPoo`; a payload without it leaves the local
  copy alone). Helpers: `cashBox(who)`, `cashAll(who?)` (no argument = household), `cashAcct(a)` (both
  people), `heldBy(who,acct?)`. Buying, selling, correcting and undoing a sale use the owner's cash and
  match the owner's position; Add money/Withdraw and Add a position read `#cashWho`/`#fWho` (ABI until
  step 2 adds them). The big total, the account filter and the history chart are the HOUSEHOLD -- the
  owner chose one combined chart, no per-person line. ABI's grid column now counts only ABI's
  positions and cash. RRSP off clears both people's RRSP cash; FHSA off moves each person's money to
  their own target account, and never merges positions across people. Dashboard shortcuts (Base
  TFSA/FHSA/RRSP) stay ABI's -- the owner no longer uses them. New suite `tests/test-who.js`.
- **Account labels: soft rectangle** (2026-12-01). Owner chose none of Sarjan's three new treatments;
  instead the current label with "mostly rectangle, soft corners". Account labels (TFSA / FHSA / RRSP /
  Other: grid tiles, Available balance, Contributions card headers, deposit-log Account column) carry
  `.is-acct` and get `border-radius:5px`; the ABI/POO and IN/EXP tags, which share `tag-tfsa`/`tag-fhsa`,
  keep the pill. Per Sarjan's note, FHSA's wash on account labels is .10 (was .15), lifting the
  Contributions reading from 4.07 to 4.44:1; `test-contrast.js` record updated. Pinned in
  `test-accounts.js` §5.
- **Account grid: one block, outer corners drawn by the tiles** (2026-12-01). The owner preferred the
  first look (8px tiles, 6px gaps, one block) and marked only its four outer corners as wrong: the
  wrapper clipped them at 22px while the tiles stayed 8px, so border and glass did not follow the
  curve. Tiles are back to 8px with no hover lift, and `acctCorners()` (called from `render()`) gives
  the first and last visible rows `.tl/.tr/.bl/.br`, which set `--radius` on that tile's own outer
  corner; nothing clips. Supersedes the full-radius-per-tile entry below. Pinned in `test-ui.js` for
  RRSP off, RRSP on and FHSA off.
- **ABI / POO grid headings in their colours** (2026-12-01). Owner: ABI and POO in the colours the
  Contributions tab assigns them. `.acct-heads` spans are gradient text -- ABI teal→sky
  (`--teal`→`#7DD3FC`), POO violet→pink (`--violet`→`#F0ABFC`), as `.seg button.active` / `.poo`.
  Print gets solid teal / violet inside the single `@media print` block (test-print §3 requires one).
  Pinned in `test-ui.js`.
- **Account tiles: full glass cards** (2026-12-01). The owner saw small inner corners and no lift
  on the new tiles. Each tile now has the panel radius (`--radius`, 22px) on all four corners and the
  standard `.panel` hover lift; `.acct-wrap` no longer clips (`overflow` visible). Padding stays 16px,
  so six-figure balances keep 22px on a phone. Pinned in `test-ui.js` (radius + lift checks).
- **Accounts step 5: RRSP on Contributions and in Archives** (2026-12-01). A third card, "RRSP —
  <year> contributions" (`cRrspAmt`, `depAmtR`/`depWhoR`/`depYrR`/`limR`/`depBtnR`, `.rrsp-only`),
  using `depositContrib('RRSP')` -- independent of Dashboard cash, as the owner asked, exactly like
  TFSA/FHSA. `defaultLimit('RRSP')` is 0 (room depends on income): the card says "No limit set" until
  one is typed; limits live in `limitsY['RRSP-<year>']`. The FHSA card carries `.fhsa-only`; its
  deposits, bars and log rows stay when FHSA is off. Cards share one row (`.statrow.cstat`,
  auto-fit). The chart draws a third, orange RRSP bar per year only while RRSP is on or the window
  holds an RRSP deposit (two bars otherwise, same offsets as before); the summary line and the log
  (orange tag) count RRSP; the edit-deposit dialog offers RRSP. "Total contributions by year" has no
  RRSP column, so RRSP-only years are left out of it. Archives: `arcSnapshot` stores `abiR`/`pooR`
  (`ARC_CONTRIB`); the Contributions tile adds an RRSP column only for a year with RRSP money
  (`.l.r3`, 13 columns), and on a phone (≤520px) each person's RRSP drops to a second line under their
  TFSA. Pinned in `test-accounts.js` §4.
- **Accounts step 4: the switches in Settings** (2026-12-01). Dashboard shortcuts gains **Show FHSA**
  (`#swFHSA`, ticked) and **Show RRSP** (`#swRRSP`, not) on the right of its heading, and a Base RRSP
  pair; the amount/button pairs sit on ONE row (flex, so a hidden pair leaves the row; a pair a line
  on narrow screens). `setBase()` takes RRSP. Unticking RRSP confirms, naming the cash, positions and
  RRSP deposits that go (Cancel re-ticks and changes nothing), then sets RRSP cash to 0 and removes
  them (`rrspTurnOff`). Unticking FHSA opens `#fhsaOffModal`: Move to RRSP (default; switches RRSP on
  if off), Move to TFSA, or Gone. A move merges a same-symbol, same-currency position at the weighted
  average (`acctMoveHoldings`) and adds the cash; Gone drops the positions and zeroes the cash. Past
  FHSA deposits are always kept. Escape/backdrop/Cancel close it and re-tick the box. The checkboxes
  drop the drawer's 36px control minimum, so the drawer stays under its 660px no-scroll budget
  (`test-storage.js` 2c). Pinned in `test-accounts.js` §3.
- **Accounts step 3: the ABI | POO grid** (2026-12-01). `#statRow` is now `.acctbox`: an ABI | POO
  heading over `.acct-grid`, two columns and a row per switched-on account -- Total (`totVal`, every
  account incl. Other, whatever the filter), TFSA, FHSA (`.fhsa-only`), RRSP (`rrspVal`,
  `.rrsp-only`). Each tile is labelled by its coloured tag alone (the owner asked for one label, not
  two). POO's column (`pooVal`, `pooTVal`, `pooFVal`, `pooRVal`) is a $0 placeholder that follows
  the currency switch; nothing writes to it. Other has no tile (counted in Total). Tiles are one size
  (22px figures, label row fixed at 22px so tag and "Total" rows match), 6px gaps, one rounded
  outline, no hover lift. `STAT_NUMS` lists all eight for `statFit()`. The old Other card is gone.
  `test-ui.js` "account grid" and "balances fit" sections rewritten.
- **Accounts step 2: the Dashboard panels** (2026-12-01). `DASH_RIGHT` puts Add a position above
  Available balance (owner's choice). Available balance gains an RRSP cash row (`#cashR`) between FHSA
  and Other; `#cashAcct`, `#fAcct` and `#impAcct` gain an RRSP option; `#acctSeg` gains an RRSP button
  (painted orange when active, `acctSegPaint()`). FHSA's row, option and button carry `.fhsa-only`,
  RRSP's `.rrsp-only`; `acctApply()` also disables and hides a switched-off account's `<option>`s
  and moves any picker sitting on one to TFSA. `mapAccount()` files an imported RRSP row under RRSP
  while RRSP is on, Other while off. Pinned in `test-accounts.js` §2; `test-ui.js` panel order updated.
- **RRSP and the account switches, step 1: the data** (2026-12-01). Owner: RRSP for ABI and POO,
  switchable (starts **off**), and FHSA switchable too (starts **on**; it goes when they buy a home).
  `cash3` gains an `RRSP` bucket; `state.acctOn` `{FHSA,RRSP}` is stored as `sparta.dash.acctOn` and
  synced in `corePayload`/`applyPayload`. `ACCTS`, `cashAll()`, `acctIsOn()` and `acctApply()` (puts
  `rrsp-off` / `fhsa-off` on `<body>`; elements marked `.rrsp-only` / `.fhsa-only` hide by it, and an
  account filter on a switched-off account falls back to All). History points record RRSP; the cloud
  point carries it as a FIFTH slot, so old four-slot points decode unchanged with no RRSP figure.
  Colour `--rrsp:#FB923C` (soft orange, the owner's pick), `#9A4A0B` in print; `.tag-rrsp`.
  New suite `tests/test-accounts.js`.
- **Archives says ABHI** (2026-11-27). The owner wants ABHI wherever Archives names a person (the
  same length as POO): the Contributions tile, the Month by month hover, and highlight text such as
  "Who spent what". `arcName()` swaps it at render; the contributor key and the sealed text stay
  ABI, and the other tabs keep ABI. Pinned in `test-archives.js` §16.
- **Stock Calculator: thousands separators** (2026-11-27, review). `calcFmt` printed large figures
  bare ("cost 262345675.50") while every other figure in the app is grouped. The whole part is now
  grouped ("262,345,675.50"); decimals are unchanged. Pinned in `test-calc.js` §1.
- **Contributions fit a 360px phone** (2026-11-27, review). The 9-column grid was 16px wider than
  the tile at 360px (and 1px short of overflowing at 390px). At ≤420px the tile padding, column gap
  and divider margins tighten and the text drops to 11.5px; it now fits even with $95,000 / $16,000.
  Pinned in `test-archives.js` §15.
- **Contributions: gold heading, ABHI, hairline divider** (2026-11-27). The green heading matched
  TFSA beside it, so `--hl-contrib` is now soft gold `#EFCB68`, clear of teal, violet and the four
  highlight tones. The tile labels ABI as "ABHI" (display only; the contributor key is still ABI).
  The typed | is now a 1px hairline (`.sep`), still on the shared grid so it lines up.
- **Archives Contributions as an aligned table** (2026-11-27). Owner's format:
  `ABI → TFSA $1,500 | FHSA $8,000`, POO underneath. `arcContribLine` now emits one 9-column grid
  shared by both rows (name, arrow, TFSA, $, figure, |, FHSA, $, figure), so the $ signs, the
  right-aligned tabular figures and the | sit at the same x on both lines whatever the amounts.
  Heading back to the green it had (`--hl-contrib:#2DD4BF`), TFSA in the Dashboard teal, FHSA in
  violet, figures in plain `--text` at weight 400, all centred; the tile's ice-blue fill is kept.
  Pinned in `test-archives.js`.
- **PIN: once per tab** (2026-11-27). Owner's rule: "enter this once, if authenticated then fine on
  the tab or browser till I close that tab." On the phone a restored tab was being reloaded by the
  browser, and each fresh load asked again. A successful unlock now writes a fingerprint of the PIN
  to `sessionStorage` (`sparta.pinOk`); the pre-paint script skips the gate when it matches. That
  survives reloads of the same tab and clears when the tab closes; a new tab asks; a changed PIN
  asks again. A PIN pulled from the cloud now locks a tab nobody has unlocked (`applyPayload`).
  Settings reads "asked once per tab". Pinned in `test-pin.js` §5–§6.
- **No lines between Yearly's table headings** (2026-11-27). `#yearlyView .htable thead th` carried
  `backdrop-filter:blur(6px)` per cell; per-cell blurs disagree at shared edges, drawing a faint
  vertical seam between headings on all three Yearly tables (brightest 16-19 luminance against its
  neighbours). The blur is gone, the band's tint stays; seams now measure under 2. It predates this
  week's changes (identical at `0d1f80e`). Pinned in `test-contrast.js` §14.
- **Notes on Yearly transactions** (2026-11-26). Owner's spec: Yearly only, free text, opening
  inline for now. A note icon sits inside the right end of the Description box (`#yfNoteBtn`);
  pressing it opens a full-width Note box (`#yfNote`, max 1,000 characters) under the form row. The
  icon turns teal when the note has text. In the list, a row with a note shows the same icon right
  after its description (`.yf-note-tog`); clicking it inserts a note row directly under the
  transaction, and a second click folds it. Open notes are kept in `yfNoteOpen`, so a re-render
  (any edit or sync) leaves them open. Editing a row loads its note; emptying it on save removes it.
  - Stored as `t.note` on the row in `state.yf.txns`, so it saves and syncs with the transaction.
    `normalizeYF` coerces it to a string and drops a blank one; the list writes it with
    `textContent`, never as markup, and keeps line breaks (`pre-wrap`).
  - On a phone the table scrolls sideways, so the note box is capped to the screen width.
  - Both icons are hidden in print; an open note prints under its row.
  - The owner's screenshot drew the icon next to the category name on rows with no description;
    it was placed after the DESCRIPTION, as the spec's words say. Worth confirming with them.
  Pinned in `test-ui.js`. `test-ui-edits.js`'s Contributor/Description pairing check now compares
  the form's grid cells, since the Description box gained a wrapper.
- **Account balances fit their cards** (2026-11-26). At 1440px each Dashboard account card has
  158px of content and "C$952,084.88" at 26px is 176px, so a six-figure balance ran past the card's
  edge. The owner's balances top out at six figures (C$999,999.99). `statFit()` runs after
  `render()` writes the four balances, on resize, and when the Dashboard is shown: it shrinks the
  figure only as far as the widest one needs, and gives all four cards that same size. Where the
  figures fit they keep 26px; a phone, with full-width cards, never shrinks them. Measured at
  1440/1280/1024/390 with C$999,999.99: inside the card at every width. Note that at 1024px even a
  five-figure balance did not fit at 26px, so it now shrinks there too. Pinned in `test-ui.js`.
- **Full-ledger contrast pass** (2026-11-26). Sampling the painted pixel on the five-year fixture
  (fuller, lighter pictures behind the glass than the small test fixture) found 27 pieces of text
  under 4.5:1; all 27 now clear it, lowest 4.59:1. The inks:
  - `--sk-dim` `#93A2B8` -> `#B6C3D5`: Monthly's labels, "TOTAL SPENT", "DAILY AVERAGE", table
    headings. The Monthly glass runs `brightness(1.06) saturate(210%)`, which lightens what is
    behind every label on that tab. `.skeu-drop-sub` now uses the token instead of its own grey, and
    the "(optional)" hint lost its extra `opacity:.85` (it was 3.06:1).
  - Yearly chart `$` axis: hardcoded `rgba(234,240,250,.5)` -> `.74` (was 3.35:1).
  - `.yf-mtable th` -> `--text-dim` (month headings were 4.06-4.4:1 on the table's tinted band).
  - `--yf-c-mov` `#E55959` -> `#F06C6C` ("Moved else", 4.39:1). Its KNOWN exception in
    `test-contrast.js` is removed.
  - Health/medical in `ME_COLORS` `#D9705E` -> `#E8806E` (Monthly bar name, 4.36:1).
  - Holdings `%` sub-lines: inline `opacity:.9` removed. On a phone with a large ledger the price
    line sampled 4.45:1 even at .9; the smaller size sets the sub-line apart.
  Pinned in `test-contrast.js` §13. `test-ui.js`'s holdings sub-line probe now finds the lines by
  their text rather than by the opacity attribute that is gone.
  `test-plan.js` "the tile is clearly separated from the page" was flaky: with the mouse parked
  the Plan card reads 49.3 against a backdrop of 54.7, a difference of 5.4 against the check's
  threshold of 8, and it passed only when an earlier click left the pointer hovering over the card,
  which darkens it to 46.4. The owner chose to keep the card's look (2026-11-26), so the check now
  parks the pointer and measures at rest against a bar of 4. Six runs in a row read identically.
- **Charts are readable on a phone** (2026-11-16). Each chart is a fixed viewBox scaled to its
  card, so at 390px the Yearly, Monthly and Contributions charts came out 72 to 86px tall with axis
  labels 3 to 5px high. Below 560px each SVG now sits in a `.chart-scroll` box and is drawn 760px
  wide (520px for Contributions); the card scrolls it sideways, as the twelve-month table already
  did. Labels measure 9 to 10px. The owner chose this knowing the trade-off: about five months
  show at once instead of twelve. Laptop widths are unchanged.
  - **Where it opens:** `chartScrollTo()` centres the current month (Yearly, Monthly) or the newest
    year (Contributions), once per year shown, so a redraw never yanks a chart out of the hand of
    someone scrolling it. `applyView()` renders a tab before un-hiding it, so a chart drawn while
    hidden records its request and `chartScrollPending()` places it once the tab is showing.
  - **Tooltips:** the scroller wraps the SVG only; the tooltip stays its sibling, so it is not
    clipped, and it is placed from bounding rects so it lands on its mark at any scroll position.
    Scrolling a chart hides its tooltip, which would otherwise hang over the wrong month.
  Pinned in `test-mobile.js` (the chart section).
- **Yearly's figures are right-aligned** (2026-11-15). This REVERSES the earlier decision to
  centre the three Yearly tables (`#yfExpTable`, `#yfIncTable`, `.yf-mtable`). Centred, the right
  edges of one column's figures were up to 18px apart, so `$9,383` and `$18,508` could not be
  compared down a column. The owner chose right-alignment after seeing both side by side. The
  Planned input's box sits on the column's right edge and its text is right-aligned inside it;
  the category name stays left. Measured after: 0px spread in every column at 1440 and 390, no
  new sideways scroll. Pinned in `test-contrast.js` §12.
- **Large-ledger speed review** (2026-11-13). Nothing to fix. The existing probes still show
  every render near-linear in row count (`renderYF` 47 ms at 6,882 rows, nothing quadratic), and
  the new `tests/perf/profile-new-paths.js` covers what was added since. At 13,764 rows, four
  times the five-year fixture: all ten Ask chips together 3 ms, `yfHiBuild` under 1 ms,
  `normalizeDash` 0.1 ms, writing the ledger 19 ms, building and serialising the cloud payload
  12 ms. The one scale concern is storage, not time, and is the open item already recorded
  below: the pre-namespace originals are never deleted, so an upgraded browser holds two copies.
- **Print review** (2026-11-13). The hide list in `@media print` was written against `.btn` and
  its relatives, so controls that are not one still printed. Plan was the worst: its whole add
  form (date picker, Income/Expense switch, three empty boxes, a full-width teal button) under
  every open segment, with pencil, cross and bin beside the figures. Now hidden: `.pl-form`,
  `.pl-acts`, `.pl-segdel`, `.pl-caret`, `.pl-new`, the chart's `#rangeSeg`, `.collapse-btn`.
  `#calcPanel` is left off (six boxes that are always empty), and Ask prints only when it is
  holding an answer. Pinned in `test-print.js` §9.
- **Visibility review: headings that fell apart** (2026-11-13). Three headings are `display:flex`
  with `space-between` so a tag can sit at the far end, and each held bare text either side of a
  year `<span>`. That is three flex items, not one, so the Contributions cards were titled
  "TFSA —        2026        contributions" (86px holes at 1440 and 1280, 22px at 390) and
  Monthly's "CATEGORY BY MONTH ·" sat at the left edge with its year 871px away at the right.
  The phrase is now wrapped in one span, the way "12 MONTH TREND" beside it always was; the ids
  are unchanged. With it: the TFSA form began 4px lower than the FHSA form (`margin-top` 16 against
  12, now 12 on both, so every label and box in the pair shares a line), and the help text under
  "Total contributions by year" painted `\"yearly entry\"` with its backslashes, because it is
  static markup and not a JS string. Pinned in `test-contrast.js` §7.
- **Visibility review: a dialog that opened on its last line, and headings 4px off their
  columns** (2026-11-13). `askHelpOpen` focuses Close, which is the last thing in a card taller
  than the screen, so the browser scrolled the card to its end: "What you can ask" opened on its
  final paragraph with the title 154px above the screen at 1440x900, 316px at 1280x720 and 487px
  at 390x844. Now `focus({preventScroll:true})` and `scrollTop=0`; focus still lands on Close.
  On Monthly, the matrix cells take 8px from `#monthlyView .htable td` while the headings kept
  the 4px of `.me-matrix th`, so every month name ended past the figures under it (2.46px of ink,
  4px of box) and CATEGORY began 4px left of the names. The headings now give
  `calc(8px - var(--ls-label))` on the right, because the tracking after the last letter of an
  uppercase label is not ink, and no left padding except on CATEGORY: with 8px on both sides
  TOTAL stopped fitting its 54px phone column and pushed 3.5px out. Both 0.01px now at 1440 and
  390. Pinned in `test-contrast.js` §8 and §9.
- **Visibility review: two controls under a finger's width** (2026-11-13). Every button, select
  and input on the six tabs was hit-tested at 390px. All but two are 24px both ways or already
  carry a grown hit area (`.bk`, the Highlights dots; Plan's 14x19 caret sits in a header that is
  clickable across its whole 16px-padded width). The two: `#logToggle`, the Deposit log's
  heading-button and the only way to open the log, at **18px** tall, and `#askChipsBtn`
  ("Frequent questions") at **23px**. Both now carry a `::before` hit area the way `.bk` does,
  **34px** and **33px**, and neither is drawn any differently: the boxes still measure 18px and
  23px, and the year filter and the question box beside them are still their own targets.
  Pinned in `test-contrast.js` §10.
- **Visibility review: one size beside the scale** (2026-11-13). A census of every painted font
  size on the six tabs found one that no token names: `.yf-billnote`, the "$1,910 Bill Paid" /
  "$878 Spend" line under an amount in Yearly's Transactions, at **10px** in `--text-faint`. The
  9.5 and 10.5 steps are for tracked uppercase labels; this is a sentence-case money figure and
  was the smallest one in the app. Now `--fs-fine` (11px). A row carrying one grows 40px to 42px
  at 1440 and 47px to 48px at 390; the table is no wider and nothing wraps. Pinned in
  `test-contrast.js` §11. Left alone and worth knowing: `.acct-tag` is 10px on Dashboard and
  Contributions and 9.5px on Yearly, one role at two sizes, and neither is hard to read.
  Left as it was, deliberately: the add forms on the other tabs (cash, Add a position, the
  Yearly and Monthly entry rows) still print as empty boxes. The original print pass kept inputs
  on purpose because several hold data (planned amounts, starting balances), and separating the
  two is a per-form job. A collapsed Plan segment prints its header line only, as on screen.
- **Stock Calculator review** (2026-11-13). The arithmetic was sound; four edges of the input
  and formatting were not, all pinned in `test-calc.js` §8b:
  - A figure past 1e12 printed as `1e+21.00` (`toFixed` switches to exponent notation). Refused.
  - A sub-penny price showed as `0.00` because four decimals cannot hold it; `calcFmt` now uses
    eight below a cent.
  - A move too small for two decimals read `+0.00%` beside the word "growth"; it is `<0.01%`.
  - A number box holding unparseable text (`1e`) reports `value ""` with the characters on screen,
    so the block read as empty and the other stayed unlocked. `validity.badInput` counts as filled.
  - A form restored by the browser fills boxes without firing `input`, so the lock never ran;
    `calcLock` now also runs on `pageshow`.
- **PIN lock review** (2026-11-13). It is a screen lock, not encryption: the code is stored in
  the clear on the device and in `core`, by design. Two faults, pinned by the new `test-pin.js`:
  - **The lock stopped the mouse and not the keyboard.** The gate covers the page, but the app
    underneath stayed in the tab order: eleven Tabs reached it, and a note was added and typed into
    with the gate up. `pinInert()` now makes everything but `#pinGate` inert while the gate shows
    (unlock, setup and change alike) and releases it on close. Nothing drawn changes.
  - **A code nobody can type locked the owner out.** The keypad enters six digits; the gate went
    up for any non-empty code, so `12345`, `abcdef` or `""` from a hand-edited cloud record was a
    lock with no key on every device that pulled it. `pinCodeOk()` (`/^\d{6}$/`) is now the one
    test: in the pre-paint inline script, in `pinHasCode`, and on a pulled PIN. An untypeable code
    is treated as no lock, and Settings says Off rather than "On" with no lock behind it.
  Known and left alone: there is no limit on wrong attempts. Since the code is readable in
  localStorage by anyone with the device unlocked and devtools, a throttle would add delay
  without adding protection.
- **Plan tab review** (2026-11-13). Three faults, each reproduced in the browser and pinned in
  `test-plan.js` (the notepad one in `test-notes.js`):
  - **Expanding a segment counted as an edit.** The toggle went through `planPersist()`, so opening
    a segment to read it stamped `sparta.updatedAt`, raised the user-edited flag and pushed `core`.
    A laptop opened offline to look at a plan then outranked the phone on its next connect. The
    toggle now uses `planPersistView()`, which writes to this device only; the open state still
    travels with the next real edit.
  - **The 400ms debounce was a window in which the edit lived only in memory.** A starting balance
    or segment name typed and followed by a reload, a close, or a phone backgrounding the tab was
    lost with nothing to say so. `planFlush()` runs on `pagehide` and on the hidden half of
    `visibilitychange`. The notepad had the identical window and gets `notesFlush()`.
  - **A date of the right shape that is not a date** (`2026-13-45`, from a pulled or hand-edited
    record) printed as "45" with no month. `plDateOk()` checks it is a real calendar day.
- **Ask: the chips fold away, Highlights fills its card** (2026-11-06). Ten chips took three rows
  and most of the card before anything had been typed, so they now sit behind a **Frequent
  questions** disclosure at the right end of the heading row, folded on every load. The card opens
  on the input: 248px → 171px closed. Nothing is persisted — "hidden initially" means every load —
  and the open state lives on the element, so `askBuildChips` rewriting the container's contents
  cannot shut a list the reader opened.
  **`display:flex` outranks the UA's `[hidden]{display:none}`.** The first build set the attribute,
  announced it to a screen reader and left the chips on screen; a test asserting `el.hidden` would
  have passed on it. `.ask-chips[hidden]{display:none}` is the fix and `test-ask.js` §7b reads
  computed style and client rects, never the property.
  **Highlights now answers for the whole card.** It is stretched to Ask's height and shows one
  slide at a time, so no amount of content fills it — the layout has to. The panel is a flex
  column, the stage takes the slack, and the dots ride the bottom edge instead of sitting under the
  slide with the card empty beneath them.
  The heading floor went 19px → 23px: the bare eyebrow is 15px, the `(i)` button 19px and the
  disclosure 23px, and the floor has to be the tallest or the two cards' titles sit on different
  baselines across the gutter.
  One test lesson worth keeping: **`.panel:hover` lifts a card 3px**, and Playwright leaves the
  pointer where it last clicked, so two panels measured 3px apart for a reason the layout did not
  own. Geometry checks park the mouse first.
- **Past sells: the row buttons stopped stacking** (2026-11-05). `.sl-act` was
  `flex-direction:column` with a comment saying side by side would cost width the figures need and
  the rows were tall enough to hold both. That was circular: 28 + 4 + 28 is **60px**, and nothing
  else in the row is taller than a two-line cell at ~28px, so the stack was not fitting into a tall
  row, **it was the tall row** — every sale paid ~30px for a column holding two glyphs.
  Side by side, plus 23px buttons and 6px cell padding: **73px → 44px a row**, panel 927 → 695 over
  eight sales. The actions column goes 10% → 13%, paid for 1.5 points each by the two money columns,
  which still clear the widest real row (`BRK.B · Other · 12345`, seven figures).
  **The narrow step is not optional.** Two 23px buttons and a 3px gap need 49px; the 13% slot is
  42px at a 282px panel, and this table is `table-layout:fixed` inside `.tscroll`, so the 7px does
  not wrap — it becomes a sideways scrollbar under four short rows. The existing
  `@container (max-width:370px)` block narrows the glyphs to 17px.
  Known cost, accepted: the target is 23×21 against the 28px floor kept elsewhere; the ≤560px rule
  still gives it 28px of **height**, which is the dimension that matters in a table of 44px rows.
  `test-ui.js` pins the row height, the side-by-side layout, the new slot edges (0 / 20 / 40 /
  63.5%) and no sideways scroll at eight widths.
  One thing checked and NOT a bug: `sparta.dash.sells` is absent from `STORE_DATA`, so a
  pre-namespace copy would never be adopted — but Past sells (`2b89dd3`) landed after namespacing
  (`3741fdf`), so no such key exists.
- **The Ask / Highlights row swapped sides** (2026-10-31). Ask now holds the 60% column and
  Highlights the 40%: Ask carries ten chips, an input and a two-or-three-line answer, Highlights
  carries one short slide at a time, so the wide half belongs to the one that fills it.
  `align-items:stretch` keeps the pair level — a third row of chips grows Highlights to match
  rather than leaving a step. Highlights hides itself on a quiet year, so `yfHiBuild()` now also
  toggles `.solo` on the row, which collapses the grid to one column; without it Ask sat in a 60%
  box with a 40% hole beside it.
  **The ASK heading was wearing the drawer's eyebrow.** `.sec-head h3` is dimmer ink and wider
  tracking than `#yearlyView h3`, and `.sec-head h3` (0,1,1) outranks `.yf-h-neutral` (0,1,0), so
  the one card on the tab that used the `.sec-head` markup also looked like a different kind of
  card. Scoped overrides put it back on Yearly's own heading; the drawer keeps its own. The
  `(i)` button is 19px against a 12.5px eyebrow, so `.yf-toprow .sec-head` has a `min-height`
  floor — otherwise the two titles sat on different baselines across the gutter. `test-ask.js`
  §8 pins the order, the widths, the equal heights, the heading parity and the solo collapse.
- **Stock Calculator, under Eye on Stocks** (2026-10-31): average buying price and
  growth/decline, on the Dashboard. **Stateless and ledger-free on purpose** — it reads
  its inputs, prints an answer and keeps nothing, so there is no store to normalise, nothing to
  sync, and no way for it to disagree with the ledger; it is not connected to it. `test-calc.js`
  §9 pins that: no key written, the user-edited flag untouched, `sparta.updatedAt` unmoved.
  **Two blocks, ONE Calculate.** Whichever block you type in first greys out the other and
  `disabled`s its inputs, so the single button is never ambiguous about which sum it is doing and
  there is no third state where both hold half an answer. The lock is a consequence of what is
  typed, not a latch: delete what you typed and the other block re-opens. Clear sits to the left
  of Calculate and reaches the text boxes only.
  **The answer is on the button line** — figure, then its sentence, both to the right of
  Calculate on one baseline. That is what drove the wording down to middot-separated facts
  (`new avg · 15 shares · avg UP 10.6333 · cost 2867.00`): the answer has about half the panel
  to live in, and a second line under the buttons is the stacking the layout was rebuilt to get
  rid of.
  **The panel has to be in `DASH_LEFT`.** A Dashboard panel that is in neither column list stays
  a direct child of `#dashView`, which puts it on a grid ROW of its own — below BOTH stretched
  columns. That is what opened ~800px of dead space under Eye on Stocks when it was first added.
  `test-calc.js` §8 pins the placement and the 20px gap; `test-ui.js`'s column-order check pins
  the list itself.
  **Unit-free on purpose too.** The arithmetic is the same in any currency, and the app's `$`
  already means "converted by the CAD/USD toggle", so printing one here would attach an account to
  a figure that has none.
  Two presentation rules, both wrong on the first pass and now pinned:
  - **A percentage off a zero buying price is a DASH**, not 0% and not infinity — the same rule
    Yearly applies to savings growth from a zero start. The cash difference IS defined, so it is
    still shown.
  - **The new average is not coloured.** It was tinted by direction, which paired the word "UP"
    with the loss colour and read as a verdict on a figure that carries none. A cost basis moving
    is a fact; the direction is in the words.
  One formatter note: `calcFmt(n, min)`'s second argument is a MINIMUM number of decimals, not a
  maximum — passing 2 for a percentage left `17.6731%`. Percentages use `toFixed(2)` directly.
- No live Firebase listener (§4) — acceptable per user, don't add without asking.
- **Print now has a stylesheet** (§9a, `4e6127d`): ink and the whole accent palette remapped for
  white paper at 4.5:1 with hues kept recognisable, glass flattened, both charts' hardcoded white
  gridlines recoloured, headings repeating across pages, panels not split, and everything that
  cannot be acted on left off the page. Two things are deliberately NOT handled: the **PIN lock
  screen** (`.pin-title` / `.pin-sub` are gradient-clipped text and would print blank, but a locked
  app has nothing worth printing anyway), and the **"IMPORT STATEMENT" / "Import holdings"
  headings**, which stay on the page after their drop zones are hidden — a heading for nothing.
  Both are cosmetic; neither loses a figure.
- **A past archive, once deleted, has no UI route back.** The tombstone is what stops the
  rollover rebuilding it (and clobbering hand corrections doing so), but **+ Add year** only
  ever seals the CURRENT year, so it can only lift the current year's stone. Getting 2025
  back means clearing `sparta.arcDeleted` by hand. Before the tombstone the "undo" was
  accidental and destructive, so this is the better of the two, but a "restore deleted year"
  route is the obvious follow-up.
- ~~**`renderYF` costs ROWS × CATEGORIES.**~~ **FIXED** — `yfCatIndex()`. `yfActual(type,cat)`
  calls `yfTxns()`, which filters the whole ledger, and the category tables called it once per
  configured category: **27 calls and 92,907 row visits for one render** of a 3,441-row ledger
  where 3,441 would do, rising to 53 calls and 182,373 rows at 46 categories — a multiplier the
  user controls. One pass now builds every category's total, and the scan count is **3, flat in the
  category count**.
  **The measured saving is small and the claim should stay that size:** the removed scans cost
  **2.6 ms per render at 20 categories and 5.0 ms at 46** (median of 31, with the results consumed
  so nothing is optimised away), against a whole `renderYF` of 29–50 ms. It was never what makes
  the tab slow — it was the only part of it that grew with something a user can add to without
  limit. The replacement costs ~0.008 ms, because it indexes the YEAR's rows (170 of the 3,441)
  rather than re-filtering all of them.
  **It is not a cache.** Nothing is kept between renders, so there is no invalidation to get wrong;
  a memoised `yfTxns()` would have bought the same milliseconds at the price of stale money on
  screen. `yfActual` is untouched and is the reference `test-yf-highlights` 8r measures the index
  against, name by name, on a fixture of the shapes most likely to pull them apart. 8r also pins
  the SHAPE — one render must cost the same scans at 46 categories as at 20 — and reverting a
  single call site puts it back to 28 → 54 and fails.
  Two things the equivalence sweep turned up on the way: `yfActual(type,'')` counted `cat===''`
  rows and skipped rows with no `cat` key at all, which is neither answer anyone wants, and a row
  carrying the literal string `(no category)` would have rendered a **second** row with that
  heading beside the nameless bucket. Both are folded into one predicate (`yfCatWant`) that the
  index and `yfActual` share, so they cannot disagree for any input.
- **The pre-namespace originals are never deleted**, so an upgraded ledger carries two copies
  permanently: 0.99 MB of 1.49 MB in the profile fixture. Worst case is `sparta.dash.history`,
  where the live copy is folded to 92 points and the plain original keeps all 4,000 at 504 KB.
  Keeping them is the deliberate safety net for a wrong fingerprint guess (see the adoption block);
  the permanent doubling looks like an unconsidered side effect of it. Upgraders only.
- **Highlights' savings-rate denominator counts a refund-only month.** Now that a month netting
  below zero is no longer filtered out (it was dropping the leanest month and inflating every
  "% above average"), `dataM` includes a month that holds only a refund, so `rate` divides by it
  and "Best savings month" can name it with "you kept $X after expenses" on zero income. Both are
  defensible — that month did carry data, and its net really is positive — but the wording was
  written for a month with income in it.
- **Typing latency is not measurable in the cloud sandbox.** A bare `requestAnimationFrame` with no
  work costs ~134 ms there, so any per-keystroke figure is the harness. One earlier reading of
  "126 ms per keystroke" was entirely that. Measure a frame of nothing and subtract it, or measure
  on a real machine.
- ~~**Print is unusable.**~~ **FIXED 2026-10-18 (`4e6127d`) — see the entry higher up this list
  and §9a.** This was a SECOND, stale copy of the print gap: the fix landed and was recorded above
  while this one went on saying "0 `@media print` rules in 887" and "not done". Kept, struck
  through, because the diagnosis is the clearest statement of why it mattered — Chrome leaves
  "Background graphics" off by default, so the backgrounds go and the text colours stay: `#EAF0FA`
  is **1.14:1 on white paper**, `--text-faint` 1.08:1, `--text-dim` 1.10:1, and a year's finances
  printed as a near-blank page on which the decorative `aria-hidden` artwork came out *stronger
  than the data*. `screens/print/yearly-as-printed.png` is that page. The estimate of "roughly
  fifteen lines" was low: it took the ink and the whole accent palette remapped, the glass
  flattened, three gradient-clipped roles given real ink, two per-view palettes restated, and both
  CSV drop zones hidden.
- ~~**The Plan tab re-invents the dim ramp.**~~ **FIXED 2026-10-19 — see 9a.** The analysis below
  is kept because it was right, including the two calls the implementation followed: the root cause
  is the surfaces, and the past-row de-emphasis had to move off the text. One correction from
  measurement: sampled, it was 30 of 47 text nodes under bar rather than 15 specs, and
  `--text-dim` would NOT have cleared the twelve neutral whites — on the old skin the surface was
  the binding constraint, not the ink. 14 hardcoded `color:rgba(255,255,255,a)` at **9
  distinct alphas** (.3 .45 .46 .48 .5 .55 .6 .68 .7), none on the scale, giving 15 specs under
  the bar — the worst at **2.28:1** (`.pl-yr`, `.pl-nt`, `.pl-bal` on a past row). 12 of the 15
  are neutral whites whose highest requirement is alpha .71, so pointing them at `--text-dim`
  (.74) would clear all twelve and delete the re-invented ramp. The other 3 are not reachable by
  any ink change: `.pl-amt.inc` is capped by `.pl-row.past .pl-amt{opacity:.55}`, and two are
  orange accents. **The root cause is the surfaces, not the inks** — Plan stacks three translucent
  whites, so its rows composite to rgb(51,75,84) where every other tab's panel is rgb(21,34,44);
  the same inks score 1.4–1.8 points higher on Dashboard glass. And one thing no ink change fixes:
  AA and a three-step dim ramp cannot coexist on those surfaces, so the "past row" de-emphasis has
  to be carried by the row background rather than by dimming text. That last part is a product
  call.
- **Five empty-state implementations for one role**: `.empty` 13.5px, `.np-empty` 12.5px,
  `.chart-empty` 13px, `.pl-none` 12.5px (**now on `--text-faint`**, 2026-10-19), `.arc-none`
  11.5px on `--text-dim`, plus an ad-hoc inline one. Four sizes, four colours, four paddings — in the one
  role a user sees when they have no data yet.
- **Off-scale display figures on five tabs.** Archives is clean; Dashboard has 19 kinds,
  Contributions 11, Yearly 13, Monthly 6, Plan 4 — hero values at 54/34/26/22/19/17/16px, and
  `.btn` at 13px app-wide against nearest tokens 12.5/13.5. The §5a pass reached labels and
  headings and never reached the figures.
- **Three accent chips marginally under**: `.tag-fhsa` 4.07:1 on the Contributions panel (the
  lightest surface in the app; the same chip is 4.67 on Dashboard), `.tag-exp` 4.49:1, and
  `b#yfMoved` 4.15:1. A tint change for these was tried and reverted: only one of the four tags
  ever fails, and even a .10 shift does not clear it, while the .075 that would empties the chip
  and unpairs it from `.tag-tfsa`. All three are recorded in `test-contrast.js` with floors.
- **A negative month is drawn below the x-axis and clips off the bottom of the viewBox**, on
  the Archives 12-month trend and on Monthly's own chart alike — `renderMEChart` clips it at
  exactly the same place. The axis floor was fixed (a net-negative category used to produce
  an axis reading `$0 / $0.5 / $1`); making the line itself visible means giving both charts a
  negative axis, which is a change to two tabs and is **not** done. Left as parity rather than
  diverging for one tab.
- **Two currencies, unlabelled, in the sell confirm and toast.** `fmtNat(r.avg, r.ccy)` is the
  trade's native currency while `money(back)` is the display currency, adjacent in one
  sentence — `Sold 10 AAPL at $200.00 — C$2,740.00 to TFSA cash`. Each figure is correct for
  what it describes, and the `C` does distinguish them, but it is the only place in Past sells
  where the never-converted rule is crossed.
- **`#statRow` is a 2+1 orphan in the default state.** `#otherCard` is hidden until Other holds
  something, while `#pooCard` — the deliberate placeholder — is always shown, so a new ledger
  gets TFSA + FHSA on row 1 and a hard-zero card alone on row 2.
- **Eye on Stocks survives a Dashboard clear.** It is a Dashboard-ONLY panel whose data lives in
  `state.notes.stocks`, and nothing in `state.notes` is cleared by a tab tick. The comment now
  states that rule rather than only the notepad's half of it; whether the watchlist *should* go
  with a Dashboard clear is a product call, so the behaviour is unchanged.
- **A cross-year Monthly allocation is counted in one year and spent in another.** `entries`
  filters on the row's own date; `byCat` goes through `meMonthOf`, which prefers `allotM`. A row
  dated `2025-12-30` allotted to a January 2026 bill is in 2025's `entriesMe` and 2026's grid.
- **`.htable td:first-child{max-width:96px}` in the ≤560px block is unscoped**, so it also
  matches `#sellsPanel`, `#monthlyView` and `#yearlyView`. It is inert where it was measured —
  `table-layout:fixed` takes the slot from the declared width — and scoping it to
  `#holdingsCard` would change three tables' phone layout, so it is documented rather than
  moved.
- No xlsx import support (CSV only, by design — avoids bundling SheetJS in a single-file app).
- `spapp.png` is not committed next to the HTML, so the header logo, the PIN screen orb
  and the favicon 404 until you drop it in this folder. The old `file:///C:/Users/...`
  fallback was removed (browsers block `file://` subresources on any http-served page).

  **Keep the filename lowercase.** It is referenced from four places — the `icon` and
  `apple-touch-icon` links in `<head>`, `.brand .orb` and `.pin-orb` — and it broke on
  Netlify precisely because of case: their servers are case-sensitive, Windows and macOS
  are not, so the local filesystem matched `SpAPP.png` against a file actually named
  `Spapp.png` and the deployed site did not. Lowercase is the one spelling that cannot be
  got wrong on any of the three. On Windows the rename needs a temporary name in between
  (`SpAPP.png → temp1.png → spapp.png`) or the filesystem treats it as a no-op.

  A second favicon used to sit in `<head>`: an SVG data URI wrapping this PNG in a
  brightness filter. **Do not put it back.** An SVG loaded *as an image* is sandboxed and
  cannot fetch an external file, so its `<image href>` never resolved — and being declared
  after the PNG, it beat the working link and rendered nothing at all. Brightening the
  icon means editing the PNG, not wrapping it.
