// Path router for the app's handful of flat routes; App.svelte maps `route.path` to a screen.
export const route = $state({ path: location.pathname });

export function navigate(path: string, replace = false): void {
  if (path !== location.pathname) history[replace ? 'replaceState' : 'pushState'](null, '', path);
  route.path = path;
}

/** `onclick` for in-app `<a href>` links: route without a page load. */
export function link(e: MouseEvent & { currentTarget: HTMLAnchorElement }): void {
  e.preventDefault();
  navigate(e.currentTarget.pathname);
}

addEventListener('popstate', () => (route.path = location.pathname));
