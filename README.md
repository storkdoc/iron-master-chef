# Iron Master Chef

Photoreal vintage tube-television kitchen broadcast for synchronized multi-recipe cooking, first-class mise en place, rotary stage dials, and cooking-show voiceover.

This is a vanilla HTML/CSS/JS app with no build step. GitHub Pages can serve it directly from the repository root.

## Use

1. Open `index.html` from a local server or GitHub Pages.
2. Tune the TV to **RECIPES**. Import a YouTube or web URL, paste recipe cards, or load **Sunday Roast** / **Weeknight Italian**.
3. Check the **INGREDIENTS** list, then click **Analyze & Build Game Plan**. The set tunes to the `PLAN` channel.
4. Turn the top **STAGE** dial through `RECIPES`, `INGREDIENTS`, `PLAN`, `MISE`, `PREP`, `PREHEAT`, `ASSEMBLE`, `COOK`, and `REST`.
5. Use **+ Next Item** to add ingredients or steps quickly, and **Delete** to remove any card or item.
6. Save the full menu from **Saved Meals**, then load it later or export JSON for another device.
7. Use the middle dial for next / previous / repeat, and the bottom dial for voiceover, mic, and timer.
8. Keep **Voiceover ON** for cooking-show narration when stages and steps change. **Read Game Plan** is on the PLAN channel.

Keyboard: `1`–`9` stages, `Space` or `Right Arrow` next, `Left Arrow` back, `R` repeat.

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
