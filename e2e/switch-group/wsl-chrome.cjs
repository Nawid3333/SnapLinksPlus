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
		const tap   = async () => { await page.keyboard.down('Alt'); await page.keyboard.up('Alt'); await page.waitForTimeout(80); };
		async function lasso(l, t, r, b) {
			await page.bringToFront();
			await page.mouse.move(l, t);
			await page.mouse.down({ button: 'right' });
			await page.mouse.move(r, b, { steps: 10 });
			await page.waitForTimeout(150);
		}

		await page.goto(base + 'switch_groups.html');
		await page.waitForTimeout(800);

		// 1. Titles, tap Alt: authors and comment counts; release opens them
		let [l, t, r, b] = await box('#issues');
		await lasso(l, t, r, b);
		const s1 = [await label()];
		await tap();
		s1.push(await label());
		s1.push((await page.evaluate(() => [...document.querySelectorAll('rect.ActOn')].filter(r => r.style.display != 'none').length)) + ' boxes');
		const before = ctx.pages().length;
		await page.mouse.up({ button: 'right' });
		await page.waitForTimeout(2500);
		const opened = ctx.pages().slice(before).map(p => p.url());
		console.log('1 issue rows:', JSON.stringify(s1), 'opened', opened.length, JSON.stringify(opened.map(u => u.replace('https://example.com', ''))));
		for(const p of ctx.pages().slice(before))
			await p.close();

		// 2. Alt held: every size, and its release after the mouse button
		[l, t, r, b] = await box('#issues');
		await lasso(l, t, r, b);
		await page.keyboard.down('Alt');
		await page.mouse.move(r + 3, b + 3, { steps: 2 });
		await page.waitForTimeout(700);
		const held = await label();
		await page.keyboard.press('Escape');
		await page.mouse.up({ button: 'right' });
		await page.keyboard.up('Alt');
		console.log('2 Alt held 0.7 s:', held);

		// 3. The grid: checkboxes, radio buttons, links, buttons; release on the buttons
		[l, t] = await box('.form');
		const right = await page.evaluate(() => Math.max(...Array.from(document.querySelectorAll('.form button'), el => el.getBoundingClientRect().right)));
		[, , , b] = await box('.form');
		await lasso(l, t, right + 12, b);
		const s3 = [await label()];
		for(let i = 0; i < 3; i++) {
			await tap();
			s3.push(await label());
		}
		await page.mouse.up({ button: 'right' });
		await page.waitForTimeout(600);
		console.log('3 grid:', JSON.stringify(s3), await page.evaluate(() => document.getElementById('clicked').textContent));

		// 4. The option's default on the options page
		const opts = await ctx.newPage();
		await opts.goto(`chrome-extension://${id}/src/html/options.html`);
		await opts.waitForTimeout(800);
		console.log('4 options: SwitchGroupKey =', JSON.stringify(await opts.evaluate(() => document.getElementById('SwitchGroupKey').value)),
			'label:', await opts.evaluate(() => document.getElementById('SwitchGroupKey').closest('label').querySelector('span').textContent));
	} finally {
		await ctx.close();
		server.close();
		fs.rmSync(ROOT, { recursive: true, force: true });
	}
})().catch(e => { console.error(e); process.exit(1); });
