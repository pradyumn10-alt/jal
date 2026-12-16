# Option B, Fluid Interactive Specification

The reference board is [jal-design-system-option-b.png](jal-design-system-option-b.png). Implementation notes:

| Spec | Where it lives | How it matches |
| --- | --- | --- |
| Wordmark: lowercase **jal** in white, rounded sans, glossy cyan drop on the left | `assets/brand/logo.svg`, `assets/brand/drop.svg`, site header, desktop bar | Nunito (rounded sans, SIL OFL) at weight 800, letter-spacing tightened, text lowercase. The drop sits to the left of the word. |
| Sharp tip, 0px hotspot, click point (0,0) | `assets/pointer/jal-pointer.js` | The tip is the origin of `drawJalCursor`. On the website the tip is placed on `clientX` / `clientY` with no lag. |
| 45° tip and a 45° rest axis | `TIP` vectors and `REST_ANGLE` | The two straight edges leave the tip at ±22.5° from the axis, so the included angle is 45°. At rest the tail runs down-right, which puts the tip at the top-left of the glyph. A unit test checks the angle. |
| Fluid transition into a viscous teardrop | `traceDrop` | Straight edges for the arrow, then Bézier curves for the bulb. |
| Internal refraction and caustics | `fillDrop` | Linear gradient from Aqua Apex through Jal Cyan into Deep Water, a white inner ellipse, and two caustic strokes. |
| State 1 idle | `stateForSpeed` below 0.05 px/ms | Still drop, slight wobble, no trail. Reduced motion disables the wobble. |
| State 2 move | speed at least 0.05 | Stretch begins, droplet trail behind the tip. |
| State 3 velocity | speed at least 0.7, stretch capped at 1.4 | Elongated body plus spray droplets. |
| State 4 click | ripple ages | Two rings expand to a radius of 24px over 180ms ease-out. |
| State 5 hover | links and buttons | Concentric glow rings fade in over the same 180ms ease. |
| Velocity stretch 1.4× max | `MAX_STRETCH`, `stretchForSpeed` | Clamped. Covered by a unit test. |
| Click ripple radius 24px | `RIPPLE_RADIUS` | Both rings stop at 24px. |
| Transitions 180ms ease-out | `MOTION_MS`, `easeOut` | Flight to a target, stretch, angle, and hover all use this curve. CSS tokens repeat `180ms` and `ease-out`. |
| Aqua Apex `#00F6FF`, Jal Cyan `#00C2FF`, Deep Water `#004BFF`, Sea Glass `#58A6FF`, Midnight Canvas `#050914` | `PALETTE` and `assets/brand/theme.css` | A test fails if the stylesheet drifts from the pointer palette. |
| Midnight field, geometric grid, glass cards, thin cyan borders | `theme.css`, `web/src/styles.css`, desktop bar | Grid lines are Sea Glass at low opacity. Cards use a translucent fill, a 1px cyan border, and an inner highlight. |
| Same pointer on the site, the overlay, and the icons | `jal-pointer.js`, `assets/brand/favicon.svg`, `desktop/build/icon.png` | The site cursor and the desktop overlay call `drawJalCursor`. The app icon and favicon use the same drop, point up, as in the wordmark lockup. The explainer film and the step-by-step infographic are placeholders in v0.1. |
| `prefers-reduced-motion` and touch | `JalPointer`, `jal-pointer.css`, site CSS | Reduced motion keeps the tip exact, drops trail, spray, and wobble, and snaps the overlay instead of flying. Touch and coarse pointers never hide the system cursor. |

The logo drop is vertical, point up, because that is the lockup on the board. The cursor drop is the same geometry rotated onto the 45° axis so the hotspot sits at the top-left tip.
