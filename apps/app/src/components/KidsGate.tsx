// Closes the grown-ups' screens to a kids profile, however they were opened.
import { useRouter } from 'expo-router';
import { type ReactNode, useMemo } from 'react';
import { View } from 'react-native';

import { t } from '../i18n';
import { useLibrary } from '../player';
import { activeProfile, profileId } from '../profile';
import { CLOSED_TO_KIDS } from '../routes';
import { EmptyState } from './EmptyState';

/** A root screen, or a line instead of it when a kids profile opened one for grown-ups. */
export function KidsGate({ name, children }: { name: string; children: ReactNode }) {
  const router = useRouter();
  // Draws again when the listener changes.
  useLibrary();
  // Decided when the screen opens: a grown-up who turns their own profile into a kids one on its
  // page can still turn it back there.
  const closed = useMemo(
    () => CLOSED_TO_KIDS.has(name) && activeProfile()?.kids === true,
    [name, profileId],
  );
  if (!closed) return children;
  return (
    <View className="flex-1 justify-center bg-night p-8">
      <EmptyState
        title={t('Ask a grown-up to open this.')}
        action={{
          label: t('Back'),
          onPress: () => (router.canGoBack() ? router.back() : router.replace('/')),
        }}
      />
    </View>
  );
}
