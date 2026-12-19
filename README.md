# Iron Master Chef

Photoreal vintage tube-television kitchen broadcast for synchronized multi-recipe cooking, first-class mise en place, rotary stage dials, and cooking-show voiceover.

This is a vanilla HTML/CSS/JS app with no build step. GitHub Pages can serve it directly from the repository root.

## Use

1. Open `index.html` from a local server or GitHub Pages.
2. Paste as many recipe cards as you like, or load **Sunday Roast** / **Weeknight Italian**.
3. Click **Analyze & Build Game Plan**. The set tunes to the `PLAN` channel.
4. Turn the top **STAGE** dial through `PLAN`, `MISE`, `PREP`, `PREHEAT`, `ASSEMBLE`, `COOK`, and `REST`.
5. Use the middle dial for next / previous / repeat, and the bottom dial for voiceover, mic, and timer.
6. Keep **Voiceover ON** for cooking-show narration when stages and steps change. **Read Game Plan** is on the PLAN channel.

Keyboard: `1`–`7` stages, `Space` or `Right Arrow` next, `Left Arrow` back, `R` repeat.

## Local preview

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Tests

```bash
node tests/run-tests.mjs
```

## GitHub Pages

Serve from `main` `/` (root). No bundler, framework, or compile step is required.
