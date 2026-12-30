// A bottom sheet over a dimmed backdrop, or a dialog in the middle on a wide screen.
import { sideOfFold } from '@lelap/core';
import { createContext, type ReactNode, useContext } from 'react';
import {
  I18nManager,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n';
import { useFold, useWide } from '../layout';
import { colourButtons, useDimmedButtons } from '../platform/bars';
import { useColors } from '../theme';
import { Icon, type IconName } from './Icon';
import { useReducedMotion } from './Motion';

/** The side of a book fold a screen is on, so its sheets open there and not across the hinge. */
export const FoldSide = createContext<'first' | 'second'>('first');

/**
 * A bottom sheet over a dimmed backdrop; tapping the backdrop closes it. On a wide screen it is a
 * dialog in the middle instead, where a sheet rising from the bottom edge is far from the pointer.
 */
export function Sheet({
  visible,
  title,
  onClose,
  icon,
  children,
}: {
  visible: boolean;
  title: string;
  /** Drawn once beside the title, so the rows below don't each repeat it. */
  icon?: IconName;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const wide = useWide();
  useDimmedButtons(visible && wide);
  const colors = useColors();
  const side = useContext(FoldSide);
  const sideWidth = sideOfFold(useFold(), side, I18nManager.isRTL);
  // `start` and `end` follow the reading direction, as the panes do.
  const beside =
    sideWidth === null
      ? null
      : ({ width: sideWidth, alignSelf: side === 'first' ? 'flex-start' : 'flex-end' } as const);
  const text = (
    <Text accessibilityRole="header" className="text-section font-semibold text-paper">
      {title}
    </Text>
  );
  const heading =
    icon === undefined ? (
      <View className="pb-3">{text}</View>
    ) : (
      <View className="flex-row items-center gap-2 pb-3">
        <Icon name={icon} size={20} color={colors.amber} />
        {text}
      </View>
    );
  return (
    <Modal
      visible={visible}
      transparent
      animationType={reduced ? 'none' : wide ? 'fade' : 'slide'}
      onRequestClose={onClose}
      onShow={colourButtons}
      // The web reads the dialog by this name when focus moves into it.
      aria-label={title}
    >
      {/* A modal sits outside the activity's resize, so the sheet lifts itself above the keyboard. */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        style={{ flex: 1 }}
      >
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('Close')}
          className={wide ? 'absolute inset-0 bg-black/60' : 'flex-1 bg-black/60'}
        />
        {wide ? (
          <View
            pointerEvents="box-none"
            style={[{ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }, beside]}
            className="flex-1 items-center justify-center px-6"
          >
            <View className="max-h-full w-full max-w-[480px] rounded-2xl bg-raised px-4 pb-4 pt-4">
              {heading}
              {children}
            </View>
          </View>
        ) : (
          <View
            style={[{ paddingBottom: insets.bottom + 12 }, beside]}
            className="max-h-[70%] rounded-t-2xl bg-raised px-4 pt-4"
          >
            {heading}
            {children}
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
