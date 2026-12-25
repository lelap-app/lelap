// The root layout: database, theme, language and profile before any screen, and the hosts mounted
// once.
import '../global.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { I18nManager, Platform, Text, View } from 'react-native';

import { AddonReviewHost } from '../src/addonReview';
import { currentLanguage, subscribeLanguage } from '../src/i18n';
import { DialogHost } from '../src/dialog';
import { useReducedMotion } from '../src/components/Motion';
import { SandboxHost } from '../src/sandbox/SandboxHost';
import { queryClient, syncAddonsNow } from '../src/addons';
import { listProfiles } from '@lelap/core';

import { db, useDbReady } from '../src/db';
import { startDiagnostics } from '../src/diagnostics';
import { ProfilePicker } from '../src/components/ProfilePicker';
import { loadActiveProfile } from '../src/profile';
import { DeviceRunner } from '../src/devices';
import { DownloadSync } from '../src/downloads';
import { SilenceSync } from '../src/silences';
import { PlayerProvider, useLibrary } from '../src/player';
import { BadgeSourceProvider } from '../src/components/CoverBadges';
import { HandoffBanner } from '../src/components/HandoffBanner';
import { WebUpdateBanner } from '../src/components/WebUpdateBanner';
import { DetailPane } from '../src/components/DetailPane';
import { DragHost } from '../src/drag';
import { HingeSide } from '../src/components/HingeSide';
import { KidsGate } from '../src/components/KidsGate';
import { PlayerBelow, PlayerPane } from '../src/components/PlayerPane';
import { InstalledAppHost } from '../src/installed';
import { ShortcutsHost } from '../src/shortcuts';
import { PodcastSync } from '../src/podcasts';
import { ClipStop } from '../src/clips';
import { SyncRunner } from '../src/sync';
import { syncCatalogCovers } from '../src/catalogCovers';
import { updatePlainHttp } from '../src/plainHttp';
import { offerUpdateOnStart } from '../src/updates';
import { OtaRunner } from '../src/ota';
import { registerBackgroundRefresh } from '../src/background';
import { ThemeRoot, useTheme } from '../src/theme';
import { useFold, useWide } from '../src/layout';
import { Rail } from '../src/components/Rail';
import { StillScreen } from '../src/components/StillScreen';
import { endNav } from '../src/navTiming';
import { startupMark } from '../src/startup';
import { reopenOnTop, SCREENS, singularId } from '../src/routes';

/** Installs the default add-ons on first start and refreshes manifests on every start. */
function AddonSync() {
  const { refresh } = useLibrary();
  useEffect(() => {
    // After the add-ons load: their typed addresses are among the hosts plain http may reach.
    void syncAddonsNow().finally(() => {
      updatePlainHttp();
      refresh();
    });
    void offerUpdateOnStart();
    void registerBackgroundRefresh().catch(() => {});
  }, [refresh]);
  return null;
}

/** Keeps matched catalog covers on the phone after each library change (M80). */
function CatalogCoverSync() {
  const { version, refresh } = useLibrary();
  useEffect(() => syncCatalogCovers(refresh), [version, refresh]);
  return null;
}

const FLAT = { kind: 'none' } as const;

function screenOptions(name: (typeof SCREENS)[number], reduced: boolean) {
  if (name === 'player')
    return { presentation: 'modal', animation: reduced ? 'none' : 'slide_from_bottom' } as const;
  if (name === 'who') return { presentation: 'modal' } as const;
  if (name === 'car') return { animation: reduced ? 'none' : 'fade' } as const;
  return {};
}

export default function RootLayout() {
  const { ready, error } = useDbReady();
  // Text is read at render time, so a new language (a switch, or another profile) redraws it all.
  const language = useSyncExternalStore(subscribeLanguage, currentLanguage, currentLanguage);
  const reduced = useReducedMotion();
  const theme = useTheme();
  // A new language draws the screens again; a new theme draws in place (M117).
  const look = language;
  const pathname = usePathname();
  const hinge = useFold();
  const wide = useWide();
  // The full-screen player and car mode cover the whole window, across the hinge.
  const fold = pathname === '/player' || pathname === '/car' ? FLAT : hinge;
  // Before anything reads or saves: the profile this device used last.
  const profileLoaded = useMemo(() => {
    if (ready) loadActiveProfile();
    return ready;
  }, [ready]);
  // “Who's listening?” at launch, only when there is more than one profile. Until it is answered
  // no screen is drawn, so nothing under it can be read, reached or opened by a link as whoever
  // listened last; the screen a link asked for opens after the choice.
  const asks = useMemo(() => profileLoaded && listProfiles(db).length > 1, [profileLoaded]);
  const [picked, setPicked] = useState(false);
  const choosing = asks && !picked;
  useEffect(() => {
    if (!ready) return;
    startupMark('root-ready');
    startDiagnostics();
  }, [ready]);

  if (error) {
    return (
      <View className="flex-1 justify-center bg-night p-6">
        <Text className="text-danger" accessibilityLiveRegion="assertive">
          Lelap could not open its library: {error.message}
        </Text>
      </View>
    );
  }
  if (!ready || !profileLoaded) return <View className="flex-1 bg-night" />;

  return (
    <ThemeRoot>
      <QueryClientProvider client={queryClient}>
        <PlayerProvider>
          <AddonSync />
          <DownloadSync />
          <SilenceSync />
          <PodcastSync />
          <CatalogCoverSync />
          <ClipStop />
          <SyncRunner />
          <OtaRunner />
          <DeviceRunner />
          {/*
            On a wide screen the player stands at the end, beside whichever screen is open, with
            a book's page between them on a very wide one. Around a foldable's hinge the hinge
            splits them instead, and nothing is drawn under it (M113).
          */}
          <BadgeSourceProvider>
            <View
              className={`flex-1 bg-night ${fold.kind === 'tabletop' ? 'flex-col' : 'flex-row'}`}
            >
              <View
                // Always a width or a height, never `flex: 1`: React Native keeps a flex basis it
                // worked out before, so a flip phone opened flat got its old height as the width.
                style={
                  fold.kind === 'book'
                    ? { width: I18nManager.isRTL ? fold.width - fold.end : fold.start }
                    : fold.kind === 'tabletop'
                      ? { height: fold.start }
                      : { width: 0, flexGrow: 1, flexShrink: 1 }
                }
              >
                <View className="flex-1 flex-row">
                  {wide && !choosing && <Rail key={look} />}
                  <View className="flex-1">
                    <HingeSide fold={fold} side="first">
                      <Stack
                        key={look}
                        // A browser moves a page that is open already; Android opens it anew.
                        {...(Platform.OS === 'web' ? {} : { UNSTABLE_router: reopenOnTop })}
                        // A screen under a pushed one holds still (M151); a timed move ends here.
                        screenLayout={({ children, route }) =>
                          choosing ? (
                            <View className="flex-1 bg-night" />
                          ) : (
                            <KidsGate name={route.name}>
                              <StillScreen>{children}</StillScreen>
                            </KidsGate>
                          )
                        }
                        screenListeners={({ route }) => ({ focus: () => endNav(route.name) })}
                        screenOptions={{
                          headerShown: false,
                          contentStyle: { backgroundColor: theme.colors.night },
                          ...(reduced ? { animation: 'none' } : {}),
                        }}
                      >
                        <Stack.Screen name="(tabs)" />
                        {SCREENS.map((name) => (
                          <Stack.Screen
                            key={name}
                            name={name}
                            dangerouslySingular={singularId}
                            options={screenOptions(name, reduced)}
                          />
                        ))}
                      </Stack>
                    </HingeSide>
                  </View>
                </View>
              </View>
              {fold.kind !== 'none' && (
                <View
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={
                    fold.kind === 'book'
                      ? { width: fold.end - fold.start }
                      : { height: fold.end - fold.start }
                  }
                />
              )}
              {!choosing && <DetailPane key={`detail ${look}`} />}
              <HingeSide fold={fold} side="second">
                {choosing ? null : fold.kind === 'tabletop' ? (
                  <PlayerBelow key={look} height={fold.height - fold.end} />
                ) : (
                  <PlayerPane key={look} />
                )}
              </HingeSide>
            </View>
          </BadgeSourceProvider>
          {!choosing && <ShortcutsHost key={look} />}
          <InstalledAppHost />
          <WebUpdateBanner />
          {!choosing && <HandoffBanner />}
          <DialogHost />
          <AddonReviewHost />
          <SandboxHost />
          {choosing && (
            <View className="absolute inset-0">
              <ProfilePicker atLaunch onPicked={() => setPicked(true)} />
            </View>
          )}
          <DragHost />
          <StatusBar style={theme.dark ? 'light' : 'dark'} />
        </PlayerProvider>
      </QueryClientProvider>
    </ThemeRoot>
  );
}
