// Usage: node render.mjs video <out.mp4> [workers]   |   node render.mjs stills <outdir> t1,t2,...
import puppeteer from 'puppeteer-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const [mode, out, arg] = process.argv.slice(2);
const FPS = 30;
const url = 'file://' + path.resolve(path.dirname(new URL(import.meta.url).pathname), 'index.html') + '?render';
const browsers = [];
async function newPage() {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 600000,
    args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none'] });
  browsers.push(b);
  const p = (await b.pages())[0] || await b.newPage();
  await p.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
  p.on('console', m => m.type() === 'error' && console.error('[page]', m.text()));
  await p.goto(url, { waitUntil: 'load' });
  await p.evaluate(() => document.fonts.ready);
  return p;
}
if (mode === 'stills') {
  fs.mkdirSync(out, { recursive: true });
  const p = await newPage();
  for (const t of arg.split(',').map(Number)) {
    await p.evaluate(t => render(t), t);
    await p.screenshot({ path: path.join(out, `t${String(t).padStart(5, '0')}.png`) });
  }
} else {
  const W = Number(arg || 4);
  const dur = await (await newPage()).evaluate(() => DURATION);
  const N = Math.round(dur * FPS);
  const dir = fs.mkdtempSync(path.join(process.env.FRAMES_DIR || os.tmpdir(), 'frames-'));
  const per = Math.ceil(N / W); let done = 0;
  await Promise.all([...Array(W)].map(async (_, w) => {
    const p = await newPage();
    for (let i = w * per; i < Math.min(N, (w + 1) * per); i++) {
      await p.evaluate(t => render(t), i / FPS);
      await p.screenshot({ path: path.join(dir, `f${String(i).padStart(5, '0')}.png`), optimizeForSpeed: true });
      if (++done % 150 === 0) console.log(`${done}/${N}`);
    }
  }));
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-framerate', String(FPS), '-i', path.join(dir, 'f%05d.png'),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
  fs.rmSync(dir, { recursive: true });
  console.log('OK', out);
}
await Promise.all(browsers.map(b => b.close()));
