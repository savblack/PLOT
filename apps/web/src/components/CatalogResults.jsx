import { Link } from 'react-router-dom';
import { useCatalogSearch, useCatalogSaves } from '@plot/core/useCatalogSearch.js';
import { catalogResultCard } from '@plot/core/mediaShelves.js';
import { mediaItemPath } from '@plot/core/navigation.js';
import { useFreePlan } from '@plot/core/useFreePlan.js';
import { canTrack } from '@plot/core/freeType.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useApp } from '../hooks/useApp.js';
import { CATALOG_SEARCH } from '../copy/catalogSearch.js';
import './CatalogResults.css';

/* Web-only rendering of books and games under the palette's title results.
   Fetching, saving and each row's words live in @plot/core (useCatalogSearch,
   useCatalogSaves, catalogResultCard), so mobile renders the same results its
   own way (apps/mobile/components/CatalogResults.tsx). Renders nothing while
   MEDIA_CATALOG_ENABLED is off, the person is signed out, or there is nothing
   to show. A row opens the item's own page; `onOpen` lets the palette close. */
export default function CatalogResults({ term, signedIn, onOpen }) {
  const { results, failed, active } = useCatalogSearch(term, { signedIn });
  // Per item: 'saving' | 'saved' | 'failed'. Absent means not saved from here.
  const { saveState, save } = useCatalogSaves();
  // No save button on something their free plan keeps read-only.
  const { user, profile } = useApp() ?? {};
  const { access } = useFreePlan({ userId: user?.id, isPremium: profile ? isPremiumProfile(profile) : null });

  if (!active || (!results.length && !failed.length)) return null;
  return <CatalogResultsList results={results} failed={failed} saveState={saveState} access={access} onSave={save} onOpen={onOpen} />;
}

/**
 * The list itself, given everything it shows. Kept apart from the fetching so
 * the smoke test can draw it over made-up results.
 * @param {object} props
 * @param {import('@plot/core/mediaLibrary.js').CatalogResult[]} props.results
 * @param {string[]} [props.failed]
 * @param {Record<string, 'saving'|'saved'|'failed'>} [props.saveState]
 * @param {import('@plot/core/freeType.js').TypeAccess} props.access
 * @param {(item: any) => void} props.onSave
 * @param {() => void} [props.onOpen]
 */
export function CatalogResultsList({ results, failed = [], saveState = {}, access, onSave, onOpen }) {
  return (
    <section className="catalog-results" aria-label={CATALOG_SEARCH.heading} translate="no">
      <h3 className="catalog-results-heading">{CATALOG_SEARCH.heading}</h3>
      {failed.length > 0 && <p className="catalog-results-note">{CATALOG_SEARCH.searchFailed}</p>}
      <ul className="catalog-results-list">
        {results.map(item => {
          const card = catalogResultCard(item);
          if (!card) return null;
          const state = saveState[card.id];
          return (
            <li key={card.id} className="catalog-results-row">
              <Link className="catalog-results-open" to={mediaItemPath(card.id)} onClick={onOpen}>
                <span className="search-palette-thumb">
                  {card.coverUrl ? <img src={card.coverUrl} alt="" loading="lazy" /> : <span aria-hidden="true">{card.title.charAt(0).toUpperCase()}</span>}
                </span>
                <span className="search-palette-info">
                  <span className="search-palette-title">{card.title}</span>
                  <span className="search-palette-meta">{card.meta}</span>
                </span>
              </Link>
              {state === 'failed' && <span className="catalog-results-error" role="alert">{CATALOG_SEARCH.saveFailed}</span>}
              {canTrack(access, card.kind) && <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={state === 'saving' || state === 'saved'}
                onClick={() => onSave(item)}
              >
                {state === 'saved' ? CATALOG_SEARCH.saved : state === 'saving' ? CATALOG_SEARCH.saving : card.saveLabel}
              </button>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
