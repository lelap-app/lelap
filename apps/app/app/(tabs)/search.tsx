// The Search tab: the library and the add-ons' search catalogs.
import {
  addonLabels,
  APP_PROTOCOL_VERSION,
  fetchCatalog,
  type LibraryBook,
  librarySearch,
  listBooksFrom,
  listSeries,
  onDevice,
  searchCatalogs,
  type Series,
  unhideBooks,
} from '@lelap/core';
import type { MetaPreview } from '@lelap/sdk';
import { useQueries } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import { useRouter } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, SectionList, Text, type TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../../src/i18n';
import { BookActions } from '../../src/components/BookActions';
import { BookRow } from '../../src/components/BookRow';
import { EmptyState } from '../../src/components/EmptyState';
import { SeriesRow } from '../../src/components/SeriesRow';
import { TextButton } from '../../src/components/TextButton';
import { type UndoNotice, UndoBar } from '../../src/components/UndoBar';
import { db } from '../../src/db';
import { bookReader } from '../../src/libraryBooks';
import { openBook } from '../../src/openBook';
import { useLibrary } from '../../src/player';
import { activeProfile, profileId } from '../../src/profile';
import { TextField } from '../../src/components/TextField';
import { addonErrorText, addonQuery, SHOWN_TYPES, useAddons } from '../../src/addons';
import { useAskWhenVisible, useAvailability } from '../../src/availability';
import { MetaListRow } from '../../src/components/MetaCard';
import { openItem } from '../../src/navigation';
import { useSearchFocus } from '../../src/shortcuts';
import { LIST_COLUMN } from '../../src/layout';
import { useColors } from '../../src/theme';
import { TabHeader } from '../../src/components/TabHeader';

const DEBOUNCE_MS = 400;
/** How much of the library shows before “Show all”, so the add-ons' answers stay in reach. */
const LIBRARY_SHOWN = 6;

type Row =
  | { kind: 'series'; key: string; series: Series }
  | { kind: 'book'; key: string; book: LibraryBook }
  | { kind: 'more'; key: string; count: number }
  | { kind: 'item'; key: string; meta: MetaPreview };

export default function SearchScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const addons = useAddons();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const availability = useAvailability();
  const network = useNetworkState();
  const { version, refresh } = useLibrary();
  const kids = activeProfile()?.kids === true;
  const visible = useAskWhenVisible();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  useSearchFocus(input);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // The library is on the device: its answers follow every key, with no wait and no connection.
  const typed = text.trim();
  const searching = typed.length >= 2;
  // Built for the first search only; `version` is the signal to re-read the database.
  const inLibrary = useMemo(
    () =>
      searching
        ? librarySearch(
            listBooksFrom(db, profileId, bookReader.read(profileId), 'title'),
            listSeries(db, profileId, version),
          )
        : null,
    [searching, version],
  );
  const own = useMemo<Row[]>(() => {
    if (!inLibrary) return [];
    const found = inLibrary(typed);
    return [
      ...found.series.map((series): Row => ({ kind: 'series', key: `s ${series.key}`, series })),
      ...found.books.map((book): Row => ({ kind: 'book', key: `b ${book.id}`, book })),
    ];
  }, [inLibrary, typed]);
  // “Show all” holds for the search it was pressed in.
  const [allFor, setAllFor] = useState<string | null>(null);
  const ownShown: Row[] =
    allFor === typed || own.length <= LIBRARY_SHOWN + 1
      ? own
      : [...own.slice(0, LIBRARY_SHOWN), { kind: 'more', key: 'more', count: own.length }];
  const offline = network.isConnected === false;
  const [actionBook, setActionBook] = useState<LibraryBook | null>(null);
  const [notice, setNotice] = useState<UndoNotice | null>(null);
  const clearNotice = useCallback(() => setNotice(null), []);

  // One query per search catalog, so answers show as they come and a slow or dead add-on
  // never holds the others back.
  const refs = useMemo(() => searchCatalogs(addons, SHOWN_TYPES), [addons]);
  const labels = useMemo(() => {
    const names = addonLabels(addons);
    return new Map(addons.map((a, i) => [a.url, names[i] ?? a.manifest.name]));
  }, [addons]);
  const results = useQueries({
    queries: refs.map((ref) => ({
      ...addonQuery(
        ['search', APP_PROTOCOL_VERSION, query, ref.addon.url, ref.catalog.type, ref.catalog.id],
        (asking) =>
          fetchCatalog(asking, ref, { search: query }).then(
            (metas) => ({ metas, error: null as string | null }),
            (error: unknown) => ({
              metas: [],
              error: addonErrorText(error) ?? t('Search failed'),
            }),
          ),
      ),
      enabled: query.length >= 2,
    })),
  });

  const done = results.flatMap((r, i) => (r.data && refs[i] ? [{ ref: refs[i], ...r.data }] : []));
  const pending = query.length >= 2 && results.some((r) => r.isFetching);
  // Answers first, then the add-ons that failed.
  const answers = [
    ...done.filter((r) => r.metas.length > 0),
    ...done.filter((r) => r.error !== null),
  ].map((r) => ({
    key: `${r.ref.addon.url} ${r.ref.catalog.type} ${r.ref.catalog.id}`,
    title: labels.get(r.ref.addon.url) ?? r.ref.addon.manifest.name,
    error: r.error,
    data: r.metas.map((meta, i): Row => ({ kind: 'item', key: `${meta.id} ${i}`, meta })),
  }));
  const sections = [
    ...(ownShown.length > 0
      ? [{ key: 'library', title: t('Your library'), error: null, data: ownShown }]
      : []),
    ...answers,
  ];
  const asked = new Set(refs.map((r) => r.addon.url));
  const failed = new Set(done.filter((r) => r.error !== null).map((r) => r.ref.addon.url));
  const status =
    query.length < 2 || asked.size === 0
      ? null
      : pending
        ? t('Searching {addons}…', {
            addons: asked.size === 1 ? t('1 add-on') : t('{n} add-ons', { n: asked.size }),
          })
        : t('Searched your library and {addons}', {
            addons: asked.size === 1 ? t('1 add-on') : t('{n} add-ons', { n: asked.size }),
          }) + (failed.size > 0 ? ` · ${t('{n} answered', { n: asked.size - failed.size })}` : '');
  // Not while the add-ons are still to be asked for what was just typed.
  const nothing =
    searching &&
    typed === query &&
    !pending &&
    own.length === 0 &&
    done.length === refs.length &&
    done.every((r) => r.metas.length === 0 && !r.error);

  const openRow = useCallback((book: LibraryBook) => void openBook(router, book), [router]);
  const openSeries = useCallback(
    (series: Series) => router.push({ pathname: '/series', params: { key: series.key } }),
    [router],
  );

  return (
    <View className="flex-1 bg-night" style={{ ...LIST_COLUMN, paddingTop: insets.top + 12 }}>
      <View className="pb-3">
        <TabHeader title={t('Search')} />
      </View>
      <TextField
        ref={input}
        value={text}
        onChangeText={setText}
        placeholder={t('Title, author or podcast')}
        accessibilityLabel={t('Search')}
        autoCorrect={false}
        returnKeyType="search"
        onSubmitEditing={() => setQuery(text.trim())}
        className="mx-4 mb-3"
      />
      {refs.length === 0 && !searching ? (
        <EmptyState
          lori
          title={t('Search your library')}
          body={t('Add-ons that can search find free books and podcasts too.')}
          action={
            kids ? undefined : { label: t('Open add-ons'), onPress: () => router.push('/addons') }
          }
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(row) => row.key}
          keyboardShouldPersistTaps="handled"
          {...visible}
          extraData={availability}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListHeaderComponent={
            status !== null ? (
              <View className="flex-row items-center gap-2 px-4">
                {pending && <ActivityIndicator size="small" color={colors.amber} />}
                <Text accessibilityLiveRegion="polite" className="text-caption text-muted">
                  {status}
                </Text>
              </View>
            ) : undefined
          }
          renderSectionHeader={({ section }) => (
            <View className="bg-night px-4 pb-1 pt-4">
              <Text
                accessibilityRole="header"
                className="text-caption uppercase tracking-wider text-muted"
              >
                {section.title}
              </Text>
              {section.error !== null && (
                <Text accessibilityLiveRegion="polite" className="pt-1 text-detail text-danger">
                  {section.error}
                </Text>
              )}
            </View>
          )}
          renderItem={({ item: row }) =>
            row.kind === 'item' ? (
              <MetaListRow
                meta={row.meta}
                availability={availability(row.meta)}
                onPress={(meta) => openItem(router, meta)}
              />
            ) : row.kind === 'series' ? (
              <SeriesRow series={row.series} onOpen={openSeries} />
            ) : row.kind === 'book' ? (
              <BookRow
                book={row.book}
                onOpen={openRow}
                onLongPress={setActionBook}
                unavailable={offline && !onDevice(row.book)}
              />
            ) : (
              <TextButton
                text={t('Show all {n}', { n: row.count })}
                onPress={() => setAllFor(typed)}
                className="self-start px-4"
              />
            )
          }
          ListEmptyComponent={
            nothing ? (
              <EmptyState
                lori
                title={t('Nothing found for “{query}”.', { query })}
                body={t('Lori looked everywhere. Try fewer words, or another spelling.')}
              />
            ) : undefined
          }
        />
      )}
      <BookActions
        book={actionBook}
        onClose={() => setActionBook(null)}
        onChanged={refresh}
        onHidden={(book) =>
          setNotice({
            text: t('Hidden: {title}', { title: book.title }),
            undo: () => {
              unhideBooks(db, profileId, [book.id], Date.now());
              refresh();
            },
          })
        }
      />
      <UndoBar notice={notice} onDone={clearNotice} />
    </View>
  );
}
