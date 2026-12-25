// "Coming out Wed 16": what is out on one empty day of Home's calendar week, each
// with a Save button. Opens from the "Add a release" card (HomeShelvesStageB.jsx).
// Data and shaping are shared: @plot/core/releasesOnDate.js.
import { useReleasesOnDate } from '@plot/core/releasesOnDate.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { track } from '../../lib/analytics.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { posterUrl } from '../../utils/images.js';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import Icon from '../Icon.jsx';

const D = HOME_STAGE_B.page.week.onDay;

/**
 * @param {{
 *   day: { key: string, label: string },
 *   kinds: Record<'movie' | 'tv' | 'anime', string>,
 *   hideKids: boolean,
 *   isSaved: (item: any) => boolean,
 *   onSave: (item: any) => void,
 *   onSearch: () => void,
 *   onClose: () => void,
 * }} props
 */
export default function ReleasesDayDialog({ day, kinds, hideKids, isSaved, onSave, onSearch, onClose }) {
  const { items, loading, failed, retry } = useReleasesOnDate(day.key, { hideKids, track });
  return (
    <ResponsiveDialog title={D.title(day.label)} onClose={onClose} contentClassName="hs-dayrel-content">
      <p className="hs-dayrel-body">{D.sub}</p>
      {loading ? (
        <div style={{ minHeight: 200 }} aria-busy="true" />
      ) : failed ? (
        <p className="hs-dayrel-body" role="alert">
          {D.loadError}{' '}
          <button type="button" className="btn btn-secondary btn-sm" onClick={retry}>{D.retry}</button>
        </p>
      ) : items.length === 0 ? (
        <div className="hs-dayrel-empty">
          <p className="hs-dayrel-body">{D.empty}</p>
          <button type="button" className="btn btn-primary" onClick={onSearch}>
            <Icon name="search" size={16} />
            <span>{D.search}</span>
          </button>
        </div>
      ) : (
        <ul className="hs-dayrel">
          {items.map(item => {
            const saved = isSaved(item);
            return (
              <li key={`${item.media_type}-${item.id}`}>
                <span className="hs-dayrel-poster"><img src={posterUrl(item.poster_path, 'w92')} alt="" loading="lazy" /></span>
                <span className="hs-dayrel-text">
                  <span className="hs-dayrel-title">{item.title}</span>
                  <span className="hs-dayrel-meta">{kinds[pickKind(item)]}</span>
                </span>
                <button type="button" className={`btn btn-sm ${saved ? 'btn-secondary' : 'btn-primary'}`} disabled={saved} onClick={() => onSave(item)} aria-label={saved ? undefined : HOME_STAGE_B.save(item.title)}>
                  <Icon name={saved ? 'check' : 'plus'} size={14} strokeWidth={2.25} />
                  <span>{saved ? D.saved : HOME_STAGE_B.page.save}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </ResponsiveDialog>
  );
}
