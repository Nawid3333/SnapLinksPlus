// A visible Firefox with a Snap Links build, for a person to search Google in (#526). Commands come as JSON files in
// <workDir>/ctl: {"cmd":"snapshot","name":"s1"}, {"cmd":"drag","name":"d1","from":[x,y],"to":[x,y]}, {"cmd":"scroll","y":0},
// {"cmd":"quit"}.  Results go to <workDir>/out/<name>/.  Ends by itself after maxMinutes.
// Usage: node watch-google.mjs <buildDir> <workDir> [maxMinutes]
import fs from 'node:fs';
import path from 'node:path';
import { Session } from './session.mjs';
import { sleep } from './lib.mjs';

const [build, workDir, maxArg = '60'] = process.argv.slice(2);
const ctlDir = path.join(workDir, 'ctl'), outDir = path.join(workDir, 'out'), runDir = path.join(workDir, `run-${Date.now()}`);
for(let d of [ctlDir, outDir, runDir])
	fs.mkdirSync(d, { recursive: true });
const deadline = Date.now() + Number(maxArg) * 60000;
const say = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// Runs in the page: every element Snap Links indexes, its rects as RectMapper builds them (A: plus inner IMG/SVG), and the
// obscured check ElementIndexer.Search does (midpoint of the first rect that meets the selection, elementFromPoint).
function analyze({ sel }) {
	const SEL = ['A[href]:not([href=""])', 'INPUT[type="button"]', 'INPUT[type="submit"]', 'INPUT[type="reset"]', 'INPUT[type="checkbox"]',
		'INPUT[type="radio"]', 'BUTTON', '*[aria-checked]', '*[role="checkbox"]', '*[role="button"]', '*[role="link"]', '*[role="radio"]'].join(', ');
	const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight, sx = scrollX, sy = scrollY;
	const rectsFor = el => {
		let rs = [...el.getClientRects()];
		if(el.tagName === 'A')
			for(let i of el.querySelectorAll('img, svg'))
				rs.push(...i.getClientRects());
		return rs.filter(r => r.width && r.height).map(r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }));
	};
	const inter = (a, b) => Math.max(a.t, b.t) <= Math.min(a.b, b.b) && Math.max(a.l, b.l) <= Math.min(a.r, b.r);
	const desc = e => !e ? null : e.tagName + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : '');
	const chain = e => { let c = []; for(let n = e; n && n !== document.body && c.length < 6; n = n.parentElement) c.push(desc(n)); return c.join(' < '); };
	const r1 = v => Math.round(v * 10) / 10;
	let out = [];
	for(let el of document.querySelectorAll(SEL)) {
		let rs = rectsFor(el);
		if(!rs.length)
			continue;
		let bb = rs.reduce((a, r) => ({ l: Math.min(a.l, r.l), t: Math.min(a.t, r.t), r: Math.max(a.r, r.r), b: Math.max(a.b, r.b) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 });
		if(sel ? !inter(bb, sel) : (bb.b < 0 || bb.t > vh))
			continue;
		let first = sel ? rs.find(r => inter(r, sel)) : rs[0], check = null;
		if(first) {
			let x = first.l + (first.r - first.l) / 2, y = first.t + (first.b - first.t) / 2;
			if(x > 0 && x < vw && y > 0 && y < vh) {
				let hit = document.elementFromPoint(x, y);
				let ok = hit == el || el.contains(hit) || hit?.tagName === 'LABEL' || (hit?.contains(el) && getComputedStyle(el).pointerEvents === 'none');
				check = { x: r1(x), y: r1(y), obscured: !ok, hit: ok ? 'self' : chain(hit) };
			} else
				check = { x: r1(x), y: r1(y), outside: true };
		}
		let cs = getComputedStyle(el);
		out.push({
			tag: el.tagName, href: el.getAttribute('href')?.slice(0, 120), text: (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 70),
			display: cs.display, position: cs.position, font: cs.fontSize + '/' + cs.fontWeight, inResults: !!el.closest('#rso'),
			docRects: rs.map(r => [r1(r.l + sx), r1(r.t + sy), r1(r.r - r.l), r1(r.b - r.t)]), check, path: chain(el),
		});
	}
	return { url: location.href, vw, vh, sx, sy, sel, out };
}

let s, ctx;
const pickContext = async () => {
	let tree = await s.bidi.send('browsingContext.getTree', {});
	let tops = tree.contexts;
	ctx = (tops.filter(c => /google\.[^/]+\/search/.test(c.url)).pop() || tops[0]).context;
	return ctx;
};
const shot = async file => {
	let { data } = await s.bidi.send('browsingContext.captureScreenshot', { context: ctx, origin: 'viewport' });
	fs.writeFileSync(file, Buffer.from(data, 'base64'));
};

try {
	s = await Session.start({ runDir, name: 'watch', server: { port: null, base: '' }, headless: false });
	say('firefox', s.browserVersion, 'snap links', (await s.install(build)).version);
	await pickContext();
	await s.bidi.send('browsingContext.navigate', { context: ctx, url: 'https://www.google.com/?hl=en', wait: 'none' });
	say('READY: window open on google.com');
	let quit = false, lastAutoUrl = null, autoN = 0;
	while(!quit && Date.now() < deadline) {
		await sleep(1000);
		// Save every new results page at once, so it is kept even if the window is closed later
		try {
			await pickContext();
			let url = await s.content(ctx, () => document.readyState == 'complete' ? location.href : null, null, 5000);
			if(url && /google\.[^/]+\/search/.test(url) && url !== lastAutoUrl) {
				lastAutoUrl = url;
				await sleep(2000);
				let dir = path.join(outDir, `auto-${++autoN}`);
				fs.mkdirSync(dir, { recursive: true });
				let html = await s.content(ctx, () => (document.doctype ? new XMLSerializer().serializeToString(document.doctype) + '\n' : '') + document.documentElement.outerHTML);
				fs.writeFileSync(path.join(dir, 'page.html'), html);
				fs.writeFileSync(path.join(dir, 'analysis.json'), JSON.stringify(await s.content(ctx, analyze, { sel: null }), null, 1));
				await shot(path.join(dir, 'page.png'));
				say('auto snapshot', `auto-${autoN}`, (html.length / 1024).toFixed(0) + ' KB', url.slice(0, 100));
			}
		} catch(e) {
			// navigating or closing
		}
		for(let f of fs.readdirSync(ctlDir).filter(f => f.endsWith('.json')).sort()) {
			let file = path.join(ctlDir, f), c;
			try {
				c = JSON.parse(fs.readFileSync(file, 'utf8'));
			} catch(e) {
				continue;	// still being written
			}
			fs.rmSync(file);
			let dir = path.join(outDir, c.name || c.cmd);
			fs.mkdirSync(dir, { recursive: true });
			try {
				await pickContext();
				if(c.cmd === 'quit') {
					quit = true;
					break;
				}
				if(c.cmd === 'scroll') {
					await s.content(ctx, y => window.scrollTo(0, y), c.y);
					await sleep(800);
					say('scrolled', c.y);
					continue;
				}
				if(c.cmd === 'snapshot') {
					let html = await s.content(ctx, () => (document.doctype ? new XMLSerializer().serializeToString(document.doctype) + '\n' : '') + document.documentElement.outerHTML);
					fs.writeFileSync(path.join(dir, 'page.html'), html);
					fs.writeFileSync(path.join(dir, 'analysis.json'), JSON.stringify(await s.content(ctx, analyze, { sel: null }), null, 1));
					await shot(path.join(dir, 'page.png'));
					say('snapshot', c.name, (html.length / 1024).toFixed(0) + ' KB');
				}
				if(c.cmd === 'drag') {
					let [fx, fy] = c.from, [tx, ty] = c.to;
					let sel = { l: Math.min(fx, tx), t: Math.min(fy, ty), r: Math.max(fx, tx), b: Math.max(fy, ty) };
					let before = await s.content(ctx, analyze, { sel });
					await s.drag(ctx, { from: { x: fx, y: fy }, to: { x: tx, y: ty }, up: false, settleMs: 800 });
					await shot(path.join(dir, 'drag.png'));
					let hl = await s.content(ctx, () => ({
						label: document.querySelector('.SL_SelectionLabel')?.textContent,
						rects: [...document.querySelectorAll('svg.SnapLinksHighlighter rect.ActOn')].filter(r => r.style.display != 'none')
							.map(r => ['x', 'y', 'width', 'height'].map(a => Number(r.getAttribute(a)))),
					}));
					await s.bidi.send('input.performActions', { context: ctx, actions: [{ type: 'key', id: 'kbd', actions: [{ type: 'keyDown', value: '' }, { type: 'keyUp', value: '' }] }] });
					await s.bidi.send('input.releaseActions', { context: ctx });
					let near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1.5);
					for(let e of before.out)
						e.highlighted = e.docRects.some(r => hl.rects.some(h => near(r, h)));
					fs.writeFileSync(path.join(dir, 'drag.json'), JSON.stringify({ ...before, label: hl.label, highlightRects: hl.rects }, null, 1));
					say('drag', c.name, 'label', JSON.stringify(hl.label), 'highlights', hl.rects.length,
						'| candidates', before.out.length, 'highlighted', before.out.filter(e => e.highlighted).length, 'obscured', before.out.filter(e => e.check?.obscured).length);
				}
			} catch(e) {
				say('command', f, 'failed:', e.message);
				fs.writeFileSync(path.join(dir, 'error.txt'), String(e.stack || e));
			}
		}
		if(s.ff && !s.ff.alive()) {
			say('firefox was closed');
			break;
		}
	}
	say(Date.now() >= deadline ? 'time is up, closing' : 'closing');
} finally {
	await s?.close();
	fs.rmSync(runDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
	say('closed');
}
