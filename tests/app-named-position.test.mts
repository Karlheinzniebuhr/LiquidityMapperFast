/** One position another part of the page names (positions/named.ts, named-link.ts, open-traders.ts; step-wallets.ts finds a step's wallet). The figures are made up. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeZone } from '../src/app/format.ts';
import type { LiqAnswer } from '../src/app/liq-history.ts';
import { clearMiddle, frameWindow } from '../src/app/panes/heat-zoom.ts';
import type { Life } from '../src/app/positions/format.ts';
import { FOUND_WITHIN_MS, goneBy, openedSince, type LiveOrder } from '../src/app/positions/live-orders.ts';
import { NAMED_REST_MS, NAMED_WARM_MS, StepRest, edgeOf, entryAt, madeAt, stepLines, wayToStep, type StepPoint } from '../src/app/positions/named.ts';
import { NamedLink, POSITION_WAITS_MS, type NamedDeps } from '../src/app/positions/named-link.ts';
import { OpenTraders, type OpenOf } from '../src/app/positions/open-traders.ts';
import { lifeKey, parseTrader, shortAddress, underWay, type Account, type LifeKey } from '../src/app/positions/trader/model.ts';
import { StepWalletsSource, parseStepWallets, stepWalletsUrl, walletOf, type StepAsked } from '../src/app/step-wallets.ts';
import type { PairRow } from '../src/app/trades/pairs.ts';
import { PairRows, ordersOfRow } from '../src/app/trades/pairs.ts';
import { setUnits } from '../src/app/units.ts';

setTimeZone('utc'); setUnits('usd');
const NOW = Date.UTC(2026, 11, 29, 12), MIN = 60_000;
const A = `0x${'ab'.repeat(20)}`, B = `0x${'cd'.repeat(20)}`;
const life = (o: Partial<Life> = {}): Life => ({ t: NOW - 60 * MIN, first: 44_210, entry: 44_500, side: 1, coins0: 1, coins: 2, most: 2, steps: [{ t: NOW - 30 * MIN, coins: 2, entry: 44_500 } as Life['steps'][number]], end: null, exact: true, asOf: NOW, ...o });
const step = (o: Partial<StepPoint> = {}): StepPoint => ({ key: 'takes|all|short|4868', kind: 'takes', group: 'all', k: 4868, closes: 'long', usd: 1_000_000, price: 48_685, waiting: 1_000_000, x: 500, y: 40, ink: '#f00', ...o });

// ---- whose a step is --------------------------------------------------------------------------------------------------------------------

const FILE = { v: 1, coin: 'BTC', step: 10, least: 50_000, levelsAsOf: NOW, ordersAsOf: NOW, wallets: [A, B], row: ['kind', 'k', 'long', 'usd', 'wallet', 'of'],
  rows: [[2, 4868, 1, 1_000_000, 0, 3], [2, 4868, 1, 400_000, 1, 4], [2, 4868, 0, 1_000_000, 1, 1], [0, 4300, 1, 700_000, 1, 5], [1, 4310, 1, 90_000, 0, 1]] };
const asked = (o: Partial<StepAsked> = {}): StepAsked => ({ kind: 'takes', group: 'all', k: 4868, closes: 'long', usd: 1_000_000, ...o });

test('a step is found by its kind, price, side and group, and by nearly the same dollars', () => {
  const f = parseStepWallets(FILE)!;
  assert.equal(walletOf(f, asked()), A); assert.equal(walletOf(f, asked({ usd: 1_015_000 })), A, 'a minute later its dollars have moved with the price');
  assert.equal(walletOf(f, asked({ usd: 1_100_000 })), null, 'somebody else\'s');
  assert.equal(walletOf(f, asked({ group: 'losing' })), null, 'not the largest of the traders behind'); assert.equal(walletOf(f, asked({ group: 'losing', usd: 400_000 })), B);
  assert.equal(walletOf(f, asked({ closes: 'short' })), B); assert.equal(walletOf(f, asked({ k: 4869 })), null); assert.equal(walletOf(f, asked({ kind: 'liq' })), null);
  assert.equal(walletOf(f, asked({ kind: 'both', k: 4300, usd: 700_000 })), B, 'liquidations and stops added up: found in either'); assert.equal(walletOf(f, asked({ kind: 'both', k: 4310, usd: 90_000 })), A);
});

test('anything else than the file is refused; a row that cannot be read is left out, and the columns are found by their names', () => {
  for (const bad of [null, [], 'x', { ...FILE, v: 2 }, { ...FILE, coin: 'ETH' }, { ...FILE, step: 0 }, { ...FILE, rows: null }, { ...FILE, wallets: {} }, { ...FILE, row: ['kind', 'k'] }, { ...FILE, levelsAsOf: 'x' }]) assert.equal(parseStepWallets(bad), null);
  const f = parseStepWallets({ ...FILE, wallets: [A, '0xnot'], rows: [[2, 1, 1, 5, 0, 1], [2, 1, 1, 5, 1, 1], [2, 1, 1, 5, 9, 1], [3, 1, 1, 5, 0, 1], [2, 1, 2, 5, 0, 1], 7] })!;
  assert.equal([...f.rows.values()].flat().length, 1);
  const turned = parseStepWallets({ ...FILE, row: ['of', 'wallet', 'usd', 'long', 'k', 'kind', 'later'], rows: FILE.rows.map(r => [...r].reverse().concat(9)) })!;
  assert.equal(walletOf(turned, asked()), A);
  const placed = parseStepWallets({ ...FILE, positions: [['2026-12-27', 123], null] })!; assert.deepEqual([...placed.places], [[A, { day: '2026-12-27', id: 123 }]], 'the open position of a wallet, where the file names one'); assert.equal(f.places.size, 0);
  assert.equal(parseStepWallets({ ...FILE, positions: [['x', 1], ['2026-12-27', -1], ['2026-12-27', 5]] })!.places.size, 0);
  assert.equal(stepWalletsUrl('https://x.example/v1/btc/liquidations.json'), 'https://x.example/v1/plus/btc/step-wallets.json'); assert.equal(stepWalletsUrl('https://x.example/levels.json'), null);
});

test('the file is asked for when a circle is pointed at, with a pass, once a minute at most, and a service without it is left alone', async () => {
  let now = NOW, pass: string | null = null, answer: LiqAnswer | null = { status: 200, body: FILE } as LiqAnswer, asks = 0;
  const src = new StepWalletsSource({ now: () => now, pass: () => pass, read: () => { asks++; return Promise.resolve(answer); } } as never, () => 'u'), rest = (): Promise<void> => new Promise(r => setTimeout(r, 0));
  assert.equal(src.who(asked()), null); assert.equal(asks, 0, 'no pass, nothing asked');
  pass = 'p'; assert.equal(src.who(asked()), 'soon'); assert.equal(src.who(asked()), 'soon'); await rest();
  assert.equal(asks, 1); assert.equal(src.who(asked()), A); assert.equal(asks, 1);
  now += 61_000; assert.equal(src.who(asked()), A, 'the old one says it while the new one is on its way'); await rest(); assert.equal(asks, 2);
  // Held: the trader has cut the order in half, and it is theirs still; gone from the price, it is not.
  assert.equal(src.stands(asked({ usd: 3 }), A), true); assert.equal(src.stands(asked(), `0x${'11'.repeat(20)}`), false);
  src.clear(); assert.equal(src.stands(asked(), B), true, 'not known: nothing is taken away'); await rest();
  answer = { status: 404, body: null } as LiqAnswer; src.clear(); src.who(asked()); await rest(); const at = asks;
  now += 5 * MIN; assert.equal(src.who(asked()), null); assert.equal(asks, at, 'ten minutes'); now += 6 * MIN; src.who(asked()); assert.equal(asks, at + 1); await rest();
});

// ---- the drawing's own sums --------------------------------------------------------------------------------------------------------------

test('a pointer on its way past lights nothing; one that rests does, and the next circle answers at once', () => {
  const r = new StepRest();
  assert.equal(r.on('', 0), null); assert.equal(r.on('a', 1_000), NAMED_REST_MS); assert.equal(r.on('a', 1_100), NAMED_REST_MS - 100); assert.equal(r.on('a', 1_000 + NAMED_REST_MS), 0);
  assert.equal(r.on('b', 1_400), 0, 'from one circle to the next'); assert.equal(r.on('', 1_500), null);
  assert.equal(r.on('c', 1_500 + NAMED_WARM_MS - 1), 0); assert.equal(r.on('', 4_000), null); assert.equal(r.on('d', 4_000 + NAMED_WARM_MS), NAMED_REST_MS);
});

test('the line goes on at now to the step\'s price and level to its circle; out of the view it stops at the edge', () => {
  const o = { now: { x: 400, y: 200 }, step: { x: 500, y: 40 }, pw: 480, ph: 300 };
  assert.deepEqual(wayToStep(o), { up: { x: 400, y0: 200, y1: 40 }, level: { x0: 400, x1: 494, y: 40 } });
  assert.deepEqual(wayToStep({ ...o, now: { x: 700, y: 200 } }), { up: null, level: { x0: 480, x1: 494, y: 40 } }, 'now is out of the view: from the plot\'s end');
  assert.deepEqual(wayToStep({ ...o, now: { x: 400, y: null } }).up, null, 'no price: nothing is said of where it stands');
  const above = wayToStep({ ...o, step: { x: 480, y: -80 } }); assert.deepEqual(above.up, { x: 400, y0: 200, y1: 0 }); assert.equal(above.level.x1, above.level.x0, 'a step above the view: no level part along the edge');
  assert.equal(edgeOf({ x: 5, y: 5 }, 100, 100), null); assert.deepEqual(edgeOf({ x: -50, y: 40 }, 100, 100), { x: 14, y: 40, dx: -1, dy: 0 }); assert.deepEqual(edgeOf({ x: 300, y: 900 }, 100, 100), { x: 86, y: 86, dx: 1, dy: 1 });
});

test('what a position makes at a step: no more of it than there is, and its share of the average entry it is counted from', () => {
  const long = madeAt({ long: true, entry: 100, coins: 2 }, { price: 110, waiting: 1_100 }); assert.ok(Math.abs(long.usd - 20) < 1e-9 && Math.abs(long.share - 0.1) < 1e-9, 'ten coins wait there, it has two');
  const short = madeAt({ long: false, entry: 100, coins: 2 }, { price: 110, waiting: 110 }); assert.ok(Math.abs(short.usd + 10) < 1e-9 && short.share < 0);
  assert.equal(entryAt(life(), NOW - 40 * MIN), 44_210); assert.equal(entryAt(life(), NOW), 44_500);
  const said = (o: Partial<Parameters<typeof stepLines>[0]> = {}): unknown[] => stepLines({ long: true, position: { entry: 44_500, coins: 20 }, opened: { t: NOW - 60 * MIN, price: 44_210 }, address: A, ...o }, { price: 48_685, waiting: 1e9 }).map(l => l.label);
  assert.deepEqual(said(), ['Their position', 'Opened', 'Makes here', 'Trader']); assert.deepEqual(said({ opened: null }), ['Their position', 'Makes here', 'Trader']); assert.deepEqual(said({ position: null, opened: null }), ['Trader']);
  assert.match(stepLines({ long: true, position: { entry: 44_500, coins: 1 }, opened: null, address: A }, { price: 48_685, waiting: 1e9 })[1]!.text, /^\+\$4\.\d+K \(\+9\.4% from 44,500/);
  const lost = stepLines({ long: true, position: { entry: 44_500, coins: 1 }, opened: null, address: A }, { price: 42_000, waiting: 1e9 })[1]!;
  assert.equal(lost.label, 'Loses here'); assert.match(lost.text, /^\$2\.5K \(−5\.6% from 44,500/, 'the word says it is a loss, the sign stays with the share');
});

test('a circle the map goes to stands beside the panel that asked for it, never underneath', () => {
  const plot = { left: 300, top: 80, w: 1_000, h: 800 }, card = (left: number, right: number, top = 350, bottom = 900): { left: number; right: number; top: number; bottom: number } => ({ left, right, top, bottom });
  assert.equal(clearMiddle(plot, null), 0.5); assert.equal(clearMiddle(plot, card(900, 1_300)), 0.5, 'the middle is free'); assert.equal(clearMiddle(plot, card(600, 1_000, 600)), 0.5, 'it stands below the middle');
  assert.equal(clearMiddle(plot, card(700, 1_140)), 0.2, 'the wider side is the left'); assert.equal(clearMiddle(plot, card(400, 840)), (1_000 - 230) / 1_000, 'or the right');
  assert.equal(clearMiddle(plot, card(310, 1_290)), 0.5, 'a panel over all of it leaves no side');
});

test('an order clicked moves the map no further than it takes to show it, and its circle with it where both fit', () => {
  const v = { t0: 0, t1: 1_000, p0: 0, p1: 100 };
  assert.equal(frameWindow(v, { t: 900, p: 50 }, { t: 100, p: 20 }), null, 'both show: nothing moves'); assert.equal(frameWindow(v, { t: 900, p: 50 }, null), null);
  const both = frameWindow(v, { t: 900, p: 50 }, { t: -20, p: 50 })!; assert.equal(both.t1 - both.t0, 1_000, 'the zoom stays'); assert.ok(both.t0 < -20 && both.t0 > -100 && both.t1 > 900); assert.equal(both.p0, 0);
  assert.equal(frameWindow(v, { t: 900, p: 50 }, { t: -5_000, p: 50 }), null, 'the circle is too far off, and the order shows already');
  assert.deepEqual(frameWindow(v, { t: 5_000, p: 50 }, { t: -5_000, p: 50 }), { t0: 4_500, t1: 5_500, p0: 0, p1: 100 });
});

// ---- the wallet's open position ----------------------------------------------------------------------------------------------------------

const DAY = '2026-12-28', D0 = Date.parse(`${DAY}T00:00:00Z`) / MIN;
const row = (id: number, at: number, long: 0 | 1, gone: number | null = null): unknown[] => [id, D0 + at, 44_000 + id, long, 1, 2, 1, 1, 1, 44_000 + id, [], D0 + 1439, gone === null ? null : D0 + gone, gone === null ? null : 44_100];
const TRADER = { v: 1, coin: 'BTC', address: A, row: ['id', 'openTimeMin', 'entryPrice', 'long', 'group', 'band', 'coins0', 'coins', 'most', 'entry', 'steps', 'lastMin', 'goneMin', 'endPrice'], group: ['other', 'profitable', 'losing', 'unlabelled'],
  lives: [[DAY, 1], [DAY, 2], [DAY, 3]], total: 3, days: { [DAY]: [row(1, 10, 1, 60), row(2, 90, 0, 200), row(3, 300, 1)] }, more: ['2026-12-20'], unread: [] };
const account = (side: 1 | -1): Account => ({ positions: [{ coin: 'BTC', side, size: 3, entry: 45_000 }] }) as unknown as Account;
const rest = (): Promise<void> => new Promise(r => setTimeout(r, 0));

test('a wallet\'s open position: the one read from the trades, else the newest of its record that has not closed, else what Hyperliquid says of its size', async () => {
  let live: OpenOf | null = null, asks = 0, said = 0;
  const opens = new OpenTraders({ source: { ask: () => { asks++; return Promise.resolve(parseTrader(TRADER)!); }, day: () => Promise.resolve('failed' as const), account: () => Promise.resolve(account(1)) }, lives: { life: () => null, version: 1 } as never, live: () => live, now: () => NOW });
  opens.onChange = () => { said++; };
  assert.equal(opens.of(A, true), 'soon'); await rest(); assert.equal(said, 1);
  const open = opens.of(A, true) as OpenOf; assert.deepEqual(open.key, { day: DAY, id: 3 }); assert.equal(open.life.first, 44_003); assert.equal(open.life.asOf, NOW, 'open still: the levels are of now'); assert.equal(open.live, null);
  assert.equal(opens.of(A, false), null, 'its short has closed'); assert.equal(asks, 1);
  assert.equal(opens.facts(A, true), 'soon'); await rest(); assert.deepEqual(opens.facts(A, true), { long: true, entry: 45_000, coins: 3 }); assert.equal(opens.facts(A, false), null, 'on the other side now: not what the step closes');
  live = { life: life(), group: 'g', key: null, live: { id: 7, address: A } }; assert.equal(opens.of(A, true), live);
});

test('a position the levels service names is taken from the day the map holds, and nothing is asked for', async () => {
  const rows = parseTrader(TRADER)!.days.get(DAY)!, held = { life: life(), rows, i: 0 }; let asks = 0, there = true;
  const opens = new OpenTraders({ source: { ask: () => { asks++; return Promise.resolve('failed' as const); }, day: () => Promise.resolve('failed' as const), account: () => Promise.resolve(null) }, lives: { life: (day: string, id: number) => there && day === DAY && id === 3 ? held : null, version: 1 } as never, live: () => null, now: () => NOW });
  const open = opens.of(A, true, { day: DAY, id: 3 }) as OpenOf; assert.equal(open.life.first, 44_210); assert.deepEqual(open.key, { day: DAY, id: 3 }); assert.equal(open.life.asOf, NOW); assert.equal(asks, 0);
  assert.equal(opens.of(A, false, { day: DAY, id: 3 }), 'soon', 'a long is no answer for a short: its record is asked'); assert.equal(asks, 1); await rest();
  there = false; assert.equal(new OpenTraders({ ...opens.d }).of(A, true, { day: DAY, id: 3 }), 'soon', 'a day the map does not hold: the record is asked');
});

test('the older days are read for a circle clicked alone, the newest first, until the position is found', async () => {
  const read: string[] = [], older = { ...TRADER, lives: [['2026-12-20', 9], ['2026-12-18', 4]], days: {}, more: ['2026-12-18', '2026-12-20'] };
  const day = parseTrader({ ...TRADER, lives: [['2026-12-20', 9]], days: { '2026-12-20': [row(9, -11_000, 1)] }, more: [] })!.days.get('2026-12-20')!;
  const opens = new OpenTraders({ source: { ask: () => Promise.resolve(parseTrader(older)!), day: d => { read.push(d); return Promise.resolve({ rows: day, asOf: NOW }); }, account: () => Promise.resolve(null) }, lives: { life: () => null, version: 1 } as never, live: () => null, now: () => NOW });
  opens.of(A, true); await rest(); assert.equal(opens.of(A, true), null); assert.deepEqual(read, []);
  opens.dig(A, true); assert.equal(opens.of(A, true), 'soon'); await rest(); await rest();
  assert.deepEqual(read, ['2026-12-20'], 'found there: the day before it is not read'); assert.deepEqual((opens.of(A, true) as OpenOf).key, { day: '2026-12-20', id: 9 });
  const named = new OpenTraders({ ...opens.d }); read.length = 0; named.of(A, true); await rest(); named.dig(A, true, { day: '2026-12-18', id: 4 }); await rest(); await rest(); assert.equal(read[0], '2026-12-18', 'the day the levels service names comes first');
});

test('a position opened today is found with the circles off the map: today\'s file is read for it, by the row the levels service names or by the record', async () => {
  const TODAY = '2026-12-29', rows = parseTrader(TRADER)!.days.get(DAY)!, held = { life: life(), rows, i: 0 }, read: string[] = []; let there = false, version = 1, comes = true, asks = 0;
  const record = parseTrader({ ...TRADER, lives: [[DAY, 1], [TODAY, 5]], days: { [DAY]: [row(1, 10, 1, 60)] }, more: [] })!; assert.equal(underWay(record), TODAY);
  const make = (): OpenTraders => new OpenTraders({ source: { ask: () => { asks++; return Promise.resolve(record); }, day: () => Promise.resolve('failed' as const), account: () => Promise.resolve(null) }, live: () => null, now: () => NOW,
    lives: { life: (day: string, id: number) => there && day === TODAY && id === 5 ? held : null, get version() { return version; }, readToday: (day: string) => { read.push(day); return there || !comes ? null : Promise.resolve(); } } as never });
  const place: LifeKey = { day: TODAY, id: 5 }, named = make();
  assert.equal(named.of(A, true, place), 'soon'); assert.deepEqual(read, [TODAY]); there = true; version++;
  assert.equal((named.of(A, true, place) as OpenOf).life.first, 44_210); assert.equal(asks, 0, 'its record is not needed'); assert.equal(read.length, 2, 'and the file is kept fresh while the circle is held');
  there = false; version++; const listed = make(); assert.equal(listed.of(A, true), 'soon'); await rest(); assert.equal(listed.of(A, true), 'soon', 'the record says today: its file is on its way');
  there = true; version++; assert.deepEqual((listed.of(A, true) as OpenOf).key, place); assert.equal(asks, 1);
  there = comes = false; version++; const none = make(); none.of(A, true, place); await rest(); assert.equal(none.of(A, true, place), null, 'it did not come: nobody waits for it');
  for (const [answer, day] of [[TRADER, null], [{ ...TRADER, more: [], days: {}, unread: [DAY] }, null], [{ ...TRADER, lives: [], days: {} }, null], [{ ...TRADER, days: {} }, DAY]] as const) assert.equal(underWay(parseTrader(answer)!), day);
});

// ---- what is held ------------------------------------------------------------------------------------------------------------------------

/** The page as the link knows it: one open position of A, order 5 of the Tape its opening. */
function page(o: { on?: boolean; open?: OpenOf | 'soon' | null; who?: string | null } = {}) {
  const known: OpenOf = { life: life(), group: 'g', key: { day: DAY, id: 3 }, live: null };
  let clock = 0; const did: string[] = [], state = { on: o.on ?? true, allowed: true, stands: true, open: false, selected: null as string | null, who: o.who, known, theirs: o.open === undefined ? known : o.open, box: null as { x: number; w: number } | null, asked: 0 /* times another pane was told to let go */ };
  const order: LiveOrder = { t: NOW, side: 1, usd: 60_000, price: 50_000, did: 'opened', long: true, band: 0, position: 7, traders: 1 };
  const link = new NamedLink({
    wallets: { who: () => state.who === undefined ? A : state.who, least: 50_000, stands: () => state.stands, placeOf: () => null }, opens: { of: () => state.theirs, facts: () => null, dig: a => { did.push(`dig ${a}`); } },
    live: { floor: 25_000, labelOf: (q: { usd: number }) => q.usd === 60_000 ? order : null } as unknown as NamedDeps['live'], lifeOf: id => id === 7 ? life() : null, on: () => state.on, allowed: () => state.allowed,
    card: { get open() { return state.open; }, get selected() { return state.selected; }, show: c => { did.push(`show ${c.key.id}`); state.open = true; state.box = c.box; state.selected = lifeKey(c.key); link.cardSaid({ keys: new Set(), selected: state.selected, only: false, address: null }); },
      showWallet: (a, at) => { did.push(`wallet ${a}`); state.open = true; state.box = at.box; link.cardSaid({ keys: new Set(), selected: null, only: false, address: a }); }, close: () => { state.open = false; did.push('close'); link.cardSaid(null); } },
    beside: box => box && { ...box, x: box.x - 100, w: box.w + 100 },
    bringIn: (at, from) => { did.push(`to ${at.t - NOW} ${from ? 'both' : 'alone'}`); }, holding: () => { state.asked++; }, changed: () => {}, clock: () => clock,
  });
  return { link, did, state, tick: (ms: number) => { clock += ms; } };
}
const tape = (id: number, usd = 60_000): PairRow => ({ id, t: NOW, buy: true, usd, coins: usd / 50_000, count: 1, pnl: 0, size: 3, gap: null });
const BOX = { x: 0, y: 0, w: 14, h: 14 };

test('a circle pointed at names its trader\'s position once the pointer rests; a click holds it with the trader\'s card, whatever is pointed at after', () => {
  const p = page(), s = step(); p.link.point(s); assert.equal(p.link.now(), null); assert.deepEqual(p.link.card(s), []);
  p.tick(NAMED_REST_MS); p.link.point(s); assert.equal(p.link.now()!.life!.first, 44_210); assert.equal(p.link.now()!.held, false); assert.equal(p.link.leads(s), true); assert.equal(p.link.card(s)!.at(-1)!.text, `${shortAddress(A)} ›`);
  p.link.point(null); assert.equal(p.link.now(), null);
  assert.equal(p.link.click(s, BOX), true); assert.deepEqual(p.did, ['show 3']); assert.equal(p.link.now()!.held, true); assert.equal(p.link.now()!.step, s);
  p.state.stands = false; assert.equal(p.link.now()!.step, null, 'the order is gone: its position, and no line to where it waited'); p.state.stands = true;
  p.link.click(s, BOX); assert.equal(p.link.now(), null, 'a second click lets go'); assert.deepEqual(p.did, ['show 3', 'close']);
});

test('a click waits for the position, so that the card opens where it does not cover it; not for long, and not once another card is open', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const p = page({ open: 'soon' }), s = step(); p.link.click(s, BOX); assert.deepEqual(p.did, []); assert.equal(p.link.waits, true); assert.deepEqual(p.link.card(s)!.map(l => [l.label, l.text]), [['Trader', 'Searching…']]);
  p.link.answered(); assert.deepEqual(p.did, [], 'something else came'); p.state.theirs = p.state.known; p.link.answered();
  assert.deepEqual(p.did, ['show 3']); assert.deepEqual(p.state.box, { ...BOX, x: -100, w: 114 }, 'beside both'); assert.equal(p.link.waits, false); assert.equal(p.link.now()!.held, true);
  t.mock.timers.tick(POSITION_WAITS_MS); assert.deepEqual(p.did, ['show 3'], 'once');
  const slow = page({ open: 'soon' }); slow.link.click(s, BOX); t.mock.timers.tick(POSITION_WAITS_MS - 1); assert.deepEqual(slow.did, []); t.mock.timers.tick(1);
  assert.deepEqual(slow.did, [`wallet ${A}`, `dig ${A}`]); assert.deepEqual(slow.state.box, BOX, 'beside the circle clicked'); assert.equal(slow.link.now(), null); slow.state.theirs = slow.state.known; assert.equal(slow.link.now()!.life!.first, 44_210, 'and the position once it is known');
  const other = page({ open: 'soon' }); other.link.click(s, BOX); other.link.cardSaid({ keys: new Set(), selected: null, only: false, address: B }); t.mock.timers.tick(POSITION_WAITS_MS); other.state.theirs = other.state.known; other.link.answered(); assert.deepEqual(other.did, []);
  // Its trader first, then the position: the wait for the position begins once the trader is known.
  const late = page({ open: 'soon', who: 'soon' }); late.link.click(s, BOX); t.mock.timers.tick(POSITION_WAITS_MS); assert.deepEqual(late.did, []); late.state.who = A; late.link.answered(); t.mock.timers.tick(POSITION_WAITS_MS); assert.deepEqual(late.did, [`wallet ${A}`, `dig ${A}`]);
});

test('the card closed lets go of its circle, and so does another trader\'s card; the same card asked again does not', () => {
  const p = page(), s = step(); p.link.click(s, BOX);
  p.link.cardSaid({ keys: new Set(), selected: p.state.selected, only: false, address: A }); assert.ok(p.link.now());
  p.link.cardSaid({ keys: new Set(), selected: `${DAY}|88`, only: false, address: B }); assert.equal(p.link.now(), null);
  p.link.release(); const q = page(); q.link.click(s, BOX); q.link.cardSaid(null); assert.equal(q.link.now(), null);
  const w = page({ open: null }); assert.equal(w.link.click(s, BOX), true); assert.deepEqual(w.did, [`wallet ${A}`, `dig ${A}`]); assert.equal(w.link.now(), null, 'no circle of it is known: nothing is lit');
});

test('nobody is named where the trader is not known, without a pass, in replay or off Bitcoin: the circle is as it was', () => {
  const n = page({ who: null }); n.link.point(step()); n.tick(200); n.link.point(step()); assert.deepEqual(n.link.card(step()), []); assert.equal(n.link.now(), null);
  const p = page(); p.link.click(step(), BOX); p.state.allowed = false; assert.equal(p.link.now(), null); assert.equal(p.link.leads(step()), false); assert.equal(p.link.click(step(), BOX), false); assert.equal(p.link.marks, false);
});

test('an order of the Tape holds itself and the position it opened; one order whose position is not known holds itself alone', () => {
  const p = page(), at = tape(5); assert.equal(p.link.mark(at), 'long'); assert.equal(p.link.lines(at).go, 'Click to show the position on the chart'); assert.notEqual(p.link.lines(at).did, '');
  p.link.hold(at, 0); assert.deepEqual(p.did, ['to 0 both']); assert.equal(p.link.now()!.life!.first, 44_210); assert.equal(p.link.now()!.order!.price, 50_000); assert.equal(p.link.held!.column, 0); assert.equal(p.link.held!.words, p.link.lines(at).did);
  const small = tape(6, 900); assert.equal(p.link.mark(small), null); p.link.hold(small, 1); assert.equal(p.link.now()!.life, null); assert.equal(p.link.now()!.order!.id, 6); assert.equal(p.link.held!.column, 1); assert.equal(p.did.at(-1), 'to 0 alone');
  assert.equal(p.link.lines(small).hint, '', 'small, and never told apart'); p.link.hold(small, 1); assert.equal(p.link.now(), null, 'the same row again lets go');
  const off = page({ on: false }); assert.equal(off.link.mark(at), null); assert.equal(off.link.marks, false); assert.notEqual(off.link.lines(at).hint, ''); assert.equal(off.link.lines(small).hint, '');
});

test('one thing is held at a time, the newest: a circle takes the place of an order, an order that of a circle and its card', () => {
  const p = page(); p.link.hold(tape(5), 0); p.link.click(step(), BOX); assert.equal(p.link.held, null); assert.equal(p.link.now()!.step?.key, step().key);
  p.link.hold(tape(5), 0); assert.equal(p.did.includes('close'), true); assert.equal(p.link.now()!.step, null); assert.equal(p.link.now()!.order!.id, 5);
  // Another circle on the chart clicked: its card is opened, and the order is let go.
  p.link.cardSaid({ keys: new Set(), selected: 'x', only: false }); assert.equal(p.link.held, null);
  p.link.hold(tape(5), 0); p.link.cardSaid(null); assert.ok(p.link.held, 'a card that closes has nothing to do with it'); p.link.letOrderGo(); assert.equal(p.link.held, null);
});

test('a row of several orders leads to a position only where they all do; the largest of them is the one marked', () => {
  const rows = new PairRows(), T = NOW - NOW % 100; let n = 0; const o = (usd: number, price: number) => ({ n: n++, t: T + n, buy: true, usd, price, pnl: 0, size: 3 });
  rows.add([o(100, 50_000), o(300, 50_010), o(200, 50_020)], 0, 3, [], { minUsd: 0, side: 'both', group: true });
  const r = rows.rows[0][0]!; assert.equal(r.count, 3); assert.deepEqual(ordersOfRow(r).map(q => [q.usd, q.price]), [[100, 50_000], [300, 50_010], [200, 50_020]]);
  const p = page(), said = (id: number, positions: number[]): 'long' | 'short' | null => {
    const link = new NamedLink({ ...p.link.d, live: { floor: 1, labelOf: (q: { usd: number }) => ({ t: T, side: 1, usd: q.usd, price: 1, did: 'added', long: true, band: 0, position: positions[q.usd / 100 - 1] ?? 0, traders: 1 }) } as unknown as NamedDeps['live'], lifeOf: () => life() });
    link.hold({ ...r, id }, 0); if (link.mark(r)) assert.equal(link.now()!.order!.usd, 300); return link.mark(r);
  };
  assert.equal(said(1, [7, 7, 7]), 'long'); assert.equal(said(2, [0, 7, 7]), 'long', 'one below the floor was never told apart'); assert.equal(said(3, [7, 8, 7]), null, 'two traders: a click shows the orders, and names neither');
});

// ---- what Sol's review of 30 December found ------------------------------------------------------------------------------------------------

test('two wallets equally near a step are nobody\'s; the nearer one is named', () => {
  const file = (stop: number) => parseStepWallets({ ...FILE, rows: [[0, 4300, 1, 700_000, 0, 1], [1, 4300, 1, stop, 1, 1]] })!, both = asked({ kind: 'both', k: 4300, usd: 700_000 });
  assert.equal(walletOf(file(700_000), both), null); assert.equal(walletOf(file(701_000), both), A);
});

test('what is held names a step without asking, and nobody once no newer file has come for five minutes', async () => {
  let now = NOW, reads = 0, there = true;
  const source = new StepWalletsSource({ pass: () => 'p', now: () => now, read: async () => { reads++; return there ? { status: 200, body: FILE } as LiqAnswer : null; } }, () => 'u');
  assert.equal(source.known(asked()), null); assert.equal(reads, 0, 'a pointer on its way past asks for nothing');
  source.who(asked()); await new Promise(r => setTimeout(r, 0)); assert.equal(source.known(asked()), A);
  there = false; now += 4 * MIN; source.who(asked()); await new Promise(r => setTimeout(r, 0)); assert.equal(source.known(asked()), A);
  now += 2 * MIN; assert.equal(source.known(asked()), null);
});

test('a wallet stands at a step only in the group whose circle it is', async () => {
  const source = new StepWalletsSource({ pass: () => 'p', now: () => NOW, read: async () => ({ status: 200, body: FILE }) as LiqAnswer }, () => 'u');
  source.who(asked()); await new Promise(r => setTimeout(r, 0));
  assert.equal(source.stands(asked({ group: 'profitable' }), A), true); assert.equal(source.stands(asked({ group: 'losing' }), A), false);
});

test('a position the trades say is gone is not taken from the files behind them, one the checks found opened since is', async () => {
  // The record's long 3 was first seen at 05:00 of its day; no file of the days is held, then it is.
  const seen = Date.parse(DAY) + 300 * MIN, rows = parseTrader(TRADER)!.days.get(DAY)!, at = (t: number, row: number, held = false): Promise<unknown> => {
    const opens = new OpenTraders({ source: { ask: async () => parseTrader(TRADER)!, day: async () => 'failed', account: async () => null }, lives: { life: (day: string, id: number) => held && id === 3 ? { life: life({ t: seen }), rows, i: 2 } : null, version: 0, readToday: () => null }, now: () => NOW, live: () => ({ t, row }) } as unknown as OpenTraders['d']);
    const ask = (): unknown => { const o = opens.of(A, true, { day: DAY, id: 3 }); return o && o !== 'soon' ? o.key!.id : o; };
    ask(); return rest().then(ask);
  };
  for (const held of [true, false]) {
    assert.equal(await at(seen + MIN, 1, held), null, 'closed after it was seen: that one'); assert.equal(await at(seen - MIN, 3, held), null, 'its own row, found by a check that came late');
    assert.equal(await at(seen - MIN, 1, held), 3, 'the trades closed another one before it (Karl, 2026-12-31)');
    assert.equal(await at(seen - 60 * MIN, 0, held), null, 'whose row is not known: it may be this one, found late'); assert.equal(await at(seen - 76 * MIN, 0, held), 3, 'no check finds one that late');
  }
});

test('by the trades a position is gone once the newest of its wallet has closed or is on the other side', () => {
  const p = (address: string, long: boolean, o: object = {}) => ({ address, long, t: NOW - MIN, life: 7, end: null, until: 0, ...o }) as unknown as Parameters<typeof goneBy>[0][number], end = { end: { from: NOW - 5, to: NOW } };
  assert.equal(goneBy([], A, true), null); assert.equal(goneBy([p(B, false)], A, true), null, 'they tell nothing of A');
  assert.equal(goneBy([p(A, true)], A, true), null); assert.deepEqual(goneBy([p(A, true, end)], A, true), { t: NOW, row: 7 });
  assert.deepEqual(goneBy([p(A, true), p(A, false, { life: null })], A, true), { t: NOW - MIN, row: 0 }, 'turned'); assert.equal(goneBy([p(A, false, end), p(A, true)], A, true), null, 'opened again');
  assert.equal(goneBy([p(A, false, { until: NOW })], A, true), null, 'the trades stopped telling of it');
});

test('"Show on map" marks the position the card is about, until the card is about another one, closes, or something else is held', () => {
  const p = page({ open: null }), s = step(), other = life({ first: 40_000 }), told = (selected: string | null): void => p.link.cardSaid({ keys: new Set(), selected, only: false, address: A });
  p.link.click(s, BOX); assert.equal(p.link.now(), null, 'its position is not known');
  told('k'); p.link.show('k', other); assert.deepEqual([p.link.now()!.life, p.link.now()!.step, p.link.now()!.held], [other, null, true]); told('k'); assert.ok(p.link.now(), 'the card says the same again as its days come in');
  told('j'); assert.equal(p.link.now(), null); p.link.show('j', other); p.link.cardSaid(null); assert.equal(p.link.now(), null);
  p.link.show('j', other); p.link.letOrderGo(); assert.equal(p.link.now(), null); p.link.show('j', other); p.link.hold(tape(5), 0); assert.equal(p.link.now()!.life!.first, 44_210, 'the order\'s own');
  p.link.release(); p.state.allowed = false; p.link.show('j', other); p.state.allowed = true; assert.equal(p.link.now(), null, 'without a pass nothing');
  // Opened from a circle on the curves: that same position keeps its line on to the step; an older one of the trader takes its place.
  const q = page(); q.link.click(s, BOX); q.link.show(q.state.selected!, life()); assert.equal(q.link.now()!.step, s);
  q.link.cardSaid({ keys: new Set(), selected: 'old', only: false, address: A }); q.link.show('old', other); assert.equal(q.link.now()!.life, other); assert.equal(q.link.now()!.step, null);
});

test('a row of more orders than are kept one by one leads to no position', () => {
  const p = page(), parts = Array.from({ length: 16 }, () => ({ t: NOW, usd: 60_000, price: 50_000 }));
  assert.equal(p.link.mark({ ...tape(1), count: 16, parts }), 'long'); assert.equal(p.link.mark({ ...tape(2), count: 17, parts }), null);
});

test('without a pass nothing stays held; an order held lets go of a bar held elsewhere', () => {
  const p = page(); p.link.hold(tape(1), 0); assert.equal(p.state.asked, 1); assert.ok(p.link.held);
  p.link.accessChanged(); assert.ok(p.link.held, 'the pass is in force');
  p.state.allowed = false; assert.equal(p.link.held, null); p.link.accessChanged(); p.state.allowed = true; assert.equal(p.link.held, null);
  p.link.click(step(), BOX); assert.equal(p.state.open, true); p.state.allowed = false; p.link.accessChanged(); assert.equal(p.state.open, false);
});

test('the older days stop being read once the circle is let go', async () => {
  const read: string[] = []; let wanted = true;
  const answer = parseTrader({ ...TRADER, lives: [['2026-12-20', 9], ['2026-12-18', 4]], days: {}, more: ['2026-12-18', '2026-12-20'] })!;
  const opens = new OpenTraders({ source: { ask: async () => answer, day: async d => { read.push(d); wanted = false; return 'failed' as const; }, account: async () => null }, lives: { life: () => null, version: 0 } as never, live: () => null, now: () => NOW });
  opens.of(A, true); await new Promise(r => setTimeout(r, 0)); opens.dig(A, true, null, () => wanted); await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(read, ['2026-12-20']);
});

test('a circle clicked before its trader is known says so, and the click is carried out when the answer comes', () => {
  const p = page({ who: 'soon' }), s = step(), said = () => p.link.card(s)!.map(l => l.text);
  assert.equal(p.link.leads(s), true, 'the press is the circle\'s'); assert.equal(p.link.click(s, BOX), true); assert.equal(p.state.open, false);
  assert.deepEqual(said(), ['Searching…']);
  p.state.who = A; p.link.answered(); assert.equal(p.state.open, true); assert.equal(p.link.now()!.held, true);
  p.link.release(); p.link.answered(); assert.equal(p.state.open, false, 'once');
});

test('a click whose answer never names anybody says why; one long past, or followed by another, opens nothing', () => {
  const p = page({ who: null }), s = step(); p.link.click(s, BOX); assert.deepEqual(p.link.card(s)!.map(l => l.text), ['Not known']);
  const small = step({ key: 'liq|all|long|1', usd: 20_000 }); p.link.click(small, BOX); assert.deepEqual(p.link.card(small)!.map(l => l.text), ['Named from $50K']);
  p.tick(11_000); p.state.who = A; p.link.answered(); assert.equal(p.state.open, false, 'too long ago');
  const q = page({ who: 'soon' }); q.link.click(s, BOX); q.link.hold(tape(1), 0); q.state.who = A; q.link.answered(); assert.equal(q.state.open, false, 'an order was held since');
  for (const since of ['card', 'release'] as const) {
    const r = page({ who: 'soon' }); r.link.click(s, BOX);
    if (since === 'card') r.link.cardSaid({ address: B, selected: null } as unknown as Parameters<typeof r.link.cardSaid>[0]); else r.link.release();
    r.state.who = A; r.link.answered(); assert.equal(r.state.open, false, since);
  }
  const plain = page({ who: null }); plain.link.point(s); plain.tick(200); plain.link.point(s); assert.deepEqual(plain.link.card(s), [], 'pointing alone says nothing');
});

test('a step the file does not name is looked for in a newer one after ten seconds, one under the least never', async () => {
  let now = NOW, reads = 0; const rest = () => new Promise(r => setTimeout(r, 0));
  const source = new StepWalletsSource({ pass: () => 'p', now: () => now, read: async () => { reads++; return { status: 200, body: FILE } as LiqAnswer; } }, () => 'u');
  source.who(asked()); await rest(); assert.equal(reads, 1);
  source.who(asked({ k: 1 })); assert.equal(reads, 1); now += 11_000;
  source.who(asked()); source.who(asked({ k: 1, usd: 20_000 })); assert.equal(reads, 1); source.who(asked({ k: 1 })); assert.equal(reads, 2);
});

test('a row with the number of a closed one is another position where it is first seen long after that closed: the numbers can start again', () => {
  const gone = { t: 1e12, row: 7 }; assert.equal(openedSince(gone, 7, gone.t + 60_000), false); assert.equal(openedSince(gone, 8, gone.t + 60_000), true);
  assert.equal(openedSince(gone, 7, gone.t + FOUND_WITHIN_MS + 1), true); assert.equal(openedSince(gone, 8, gone.t - 1), false); assert.equal(openedSince({ ...gone, row: 0 }, 8, gone.t + 60_000), false);
});
