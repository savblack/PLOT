// "Pick your services" from Home's Get set up card (Stage B). The services
// question used to be onboarding's second step; Stage B asks it here instead.
// Saves `streaming_providers` and nothing else.
import { useEffect, useState } from 'react';
import { tmdb } from '@plot/core/tmdb.js';
import { topRegionServices } from '@plot/core/onboardingSetup.js';
import { updateProfile } from '@plot/core/profile.js';
import { reportLoadFailure, FAILED_LOADS } from '@plot/core/actionFailures.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { logoUrl } from '../../utils/images.js';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import DialogActions from '../DialogActions.jsx';
import Icon from '../Icon.jsx';
import '../../pages/OnboardingFlow.css';

const S = HOME_STAGE_B.services;

/**
 * @param {{ userId: string, region: string, selected: Array<{ id: number, name: string, logo_path: string | null }>, onSaved: (count: number) => void, onClose: () => void }} props
 */
export default function ServicesDialog({ userId, region, selected, onSaved, onClose }) {
  const [list, setList] = useState(/** @type {Array<{ id: number, name: string, logo_path: string | null }> | null} */ (null));
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState(() => selected ?? []);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    tmdb.getWatchProvidersForRegion('tv', region).then(data => {
      if (!alive) return;
      if (!data?.results) { reportLoadFailure(FAILED_LOADS.ONBOARDING_SERVICES, null); setLoadFailed(true); return; }
      setLoadFailed(false);
      setList(topRegionServices(data.results, 16, region));
    }).catch(error => {
      if (!alive) return;
      reportLoadFailure(FAILED_LOADS.ONBOARDING_SERVICES, error);
      setLoadFailed(true);
    });
    return () => { alive = false; };
  }, [region, attempt]);

  const toggle = (service) => setPicked(now => (now.some(s => s.id === service.id) ? now.filter(s => s.id !== service.id) : [...now, service]));

  const save = async () => {
    if (saving || !picked.length) return;
    setSaving(true);
    setSaveFailed(false);
    // updateProfile reports a failed write itself (action_failed, profile_update).
    const { error } = await updateProfile({ userId, patch: { streaming_providers: picked.map(s => ({ id: s.id, name: s.name, logo_path: s.logo_path ?? null })) } });
    setSaving(false);
    if (error) { setSaveFailed(true); return; }
    onSaved(picked.length);
  };

  return (
    <ResponsiveDialog
      title={S.title}
      onClose={onClose}
      footer={<DialogActions primary={{ label: saving ? S.saving : S.save, onClick: save, disabled: !picked.length }} busy={saving} error={saveFailed ? S.saveError : undefined} />}
    >
      <p className="hb-services-body">{S.body}</p>
      {loadFailed ? (
        <p className="hb-services-body" role="alert">
          {S.loadError}{' '}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setLoadFailed(false); setAttempt(n => n + 1); }}>{S.retry}</button>
        </p>
      ) : !list ? (
        <div style={{ minHeight: 200 }} aria-busy="true" />
      ) : (
        <div className="ob-services hb-services">
          {list.map(s => {
            const on = picked.some(p => p.id === s.id);
            return (
              <button key={s.id} type="button" className={`ob-service${on ? ' is-on' : ''}`} onClick={() => toggle(s)} aria-pressed={on}>
                {s.logo_path && <img src={logoUrl(s.logo_path, 'w92')} alt="" />}
                <span className="ob-service-name">{s.name}</span>
                {on && <span className="ob-service-check"><Icon name="check" size={10} strokeWidth={3} /></span>}
              </button>
            );
          })}
        </div>
      )}
    </ResponsiveDialog>
  );
}
