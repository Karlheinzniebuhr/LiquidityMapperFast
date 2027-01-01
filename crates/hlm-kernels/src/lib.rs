//! Compute kernels shared by the browser worker. Everything here is a pure function over flat
//! typed arrays so the JavaScript side owns all state and the wasm module holds none.

use wasm_bindgen::prelude::*;

/// Overlap length of `[a0, a1)` and `[b0, b1)`, never negative.
#[inline]
fn overlap(a0: f64, a1: f64, b0: f64, b1: f64) -> f64 {
    (a1.min(b1) - a0.max(b0)).max(0.0)
}

/// Spread USD levels over a fixed price grid, one output row of `nbins` bins per instrument.
///
/// A level `[lo, hi)` contributes `usd * overlap / (hi - lo)` to each bin it touches; a point level
/// (`hi <= lo`) lands wholly in `floor(lo / step)`. Bins outside `[bin0, bin0 + nbins)` are dropped. An overlap under
/// a billionth of the band is rounding (a band edge on a bin edge at a small price), not overlap, as in `accumulateSide`.
/// Output is instrument-major: `out[inst * nbins + (bin - bin0)]`.
#[wasm_bindgen]
pub fn spread_levels(lo: &[f64], hi: &[f64], usd: &[f64], inst: &[u32], n_inst: u32, step: f64, bin0: i32, nbins: u32) -> Vec<f32> {
    let n = lo.len().min(hi.len()).min(usd.len()).min(inst.len());
    let nb = nbins as usize;
    let mut acc = vec![0.0f64; n_inst as usize * nb];
    if !(step > 0.0) || nb == 0 {
        return vec![0.0; acc.len()];
    }
    for i in 0..n {
        let k = inst[i] as usize;
        if k >= n_inst as usize || !(usd[i] > 0.0) {
            continue;
        }
        let row = &mut acc[k * nb..(k + 1) * nb];
        let (l, h) = (lo[i], hi[i]);
        let first = (l / step).floor() as i64;
        if !(h > l) {
            let at = first - bin0 as i64;
            if at >= 0 && (at as usize) < nb {
                row[at as usize] += usd[i];
            }
            continue;
        }
        let last = ((h / step).ceil() as i64 - 1).max(first);
        let width = h - l;
        for bin in first.max(bin0 as i64)..=last.min(bin0 as i64 + nb as i64 - 1) {
            let o = overlap(l, h, bin as f64 * step, (bin + 1) as f64 * step);
            if o > width * 1e-9 {
                row[(bin - bin0 as i64) as usize] += usd[i] * o / width;
            }
        }
    }
    acc.into_iter().map(|v| v as f32).collect()
}

/// How many lanes of a raster are worked out together (`raster_columns`), and the values of one row of them (a bid and an ask each).
const LANES: usize = 16;
const LANE_ROW: usize = LANES * 2;
/// The part of a pixel column under which a slot does not count as touching it: rounding at the slot's edge.
const TOUCH: f64 = 1e-9;
/// The most bins of the view one price step's table of shares is made for; a finer grid has them worked out entry by entry.
const TABLE_BINS: i64 = 1 << 18;

/// The price rows of a raster: `h` rows from `p0` up to `p1`, `inv` of them to the dollar.
#[derive(Clone, Copy)]
struct Rows { p0: f64, p1: f64, inv: f64, h: usize }

impl Rows {
    /// The extent in rows (`from..to`, in fractional units) of the prices from `low` up by `width`, with the first and the last row they
    /// touch, or none outside the view.
    #[inline]
    fn of(&self, low: f64, width: f64) -> Option<(f64, f64, usize, usize)> {
        if low + width <= self.p0 || low >= self.p1 { return None; }
        let from = (low - self.p0) * self.inv;
        let to = from + width * self.inv;
        let first = (from.max(0.0) as usize).min(self.h - 1);
        let last = ((to.min(self.h as f64).ceil() as usize).max(first + 1) - 1).min(self.h - 1);
        Some((from, to, first, last))
    }
}

/// The part of `from..to` that lies in row `r` (never negative).
#[inline]
fn share_of(from: f64, to: f64, r: usize) -> f32 { ((to.min((r + 1) as f64) - from.max(r as f64)) / (to - from)).max(0.0) as f32 }

/// The bins of one price step that the view shows: for each the first row it touches and its shares of that row and the ones after it, and the
/// bid and ask it holds of the lane being filled. The instruments of a coin are mostly on one step, so what they hold is added up a bin at a
/// time first, and only the sum is dealt out to the rows.
struct Bins { step: f64, first: i64, row: Vec<u32>, at: Vec<u32>, share: Vec<f32>, held: Vec<f32>, used: bool }

impl Bins {
    fn new(step: f64, rows: Rows) -> Self {
        let mut made = Bins { step, first: (rows.p0 / step).floor() as i64 - 1, row: Vec::new(), at: vec![0], share: Vec::new(), held: Vec::new(), used: false };
        let last = (rows.p1 / step).ceil() as i64;
        if last.saturating_sub(made.first) >= TABLE_BINS { return made; }
        for bin in made.first..=last {
            let found = rows.of(bin as f64 * step, step);
            made.row.push(found.map_or(0, |(_, _, r0, _)| r0 as u32));
            if let Some((from, to, r0, r1)) = found { made.share.extend((r0..=r1).map(|r| share_of(from, to, r))); }
            made.at.push(made.share.len() as u32);
        }
        made.held = vec![0.0; made.row.len() * 2];
        made
    }

    /// Take a recorded column's entries, times `weight`, for the lane being filled (a step too fine for a table puts them in its rows,
    /// `rows_of`, at once).
    ///
    /// With `mid`, the price the column's book stood at (0: the entries as they are), an entry farther from it than the merge keeps apart
    /// (`bucket_width` over a step) goes evenly to all the bins its bucket held. The merge records a bucket in the bin of its farthest member,
    /// so left there the far book is a comb: a line every few rows with nothing between them.
    fn add(&mut self, rows: Rows, (bins, bid, ask): (&[i32], &[f32], &[f32]), mid: f64, weight: f32, rows_of: &mut [f32]) {
        let (step, n) = (self.step, self.row.len());
        self.used = true;
        // The bins an entry can reach the view from: no bucket is wider than this.
        let (lowest, highest) = (rows.p0 / step - MAX_MULTIPLE - 1.0, rows.p1 / step + MAX_MULTIPLE + 1.0);
        for ((&bin, &b), &a) in bins.iter().zip(bid).zip(ask) {
            let at = bin as f64;
            if at < lowest || at > highest { continue; }
            let (b, a, price) = (b * weight, a * weight, at * step);
            let distance = (price - mid).abs();
            // The bins the entry stands for: `count` of them from `from`.
            let (from, count) = if mid > 0.0 && distance * DISTANCE_SHARE > step {
                let width = bucket_width(distance, step);
                (((price / width).floor() * width / step).round(), (width / step).round())
            } else { (at, 1.0) };
            if n == 0 {
                if let Some((lo, hi, r0, r1)) = rows.of(from * step, count * step) {
                    for r in r0..=r1 { let share = share_of(lo, hi, r); rows_of[r * 2] += b * share; rows_of[r * 2 + 1] += a * share; }
                }
                continue;
            }
            let i = from as i64 - self.first;
            if count == 1.0 {
                // A bin below the first one wraps round to a number past the last.
                if let Some(pair) = self.held.get_mut((i as usize).wrapping_mul(2)..).and_then(|rest| rest.get_mut(..2)) { pair[0] += b; pair[1] += a; }
                continue;
            }
            let (b, a) = (b / count as f32, a / count as f32);
            let (lo, hi) = (i.clamp(0, n as i64) as usize, (i + count as i64).clamp(0, n as i64) as usize);
            for pair in self.held[lo * 2..hi * 2].chunks_exact_mut(2) { pair[0] += b; pair[1] += a; }
        }
    }

    /// Deal what the bins hold out to the rows of the lane, and empty them.
    fn settle(&mut self, rows_of: &mut [f32]) {
        if !self.used { return; }
        self.used = false;
        for (i, pair) in self.held.chunks_exact_mut(2).enumerate() {
            let (b, a) = (pair[0], pair[1]);
            if b == 0.0 && a == 0.0 { continue; }
            (pair[0], pair[1]) = (0.0, 0.0);
            let shares = &self.share[self.at[i] as usize..self.at[i + 1] as usize];
            for (cell, &share) in rows_of[self.row[i] as usize * 2..].chunks_exact_mut(2).zip(shares) { cell[0] += b * share; cell[1] += a * share; }
        }
    }
}

/// The middle of one column's book, as `touchOf` in the page (app/depth-series.ts): halfway between its highest bin with bids and its lowest
/// with asks, or 0 where a side is missing.
fn middle((bins, bid, ask): (&[i32], &[f32], &[f32]), step: f64) -> f64 {
    let low_ask = ask.iter().position(|v| *v > 0.0);
    let high_bid = bid.iter().rposition(|v| *v > 0.0);
    match (low_ask, high_bid) { (Some(a), Some(b)) => (bins[a] as f64 * step + bins[b] as f64 * step) / 2.0, _ => 0.0 }
}

/// What the lane being filled holds: the bins of each price step (`grid`: which of them an instrument's are) and, once dealt out, its rows.
struct Sum { rows: Rows, grids: Vec<Bins>, grid: Vec<usize>, held: Vec<f32> }

impl Sum {
    fn new(steps: &[f64], rows: Rows) -> Self {
        let mut grids: Vec<Bins> = Vec::new();
        let grid = steps.iter().map(|&step| grids.iter().position(|made| made.step == step).unwrap_or_else(|| {
            if step > 0.0 { grids.push(Bins::new(step, rows)); }
            grids.len().max(1) - 1
        })).collect();
        Sum { rows, grids, grid, held: vec![0.0; rows.h * 2] }
    }

    /// Take a column of instrument `k`, times `weight` (`Bins::add`).
    fn add(&mut self, k: usize, entries: (&[i32], &[f32], &[f32]), mid: f64, weight: f32) {
        self.grids[self.grid[k]].add(self.rows, entries, mid, weight, &mut self.held);
    }

    /// Put the whole in its lane, and start again with nothing.
    fn put(&mut self, lanes: &mut Lanes, lane: usize) {
        for bins in &mut self.grids { bins.settle(&mut self.held); }
        for (cells, pair) in lanes.values.chunks_exact_mut(LANE_ROW).zip(self.held.chunks_exact(2)) { cells[lane * 2] = pair[0]; cells[lane * 2 + 1] = pair[1]; }
        self.held.fill(0.0);
    }
}

/// The pixel columns `x0..=x1` that show lane `lane`, times `weight`.
struct Run { x0: usize, x1: usize, lane: usize, weight: f32 }

/// Up to `LANES` price rows' worth of sums side by side (row after row, as the raster lies), and the pixel columns they go to.
struct Lanes { values: Vec<f32>, spare: Vec<f32>, used: usize, runs: Vec<Run>, sizes: Option<[usize; 3]> }

impl Lanes {
    /// A free lane; the ones in use are written out first where there is none.
    fn open(&mut self, out: &mut [f32], w: usize, h: usize) -> usize {
        if self.used == LANES { self.write(out, w, h); }
        self.used += 1;
        self.used - 1
    }

    /// Smooth the lanes, add each to its pixel columns, and start again with empty ones.
    fn write(&mut self, out: &mut [f32], w: usize, h: usize) {
        if let Some(sizes) = self.sizes {
            for size in sizes { box_pass(&self.values, &mut self.spare, LANE_ROW, h, (size - 1) / 2); std::mem::swap(&mut self.values, &mut self.spare); }
        }
        for (row, lanes) in out.chunks_exact_mut(w * 2).zip(self.values.chunks_exact(LANE_ROW)) {
            for run in &self.runs {
                let (b, a, at) = (lanes[run.lane * 2] * run.weight, lanes[run.lane * 2 + 1] * run.weight, run.x0 * 2);
                if run.x0 == run.x1 { row[at] += b; row[at + 1] += a; continue; }
                for cell in row[at..(run.x1 + 1) * 2].chunks_exact_mut(2) { cell[0] += b; cell[1] += a; }
            }
        }
        self.runs.clear();
        self.used = 0;
    }
}

/// Rasterise recorded minute columns into a `w x h` grid of interleaved `[bid, ask]` USD values.
///
/// Row 0 is the lowest price `p0`; column 0 is time `t0`. Per pixel column each instrument's value is the
/// mean over the time it was actually observed (gaps do not dim a neighbour). Per row the value is the USD
/// that falls inside the row's price band. `steps[i]` is instrument `i`'s grid step; `col_inst[c]` names a
/// column's instrument; `bins/bid/ask` hold every column's entries back to back (`col_count[c]` each).
///
/// The recorded columns of one time are a slot. Where a slot is wider than a pixel column, the sum over its instruments is worked out and
/// smoothed once and goes to all the pixel columns it touches, to the two it only partly fills by the time it has in them. Where slots are
/// narrower, a pixel column adds up the ones that fall in it.
///
/// The sums are made `LANES` at a time in a small buffer whose rows lie side by side as the raster's do, and the raster is written row by
/// row. Written straight into it, each value of a pixel column is a row (some 20 KB) away from the last one, and a raster of four million
/// cells spent most of its time waiting for memory (2026-12-30).
///
/// `sigma` (rows; 0 for none) smooths the result vertically as `blur_rows` would. `spread_far` gives each entry of the far book back to all the
/// bins the merge took it from (`Bins::add`).
#[wasm_bindgen]
pub fn raster_columns(
    steps: &[f64], col_inst: &[u32], col_time: &[f64], col_count: &[u32],
    bins: &[i32], bid: &[f32], ask: &[f32],
    step_ms: f64, t0: f64, t1: f64, p0: f64, p1: f64, w: u32, h: u32, sigma: f32, spread_far: bool,
) -> Vec<f32> {
    let (w, h) = (w as usize, h as usize);
    let mut out = vec![0.0f32; w * h * 2];
    if w == 0 || h == 0 || !(t1 > t0) || !(p1 > p0) || !(step_ms > 0.0) {
        return out;
    }
    let n_inst = steps.len();
    let px_ms = (t1 - t0) / w as f64;
    let rows = Rows { p0, p1, inv: 1.0 / ((p1 - p0) / h as f64), h };
    // How much of [t, t + step_ms) falls in pixel column `x`.
    let within = |t: f64, x: usize| overlap(t, t + step_ms, t0 + x as f64 * px_ms, t0 + (x + 1) as f64 * px_ms);

    // The columns the view shows, oldest first; those of one time keep the order they came in.
    struct Column { t: f64, k: usize, from: usize, to: usize, mid: f64 }
    let entries = bins.len().min(bid.len()).min(ask.len());
    let mut columns: Vec<Column> = Vec::with_capacity(col_inst.len());
    let mut at = 0usize;
    for ((&k, &t), &count) in col_inst.iter().zip(col_time).zip(col_count) {
        let (k, from) = (k as usize, at.min(entries));
        at += count as usize;
        if k < n_inst && count > 0 && steps[k] > 0.0 && t + step_ms > t0 && t < t1 {
            let to = at.min(entries);
            columns.push(Column { t, k, from, to, mid: if spread_far { middle((&bins[from..to], &bid[from..to], &ask[from..to]), steps[k]) } else { 0.0 } });
        }
    }
    columns.sort_by(|a, b| a.t.total_cmp(&b.t));
    let entry = |c: &Column| (&bins[c.from..c.to], &bid[c.from..c.to], &ask[c.from..c.to]);

    // A slot's columns, the pixel columns it touches, and those of them that lie wholly inside it (`full0 > full1` where none does).
    struct Slot { t: f64, from: usize, to: usize, x0: usize, x1: usize, full0: usize, full1: usize }
    let mut slots: Vec<Slot> = Vec::new();
    for (i, c) in columns.iter().enumerate() {
        if let Some(last) = slots.last_mut() { if last.t == c.t { last.to = i + 1; continue; } }
        let (a, b) = (c.t.max(t0), (c.t + step_ms).min(t1));
        let x0 = (((a - t0) / px_ms) as usize).min(w - 1);
        let x1 = ((((b - t0) / px_ms).ceil() as usize).max(x0 + 1) - 1).min(w - 1);
        let full0 = (((c.t - t0) / px_ms - TOUCH).ceil().max(0.0) as usize).max(x0);
        let full1 = ((c.t + step_ms - t0) / px_ms + TOUCH).floor() as i64 - 1;
        let (full0, full1) = if full1 < full0 as i64 { (1, 0) } else { (full0, (full1 as usize).min(x1)) };
        slots.push(Slot { t: c.t, from: i, to: i + 1, x0, x1, full0, full1 });
    }

    // Observed time covered per instrument per pixel column.
    let mut cover = vec![0.0f64; n_inst * w];
    for slot in &slots {
        for x in slot.x0..=slot.x1 {
            let seen = within(slot.t, x);
            for c in &columns[slot.from..slot.to] { cover[c.k * w + x] += seen; }
        }
    }

    let sizes = if sigma >= 0.34 { Some(box_sizes(sigma as f64)) } else { None };
    let mut lanes = Lanes { values: vec![0.0; LANE_ROW * h], spare: vec![0.0; if sizes.is_some() { LANE_ROW * h } else { 0 }], used: 0, runs: Vec::new(), sizes };
    let mut sum = Sum::new(steps, rows);
    // The part of its instrument's observed time in pixel column `x` that a column of the slot at `t` stands for.
    let part = |t: f64, k: usize, x: usize| -> f32 { let seen = within(t, x); if seen <= px_ms * TOUCH { 0.0 } else { (seen / cover[k * w + x]) as f32 } };
    // A lane for the slots at pixel column `x` alone.
    let column = |x: usize, at: &[Slot], sum: &mut Sum, lanes: &mut Lanes, out: &mut [f32]| {
        let lane = lanes.open(out, w, h);
        lanes.runs.push(Run { x0: x, x1: x, lane, weight: 1.0 });
        for slot in at.iter().take_while(|slot| slot.x0 <= x).filter(|slot| slot.x1 >= x) {
            for c in &columns[slot.from..slot.to] {
                let weight = part(slot.t, c.k, x);
                if weight > 0.0 { sum.add(c.k, entry(c), c.mid, weight); }
            }
        }
        sum.put(lanes, lane);
    };
    if step_ms > px_ms {
        let mut ends: Vec<[f32; 2]> = Vec::new();
        for (i, slot) in slots.iter().enumerate() {
            let own = &columns[slot.from..slot.to];
            // A column that shares its time with another of its instrument (the live minute, which is recorded into the window it lies in): each
            // pixel column has weights of its own there.
            if own.iter().any(|c| cover[c.k * w + slot.x0..=c.k * w + slot.x1].iter().any(|&seen| seen > px_ms * (1.0 + 1e-6))) {
                for x in slot.x0..=slot.x1 { column(x, &slots[i..i + 1], &mut sum, &mut lanes, &mut out); }
                continue;
            }
            // The parts of the slot's first and last pixel column that each of its columns stands for (0: wholly inside, or not touched).
            let end = |c: &Column, x: usize| if x >= slot.full0 && x <= slot.full1 { 0.0 } else { part(slot.t, c.k, x) };
            ends.clear();
            ends.extend(own.iter().map(|c| [end(c, slot.x0), if slot.x1 > slot.x0 { end(c, slot.x1) } else { 0.0 }]));
            // One lane for the instruments that count alike at both ends: all of them, but for one that was not observed all the time.
            for i in 0..own.len() {
                if ends[..i].contains(&ends[i]) { continue; }
                let lane = lanes.open(&mut out, w, h);
                for (c, _) in own.iter().zip(&ends).skip(i).filter(|(_, end)| **end == ends[i]) { sum.add(c.k, entry(c), c.mid, 1.0); }
                sum.put(&mut lanes, lane);
                if ends[i][0] > 0.0 { lanes.runs.push(Run { x0: slot.x0, x1: slot.x0, lane, weight: ends[i][0] }); }
                if slot.full0 <= slot.full1 { lanes.runs.push(Run { x0: slot.full0, x1: slot.full1, lane, weight: 1.0 }); }
                if ends[i][1] > 0.0 { lanes.runs.push(Run { x0: slot.x1, x1: slot.x1, lane, weight: ends[i][1] }); }
            }
        }
    } else {
        let mut first = 0usize;
        for x in 0..w {
            while first < slots.len() && slots[first].x1 < x { first += 1; }
            if first == slots.len() || slots[first].x0 > x { continue; }
            column(x, &slots[first..], &mut sum, &mut lanes, &mut out);
        }
    }
    lanes.write(&mut out, w, h);
    out
}

/// Box sizes (odd widths) whose three successive passes approximate a Gaussian of standard deviation `sigma` (Kutskir's method).
fn box_sizes(sigma: f64) -> [usize; 3] {
    let ideal = (12.0 * sigma * sigma / 3.0 + 1.0).sqrt();
    let mut lower = ideal.floor() as usize;
    if lower % 2 == 0 { lower -= 1; }
    let lower = lower.max(1);
    let upper = lower + 2;
    let l = lower as f64;
    let m = ((12.0 * sigma * sigma - 3.0 * l * l - 12.0 * l - 9.0) / (-4.0 * l - 4.0)).round().clamp(0.0, 3.0) as usize;
    [if 0 < m { lower } else { upper }, if 1 < m { lower } else { upper }, if 2 < m { lower } else { upper }]
}

/// One vertical box pass over rows of `stride` values: `dst[r] = mean of src[r-radius ..= r+radius]`, rows outside count as zero.
fn box_pass(src: &[f32], dst: &mut [f32], stride: usize, h: usize, radius: usize) {
    let mut sum = vec![0.0f64; stride];
    for r in 0..=radius.min(h.saturating_sub(1)) {
        let row = &src[r * stride..(r + 1) * stride];
        for (acc, v) in sum.iter_mut().zip(row) { *acc += *v as f64; }
    }
    let norm = 1.0 / (2 * radius + 1) as f64;
    for r in 0..h {
        let out = &mut dst[r * stride..(r + 1) * stride];
        for (o, acc) in out.iter_mut().zip(&sum) {
            let v = *acc * norm;
            *o = if v < 1e-3 { 0.0 } else { v as f32 };
        }
        let add = r + radius + 1;
        if add < h { let row = &src[add * stride..(add + 1) * stride]; for (acc, v) in sum.iter_mut().zip(row) { *acc += *v as f64; } }
        if r >= radius { let row = &src[(r - radius) * stride..(r - radius + 1) * stride]; for (acc, v) in sum.iter_mut().zip(row) { *acc -= *v as f64; } }
    }
}

/// Smooth a raster (`w * h * 2` values, row-major, two channels) vertically with a Gaussian of `sigma` rows, as three box passes.
/// Mass is conserved away from the top and bottom edges. A `sigma` under a third of a row returns the input unchanged.
#[wasm_bindgen]
pub fn blur_rows(data: &[f32], w: u32, h: u32, sigma: f32) -> Vec<f32> {
    let (w, h) = (w as usize, h as usize);
    let stride = w * 2;
    if w == 0 || h == 0 || data.len() < stride * h || !(sigma >= 0.34) { return data.to_vec(); }
    let mut a = data[..stride * h].to_vec();
    let mut b = vec![0.0f32; stride * h];
    for size in box_sizes(sigma as f64) {
        box_pass(&a, &mut b, stride, h, (size - 1) / 2);
        std::mem::swap(&mut a, &mut b);
    }
    a
}


// ---- Distance merge (shared/merge.ts `mergeByDistance`) ----------------------------------------------------------------------------

/// The merge's constants, as shared/merge.ts has them.
const MAX_DISTANCE: f64 = 0.5;
const DISTANCE_SHARE: f64 = 0.004;
const DIVISORS: [f64; 6] = [20.0, 10.0, 5.0, 4.0, 2.0, 1.0];
const FINEST: f64 = 20.0;
const MAX_MULTIPLE: f64 = 16.0;

/// `bucketWidth`: the finest allowed width not narrower than the distance's share.
#[inline]
fn bucket_width(distance: f64, step: f64) -> f64 {
    let target = distance * DISTANCE_SHARE;
    for divisor in DIVISORS {
        if step / divisor >= target {
            return step / divisor;
        }
    }
    let mut width = step * 2.0;
    while width < target && width < step * MAX_MULTIPLE {
        width *= 2.0;
    }
    width
}

/// `mergeByDistance` for a point side (`lo`, `usd`, nearest first; the caller has checked there are no bands): its levels in buckets
/// that widen with distance from `mid`, each reported at its farthest member and in the order a bucket was first met (the TypeScript
/// Map's), the USD added in the same order, so the result is the same to the last bit; levels past `MAX_DISTANCE` dropped. Returned
/// packed: the buckets' prices, then their USD (`2 * buckets` numbers). A key is `floor(price / width)` in twentieths of a step: a
/// positive double, so its bit pattern is never the table's empty mark.
#[wasm_bindgen]
pub fn merge_by_distance(lo: &[f64], usd: &[f64], mid: f64, step: f64, is_bid: bool) -> Vec<f64> {
    let count = lo.len().min(usd.len());
    if count == 0 || !(step > 0.0) || !(mid > 0.0) {
        let mut out = lo[..count].to_vec();
        out.extend_from_slice(&usd[..count]);
        return out;
    }
    let limit = mid * MAX_DISTANCE;
    const EMPTY: u64 = u64::MAX;
    let size = (count * 2).next_power_of_two().max(16);
    let shift = 64 - size.trailing_zeros();
    let mut keys = vec![EMPTY; size];
    let mut slot_of = vec![0u32; size];
    let mut price_of: Vec<f64> = Vec::with_capacity(count.min(4096));
    let mut usd_of: Vec<f64> = Vec::with_capacity(count.min(4096));
    for i in 0..count {
        let price = lo[i];
        let distance = (price - mid).abs();
        if distance > limit {
            break;
        }
        let width = bucket_width(distance, step);
        let divisor = step / width;
        let key = ((price / width).floor() * (FINEST / divisor)).to_bits();
        let mut h = (key.wrapping_mul(0x9E37_79B9_7F4A_7C15) >> shift) as usize;
        loop {
            if keys[h] == EMPTY {
                keys[h] = key;
                slot_of[h] = price_of.len() as u32;
                price_of.push(price);
                usd_of.push(usd[i]);
                break;
            }
            if keys[h] == key {
                let b = slot_of[h] as usize;
                usd_of[b] += usd[i];
                if if is_bid { price < price_of[b] } else { price > price_of[b] } {
                    price_of[b] = price;
                }
                break;
            }
            h = (h + 1) & (size - 1);
        }
    }
    price_of.extend_from_slice(&usd_of);
    price_of
}

#[cfg(test)]
mod tests {
    use super::*;
    /// The previous rasteriser, kept to check the optimised one against. Rasterise recorded minute columns into a `w x h` grid of interleaved `[bid, ask]` USD values.
    ///
    /// Row 0 is the lowest price `p0`; column 0 is time `t0`. Per pixel column each instrument's value is the
    /// mean over the time it was actually observed (gaps do not dim a neighbour). Per row the value is the USD
    /// that falls inside the row's price band. `steps[i]` is instrument `i`'s grid step; `col_inst[c]` names a
    /// column's instrument; `bins/bid/ask` hold every column's entries back to back (`col_count[c]` each).
    fn reference_raster_columns(
        steps: &[f64], col_inst: &[u32], col_time: &[f64], col_count: &[u32],
        bins: &[i32], bid: &[f32], ask: &[f32],
        step_ms: f64, t0: f64, t1: f64, p0: f64, p1: f64, w: u32, h: u32,
    ) -> Vec<f32> {
        let (w, h) = (w as usize, h as usize);
        let mut out = vec![0.0f32; w * h * 2];
        if w == 0 || h == 0 || !(t1 > t0) || !(p1 > p0) || !(step_ms > 0.0) {
            return out;
        }
        let n_inst = steps.len();
        let px_ms = (t1 - t0) / w as f64;
        let row_p = (p1 - p0) / h as f64;
        let ncols = col_inst.len().min(col_time.len()).min(col_count.len());

        // Pass 1: observed time covered per instrument per pixel column.
        let mut cover = vec![0.0f64; n_inst * w];
        let span = |t: f64| -> Option<(usize, usize)> {
            let (a, b) = (t.max(t0), (t + step_ms).min(t1));
            if b <= a { return None; }
            let x0 = (((a - t0) / px_ms).floor() as usize).min(w - 1);
            let x1 = ((((b - t0) / px_ms).ceil() as usize).max(x0 + 1) - 1).min(w - 1);
            Some((x0, x1))
        };
        for c in 0..ncols {
            let k = col_inst[c] as usize;
            if k >= n_inst || col_count[c] == 0 { continue; }
            let t = col_time[c];
            if let Some((x0, x1)) = span(t) {
                for x in x0..=x1 {
                    let (px_a, px_b) = (t0 + x as f64 * px_ms, t0 + (x + 1) as f64 * px_ms);
                    cover[k * w + x] += overlap(t, t + step_ms, px_a, px_b);
                }
            }
        }

        // Pass 2: per column build a price-row vector, then splat it across the pixel columns it covers.
        let mut vb = vec![0.0f32; h];
        let mut va = vec![0.0f32; h];
        let mut at = 0usize;
        for c in 0..ncols {
            let count = col_count[c] as usize;
            let k = col_inst[c] as usize;
            let (lo_i, hi_i) = (at, (at + count).min(bins.len()));
            at += count;
            if k >= n_inst || count == 0 { continue; }
            let Some((x0, x1)) = span(col_time[c]) else { continue };
            let step = steps[k];
            if !(step > 0.0) { continue; }
            vb.iter_mut().for_each(|v| *v = 0.0);
            va.iter_mut().for_each(|v| *v = 0.0);
            for e in lo_i..hi_i {
                let (bl, bh) = (bins[e] as f64 * step, (bins[e] as f64 + 1.0) * step);
                if bh <= p0 || bl >= p1 { continue; }
                let r0 = (((bl.max(p0) - p0) / row_p).floor() as usize).min(h - 1);
                let r1 = ((((bh.min(p1) - p0) / row_p).ceil() as usize).max(r0 + 1) - 1).min(h - 1);
                for r in r0..=r1 {
                    let share = overlap(bl, bh, p0 + r as f64 * row_p, p0 + (r + 1) as f64 * row_p) / step;
                    if share > 0.0 {
                        vb[r] += bid[e] * share as f32;
                        va[r] += ask[e] * share as f32;
                    }
                }
            }
            let t = col_time[c];
            for x in x0..=x1 {
                let (px_a, px_b) = (t0 + x as f64 * px_ms, t0 + (x + 1) as f64 * px_ms);
                let covered = cover[k * w + x];
                if covered <= 0.0 { continue; }
                let weight = (overlap(t, t + step_ms, px_a, px_b) / covered) as f32;
                for r in 0..h {
                    let o = (r * w + x) * 2;
                    out[o] += vb[r] * weight;
                    out[o + 1] += va[r] * weight;
                }
            }
        }
        out
    }



    fn pseudo(seed: &mut u64) -> f64 { *seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407); ((*seed >> 33) as f64) / ((1u64 << 31) as f64) }

    #[test]
    fn optimised_raster_matches_the_reference_on_random_data() {
        let mut seed = 42u64;
        for case in 0..160 {
            let n_inst = 1 + (pseudo(&mut seed) * 4.0) as usize;
            let steps: Vec<f64> = (0..n_inst).map(|_| [5.0, 10.0, 20.0][(pseudo(&mut seed) * 3.0) as usize]).collect();
            let step_ms = [60_000.0, 120_000.0][(pseudo(&mut seed) * 2.0) as usize];
            let n_slots = 3 + (pseudo(&mut seed) * 20.0) as usize;
            let (mut col_inst, mut col_time, mut col_count, mut bins, mut bid, mut ask) = (vec![], vec![], vec![], vec![], vec![], vec![]);
            for k in 0..n_inst {
                for slot in 0..n_slots {
                    if pseudo(&mut seed) < 0.15 { continue; } // gaps
                    let n = (pseudo(&mut seed) * 40.0) as usize;
                    // All of a case's instruments a little off the raster's own grid, and in every fourth each at times of its own.
                    let off = (case % 3) as f64 * 7_000.0 + if case % 4 == 3 { k as f64 * 11_000.0 } else { 0.0 };
                    // And in every fifth some that overlap the one before, as the live minute does the window it is in.
                    let early = if case % 5 == 4 && slot % 3 == 2 { step_ms * (0.2 + 0.7 * pseudo(&mut seed)) } else { 0.0 };
                    col_inst.push(k as u32); col_time.push(slot as f64 * step_ms + off - early); col_count.push(n as u32);
                    let mut b = 1000 + (pseudo(&mut seed) * 50.0) as i32;
                    for _ in 0..n { bins.push(b); b += 1 + (pseudo(&mut seed) * 3.0) as i32; bid.push((pseudo(&mut seed) * 1000.0) as f32); ask.push((pseudo(&mut seed) * 500.0) as f32); }
                }
            }
            let width = 1 + (pseudo(&mut seed) * 120.0) as u32;
            let (t0, t1) = (step_ms * 0.4, step_ms * (n_slots as f64 - 0.3));
            let (p0, p1, hh) = (9_900.0, 9_900.0 + 20.0 + pseudo(&mut seed) * 800.0, 1 + (pseudo(&mut seed) * 90.0) as u32);
            let args = (&steps[..], &col_inst[..], &col_time[..], &col_count[..], &bins[..], &bid[..], &ask[..]);
            let fast = raster_columns(args.0, args.1, args.2, args.3, args.4, args.5, args.6, step_ms, t0, t1, p0, p1, width, hh, 0.0, false);
            let smoothed = raster_columns(args.0, args.1, args.2, args.3, args.4, args.5, args.6, step_ms, t0, t1, p0, p1, width, hh, 3.0, false);
            let blurred_after = blur_rows(&fast, width, hh, 3.0);
            assert_eq!(smoothed.len(), blurred_after.len());
            for (i, (a, b)) in smoothed.iter().zip(&blurred_after).enumerate() {
                assert!((a - b).abs() <= 2e-3 * b.abs().max(1.0), "case {case} cell {i}: blurred inside the kernel {a}, blurred afterwards {b}");
            }
            let slow = reference_raster_columns(args.0, args.1, args.2, args.3, args.4, args.5, args.6, step_ms, t0, t1, p0, p1, width, hh);
            assert_eq!(fast.len(), slow.len());
            for (i, (a, b)) in fast.iter().zip(&slow).enumerate() {
                assert!((a - b).abs() <= 1e-3 * b.abs().max(1.0), "case {case} cell {i}: optimised {a} reference {b}");
            }
        }
    }

    #[test]
    fn spread_point_band_and_partial_overlap() {
        let out = spread_levels(&[105.0, 100.0, 105.0], &[105.0, 130.0, 125.0], &[10.0, 30.0, 20.0], &[0, 0, 1], 2, 10.0, 10, 4);
        assert_eq!(out.len(), 8);
        // instrument 0: point in bin 10 (10) + band over bins 10..12 (10 each)
        assert_eq!(&out[0..4], &[20.0, 10.0, 10.0, 0.0]);
        // instrument 1: 20 USD over [105,125): 5, 10, 5
        assert_eq!(&out[4..8], &[5.0, 10.0, 5.0, 0.0]);
    }

    #[test]
    fn spread_leaves_no_rounding_speck_outside_a_band() {
        // 0.0000103 / 2e-9 is 5149.999...: the bin below the band used to get about 1e-8 of its USD.
        let out = spread_levels(&[0.0000103], &[0.0000104], &[1_000_000.0], &[0], 1, 2e-9, 5148, 54);
        assert_eq!(out[0..2], [0.0, 0.0]);
        assert!((out[2] - 20_000.0).abs() < 1.0 && (out[51] - 20_000.0).abs() < 1.0);
        assert_eq!(out[52..54], [0.0, 0.0]);
    }

    #[test]
    fn spread_drops_bins_outside_range() {
        let out = spread_levels(&[0.0, 1000.0], &[0.0, 1000.0], &[5.0, 5.0], &[0, 0], 1, 10.0, 10, 2);
        assert_eq!(out, vec![0.0, 0.0]);
    }

    /// A column's entries with each one of the far book on all the bins its bucket held (the rule `Bins::add` follows), one entry a bin.
    fn spread_by_hand(bins: &[i32], bid: &[f32], ask: &[f32], step: f64, mid: f64) -> Vec<(i32, f32, f32)> {
        let mut out = vec![];
        for ((&bin, &b), &a) in bins.iter().zip(bid).zip(ask) {
            let price = bin as f64 * step;
            let width = bucket_width((price - mid).abs(), step);
            if !(mid > 0.0) || width <= step { out.push((bin, b, a)); continue; }
            let k = (width / step).round() as i32;
            let first = ((price / width).floor() * width / step).round() as i32;
            for j in 0..k { out.push((first + j, b / k as f32, a / k as f32)); }
        }
        out
    }

    #[test]
    fn the_far_book_goes_back_to_the_bins_its_buckets_held() {
        // 20 % from a middle of 100,000 a bucket is eight steps of 20 wide: bin 6003 stands for bins 6000 to 6007. The bins at the touch stay.
        let (bins, bid, ask) = ([4_999, 5_001, 6_003], [1_200.0f32, 0.0, 80.0], [0.0f32, 1_500.0, 800.0]);
        assert_eq!(bucket_width(20_060.0, 20.0), 160.0);
        let cells = |p0: f64, rows: u32| raster_columns(&[20.0], &[0], &[0.0], &[3], &bins, &[bid[0], bid[1], 0.0], &ask, 60_000.0, 0.0, 60_000.0, p0, p0 + rows as f64 * 20.0, 1, rows, 0.0, true);
        assert_eq!(cells(119_980.0, 10).chunks(2).map(|c| c[1]).collect::<Vec<_>>(), [0.0, 100.0, 100.0, 100.0, 100.0, 100.0, 100.0, 100.0, 100.0, 0.0]);
        assert_eq!(cells(99_980.0, 3), [1_200.0, 0.0, 0.0, 0.0, 0.0, 1_500.0]);
        // A view its own bin lies outside of still shows the part of the bucket that reaches in.
        assert_eq!(cells(120_120.0, 3), [0.0, 100.0, 0.0, 100.0, 0.0, 0.0]);

        let mut seed = 7u64;
        for case in 0..80 {
            let step = [5.0, 20.0][case % 2];
            let (mut col_inst, mut col_time, mut col_count, mut entries, mut wide) = (vec![], vec![], vec![], vec![], (vec![], vec![]));
            for k in 0..2u32 {
                for slot in 0..6 {
                    // A book about 100,000 with a side missing now and then: that one has no middle and stays as it is.
                    let (mut column, touch) = (vec![], (100_000.0 / step) as i32 + (pseudo(&mut seed) * 40.0) as i32);
                    let one_sided = pseudo(&mut seed) < 0.1;
                    for _ in 0..60 {
                        let away = (pseudo(&mut seed).powi(2) * 0.4 * 100_000.0 / step) as i32;
                        let usd = (pseudo(&mut seed) * 5_000.0) as f32;
                        if !one_sided && pseudo(&mut seed) < 0.5 { column.push((touch - away, usd, 0.0)); } else { column.push((touch + 1 + away, 0.0, usd)); }
                    }
                    column.sort_by_key(|e: &(i32, f32, f32)| e.0);
                    let (b, u, v): (Vec<i32>, Vec<f32>, Vec<f32>) = (column.iter().map(|e| e.0).collect(), column.iter().map(|e| e.1).collect(), column.iter().map(|e| e.2).collect());
                    let spread = spread_by_hand(&b, &u, &v, step, middle((&b, &u, &v), step));
                    col_inst.push(k); col_time.push(slot as f64 * 60_000.0); col_count.push(column.len() as u32); wide.0.push(spread.len() as u32);
                    entries.extend(column); wide.1.extend(spread);
                }
            }
            let part = |e: &[(i32, f32, f32)]| (e.iter().map(|e| e.0).collect::<Vec<_>>(), e.iter().map(|e| e.1).collect::<Vec<_>>(), e.iter().map(|e| e.2).collect::<Vec<_>>());
            let ((b, u, v), (wb, wu, wv)) = (part(&entries), part(&wide.1));
            let (p0, p1) = (100_000.0 - 50_000.0 * pseudo(&mut seed), 100_000.0 + 50_000.0 * pseudo(&mut seed));
            let (w, h) = (1 + (pseudo(&mut seed) * 40.0) as u32, 1 + (pseudo(&mut seed) * 300.0) as u32);
            let got = raster_columns(&[step, step], &col_inst, &col_time, &col_count, &b, &u, &v, 60_000.0, 0.0, 360_000.0, p0, p1, w, h, 0.0, true);
            let want = reference_raster_columns(&[step, step], &col_inst, &col_time, &wide.0, &wb, &wu, &wv, 60_000.0, 0.0, 360_000.0, p0, p1, w, h);
            for (i, (a, b)) in got.iter().zip(&want).enumerate() { assert!((a - b).abs() <= 1e-3 * b.abs().max(1.0), "case {case} cell {i}: {a}, by hand {b}"); }
        }
    }

    #[test]
    fn a_price_step_too_fine_for_a_table_is_drawn_all_the_same() {
        // Some 400,000 bins in the view: past TABLE_BINS, so each entry's rows are worked out on their own.
        let (bins, bid, ask) = ([500_000, 700_000], [300.0f32, 0.0], [0.0f32, 80.0]);
        let out = raster_columns(&[0.01], &[0], &[0.0], &[2], &bins, &bid, &ask, 60_000.0, 0.0, 60_000.0, 4_000.0, 8_000.0, 2, 4, 0.0, false);
        assert_eq!(out, [0.0, 0.0, 0.0, 0.0, 300.0, 0.0, 300.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 80.0, 0.0, 80.0]);
    }

    #[test]
    fn raster_conserves_usd_in_price_and_averages_over_observed_time() {
        // One instrument, step 10: bin 10 = [100,110) holds 100 bid then 300 bid in the next minute.
        let steps = [10.0];
        let out = raster_columns(&steps, &[0, 0], &[0.0, 60_000.0], &[1, 1], &[10, 10], &[100.0, 300.0], &[0.0, 0.0],
            60_000.0, 0.0, 120_000.0, 100.0, 110.0, 2, 1, 0.0, false);
        assert_eq!(out, vec![100.0, 0.0, 300.0, 0.0]);
        // One pixel column spanning both minutes averages to 200.
        let wide = raster_columns(&steps, &[0, 0], &[0.0, 60_000.0], &[1, 1], &[10, 10], &[100.0, 300.0], &[0.0, 0.0],
            60_000.0, 0.0, 120_000.0, 100.0, 110.0, 1, 1, 0.0, false);
        assert_eq!(wide, vec![200.0, 0.0]);
    }

    #[test]
    fn raster_splits_a_bin_across_finer_rows_and_sums_into_coarser_rows() {
        let steps = [10.0];
        let fine = raster_columns(&steps, &[0], &[0.0], &[1], &[10], &[100.0], &[40.0], 60_000.0, 0.0, 60_000.0, 100.0, 110.0, 1, 2, 0.0, false);
        assert_eq!(fine, vec![50.0, 20.0, 50.0, 20.0]);
        let coarse = raster_columns(&steps, &[0], &[0.0], &[2], &[10, 11], &[100.0, 60.0], &[0.0, 0.0], 60_000.0, 0.0, 60_000.0, 100.0, 120.0, 1, 1, 0.0, false);
        assert_eq!(coarse, vec![160.0, 0.0]);
    }

    #[test]
    fn raster_gaps_do_not_dim_and_instruments_sum() {
        // Instrument 0 observed only the first minute; instrument 1 both. One wide pixel column.
        let steps = [10.0, 10.0];
        let out = raster_columns(&steps, &[0, 1, 1], &[0.0, 0.0, 60_000.0], &[1, 1, 1], &[10, 10, 10], &[100.0, 10.0, 30.0], &[0.0, 0.0, 0.0],
            60_000.0, 0.0, 120_000.0, 100.0, 110.0, 1, 1, 0.0, false);
        assert_eq!(out, vec![100.0 + 20.0, 0.0]);
    }

    #[test]
    fn raster_clips_to_viewport_and_ignores_degenerate_input() {
        let steps = [10.0];
        let out = raster_columns(&steps, &[0], &[-60_000.0], &[1], &[10], &[100.0], &[0.0], 60_000.0, 0.0, 60_000.0, 100.0, 110.0, 1, 1, 0.0, false);
        assert_eq!(out, vec![0.0, 0.0]);
        assert!(raster_columns(&steps, &[], &[], &[], &[], &[], &[], 60_000.0, 5.0, 5.0, 1.0, 2.0, 4, 4, 0.0, false).iter().all(|v| *v == 0.0));
    }

    #[test]
    fn blur_spreads_a_spike_symmetrically_and_conserves_mass() {
        let (w, h) = (1usize, 81usize);
        let mut data = vec![0.0f32; w * h * 2];
        data[40 * 2] = 1000.0; data[40 * 2 + 1] = 500.0;
        let out = blur_rows(&data, w as u32, h as u32, 5.0);
        let bid: f32 = (0..h).map(|r| out[r * 2]).sum();
        let ask: f32 = (0..h).map(|r| out[r * 2 + 1]).sum();
        assert!((bid - 1000.0).abs() < 1.0 && (ask - 500.0).abs() < 1.0, "mass {bid} {ask}");
        assert!(out[40 * 2] < 1000.0 / 8.0 && out[40 * 2] > 1000.0 / 20.0, "peak {}", out[40 * 2]);
        for d in 1..20 { assert!((out[(40 - d) * 2] - out[(40 + d) * 2]).abs() < 1e-3 * out[40 * 2], "symmetry at {d}"); }
        assert!(out[40 * 2] > out[44 * 2] && out[44 * 2] > out[52 * 2]);
        assert!(out[0] == 0.0 && out[(h - 1) * 2] == 0.0, "the far rows stay empty");
    }

    #[test]
    fn blur_approximates_a_gaussian_width() {
        let h = 201usize;
        let mut data = vec![0.0f32; h * 2];
        data[100 * 2] = 1.0e6;
        let out = blur_rows(&data, 1, h as u32, 6.0);
        let mean: f64 = (0..h).map(|r| r as f64 * out[r * 2] as f64).sum::<f64>() / 1.0e6;
        let var: f64 = (0..h).map(|r| (r as f64 - mean).powi(2) * out[r * 2] as f64).sum::<f64>() / 1.0e6;
        assert!((var.sqrt() - 6.0).abs() < 0.6, "std {}", var.sqrt());
    }

    #[test]
    fn blur_leaves_small_sigma_and_bad_input_alone() {
        let data = vec![1.0f32, 2.0, 3.0, 4.0];
        assert_eq!(blur_rows(&data, 1, 2, 0.2), data);
        assert_eq!(blur_rows(&data, 0, 2, 5.0), data);
        assert_eq!(blur_rows(&data, 1, 3, 5.0), data, "a short buffer is returned as given");
        assert!(blur_rows(&[0.0; 8], 1, 4, 3.0).iter().all(|v| *v == 0.0), "empty stays exactly empty");
    }
    #[test]
    fn merge_by_distance_buckets_far_levels_and_keeps_near_ones() {
        // Asks from 100.01 out: the near ones stay single, far ones share buckets reported at their farthest member.
        let lo: Vec<f64> = (1..=2000).map(|i| 100.0 + i as f64 * 0.01).collect();
        let usd = vec![1.0; lo.len()];
        let out = merge_by_distance(&lo, &usd, 100.0, 0.02, false);
        let m = out.len() / 2;
        assert!(m < lo.len() && m > 100);
        assert_eq!(out[0], 100.01);
        assert_eq!(out[m..].iter().sum::<f64>(), 2000.0, "no USD lost inside the band");
        // Past half the mid nothing is kept.
        let far = merge_by_distance(&[100.5, 151.0], &[1.0, 1.0], 100.0, 0.02, false);
        assert_eq!(far, vec![100.5, 1.0]);
        // Nothing to merge, or no step: the side as it came, packed.
        assert_eq!(merge_by_distance(&[1.0, 2.0], &[3.0, 4.0], 0.0, 0.02, true), vec![1.0, 2.0, 3.0, 4.0]);
    }
}
