# Vintner — Napa

An iPhone-first wine-making game. Run Calloway Ridge, an Oakville estate: time the harvest against heat and rain, ferment and press into oak programs, taste and blend in the barrel room, then release the wine across your mailing list, restaurants, distributors and library.

```sh
npm install
npm run dev      # dev server
npm run build    # production build to dist/
npm run preview  # serve dist/
```

- `src/engine` is the turn-based simulation (weather, ripening, cellar, market, events). It is UI-free and saves to `localStorage`.
- `src/ui` holds the Estate, Harvest, Cellar and Market screens and the bottom sheets.

On iPhone, open the link in Safari and use Share → Add to Home Screen to play full screen.
