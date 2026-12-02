// Loads a saved page from a local server in headless Firefox with a Snap Links build and runs lassos over it (#526).
// For each lasso: which links it meets, their own font, the headings inside them and the largest font of their text,
// and which of them Snap Links highlights.
// Usage: node offline-drags.mjs <buildDir> <siteRoot> <page> <scrollY> <dragsJson> [prefsJson] [outDir]
//   dragsJson: [{"name":"d1","from":[x,y],"to":[x,y]}, ...] in viewport coordinates
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Session } from './session.mjs';
import { startFixtureServer, sleep } from './lib.mjs';

const [build, root, page, scrollArg, dragsJson, prefsJson = '{}', outDir] = process.argv.slice(2);
const Here = path.dirname(fileURLToPath(import.meta.url));
const runDir = path.join(Here, `run-off-${Date.now()}`);
fs.mkdirSync(runDir, { recursive: true });
if(outDir)
	fs.mkdirSync(outDir, { recursive: true });

function analyze({ sel }) {
	const rectsFor = el => {
		let rs = [...el.getClientRects()];
		if(el.tagName === 'A')
			for(let i of el.querySelectorAll('img, svg'))
				rs.push(...i.getClientRects());
		return rs.filter(r => r.width && r.height).map(r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }));
	};
	const inter = (a, b) => Math.max(a.t, b.t) <= Math.min(a.b, b.b) && Math.max(a.l, b.l) <= Math.min(a.r, b.r);
	const font = e => { let cs = getComputedStyle(e); return cs.fontSize + '/' + cs.fontWeight; };
	const r1 = v => Math.round(v * 10) / 10;
	let out = [];
	for(let el of document.querySelectorAll('A[href]:not([href=""])')) {
		let rs = rectsFor(el);
		if(!rs.length || !rs.some(r => inter(r, sel)))
			continue;
		let textFonts = new Set();
		let walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		for(let n; (n = walker.nextNode());)
			if(n.nodeValue.trim() && n.parentElement)
				textFonts.add(font(n.parentElement));
		out.push({
			href: el.href, text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 50), own: font(el),
			headings: [...el.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')].map(h => (h.getAttribute('role') ? '[role=heading]' : h.tagName) + ' ' + font(h)),
			textFonts: [...textFonts],
			docRects: rs.map(r => [r1(r.l + scrollX), r1(r.t + scrollY), r1(r.r - r.l), r1(r.b - r.t)]),
		});
	}
	return out;
}

const server = await startFixtureServer(root);
let s;
try {
	s = await Session.start({ runDir, name: 'off', server });
	await s.install(build);
	let prefs = JSON.parse(prefsJson);
	if(Object.keys(prefs).length)
		console.log('prefs', JSON.stringify(await s.setPrefs(prefs)));
	let { context } = await s.bidi.send('browsingContext.create', { type: 'tab' });
	await s.bidi.send('browsingContext.activate', { context });
	await s.bidi.send('browsingContext.navigate', { context, url: server.base + page, wait: 'complete' });
	await sleep(1500);
	// A page saved during a lasso holds that lasso's rectangle, counter and highlights: remove them before Snap Links makes its own
	await s.content(context, () => document.querySelectorAll('.SnapLinksContainer').forEach(e => e.remove()));
	await s.content(context, y => window.scrollTo(0, y), Number(scrollArg));
	await sleep(800);
	for(let d of JSON.parse(dragsJson)) {
		let [fx, fy] = d.from, [tx, ty] = d.to;
		let sel = { l: Math.min(fx, tx), t: Math.min(fy, ty), r: Math.max(fx, tx), b: Math.max(fy, ty) };
		let links = await s.content(context, analyze, { sel });
		await s.drag(context, { from: { x: fx, y: fy }, to: { x: tx, y: ty }, up: false, settleMs: 600 });
		if(outDir) {
			let { data } = await s.bidi.send('browsingContext.captureScreenshot', { context, origin: 'viewport' });
			fs.writeFileSync(path.join(outDir, `${d.name}.png`), Buffer.from(data, 'base64'));
		}
		let hl = await s.content(context, () => ({
			label: document.querySelector('.SL_SelectionLabel')?.textContent,
			rects: [...document.querySelectorAll('svg.SnapLinksHighlighter rect.ActOn')].filter(r => r.style.display != 'none')
				.map(r => ['x', 'y', 'width', 'height'].map(a => Number(r.getAttribute(a)))),
		}));
		await s.bidi.send('input.performActions', { context, actions: [{ type: 'key', id: 'kbd', actions: [{ type: 'keyDown', value: '' }, { type: 'keyUp', value: '' }] }] });
		await s.bidi.send('input.releaseActions', { context });
		await sleep(300);
		let near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1.5);
		console.log(`=== ${d.name}: label ${JSON.stringify(hl.label)}`);
		for(let l of links)
			console.log((l.docRects.some(r => hl.rects.some(h => near(r, h))) ? 'HIGHLIGHTED ' : '            ') + `own ${l.own.padEnd(9)} text ${l.textFonts.join(',').padEnd(26)} ${l.headings.join(',').padEnd(22)} ${JSON.stringify(l.text.slice(0, 44))} ${l.href.slice(0, 70)}`);
	}
} finally {
	await s?.close();
	await server.close?.();
	fs.rmSync(runDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
}
