// For real pages: the lasso's groups over the visible part of the page, and which links to an already-highlighted page get no box (and why)
const { chromium } = require('C:/Users/limex/AppData/Local/ms-playwright-go/1.50.1/package');
const fs = require('fs');

const SRC   = 'V:/SnapLinksPlus/src/';
const FILES = ['StoragePrefs.js', 'CSP.js', 'globals.js', 'content-scripts/Utility.js', 'content-scripts/SelectionRect.js', 'content-scripts/ElementIndexer.js',
	'content-scripts/SvgOverlay.js', 'content-scripts/CategorizedCollection.js', 'content-scripts/ActionMgr.js', 'content-scripts/EventHandler.js'];
const STUB  = `(() => {
	const area = () => { let data = {}; return { get: async (k) => k === undefined ? { ...data } : (k in data ? { [k]: data[k] } : {}),
		set: async (i) => { Object.assign(data, i); }, remove: async (k) => { delete data[k]; } }; };
	window.browser = { storage: { local: area(), sync: area(), session: area(), onChanged: { addListener() {} } },
		runtime: { sendMessage: async () => undefined, onMessage: { addListener() {} } } };
})();`;

const SITES = process.argv.slice(2).length ? process.argv.slice(2) : [
	'https://github.com/cpriest/SnapLinksPlus/pulls?q=is%3Apr',
	'https://github.com/cpriest/SnapLinksPlus/issues?q=is%3Aissue',
	'https://news.ycombinator.com/',
	'https://lobste.rs/',
	'https://stackoverflow.com/questions',
	'https://en.wikipedia.org/wiki/Web_browser',
	'https://html.duckduckgo.com/html/?q=firefox+extension',
	'https://old.reddit.com/r/firefox/',
];

(async () => {
	const browser = await chromium.launch({ headless: true,
		executablePath: 'C:/Users/limex/AppData/Local/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe' });
	try {
		const ctx = await browser.newContext({ viewport: { width: 1400, height: 1100 }, bypassCSP: true, locale: 'en-US' });
		await ctx.addCookies([{ name: 'SOCS', value: 'CAI', domain: '.youtube.com', path: '/' }]);
		for(const url of SITES) {
			const page = await ctx.newPage();
			try {
				await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
				await page.waitForTimeout(Number(process.env.WAIT || 2500));
				await page.addScriptTag({ content: STUB });
				for(const f of FILES)
					await page.addScriptTag({ content: fs.readFileSync(SRC + f, 'utf8') });
				await page.waitForFunction(() => typeof Prefs !== 'undefined' && Prefs && typeof SnapLinks !== 'undefined' && SnapLinks, null, { timeout: 15000 });
				const report = await page.evaluate(() => {
					ElemDocRects     = new RectMapper();
					LastModifierKeys = 0;
					const sel = 'A[href]:not([href=""]), INPUT[type="button"], INPUT[type="submit"], INPUT[type="reset"], INPUT[type="checkbox"], INPUT[type="radio"], ' +
						'BUTTON, *[aria-checked], *[role="checkbox"], *[role="button"], *[role="link"], *[role="radio"]';
					const visible = Array.from(document.querySelectorAll(sel)).filter(el => {
						const r = el.getBoundingClientRect();
						if(r.width <= 0 || r.height <= 0 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth)
							return false;
						const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
						return hit && (hit === el || el.contains(hit) || hit.tagName === 'LABEL');
					});
					const all  = new CategorizedCollection(visible);
					const text = (el) => (el.innerText ?? el.textContent).trim().replace(/\s+/g, ' ').slice(0, 40);
					const out  = [];
					for(const group of all.Groups.filter(g => g.Type == CT_LINKS)) {
						const c      = new CategorizedCollection(visible, { Key: group.Key, Type: group.Type });
						const shown  = new Set(c.ActOn);
						const pages  = UniqueLinks(c.Links).length;
						const hidden = c.Links.filter(el => !shown.has(el)).map(el => {
							const best = c.ActOn.find(s => LinkPageKey(s) === LinkPageKey(el));
							return `"${text(el)}" (box on "${best ? text(best) : '?'}")`;
						});
						const repeats = c.ActOn.length - pages;
						out.push(`  ${group.Key}: ${c.Links.length} links, ${pages} pages, ${c.ActOn.length} boxes` +
							(repeats ? ` (${repeats} more boxes on repeated links, eg: "${text(c.ActOn.find((el, i) => c.ActOn.findIndex(o => LinkPageKey(o) === LinkPageKey(el)) !== i))}")` : '') +
							(hidden.length ? `\n     no box: ${hidden.slice(0, 6).join(', ')}${hidden.length > 6 ? `, ... ${hidden.length} in all` : ''}` : ''));
					}
					return `${document.title.slice(0, 60)}\n` + out.join('\n');
				});
				console.log(`=== ${url}\n${report}`);
			} catch(e) {
				console.log(`=== ${url}\n  could not check: ${e.message.split('\n')[0]}`);
			} finally {
				await page.close();
			}
		}
	} finally {
		await browser.close();
	}
})().catch(e => { console.error(e); process.exit(1); });
