# SunCraft3D

Solar plant layout planner. Runs on this computer; all projects are saved in `data/db.json`.

## Start

Double-click **Start SunCraft3D.bat**, or run:

    npx next start -p 3600

then open http://localhost:3600. After changing any code, run `npx next build` first.

## Workflow

1. **Projects > Create new project**: paste a Google Maps link (or coordinates, or a place name), press Find, drag the pin onto the roof. Or start from typed shed dimensions, with any number of sheds in rows.
2. **Edit design**: draw the sheds, then add panel sets by rows, columns and gaps.
3. **Several sheds**: Ctrl + click, Shift + drag a box, or "Select several"; then line up, space, turn, copy or change them together. Drag the round orange handle to move them.
4. **Calculate generation**, then open the **3D view** or the **Report** and press Download PDF.

The customer guide with pictures is at `/guide`, and as a PDF in `public/guide`.

Company name, logo, your own module models and loss values are in **Settings**.

## Where things are

- `lib/sheds.ts` moving, lining up, turning and copying sheds
- `lib/validate.ts` checks a layout before it is saved
- `lib/geometry.ts` panel positions from rows / columns / gaps
- `lib/energy.ts` shading and generation model
- `lib/engine.ts` 3D scene (three.js)
- `app/` screens and the local API
- `docs/arka-walkthrough-notes.md` notes on the workflow this was modelled on

## Accounts

There is no sign-up page. The owner makes every account from this folder; `.env.local` holds the database address.

    node scripts/account.mjs list
    node scripts/account.mjs create <email or login ID> "<company name>"
    node scripts/account.mjs reset  <email or login ID>

A random first password is printed, or set your own in the variable `FIRST_PASSWORD`. The user must replace it at the first sign-in.
Passwords are stored as a one-way hash and cannot be read back; use `reset` when one is lost.

## Checks

    npm run typecheck
    npm test

Set `SUNCRAFT_DATA` to another folder to try things out without touching the real projects.

## Data sources

- Satellite imagery: Esri World Imagery (tiles are cached in `data/tiles`). Check Esri's terms before commercial use.
- Weather: NASA POWER monthly climatology, downloaded once per project.
- Place search: OpenStreetMap Nominatim.
