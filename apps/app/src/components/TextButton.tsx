// Buttons inside rows: text buttons, row labels and toggles.
import { type Theme } from '@lelap/core';
import { createContext, useContext } from 'react';
import {
  Platform,
  Pressable,
  type PressableProps,
  Switch,
  type SwitchProps,
  Text,
} from 'react-native';

import { hint } from '../a11y';
import { useTheme } from '../theme';

/**
 * The role of a row that holds buttons of its own, such as the mini player with Play. Android
 * announces it as a button; the web leaves the role out, since a <button> can't hold another.
 */
export const ROW_BUTTON =
  Platform.OS === 'web' ? {} : ({ accessibilityRole: 'button' } as const satisfies PressableProps);

const TONE = { amber: 'text-amber', muted: 'text-muted', danger: 'text-danger' } as const;

/**
 * The label of the settings row a control sits in. A screen reader names a switch by it, and a
 * short button such as “Open” gets it as its hint, so “Open” is never said without its row.
 */
export const RowLabel = createContext<string | undefined>(undefined);

/**
 * The text kind of `Button`: a text-only button, such as “Open” at the end of a settings row. At least 48 points tall so a
 * finger finds it; `accessibilityLabel` names it when the text alone says too little.
 */
export function TextButton({
  text,
  onPress,
  disabled = false,
  tone = 'amber',
  accessibilityLabel,
  className = '',
  strong = false,
}: {
  text: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: keyof typeof TONE;
  accessibilityLabel?: string;
  className?: string;
  /** Semibold, for the button that answers yes beside a “Not now”. */
  strong?: boolean;
}) {
  const row = useContext(RowLabel);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      {...(accessibilityLabel === undefined ? {} : { accessibilityLabel })}
      {...hint(row)}
      // In a settings row the word sits flush with the row's end, like the switches and chevrons.
      className={`min-h-12 min-w-12 justify-center ${row === undefined ? 'items-center' : 'items-end'} ${className}`}
    >
      <Text className={`${disabled ? 'text-muted' : TONE[tone]}${strong ? ' font-semibold' : ''}`}>
        {text}
      </Text>
    </Pressable>
  );
}

// Android draws a switch 46 by 27 points and takes taps only there: a box a finger can hit, which
// takes no more room in its row.
const TARGET = { minHeight: 48, minWidth: 48, marginVertical: -10 } as const;

// Left alone, a switch is grey and teal, and an off one all but vanishes on the night theme: on
// Android its colours follow the phone's light or dark, not the theme. So the track is muted (5:1 on
// night) and turns to the accent when on. Android's thumb is wider than its track, so it takes the
// text's colour, which stands out from the background on every theme. The web's sits inside, and
// takes the background's on a light theme. The web's switch is 40 by 20, too small to hit, so there
// it is 48 by 24; `activeThumbColor` is the web's own prop for the thumb when on.
const themedSwitch = ({
  dark,
  colors,
}: Theme): Partial<SwitchProps> & { activeThumbColor?: string } => {
  const trackColor = { false: colors.muted, true: colors.amber };
  if (Platform.OS !== 'web') return { style: TARGET, trackColor, thumbColor: colors.paper };
  const thumbColor = dark ? colors.paper : colors.night;
  return { style: { height: 24 }, trackColor, thumbColor, activeThumbColor: thumbColor };
};

/** A switch named by its settings row, or by `accessibilityLabel` outside one. */
export function Toggle(props: SwitchProps) {
  const row = useContext(RowLabel);
  const label = props.accessibilityLabel ?? row;
  const theme = useTheme();
  return (
    <Switch
      {...themedSwitch(theme)}
      {...props}
      {...(label === undefined ? {} : { accessibilityLabel: label })}
    />
  );
}
