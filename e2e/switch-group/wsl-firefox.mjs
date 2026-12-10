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
	  OUT     = '/mnt/c/WINDOWS/TEMP/claude/s/705653788171/scratchpad/wsl-ff',
	  PROJECT = '/mnt/v/SnapLinksPlus',
	  FIREFOX = process.env.HOME + '/snaplinks-e2e-browsers/firefox-162/firefox/firefox',
	  DISPLAY = ':99',
	  W = 1400, H = 1000;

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
	video = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'x11grab', '-framerate', '12', '-video_size', `${W}x${H}`, '-i', DISPLAY,
		'-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-pix_fmt', 'yuv420p', `${OUT}/firefox-linux.mp4`], { env, stdio: ['pipe', 'ignore', 'inherit'] });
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

	const tapAlt = async () => { xdo('keydown', 'Alt_L'); await sleep(60); xdo('keyup', 'Alt_L'); await sleep(900); };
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

	// A. Control: a tap of Alt with no selection shows the menu bar
	xdo('mousemove', go.blank[0], go.blank[1]);
	xdo('click', 1);
	await sleep(500);
	await tapAlt();
	shot('A1-control-alt-tap');
	xdo('key', 'Escape');
	await sleep(700);
	shot('A2-after-escape');

	// B. The issue rows: titles, tap Alt: authors and counts, tap again: titles; Escape, release, close the context menu
	await drag(go.rows);
	shot('B1-rows-titles');
	await tapAlt();
	shot('B2-rows-tap1');
	await tapAlt();
	shot('B3-rows-tap2');
	xdo('key', 'Escape');
	await sleep(300);
	xdo('mouseup', 3);
	await sleep(800);
	shot('B4-escape-release');
	xdo('key', 'Escape');
	await sleep(600);

	// C. The issue rows again, tap Alt, release: the authors and counts open as tabs
	await drag(go.rows);
	await tapAlt();
	shot('C1-rows-tap');
	xdo('mouseup', 3);
	await sleep(2500);
	shot('C2-rows-released');
	xdo('key', 'alt+1');	// (Linux: Alt+1 selects the first tab) SwitchFocusToNewTab (default) made the last new tab active
	await sleep(1000);
	shot('C3-back-to-the-page');

	// D. The grid: checkboxes, radio buttons, links, buttons; release on the buttons
	await drag(go.grid);
	shot('D1-grid');
	for(let n = 1; n <= 3; n++) {
		await tapAlt();
		shot(`D2-grid-tap${n}`);
	}
	xdo('mouseup', 3);
	await sleep(1200);
	shot('D3-grid-released');

	// E. Alt held over the grid: every size; the mouse button released first (toggles the checkboxes, no tab gets the focus), then Alt
	await drag(go.grid);
	xdo('keydown', 'Alt_L');
	xdo('mousemove', go.grid[2] + 3, go.grid[3] + 2);
	await sleep(1000);
	shot('E1-alt-held');
	xdo('mouseup', 3);
	await sleep(700);
	xdo('keyup', 'Alt_L');
	await sleep(1200);
	shot('E2-alt-released-after');

	// G. The same over the rows: the release opens tabs and the last one gets the focus (SwitchFocusToNewTab), then Alt goes up there
	await drag(go.rows);
	xdo('keydown', 'Alt_L');
	xdo('mousemove', go.rows[2] + 3, go.rows[3] + 2);
	await sleep(1000);
	shot('G1-alt-held');
	xdo('mouseup', 3);
	await sleep(700);
	xdo('keyup', 'Alt_L');
	await sleep(1200);
	shot('G2-alt-released-in-new-tab');
	xdo('key', 'Escape');
	await sleep(600);
	xdo('key', 'alt+1');
	await sleep(1000);

	// F. Control again
	xdo('mousemove', go.blank[0], go.blank[1]);
	await tapAlt();
	shot('F1-control-again');
	xdo('key', 'Escape');
	await sleep(600);
} finally {
	if(video) {
		video.stdin.end('q');
		await new Promise(resolve => video.once('exit', resolve));
	}
	if(runner)
		await runner.exit().catch(e => log('exit:', e.message));
	server.close();
	for(const p of procs)
		p.kill();
	log('done');
}
