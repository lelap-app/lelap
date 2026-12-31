# @lelap/bars

Colours Android's three navigation buttons for what Lelap shows. Its theme needn't match the phone's
dark mode, and the buttons were lost on a sheet when it didn't.

- React Native chooses by the phone's dark mode, once, when a window opens. A sheet is a window of its
  own, so `setDark` colours every window the app has open, and the app calls it again when one opens.
- Android 10 and up. Before that the buttons stay as React Native made them.
- No permissions, nothing stored. A build without the module leaves the buttons as they were.

`apps/app/src/platform/bars.ts` says which ground is showing: the theme's, car mode's while that is
open, or the dimmed screen behind a dialog. The web has no such buttons (`bars.web.ts`).
