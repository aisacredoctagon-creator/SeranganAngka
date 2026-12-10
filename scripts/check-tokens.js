#!/usr/bin/env node
/*
 * Light token lint for css/*.css (no dependencies).  Run:  npm run lint:tokens
 *
 * Fails (exit 1) on:
 *   - a raw z-index (use var(--z-*); 0 is allowed)
 *   - a raw font size under 12px (floor: --fs-xs)
 *   - a raw hex colour outside :root (add a token in :root instead)
 *   - a width breakpoint one pixel off its pair (e.g. 860 next to 859)
 * Spacing that is not on the scale (6 / 10 / 14 / 20px) is NOT an error: it is only counted, for information.
 */
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'css');
const problems = [];
const widths = [];                     // every min/max-width breakpoint with where it was found
let offScale = 0;

for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.css'))) {
  const text = fs.readFileSync(path.join(dir, file), 'utf8');
  const rootStart = text.indexOf(':root {');
  const rootEnd = rootStart >= 0 ? text.indexOf('\n}\n', rootStart) + 3 : -1;
  let offset = 0;
  text.split('\n').forEach((line, i) => {
    const start = offset;
    offset += line.length + 1;
    const inRoot = rootStart >= 0 && start >= rootStart && start < rootEnd;
    const code = line.replace(/\/\*.*?\*\//g, '');
    const where = `${file}:${i + 1}`;

    if (/z-index:\s*[1-9]\d*/.test(code)) problems.push(`${where}  raw z-index, use var(--z-*)`);
    const small = code.match(/font(?:-size)?:\s*(?:\d+\s+)?(\d+(?:\.\d+)?)px/);
    if (small && Number(small[1]) < 12) problems.push(`${where}  font size ${small[1]}px is under the 12px floor`);
    if (!inRoot && /#[0-9a-fA-F]{3,8}\b/.test(code)) problems.push(`${where}  raw hex colour outside :root, add a token`);

    for (const m of code.matchAll(/\((max|min)-width:\s*(\d+)px\)/g)) if (/@media/.test(code)) widths.push({ where, kind: m[1], px: Number(m[2]) });
    for (const m of code.matchAll(/(?:^|[\s{;])(?:gap|row-gap|column-gap|padding[a-z-]*|margin[a-z-]*):\s*([^;{}]*)/g)) {
      if (!/[()]/.test(m[1]) && /(^|\s)(6|10|14|20)px(\s|$)/.test(m[1])) offScale++;
    }
  });
}

// a "max N" next to a "min N" or "min N+2" is a mistake: the pair is max N / min N+1
for (const a of widths) {
  for (const b of widths) {
    if (a.kind === 'max' && b.kind === 'min' && (b.px === a.px || b.px === a.px + 2)) problems.push(`${b.where}  min-width ${b.px}px does not pair with max-width ${a.px}px (${a.where}): use ${a.px + 1}px`);
    if (a.kind === 'max' && b.kind === 'max' && b.px === a.px + 1) problems.push(`${b.where}  max-width ${b.px}px is one pixel off max-width ${a.px}px (${a.where})`);
  }
}

if (problems.length) {
  console.error(`check-tokens: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`check-tokens: ok (${offScale} spacing values off the 4/8/12/16/24/32 scale, left as they are)`);
