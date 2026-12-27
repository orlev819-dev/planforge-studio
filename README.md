# PlanForge Studio

Floor-plan creation and property documentation as an installable web app (PWA): a CAD-style 2D editor,
real-time 3D generated from the same model, exact dimensioning, to-scale PDF/DXF/SVG and 3D exports,
offline IndexedDB persistence with undo/redo and version snapshots, and Hebrew RTL / English LTR UIs.

**Status:** the first end-to-end vertical slice. *Create project → draw room → edit dimensions → add door
→ 3D → save → reload → export PDF* works and is covered by automated tests. See
[IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the full feature matrix, including what is **not** built yet
(server, accounts, sync, costing, native scanning).

![2D editor](docs/screenshot-2d.png)

## Quick start

```bash
npm install          # Node >= 20
npm run build        # bundles apps/web -> apps/web/dist (esbuild)
npm start            # http://localhost:4173
```

| Script | What it does |
|---|---|
| `npm test` | Geometry + export unit tests (`node:test` via `tsx`), 27 tests |
| `npm run test:e2e` | Playwright end-to-end tests against the built app, 4 tests incl. the primary acceptance flow |
| `npm run typecheck` | Strict TypeScript for packages and app |
| `npm run verify` | All of the above, in order |
| `node --import tsx scripts/export-examples.ts` | Regenerates `docs/export-examples/` (demo data, clearly labelled) |

Playwright needs a Chromium: `npx playwright install chromium`, or set `CHROME_PATH` to an existing Chrome binary.

## Live site (GitHub Pages)

https://orlev819-dev.github.io/planforge-studio/ is served over HTTPS, so Web Bluetooth works there, including in the Bluefy browser on iOS.
Repository: https://github.com/orlev819-dev/planforge-studio. Source is on `main`, and the built site is on `gh-pages`, which GitHub Pages serves.
Publish: `bash scripts/publish.sh` pushes the source to `main`, then builds and force-pushes the site to `gh-pages`. Pages updates within about two minutes.

Local network server (Windows, no install needed): `server/start-server.bat`, which runs a PowerShell static server on port 8080.

## Using the editor

- **Rooms:** `R` then drag a rectangle, or click corners and double-click / `Enter` to close a polygon. While drawing, type a length (e.g. `3.6`, `360cm`, `12' 6"`) and press `Enter` to place the next corner exactly. The **Room…** button creates rooms with exact width/length/height, optionally attached to the selected room, which gives you shared walls.
- **Measure a room wall by wall** (`M`, 📏 Measure room): tap the corner you are standing in, then take one wall at a time — pick its direction with the ↑ → ↓ ← arrows (or the arrow keys) and type its length, or shoot it with the laser and it is taken as soon as it arrives. After each wall the next direction is offered for you, carrying on the way you have been turning, so a rectangle is four lengths and nothing else. The walk is drawn as you go with every length on its wall, a dashed arrow for the direction offered next and a dashed line back to the start. Walk back onto the first corner and the room closes itself; stop early and **Close room** joins the last corner to the first, so three measured walls are enough. ↶ takes the last wall back, and the finished room arrives as one undoable step.
- **Walls that close into a room:** `W` (or `B` for railings) then click corner after corner. When a wall closes the ring — the last click lands back on the first corner, or on the walls of a room you already have — the enclosed area becomes a room there and then, with the walls you drew as its walls. One undo takes the room and that wall back together. A ring that crosses itself or that would land on top of an existing room stays plain walls, with a message saying so; you can also close a ring later with **Make a room from these walls** on a wall's right-click (long-press) menu.
- **Measured walls stay measured:** every wall has a lock (🔓 next to its length, and a checkbox in its own panel). A length taken with the laser locks that wall automatically. A locked wall keeps its length through every other edit — measure the opposite wall and the room simply stops being a perfect rectangle, which is what a real room is. Nothing else in the plan can stretch a locked wall: dragging a corner, moving a neighbour or typing another length is refused with a message naming the held length. Where a corner is held by a wall measured earlier, the new corner position is triangulated from both lengths, so all four walls of a room can carry their own measurement. Release the lock to edit it again; locked walls show a small padlock on the plan (on screen only, never in an export). Once a wall is measured, the next measurement grows into the corner that is still free: the corner the measured wall holds stays exactly where it is, so measuring your way round a room never undoes what you already took.
- **Interior dimensions:** in a room's panel, the WALLS header switches between **Centerline** and **Interior**. Interior is inside face to inside face — what a laser measures — and typing a value there moves the opposite wall so the clear dimension is exactly what you measured. The mode is saved with the project and also drives the plan, PDF, SVG and DXF dimension lines and the room's area label.
- **Edit dimensions:** select a room and type wall lengths in the Properties panel. Rectangles stay rectangular, and a shared wall moves both rooms. You can also drag corners, walls, rooms, furniture, doors and windows. Every edit is validated: a self-intersecting or overlapping room, or a door that no longer fits its wall, is refused with a message, and the model is never left corrupted.
- **Lowered ceilings:** tool `C` (⬓), drag a rectangle where the ceiling is lower, then set its height in Properties. It shows hatched in 2D/PDF/DXF, as a block in 3D, and reduces the room volume.
- **Camera / site photos:** the Photo tool (📷) — tap the plan where you are standing, shoot, and the photo is pinned there with a name and a note; tap the pin later to open it. A room's panel has its own **Photos** section, so a photo taken there is filed under that room. Photos are downscaled to 1600 px JPEG and stored inside the project, so they travel with a JSON backup and work offline. The import dialog can also **photograph a printed plan** and drop it straight into the trace-and-calibrate flow. If the browser refuses camera access the dialog falls back to the system picker, which still offers the camera on a phone or tablet.
- **LiDAR:** not available to a web app. Apple exposes the iPhone/iPad LiDAR only through ARKit/RoomPlan in a native app — Safari has no API for it, and WebXR (which is how Android Chrome exposes depth and hit-testing) is not implemented in Safari either. So on your iPad the camera works and the depth sensor does not. Scanning a room still means: measure with the laser, or trace a photo of a plan. A real LiDAR scan needs the native shell described in IMPLEMENTATION_STATUS.md, which would feed the same `packages/scanning` interface.
- **Furniture & interior design:** the **Furniture** tab holds the object library — living room, kitchen, dining, bedroom, kids, bathroom, toilet, appliances, curtains & blinds, lighting, wardrobes & storage, balcony, decor, office, electrical & smart home — searchable in Hebrew and English. Every object is an original parametric design at its real size: a sofa has a frame, seat and back cushions and arms, a fridge has doors and handles, a curtain has folds, a pendant has a lit shade. The same description draws the plan symbol and builds the 3D model, so the thumbnail, the drawing and the walkthrough always agree. Objects whose back goes against a wall (sofas, wardrobes, kitchen units, TVs, curtains, toilets) turn and sit on the wall face when you drop them near one. Pick a **finish** in the properties panel and the whole object recolours in 2D and 3D at once; every part keeps its own shading, metal and glass stay metal and glass.
- **Kitchen designer:** select a room → **Design a kitchen**. Pick the wall to start from, a straight / L / U layout, which appliances to build in, the cabinet finish, the worktop and its height. The preview tells you exactly what will fit; **Apply** places the whole kitchen as real objects in one undoable step. It runs along the inside faces of the walls, keeps clear of the corners and of any door already in the wall, runs the worktop under a window but no wall units over it, fits standard 90/60/45/30 carcases, puts the sink and the hob into cabinets of their own, hangs the hood over the hob and never a wall unit over the fridge or a tall unit. **Remove kitchen** takes it back out.
- **Daylight, dollhouse and render:** the 3D toolbar switches between morning, midday, evening and night light with an intensity slider, adds a **dollhouse** camera to the existing perspective / top / isometric / walkthrough ones, and **Render** saves a high-resolution PNG of exactly what you see. In the walkthrough you can set your eye height and walls stop you (switchable), so you walk through doors rather than through walls.
- **Your own models (glTF / GLB / OBJ / STL):** Furniture tab → My models → ⇪. A **.glb** or **.gltf** keeps its own materials: the model comes in with its real colours, and the import dialog shows them. Node transforms are applied, the size is detected (glTF is in meters), and the model is placed, measured, exported and saved exactly like any other object. Change its colour in the properties panel to paint the whole model; set it back to the imported colour to restore the materials. A `.gltf` must carry its buffers inside it (a single `.glb` always does) — one that points at a separate `.bin` says so instead of failing quietly.
  Public-domain furniture that works out of the box: Poly Haven and Kenney's Furniture Kit are CC0, and the Kenney kit is packaged as 140 ready GLB models. See **docs/ASSET-LIBRARIES.md**. Check the detected size (file units, up axis), then click the plan to place it. Models are saved inside the project.
- **Open plan:** remove the wall between two rooms — select it and press **Remove this wall (open space)** in its panel, or use the eraser, Delete, or right-click → *Open (no wall)* — and the wall goes while the rooms stay two rooms, each with its own name, area and finishes. The shared edge is drawn as a dashed line, carries no wall surface in the paint take-off, nothing is built there in 3D, and the inside-face dimensions run straight through the passage. The room panel reports the clear width as *Open passage*. **Put the wall back** in the same panel closes it again. A door or window has to be removed before the passage can open.
- **Balcony railings:** the Railing tool (`B`) draws a railing like a wall, or press ⑁ next to any wall in the room panel (or set Type → Railing in its properties) to turn that side into a railing. Styles: bars, glass, low parapet. Railings are open in 2D and 3D, don't count as paintable wall area, and hold no doors or windows.
- **Openings:** pick Door (`D`), Window (`N`) or Opening, then click a wall. Type, size, sill, hinge and swing are edited in Properties.
- **Placing a door or window by measurement:** select it and the panel gives the two distances you actually measure on site — **corner → near side** and **far side → corner** — not the offset to its centre. Type (or laser) either one and the opening moves there; the other updates. In **Interior** mode they run from the inside faces of the walls, like a tape held in the room. Tick *Measuring both sides sets the width* and the second measurement holds the opposite edge instead, so a window's width comes out of the two readings. While an opening is selected both distances are drawn on the plan (on screen only). A distance that would push it off its wall is refused with a message.
- **Furniture:** open the Furniture tab, then click an item and click the plan, or drag it onto the plan. Use the handles to rotate and resize, `R` to rotate 90°, and the arrow keys to nudge 1 cm (10 cm with Shift).
- **Other keys:** `Ctrl+Z` / `Ctrl+Shift+Z` (or `Ctrl+Y`), `Ctrl+C` / `Ctrl+V` / `Ctrl+D`, `Delete`, `Esc`, `F` (fit), `G` (grid), `S` (snap), `Space`+drag or middle mouse to pan, mouse wheel or pinch to zoom, right-click for the context menu, `Alt` to suspend snapping.
- **Interface:** one design across desktop, tablet and phone — a labelled side rail (it collapses to icons under 1040 px), a dashboard with a pill search bar, filter chips, project cards that show the plan preview beside the project's own figures, and a live counter rail (projects, active, total area). The editor is the same language: a card tool rail, the plan on a white sheet with rulers, properties as tiles, and a pill status bar. Hebrew RTL and the dark theme mirror and recolour the whole shell.
- **Floors are drawings of their own:** the pencil beside the floor bar opens **Floors** — rename each one, set the height it sits at, reorder them, duplicate or remove them. Because the height is a property of its own, two floors can share one level, so a project can hold *Ground floor — architecture* and *Ground floor — electrical* side by side as separate drawings, each with its own walls, rooms, objects and photos. The name follows into the floor bar, the exports and the reports.
- **Site photos, pinned and measured:** the **Photo** tool takes a picture and pins it where you tapped — tap a wall or a door/window and the pin is tied to it, so it moves with the wall and slides along it; anywhere else is a free pin. **Pin to…** in the photo's panel ties an existing photo to a wall, a door/window or a room (tap it on the plan), and **Unpin** sets it free. Open a photo and drag across it to draw a measurement line, then type its real length — or measure it with the laser. The first measured line sets the photo's scale, so every other line on it is read off automatically and marked ≈ (that estimate only holds for things in the same plane). Arrows and text notes go on the photo too, in five colours, exactly like marking up a site photo by hand. The pin on the plan shows how many marks the photo carries. **Save image** writes the photo with everything drawn on it as a JPEG: on an iPad or phone it opens the share sheet, where **Save Image** puts it straight in the photo library; on a computer it downloads.
- **iPad style:** a tablet-specific interface — card toolbar with the main tools and a **More** sheet for the rest, −/+ steppers beside every length, properties as a drawer (portrait) or docked panel (landscape), and a draggable splitter between 2D and 3D. Tap the Room tool again to open the exact-dimensions dialog.
- **iPad:** tap to place corners, then ✓ Finish. For exact lengths, type a value (or measure with the laser), then tap a direction arrow. Long-press opens the context menu, one finger pans, two fingers zoom. In portrait, ☰ Properties opens the side panel. Safari → Share → Add to Home Screen installs it as an app.
- **3D:** 2D / 3D / Split. Orbit (drag), pan (right-drag), zoom (wheel or pinch), Top / Isometric / Perspective views, Walk (WASD plus drag to look), solid / transparent / hidden walls, roof, and all floors.
- **Bluetooth laser (Bosch GLM 50-27 C/CG, Chrome/Edge, Bluefy on iPad):** 📏 in the top bar → Connect. **Measure** in that panel takes a reading from the app itself (the meter answers as if its button had been pressed), and the panel shows the meter's heartbeat so you can tell a quiet meter from a dead link. Tap the length field you want to measure: it stays **aimed** at that field (highlighted in blue, and named in the 📏 panel) even after the keyboard closes or you tap the panel, so the device's own button fills it. After each reading the aim moves on to the next wall of the room — measure Wall 1, Wall 2 … without touching the tablet — which you can switch off in the panel. With no field tapped, a reading goes to the selected room's first wall, the selected wall, or the wall/room you are drawing (toward the cursor). In **Interior** mode the reading is taken as an inside-face measurement, so what the laser shows is what the panel shows. Every reading is announced with the field it landed in, and is one undo away.
- **Import a plan:** Import loads a PDF (any page), PNG, JPG or SVG as a reference layer. Calibrate it by clicking two points and typing their real distance, then trace over it. The reference stays an image and is never treated as CAD geometry.

## Repository layout

```
apps/web               React PWA (dashboard, editor, 3D view, dialogs, IndexedDB, i18n)
apps/api               NOT STARTED: server (see README inside)
apps/mobile            NOT STARTED: native iOS/Android shells (see README inside)
packages/shared-types  Document model types + furniture catalog
packages/geometry      Geometry kernel: validated commands, measurements, units, schema
packages/cad-io        Drawing list + PDF/SVG/DXF/GLB/OBJ/CSV/JSON writers, DXF/GLB readers
packages/renderer-3d   Renderer-independent mesh builder + WebGL viewer
packages/scanning      Capture/BLE interfaces + honest capability detection (no drivers yet)
tests/e2e              Playwright specs
docs/                  Screenshots + export examples (demo data)
```

## Deviations from the suggested stack (and why)

The build environment had **no network access**, so only packages already on the machine could be used.
Each substitution sits behind a module boundary so the intended library can be swapped in later:

| Suggested | Used | Note |
|---|---|---|
| Three.js / R3F | Own WebGL renderer (`packages/renderer-3d/src/webgl.ts`) | Mesh generation is renderer-independent (`mesh.ts`), so a Three.js viewer can consume the same `MeshPart[]`. |
| Vite | esbuild (`scripts/build.mjs`) | Same ESM output. Vite can be dropped in for dev HMR. |
| Vitest | `node:test` + `tsx` | Same assertions style. |
| Zustand / TanStack Query | Small `useSyncExternalStore` store | API-compatible concept: selectors and actions. |
| Tailwind | Plain CSS variables (light/dark) with logical properties for RTL | |
| Konva | Canvas 2D with own hit-testing/snapping | |
| fontkit (Hebrew in PDF) | Browser canvas rasterizes non-Latin PDF text | Hebrew is shaped correctly but is not selectable text in the PDF. |
