'use strict';

// Minimal line diff (LCS based) with a size cap and a prefix/suffix
// fallback for very large files. Zero dependencies.

function splitLines(text) {
  if (text === '' || text == null) return [];
  const lines = String(text).split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function diffLines(aText, bText) {
  const a = splitLines(aText);
  const b = splitLines(bText);
  // Trim common prefix/suffix first — keeps the DP small in practice.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let aEnd = a.length;
  let bEnd = b.length;
  while (aEnd > start && bEnd > start && a[aEnd - 1] === b[bEnd - 1]) {
    aEnd--;
    bEnd--;
  }
  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ type: ' ', text: a[i] });

  const aMid = a.slice(start, aEnd);
  const bMid = b.slice(start, bEnd);
  if (aMid.length * bMid.length > 400000) {
    // Too large for DP: report the whole middle as replaced.
    for (const t of aMid) ops.push({ type: '-', text: t });
    for (const t of bMid) ops.push({ type: '+', text: t });
  } else if (aMid.length || bMid.length) {
    const n = aMid.length;
    const m = bMid.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i][j] =
          aMid[i] === bMid[j]
            ? dp[i + 1][j + 1] + 1
            : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (aMid[i] === bMid[j]) {
        ops.push({ type: ' ', text: aMid[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: '-', text: aMid[i] });
        i++;
      } else {
        ops.push({ type: '+', text: bMid[j] });
        j++;
      }
    }
    while (i < n) ops.push({ type: '-', text: aMid[i++] });
    while (j < m) ops.push({ type: '+', text: bMid[j++] });
  }
  for (let i = aEnd; i < a.length; i++) ops.push({ type: ' ', text: a[i] });
  return ops;
}

function diffStats(ops) {
  let added = 0;
  let deleted = 0;
  for (const op of ops) {
    if (op.type === '+') added++;
    else if (op.type === '-') deleted++;
  }
  return { added, deleted };
}

function countChangedLines(aText, bText) {
  return diffStats(diffLines(aText, bText));
}

// Render unified-diff style hunks with `context` lines around changes.
function renderUnified(ops, context = 3) {
  const changedIdx = [];
  ops.forEach((op, i) => {
    if (op.type !== ' ') changedIdx.push(i);
  });
  if (!changedIdx.length) return '';
  const ranges = [];
  for (const idx of changedIdx) {
    const lo = Math.max(0, idx - context);
    const hi = Math.min(ops.length - 1, idx + context);
    if (ranges.length && lo <= ranges[ranges.length - 1][1] + 1) {
      ranges[ranges.length - 1][1] = hi;
    } else {
      ranges.push([lo, hi]);
    }
  }
  // Precompute old/new line numbers per op index.
  const oldNo = new Array(ops.length);
  const newNo = new Array(ops.length);
  let o = 1;
  let n = 1;
  ops.forEach((op, i) => {
    oldNo[i] = o;
    newNo[i] = n;
    if (op.type !== '+') o++;
    if (op.type !== '-') n++;
  });
  const out = [];
  for (const [lo, hi] of ranges) {
    let oldCount = 0;
    let newCount = 0;
    for (let i = lo; i <= hi; i++) {
      if (ops[i].type !== '+') oldCount++;
      if (ops[i].type !== '-') newCount++;
    }
    out.push(`@@ -${oldNo[lo]},${oldCount} +${newNo[lo]},${newCount} @@`);
    for (let i = lo; i <= hi; i++) out.push(ops[i].type + ops[i].text);
  }
  return out.join('\n');
}

module.exports = { splitLines, diffLines, diffStats, countChangedLines, renderUnified };
