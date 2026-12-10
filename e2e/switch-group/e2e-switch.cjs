// Loads the real content scripts into headless Chromium (page world, stub `browser`) and drives right-button drags with Alt taps
const { chromium } = require('C:/Users/limex/AppData/Local/ms-playwright-go/1.50.1/package');
const fs = require('fs');

const SRC   = 'V:/SnapLinksPlus/src/';
const FILES = ['StoragePrefs.js', 'CSP.js', 'globals.js', 'content-scripts/Utility.js', 'content-scripts/SelectionRect.js', 'content-scripts/ElementIndexer.js',
	'content-scripts/SvgOverlay.js', 'content-scripts/CategorizedCollection.js', 'content-scripts/ActionMgr.js', 'content-scripts/EventHandler.js'];
const STUB  = `(() => {
	window.__sent = [];
	const area = () => { let data = {}; return { get: async (k) => k === undefined ? { ...data } : (k in data ? { [k]: data[k] } : {}),
		set: async (i) => { Object.assign(data, i); }, remove: async (k) => { delete data[k]; } }; };
	window.browser = { storage: { local: area(), sync: area(), session: area(), onChanged: { addListener() {} } },
		runtime: { sendMessage: async (m) => { window.__sent.push(m); return undefined; }, onMessage: { addListener() {} } } };
	window.addEventListener('keyup', e => { if(e.key == 'Alt') window.__altUpPrevented = e.defaultPrevented; });
})();`;

const label = (page) => page.evaluate(() => document.querySelector('.SL_SelectionLabel')?.textContent);
const urls  = (page) => page.evaluate(() => window.__sent.filter(m => m.tUrls).map(m => m.tUrls));

async function inject(page) {
	await page.addScriptTag({ content: STUB });
	for(const f of FILES)
		await page.addScriptTag({ content: fs.readFileSync(SRC + f, 'utf8') });
	await page.waitForFunction(() => typeof SnapLinks !== 'undefined' && SnapLinks);
}

/** Right-button drag from..to, tapping Alt `taps` times while the lasso shows; returns the labels seen. end: 'release' | 'escape' */
async function drag(page, from, to, taps, end = 'release') {
	const seen = [];
	await page.mouse.move(...from);
	await page.mouse.down({ button: 'right' });
	await page.mouse.move(to[0], to[1], { steps: 12 });
	await page.waitForTimeout(120);
	seen.push(await label(page));
	for(let i = 0; i < taps; i++) {
		await page.keyboard.down('Alt');
		await page.keyboard.up('Alt');
		await page.waitForTimeout(60);
		seen.push(await label(page));
	}
	if(end == 'escape')
		await page.keyboard.press('Escape');
	await page.mouse.up({ button: 'right' });
	await page.waitForTimeout(80);
	return seen;
}

const boxOf = (page, css) => page.evaluate((css) => {
	const r = document.querySelector(css).getBoundingClientRect();
	return [[Math.round(r.left - 6), Math.round(r.top - 4)], [Math.round(r.right + 6), Math.round(r.bottom + 4)]];
}, css);

(async () => {
	const browser = await chromium.launch({ headless: true,
		executablePath: 'C:/Users/limex/AppData/Local/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe' });
	try {
		const ctx  = await browser.newContext({ viewport: { width: 1400, height: 1400 }, bypassCSP: true });
		const page = await ctx.newPage();
		page.on('pageerror', e => console.log('PAGE ERROR', e.message));

		// --- The fixture page
		await page.goto('file:///V:/SnapLinksPlus/test/switch_groups.html');
		await inject(page);

		let [a, b] = await boxOf(page, '#issues');
		console.log('fixture 1, all rows, 1 tap:', await drag(page, a, b, 1), await urls(page));
		await page.evaluate(() => window.__sent.length = 0);
		console.log('fixture 1, left half, 2 taps:', await drag(page, a, [a[0] + 300, b[1]], 2), await urls(page));
		console.log('  Alt keyup defaultPrevented during drag:', await page.evaluate(() => window.__altUpPrevented));
		await page.evaluate(() => window.__sent.length = 0);

		[a, b] = await boxOf(page, '.mixed');
		console.log('fixture 2, headings, 1 tap:', await drag(page, a, b, 1), await urls(page));
		await page.evaluate(() => window.__sent.length = 0);

		[a, b] = await boxOf(page, '.form');
		console.log('fixture 3, grid, 3 taps:', await drag(page, a, b, 3), await urls(page),
			await page.waitForTimeout(400).then(() => page.evaluate(() => document.getElementById('clicked').textContent)));

		// Holding Alt (not a tap) shows every size, as before
		[a, b] = await boxOf(page, '#issues');
		await page.mouse.move(...a);
		await page.mouse.down({ button: 'right' });
		await page.mouse.move(b[0], b[1], { steps: 8 });
		await page.waitForTimeout(100);
		await page.keyboard.down('Alt');
		await page.waitForTimeout(700);
		await page.mouse.move(b[0] + 3, b[1] + 3, { steps: 3 });
		await page.waitForTimeout(100);
		const held = await label(page);
		await page.keyboard.up('Alt');
		await page.waitForTimeout(60);
		console.log('fixture 1, Alt held 700ms:', held, '-> after release:', await label(page));
		await page.keyboard.press('Escape');
		await page.mouse.up({ button: 'right' });

		// --- GitHub's pull request list (public)
		await page.goto('https://github.com/cpriest/SnapLinksPlus/pulls?q=is%3Apr', { waitUntil: 'networkidle', timeout: 60000 });
		await inject(page);
		await page.evaluate(() => window.__sent.length = 0);
		console.log('github PRs, 1 tap:', await drag(page, [110, 330], [700, 900], 1), await urls(page));
		console.log('github PRs, 4 taps then Escape:', await drag(page, [110, 330], [700, 900], 4, 'escape'));
	} finally {
		await browser.close();
	}
})().catch(e => { console.error(e); process.exit(1); });
