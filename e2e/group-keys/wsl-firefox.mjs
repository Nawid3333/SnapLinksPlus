// Runs in WSL: Firefox 162 (Linux) with build/ff as a temporary add-on (web-ext, fresh profile) on a hidden Xvfb display,
// driven with real X input (xdotool), recorded with ffmpeg. Phase 1 takes a screenshot and waits for /tmp/sl-ff/go.json
// (the coordinates, read off that screenshot); phase 2 runs the steps and takes a screenshot at each checkpoint.
import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import http from 'http';
import { createRequire } from 'module';
import path from 'path';
import { pathToFileURL } from 'url';

const ROOT    = '/tmp/sl-ff',
	  OUT     = '/mnt/c/WINDOWS/TEMP/claude/s/150118827276/scratchpad/e2e/shots',
	  PROJECT = '/mnt/v/SnapLinksPlus',
	  FIREFOX = process.env.HOME + '/snaplinks-e2e-browsers/firefox-162/firefox/firefox',
	  DISPLAY = ':99',
	  W = 1400, H = 1250;

const require = createRequire(PROJECT + '/package.json');
const sleep   = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const log     = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const env     = { ...process.env, DISPLAY, PULSE_SERVER: 'unix:/nonexistent/snaplinks-e2e-no-audio', XDG_RUNTIME_DIR: ROOT + '/runtime',
	ALSA_CONFIG_PATH: ROOT + '/asound.conf' };
const xdo     = (...args) => execFileSync('xdotool', args.map(String), { env }).toString().trim();
const shot    = (name) => { execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'x11grab', '-video_size', `${W}x${H}`, '-i', DISPLAY,
	'-frames:v', '1', `${OUT}/${name}.png`], { env }); log('shot', name); };

fs.rmSync(ROOT, { recursive: true, force: true });
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(ROOT + '/runtime', { recursive: true, mode: 0o700 });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(ROOT + '/asound.conf', 'pcm.!default { type null }\n');
fs.cpSync(PROJECT + '/build/ff', ROOT + '/ext', { recursive: true });

const procs = [];
const xvfb  = spawn('Xvfb', [DISPLAY, '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
procs.push(xvfb);
for(let i = 0; i < 50 && !fs.existsSync('/tmp/.X11-unix/X99'); i++)
	await sleep(100);

const server = http.createServer((req, res) => {
	const file = path.join(PROJECT, 'test', path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
	if(!file.startsWith(PROJECT + '/test/') || !fs.existsSync(file))
		return res.writeHead(404).end();
	res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
	fs.createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

let runner, video;
try {
	const webExt   = (await import(pathToFileURL(require.resolve('web-ext')).href)).default;
	const RemoteJs = path.join(path.dirname(require.resolve('web-ext')), 'lib/firefox/remote.js');
	const { connect } = await import(pathToFileURL(RemoteJs).href);
	const firefoxClient = async ({ port }) => {
		for(let attempt = 0; ; attempt++) {
			try {
				return await connect(port);
			} catch(error) {
				if(!['ECONNREFUSED', 'ECONNRESET'].includes(error.code) || attempt >= 250)
					throw error;
				await sleep(120);
			}
		}
	};
	process.env.DISPLAY = DISPLAY;
	Object.assign(process.env, env);
	runner = await webExt.cmd.run({
		sourceDir: ROOT + '/ext', firefox: FIREFOX, firefoxProfile: ROOT + '/profile', profileCreateIfMissing: true, keepProfileChanges: false,
		noReload: true, noInput: true, startUrl: [base + 'switch_groups.html'],
		pref: { 'browser.aboutwelcome.enabled': false, 'browser.shell.checkDefaultBrowser': false, 'browser.tabs.warnOnClose': false,
			'datareporting.policy.dataSubmissionPolicyBypassNotification': true, 'sidebar.revamp': false, 'browser.startup.page': 0 },
	}, { shouldExitProgram: false, firefoxClient });
	log('Firefox started with the add-on', fs.readFileSync(PROJECT + '/package.json', 'utf8').match(/"version": "([^"]+)"/)[1]);

	let wid;
	for(let i = 0; i < 60 && !wid; i++) {
		try { wid = xdo('search', '--onlyvisible', '--class', 'firefox').split('\n').pop(); } catch { await sleep(500); }
	}
	xdo('windowsize', wid, W, H);
	xdo('windowmove', wid, 0, 0);
	await sleep(4000);
	xdo('windowfocus', wid);
	xdo('key', 'ctrl+minus');	// 90 %
	await sleep(300);
	xdo('key', 'ctrl+minus');	// 80 %: the whole test page fits on the screen
	await sleep(800);
	await sleep(1500);
	shot('0-start');
	console.log('READY: waiting for', ROOT + '/go.json');

	let go = process.env.GO && JSON.parse(process.env.GO);
	for(let i = 0; i < 1500 && !go; i++) {	// up to 5 minutes
		if(fs.existsSync(ROOT + '/go.json'))
			go = JSON.parse(fs.readFileSync(ROOT + '/go.json', 'utf8'));
		else
			await sleep(200);
	}
	if(!go)
		throw new Error('no go.json');

	const drag   = async ([x1, y1, x2, y2]) => {
		xdo('mousemove', x1, y1);
		await sleep(250);
		xdo('mousedown', 3);
		for(let i = 1; i <= 14; i++) {
			xdo('mousemove', Math.round(x1 + (x2 - x1) * i / 14), Math.round(y1 + (y2 - y1) * i / 14));
			await sleep(45);
		}
		await sleep(700);
	};
	const press = async (k, ms = 60) => { xdo('keydown', k); await sleep(ms); xdo('keyup', k); await sleep(700); };
	const back  = async () => { xdo('key', 'alt+1'); await sleep(1200); };	// Linux: Alt+1 selects the first tab

	// A. Control: a tap of Alt without a drag opens the menu bar; Escape closes it
	xdo('mousemove', go.blank[0], go.blank[1]); xdo('click', 1); await sleep(400);
	await press('Alt_L'); shot('A1-control-alt');
	xdo('key', 'Escape'); await sleep(500);

	// B. Alt tapped during the drag: no menu bar, no switch.  Then Alt held: every size; Alt released during the drag
	await drag(go.rows); shot('B1-rows');
	await press('Alt_L'); shot('B2-alt-tap');
	xdo('keydown', 'Alt_L'); await sleep(100); xdo('mousemove', go.rows[2] + 3, go.rows[3] + 2); await sleep(400); shot('B3-alt-held');
	xdo('keyup', 'Alt_L'); await sleep(300); xdo('mousemove', go.rows[2], go.rows[3]); await sleep(500); shot('B4-alt-released');

	// C. The same drag: x, x held for a second (auto-repeat), back to the titles, z, x: titles + authors; release opens 13
	await press('x'); shot('C1-x');
	await press('x', 1000); shot('C2-x-held-1s');
	await press('z'); shot('C3-z');
	await press('x'); shot('C4-z-x');
	xdo('mouseup', 3); await sleep(3000); shot('C5-released');
	await back(); shot('C6-back');

	// D. Grid: z on the checkboxes does nothing; x to the links, z, x to the buttons: links + buttons; on to the checkboxes: alone
	await drag(go.grid); shot('D1-grid');
	await press('z'); shot('D2-z-on-checkboxes');
	await press('x'); await press('x'); await press('z'); await press('x'); shot('D3-links-and-buttons');
	await press('x'); shot('D4-checkboxes-alone');
	await press('x'); await press('x'); await press('x'); shot('D5-links-and-buttons-again');
	xdo('mouseup', 3); await sleep(4000);
	await back(); shot('D6-back');

	// E. From the focused text box: x and z type nothing; x held through the release: repeat and release kept from the page
	const box = async () => { xdo('mousemove', go.input[0], go.input[1]); xdo('click', 1); xdo('key', 'ctrl+a', 'BackSpace'); await sleep(400); };
	await box();
	await drag([go.input[0], go.input[1], go.grid[0], go.grid[1]]);
	await press('x'); await press('z'); shot('E1-from-box');
	xdo('keydown', 'x'); await sleep(900); xdo('mouseup', 3); await sleep(1500); shot('E2-x-held-through-release');
	xdo('keyup', 'x'); await sleep(500); await back(); shot('E3-back');
	await box(); xdo('key', 'x'); await sleep(400); shot('E4-x-typed-after');

	// F. Alt held at the release (the checkboxes toggle, no new tab), Alt released after the drag: goes to the browser, as cpriest asked
	await drag(go.grid);
	xdo('keydown', 'Alt_L'); await sleep(300); xdo('mouseup', 3); await sleep(700); xdo('keyup', 'Alt_L'); await sleep(900); shot('F1-alt-released-after');
	xdo('key', 'Escape'); await sleep(400);
} finally {
	if(runner)
		await runner.exit().catch(e => log('exit:', e.message));
	server.close();
	for(const p of procs)
		p.kill();
	log('done');
}
