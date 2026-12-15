// 中文注释：无头验证脚本——截图首屏/太阳/地球/银河/移动端并收集 console 错误；输出到 verify-out/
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
async function shot(name, url, vp = { width: 1440, height: 900 }, wait = 6000) {
  const page = await browser.newPage({ viewport: vp });
  page.on('pageerror', e => errors.push(name + ': ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(name + ': ' + m.text()); });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `verify-out/${name}.png`, timeout: 120000 });
  console.log('shot', name);
  await page.close();
}
await shot('01-first', base, {width:1440,height:900}, 5000);
await shot('02-sun', base + '#view=sun');
await shot('03-earth', base + '?body=earth');
await shot('04-galaxy', base + '?mode=galaxy', { width: 1440, height: 900 }, 8000);
await shot('05-galaxy-mobile', base + '?mode=galaxy', { width: 390, height: 844 }, 8000);
await shot('06-mobile', base, { width: 390, height: 844 });
console.log('ERRORS:', JSON.stringify(errors, null, 1));
await browser.close(); server.close();
