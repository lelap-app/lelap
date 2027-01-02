// The storage overview: what Lelap keeps on the phone and the space left.
import { type DownloadEntry, getSettings, listDownloads } from '@lelap/core';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo } from 'react';
import { FlatList, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../src/i18n';
import { showAlert } from '../src/dialog';
import { EmptyState } from '../src/components/EmptyState';
import { BookCover, coverUri } from '../src/components/BookCover';
import { MiniPlayer } from '../src/components/MiniPlayer';
import { ScreenHeader } from '../src/components/ScreenHeader';
import { TextButton } from '../src/components/TextButton';
import { db } from '../src/db';
import {
  askNewParts,
  cancelDownload,
  deleteDownload,
  describeDownload,
  downloadError,
  lacksNewParts,
  startDownload,
  useDownloadStatuses,
} from '../src/downloads';
import { useFinishedDownloads } from '../src/finishedDownloads';
import { formatBytes } from '../src/format';
import * as native from '../src/platform/downloads';
import { useLibrary } from '../src/player';
import { profileId } from '../src/profile';
import { LIST_COLUMN } from '../src/layout';

/** Above each group, once some downloads are finished; without them the list has no groups. */
type Group = { group: 'finished' | 'other' };
type Row = Group | DownloadEntry;

const isGroup = (row: Row): row is Group => 'group' in row;

/** A group's title; Finished has the button that removes its downloads. */
function GroupTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-x-4 px-4 pb-1 pt-4">
      <Text accessibilityRole="header" className="shrink text-detail font-semibold text-soft">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** The storage overview: what Lelap keeps on the phone and the space left. */
export default function DownloadsScreen() {
  const insets = useSafeAreaInsets();
  const { version, refresh } = useLibrary();
  const statuses = useDownloadStatuses();
  // `version` is the signal to re-read the database.
  const entries = useMemo(() => listDownloads(db), [version]);
  const { finished, busy, remove } = useFinishedDownloads();
  const rows = useMemo<Row[]>(() => {
    if (finished.length === 0) return entries;
    const ids = new Set(finished.map((e) => e.bookId));
    const others = entries.filter((e) => !ids.has(e.bookId));
    return [
      { group: 'finished' },
      ...finished,
      ...(others.length > 0 ? [{ group: 'other' as const }, ...others] : []),
    ];
  }, [entries, finished]);
  const finishedBytes = finished.reduce((sum, e) => sum + e.bytesTotal, 0);
  const settings = useMemo(() => getSettings(db, profileId), [version]);
  const storage = useQuery({
    queryKey: ['storage', version, entries.length],
    queryFn: () => native.storage(),
    networkMode: 'always',
  });
  // Whether the browser keeps its storage when the disk runs low; Android always does.
  const kept = useQuery({
    queryKey: ['storage-kept', version],
    queryFn: native.storageKept,
    networkMode: 'always',
  });

  const act = (task: () => Promise<void>) =>
    void task()
      .catch((error: unknown) =>
        showAlert(t('Download'), error instanceof Error ? error.message : String(error)),
      )
      .finally(refresh);

  const showActions = (entry: DownloadEntry) => {
    if (lacksNewParts(entry)) return askNewParts(entry, act);
    const remove = {
      text: entry.state === 'done' ? t('Remove download') : t('Cancel download'),
      style: 'destructive' as const,
      onPress: () =>
        act(() =>
          entry.state === 'done' ? deleteDownload(entry.bookId) : cancelDownload(entry.bookId),
        ),
    };
    const buttons =
      entry.state === 'failed'
        ? [
            remove,
            { text: t('Try again'), onPress: () => act(() => startDownload(entry.bookId, null)) },
          ]
        : [remove];
    showAlert(entry.title, downloadError(entry.error) ?? undefined, [
      { text: t('Close'), style: 'cancel' },
      ...buttons,
    ]);
  };

  const used = storage.data?.usedBytes ?? 0;
  const total = storage.data?.totalBytes ?? 0;

  return (
    <View className="flex-1 bg-night">
      <FlatList
        data={rows}
        keyExtractor={(row) => (isGroup(row) ? row.group : row.bookId)}
        contentContainerStyle={{ ...LIST_COLUMN, paddingTop: insets.top + 8, paddingBottom: 24 }}
        ListHeaderComponent={
          <View className="px-4 pb-4">
            <ScreenHeader title={t('Downloads')} />
            <View className="gap-4">
              {storage.data && (
                <View className="gap-2">
                  <Text className="text-body text-soft">
                    {Platform.OS === 'web'
                      ? t('Lelap uses {used} · {free} free in this browser', {
                          used: formatBytes(used),
                          free: formatBytes(storage.data.freeBytes),
                        })
                      : t('Lelap uses {used} · {free} free on this phone', {
                          used: formatBytes(used),
                          free: formatBytes(storage.data.freeBytes),
                        })}
                  </Text>
                  <View className="h-2 flex-row overflow-hidden rounded-full bg-line">
                    <View
                      style={{
                        width: `${total > 0 ? ((total - storage.data.freeBytes) / total) * 100 : 0}%`,
                      }}
                      className="h-2 bg-soft"
                    />
                  </View>
                </View>
              )}
              {native.RULES_APPLY ? (
                <Text className="text-detail text-muted">
                  {`${[
                    settings.downloadOnWifiOnly
                      ? t('Only on Wi-Fi')
                      : t('On Wi-Fi and mobile data'),
                    settings.downloadWhileChargingOnly ? t('only while charging') : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}. ${t('Change this in Settings.')}`}
                </Text>
              ) : kept.data === false ? (
                <View className="flex-row items-center gap-4">
                  <Text className="flex-1 text-detail text-muted">
                    {t(
                      'The browser may clear downloads when its disk runs low. Ask it to keep them, or install Lelap.',
                    )}
                  </Text>
                  <TextButton
                    text={t('Keep')}
                    onPress={() => void native.keepStorage().then(() => kept.refetch())}
                  />
                </View>
              ) : kept.data ? (
                <Text className="text-detail text-muted">
                  {t(
                    'Downloads stay in this browser until you remove them. They download while Lelap is open.',
                  )}
                </Text>
              ) : null}
            </View>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            lori
            title={t('No downloads yet')}
            body={t(
              'Downloaded books play without a connection. Download one from its page or from the Library.',
            )}
          />
        }
        renderItem={({ item: entry }) => {
          if (isGroup(entry)) {
            return entry.group === 'finished' ? (
              <GroupTitle title={t('Finished')}>
                <TextButton
                  text={
                    finishedBytes > 0
                      ? t('Remove these ({size})', { size: formatBytes(finishedBytes) })
                      : t('Remove these')
                  }
                  disabled={busy}
                  onPress={remove}
                />
              </GroupTitle>
            ) : (
              <GroupTitle title={t('Other downloads')} />
            );
          }
          const view = describeDownload(entry, statuses.get(entry.bookId), settings);
          return (
            <Pressable
              onPress={() => showActions(entry)}
              accessibilityRole="button"
              className="flex-row items-center gap-3 px-4 py-2 active:bg-raised"
            >
              <BookCover uri={coverUri(entry)} title={entry.title} size={56} />
              <View className="flex-1 gap-1">
                <Text numberOfLines={2} className="text-body text-paper">
                  {entry.title}
                </Text>
                <Text
                  numberOfLines={2}
                  className={`text-detail ${view.failed ? 'text-danger' : 'text-muted'}`}
                >
                  {view.label}
                </Text>
                {view.progress !== null && (
                  <View className="h-1 overflow-hidden rounded-full bg-line">
                    <View style={{ width: `${view.progress * 100}%` }} className="h-1 bg-amber" />
                  </View>
                )}
              </View>
            </Pressable>
          );
        }}
      />
      <MiniPlayer />
    </View>
  );
}
