# TerraQuest — Atlas Glass

## Identity
TerraQuest pairs destination photography with a locally bundled, geographically accurate world map and translucent field-guide surfaces. Feather icons, restrained emerald/lime accents, and generous breathing room distinguish it from generic booking dashboards.

## Semantic colours
Dark: ocean `#031722`, navy overlay `rgba(3,23,34,0.48)`, glass surface `rgba(7,31,44,0.9)`, raised glass `rgba(18,70,83,0.84)`, emerald accent `#22C55E`, lime highlight `#D4FA75`, primary text `#F5F8FA`, secondary text `#B8CBD3`.

Light: pale ocean `#DCECF0`, translucent ice overlay `rgba(234,244,247,0.58)`, glass surface `rgba(250,253,254,0.93)`, action green `#176B45`, primary text `#102B37`, secondary text `#385B68`.

The theme tokens also define success, warning, error, and offline states. Selected controls use theme-specific accent surfaces and accessible foregrounds. A darkened overlay is applied independently of the bundled map image so text is never faded with its background.

## Atlas background and glass surfaces
`AtlasBackground` renders a bundled Natural Earth map texture behind app screens. It is hidden on the functional Atlas and full-screen TerraReels routes. Cards, search fields, secondary buttons, and the floating bottom tab bar use shared translucent theme surfaces; the map layer never intercepts touches. The map data is public domain; see [image attributions](./image-attributions.md).

## Typography
- Headings: Space Grotesk
- Body and navigation: Manrope
- Coordinates and compact data: IBM Plex Mono

Expo Web loads these font families from Google Fonts; offline web sessions and native builds use platform-safe system fallbacks. Native font files are not bundled.

## Spacing, shape, and responsive layout
Spacing uses 4, 8, 12, 16, 20, 24, 32, 40, 48, and 64. Corner radii use 8, 14, 20, 24, and 28, with pills reserved for chips and status markers.

Responsive breakpoints are 768px and 1200px. Desktop navigation uses a 252px expedition sidebar; content is centered and capped to avoid stretched layouts.

## Interaction and accessibility
Touch targets remain at least 44 points on iOS and 48 dp on Android where practical. Controls retain accessible names, roles, selected states, and visible status labels. Search, navigation, favourites, filtering, and map destinations keep their existing behavior across responsive layouts.
