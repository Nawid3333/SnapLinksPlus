// Runs in WSL: build/chrome loaded as an extension in Chrome for Testing (headless, no audio device), drags with Alt taps on the test page
const { chromium } = require('/mnt/c/Users/limex/AppData/Local/ms-playwright-go/1.50.1/package');
const fs   = require('fs');
const path = require('path');
const http = require('http');

const ROOT   = '/tmp/sl-switch',
	  EXT    = ROOT + '/ext',
	  TEST   = ROOT + '/test',
	  CHROME = process.env.HOME + '/snaplinks-e2e-browsers/chrome-dl/chrome-linux64/chrome';

(async () => {
	fs.rmSync(ROOT, { recursive: true, force: true });
	fs.cpSync('/mnt/v/SnapLinksPlus/build/chrome', EXT, { recursive: true });
	fs.cpSync('/mnt/v/SnapLinksPlus/test', TEST, { recursive: true });
	fs.mkdirSync(ROOT + '/runtime', { recursive: true, mode: 0o700 });
	fs.writeFileSync(ROOT + '/asound.conf', 'pcm.!default { type null }\n');

	const server = http.createServer((req, res) => {
		const file = path.join(TEST, decodeURIComponent(new URL(req.url, 'http://x').pathname));
		if(!file.startsWith(TEST) || !fs.existsSync(file) || fs.statSync(file).isDirectory())
			return res.writeHead(404).end();
		res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
		fs.createReadStream(file).pipe(res);
	});
	await new Promise(r => server.listen(0, '127.0.0.1', r));
	fs.writeFileSync(TEST + '/many.html', '<!DOCTYPE html><meta charset=utf-8><style>body{column-count:8;font-size:12px}a{display:block}.t{font-size:16px}</style>' + Array.from({ length: 5000 }, (_, i) => `<a class="${i % 2 ? 'm' : 't'}" href="https://example.com/page/${i}?q=${i}">Link number ${i}</a>`).join(''));
	const base = `http://127.0.0.1:${server.address().port}/`;

	const ctx = await chromium.launchPersistentContext(ROOT + '/profile', {
		executablePath: CHROME, headless: true, viewport: { width: 1280, height: 1300 },
		ignoreDefaultArgs: ['--disable-extensions'],
		args: [`--load-extension=${EXT}`, `--disable-extensions-except=${EXT}`, '--mute-audio', '--disable-features=NativeNotifications,SystemNotifications'],
		env: { ...process.env, PULSE_SERVER: 'unix:/nonexistent/snaplinks-e2e-no-audio', XDG_RUNTIME_DIR: ROOT + '/runtime', ALSA_CONFIG_PATH: ROOT + '/asound.conf' },
	});
	try {
		const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 20000 });
		const id     = new URL(worker.url()).host;
		console.log('extension', id, 'chrome', ctx.browser()?.version() ?? '(persistent)');

		const page  = await ctx.newPage();
		const label = () => page.evaluate(() => document.querySelector('.SL_SelectionLabel')?.textContent);
		const box   = (css) => page.evaluate((css) => { const r = document.querySelector(css).getBoundingClientRect(); return [r.left - 6, r.top - 4, r.right + 6, r.bottom + 4]; }, css);
		const tap   = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(80); };
		async function lasso(l, t, r, b) {
			await page.bringToFront();
			await page.mouse.move(l, t);
			await page.mouse.down({ button: 'right' });
			await page.mouse.move(r, b, { steps: 10 });
			await page.waitForTimeout(150);
		}

		await page.goto(base + 'switch_groups.html');
		await page.waitForTimeout(800);

		let [l, t, r, b] = await box('#issues');
		await lasso(l, t, r, b);
		const s1 = [await label()];
		await page.screenshot({ path: 'chrome-final.png', clip: { x: 0, y: t - 10, width: 940, height: b - t + 30 } }); s1.push(await page.evaluate(() => ['ActOn', 'NextOn'].map(c => c + ' ' + [...document.querySelectorAll('rect.' + c)].filter(r => r.style.display != 'none').length).join(', ')));
		await tap('x'); s1.push(await label()); await tap('x'); await tap('z'); await tap('x'); s1.push(await label());
		const before = ctx.pages().length;
		await page.mouse.up({ button: 'right' });
		await page.waitForTimeout(2500);
		console.log('1 rows:', JSON.stringify(s1), 'opened', ctx.pages().length - before);
		for(const p of ctx.pages().slice(before)) await p.close();

		[l, t, , b] = await box('.form');
		const right = await page.evaluate(() => Math.max(...Array.from(document.querySelectorAll('.form button'), el => el.getBoundingClientRect().right)));
		await lasso(l, t, right + 12, b);
		const s3 = [await label()];
		for(const k of ['z', 'x', 'x', 'z', 'x']) { await tap(k); s3.push(k + ': ' + await label()); }
		await page.keyboard.press('Escape'); await page.mouse.up({ button: 'right' });
		console.log('2 grid:', JSON.stringify(s3));

		const opts = await ctx.newPage();
		await opts.goto(`chrome-extension://${id}/src/html/options.html`);
		await opts.waitForTimeout(600);
		await opts.evaluate(() => document.getElementById('UI_AdvancedOptions_Section').open = true);
		const shown = () => opts.evaluate(() => ['SwitchGroupKey', 'AddGroupKey'].map(id => document.getElementById(id).textContent).join(' ') + (document.getElementById('SameKeyNote').hidden ? '' : ' (same)'));
		const o = [await shown()], press = async (k) => { await opts.keyboard.press(k, { delay: 40 }); await opts.waitForTimeout(80); o.push(k + ': ' + await shown()); };
		await opts.click('#SwitchGroupKey'); o.push('click: ' + await shown());
		await press('Space'); await press('Enter'); await press('q'); await press('Space'); await press('Escape');
		await opts.click('#AddGroupKey'); await press('Q'); await press('Backspace'); await press('Enter'); await press('z');
		await opts.waitForTimeout(500); await opts.reload(); await opts.waitForTimeout(600); o.push('reloaded: ' + await shown());
		console.log('3 options:', JSON.stringify(o));

	} finally {
		await ctx.close();
		server.close();
		fs.rmSync(ROOT, { recursive: true, force: true });
	}
})().catch(e => { console.error(e); process.exit(1); });
