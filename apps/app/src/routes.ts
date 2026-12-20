import type { Stack } from 'expo-router';
import type { ComponentProps } from 'react';

/**
 * Every screen of the root stack besides the tabs, as Expo Router names them. Each is declared
 * singular in the root layout; `scripts/check-routes.mjs` checks the list against `app/`.
 */
export const SCREENS = [
  'addon',
  'addons',
  'bookmarks',
  'car',
  'chapters',
  'convert',
  'dev/spike',
  'diagnostics',
  'downloads',
  'folder',
  'item',
  'list',
  'match',
  'place',
  'player',
  'podcast',
  'profile',
  'profiles',
  'scrobbler',
  'series',
  'server',
  'settings/backup',
  'settings/downloads',
  'settings/help',
  'settings/index',
  'settings/library',
  'settings/listening',
  'settings/look',
  'settings/people',
  'settings/sleep',
  'settings/streams',
  'stats',
  'sync',
  'transcript',
  'up-next',
  'welcome',
  'who',
  'year',
] as const;

/**
 * Screens for grown-ups: profiles (a PIN can be removed there), servers, sync and the settings a
 * kids profile's Settings leaves out. Any of them can be opened by a link, so the root layout
 * closes them, not only the rows that lead there. `addon`, `addons`, `scrobbler`, `diagnostics`
 * and `welcome` answer a kids profile themselves.
 */
export const CLOSED_TO_KIDS: ReadonlySet<string> = new Set<(typeof SCREENS)[number]>([
  'profile',
  'profiles',
  'server',
  'settings/streams',
  'sync',
]);

/**
 * A screen and its params are open at most once: a quick second tap, or a way back to a page
 * already further down, brings that one forward instead of stacking a copy.
 */
export function singularId(name: string, params: Record<string, unknown>): string {
  const keys = Object.keys(params).sort();
  return `${name}?${JSON.stringify(keys.map((k) => [k, params[k]]))}`;
}

type Params = Record<string, unknown>;
type StackRouterOverride = NonNullable<ComponentProps<typeof Stack>['UNSTABLE_router']>;

/**
 * The root stack's router on Android: a page brought forward opens anew instead of moving. Expo
 * Router moves it under the same key, and Android can't move a screen it still holds: the page
 * turned up empty, or the one under it did.
 */
export const reopenOnTop: StackRouterOverride = (original) => ({
  getStateForAction(state, action, options) {
    const payload = (action.payload ?? {}) as { name?: string; params?: Params; pop?: boolean };
    const getId = payload.name === undefined ? undefined : options.routeGetIdList[payload.name];
    if ((action.type !== 'PUSH' && action.type !== 'NAVIGATE') || payload.pop || !getId)
      return original.getStateForAction(state, action, options);
    const id = getId({ params: payload.params ?? {} });
    const open = state.routes.findIndex(
      (route, i) =>
        i < state.index &&
        route.name === payload.name &&
        getId({ params: (route.params ?? {}) as Params }) === id,
    );
    if (open < 0) return original.getStateForAction(state, action, options);
    // Without the old copy there is nothing to move, so the router opens the page as a new one.
    const routes = state.routes.filter((_, i) => i !== open);
    return original.getStateForAction(
      { ...state, index: state.index - 1, routes } as typeof state,
      action,
      options,
    );
  },
});
