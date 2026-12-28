// One way to go on, such as where books come from: an icon, a name and a line about it.
import { Pressable, Text, View } from 'react-native';

import { useColors } from '../theme';
import { Icon, type IconName } from './Icon';

export function Choice({
  icon,
  title,
  detail,
  onPress,
}: {
  icon: IconName;
  title: string;
  detail: string;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="min-h-12 flex-row items-center gap-4 rounded-xl border border-line p-4 active:bg-raised"
    >
      <Icon name={icon} color={colors.amber} />
      <View className="flex-1 gap-1">
        <Text className="text-body font-semibold text-paper">{title}</Text>
        <Text className="text-detail text-soft">{detail}</Text>
      </View>
      <Icon name="forward" size={20} color={colors.muted} />
    </Pressable>
  );
}
