// The JavaScript API of `@lelap/bars`: the colour of Android's navigation buttons.
import { requireOptionalNativeModule } from 'expo';

// Null in an older build that got this code over the air.
const native = requireOptionalNativeModule<{ setDark(on: boolean): void }>('LelapBars');

/** Light buttons for a dark ground, dark ones for a light, in every window that is open. */
export const setDark = (on: boolean): void => native?.setDark(on);
