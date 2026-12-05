# TerraQuest — Neo-Expedition 2.0

## Identity
TerraQuest pairs editorial destination photography with a calm, map-inspired field-guide interface. Feather icons, generous breathing room, and bento-like destination features distinguish it from generic booking dashboards.

## Semantic colours
Dark: background `#090D0B`, surface `#101713`, elevated `#1A2420`, lime accent `#D4FA75`, forest accent surface `#25382C`, primary text `#F5F3EB`, secondary text `#A3B5A5`, muted text `#77867D`, border `#2A3930`.

Light: background `#F6F5EF`, surface `#FFFFFF`, secondary surface `#EAEFE7`, action green `#214D38`, lime accent `#C9F36A`, primary text `#14251C`, secondary text `#53685B`, border `#DCE4D9`.

The theme tokens also define success, warning, error, and offline states. Selected controls use theme-specific accent surfaces and accessible foregrounds.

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
