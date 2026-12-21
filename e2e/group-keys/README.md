# PR #634 after cpriest's review: X switches the group, Z adds it (session of 2026-12-21)

Scratchpad scripts, kept as they ran: paths point at that session's scratchpad, adjust before reuse. The setup is the one of `../switch-group/`.

- `wsl-firefox.mjs`: Firefox 162, real input (xdotool): X, Z, held keys, a focused text box, Alt during and after the drag.
- `wsl-firefox-options.mjs`: the key fields of the options page. Needs a copy of the build whose options page writes the positions of the keys in its title.
- `wsl-firefox-white-black.mjs`: the marking on a white and a black page at 80 % zoom. Look at the pictures: `shape-rendering: crispEdges` lost whole sides there.
- `wsl-chrome.cjs`: Chrome for Testing 158, the groups, the marking, the release, the options page.
- `color.py`: contrast (WCAG) and difference (CIEDE2000, also color-blind) of marking colors. `line-visibility.cjs`: how much of a line reaches the screen.
