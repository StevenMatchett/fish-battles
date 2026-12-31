// Words to phonemes with espeak (npm package phonemizer).   node phones.mjs <package dir> in.json out.json
import fs from 'node:fs';
const { phonemize } = await import(`${process.argv[2]}/dist/phonemizer.js`);
const texts = JSON.parse(fs.readFileSync(process.argv[3])), out = {};
for (const k in texts) {
  let s = '';
  for (const p of texts[k].split(/([.,;:!?]+)/)) {
    if (/^[.,;:!?]+$/.test(p)) s += p.replace(/\.{2,}/, '');
    else if (p.trim()) s += (p[0] === ' ' && s ? ' ' : '') + (await phonemize(p.trim(), 'en-gb')).join(' ');
  }
  out[k] = s;
}
fs.writeFileSync(process.argv[4], JSON.stringify(out));
