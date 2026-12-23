// A book's actions: mark as finished or not started, lists, tags, download, hide, remove.
import {
  addToPlaylist,
  addToShelf,
  addToUpNext,
  bookLinks,
  canShowAsPodcast,
  createPlaylist,
  downloadAllowed,
  getDownload,
  isLiveBook,
  listeningStatus,
  getTags,
  hideBooks,
  isHidden,
  type LibraryBook,
  listPlaylists,
  listProfiles,
  listTags,
  normalizeTag,
  removeFromPlaylist,
  removeFromShelf,
  removeStreamedBook,
  setAbandoned,
  setFinished,
  setTags,
  shelfBookIds,
  showInLibrary,
  showsAsPodcast,
  tracksEpisodes,
  unlinkBook,
} from '@lelap/core';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { t } from '../i18n';
import { db, newId } from '../db';
import { showAlert } from '../dialog';
import { cancelDownload, deleteDownload, lacksNewParts, startDownload } from '../downloads';
import { switchToBook, switchToPodcast } from '../folderView';
import { setBookAside, updateEpisodeMarks } from '../player';
import { profileId } from '../profile';
import { scrobblesFor, trackAbandoned, trackMarkedFinished } from '../scrobble';
import { Icon, type IconName } from './Icon';
import { RatingRow } from './Rating';
import { Sheet } from './Sheet';
import { TextButton } from './TextButton';
import { Button } from './Button';
import { TextField } from './TextField';
import { useColors } from '../theme';

/** How far in Mark as not started still moves a book without asking. */
const NOT_STARTED_SHARE = 0.05;

type Mode = 'menu' | 'tags' | 'lists' | 'shelf' | 'rating';

function Row({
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

/**
 * What can be done with a book from a list: finished, Up Next, download, tags, lists, hiding,
 * removal. `listId` adds “Remove from this list” for a hand-made list. `onHidden` hears of a
 * book just hidden, so the screen can offer Undo.
 */
export function BookActions({
  book,
  listId,
  onClose,
  onChanged,
  onHidden,
}: {
  book: LibraryBook | null;
  listId?: string;
  onClose: () => void;
  onChanged: () => void;
  onHidden?: (book: LibraryBook) => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('menu');
  const [draft, setDraft] = useState('');
  const [tags, setTagsState] = useState<string[]>([]);

  useEffect(() => {
    setMode('menu');
    setDraft('');
    setTagsState(book ? getTags(db, profileId, book.id) : []);
  }, [book]);

  const known = useMemo(() => (book ? listTags(db, profileId).map((t) => t.tag) : []), [book]);
  // Grown-ups can put a book on a kids profile's shelf; kids can't change shelves.
  const kids = useMemo(() => {
    if (!book) return [];
    const all = listProfiles(db);
    if (all.find((p) => p.id === profileId)?.kids) return [];
    return all.filter((p) => p.kids);
  }, [book]);
  const [shelved, setShelved] = useState<Set<string>>(new Set());
  useEffect(() => {
    setShelved(
      new Set(kids.filter((k) => book && shelfBookIds(db, k.id).has(book.id)).map((k) => k.id)),
    );
  }, [book, kids]);
  const lists = useMemo(
    () => (book ? listPlaylists(db, profileId).filter((p) => p.rule === null) : []),
    [book],
  );
  const linked = useMemo(() => (book ? bookLinks(db, book.id).length > 0 : false), [book]);
  const hidden = useMemo(() => (book ? isHidden(db, profileId, book.id) : false), [book]);
  // A book on the phone already, or whose source forbids downloads, gets no Download row rather
  // than one that only says no. A book on a server is `local` too, but does get one.
  const downloadable = useMemo(() => (book ? downloadAllowed(db, book.id) : false), [book]);
  // A download waiting or under way is cancelled here, not offered again (M4).
  const download = useMemo(() => (book ? getDownload(db, book.id) : null), [book]);
  const queued = download?.state === 'queued';
  // The server's book got parts after it was downloaded (M10), also when fetching them failed.
  const newParts =
    download !== null &&
    (lacksNewParts(download) || (download.state === 'failed' && download.savedParts > 0));
  const live = useMemo(() => (book ? isLiveBook(db, book.id) : false), [book]);
  // Whether Mark as did not finish also tells a reading tracker about this book (M66).
  const tracked = useMemo(() => (book ? scrobblesFor(book.id, profileId) : false), [book]);
  // A book shown as a podcast is started and finished by its episodes' marks instead (M157).
  const episodic = useMemo(() => (book ? tracksEpisodes(db, profileId, book.id) : false), [book]);

  if (!book) return null;
  const status = listeningStatus(book);
  const done = () => {
    onChanged();
    onClose();
  };
  const now = () => Date.now();

  const saveTags = (next: string[]) => {
    setTagsState(next);
    setTags(db, profileId, book.id, next, now());
    onChanged();
  };
  const addDraft = () => {
    const tag = normalizeTag(draft);
    if (tag && !tags.includes(tag)) saveTags([...tags, tag]);
    setDraft('');
  };

  const title =
    mode === 'tags'
      ? t('Tags')
      : mode === 'rating'
        ? t('Your rating')
        : mode === 'lists'
          ? t('Add to a list')
          : mode === 'shelf'
            ? t('Kids’ shelves')
            : book.title;

  return (
    <Sheet visible title={title} onClose={onClose}>
      {mode === 'menu' && (
        <ScrollView>
          {/* A live stream has no end (M154). */}
          {!live && (
            <Row
              icon="check"
              label={book.finishedAt === null ? t('Mark as finished') : t('Mark as not finished')}
              onPress={() => {
                const finishing = book.finishedAt === null;
                setFinished(db, profileId, book.id, finishing, now());
                // A podcast book's marks changed: playing on skips by the new ones (M158).
                void updateEpisodeMarks(book.id).catch(() => {});
                if (finishing) trackMarkedFinished(book.id, profileId);
                done();
              }}
            />
          )}
          {!live && !episodic && status !== 'notStarted' && status !== 'finished' && (
            <Row
              icon="history"
              label={t('Mark as not started')}
              onPress={() => {
                const reset = () => {
                  void setBookAside(book.id, 'notStarted').finally(onChanged);
                  onClose();
                };
                // Barely begun (or opened and left at 0 %) moves at once; further in, the place
                // is worth a question.
                if (book.bookPositionMs <= book.durationMs * NOT_STARTED_SHARE) {
                  reset();
                  return;
                }
                showAlert(
                  t('Mark as not started?'),
                  t('Your place in this book is lost, and it starts from the beginning.'),
                  [
                    { text: t('Cancel'), style: 'cancel' },
                    { text: t('Mark as not started'), style: 'destructive', onPress: reset },
                  ],
                );
              }}
            />
          )}
          {!live && status === 'inProgress' && (
            <Row
              icon="close"
              label={t('Mark as did not finish')}
              onPress={() => {
                // Reading trackers hear it too, such as Did not finish on Hardcover (M66).
                if (tracked) trackAbandoned(book.id, profileId);
                void setBookAside(book.id, 'abandoned').finally(onChanged);
                onClose();
              }}
            />
          )}
          {status === 'abandoned' && (
            <Row
              icon="play"
              label={t('Mark as in progress')}
              onPress={() => {
                setAbandoned(db, profileId, book.id, false, now());
                done();
              }}
            />
          )}
          <Row
            icon="queue"
            label={t('Add to Up next')}
            onPress={() => {
              addToUpNext(db, profileId, book.id, 'last', now());
              done();
            }}
          />
          <Row icon="star" label={t('Rate…')} onPress={() => setMode('rating')} />
          <Row icon="bookmark" label={t('Tags…')} onPress={() => setMode('tags')} />
          <Row icon="chapters" label={t('Add to a list…')} onPress={() => setMode('lists')} />
          {kids.length > 0 && (
            <Row
              icon="library"
              label={t('Put on a kid’s shelf…')}
              onPress={() => setMode('shelf')}
            />
          )}
          {listId !== undefined && (
            <Row
              icon="close"
              label={t('Remove from this list')}
              onPress={() => {
                removeFromPlaylist(db, profileId, listId, book.id, now());
                done();
              }}
            />
          )}
          {book.source !== 'feed' &&
            (hidden ? (
              <Row
                icon="show"
                label={t('Show in library')}
                onPress={() => {
                  showInLibrary(db, profileId, [book.id], now());
                  done();
                }}
              />
            ) : (
              <Row
                icon="hide"
                label={t('Hide')}
                onPress={() => {
                  hideBooks(db, profileId, [book.id], now());
                  onHidden?.(book);
                  done();
                }}
              />
            ))}
          {book.source === 'local' && (
            <Row
              icon="search"
              label={t('Match with catalog…')}
              onPress={() => {
                onClose();
                router.push({ pathname: '/match', params: { bookId: book.id } });
              }}
            />
          )}
          {book.source === 'local' && linked && (
            <Row
              icon="close"
              label={t('Unlink from catalog')}
              onPress={() => {
                unlinkBook(db, book.id, now());
                done();
              }}
            />
          )}
          {canShowAsPodcast(db, book.id) &&
            (showsAsPodcast(db, profileId, book.id) ? (
              <Row
                icon="library"
                label={t('Show as book')}
                onPress={() => {
                  onClose();
                  switchToBook(book.id, onChanged);
                }}
              />
            ) : (
              <Row
                icon="podcast"
                label={t('Show as podcast')}
                onPress={() => {
                  switchToPodcast(book.id);
                  onClose();
                  onChanged();
                  router.push({ pathname: '/folder', params: { id: book.id } });
                }}
              />
            ))}
          {book.source === 'local' && (
            <Row
              icon="podcast"
              label={t('This is a podcast…')}
              onPress={() => {
                onClose();
                router.push({ pathname: '/convert', params: { bookId: book.id } });
              }}
            />
          )}
          {(book.downloaded || queued) && (
            <Row
              icon="close"
              label={queued ? t('Cancel download') : t('Remove download')}
              onPress={() => {
                void (queued ? cancelDownload(book.id) : deleteDownload(book.id)).finally(
                  onChanged,
                );
                onClose();
              }}
            />
          )}
          {downloadable && !queued && (newParts || !book.downloaded) && (
            <Row
              icon="download"
              label={newParts ? t('Download new parts') : t('Download')}
              onPress={() => {
                void startDownload(book.id, null)
                  .catch((error: unknown) =>
                    showAlert(
                      t('Download'),
                      error instanceof Error ? error.message : String(error),
                    ),
                  )
                  .finally(onChanged);
                onClose();
              }}
            />
          )}
          {book.source === 'addon' && (
            <Row
              icon="close"
              label={t('Remove from library')}
              danger
              onPress={() =>
                showAlert(
                  t('Remove from library?'),
                  t('Your place and bookmarks in this book are removed too.'),
                  [
                    { text: t('Cancel'), style: 'cancel' },
                    {
                      text: t('Remove'),
                      style: 'destructive',
                      onPress: () => {
                        removeStreamedBook(db, book.id);
                        // Its download, if any, goes too.
                        void deleteDownload(book.id).catch(() => {});
                        done();
                      },
                    },
                  ],
                )
              }
            />
          )}
        </ScrollView>
      )}

      {mode === 'rating' && (
        <View className="gap-3 pb-2">
          <RatingRow bookId={book.id} profile={profileId} heading={false} />
          <TextButton text={t('Done')} onPress={done} className="self-end" />
        </View>
      )}

      {mode === 'tags' && (
        <View className="gap-3 pb-2">
          <View className="flex-row flex-wrap gap-2">
            {[...new Set([...tags, ...known])].map((tag) => {
              const on = tags.includes(tag);
              return (
                <Pressable
                  key={tag}
                  onPress={() => saveTags(on ? tags.filter((t) => t !== tag) : [...tags, tag])}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  aria-checked={on}
                  className={`min-h-12 justify-center rounded-full border px-3 ${on ? 'border-amber bg-amber' : 'border-line'}`}
                >
                  <Text className={on ? 'text-ink' : 'text-soft'}># {tag}</Text>
                </Pressable>
              );
            })}
          </View>
          <View className="flex-row gap-2">
            <TextField
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={addDraft}
              placeholder={t('New tag')}
              accessibilityLabel={t('New tag')}
              autoCapitalize="none"
              returnKeyType="done"
              className="flex-1"
            />
            <Button kind="secondary" size="sm" text={t('Add')} onPress={addDraft} />
          </View>
          <TextButton text={t('Done')} onPress={onClose} className="self-end" />
        </View>
      )}

      {mode === 'shelf' && (
        <ScrollView>
          {kids.map((kid) => {
            const on = shelved.has(kid.id);
            return (
              <Row
                key={kid.id}
                icon={on ? 'check' : 'plus'}
                label={
                  on
                    ? t('On {name}’s shelf', { name: kid.name })
                    : t('Put on {name}’s shelf', { name: kid.name })
                }
                onPress={() => {
                  if (on) removeFromShelf(db, kid.id, book.id, now());
                  else addToShelf(db, kid.id, book.id, now());
                  const next = new Set(shelved);
                  if (on) next.delete(kid.id);
                  else next.add(kid.id);
                  setShelved(next);
                  onChanged();
                }}
              />
            );
          })}
          <Text className="px-2 pb-3 pt-1 text-caption text-muted">
            {t('A kids profile sees the books on its shelf, and streamed books it starts itself.')}
          </Text>
        </ScrollView>
      )}

      {mode === 'lists' && (
        <ScrollView>
          {lists.map((list) => (
            <Row
              key={list.id}
              icon="chapters"
              label={list.name}
              onPress={() => {
                addToPlaylist(db, profileId, list.id, book.id, now());
                done();
              }}
            />
          ))}
          <Row
            icon="plus"
            label={t('New list with this book')}
            onPress={() => {
              const id = createPlaylist(
                db,
                profileId,
                newId,
                { name: t('New list'), rule: null },
                now(),
              );
              addToPlaylist(db, profileId, id, book.id, now());
              onChanged();
              onClose();
              router.push({ pathname: '/list', params: { id, rename: '1' } });
            }}
          />
        </ScrollView>
      )}
    </Sheet>
  );
}
