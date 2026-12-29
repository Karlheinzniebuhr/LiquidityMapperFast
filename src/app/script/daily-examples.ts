/** The texts of the examples made for days, which the Macro view offers (examples.ts). They read `macro(...)` and `coin(...)`, and stand still between two days. */

export const CROSS_SOURCE = `// Golden and death cross: marks the days on which the 50-day average of the close crosses its 200-day average.
// Up through it is called a golden cross, down through it a death cross. Averages look back, so a cross answers a move that
// began weeks before: the words at each mark say how far the price had come by then.
fast = option(default=50, min=2, max=400, step=1, label="Fast average, days")
slow = option(default=200, min=5, max=1000, step=1, label="Slow average, days")

var close = $price.close, quick = sma(close, fast), calm = sma(close, slow)
var low = lowest(close, slow), high = highest(close, slow), known = renderer.length >= slow
line(known ? quick : NaN, title="Fast average", color=theme.up, lineWidth=1)
line(known ? calm : NaN, title="Slow average", color=theme.text, lineWidth=2)

// Which side the fast one is on, kept from day to day: 1 above, -1 below, 0 while it is not known.
var now = !known ? 0 : quick > calm ? 1 : -1, crossed = side != 0 && now != side
var said = function(words, move) { return words + "\\nThe price is " + Math.abs(100 * move).toFixed(0) + " % " + (move < 0 ? "below its highest" : "above its lowest") + " close of the last " + slow + " days" }
mark(crossed && now > 0 ? calm : NaN, "Golden", crossed && now > 0 ? said("Golden cross", close / low - 1) : "", title="Golden cross", color=theme.up, position=below, offset=6)
mark(crossed && now < 0 ? calm : NaN, "Death", crossed && now < 0 ? said("Death cross", close / high - 1) : "", title="Death cross", color=theme.down, position=above, offset=6)
side = now
`;

export const COST_SOURCE = `// Cost bands: what Bitcoin's holders paid, as a band between those who bought recently and those who have held for long.
// While the band is green the recent buyers paid more than the long-term holders, as in every rising market; while it is red they
// paid less, which happened late in the great falls. The dashed line is the average of all coins.
var recent = macro("sthcost"), patient = macro("lthcost"), all = macro("realized")

cloudarea(patient, recent, title="From long-term holders to recent buyers", positiveColor=option(default=rgba(46,160,110,0.20), type=color, label="Recent buyers paid more"), negativeColor=option(default=rgba(214,90,80,0.24), type=color, label="Recent buyers paid less"))
line(recent, title="Recent buyers' cost", color=theme.up, lineWidth=1)
line(patient, title="Long-term holders' cost", color=theme.text, lineWidth=1)
line(all, title="All coins' cost", color=theme.text, lineWidth=1, lineStyle=2)

// The price against the three, in the table: what each group is up or down by.
function against(cost) {
  if (na(cost)) return NaN
  var by = 100 * ($price.close / cost - 1)
  return {value: (by < 0 ? "−" : "+") + Math.abs(by).toFixed(0) + " %", color: by < 0 ? theme.down : theme.up}
}
if (renderer.last) {
  table.columns("Cost", "Up or down")
  table.row("Recent buyers", Math.round(recent), against(recent))
  table.row("Long-term holders", Math.round(patient), against(patient))
  table.row("All coins", Math.round(all), against(all))
}
`;

export const CHECK_SOURCE = `// Checklist: how many of six indicators stand unusually high or unusually low against all their own days before.
// Bars up count those among their highest days, bars down those among their lowest. The line is the one less the other.
// The table has each one's place today.
// Three of the six are read from the price and exist for every coin, the other three for Bitcoin alone.
edge = option(default=10, min=1, max=40, step=1, label="Unusual: the outer ... % of days")

var a = percentrank(macro("mayer")), b = percentrank(macro("rsim")), c = percentrank(macro("pace"))
var d = percentrank(macro("mvrvz")), e = percentrank(macro("lossshare")), f = percentrank(macro("puell"))
// Many coins at a loss mean a low price: turned round, so that high means the same in every row.
var places = [a, b, c, d, 100 - e, f], highs = 0, lows = 0
for (var i = 0; i < places.length; i++) { if (places[i] >= 100 - edge) highs++; if (places[i] <= edge) lows++ }

histogram(highs, title="Unusually high", color=theme.down)
histogram(-lows, title="Unusually low", color=theme.up)
line(highs - lows, title="Highs less lows", color=theme.text, lineWidth=1)

function row(name, place) { table.row(name, na(place) ? NaN : {value: "higher than " + place.toFixed(0) + " %", color: place >= 100 - edge ? theme.down : place <= edge ? theme.up : theme.text}) }
if (renderer.last) {
  table.columns("of its days so far")
  row("Mayer Multiple", places[0])
  row("Monthly RSI", places[1])
  row("Four-year growth", places[2])
  row("MVRV Z-score", places[3])
  row("Coins in profit", places[4])
  row("Puell Multiple", places[5])
}
`;

export const STRENGTH_SOURCE = `// Strength against a basket: how the coin on the chart has done against six others held in equal parts.
// The line starts at 100. At 200 this coin has done twice as well as the basket since then, at 50 half as well. While it climbs the
// coin is ahead, whether both rise or both fall. The coin itself is left out of the basket.
var n = renderer.coin
// Today's closes, kept so that [1] is the day before.
b = coin("BTC"); e = coin("ETH"); s = coin("SOL"); x = coin("XRP"); d = coin("DOGE"); l = coin("LTC")
own = $price.close

function grew(now, before, name) { return n != name && now > 0 && before > 0 ? Math.log(now / before) : NaN }
var others = avg(grew(b, b[1], "BTC"), grew(e, e[1], "ETH"), grew(s, s[1], "SOL"), grew(x, x[1], "XRP"), grew(d, d[1], "DOGE"), grew(l, l[1], "LTC"))
var mine = own > 0 && own[1] > 0 ? Math.log(own / own[1]) : NaN, both = !na(others) && !na(mine)
if (both) { ahead = ahead + mine - others; days = days + 1 }

line(days > 0 ? 100 * Math.exp(ahead) : NaN, title="Strength", scale="log", color=theme.up, lineWidth=2)
line(days > 0 ? 100 : NaN, title="As the basket", scale="log", color=theme.text, lineWidth=1, lineStyle=1)
`;

export const PLAN_SOURCE = `// Buying plan: a fixed sum every Monday, but only while an indicator is below a limit, beside the same sum on every Monday.
// The solid line is what the plan's coins cost on average, the dotted one what the every-week coins cost. The table adds both up.
// Each dot is a week in which the plan bought.
// It looks back at one past: fees and taxes are left out, and the limit was chosen knowing how it went.
sum = option(default=100, min=1, max=100000, step=1, label="Dollars a week")
measure = option(default="mayer", type=list, options=["mayer", "mvrv", "mvrvz", "ahr999", "rsiw"], label="Indicator")
limit = option(default=1, step=0.05, label="Buy only below")
year = option(default=2018, min=2010, max=2030, step=1, label="From the year")

var price = $price.close, day = new Date(time * 1000), read = macro(options.measure)
var buys = day.getUTCDay() == 1 && day.getUTCFullYear() >= year && !renderer.forming && price > 0
if (buys) { allIn = allIn + options.sum; allCoins = allCoins + options.sum / price }
var chosen = buys && read < limit
if (chosen) { planIn = planIn + options.sum; planCoins = planCoins + options.sum / price }

line(planCoins > 0 ? planIn / planCoins : NaN, title="Average cost of the plan", color=theme.up, lineWidth=2)
line(allCoins > 0 ? allIn / allCoins : NaN, title="Average cost, every week", color=theme.text, lineWidth=1, lineStyle=1)
mark(chosen ? $price.low : NaN, "", chosen ? "Bought for " + dollars(options.sum) + " at " + dollars(price) : "", title="Bought", color=theme.up, position=below)

function dollars(v) { return "$" + (v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : v >= 10 ? v.toFixed(0) : v.toFixed(4)) }
function won(spent, coins) { var by = 100 * (coins * price / spent - 1); return spent > 0 ? {value: (by < 0 ? "−" : "+") + Math.abs(by).toFixed(0) + " %", color: by < 0 ? theme.down : theme.up} : NaN }
if (renderer.last) {
  table.columns("Plan", "Every week")
  table.row("Put in", dollars(planIn), dollars(allIn))
  table.row("Worth now", dollars(planCoins * price), dollars(allCoins * price))
  table.row("Up or down", won(planIn, planCoins), won(allIn, allCoins))
  table.row("Average cost", planCoins > 0 ? dollars(planIn / planCoins) : NaN, allCoins > 0 ? dollars(allIn / allCoins) : NaN)
}
`;

export const COMPASS_PLAN_SOURCE = `// Compass plan: a fixed sum every Monday, but only while the Compass is in Value or lower, or only while it is in Deep value.
// Each solid line is what the coins of one plan cost on average, the dotted one what buying every Monday cost. Each dot is a week
// in which a plan bought: the bright ones are Deep value, when both did. The table adds all three up.
// It looks back at one past: fees and taxes are left out, and the Compass's zones were set knowing how it went.
sum = option(default=100, min=1, max=100000, step=1, label="Dollars a week")
year = option(default=2018, min=2011, max=2030, step=1, label="From the year")

var price = $price.close, day = new Date(time * 1000)
var zone = macro("compasszone") // 0 is Deep value, 1 is Value
var monday = day.getUTCDay() == 1 && day.getUTCFullYear() >= options.year && !renderer.forming && price > 0
var low = monday && zone <= 1, deep = monday && zone == 0
if (monday) { everyWeeks = everyWeeks + 1; everyCoins = everyCoins + options.sum / price }
if (low) { lowWeeks = lowWeeks + 1; lowCoins = lowCoins + options.sum / price }
if (deep) { deepWeeks = deepWeeks + 1; deepCoins = deepCoins + options.sum / price }

// The Compass's own two colours.
var valueInk = theme.dark ? "#00b880" : "#08875c", deepInk = theme.dark ? "#00f5aa" : "#00553e"
function paid(weeks, coins) { return coins > 0 ? weeks * options.sum / coins : NaN }
line(paid(lowWeeks, lowCoins), title="Average cost, Value or lower", color=valueInk, lineWidth=2)
line(paid(deepWeeks, deepCoins), title="Average cost, Deep value", color=deepInk, lineWidth=2)
line(paid(everyWeeks, everyCoins), title="Average cost, every week", color=theme.text, lineWidth=1, lineStyle=1)
var bought = low ? "Bought for " + dollars(options.sum) + " at " + dollars(price) : ""
mark(low && !deep ? $price.low : NaN, "", bought, title="Bought in Value", color=valueInk, position=below)
mark(deep ? $price.low : NaN, "", bought, title="Bought in Deep value", color=deepInk, position=below)

function dollars(v) { return "$" + (v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : v >= 10 ? v.toFixed(0) : v.toFixed(4)) }
function won(weeks, coins) { var by = 100 * (coins * price / (weeks * options.sum) - 1); return weeks > 0 ? {value: (by < 0 ? "−" : "+") + Math.abs(by).toFixed(0) + " %", color: by < 0 ? theme.down : theme.up} : NaN }
function cost(weeks, coins) { return coins > 0 ? dollars(paid(weeks, coins)) : NaN }
if (renderer.last) {
  table.columns("Value or lower", "Deep value", "Every week")
  table.row("Weeks bought", lowWeeks, deepWeeks, everyWeeks)
  table.row("Put in", dollars(lowWeeks * options.sum), dollars(deepWeeks * options.sum), dollars(everyWeeks * options.sum))
  table.row("Worth now", dollars(lowCoins * price), dollars(deepCoins * price), dollars(everyCoins * price))
  table.row("Up or down", won(lowWeeks, lowCoins), won(deepWeeks, deepCoins), won(everyWeeks, everyCoins))
  table.row("Average cost", cost(lowWeeks, lowCoins), cost(deepWeeks, deepCoins), cost(everyWeeks, everyCoins))
}
`;
