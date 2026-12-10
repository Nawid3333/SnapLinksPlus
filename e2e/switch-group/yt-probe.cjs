// Which elements make YouTube's "Links 1640" group: 14 links to one page
const { chromium } = require('C:/Users/limex/AppData/Local/ms-playwright-go/1.50.1/package');
const fs = require('fs');
const SRC = 'V:/SnapLinksPlus/src/';
const FILES = ['StoragePrefs.js', 'CSP.js', 'globals.js', 'content-scripts/Utility.js', 'content-scripts/SelectionRect.js', 'content-scripts/ElementIndexer.js',
	'content-scripts/SvgOverlay.js', 'content-scripts/CategorizedCollection.js', 'content-scripts/ActionMgr.js', 'content-scripts/EventHandler.js'];
const STUB = fs.readFileSync(__dirname + '/audit-sites.cjs', 'utf8').match(/const STUB  = `([\s\S]*?)`;/)[1];
(async () => {
	const browser = await chromium.launch({ headless: true,
		executablePath: 'C:/Users/limex/AppData/Local/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe' });
	try {
		const ctx = await browser.newContext({ viewport: { width: 1400, height: 1100 }, bypassCSP: true, locale: 'en-US' });
		await ctx.addCookies([{ name: 'SOCS', value: 'CAI', domain: '.youtube.com', path: '/' }]);
		const page = await ctx.newPage();
		await page.goto('https://www.youtube.com/results?search_query=firefox+extension', { waitUntil: 'domcontentloaded', timeout: 45000 });
		await page.waitForTimeout(9000);
		await page.addScriptTag({ content: STUB });
		for(const f of FILES) await page.addScriptTag({ content: fs.readFileSync(SRC + f, 'utf8') });
		await page.waitForFunction(() => typeof SnapLinks !== 'undefined' && SnapLinks, null, { timeout: 15000 });
		console.log(await page.evaluate(() => {
			ElemDocRects = new RectMapper(); LastModifierKeys = ALT;
			const sel = 'A[href]:not([href=""]), INPUT[type="button"], INPUT[type="submit"], INPUT[type="reset"], INPUT[type="checkbox"], INPUT[type="radio"], ' +
				'BUTTON, *[aria-checked], *[role="checkbox"], *[role="button"], *[role="link"], *[role="radio"]';
			const visible = Array.from(document.querySelectorAll(sel)).filter(el => { const r = el.getBoundingClientRect();
				if(r.width <= 0 || r.height <= 0 || r.bottom < 0 || r.top > innerHeight) return false;
				const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return hit && (hit === el || el.contains(hit)); });
			const out = [];
			for(const key of ['Links']) {
				const c = new CategorizedCollection(visible, { Key: key, Type: CT_LINKS }), shown = new Set(c.ActOn);
				out.push(key + ':');
				for(const el of c.Links.filter(el => el.getBoundingClientRect().left > 250)) { const r = el.getBoundingClientRect();
					out.push(`  ${shown.has(el) ? 'BOX' : '   '} <${el.tagName.toLowerCase()} role=${el.getAttribute('role')} href=${el.getAttribute('href')?.slice(0, 40)}> ` +
						`"${(el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40)}" ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`); }
			}
			return out.join('\n');
		}));
	} finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
