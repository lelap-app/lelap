// The five tabs and their bar: Home, Discover, Search, Podcasts and Library.
import { needsFirstStart, tabLabelScale } from '@lelap/core';
import { Redirect } from 'expo-router';
import { BottomTabBar, Tabs } from 'expo-router/js-tabs';
import { useState } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../../src/i18n';
import { useAddons } from '../../src/addons';
import { db } from '../../src/db';
import { profileId } from '../../src/profile';
import { useSourceCacheAddons } from '../../src/availability';
import { Icon, type IconName } from '../../src/components/Icon';
import { MiniPlayer } from '../../src/components/MiniPlayer';
import { StillScreen } from '../../src/components/StillScreen';
import { useFontScale } from '../../src/platform/fontScale';
import { endNav, startNav } from '../../src/navTiming';
import { useWide } from '../../src/layout';
import { useColors } from '../../src/theme';

// React Navigation's tab bar is 49 points tall whatever the font size; this much more per
// step of the system font scale keeps the labels whole at the largest sizes.
const TAB_BAR = 49;
const LABEL_GROWTH = 16;
// The web squeezes the label to 10 of its 12 points in a 49-point bar, cutting off the y of
// Library; a little more room keeps it whole.
const WEB_EXTRA = Platform.OS === 'web' ? 4 : 0;

// The bar's own label sizes, below the icon and beside it. A label below has a fifth of the window.
const LABEL = { below: 10, beside: 13, besideLine: 24 };

const ICONS: Record<string, IconName> = {
  index: 'home',
  discover: 'discover',
  search: 'search',
  podcasts: 'podcast',
  library: 'library',
};

export default function TabsLayout() {
  const colors = useColors();
  useSourceCacheAddons(useAddons());
  const { width, height } = useWindowDimensions();
  const fontScale = useFontScale();
  const insets = useSafeAreaInsets();
  // On a tablet or a laptop the tabs become a rail along the start edge.
  const wide = useWide();
  // Asked once as the tabs open: a device with nothing in it starts with the welcome (M82).
  const [firstStart] = useState(() => needsFirstStart(db, profileId));
  const tall =
    (fontScale > 1 || WEB_EXTRA > 0) && !wide
      ? {
          height:
            Math.round(TAB_BAR + WEB_EXTRA + LABEL_GROWTH * Math.max(0, fontScale - 1)) +
            insets.bottom,
        }
      : {};
  const beside = width > height || width >= 768;
  const label =
    Platform.OS === 'web'
      ? ({
          tabBarLabelPosition: beside ? 'beside-icon' : 'below-icon',
          tabBarLabelStyle: beside
            ? { fontSize: LABEL.beside * fontScale, lineHeight: LABEL.besideLine * fontScale }
            : { fontSize: LABEL.below * tabLabelScale(width, fontScale) },
        } as const)
      : ({
          // The size is worked out here, so Android doesn't scale it once more.
          tabBarAllowFontScaling: false,
          tabBarLabelStyle: { fontSize: LABEL.below * tabLabelScale(width, fontScale) },
        } as const);
  if (firstStart) return <Redirect href="/welcome" />;
  return (
    <Tabs
      tabBar={(props) =>
        // On a wide screen the root layout draws the rail beside every screen instead (M149).
        wide ? null : (
          <View>
            <MiniPlayer inset={false} />
            <BottomTabBar {...props} />
          </View>
        )
      }
      // Tabs behind the one in front hold still (M151); switching is timed from the tap.
      screenLayout={({ children }) => <StillScreen>{children}</StillScreen>}
      screenListeners={({ route }) => ({
        tabPress: () => startNav(route.name),
        focus: () => endNav(route.name),
      })}
      screenOptions={({ route }) => ({
        headerShown: false,
        sceneStyle: { backgroundColor: colors.night },
        tabBarStyle: { backgroundColor: colors.raised, borderTopColor: colors.line, ...tall },
        ...label,
        tabBarActiveTintColor: colors.amber,
        tabBarInactiveTintColor: colors.muted,
        tabBarIcon: ({ color }) => (
          <Icon name={ICONS[route.name] ?? 'home'} color={String(color)} />
        ),
      })}
    >
      <Tabs.Screen name="index" options={{ title: t('Home') }} />
      <Tabs.Screen name="discover" options={{ title: t('Discover') }} />
      <Tabs.Screen name="search" options={{ title: t('Search') }} />
      <Tabs.Screen name="podcasts" options={{ title: t('Podcasts') }} />
      <Tabs.Screen name="library" options={{ title: t('Library') }} />
    </Tabs>
  );
}
