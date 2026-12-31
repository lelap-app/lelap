// Android's navigation buttons, coloured for the theme on the screen and not the phone's dark mode.
import { setDark } from '@lelap/bars';
import { useEffect } from 'react';

// The app's theme, and car mode's while it is open, which may be the other way round. True is dark.
let app: boolean | null = null;
let car: boolean | null = null;
// How many dialogs are up: the dimmed screen behind the buttons is dark in every theme.
let dimmed = 0;

/** Colours the buttons again: a window that has just opened has React Native's own choice. */
export function colourButtons(): void {
  const dark = dimmed > 0 ? true : (car ?? app);
  if (dark !== null) setDark(dark);
}

/** The app's theme, from its root. */
export function useAppButtons(dark: boolean): void {
  useEffect(() => {
    app = dark;
    colourButtons();
  }, [dark]);
}

/** While a dialog is up in the middle of the dimmed screen. */
export function useDimmedButtons(up: boolean): void {
  useEffect(() => {
    if (!up) return;
    dimmed += 1;
    colourButtons();
    return () => {
      dimmed -= 1;
      colourButtons();
    };
  }, [up]);
}

/** Car mode's theme, while it is open. */
export function useCarButtons(dark: boolean): void {
  useEffect(() => {
    car = dark;
    colourButtons();
    return () => {
      car = null;
      colourButtons();
    };
  }, [dark]);
}
