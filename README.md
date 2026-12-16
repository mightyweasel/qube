# Qube

> Many years ago (wow... almost like 30 years ago now) my dad challenged me to make rotatable 3d cube that responded to mouse inputs. At the time, it wasn't something I could pull off. As time went on, I tried again as fun little checkpoint, each time getting closer (and sometimes succeeding, albiet with difficulty). The technology I was using just kept getting better, harder, faster, and stronger. Now here we are again, the world has changed (or I guess never stopped), and with the assistance of coding agents here we are making long standing personal challenges become afternoon explorations.

Open [index.html](index.html) directly in a modern browser. No server, packages, or build step are needed.

## Controls

- Select a shape without resetting its orientation.
- Shape information shows vertex, edge, and face counts and a short description; the tesseract also shows its cubic-cell count. For curved shapes, counts describe the displayed polygonal mesh.
- Open **CONTROLS** in the canvas to access display, zoom, rotation, and shape-specific settings. The panel scrolls when necessary; click outside it or press Escape while focused inside to close it.
- Drag to rotate the 3D view. Shift-drag, or enable **Z ROTATE**, to roll.
- Release after dragging to let the view continue spinning briefly. Momentum slows to a stop; a new drag, keyboard rotation, or Reset stops it immediately.
- **PAUSE AUTO / RESUME AUTO** controls both 3D idle rotation and enabled 4D plane animations, without disabling manual rotation or momentum. The setting is retained when changing shapes or resetting orientation.
- **FRICTION** adjusts how quickly drag momentum slows: low spins longer, high stops sooner. It stays above zero and does not change idle rotation.
- Focus the canvas and use arrow keys to rotate; Shift-left/right rolls.
- **SURFACES** toggles colored faces. **SURFACE TRANSPARENCY** ranges from 0% (opaque) to 100% (invisible), with 60% as the default; the setting can be adjusted before enabling surfaces.
- **ORTHOGRAPHIC** switches the 3D view between perspective (default) and parallel orthographic projection. It preserves orientation, zoom, and the 4D projection; orthographic projection removes depth-based size changes but still foreshortens tilted edges.
- Use **− / +** beside **SURFACES** to zoom the shape from 50% to 200% in 25% steps; select the percentage to reset to 100%. This does not change browser zoom or vertex size. Zoom is retained when changing shapes and is independent of the rotation reset.
- **VERTEX SIZE** sets dot diameter for every shape: Large (7px, default), Medium (3.5px), or Small (2px). Rotation, vertex picking, and the blue drag marker are unchanged.
- **VERTICES** and **EDGES** independently show or hide those layers. Hiding them does not disable picking or rotation; the settings apply to all shapes.
- The blue drag marker snaps to nearby vertices or follows a picked surface point.
- When enabled, idle rotation pauses during dragging and momentum, then resumes after 1.2 seconds. Automatic rotation and momentum respect the browser's reduced-motion preference.
- When the view is still, rendering waits for a change instead of continuously redrawing. Manual interactions and controls remain responsive.

### Klein bottle

The mesh uses a smooth figure-eight Klein bottle immersion, not a solid object or disconnected tubes. This replaces the earlier piecewise bottle-shaped formula, whose joins were continuous in position but had tangent creases. With `a = sin(v)`, `b = sin(2v)`, and `r = 2 + cos(u/2)*a - sin(u/2)*b`, the unscaled coordinates are `(r*cos(u), r*sin(u), sin(u/2)*a + cos(u/2)*b)`.

The seam identifies `(2*pi, v)` with `(0, -v)`, including the corresponding derivative reversal. The radial distance stays positive and the figure-eight tangent never vanishes, so the parameterization is an immersion even where separate surface sheets intersect. **MESH** selects coarse, medium, or fine resolution; custom integer segment counts of at least eight in each direction are supported, including odd counts.

Faces are two-sided quads with boundaries matching the wireframe edges. Rendering and picking triangulate them consistently. A cached binary space partition splits crossing triangles and orders the fragments for translucent rendering. No global orientation or backface culling is assumed. The apparent intersection is intrinsic to this 3D representation.

### Tesseract

The generated 4D hypercube has 16 XYZW vertices, 32 edges, 24 square faces, and eight cubic cells represented by their vertex indices.

- Use the six angle sliders to rotate independently in XY, XZ, XW, YZ, YW, and ZW.
- Check multiple planes for simultaneous automatic rotation when auto-rotation is enabled (XW and YW initially enabled).
- **W DISTANCE** adjusts 4D perspective from 3 to 8. This remains outside the hypercube's bounding radius of 2, avoiding projection singularities.
- The 3D **ORTHOGRAPHIC** toggle does not remove 4D perspective: the tesseract's W-distance projection happens first.
- **RESET** restores both 3D viewing and 4D angles when the tesseract is selected; it does not change enabled animation planes or projection distance.

Plane matrices are applied in XY, XZ, XW, YZ, YW, ZW order. W-perspective uses `distance / (distance - w)`, followed by a uniform display scale and the existing 3D viewing/projection pipeline. Coordinates must be finite, display scale positive, and projection distance must exceed the 4D bounding radius by the near-plane margin (`1e-6`). The unequal nested cubes at zero 4D angles are perspective projections, not unequal 4D edge lengths.

Projected squares can intersect in 3D. Their translucent rendering therefore uses the same split-surface ordering as the Klein bottle, rebuilt from the current projected coordinates rather than cached across 4D transformations. The square faces are not opaque cubic-cell volumes.

## Implementation

- [js/geometry.js](js/geometry.js): all shape generators and topology definitions, independent of the canvas and UI.
- [js/dimensions.js](js/dimensions.js): reusable six-plane 4D rotation and 4D-to-3D perspective.
- [js/surface-order.js](js/surface-order.js): triangle-fan subdivision, surface partitioning, and camera-dependent ordering for intersecting surfaces.
- [js/qube.js](js/qube.js): application state, shape registration, shared 3D viewing/rendering, interactions, and UI integration.

Existing XYZ geometry objects continue to use `{ vertices, edges, faces }`. The optional `surfaceOrdering: "bsp"` metadata enables intersecting-surface ordering without shape-specific renderer checks. Four-dimensional geometry adds `dimensions: 4`, W coordinates, and optional `cells` and `displayScale` metadata. It is projected to an ordinary XYZ geometry before drawing or picking.

## Tests

Open [tests/geometry.html](tests/geometry.html) directly in a browser. The dependency-free tests cover Klein mesh closure/non-orientability, smooth parameter identifications and sampled Jacobian rank, hypercube topology, independent and combined 4D rotations, projection validation, and ray-verified surface ordering in both 3D projection modes.

Open [tests/momentum.html](tests/momentum.html) to check on-demand rendering, display controls, shape information, 3D projection and picking, control-panel dismissal, automatic rotation, drag momentum, friction, cancellation, reduced motion, and frame-rate-independent damping.