# Microspot Frontend Design System (binding spec)

> Approved by Amjad 2026-07-15 — this is the binding reference for colors, fonts and SCSS
> structure in both frontends (map app + dashboard). Applied incrementally per CLAUDE.md §4-b,
> with path adaptations for the actual Nx structure (listed at the end of the file). The
> original text below is verbatim.

---

Frontend Design System, SCSS and Typography Requirements

Apply these requirements to the Angular frontend in addition to the main project architecture document.

## 1. SCSS architecture

Create the following centralized styling structure, unless the architecture document specifies an equivalent structure:

frontend/src/styles/
- _tokens.scss
- _theme.scss
- _typography.scss
- _mixins.scss
- _utilities.scss
- _index.scss

Use modern Sass `@use` and `@forward`. Do not use deprecated `@import`.

Every Angular component must have its own `.component.scss` file for component-specific styles. Shared styles must be placed in the appropriate shared SCSS file. Do not duplicate colors, typography, spacing or reusable component styles.

## 2. Brand colors

- Primary: `#2A6AFE`
- Primary hover: `#1959E6`
- Soft accent for text and icons: `#8FB0FF`
- Selected background: `rgba(42, 106, 254, 0.08)`
- Text selection: `rgba(42, 106, 254, 0.18)`
- Focus glow: `rgba(42, 106, 254, 0.09)`
- Selected border: `rgba(42, 106, 254, 0.24)`
- Strong selected border: `rgba(42, 106, 254, 0.26)`
- Text on primary buttons: `#FFFFFF`

Use the primary color only for primary actions, active navigation, selected states, focus indicators and selected map markers. Use the darker primary color for hover. Use the soft accent only for small text and icons. Secondary controls should use neutral hover colors.

## 3. Surfaces, text and borders

Dark surfaces:
- Page: `#0D1014`
- Panels/cards: `#15191E`
- Inputs/controls: `#101419`
- Table header: `#14191E`
- Map controls: `#171C21`
- Neutral hover: `#1D2329`
- Map fallback: `#10161B`
- 3D buildings: `#26323A`

Glass surfaces:
- Standard glass: `rgba(13, 14, 18, 0.88)`
- Heavy glass: `rgba(20, 24, 29, 0.95)`
- Drawer: `rgba(16, 20, 24, 0.92)`
- Full-screen panel: `rgba(16, 20, 24, 0.97)`
- Modal overlay: `rgba(4, 6, 8, 0.74)`

Use `backdrop-filter: blur(...)` for glass surfaces and provide a solid fallback.

Text:
- Primary: `#F2F4F6`
- Secondary: `#9CA6B0`
- Muted: `#68737E`
- Section labels: `#65717D`
- Extra-muted: `#5E6974`
- Table headers: `#707C87`
- Placeholder: `#596570`
- Map attribution links: `#B5BEC6`

Borders:
- Subtle: `rgba(224, 232, 238, 0.09)`
- Strong: `rgba(224, 232, 238, 0.17)`
- Hover: `#4A545E`
- Strong hover: `#4B5560`
- Drag handle: `#404952`

Status colors:
- Success/live: `#52C98B`; background: `rgba(82, 201, 139, 0.11)`
- Warning/modified: `#EFB357`; background: `rgba(239, 179, 87, 0.11)`
- Error/danger: `#EE6D5F`; background: `rgba(238, 109, 95, 0.11)`

## 4. Data visualization colors

Vehicle palette:
`Black #111111`, `White #D9D9D9`, `Gray #808080`, `Red #C81E1E`, `Green #28A03C`, `Blue #2850C8`, `Yellow #E6DC32`, `Orange #E68C28`, `Purple #823CAA`, `Pink #E682B4`, `Brown #785032`, `Beige #D2BE96`.

Map and sidebar layers:
`Cameras/Buildings #B8763A`, `Fake cameras #8A6E9E`, `People #3E7CB1`, `Recordings #A3543F`, `Detections #2F8F5B`, `Roads #6E7D8C`, `Category 0 #5E8C5A`, `Category 1 #C2884B`, `Category 2 #4E8F86`, `Category 3 #C2A24B`, `Category 4 #96694F`, `Category 5 #7C7264`, `Category 6 #8F5526`.

If visualization colors are required in TypeScript, define them once in a typed shared constant such as `frontend/src/app/core/constants/color-palette.constants.ts`. Do not duplicate them across TypeScript and SCSS.

## 5. Typography system

Font families:
- English UI: `"DM Sans", Arial, sans-serif`
- Arabic UI: `"IBM Plex Sans Arabic", Tahoma, Arial, sans-serif`
- Technical values: `"JetBrains Mono", "SFMono-Regular", Consolas, monospace`
- Display font: `DM Sans`
- Remove Fraunces unless it has a specific approved use.

Supported weights: `400`, `500`, `600`, `700`.

Typography scale:
- Body: `14px / 1.5`, weight `400`
- Main heading and modal heading: `18px / 26px`, weight `700`
- Topbar title: `15px / 22px`, weight `700`
- Sidebar heading: `13px / 20px`, weight `700`
- Sidebar items: `12.5px / 18px`, weight `400–500`
- Buttons and form controls: `11.5px / 16px`, weight `500–600`
- Table content: `11.5px / 17px`, weight `400`
- Labels and captions: `11px / 16px`, weight `500–600`
- Technical labels: `8.5–9.5px / 14px`, weight `500`
- Statistics: `21px / 28px`, weight `700`
- Loading product name: `27px / 34px`, weight `700`

Apply IBM Plex Sans Arabic automatically for Arabic or RTL content. Apply DM Sans for English. Arabic text must not use increased letter spacing. English uppercase micro-labels may use `0.10em–0.16em`. Use JetBrains Mono only for IDs, dates, coordinates, counters and technical values. Use `font-variant-numeric: tabular-nums` in tables.

Prefer self-hosted WOFF2 fonts under `frontend/src/assets/fonts/`. Use `font-display: swap`, load only required weights and preload only critical font files.

## 6. Implementation standards

Define semantic design tokens instead of naming tokens after raw colors. Components must not contain repeated hardcoded colors, arbitrary font sizes or inline styling.

Create reusable shared components for repeated buttons, filters, tables, dialogs, badges, status indicators and form controls. Split very large HTML templates and component files into logical container and presentational components.

Ensure responsive text wrapping, correct RTL behavior, WCAG AA contrast, keyboard focus visibility and equivalent Arabic/English visual hierarchy.

Preserve existing behavior while refactoring. Do not make unrelated visual or functional changes without explaining them first.

After implementation, provide a summary of files changed, tokens introduced, duplicated styles removed, shared components created and any remaining hardcoded values.

---

## Path adaptations for the Nx structure (binding at implementation time)

The project is an Nx workspace with two apps and a shared library — there is no `frontend/src/`. The approved equivalents:

| In the spec | Our equivalent |
|---|---|
| `frontend/src/styles/` | `frontend/libs/micropolis/src/styles/` (serves both apps via `@use`) |
| `frontend/src/app/core/constants/color-palette.constants.ts` | `frontend/libs/micropolis/src/lib/config/color-palette.constants.ts` |
| `frontend/src/assets/fonts/` | `frontend/shared-assets/fonts/` (included in both apps' builds) |

Tokens are emitted as CSS custom properties on `:root` (semantic `--ms-*` names) so that
existing components keep working and values change from a single place. The current font
(Poppins) is replaced per section 5. What does NOT change: the fixed §4-b rules
(non-standalone NgModules, BaseComponent(injector), the imperative controllers, mapbox-gl 3.8.0).
