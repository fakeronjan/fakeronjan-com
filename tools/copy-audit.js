// Copy audit for locked pages: renders every view (unlocked), collects ALL user-facing text, including hover text
// (title attributes), alt text, and every visible line, and flags the "no period on a fragment" rule.
// Usage: node tools/copy-audit.js nielson-traitors <password> [base]
//   FAIL = a single-sentence string that ends in a period (fragments take no period; a full one-sentence line
//          should be checked by eye and allowlisted below if it is truly a sentence)
//   REVIEW = multi-sentence strings: every part must be a full sentence (a subject and a verb), else rewrite
// Run before every deploy of copy. Exit code 1 on any FAIL.
const { chromium } = require(process.env.HOME + '/.npm/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const page = process.argv[2] || 'nielson-traitors', pw = process.argv[3], base = process.argv[4] || 'http://127.0.0.1:8791';
const ALLOW = [   // reviewed by eye: full sentences (subject + verb), so they keep their period
  /^A player breaking their own pattern is worth a closer look\.$/, /^At the size of our recent games, the sims put the Faithful close to even\.$/,
  /^Banishments find more Traitors when people act on their morning facts\.$/, /^Every number here comes from 96,000 simulated games/,
  /^Losing a Seer hurts less, because next round brings a new one\.$/, /(^|· )Game 12, round 2: Mike voted for Ronjan/, /(^|· )Her own vote was in 3 of her banishments/];
const VIEWS = { 'nielson-traitors': ['#all', '#voting', '#rules', ...Array.from({ length: 13 }, (_, i) => '#games/' + (i + 1)),
  ...['dana', 'harry', 'karl', 'keerit', 'kris', 'lisa', 'lisette', 'melinda', 'mike', 'pete', 'rebecca', 'ronjan', 'taylor'].map(p => '#players/' + p)] };
(async () => {
  const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing' });
  const ctx = await b.newContext();
  await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch {} }, ['nielson_traitors_pw', pw]);
  const p = await ctx.newPage(), seen = new Set();
  for (const v of VIEWS[page] || ['']) {
    await p.goto(`${base}/${page}/${v}`); await p.waitForTimeout(700);
    // open every Desk badge so its reason line renders too
    const strings = await p.evaluate(() => {
      const out = [];
      document.querySelectorAll('[title]').forEach(e => out.push(e.getAttribute('title')));
      document.querySelectorAll('img[alt]').forEach(e => e.alt && out.push(e.alt));
      document.querySelectorAll('.nt p, .nt span, .nt h2, .nt h3, .nt h4, .nt td, .nt th, .nt button, .nt a, .nt small, .nt-deskline span')
        .forEach(e => { if (!e.children.length || e.matches('.nt-deskline span, .nt-lore-line')) out.push(e.innerText); });
      return out;
    });
    const nDesk = await p.$$eval('.nt-desk', x => x.length);   // re-query each time: a click re-renders the card
    for (let i = 0; i < nDesk; i++) { await p.locator('.nt-desk').nth(i).click(); await p.waitForTimeout(80);
      const t = await p.evaluate(() => document.querySelector('.nt-deskline span')?.innerText); if (t) strings.push(t);
      await p.locator('.nt-desk').nth(i).click(); await p.waitForTimeout(40); }
    strings.forEach(s => s && seen.add(s.replace(/\s+/g, ' ').trim()));
  }
  let fail = 0;
  for (const s of [...seen].sort()) {
    const parts = s.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/);
    if (parts.length === 1 && /\.$/.test(s) && !ALLOW.some(r => r.test(s))) { console.log('FAIL   ', s); fail++; }
    else if (parts.length > 1) console.log('REVIEW ', s);
  }
  console.log(`${seen.size} strings checked, ${fail} fragment-period failures`);
  await b.close(); process.exit(fail ? 1 : 0);
})();
