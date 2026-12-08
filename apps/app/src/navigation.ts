// The middle column of a very wide window (M113): which page stands in it.
import type { MetaPreview } from '@lelap/sdk';
import type { useRouter } from 'expo-router';
import { useSyncExternalStore } from 'react';

import { columnsNow, playerBesideNow } from './layout';
import { profileId } from './profile';

type Router = ReturnType<typeof useRouter>;

/** A page that can stand in the middle column of a very wide window (M113). */
export type Page =
  | { pathname: '/item'; params: { type: string; id: string } }
  | { pathname: '/podcast'; params: { id?: string; item?: string } };

// The page and the profile it was opened for: another listener never finds it open (M120).
let detail: { page: Page; profile: string } | null = null;
const listeners = new Set<() => void>();

function setDetail(page: Page | null): void {
  detail = page ? { page, profile: profileId } : null;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const readDetail = () => detail;

/** The page in the middle column, or null when it is closed or was opened by another profile. */
export function useDetail(): Page | null {
  const current = useSyncExternalStore(subscribe, readDetail, readDetail);
  return current?.profile === profileId ? current.page : null;
}

/** Puts a page into the middle column, as when a full-screen page moves there on widening. */
export function showDetail(page: Page): void {
  setDetail(page);
}

export function closeDetail(): void {
  setDetail(null);
}

/** Closes a page another profile opened, after a profile switch. */
export function closeStaleDetail(): void {
  if (detail && detail.profile !== profileId) setDetail(null);
}

/**
 * Opens a book's or a show's page: in the middle column on a very wide window, so the list it
 * came from stays in view, else full screen.
 */
export function openPage(router: Router, page: Page): void {
  if (columnsNow() === 3) setDetail(page);
  else router.push(page);
}

/** Opens an add-on item's page. */
export function openItem(router: Router, meta: Pick<MetaPreview, 'type' | 'id'>): void {
  if (meta.type === 'podcast')
    openPage(router, { pathname: '/podcast', params: { item: meta.id } });
  else openPage(router, { pathname: '/item', params: { type: meta.type, id: meta.id } });
}

/** Opens Discover on a catalog. */
export function openCatalog(router: Router, addonUrl: string, catalogId: string): void {
  router.push({ pathname: '/discover', params: { addon: addonUrl, catalog: catalogId } });
}

/** Shows the player: full screen on a phone; on a wide screen it is already beside the list. */
export function openPlayer(router: Router): void {
  if (!playerBesideNow()) router.push('/player');
}
