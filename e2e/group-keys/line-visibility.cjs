const { chromium } = require('/mnt/c/Users/limex/AppData/Local/ms-playwright-go/1.50.1/package'); const fs = require('fs');
const lin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, V = ["red solid 1px", "old blue 70% 1px 3 2", "1px 5 2 crisp", "1px 5 2", "1.5px 4 2", "1.5px 5 2", "2px 5 3"];
(async () => { const b = await chromium.launch({ executablePath: process.env.HOME + '/snaplinks-e2e-browsers/chrome-dl/chrome-linux64/chrome', headless: true });
try { const p = await b.newPage(); for(const [f, z] of [['V80', .8], ['V100', 1]]) {
	const d = await p.evaluate(async png => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const k = new OffscreenCanvas(i.width, i.height).getContext('2d'); k.drawImage(i, 0, 0); let o = k.getImageData(0, 0, i.width, i.height); return { w: i.width, h: i.height, d: Array.from(o.data) }; }, fs.readFileSync('shots9/' + f + '.png').toString('base64'));
	const lum = (x, y) => { const q = (y * d.w + x) * 4; return .2126 * lin(d.d[q]) + .7152 * lin(d.d[q + 1]) + .0722 * lin(d.d[q + 2]); }, top = 85;
	const res = V.map((n, r) => [0, 1].map(bg => { const X = v => Math.round(v * z), Y = v => Math.round(top + v * z); let weakest = 1e9, total = 0, count = 0;
		for(let i = 0; i < 12; i++) { const x0 = bg * 800 + 20 + (i % 6) * 125 + i * .13, y0 = r * 110 + 30 + Math.floor(i / 6) * 36 + i * .21, w = 100 + i * .37, h = 22 + i * .29; if(X(x0 + w) + 4 > d.w) continue;
			const L0 = bg ? 0 : 1, C = (x, y) => { const l = lum(x, y); return (Math.max(l, L0) + .05) / (Math.min(l, L0) + .05) - 1; };
			for(const y of [y0, y0 + h]) { let s = 0, m = 0; for(let x = X(x0) + 3; x < X(x0 + w) - 3; x++, m++) for(let k = -2; k <= 2; k++) s += Math.max(0, C(x, Y(y) + k) - .12); weakest = Math.min(weakest, s / m); total += s / m; count++; }
			for(const xx of [x0, x0 + w]) { let s = 0, m = 0; for(let y = Y(y0) + 3; y < Y(y0 + h) - 3; y++, m++) for(let k = -2; k <= 2; k++) s += Math.max(0, C(X(xx) + k, y) - .12); weakest = Math.min(weakest, s / m); total += s / m; count++; } }
		return [total / count, weakest]; }));
	console.log(f); res.forEach((q, r) => console.log(V[r].padEnd(22), q.map((v, g) => (g ? 'black' : 'white') + ' ' + Math.round(100 * v[0] / res[0][g][0]) + ' % of red, weakest side ' + v[1].toFixed(2)).join(' | '))); } } finally { await b.close(); } })();