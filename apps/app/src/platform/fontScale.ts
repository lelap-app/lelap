// How much larger than usual the listener wants text: on Android the phone's font scale.
import { useWindowDimensions } from 'react-native';

export const useFontScale = (): number => useWindowDimensions().fontScale;
