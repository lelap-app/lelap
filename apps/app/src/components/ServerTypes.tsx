// The first step of “Add a server”: which kind it is, before anything is asked.
import { Text, View } from 'react-native';

import type { SourceKind } from '../addonSources';
import { t } from '../i18n';
import { NETFS } from '../platform/netfs';
import { Choice } from './Choice';
import type { IconName } from './Icon';

export type BuiltInServer = 'webdav' | 'smb' | 'sftp' | 's3' | 'jellyfin' | 'audiobookshelf';

/** What the choice opens: a built-in kind, or an add-on's manifest URL. */
export type ServerPick = { builtIn: BuiltInServer } | { addon: string };

export const SERVER_NAME: Record<BuiltInServer, string> = {
  webdav: 'WebDAV',
  smb: 'SMB',
  sftp: 'SFTP',
  s3: t('S3-compatible'),
  jellyfin: 'Jellyfin',
  audiobookshelf: 'Audiobookshelf',
};

type Entry = { key: string; title: string; detail: string; pick: ServerPick };
type Group = { key: string; title: string; icon: IconName; note?: string; entries: Entry[] };

function groupsOf(sources: SourceKind[]): Group[] {
  const builtIn = (kind: BuiltInServer, detail: string): Entry => ({
    key: kind,
    title: SERVER_NAME[kind],
    detail,
    pick: { builtIn: kind },
  });
  // Add-ons that come with the app stand with their kind, with a line in the app's language.
  const own = (id: string, detail: string): Entry[] =>
    sources
      .filter((s) => s.bundled && s.manifest.id === id)
      .map((s) => ({ key: s.url, title: s.manifest.name, detail, pick: { addon: s.url } }));

  const groups: Group[] = [
    {
      key: 'media',
      title: t('Media servers'),
      icon: 'headphones',
      entries: [
        builtIn('audiobookshelf', t('A server for audiobooks, version 2.26 or later')),
        builtIn('jellyfin', t('Its book and music libraries')),
        ...own('app.lelap.plex', t('The music libraries of your Plex Media Server')),
        ...own('app.lelap.emby', t('Audiobooks on an Emby server')),
        ...own('app.lelap.subsonic', t('Navidrome, Airsonic-Advanced, Gonic and others')),
      ],
    },
    {
      key: 'files',
      title: t('Files on a server'),
      icon: 'library',
      ...(NETFS
        ? {}
        : {
            note: t(
              'SMB and SFTP servers are in the Android app only: a browser can’t open these connections.',
            ),
          }),
      entries: [
        ...(NETFS
          ? [
              builtIn('smb', t('A shared folder on a NAS or computer at home')),
              builtIn('sftp', t('A folder on a computer you reach with SSH')),
            ]
          : []),
        builtIn('webdav', t('Nextcloud, ownCloud and many NAS boxes')),
        ...own('app.lelap.http-folder', t('A folder that nginx, Apache or Caddy lists')),
        ...own('app.lelap.opds', t('A Calibre server or a library’s open catalog')),
      ],
    },
    {
      key: 'cloud',
      title: t('Cloud storage'),
      icon: 'cloud',
      entries: [builtIn('s3', t('A bucket on AWS, Cloudflare R2, Backblaze B2, MinIO and others'))],
    },
  ];
  const placed = new Set(groups.flatMap((g) => g.entries.map((e) => e.key)));
  const rest = sources.filter((s) => !placed.has(s.url));
  if (rest.length > 0) {
    groups.push({
      key: 'addons',
      title: t('From your add-ons'),
      icon: 'addons',
      entries: rest.map((s) => ({
        key: s.url,
        title: s.manifest.name,
        detail: s.manifest.description,
        pick: { addon: s.url },
      })),
    });
  }
  return groups;
}

export function ServerTypes({
  sources,
  onPick,
}: {
  sources: SourceKind[];
  onPick: (pick: ServerPick) => void;
}) {
  return groupsOf(sources).map((group) => (
    <View key={group.key} className="gap-2">
      <Text accessibilityRole="header" className="text-section font-semibold text-paper">
        {group.title}
      </Text>
      {group.entries.map((e) => (
        <Choice
          key={e.key}
          icon={group.icon}
          title={e.title}
          detail={e.detail}
          onPress={() => onPick(e.pick)}
        />
      ))}
      {group.note !== undefined && <Text className="text-caption text-muted">{group.note}</Text>}
    </View>
  ));
}
