// The web has no navigation buttons to colour: the same API as on Android, doing nothing.
import type * as Phone from './bars';

export const colourButtons: typeof Phone.colourButtons = () => undefined;
export const useAppButtons: typeof Phone.useAppButtons = () => undefined;
export const useDimmedButtons: typeof Phone.useDimmedButtons = () => undefined;
export const useCarButtons: typeof Phone.useCarButtons = () => undefined;
