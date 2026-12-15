// 中文注释：无头验证——首屏/太阳/地球/银河全景/银心近景/自由视角UI/移动端 + 读数检查
import { chromium } from '../video-projects/roblox-dog-pov/node_modules/playwright-core/index.mjs';
import fs from 'fs'; import http from 'http'; import path from 'path';
fs.mkdirSync('verify-out', { recursive: true });
const root = path.resolve('dist');
const MIME = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.jpg':'image/jpeg', '.png':'image/png' };
const server = http.createServer((req, res) => {
  const f = root + decodeURIComponent(req.url.split('?')[0]);
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); res.end(); }
    else { res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(d); } });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/test.html`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const errors = [];
async function shot(name, url, vp = { width: 1440, height: 900 }, wait = 6000, act = null) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: vp.width < 800, isMobile: vp.width < 800 });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(name + ': ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('ERR_TUNNEL')) errors.push(name + ': ' + m.text()); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(wait);
  if (act) await act(page);
  const tel = await page.evaluate(() => document.getElementById('tel-time')?.textContent);
  console.log('shot', name, 'SIM TIME =', tel);
  await page.screenshot({ path: `verify-out/${name}.png`, timeout: 120000 });
  await ctx.close();
}
await shot('01-first', base, {width:1440,height:900}, 5000);
await shot('02-sun', base + '#view=sun');
await shot('03-earth', base + '?body=earth');
await shot('04-galaxy', base + '?mode=galaxy', { width: 1440, height: 900 }, 9000);
await shot('05-galaxy-mobile', base + '?mode=galaxy', { width: 390, height: 844 }, 9000);
await shot('06-mobile', base, { width: 390, height: 844 });
// 银心近景：切银河后把相机移到人马座 A* 附近
await shot('07-bh-closeup', base + '?mode=galaxy', { width: 1440, height: 900 }, 8000, async page => {
  await page.evaluate(() => window.__sim.goto(9, 5.5, 15, [0,0,0]));
  await page.waitForTimeout(3500);
});
// 自由视角 UI（移动端银河模式）：点常驻按钮，应出现摇杆+升降按钮
await shot('08-fly-mobile', base + '?mode=galaxy', { width: 390, height: 844 }, 8000, async page => {
  await page.tap('#fly-fab');
  await page.waitForTimeout(2500);
  const st = await page.evaluate(() => ({
    joy: document.getElementById('joy').classList.contains('on'),
    lift: document.getElementById('fly-lift').classList.contains('on'),
    hint: document.getElementById('fly-hint').textContent,
  }));
  console.log('fly UI state:', JSON.stringify(st));
});
// 桌面自由视角：键盘 W 前进后相机应移动
await shot('09-fly-desktop', base, { width: 1440, height: 900 }, 5000, async page => {
  const before = await page.evaluate(() => window.__sim.camera.position.toArray());
  await page.keyboard.press('KeyV');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => window.__sim.camera.position.toArray());
  console.log('fly move:', before.map(v=>v.toFixed(1)).join(','), '->', after.map(v=>v.toFixed(1)).join(','));
});
// 太阳近景飞掠：贴近光球看日冕/日珥/太阳风
await shot('10-sun-close', base, { width: 1440, height: 900 }, 5000, async page => {
  await page.evaluate(() => window.__sim.goto(0, 26, 92, [0,0,0]));
  await page.waitForTimeout(3500);
});
// 地球旁对比：地球近景中太阳辉光与明暗界线
await shot('11-earth-sun', base + '?body=earth', { width: 1440, height: 900 }, 7000);
// 木星/土星体量对比
await shot('12-jupiter', base + '?body=jupiter', { width: 1440, height: 900 }, 7000);
await shot('13-saturn', base + '#view=saturn', { width: 1440, height: 900 }, 7000);
console.log('ERRORS:', JSON.stringify(errors, null, 1));
await browser.close(); server.close();
