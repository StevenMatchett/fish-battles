// Bakes the menu's survey sheet from client/src/ui/survey.js. Needs the vite dev server:
//   node hedgerow/art/ui/bake.cjs http://localhost:5290 hedgerow/client/public/ui
const { chromium } = require('playwright');
const { writeFileSync } = require('node:fs');
const [,, url, out] = process.argv;
const SHEETS = { town: 'saint-merle', weir: 'haut-merle' }; // map id -> file
(async () => {
  const b = await chromium.launch();
  for (const [map, file] of Object.entries(SHEETS)) {
  const p = await b.newPage();
  await p.addInitScript((id) => { globalThis.HEDGEROW_MAP = id; }, map);
  await p.goto(`${url}/hedgerow/ui/fonts/OFL-league-gothic.txt`);
  const data = await p.evaluate(async () => {
    for (const [n, w] of [['courier-prime-latin-700-normal', '700']]) document.fonts?.add(await new FontFace('Courier Prime', `url(/hedgerow/ui/fonts/${n}.woff2)`, { weight: w }).load());
    const { drawSurvey, PAPER } = await import('/hedgerow/src/ui/survey.js');
    return drawSurvey(16, PAPER, { ground: false, labels: true }).toDataURL('image/webp', 0.72);
  });
  writeFileSync(`${out}/${file}.webp`, Buffer.from(data.split(',')[1], 'base64'));
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
