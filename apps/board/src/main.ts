import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './styles/tokens.css';
import './styles/base.css';
import { mount } from 'svelte';
import App, { loadPatternCatalog } from './app/App.svelte';
import './app/install.svelte'; // T-52: catch beforeinstallprompt before sign-in

const target = document.getElementById('app');
if (target) {
  if (import.meta.env.DEV && loadPatternCatalog) {
    const catalogPath = '#/__patterns';
    const catalog = location.hash === catalogPath;
    // Crossing into or out of the catalog resets the root, including its live subscriptions.
    addEventListener('hashchange', () => {
      if ((location.hash === catalogPath) !== catalog) location.reload();
    });
    if (catalog)
      void loadPatternCatalog().then(({ default: Catalog }) => mount(Catalog, { target }));
    else mount(App, { target });
  } else mount(App, { target });
}
