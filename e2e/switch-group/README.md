# PR #634 checks (tap of Alt switches groups; boxes on repeated links)

Scratchpad scripts from the session of 2026-12-10, kept as they ran (paths point at that session's scratchpad; adjust before reuse).

- `wsl-firefox.mjs` (WSL, node 26): Firefox 162 for Linux (`~/snaplinks-e2e-browsers/firefox-162`, checksum from Mozilla's SHA256SUMS),
  `build/ff` as a temporary add-on through web-ext (ECONNRESET retry as in scripts/run-browser.mjs), fresh profile, Xvfb :99, real
  input with xdotool, screenshots with ffmpeg x11grab. Pass `GO='{"blank":[x,y],"rows":[x1,y1,x2,y2],"grid":[...]}'` or write
  /tmp/sl-ff/go.json after the first screenshot. Notes: on Linux Alt+1 (not Ctrl+1) selects the first tab; SwitchFocusToNewTab (default)
  makes the last opened tab active; `MOZ_DISABLE_CONTENT_SANDBOX` set to anything (even 0) turns the sandbox off.
- `wsl-chrome.cjs` (WSL): `build/chrome` in Chrome for Testing 158, silent env, counts the boxes (`rect.ActOn`).
- `e2e-switch.cjs`, `audit-sites.cjs`, `yt-probe.cjs` (Windows, ms-playwright-go node + headless shell): the content scripts injected
  into live pages; `audit-sites.cjs` lists per font group links/pages/boxes and the links left without a box. YouTube needs the
  `SOCS=CAI` cookie (consent page otherwise) and ~9 s to render.
- `demo-frames.cjs`: the PR GIF frames (`ONLY=github` for the GitHub one), ffmpeg concat + palettegen.

Results are in the PR description of #634.
