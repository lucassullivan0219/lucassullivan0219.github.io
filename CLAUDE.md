# Notes for Claude

## Explaining things to the user

- Never draw diagrams with text characters (ASCII/box-drawing art in code blocks). Use a Mermaid diagram,
  a Python-generated figure (matplotlib etc.), or a generated image instead.

## CoDrone page (`codrone/`)

- Progress is written in one place: `codrone/js/status.js`. When a step or decision changes, edit its line there and append
  one `LOG` entry in `codrone/js/data.js`. Labels, counts, stage order and the next step are computed from it.
- Before every commit run `node codrone/tools/check.mjs --fix --selftest`. It must exit 0. Fix the page, never the check.
