# Sand Truck Jam

Slide dump trucks out of a crowded yard and let each scoop its own colour from a picture of sand.

A Phaser 4 + TypeScript prototype with three levels. Play it at https://hungln2807.github.io/sand-truck-jam-prototype/demo/ · docs and Game Design Document at https://hungln2807.github.io/sand-truck-jam-prototype/docs/.

## Run

```bash
npm install
npm run dev      # http://localhost:8080
npm run build
```

## Releases

The live site is built locally and pushed to the `gh-pages` branch. There is no CI deploy.

```bash
npm run release:latest                  # after pushing main: update https://hungln2807.github.io/sand-truck-jam-prototype/
npm version minor && npm run release    # publish a frozen copy at /sand-truck-jam-prototype/vX.Y.0/
```

The landing page lists every version. See `docs/guide/deployment.md` for details.
