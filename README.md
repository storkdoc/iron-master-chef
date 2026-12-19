# Master Chef Sync

Synchronized multi-recipe kitchen timeline, first-class mise en place, and a hands-free Live Cook Mode.

This is a vanilla HTML/CSS/JS app with no build step. GitHub Pages can serve it directly from the repository root.

## Use

1. Open `index.html` from a local server or GitHub Pages.
2. Load **Sunday Roast Dinner** or **Weeknight Italian**, or paste recipes using the format guide.
3. Check off **Mise en Place** — ingredients, tools, and prep items — before heat goes on.
4. Set a target serve time on **Timeline**. Every dish is backward-scheduled to finish together.
5. Start **Live Cook Mode** for large-type timers, speech, and voice commands (`next`, `repeat`, `pause`, `resume`, `back`, `time`).

Keyboard in cook mode: `Space` or `Right Arrow` next, `Left Arrow` back, `R` repeat.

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
