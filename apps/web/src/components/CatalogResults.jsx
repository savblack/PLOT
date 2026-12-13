import { useState } from 'react';
import { useCatalogSearch } from '@plot/core/useCatalogSearch.js';
import { saveMediaItem } from '@plot/core/mediaLibrary.js';
import { statusLabel } from '@plot/core/mediaCatalog.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { canTrack } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useApp } from '../hooks/useApp.js';
import { CATALOG_SEARCH } from '../copy/catalogSearch.js';
import './CatalogResults.css';

/* Web-only rendering of books and games under the palette's title results.
   Fetching, saving and the status words live in @plot/core (useCatalogSearch,
   mediaLibrary, mediaCatalog), so mobile renders the same results its own way.
   Renders nothing while MEDIA_CATALOG_ENABLED is off, the person is signed
   out, or there is nothing to show. */
export default function CatalogResults({ term, signedIn }) {
  const { results, failed, active } = useCatalogSearch(term, { signedIn });
  // Per item: 'saving' | 'saved' | 'failed'. Absent means not saved from here.
  const [saveState, setSaveState] = useState({});
  // No save button on something their free plan keeps read-only.
  const { user, profile } = useApp() ?? {};
  const { access } = useFreePlan({ userId: user?.id, isPremium: profile ? isPremiumProfile(profile) : null });

  if (!active || (!results.length && !failed.length)) return null;

  const save = async (item) => {
    setSaveState(s => ({ ...s, [item.id]: 'saving' }));
    const { ok } = await saveMediaItem(item, 'planned', { source: 'search' });
    setSaveState(s => ({ ...s, [item.id]: ok ? 'saved' : 'failed' }));
  };

  return (
    <section className="catalog-results" aria-label={CATALOG_SEARCH.heading} translate="no">
      <h3 className="catalog-results-heading">{CATALOG_SEARCH.heading}</h3>
      {failed.length > 0 && <p className="catalog-results-note">{CATALOG_SEARCH.searchFailed}</p>}
      <ul className="catalog-results-list">
        {results.filter(item => item.id).map(item => {
          const state = saveState[item.id];
          const by = item.creators?.[0]?.name;
          const meta = [CATALOG_SEARCH.kind[item.kind], item.year, by].filter(Boolean).join(' · ');
          return (
            <li key={item.id} className="catalog-results-row">
              <span className="search-palette-thumb">
                {item.coverUrl ? <img src={item.coverUrl} alt="" loading="lazy" /> : <span aria-hidden="true">{item.title.charAt(0).toUpperCase()}</span>}
              </span>
              <span className="search-palette-info">
                <span className="search-palette-title">{item.title}</span>
                <span className="search-palette-meta">{meta}</span>
                {state === 'failed' && <span className="catalog-results-error" role="alert">{CATALOG_SEARCH.saveFailed}</span>}
              </span>
              {canTrack(access, item.kind) && <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={state === 'saving' || state === 'saved'}
                onClick={() => save(item)}
              >
                {state === 'saved' ? CATALOG_SEARCH.saved : state === 'saving' ? CATALOG_SEARCH.saving : statusLabel(item.kind, 'planned')}
              </button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
