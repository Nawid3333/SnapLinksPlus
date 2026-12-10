// Screenshots for the PR's GIFs: the real content scripts in headless Chromium, a caption bar, one PNG per step plus ffmpeg concat lists
const { chromium } = require('C:/Users/limex/AppData/Local/ms-playwright-go/1.50.1/package');
const fs   = require('fs');
const path = require('path');

const SRC   = 'V:/SnapLinksPlus/src/';
const OUT   = 'C:/WINDOWS/TEMP/claude/s/705653788171/scratchpad/frames/';
const FILES = ['StoragePrefs.js', 'CSP.js', 'globals.js', 'content-scripts/Utility.js', 'content-scripts/SelectionRect.js', 'content-scripts/ElementIndexer.js',
	'content-scripts/SvgOverlay.js', 'content-scripts/CategorizedCollection.js', 'content-scripts/ActionMgr.js', 'content-scripts/EventHandler.js'];
const STUB  = `(() => {
	window.__sent = [];
	const area = () => { let data = {}; return { get: async (k) => k === undefined ? { ...data } : (k in data ? { [k]: data[k] } : {}),
		set: async (i) => { Object.assign(data, i); }, remove: async (k) => { delete data[k]; } }; };
	window.browser = { storage: { local: area(), sync: area(), session: area(), onChanged: { addListener() {} } },
		runtime: { sendMessage: async (m) => { window.__sent.push(m); return undefined; }, onMessage: { addListener() {} } } };
})();`;

async function inject(page) {
	await page.addScriptTag({ content: STUB });
	for(const f of FILES)
		await page.addScriptTag({ content: fs.readFileSync(SRC + f, 'utf8') });
	await page.waitForFunction(() => typeof SnapLinks !== 'undefined' && SnapLinks);
}

/** A caption bar over the top of the clip, built with textContent (no innerHTML: Trusted Types on some pages) */
const caption = (page, clip, text, key) => page.evaluate(([clip, text, key]) => {
	let bar = document.getElementById('__caption');
	if(!bar) {
		bar = document.createElement('div');
		bar.id = '__caption';
		bar.style.cssText = `position:fixed; z-index:2147483647; left:${clip.x}px; top:${clip.y}px; width:${clip.width}px; box-sizing:border-box; ` +
			'padding:8px 14px; background:#1f2328; color:#fff; font:600 15px/22px system-ui, "Segoe UI", sans-serif; display:flex; gap:10px; align-items:center;';
		document.documentElement.appendChild(bar);
	}
	bar.textContent = '';
	if(key) {
		let k = document.createElement('span');
		k.textContent = key;
		k.style.cssText = 'display:inline-block; padding:0 8px; border:1px solid #fff; border-bottom-width:3px; border-radius:5px; font:700 13px/20px system-ui, sans-serif; background:#444;';
		bar.appendChild(k);
	}
	bar.appendChild(document.createTextNode(text));
}, [clip, text, key]);

class Recorder {
	constructor(page, name, clip) {
		Object.assign(this, { page, name, clip, list: [], n: 0 });
		fs.mkdirSync(OUT + name, { recursive: true });
	}
	async shot(seconds) {
		const file = path.join(OUT, this.name, `f${String(this.n++).padStart(3, '0')}.png`);
		await this.page.screenshot({ path: file, clip: this.clip });
		this.list.push(`file '${file.replace(/\\/g, '/')}'`, `duration ${seconds}`);
	}
	done() {
		this.list.push(this.list[this.list.length - 2]);	// the concat demuxer needs the last file twice for its duration to count
		fs.writeFileSync(OUT + this.name + '.txt', this.list.join('\n') + '\n');
	}
}

const label = (page) => page.evaluate(() => document.querySelector('.SL_SelectionLabel')?.textContent);

async function drawLasso(rec, from, to, steps = 7) {
	const page = rec.page;
	await page.mouse.move(...from);
	await page.mouse.down({ button: 'right' });
	for(let i = 1; i <= steps; i++) {
		await page.mouse.move(from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps);
		await page.waitForTimeout(70);
		await rec.shot(0.12);
	}
}

async function tapAlt(page) {
	await page.keyboard.down('Alt');
	await page.keyboard.up('Alt');
	await page.waitForTimeout(80);
}

(async () => {
	const browser = await chromium.launch({ headless: true,
		executablePath: 'C:/Users/limex/AppData/Local/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe' });
	try {
		const page = await browser.newPage({ viewport: { width: 1400, height: 1400 }, bypassCSP: true, deviceScaleFactor: 1 });

		// --- GitHub's pull request list
		await page.goto('https://github.com/cpriest/SnapLinksPlus/pulls?q=is%3Apr', { waitUntil: 'networkidle', timeout: 60000 });
		await inject(page);
		let clip = { x: 90, y: 280, width: 700, height: 640 };
		let rec  = new Recorder(page, 'github', clip);

		await caption(page, clip, 'Right-drag over the list: Snap Links takes the links with the largest text, the titles');
		await rec.shot(1.2);
		await drawLasso(rec, [110, 330], [700, 900]);
		let titles = await label(page);
		await rec.shot(2.2);
		await caption(page, clip, 'Tap Alt: the next group, the smaller links: the authors, each in every row', 'Alt');
		await tapAlt(page);
		let authors = await label(page);
		await rec.shot(2.8);
		await caption(page, clip, 'Tap Alt again, and again: buttons in the lasso, then back to the titles', 'Alt');
		await tapAlt(page);
		await rec.shot(1.1);
		await tapAlt(page);
		await rec.shot(1.1);
		await tapAlt(page);
		await rec.shot(1.4);
		await caption(page, clip, 'Tap Alt: the authors again. Release: the action takes the group shown', 'Alt');
		await tapAlt(page);
		await rec.shot(2.0);
		await page.mouse.up({ button: 'right' });
		await page.waitForTimeout(100);
		const sent = await page.evaluate(() => window.__sent.filter(m => m.tUrls).map(m => m.tUrls.length));
		await caption(page, clip, `Released: ${sent[0]} author links open, one per author`);
		await rec.shot(2.6);
		rec.done();
		console.log('github:', titles, '->', authors, 'sent', JSON.stringify(sent));

		if(process.env.ONLY === 'github')
			return;

		// --- The test page: headings of two sizes, then links, buttons, checkboxes and radio buttons
		await page.goto('file:///V:/SnapLinksPlus/test/switch_groups.html');
		await inject(page);
		const r = await page.evaluate(() => {
			const box = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
			const h = document.querySelectorAll('h2.section');
			return { mixed: box(document.querySelector('.mixed')), form: box(document.querySelector('.form')), clicked: box(document.getElementById('clicked')),
				h2: box(h[1]), buttons: Math.max(...Array.from(document.querySelectorAll('.form button'), b => b.getBoundingClientRect().right)), right: Math.max(box(document.querySelector('.mixed')).right, box(document.querySelector('.form')).right) };
		});
		clip = { x: 10, y: Math.round(r.h2.top) - 46, width: 700, height: Math.round(r.clicked.bottom - r.h2.top) + 60 };
		rec  = new Recorder(page, 'testpage', clip);

		await caption(page, clip, 'Links in headings of two sizes: the larger ones first');
		await drawLasso(rec, [Math.round(r.mixed.left) + 2, Math.round(r.mixed.top) - 4], [Math.round(r.mixed.left) + 320, Math.round(r.mixed.bottom) + 4], 5);
		await rec.shot(1.8);
		await caption(page, clip, 'Tap Alt: the smaller headings', 'Alt');
		await tapAlt(page);
		await rec.shot(2.2);
		await page.keyboard.press('Escape');
		await page.mouse.up({ button: 'right' });
		await page.waitForTimeout(80);

		await caption(page, clip, 'Checkboxes, radio buttons, links and buttons: the most elements first, the checkboxes');
		await drawLasso(rec, [Math.round(r.form.left) - 4, Math.round(r.form.top) - 4], [Math.round(r.buttons) + 12, Math.round(r.form.bottom) + 4], 5);
		await rec.shot(2.0);
		const kinds = [];
		for(const text of ['Tap Alt: the radio buttons', 'Tap Alt: the links', 'Tap Alt: the buttons']) {
			await caption(page, clip, text, 'Alt');
			await tapAlt(page);
			kinds.push(await label(page));
			await rec.shot(1.7);
		}
		await page.mouse.up({ button: 'right' });
		await page.waitForTimeout(400);
		await caption(page, clip, 'Released on the buttons: each one is clicked once');
		await rec.shot(2.6);
		rec.done();
		console.log('testpage kinds:', JSON.stringify(kinds), await page.evaluate(() => document.getElementById('clicked').textContent));
	} finally {
		await browser.close();
	}
})().catch(e => { console.error(e); process.exit(1); });
