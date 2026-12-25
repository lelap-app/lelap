// One choice in a bottom sheet: an icon and a label.
import { Pressable, Text } from 'react-native';

import { useColors } from '../theme';
import { Icon, type IconName } from './Icon';

/** One choice in a bottom sheet: an icon and a label. */
export function SheetRow({
  icon,
  label,
  onPress,
  danger = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="min-h-12 flex-row items-center gap-3 rounded-lg px-2 py-3 active:bg-line"
    >
      <Icon name={icon} size={22} color={danger ? colors.danger : colors.soft} />
      <Text className={danger ? 'text-danger' : 'text-paper'}>{label}</Text>
    </Pressable>
  );
}
