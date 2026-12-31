// The app's alerts and dialogs, drawn in the listener's theme on Android and on the web.
import { useEffect, useSyncExternalStore } from 'react';
import {
  type AlertButton,
  type AlertOptions,
  AppState,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';

import { t } from './i18n';
import { useReducedMotion } from './components/Motion';
import { colourButtons, useDimmedButtons } from './platform/bars';

// React Native's Alert does nothing on the web, and on Android it is light or dark as the phone is,
// not as the theme: white over the night theme on a light phone.

type Dialog = {
  id: number;
  title: string;
  message: string | undefined;
  buttons: AlertButton[];
  onDismiss: (() => void) | undefined;
};

// The first one shows; one asked for meanwhile waits for its turn, so none is lost.
let queue: readonly Dialog[] = [];
let lastId = 0;
const listeners = new Set<() => void>();

function set(next: readonly Dialog[]) {
  queue = next;
  for (const listener of listeners) listener();
}

/** Answers a dialog without a choice: its cancel button, its only button, or `onDismiss`. */
function dismiss({ buttons, onDismiss }: Dialog) {
  const button =
    buttons.find((b) => b.style === 'cancel') ?? (buttons.length === 1 ? buttons[0] : undefined);
  if (button) button.onPress?.();
  else onDismiss?.();
}

/**
 * `Alert.alert` in the app's own theme. Back or a tap outside presses the cancel button, or the only
 * button there is; without either it calls `onDismiss`.
 */
export function showAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions,
): void {
  const list = buttons && buttons.length > 0 ? buttons : [{ text: t('OK') }];
  lastId += 1;
  const dialog: Dialog = {
    id: lastId,
    title,
    message,
    buttons: list,
    onDismiss: options?.onDismiss ?? undefined,
  };
  // Asked with no screen to draw on, as when a car plays with the app closed: it would show the next
  // time the app opens, long after what it asks about.
  if (listeners.size === 0 && AppState.currentState !== 'active') {
    dismiss(dialog);
    return;
  }
  // The same question again, such as a car that connects twice, takes the older one's place.
  const same = (other: Dialog) => other.title === title && other.message === message;
  const older = queue.filter(same);
  set([...queue.filter((other) => !same(other)), dialog]);
  older.forEach(dismiss);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Mounted once at the root; draws the open dialog. */
export function DialogHost() {
  const dialog = useSyncExternalStore(
    subscribe,
    () => queue[0] ?? null,
    () => null,
  );
  const reduced = useReducedMotion();
  // The screen is gone: what still waits was asked by it.
  useEffect(
    () => () => {
      const waiting = queue;
      set([]);
      waiting.forEach(dismiss);
    },
    [],
  );
  useDimmedButtons(dialog !== null);
  if (!dialog) return null;
  const answer = (act: () => void) => {
    // A second tap while it fades must not press for the next one.
    if (queue[0]?.id !== dialog.id) return;
    set(queue.slice(1));
    act();
  };
  const close = () => answer(() => dismiss(dialog));

  return (
    <Modal
      // A new one for each dialog, so a screen reader moves into it and reads its name.
      key={dialog.id}
      transparent
      animationType={reduced ? 'none' : 'fade'}
      visible
      onRequestClose={close}
      onShow={colourButtons}
      aria-label={dialog.title}
    >
      <View className="flex-1 items-center justify-center bg-black/60 px-6 py-12">
        {/* A sibling behind the dialog, not its parent: a button can't hold the dialog's buttons. */}
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel={t('Close')}
          className="absolute inset-0"
        />
        <View
          accessibilityRole="alert"
          className="max-h-full w-full max-w-sm gap-3 rounded-2xl border border-line bg-raised p-5"
        >
          <Text accessibilityRole="header" className="text-section font-semibold text-paper">
            {dialog.title}
          </Text>
          {dialog.message !== undefined && dialog.message !== '' && (
            // A long list of reasons, or large text, scrolls so the buttons stay in reach.
            <ScrollView className="shrink grow-0">
              <Text className="text-soft">{dialog.message}</Text>
            </ScrollView>
          )}
          <View className="flex-row flex-wrap justify-end gap-2 pt-2">
            {dialog.buttons.map((button, index) => (
              <Pressable
                key={`${button.text ?? ''} ${index}`}
                onPress={() => answer(() => button.onPress?.())}
                accessibilityRole="button"
                className="min-h-12 justify-center rounded-full px-4 active:bg-line"
              >
                <Text
                  className={`font-semibold ${
                    button.style === 'destructive'
                      ? 'text-danger'
                      : button.style === 'cancel'
                        ? 'text-muted'
                        : 'text-amber'
                  }`}
                >
                  {button.text ?? 'OK'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}
