# Follow-up PR to #634: a tap of Z adds the group, held it adds every group

Scratchpad script from the session of 2026-12-10, kept as it ran (OUT points at that session's scratchpad; adjust before reuse).

- `wsl-firefox-add.mjs` (WSL Ubuntu-26.04, node 26): the setup of `../switch-group/wsl-firefox.mjs` (Firefox 162 for Linux, build/ff as a
  temporary add-on, fresh profile, Xvfb :99 at 1400x1250 so section 4 of test/switch_groups.html fits at 80 % zoom, real input with
  xdotool), then scenarios A-F: titles + authors, checkboxes + radio buttons, Z held (everything), Z from a focused text box, Z held
  through the release, Z released in the new tab that took the focus. Run from Windows:
  `MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu-26.04 --cd <dir> --exec /usr/bin/env 'GO={"rows":[8,255,760,512],"grid":[10,838,330,926],"input":[150,1075]}' /usr/local/bin/node wsl-firefox-add.mjs`
  (without GO it takes 0-start.png and waits up to 5 minutes for /tmp/sl-ff/go.json).
- Found with it: Firefox there sends a held letter's auto-repeat without `KeyboardEvent.repeat`, so the code treats any press while
  Z is down as its repeat. Modifier keys do not auto-repeat under X, so #634's Alt handling never met this.
