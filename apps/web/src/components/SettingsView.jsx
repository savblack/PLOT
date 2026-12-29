import SettingsSources from './SettingsSources.jsx';
import { FOLLOWS_ENABLED, PERSON_ALERTS_ENABLED, PUBLIC_PROFILES_ENABLED, SEASON_READY_ALERTS_ENABLED } from '@plot/core/features.js';
// Web settings use DOM panels, browser sharing and Stripe portal redirects.
// Shared navigation/copy lives in core; native layout parity: GitHub issue 922.
import { SHARING } from '@plot/core/copy/sharing.js';
import { buildProfileShareUrl } from '@plot/core/sharing.js';
import { USERNAME_RE } from '@plot/core/profileFields.js';
import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../hooks/useApp.js';
import { logoUrl } from '../utils/images.js';
import { tmdb, setTmdbRegion } from '@plot/core/tmdb.js';
import { supabase } from '@plot/core/supabase.js';
import { edgeFunctionUrl } from '@plot/core/functions.js';
import { usePremium } from '../hooks/usePremium.js';
import { useStableClose } from '../hooks/useDialogClose.js';
import { safeImageSrc } from '../utils/safeImageSrc.js';
import { useGenres } from '../hooks/useGenres.js';
import { track, EVENTS } from '../lib/analytics.js';
import { useCalendar } from '../hooks/useCalendar.js';
import { useShare } from '../hooks/useShare.js';
import { deleteAccountAndSignOut } from '../utils/deleteAccount.js';
import { markAccountDeleted } from '@plot/core/accountDeletedNotice.js';
import { clearWatchHistory, clearSavedAndWatching } from '@plot/core/userMedia.js';
import { updateProfile } from '@plot/core/profile.js';
import { loadLifecycleEmails, setLifecycleEmails } from '@plot/core/lifecycleEmailsStore.js';
import {
  AVATAR_MAX_MB, validateAvatarFile, isDuplicateUsernameError, isScreenedTextError,
} from '@plot/core/profileFields.js';
import { fetchUserDataExport, downloadDataExport, downloadCsvExport } from '../utils/exportData.js';
import { FEEDBACK_MAX, submitFeedback } from '@plot/core/feedback.js';
import { FEEDBACK_ATTACHMENT_MIME_TYPES, buildFeedbackAttachmentPath, feedbackAttachmentSignedUrl, isAllowedFeedbackAttachment } from '../utils/feedback.js';
import { downloadICS } from '../utils/ics.js';
import { setUserTimezone } from '../utils/date.js';
import { getButtonLikeProps } from '../utils/interactive.js';
import { getAuthCallbackUrl } from '../utils/redirects.js';
import { COMMON } from '../copy/common.js';
import { SETTINGS_VIEW } from '../copy/settingsView.js';
import { IMPORT_VIEW } from '../copy/importView.js';
import { PROFILE_PRIVACY } from '../copy/profilePrivacy.js';
import { MODERATION } from '../copy/moderation.js';
import { useBlocks } from '@plot/core/useBlocks.js';
import { IANA_TIMEZONES } from '../utils/timezones.js';
import { REGIONS, DEFAULT_REGION, regionName } from '@plot/core/regions.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { beginPremiumFirstWeek } from '../utils/premiumFirstWeekState.js';
import { SETTINGS_SECTIONS, settingsSelectionSummary } from '@plot/core/settings.js';
import SettingsPage, { SettingsPreferenceRow, SettingsSwitch, SettingsTextAction } from './SettingsPage.jsx';
import SettingsBilling from './SettingsBilling.jsx';
import FreePlanSetting from './FreePlanSetting.jsx';
import GoPremiumLink from './GoPremiumLink.jsx';
import SettingsThemeRows from './SettingsThemeRows.jsx';
import UpgradeSheet from './UpgradeSheet.jsx';
import PremiumAlertsSettings from './PremiumAlertsSettings.jsx';
import StreamingAlertsSettings, { MutedFilmsSettings } from './StreamingAlertsSettings.jsx';
import EpisodeAlertsSettings from './EpisodeAlertsSettings.jsx';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { APP_SHELL } from '@plot/core/copy/appShell.js';
import ResponsiveDialog from './ResponsiveDialog.jsx';
import DialogActions from './DialogActions.jsx';
import ConfirmModal from './ConfirmModal.jsx';
import PlotLoader from '@plot/ui/PlotLoader.jsx';
import WatchlistVisibilitySetting from './WatchlistVisibilitySetting.jsx';
import { createImportReporter, IMPORT_ENTRY_POINTS } from '@plot/core/importPipeline.js';
import { LETTERBOXD_IMPORT_ABANDON } from '@plot/core/letterboxdImportPrompt.js';
import { clearLetterboxdImport, readLetterboxdImportPrompt } from '../utils/letterboxdImportPrompt.js';
import PremiumMark from './PremiumMark.jsx';
import SearchField from './SearchField.jsx';
import Chip, { ChipRow } from './Chip.jsx';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ── Region picker modal ── */
function RegionPicker({ current, onSave, onClose }) {
  const [chosen, setChosen] = useState(current || DEFAULT_REGION);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // onSave resolves to { error }. On success the parent closes the sheet; on
  // failure the sheet stays open and says so here, because the page's own
  // error banner is hidden behind it.
  const handleSave = async () => {
    if (saving || chosen === current) return;
    setSaving(true);
    setError(null);
    const result = await onSave(chosen).catch(() => ({ error: SETTINGS_VIEW.region.failedToSaveRegion }));
    if (result?.error) {
      setError(result.error);
      setSaving(false);
    }
  };

  const close = useStableClose(onClose);

  return (
    <ResponsiveDialog
      title={SETTINGS_VIEW.page.regionLabel}
      onClose={close}
      footer={<DialogActions busy={saving} error={error}
        primary={{ label: saving ? COMMON.saving : COMMON.save, onClick: handleSave, disabled: chosen === current }} />}
    >
      <div style={{ padding: '1rem' }}>
        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem', lineHeight: 1.5 }}>
          {SETTINGS_VIEW.region.intro}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          {REGIONS.map(r => (
            <button
              key={r.code}
              style={{
                padding: '0.7rem 0.9rem',
                borderRadius: 'var(--radius-md)',
                border: chosen === r.code ? '2px solid var(--accent)' : '1.5px solid var(--border)',
                background: chosen === r.code ? 'var(--accent-dim)' : 'var(--surface)',
                color: chosen === r.code ? 'var(--accent)' : 'var(--text-primary)',
                fontWeight: chosen === r.code ? 700 : 500,
                fontSize: '0.85rem',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease',
              }}
              onClick={() => setChosen(r.code)}
            >
              {r.name}
            </button>
          ))}
        </div>
      </div>
    </ResponsiveDialog>
  );
}

/* ── Checkbox row used by ClearListsModal ── */
function ClearListRow({ checked, onToggle, label, sublabel, danger = false }) {
  return (
    <button
      type="button"
      className="btn btn-secondary"
      onClick={onToggle}
      aria-pressed={checked}
      style={{
        width: '100%', textAlign: 'left', justifyContent: 'flex-start', alignItems: 'center',
        padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-md)',
        border: checked ? `1.5px solid ${danger ? 'var(--danger)' : 'var(--accent)'}` : '1.5px solid var(--border)',
        background: checked ? (danger ? 'var(--danger-dim)' : 'var(--accent-dim)') : 'transparent',
        gap: '0.75rem', transition: 'all 0.12s ease',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          flexShrink: 0, width: 18, height: 18, borderRadius: 5,
          border: `1.5px solid ${checked ? (danger ? 'var(--danger)' : 'var(--accent)') : 'var(--border-control)'}`,
          background: checked ? (danger ? 'var(--danger)' : 'var(--accent)') : 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}
      >
        {checked && (
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        )}
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 600, fontSize: '0.88rem', color: danger && checked ? 'var(--danger)' : undefined, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
        {sublabel && <span style={{ display: 'block', fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>{sublabel}</span>}
      </span>
    </button>
  );
}

/* ── Clear/delete lists modal — one place to clear Saved, Watching, or any custom list ── */
function ClearWatchlistModal({ savedCount, watchingCount, customLists = [], onClear, onClose }) {
  const [selected, setSelected] = useState({ saved: false, watching: false, custom: new Set() });

  const toggleSaved    = () => setSelected(s => ({ ...s, saved: !s.saved }));
  const toggleWatching = () => setSelected(s => ({ ...s, watching: !s.watching }));
  const toggleCustom   = (id) => setSelected(s => {
    const next = new Set(s.custom);
    next.has(id) ? next.delete(id) : next.add(id);
    return { ...s, custom: next };
  });

  const count = (selected.saved ? 1 : 0) + (selected.watching ? 1 : 0) + selected.custom.size;

  const handleClear = () => {
    if (!count) return;
    onClear({ saved: selected.saved, watching: selected.watching, customListIds: [...selected.custom] });
  };

  const close = useStableClose(onClose);

  // The main button is red once something is picked: clearing can't be undone.
  return (
    <ResponsiveDialog
      title={SETTINGS_VIEW.dangerZone.clearListsLabel}
      onClose={close}
      surfaceClassName="settings-clear-lists"
      footer={<DialogActions
        primary={{ label: count ? SETTINGS_VIEW.clearSelected(count) : SETTINGS_VIEW.selectListsToClear, onClick: handleClear, disabled: !count }} />}
    >
      <div style={{ padding: '1rem 1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, margin: '0 0 0.25rem' }}>
          Select which lists to clear. This can't be undone.
        </p>

        <ClearListRow
          checked={selected.saved}
          onToggle={toggleSaved}
          label="Saved"
          sublabel={`${savedCount} title${savedCount === 1 ? '' : 's'} · list stays, only the titles are cleared`}
        />
        <ClearListRow
          checked={selected.watching}
          onToggle={toggleWatching}
          label="Watching"
          sublabel={`${watchingCount} in progress · list stays, only the titles are cleared`}
        />

        {customLists.length > 0 && (
          <>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--text-muted)', margin: '0.5rem 0 0.1rem' }}>
              Custom lists
            </div>
            {customLists.map(list => (
              <ClearListRow
                key={list.id}
                checked={selected.custom.has(list.id)}
                onToggle={() => toggleCustom(list.id)}
                label={list.name}
                sublabel={`${list.items?.length ?? 0} title${(list.items?.length ?? 0) === 1 ? '' : 's'} · list will be deleted`}
                danger
              />
            ))}
          </>
        )}
      </div>
    </ResponsiveDialog>
  );
}

/* ── Readable label from IANA tz string ── */
function fmtTz(tz) {
  if (!tz) return '';
  return tz.replace(/_/g, ' ').replace(/\//g, ' / ');
}

/* ── Timezone picker modal ── */
function TimezonePicker({ current, onSave, onClose }) {
  const [query,   setQuery]   = useState('');
  const [saving,  setSaving]  = useState(false);
  const [chosen,  setChosen]  = useState(current || '');
  const [error,   setError]   = useState(null);

  // Use static list — Intl.supportedValuesOf('timeZone') is unsupported in Hermes (React Native)
  const allTzs = IANA_TIMEZONES;

  const deviceTz = (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return null; }
  })();

  const filtered = query.trim()
    ? allTzs.filter(tz => {
        const q = query.toLowerCase();
        return tz.toLowerCase().includes(q) || fmtTz(tz).toLowerCase().includes(q);
      })
    : allTzs;

  // Same contract as RegionPicker: { error } back, stay open and say so on failure.
  const handleSave = async () => {
    if (!chosen || saving) return;
    setSaving(true);
    setError(null);
    const result = await onSave(chosen).catch(() => ({ error: SETTINGS_VIEW.timezone.failedToSaveTimezone }));
    if (result?.error) {
      setError(result.error);
      setSaving(false);
    }
  };

  const close = useStableClose(onClose);

  return (
    <ResponsiveDialog
      title={SETTINGS_VIEW.page.timezoneLabel}
      onClose={close}
      contentClassName="responsive-dialog-content--flush"
      footer={<DialogActions busy={saving} error={error}
        primary={{ label: saving ? COMMON.saving : COMMON.save, onClick: handleSave, disabled: !chosen }} />}
    >
      <div style={{ padding: '0.75rem 1rem 0' }}>
        <SearchField
          placeholder={SETTINGS_VIEW.timezone.searchPlaceholder}
          value={query}
          onChange={setQuery}
          autoFocus
        />
      </div>

      <div style={{ overflow: 'auto', flex: 1, padding: '0.5rem 0', maxHeight: '55vh' }}>
        {/* Device timezone shortcut when not searching */}
        {!query && deviceTz && deviceTz !== chosen && (
          <button
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '0.7rem 1.1rem',
              background: 'var(--accent-dim)',
              border: 'none',
              borderBottom: '1px solid var(--border)',
              cursor: 'pointer',
              fontSize: '0.84rem',
              color: 'var(--accent)',
              fontWeight: 600,
            }}
            onClick={() => setChosen(deviceTz)}
          >
            {SETTINGS_VIEW.timezone.useDevice(fmtTz(deviceTz))}
          </button>
        )}

        {filtered.map(tz => (
          <button
            key={tz}
            style={{
              width: '100%',
              textAlign: 'left',
              padding: '0.65rem 1.1rem',
              background: chosen === tz ? 'var(--accent-dim)' : 'none',
              border: 'none',
              borderBottom: '1px solid var(--border)',
              cursor: 'pointer',
              fontSize: '0.84rem',
              color: chosen === tz ? 'var(--accent)' : 'var(--text-primary)',
              fontWeight: chosen === tz ? 700 : 400,
            }}
            onClick={() => setChosen(tz)}
          >
            {fmtTz(tz)}
          </button>
        ))}
      </div>
    </ResponsiveDialog>
  );
}

/* ── Provider / channel selector modal ── */
// channelsOnly: when true, fetches only free/ad-supported broadcast channels (not subscription streaming)
// limit: max providers shown when channelsOnly is false (30 for streaming, null = all)
function ProviderPicker({ title, hint, region, selected, onSave, onClose, limit = 30, channelsOnly = false }) {
  // Snapshot the saved picks at open: the parent re-renders while this is open.
  const [initial] = useState(selected);
  const [all,    setAll]    = useState([]);
  const [chosen, setChosen] = useState(selected.map(p => p.id));
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState(null);

  useEffect(() => {
    if (channelsOnly) {
      tmdb.getChannelProviders(region).then(results => {
        setAll(results);
        setLoading(false);
      });
    } else {
      tmdb.getWatchProvidersForRegion('tv', region).then(data => {
        const sorted = (data?.results || []).sort((a, b) => a.display_priority - b.display_priority);
        setAll(limit ? sorted.slice(0, limit) : sorted);
        setLoading(false);
      });
    }
  }, [region, limit, channelsOnly]);

  const toggle = (id) => {
    setChosen(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  // Nothing is kept until Save: the picks are a draft while the sheet is open,
  // and Cancel leaves them as they were. A pick that is not in the loaded list
  // (another region's service) is kept as it was rather than dropped.
  const initialIds = initial.map(p => p.id);
  const dirty = chosen.length !== initialIds.length || chosen.some(id => !initialIds.includes(id));

  const handleSave = async () => {
    if (saving || loading) return;
    if (!dirty) { onClose(); return; }
    const loaded = all
      .filter(p => chosen.includes(p.provider_id))
      .map(p => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path }));
    const kept = initial.filter(p => chosen.includes(p.id) && !loaded.some(l => l.id === p.id));
    setSaving(true);
    setError(null);
    // onSave resolves true or false. On failure the sheet stays open and says
    // so here, because the page's own error banner is hidden behind it.
    const ok = await onSave([...kept, ...loaded]).catch(() => false);
    if (ok) { onClose(); return; }
    setError(SETTINGS_VIEW.errors.failedToSaveStreamingPlatforms);
    setSaving(false);
  };

  const visible = search.trim()
    ? all.filter(p => p.provider_name.toLowerCase().includes(search.trim().toLowerCase()))
    : all;

  const close = useStableClose(onClose, saving);

  return (
    <ResponsiveDialog
      title={title}
      onClose={close}
      tall
      footer={<DialogActions busy={saving} error={error}
        primary={{ label: saving ? COMMON.saving : COMMON.save, onClick: handleSave, disabled: loading }} />}
    >
      {loading ? (
        <div className="loading-state"><PlotLoader size="sm" /></div>
      ) : (
        <div style={{ padding: '1rem' }}>
          {hint && (
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.75rem', lineHeight: 1.4 }}>{hint}</p>
          )}
          <div style={{ marginBottom: '0.75rem' }}>
            <SearchField placeholder="Search…" value={search} onChange={setSearch} />
          </div>
          <div className="providers-select-grid">
            {visible.map(p => (
              <div
                key={p.provider_id}
                className={`provider-select-card interactive-surface${chosen.includes(p.provider_id) ? ' selected' : ''}`}
                onClick={() => toggle(p.provider_id)}
                {...getButtonLikeProps({
                  onPress: () => toggle(p.provider_id),
                  label: `${chosen.includes(p.provider_id) ? COMMON.deselect : COMMON.select} ${p.provider_name}`,
                  pressed: chosen.includes(p.provider_id),
                })}
              >
                <img src={logoUrl(p.logo_path, 'w92')} alt={p.provider_name} />
                <span>{p.provider_name}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}

/* ── Genre picker modal ── */
function GenrePicker({ selected, onSave, onClose }) {
  const { genres: allGenres, loading, error, retry } = useGenres();
  // Snapshot the saved genre names at open: the parent re-renders while this is open.
  const [initial] = useState(selected);
  const [chosen, setChosen] = useState(
    allGenres.filter(g => initial.includes(g.name)).map(g => g.id)
  );
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    if (allGenres.length === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- seed local selection once genres load
    setChosen(allGenres.filter(g => initial.includes(g.name)).map(g => g.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-seed when the genre list itself loads
  }, [allGenres.length]);

  const toggle = (id) => {
    setChosen(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  // Nothing is kept until Save: the picks are a draft while the sheet is open,
  // and Cancel leaves them as they were.
  const chosenNames = allGenres.filter(g => chosen.includes(g.id)).map(g => g.name);
  const knownInitial = initial.filter(n => allGenres.some(g => g.name === n));
  const dirty = chosenNames.length !== knownInitial.length || chosenNames.some(n => !knownInitial.includes(n));
  const canSave = !loading && !error;

  // Same contract as ProviderPicker: onSave resolves true or false, and the
  // sheet stays open and says so on failure.
  const handleSave = async () => {
    if (saving || !canSave) return;
    if (!dirty) { onClose(); return; }
    setSaving(true);
    setSaveError(null);
    const ok = await onSave(chosenNames).catch(() => false);
    if (ok) { onClose(); return; }
    setSaveError(SETTINGS_VIEW.errors.failedToSaveGenres);
    setSaving(false);
  };

  const close = useStableClose(onClose, saving);

  return (
    <ResponsiveDialog
      title={SETTINGS_VIEW.integrations.genresLabel}
      onClose={close}
      footer={<DialogActions busy={saving} error={saveError}
        primary={{ label: saving ? COMMON.saving : COMMON.save, onClick: handleSave, disabled: !canSave }} />}
    >
      {/* Keyed off `loading`, not `allGenres.length` — an empty list used to
          be indistinguishable from "still fetching", so a failed load left
          this sheet spinning forever with no way to recover. */}
      {loading ? (
        <div className="loading-state"><PlotLoader size="sm" /></div>
      ) : error ? (
        <div style={{ padding: '2rem 1rem', textAlign: 'center' }}>
          <p style={{ margin: '0 0 1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            {SETTINGS_VIEW.genres.loadError}
          </p>
          <button type="button" className="btn btn-secondary" onClick={retry}>
            {SETTINGS_VIEW.genres.tryAgain}
          </button>
        </div>
      ) : (
        <div style={{ padding: '1rem' }}>
          <ChipRow>
            {allGenres.map(g => (
              <Chip
                key={g.id}
                label={g.name}
                selected={chosen.includes(g.id)}
                onClick={() => toggle(g.id)}
                ariaLabel={`${chosen.includes(g.id) ? COMMON.deselect : COMMON.select} ${g.name}`}
              />
            ))}
          </ChipRow>
        </div>
      )}
    </ResponsiveDialog>
  );
}

/* ── Profile photo ── */
// AVATAR_MAX_MB comes from @plot/core/profileFields.js so the public profile
// page's picker enforces the same cap this one does.
const AVATAR_VIEW = 288;   // crop viewport size (css px)
const AVATAR_OUT = 512;    // exported avatar size (px)

function clampNum(v, min, max) { return Math.min(max, Math.max(min, v)); }

/* Crop + zoom modal — pan by dragging, zoom with the slider, exported as a square JPEG. */
function AvatarCropModal({ src, saving, onCancel, onSave }) {
  // Cancel, Escape and a click outside do nothing while the photo uploads.
  const close = useStableClose(onCancel, saving);
  const imgRef = useRef(null);
  const dragRef = useRef(null);
  const [nat, setNat] = useState(null); // natural { w, h }
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const baseScale = nat ? Math.max(AVATAR_VIEW / nat.w, AVATAR_VIEW / nat.h) : 1;
  const scale = baseScale * zoom;
  const dw = nat ? nat.w * scale : 0;
  const dh = nat ? nat.h * scale : 0;

  const clampOffset = (o, w, h) => ({
    x: clampNum(o.x, AVATAR_VIEW - w, 0),
    y: clampNum(o.y, AVATAR_VIEW - h, 0),
  });

  const onImgLoad = (e) => {
    const w = e.target.naturalWidth, h = e.target.naturalHeight;
    const bs = Math.max(AVATAR_VIEW / w, AVATAR_VIEW / h);
    const ndw = w * bs, ndh = h * bs;
    setNat({ w, h });
    setZoom(1);
    setOffset({ x: (AVATAR_VIEW - ndw) / 2, y: (AVATAR_VIEW - ndh) / 2 });
  };

  const handleZoom = (next) => {
    if (!nat) { setZoom(next); return; }
    const prev = baseScale * zoom;
    const ns = baseScale * next;
    const c = AVATAR_VIEW / 2;
    const ix = (c - offset.x) / prev;
    const iy = (c - offset.y) / prev;
    setOffset(clampOffset({ x: c - ix * ns, y: c - iy * ns }, nat.w * ns, nat.h * ns));
    setZoom(next);
  };

  const onPointerDown = (e) => {
    if (saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (e) => {
    if (!dragRef.current || !nat) return;
    const nx = dragRef.current.ox + (e.clientX - dragRef.current.px);
    const ny = dragRef.current.oy + (e.clientY - dragRef.current.py);
    setOffset(clampOffset({ x: nx, y: ny }, dw, dh));
  };
  const onPointerUp = (e) => {
    dragRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
  };

  const handleSave = () => {
    if (!nat || saving || !imgRef.current) return;
    const sx = -offset.x / scale;
    const sy = -offset.y / scale;
    const sSize = AVATAR_VIEW / scale;
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_OUT;
    canvas.height = AVATAR_OUT;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(imgRef.current, sx, sy, sSize, sSize, 0, 0, AVATAR_OUT, AVATAR_OUT);
    canvas.toBlob((blob) => { if (blob) onSave(blob); }, 'image/jpeg', 0.9);
  };

  return (
    <ResponsiveDialog
      title="Crop photo"
      label="Crop your photo"
      onClose={close}
      size="compact"
      footer={<DialogActions busy={saving}
        primary={{ label: saving ? COMMON.saving : SETTINGS_VIEW.avatar.savePhoto, onClick: handleSave, disabled: !nat }} />}
    >
      <div style={{ padding: '1rem 1.1rem 1.1rem' }}>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
          Drag to reposition, use the slider to zoom.
        </p>

        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          style={{
            position: 'relative', width: AVATAR_VIEW, maxWidth: '100%', height: AVATAR_VIEW,
            margin: '0 auto', borderRadius: 'var(--radius-md)', overflow: 'hidden',
            background: '#000', cursor: saving ? 'default' : 'grab', touchAction: 'none', userSelect: 'none',
          }}
        >
          <img
            ref={imgRef}
            src={safeImageSrc(src)}
            alt=""
            onLoad={onImgLoad}
            draggable={false}
            style={{ position: 'absolute', left: offset.x, top: offset.y, width: dw, height: dh, maxWidth: 'none', pointerEvents: 'none' }}
          />
          {/* Circular crop guide — dims everything outside the circle. */}
          <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)', pointerEvents: 'none' }} />
        </div>

        <input
          type="range" min="1" max="3" step="0.01" value={zoom}
          onChange={(e) => handleZoom(parseFloat(e.target.value))}
          disabled={saving || !nat}
          aria-label="Zoom"
          style={{ width: '100%', marginTop: '0.9rem', accentColor: 'var(--accent)' }}
        />
      </div>
    </ResponsiveDialog>
  );
}

function AvatarSetting({ user, profile, refreshProfile, onError }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [cropSrc, setCropSrc] = useState(null);
  const avatarUrl = profile?.avatar_url || null;
  const initial = (profile?.display_name || profile?.username || user?.email || '?').trim().charAt(0).toUpperCase();

  const handlePick = () => { if (!busy) inputRef.current?.click(); };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onError(null);
    const check = validateAvatarFile(file);
    if (!check.ok) {
      onError(check.reason === 'too-large'
        ? SETTINGS_VIEW.avatar.tooLarge(check.maxMb)
        : SETTINGS_VIEW.avatar.chooseImageFile);
      return;
    }
    setCropSrc(URL.createObjectURL(file));
  };

  const closeCrop = () => {
    setCropSrc((prev) => { if (prev) URL.revokeObjectURL(prev); return null; });
  };

  const handleCropped = async (blob) => {
    setBusy(true);
    const path = `${user.id}/avatar.jpg`;
    const { error: upErr } = await supabase.storage
      .from('avatars')
      .upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '31536000' });
    if (upErr) { setBusy(false); onError(upErr.message || SETTINGS_VIEW.avatar.uploadFailed); return; }

    const { data } = supabase.storage.from('avatars').getPublicUrl(path);
    // Cache-bust so a replaced photo at the same path refreshes immediately.
    // The object itself is cached for a year; the query string is the bust.
    const publicUrl = `${data.publicUrl}?v=${Date.now()}`;
    const { error: dbErr } = await updateProfile({ userId: user.id, patch: { avatar_url: publicUrl } });
    setBusy(false);
    closeCrop();
    if (dbErr) { onError(dbErr.message || SETTINGS_VIEW.avatar.saveFailed); return; }
    refreshProfile();
  };

  const handleRemove = async () => {
    if (busy || !avatarUrl) return;
    onError(null);
    setBusy(true);
    // Best-effort cleanup of any stored object for this user (extension may vary).
    const { data: files } = await supabase.storage.from('avatars').list(user.id);
    if (files?.length) {
      await supabase.storage.from('avatars').remove(files.map((f) => `${user.id}/${f.name}`));
    }
    const { error } = await updateProfile({ userId: user.id, patch: { avatar_url: null } });
    setBusy(false);
    if (error) { onError(error.message || SETTINGS_VIEW.avatar.removeFailed); return; }
    refreshProfile();
  };

  return (
    <>
      <div className="settings-row" style={{ cursor: 'default' }}>
        <div className="settings-row-left">
          <div
            aria-hidden="true"
            style={{
              width: 32, height: 32, borderRadius: '50%', overflow: 'hidden',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'var(--accent-dim)', color: 'var(--accent-text)',
              fontFamily: 'var(--font-display)', fontSize: '0.85rem', fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {avatarUrl
              ? <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              : initial}
          </div>
          <div>
            <div className="settings-row-label">{SETTINGS_VIEW.avatar.profilePhoto}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {busy ? COMMON.saving : avatarUrl && PUBLIC_PROFILES_ENABLED ? SETTINGS_VIEW.avatar.shownOnProfile : SETTINGS_VIEW.avatar.sizeHint(AVATAR_MAX_MB)}
            </div>
          </div>
        </div>
        <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
          <SettingsTextAction onClick={handlePick} disabled={busy}>
            {avatarUrl ? SETTINGS_VIEW.avatar.change : SETTINGS_VIEW.avatar.addPhoto}
          </SettingsTextAction>
          {avatarUrl && (
            <SettingsTextAction onClick={handleRemove} disabled={busy} tone="danger">
              Remove
            </SettingsTextAction>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleFile}
        />
      </div>
      {cropSrc && (
        <AvatarCropModal
          src={cropSrc}
          saving={busy}
          onCancel={busy ? () => {} : closeCrop}
          onSave={handleCropped}
        />
      )}
    </>
  );
}

/* ── Feedback panel ── */
const FEEDBACK_TYPES = [
  {
    id: 'bug',
    label: SETTINGS_VIEW.feedback.bugReportLabel,
    icon: '✦',
    description: SETTINGS_VIEW.feedback.bugReportDescription,
  },
  {
    id: 'feature',
    label: SETTINGS_VIEW.feedback.featureRequestLabel,
    icon: '✳',
    description: SETTINGS_VIEW.feedback.featureRequestDescription,
  },
  {
    id: 'general',
    label: SETTINGS_VIEW.feedback.generalFeedbackLabel,
    icon: '✺',
    description: SETTINGS_VIEW.feedback.generalFeedbackDescription,
  },
];

const MAX_IMAGES   = 3;
const MAX_IMAGE_MB = 5;

/**
 * Blocked accounts, with unblock. Guideline 1.2 asks for a visible list, not
 * just the act of blocking: a block you cannot find again is a block you cannot
 * undo.
 *
 * This renders identity for accounts the ordinary paths deliberately hide from
 * the viewer, which is why useBlocks reads through the list_blocked_users RPC
 * rather than selecting a table.
 */
function BlockedAccounts({ viewerId }) {
  const { blocked, loading, busy, unblock } = useBlocks(viewerId);

  return (
    <div className="settings-group">
      <div className="settings-group-title">{MODERATION.blockedTitle}</div>
      {loading ? null : blocked.length === 0 ? (
        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left">
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{MODERATION.blockedEmpty}</div>
          </div>
        </div>
      ) : (
        blocked.map(account => (
          <div key={account.id} className="settings-row" style={{ cursor: 'default' }}>
            <div className="settings-row-left">
              <div>
                <div className="settings-row-label">{account.display_name || account.username}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>@{account.username}</div>
              </div>
            </div>
            <SettingsTextAction onClick={() => unblock(account.id)} disabled={busy}>
              {MODERATION.unblockAction}
            </SettingsTextAction>
          </div>
        ))
      )}
    </div>
  );
}

export function FeedbackPanel({ user, initialType, onClose, allTypes = false }) {
  // "Report a Bug" (initialType 'bug') only offers the bug card; "Leave Feedback"
  // (any other entry point) offers feature request + general feedback only.
  // The sidebar combines all feedback entry points in one composer.
  const visibleTypes = allTypes ? FEEDBACK_TYPES : initialType === 'bug'
    ? FEEDBACK_TYPES.filter(entry => entry.id === 'bug')
    : FEEDBACK_TYPES.filter(entry => entry.id !== 'bug');
  const [type,      setType]      = useState(allTypes ? 'general' : initialType === 'bug' ? 'bug' : visibleTypes[0].id);
  const [message,   setMessage]   = useState('');
  const [images,    setImages]    = useState([]); // [{ file, preview }]
  const [status,    setStatus]    = useState('idle'); // idle | submitting | done | error
  const [errorMessage, setErrorMessage] = useState('');
  const [imagesSkipped, setImagesSkipped] = useState(false);
  const imagesRef = useRef([]);
  const selectedType = visibleTypes.find(entry => entry.id === type) || visibleTypes[0];
  const messageCount = message.length;

  const addImages = (files) => {
    const picked = [...files];
    const accepted = picked.filter(f => isAllowedFeedbackAttachment(f) && f.size <= MAX_IMAGE_MB * 1024 * 1024);
    setImagesSkipped(accepted.length < picked.length);
    const valid = accepted.slice(0, MAX_IMAGES - images.length);
    setImages(prev => [
      ...prev,
      ...valid.map(f => ({ file: f, preview: URL.createObjectURL(f) })),
    ]);
  };

  const removeImage = (idx) => {
    setImages(prev => {
      URL.revokeObjectURL(prev[idx].preview);
      return prev.filter((_, i) => i !== idx);
    });
  };

  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  useEffect(() => () => {
    imagesRef.current.forEach(image => URL.revokeObjectURL(image.preview));
  }, []);

  const handleSubmit = async () => {
    if (!message.trim()) return;
    setStatus('submitting');
    setErrorMessage('');

    // Upload first so we can keep the feedback row and attachment set in sync.
    const attachmentPaths = [];
    const attachmentUrls = [];
    for (const { file } of images) {
      const path = buildFeedbackAttachmentPath(file.name);
      const { error: upErr } = await supabase.storage
        .from('feedback-attachments')
        .upload(path, file, { contentType: file.type });

      if (upErr) {
        if (attachmentPaths.length > 0) {
          await supabase.storage.from('feedback-attachments').remove(attachmentPaths);
        }
        setStatus('error');
        setErrorMessage('We could not upload one of your screenshots. Remove it or try again.');
        return;
      }

      attachmentPaths.push(path);
      // Private bucket: getPublicUrl 403s. A signed URL is what the Linear issue and
      // the feedback row can open. If the browser cannot mint one, store the
      // storage path. notify-feedback signs the archived copy with the
      // service role, and that path is still something it can parse.
      const signed = await feedbackAttachmentSignedUrl(supabase.storage, path);
      attachmentUrls.push(signed.url || path);
    }

    const { error } = await submitFeedback({
      userId: user?.id,
      userEmail: user?.email,
      type,
      message,
      attachments: attachmentUrls,
      screen: window.location.pathname,
    });

    if (error) {
      if (attachmentPaths.length > 0) {
        await supabase.storage.from('feedback-attachments').remove(attachmentPaths);
      }
      setStatus('error');
      setErrorMessage(SETTINGS_VIEW.feedback.notSaved);
      return;
    }

    setStatus('done');
    track(EVENTS.FEEDBACK_SUBMITTED, { type, has_attachments: attachmentUrls.length > 0 });
  };

  const close = useStableClose(onClose);

  // Send sits bottom right; once it is sent, Cancel in the header closes.
  return (
    <ResponsiveDialog
      title={SETTINGS_VIEW.feedback.panelTitle}
      onClose={close}
      tall
      footer={status === 'done' ? null : <DialogActions busy={status === 'submitting'}
        primary={{ label: status === 'submitting' ? COMMON.sending : COMMON.send, onClick: handleSubmit, disabled: !message.trim() }} />}
    >
      {status === 'done' ? (
        <div className="feedback-success">
          <div className="feedback-success-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ width: 22, height: 22 }}>
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <div className="feedback-success-title">Feedback received</div>
          <div className="feedback-success-body">
            Thanks. This has been captured for the product backlog, and any attachments will stay linked to the report.
          </div>
        </div>
      ) : (
        <div className="feedback-panel-body">
          <div className="feedback-panel-intro">
            <p>
              Found a bug, have a feature idea, or want to sharpen the product taste? Send it here.
            </p>
          </div>

          <div className="feedback-type-grid">
            {visibleTypes.map(entry => (
              <button
                key={entry.id}
                onClick={() => setType(entry.id)}
                className={`feedback-type-card${type === entry.id ? ' is-active' : ''}`}
              >
                <span className="feedback-type-icon" aria-hidden="true">{entry.icon}</span>
                <span className="feedback-type-label">{entry.label}</span>
                <span className="feedback-type-description">{entry.description}</span>
              </button>
            ))}
          </div>

          <div className="feedback-composer">
            <div className="feedback-composer-top">
              <div>
                <div className="feedback-composer-label">{selectedType.label}</div>
                <div className="feedback-composer-hint">
                  {type === 'bug'
                    ? 'Tell us what happened, where it happened, and how to reproduce it.'
                    : type === 'feature'
                      ? 'Describe the capability you want and the job it would help you do.'
                      : 'Share anything about the product, writing, pacing, or overall feel.'}
                </div>
              </div>
              <div className="feedback-count">{messageCount} / {FEEDBACK_MAX}</div>
            </div>

            <textarea
              value={message}
              onChange={e => setMessage(e.target.value.slice(0, FEEDBACK_MAX))}
              maxLength={FEEDBACK_MAX}
              className="feedback-textarea"
              placeholder={
                type === 'bug'
                  ? 'Describe what happened and what you expected instead…'
                  : type === 'feature'
                    ? 'Describe the idea, the flow, and why it matters…'
                    : 'Share your thoughts on what feels strong, weak, missing, or unfinished…'
              }
              rows={7}
            />
          </div>

          <div className="feedback-attachments">
            {images.map((img, i) => (
              <div key={i} className="feedback-attachment">
                <img src={safeImageSrc(img.preview)} alt="" />
                <button
                  onClick={() => removeImage(i)}
                  aria-label="Remove image"
                  className="feedback-attachment-remove"
                >✕</button>
              </div>
            ))}
            {images.length < MAX_IMAGES && (
              <label className="feedback-attach-btn" title="Attach image">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={{ width: 18, height: 18 }}>
                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                </svg>
                <span>Add screenshots</span>
                <input
                  type="file"
                  accept={FEEDBACK_ATTACHMENT_MIME_TYPES.join(',')}
                  multiple
                  style={{ display: 'none' }}
                  onChange={e => { addImages(e.target.files); e.target.value = ''; }}
                />
              </label>
            )}
          </div>
          <div className="feedback-helper">
            Up to {MAX_IMAGES} images, {MAX_IMAGE_MB}MB each. Helpful for bugs, optional for everything else.
          </div>
          {imagesSkipped && (
            <p className="feedback-error" role="status">{SETTINGS_VIEW.feedback.imagesSkipped}</p>
          )}

          {status === 'error' && (
            <p className="feedback-error" role="alert">
              {errorMessage || COMMON.genericError}
            </p>
          )}
        </div>
      )}
    </ResponsiveDialog>
  );
}

/* ═══════════════════════════════════════
   SettingsView
═══════════════════════════════════════ */
export default function SettingsView() {
  const { profile, user, themeMode, themeFamily, setThemeMode, setThemeFamily, refreshProfile, watchlist, watching, reminders, customLists, premiumExtras } = useApp();
  // Premium's extras (the live calendar feed, following people): members and
  // the 14 days (core freeType.js premiumExtrasOn). Billing rows still read premium.isPremium.
  const extrasOn = premiumExtras === true;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSection = SETTINGS_SECTIONS.some(item => item.id === searchParams.get('section')) ? searchParams.get('section') : 'account';
  const changeSection = (section) => {
    setActionError(null);
    setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('section', section); return next; });
  };
  const premium = usePremium(profile);
  const [themeUpgrade, setThemeUpgrade] = useState(null); // Premium family a Free viewer tapped
  // The upgrade sheet reason for another Premium row a Free viewer tapped
  // (calendar feed, automatic imports). These used to open a confirm box
  // that led to the plans page.
  const [premiumGate, setPremiumGate] = useState(null);
  const { events: calEvents, loading: calLoading } = useCalendar(
    watchlist?.items ?? [],
    watching?.items ?? [],
    watching?.fetchSeason,
    reminders?.reminders ?? [],
  );

  const [letterboxdPrompt, setLetterboxdPrompt] = useState(() => readLetterboxdImportPrompt(user?.id));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- re-read the device reminder when the signed-in user changes
    setLetterboxdPrompt(readLetterboxdImportPrompt(user?.id));
  }, [user?.id]);
  const [showProviders,       setShowProviders]       = useState(false);
  const [savingProviders,     setSavingProviders]     = useState(false);
  const [savingMarketingEmails, setSavingMarketingEmails] = useState(false);
  const [savingLifecycleEmails, setSavingLifecycleEmails] = useState(false);
  // null until read; a failed read leaves the row hidden rather than guess.
  const [lifecycleEmailsEnabled, setLifecycleEmailsEnabled] = useState(null);
  useEffect(() => {
    let live = true;
    loadLifecycleEmails(user?.id).then((on) => { if (live) setLifecycleEmailsEnabled(on); });
    return () => { live = false; };
  }, [user?.id]);
  const [savingKidsContent, setSavingKidsContent] = useState(false);
  const [savingVisibility, setSavingVisibility] = useState(false);
  const [providerDraft,       setProviderDraft]       = useState(null);
  const [showGenres,          setShowGenres]          = useState(false);
  const [savingGenres,        setSavingGenres]        = useState(false);
  const [genreDraft,          setGenreDraft]          = useState(null);
  const [showRegion,          setShowRegion]          = useState(false);
  const [showTimezone,        setShowTimezone]        = useState(false);
  const [feedbackType,        setFeedbackType]        = useState(null);
  const [showClearWatchlist,  setShowClearWatchlist]  = useState(false);
  const [confirmSignOut,      setConfirmSignOut]      = useState(false);
  const [clearingHistory,     setClearingHistory]     = useState(false);
  const [clearingWatchlist,   setClearingWatchlist]   = useState(false);
  const [generatingCalToken,  setGeneratingCalToken]  = useState(false);
  const [exportingData,       setExportingData]       = useState(false);
  const [calTokenCopied,      setCalTokenCopied]      = useState(false);
  const [localCalToken,       setLocalCalToken]       = useState(null);
  const [usernameDraft,       setUsernameDraft]       = useState(null);
  const [usernameStatus,      setUsernameStatus]      = useState(null); // null|checking|available|taken|invalid|saving|saved|error
  const [nameDraft,           setNameDraft]           = useState(null); // null = display, string = editing
  const [savingName,          setSavingName]          = useState(false);
  const [nameError,           setNameError]           = useState(null);
  const [emailDraft,          setEmailDraft]          = useState(null); // null = display, string = editing
  const [emailSaving,         setEmailSaving]         = useState(false);
  const [emailError,          setEmailError]          = useState(null); // inline error shown while editing
  const [emailNotice,         setEmailNotice]         = useState(null); // post-save confirmation note shown in display mode
  const [resendVerifyStatus,  setResendVerifyStatus]  = useState(null); // null|sending|sent|error
  const [actionError,         setActionError]         = useState(null);
  const [confirmModal,        setConfirmModal]        = useState(null); // { title, message, confirmLabel, danger, onConfirm }
  const [billingReturn,       setBillingReturn]       = useState(null); // null|'premium'

  const showConfirm = useCallback((opts) => setConfirmModal(opts), [setConfirmModal]);

  // Back from Stripe checkout: thank the user and re-pull the profile a few
  // times — the webhook that flips is_premium can lag the redirect.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get('checkout');
    if (!checkout) return;
    navigate('/settings?section=billing', { replace: true });
    const returnState = checkout === 'success' ? 'premium' : null;
    if (returnState) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reflect the external checkout return URL in local UI state
      setBillingReturn(returnState);
    }
    if (checkout === 'success') {
      // Home shows "Your first week of Premium" from here on. Counted once,
      // when the week really starts, so a paid upgrade with no card view
      // after it can be told apart from a card that never started.
      if (beginPremiumFirstWeek(user?.id)) track(EVENTS.PREMIUM_FIRST_WEEK_STARTED);
      const timers = [1500, 4000, 9000].map(ms => setTimeout(() => refreshProfile(), ms));
      return () => timers.forEach(clearTimeout);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount for the return-URL params
  }, []);

  // Use optimistic local value so the URL appears immediately after generation
  const calendarToken = localCalToken ?? profile?.calendar_token ?? null;
  const calFeedUrl = calendarToken ? edgeFunctionUrl('calendar-feed', { token: calendarToken }) : null;

  const { share: shareProfileLink, copied: profileUrlCopied } = useShare();

  const username      = profile?.username || '';
  const isPublic      = !!profile?.is_public;
  const usernameValue = usernameDraft ?? username;
  const usernameDirty = usernameValue.trim().toLowerCase() !== username.toLowerCase();
  const profileUrl    = buildProfileShareUrl({ username });
  // Sync local token back to null once profile catches up (or if revoked elsewhere)
  useEffect(() => {
    const shouldClearLocalToken = localCalToken && (
      profile?.calendar_token === localCalToken ||
      profile?.calendar_token === null
    );
    if (shouldClearLocalToken) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- local optimistic token should clear once persisted state catches up
      setLocalCalToken(null);
    }
  }, [profile?.calendar_token, localCalToken]);

  useEffect(() => {
    if (!providerDraft) return;
    if (JSON.stringify(profile?.streaming_providers ?? []) !== JSON.stringify(providerDraft)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clear optimistic state once persisted profile data catches up
    setProviderDraft(null);
    setSavingProviders(false);
  }, [profile?.streaming_providers, providerDraft]);


  useEffect(() => {
    if (!genreDraft) return;
    if (JSON.stringify(profile?.genres ?? []) !== JSON.stringify(genreDraft)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clear optimistic state once persisted profile data catches up
    setGenreDraft(null);
    setSavingGenres(false);
  }, [profile?.genres, genreDraft]);

  const providers      = providerDraft ?? profile?.streaming_providers ?? [];
  const marketingEmailsEnabled = !!profile?.marketing_emails;
  const genres         = genreDraft ?? profile?.genres ?? [];
  const region         = profile?.region || DEFAULT_REGION;
  const timezone  = profile?.timezone || '';
  const includeKidsContent = profile?.include_kids_content ?? true;

  const saveProviders = async (newProviders) => {
    setActionError(null);
    setProviderDraft(newProviders);
    setSavingProviders(true);

    const { error } = await updateProfile({ userId: user.id, patch: { streaming_providers: newProviders } });

    setSavingProviders(false);

    if (error) {
      setProviderDraft(null);
      setActionError(error.message || SETTINGS_VIEW.errors.failedToSaveStreamingPlatforms);
      return false;
    }

    refreshProfile();
    return true;
  };


  const saveGenres = async (newGenres) => {
    setActionError(null);
    setGenreDraft(newGenres);
    setSavingGenres(true);

    const { error } = await updateProfile({ userId: user.id, patch: { genres: newGenres } });

    setSavingGenres(false);

    if (error) {
      setGenreDraft(null);
      setActionError(error.message || SETTINGS_VIEW.errors.failedToSaveGenres);
      return false;
    }

    refreshProfile();
    return true;
  };

  const handleToggleKidsContent = async () => {
    if (savingKidsContent) return;
    setSavingKidsContent(true);
    setActionError(null);
    const { error } = await updateProfile({ userId: user.id, patch: { include_kids_content: !includeKidsContent } });
    setSavingKidsContent(false);
    if (error) { setActionError(error.message); return; }
    refreshProfile();
  };

  // Marketing consent, so it only ever moves on a deliberate action here (or in
  // the digest prompt). A database trigger mirrors the flag onto the sending
  // list, which is also what an unsubscribe link writes back to.
  const toggleMarketingEmails = async () => {
    if (savingMarketingEmails) return;
    const next = !marketingEmailsEnabled;
    setActionError(null);
    setSavingMarketingEmails(true);
    const { error } = await updateProfile({ userId: user.id, patch: { marketing_emails: next } });
    setSavingMarketingEmails(false);
    if (error) {
      setActionError(error.message || SETTINGS_VIEW.errors.failedToUpdateMarketingEmails);
      return;
    }
    track(next ? EVENTS.MARKETING_EMAILS_OPTED_IN : EVENTS.MARKETING_EMAILS_OPTED_OUT, { source: 'settings' });
    refreshProfile();
  };

  // Tips and updates: the lifecycle emails. Same switch as the sign-up box and
  // every one of those emails' Unsubscribe link (lifecycleEmails.js).
  const toggleLifecycleEmails = async () => {
    if (savingLifecycleEmails) return;
    setActionError(null);
    setSavingLifecycleEmails(true);
    const next = !lifecycleEmailsEnabled;
    const { error } = await setLifecycleEmails({ userId: user.id, enabled: next, source: 'settings' });
    setSavingLifecycleEmails(false);
    if (error) {
      setActionError(error.message || SETTINGS_VIEW.errors.failedToUpdateMarketingEmails);
      return;
    }
    setLifecycleEmailsEnabled(next);
  };

  const saveRegion = async (code) => {
    setActionError(null);
    const { error } = await updateProfile({ userId: user.id, patch: { region: code } });

    // Shown inside the open sheet (RegionPicker), not in the page banner behind it.
    if (error) return { error: error.message || SETTINGS_VIEW.region.failedToSaveRegion };

    setTmdbRegion(code);
    refreshProfile();
    setShowRegion(false);
    return { error: null };
  };

  const saveTimezone = async (tz) => {
    setActionError(null);
    const { error } = await updateProfile({ userId: user.id, patch: { timezone: tz } });
    // Shown inside the open sheet (TimezonePicker), which stays open.
    if (error) return { error: error.message || SETTINGS_VIEW.timezone.failedToSaveTimezone };

    setUserTimezone(tz);
    refreshProfile();
    setShowTimezone(false);
    // Clear any pending nudge dismissal so the banner doesn't re-appear
    try { localStorage.removeItem('plot_tz_dismissed'); } catch { /* storage unavailable */ }
    return { error: null };
  };

  const handleClearHistory = () => {
    showConfirm({
      title: SETTINGS_VIEW.confirm.clearWatchHistoryTitle,
      message: SETTINGS_VIEW.confirm.clearWatchHistoryMessage,
      confirmLabel: SETTINGS_VIEW.confirm.clearHistory,
      danger: true,
      onConfirm: async () => {
        setActionError(null);
        setClearingHistory(true);
        const { error } = await clearWatchHistory({ userId: user.id });
        setClearingHistory(false);
        if (error) {
          setActionError(error.message || SETTINGS_VIEW.errors.failedToClearWatchHistory);
          return false;
        }
        track(EVENTS.HISTORY_CLEARED, {});
        return true;
      },
    });
  };

  const handleClearLists = async ({ saved, watching: clearWatching, customListIds }) => {
    setActionError(null);
    setShowClearWatchlist(false);
    setClearingWatchlist(true);

    const results = await Promise.all([
      clearSavedAndWatching({ userId: user.id, saved, watching: clearWatching }),
      ...customListIds.map(id => customLists.deleteList(id).then(ok => ({ error: ok ? null : new Error(SETTINGS_VIEW.errors.failedToDeleteCustomList) }))),
    ]);
    const firstError = results.find(result => result.error)?.error;
    if (firstError) {
      setActionError(firstError.message || SETTINGS_VIEW.errors.failedToClearLists);
      setClearingWatchlist(false);
      return;
    }

    await Promise.all([
      saved ? watchlist.reload() : Promise.resolve(),
      clearWatching ? watching.reload() : Promise.resolve(),
    ]);
    track(EVENTS.WATCHLIST_CLEARED, { saved, watching: clearWatching, customListCount: customListIds.length });
    setClearingWatchlist(false);
  };

  const handleDeleteAccount = () => {
    showConfirm({
      title: SETTINGS_VIEW.confirm.deleteAccountTitle,
      message: SETTINGS_VIEW.confirm.deleteAccountMessage,
      confirmLabel: SETTINGS_VIEW.confirm.deleteAccount,
      danger: true,
      confirmPhrase: SETTINGS_VIEW.confirm.deleteAccountPhrase,
      onConfirm: async (typedPhrase) => {
        setActionError(null);
        const result = await deleteAccountAndSignOut({
          supabase,
          fetchImpl: fetch,
          deleteAccountUrl: edgeFunctionUrl('delete-account'),
          confirmationPhrase: typedPhrase,
          onDeleted: async () => {
            track(EVENTS.ACCOUNT_DELETED, {});
            // The sign-in page says the account is gone. "/" would leave for the
            // marketing site, which cannot read this tab's note.
            markAccountDeleted(globalThis.sessionStorage);
            window.location.href = '/login';
          },
        });

        if (!result.ok) {
          setActionError(result.error);
          return false;
        }

        return true;
      },
    });
  };

  const handleExportData = async (format = 'json') => {
    if (exportingData) return;
    setActionError(null);
    setExportingData(format);
    try {
      const result = await fetchUserDataExport({
        supabase,
        fetchImpl: fetch,
        exportUrl: edgeFunctionUrl('export-user-data'),
      });
      if (!result.ok) {
        setActionError(result.error);
        return;
      }
      if (format === 'csv') downloadCsvExport(result.payload);
      else downloadDataExport(result.payload);
      track(EVENTS.DATA_EXPORTED, { format });
    } catch (err) {
      setActionError(err?.message || SETTINGS_VIEW.errors.failedToExportData);
    } finally {
      setExportingData(false);
    }
  };

  const handleGenerateCalToken = async () => {
    setGeneratingCalToken(true);
    const token = crypto.randomUUID();
    const { error } = await updateProfile({ userId: user.id, patch: { calendar_token: token } });
    if (error) {
      console.error('[calendar] failed to save token:', error.message);
      setGeneratingCalToken(false);
      return;
    }
    setLocalCalToken(token);
    setGeneratingCalToken(false);
    track(EVENTS.CALENDAR_FEED_GENERATED, {});
    refreshProfile();
  };

  const handleRevokeCalToken = () => {
    showConfirm({
      title: SETTINGS_VIEW.confirm.revokeCalendarLinkTitle,
      message: SETTINGS_VIEW.confirm.revokeCalendarLinkMessage,
      confirmLabel: SETTINGS_VIEW.confirm.revoke,
      danger: true,
      onConfirm: async () => {
        setActionError(null);
        const { error } = await updateProfile({ userId: user.id, patch: { calendar_token: null } });
        if (error) {
          setActionError(error.message || SETTINGS_VIEW.errors.failedToRevokeCalendarLink);
          return false;
        }
        setLocalCalToken(null);
        refreshProfile();
        return true;
      },
    });
  };

  const handleCopyCalUrl = async () => {
    if (!calFeedUrl) return;
    await navigator.clipboard.writeText(calFeedUrl);
    setCalTokenCopied(true);
    setTimeout(() => setCalTokenCopied(false), 2000);
  };

  // Debounced username availability check while editing.
  useEffect(() => {
    if (usernameDraft === null) return;          // not editing
    if (!usernameDirty) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reset validation state when editing returns to the saved username
      setUsernameStatus(null);
      return;
    }
    const candidate = usernameDraft.trim().toLowerCase();
    if (!USERNAME_RE.test(candidate)) { setUsernameStatus('invalid'); return; }
    let cancelled = false;
    setUsernameStatus('checking');
    const t = setTimeout(async () => {
      const { data, error } = await supabase.rpc('username_available', { p_username: candidate });
      if (cancelled) return;
      setUsernameStatus(error ? 'error' : (data ? 'available' : 'taken'));
    }, 350);
    return () => { cancelled = true; clearTimeout(t); };
  }, [usernameDraft, usernameDirty]);

  const handleSaveUsername = async () => {
    const candidate = usernameValue.trim().toLowerCase();
    if (!usernameDirty) { setUsernameDraft(null); return; }
    if (!USERNAME_RE.test(candidate)) { setUsernameStatus('invalid'); return; }
    setUsernameStatus('saving');
    const { data: free, error: chkErr } = await supabase.rpc('username_available', { p_username: candidate });
    if (chkErr) { setUsernameStatus('error'); return; }
    if (!free) { setUsernameStatus('taken'); return; }
    const { error } = await updateProfile({ userId: user.id, patch: { username: candidate } });
    if (error) { setUsernameStatus(isScreenedTextError(error) ? 'notAllowed' : isDuplicateUsernameError(error) ? 'taken' : 'error'); return; }
    setUsernameDraft(null);
    setUsernameStatus('saved');
    setTimeout(() => setUsernameStatus(null), 2000);
    refreshProfile();
  };

  // ── Name change ───────────────────────────────────────────────────────────
  const currentName = profile?.display_name || '';
  const nameValue    = nameDraft ?? '';
  const nameDirty    = nameDraft !== null && nameValue.trim() !== currentName.trim();

  const startEditName  = () => { setNameError(null); setNameDraft(currentName); };
  const cancelEditName = () => { setNameDraft(null); setNameError(null); };

  const handleSaveName = async () => {
    const next = nameValue.trim();
    if (next === currentName.trim()) { cancelEditName(); return; }
    if (!next) { setNameError(SETTINGS_VIEW.errors.enterAName); return; }
    if (next.length > 50) { setNameError('Keep it under 50 characters.'); return; }
    setSavingName(true);
    setNameError(null);
    const { error } = await updateProfile({ userId: user.id, patch: { display_name: next } });
    setSavingName(false);
    if (error) { setNameError(isScreenedTextError(error) ? MODERATION.textNotAllowed : (error.message || SETTINGS_VIEW.errors.couldNotUpdateName)); return; }
    setNameDraft(null);
    refreshProfile();
  };

  // ── Email change ──────────────────────────────────────────────────────────
  // Supabase requires the new address to be confirmed via a link before the
  // change takes effect, so the row shows a "check your inbox" note rather than
  // updating optimistically. Uniqueness (one email per account) is enforced by
  // Supabase Auth, which returns an error for an address already in use.
  const currentEmail = user?.email || '';
  const emailValue   = emailDraft ?? '';
  const emailDirty   = emailDraft !== null
    && emailValue.trim() !== ''
    && emailValue.trim().toLowerCase() !== currentEmail.toLowerCase();
  // Confirm email is off at the Supabase project level, so signup no longer
  // blocks on this — it's surfaced here instead, checkable any time.
  const emailVerified = !!user?.email_confirmed_at;

  const startEditEmail  = () => { setEmailNotice(null); setEmailError(null); setEmailDraft(currentEmail); };
  const cancelEditEmail = () => { setEmailDraft(null); setEmailError(null); };

  const handleResendVerification = async () => {
    if (resendVerifyStatus === 'sending' || resendVerifyStatus === 'sent') return;
    setResendVerifyStatus('sending');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: currentEmail,
      options: { emailRedirectTo: getAuthCallbackUrl() },
    });
    setResendVerifyStatus(error ? 'error' : 'sent');
  };

  const handleSaveEmail = async () => {
    const next = emailValue.trim();
    if (next.toLowerCase() === currentEmail.toLowerCase()) { cancelEditEmail(); return; }
    if (!EMAIL_RE.test(next)) { setEmailError(SETTINGS_VIEW.errors.enterAValidEmail); return; }
    setEmailSaving(true);
    setEmailError(null);
    const { error } = await supabase.auth.updateUser({ email: next });
    setEmailSaving(false);
    if (error) {
      setEmailError(
        /already|registered|exists|in use/i.test(error.message || '')
          ? SETTINGS_VIEW.errors.emailAlreadyInUse
          : (error.message || SETTINGS_VIEW.errors.couldNotUpdateEmail)
      );
      return;
    }
    setEmailDraft(null);
    setEmailNotice(`We sent a confirmation link to ${next}. Your email updates once you open it.`);
  };

  const handleTogglePublic = async () => {
    if (savingVisibility || !user) return;
    setSavingVisibility(true);
    const { error } = await updateProfile({ userId: user.id, patch: { is_public: !isPublic } });
    setSavingVisibility(false);
    if (error) { setActionError(error.message); return; }
    track(EVENTS.PROFILE_VISIBILITY_CHANGED, { is_public: !isPublic });
    refreshProfile();
  };

  const handleShareProfile = () => {
    if (!profileUrl) return;
    // Native share sheet where available, clipboard fallback otherwise.
    return shareProfileLink({
      url: profileUrl,
      title: username ? SETTINGS_VIEW.shareTitleWithUsername(username) : SETTINGS_VIEW.shareTitleDefault,
      text: SHARING.profileText(profile?.display_name || username),
      event: 'profile_shared',
    });
  };

  return (
    <>
      <SettingsPage
        section={activeSection}
        onSection={changeSection}
        onSignOut={() => setConfirmSignOut(true)}
        account={{
          name: profile?.display_name || username || currentEmail,
          username,
          avatarUrl: profile?.avatar_url || null,
          isPremium: premium.isPremium,
        }}
      >
        {actionError && <p className="settings-error" role="alert">{actionError}</p>}
        {activeSection === 'account' && <>
      {/* Public profile */}
      <div className="settings-group">
        <div className="settings-group-title">Profile</div>
        <AvatarSetting
          user={user}
          profile={profile}
          refreshProfile={refreshProfile}
          onError={setActionError}
        />

        {/* Username */}
        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left" style={{ flex: 1, minWidth: 0 }}>
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
              </svg>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="settings-row-label">Username</div>
              {usernameDraft === null ? (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {username}
                </div>
              ) : (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.35rem' }}>
                    <input
                      type="text"
                      value={usernameValue}
                      spellCheck={false}
                      autoCapitalize="none"
                      maxLength={30}
                      autoFocus
                      aria-label="Username"
                      onChange={(e) => setUsernameDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                      style={{
                        flex: 1, minWidth: 0, padding: '0.45rem 0.6rem',
                        borderRadius: 'var(--radius-sm, 8px)', border: '1px solid var(--border-control)',
                        background: 'var(--surface)', color: 'var(--text-primary)', fontSize: '0.9rem',
                      }}
                    />
                  </div>
                  <div style={{
                    fontSize: '0.72rem', marginTop: '0.3rem', minHeight: '1rem',
                    color: usernameStatus === 'available' || usernameStatus === 'saved' ? 'var(--accent)'
                      : usernameStatus === 'taken' || usernameStatus === 'notAllowed' || usernameStatus === 'invalid' || usernameStatus === 'error' ? 'var(--danger)'
                      : 'var(--text-muted)',
                  }}>
                    {usernameStatus === 'checking' && SETTINGS_VIEW.username.checkingAvailability}
                    {usernameStatus === 'available' && SETTINGS_VIEW.username.available}
                    {usernameStatus === 'taken' && SETTINGS_VIEW.username.taken}
                    {usernameStatus === 'notAllowed' && MODERATION.textNotAllowed}
                    {usernameStatus === 'invalid' && SETTINGS_VIEW.username.formatHint}
                    {usernameStatus === 'saving' && COMMON.saving}
                    {usernameStatus === 'saved' && COMMON.saved}
                    {usernameStatus === 'error' && SETTINGS_VIEW.username.error}
                  </div>
                </>
              )}
            </div>
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0, alignSelf: 'center' }}>
            {usernameDraft === null ? (
              <SettingsTextAction onClick={() => setUsernameDraft(username)}>
                Edit
              </SettingsTextAction>
            ) : (
              <SettingsTextAction
                disabled={usernameStatus === 'checking' || usernameStatus === 'saving' || usernameStatus === 'invalid' || usernameStatus === 'taken'}
                onClick={handleSaveUsername}
              >
                Save
              </SettingsTextAction>
            )}
          </div>
        </div>

      </div>
      {/* Account */}
      <div className="settings-group" style={{ marginTop: '0.75rem' }}>
        <div className="settings-group-title">Account</div>
        <div className="settings-row" style={{ cursor: 'default', alignItems: nameDraft === null ? 'center' : 'flex-start' }}>
          <div className="settings-row-left" style={{ flex: 1, minWidth: 0 }}>
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            </div>
            {nameDraft === null ? (
              <div style={{ minWidth: 0 }}>
                <span className="settings-row-label" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {currentName || SETTINGS_VIEW.addYourName}
                </span>
              </div>
            ) : (
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="settings-row-label">Name</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.35rem' }}>
                  <input
                    type="text"
                    value={nameValue}
                    maxLength={50}
                    autoFocus
                    aria-label="Name"
                    onChange={(e) => { setNameDraft(e.target.value); if (nameError) setNameError(null); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && nameDirty && !savingName) handleSaveName();
                      if (e.key === 'Escape') cancelEditName();
                    }}
                    style={{
                      flex: 1, minWidth: 0, padding: '0.45rem 0.6rem',
                      borderRadius: 'var(--radius-sm, 8px)', border: '1px solid var(--border-control)',
                      background: 'var(--surface)', color: 'var(--text-primary)', fontSize: '0.9rem',
                    }}
                  />
                </div>
                <div style={{
                  fontSize: '0.72rem', marginTop: '0.3rem', minHeight: '1rem',
                  color: nameError ? 'var(--danger)' : 'var(--text-muted)',
                }}>
                  {nameError || (savingName ? 'Saving…' : '')}
                </div>
              </div>
            )}
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
            {nameDraft === null ? (
              <SettingsTextAction onClick={startEditName}>{COMMON.edit}</SettingsTextAction>
            ) : (
              <>
                <SettingsTextAction onClick={cancelEditName}>{COMMON.cancel}</SettingsTextAction>
                <SettingsTextAction tone="primary" onClick={handleSaveName} disabled={savingName || !nameDirty}>{COMMON.save}</SettingsTextAction>
              </>
            )}
          </div>
        </div>

        <div className="settings-row" style={{ cursor: 'default', alignItems: emailDraft === null ? 'center' : 'flex-start' }}>
          <div className="settings-row-left" style={{ flex: 1, minWidth: 0 }}>
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            </div>
            {emailDraft === null ? (
              <div style={{ minWidth: 0 }}>
                <span className="settings-row-label" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{currentEmail}</span>
                {emailNotice && (
                  <div style={{ fontSize: '0.72rem', marginTop: '0.3rem', color: 'var(--accent)', lineHeight: 1.4 }}>{emailNotice}</div>
                )}
                {!emailNotice && !emailVerified && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.72rem', marginTop: '0.3rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                    <span>Not verified</span>
                    <SettingsTextAction
                      onClick={handleResendVerification}
                      disabled={resendVerifyStatus === 'sending' || resendVerifyStatus === 'sent'}
                    >
                      {resendVerifyStatus === 'sending' ? COMMON.sending : resendVerifyStatus === 'sent' ? SETTINGS_VIEW.verifyEmail.sent : resendVerifyStatus === 'error' ? SETTINGS_VIEW.verifyEmail.tryAgain : SETTINGS_VIEW.verifyEmail.verifyNow}
                    </SettingsTextAction>
                  </div>
                )}
              </div>
            ) : (
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="settings-row-label">Email</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.35rem' }}>
                  <input
                    type="email"
                    value={emailValue}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoComplete="email"
                    inputMode="email"
                    aria-label="Email address"
                    onChange={(e) => { setEmailDraft(e.target.value); if (emailError) setEmailError(null); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && emailDirty && !emailSaving) handleSaveEmail();
                      if (e.key === 'Escape') cancelEditEmail();
                    }}
                    style={{
                      flex: 1, minWidth: 0, padding: '0.45rem 0.6rem',
                      borderRadius: 'var(--radius-sm, 8px)', border: '1px solid var(--border-control)',
                      background: 'var(--surface)', color: 'var(--text-primary)', fontSize: '0.9rem',
                    }}
                  />
                </div>
                <div style={{
                  fontSize: '0.72rem', marginTop: '0.3rem', minHeight: '1rem',
                  color: emailError ? 'var(--danger)' : 'var(--text-muted)',
                }}>
                  {emailError || (emailSaving ? 'Saving…' : 'You’ll get a link to confirm the new address.')}
                </div>
              </div>
            )}
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
            {emailDraft === null ? (
              <SettingsTextAction onClick={startEditEmail}>{COMMON.edit}</SettingsTextAction>
            ) : (
              <>
                <SettingsTextAction onClick={cancelEditEmail}>{COMMON.cancel}</SettingsTextAction>
                <SettingsTextAction tone="primary" onClick={handleSaveEmail} disabled={emailSaving || !emailDirty}>{COMMON.save}</SettingsTextAction>
              </>
            )}
          </div>
        </div>

        {/* Theme */}
        <SettingsThemeRows
          mode={themeMode}
          family={themeFamily}
          setMode={setThemeMode}
          setFamily={setThemeFamily}
          isPremium={isPremiumProfile(profile)}
          onLocked={(id) => setThemeUpgrade(id)}
          onPreview={() => navigate('/settings/themes')}
          // A small chip that says the word, as on iPhone (Savannah, 30 Dec 2026).
          premiumBadge={<span className="settings-premium-chip">{APP_SHELL.premium}</span>}
        />
        {themeUpgrade && <UpgradeSheet reason="themes" family={themeUpgrade} onClose={() => setThemeUpgrade(null)} />}

      </div>
      <div className="settings-group"><div className="settings-group-title">{SETTINGS_VIEW.page.emailPreferences}</div>
        {lifecycleEmailsEnabled !== null && <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2Z"/></svg>
            </div>
            <div>
              <div className="settings-row-label">{SETTINGS_VIEW.lifecycleEmails.label}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.12rem' }}>
                {lifecycleEmailsEnabled
                  ? SETTINGS_VIEW.lifecycleEmails.onHint
                  : SETTINGS_VIEW.lifecycleEmails.offHint}
              </div>
            </div>
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
            <SettingsSwitch label={SETTINGS_VIEW.lifecycleEmails.label} checked={lifecycleEmailsEnabled} disabled={savingLifecycleEmails} onChange={toggleLifecycleEmails} saves />
          </div>
        </div>}
        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 6 10-6"/></svg>
            </div>
            <div>
              <div className="settings-row-label">{SETTINGS_VIEW.marketingEmails.label}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.12rem' }}>
                {marketingEmailsEnabled
                  ? SETTINGS_VIEW.marketingEmails.onHint
                  : SETTINGS_VIEW.marketingEmails.offHint}
              </div>
            </div>
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
            <SettingsSwitch label={SETTINGS_VIEW.marketingEmails.label} checked={marketingEmailsEnabled} disabled={savingMarketingEmails} onChange={toggleMarketingEmails} saves />
          </div>
        </div>
      </div>
        </>}
        {activeSection === 'viewing' && <>
      <div className="settings-group">
        <div className="settings-group-title">{SETTINGS_VIEW.page.whereYouWatch}</div>
        <SettingsPreferenceRow label={SETTINGS_VIEW.integrations.streamingPlatformsLabel} value={settingsSelectionSummary(providers)} disabled={savingProviders} onEdit={() => setShowProviders(true)} />
        <SettingsPreferenceRow label={SETTINGS_VIEW.page.regionLabel} value={regionName(region)} onEdit={() => { setActionError(null); setShowRegion(true); }} />
        <SettingsPreferenceRow label={SETTINGS_VIEW.page.timezoneLabel} value={timezone ? fmtTz(timezone) : COMMON.notSet} onEdit={() => setShowTimezone(true)} />
      </div>
      <div className="settings-group">
        <div className="settings-group-title">{SETTINGS_VIEW.page.whatYouWatch}</div>
        <SettingsPreferenceRow label={SETTINGS_VIEW.integrations.genresLabel} value={genres.length ? SETTINGS_VIEW.integrations.selectedCount(genres.length) : SETTINGS_VIEW.page.noneSelected} disabled={savingGenres} onEdit={() => setShowGenres(true)} />
        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="8.5" cy="10" r="1"/><circle cx="15.5" cy="10" r="1"/><path d="M8 15s1.5 2 4 2 4-2 4-2"/></svg>
            </div>
            <div>
              <div className="settings-row-label">{SETTINGS_VIEW.kidsContent.label}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {includeKidsContent
                  ? SETTINGS_VIEW.kidsContent.onHint
                  : SETTINGS_VIEW.kidsContent.offHint}
              </div>
            </div>
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
            <SettingsSwitch label={SETTINGS_VIEW.kidsContent.label} checked={includeKidsContent} disabled={savingKidsContent} onChange={handleToggleKidsContent} saves />
          </div>
        </div>

      </div>
      {/* One Alerts group for the watchlist and episode switches (Savannah, 29 Dec 2026). */}
      {user?.id ? (
        <div className="settings-group">
          <div className="settings-group-title">{SETTINGS_STAGE_B.groups.alerts}</div>
          <StreamingAlertsSettings userId={user.id} />
          <EpisodeAlertsSettings userId={user.id} />
        </div>
      ) : null}
      <MutedFilmsSettings userId={user?.id} />
      {/* People you follow opens Your people (FOLLOWS_ENABLED); the shows list is season-ready alerts. Neither is on yet. */}
      {PERSON_ALERTS_ENABLED && (FOLLOWS_ENABLED || SEASON_READY_ALERTS_ENABLED) && <PremiumAlertsSettings userId={user?.id} isPremium={extrasOn} />}
        </>}
        {activeSection === 'connections' && <>
        {letterboxdPrompt && (
          <div className="settings-row" style={{ cursor: 'default' }}>
            <div className="settings-row-left">
              <div className="settings-row-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
              </div>
              <div>
                <div className="settings-row-label">{IMPORT_VIEW.letterboxdFinishTitle}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  {IMPORT_VIEW.letterboxdFinishSub}
                </div>
              </div>
            </div>
            <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => navigate(`/import?source=letterboxd&from=${IMPORT_ENTRY_POINTS.IMPORT_PAGE}`)}
              >
                {IMPORT_VIEW.letterboxdFinishCta}
              </button>
              <button
                type="button"
                className="btn btn-text btn-sm"
                onClick={() => {
                  clearLetterboxdImport(user?.id);
                  setLetterboxdPrompt(null);
                  createImportReporter({ entry: IMPORT_ENTRY_POINTS.IMPORT_PAGE }).abandoned(LETTERBOXD_IMPORT_ABANDON.DISMISSED);
                }}
              >
                {IMPORT_VIEW.letterboxdFinishDismiss}
              </button>
            </div>
          </div>
        )}

      <SettingsSources userId={user?.id} premium={premium} showConfirm={showConfirm} onPremiumGate={() => setPremiumGate('autoImport')} onSimklAutoSyncGate={() => setPremiumGate('simklAutoSync')} />

      {/* Calendar */}
      <div className="settings-group">
        <div className="settings-group-title">{SETTINGS_VIEW.calendarFeed.groupTitle}</div>


        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
              </svg>
            </div>
            <div>
              <div className="settings-row-label">
                {SETTINGS_VIEW.calendarFeed.subscribeLabel}{!extrasOn && <PremiumMark className="settings-premium-mark" />}
              </div>
              <div className={!extrasOn ? 'settings-row-hint settings-row-hint--hide-mobile' : undefined} style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {!extrasOn
                  ? SETTINGS_VIEW.calendarFeed.needsPremium
                  : (calendarToken ? SETTINGS_VIEW.calendarFeed.liveFeedPrivate : SETTINGS_VIEW.calendarFeed.getUrlHint)}
              </div>
            </div>
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
            {!extrasOn ? (
              <>
                <SettingsTextAction onClick={() => setPremiumGate('calendarFeed')}>
                  {COMMON.seePremium}
                </SettingsTextAction>
                {calendarToken && (
                  <SettingsTextAction onClick={handleRevokeCalToken} tone="danger">
                    {SETTINGS_VIEW.confirm.revoke}
                  </SettingsTextAction>
                )}
              </>
            ) : calendarToken ? (
              <>
                <SettingsTextAction onClick={handleCopyCalUrl}>
                  {calTokenCopied ? COMMON.copied : SETTINGS_VIEW.calendarFeed.copyLink}
                </SettingsTextAction>
                <SettingsTextAction onClick={handleRevokeCalToken} tone="danger">
                  {SETTINGS_VIEW.confirm.revoke}
                </SettingsTextAction>
              </>
            ) : (
              <SettingsTextAction disabled={generatingCalToken} onClick={handleGenerateCalToken}>
                {generatingCalToken ? SETTINGS_VIEW.calendarFeed.generating : SETTINGS_VIEW.calendarFeed.generateLink}
              </SettingsTextAction>
            )}
          </div>
        </div>

        {/* Export */}
        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                <line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
                <line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
            </div>
            <div>
              <div className="settings-row-label">{SETTINGS_VIEW.calendarFeed.exportLabel}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {calLoading ? SETTINGS_VIEW.calendarFeed.loadingEvents : SETTINGS_VIEW.calendarFeed.eventCount(calEvents.length)}
              </div>
            </div>
          </div>
          <SettingsTextAction
            disabled={calLoading || calEvents.length === 0}
            onClick={() => downloadICS(calEvents)}
          >
            {SETTINGS_VIEW.calendarFeed.downloadIcs}
          </SettingsTextAction>
        </div>

      </div>
        </>}
        {activeSection === 'billing' && <FreePlanSetting profile={profile} />}
        {activeSection === 'billing' && <SettingsBilling
          isPremium={premium.isPremium} canManage={premium.canManage} billing={premium.billing} busy={premium.busy} error={premium.error} onManage={premium.openPortal} checkoutAvailable={premium.checkoutAvailable}
          notice={billingReturn === 'premium' ? (premium.isPremium ? SETTINGS_VIEW.premium.activeThankYou : SETTINGS_VIEW.billing.confirming) : null}
        />}
        {activeSection === 'privacy' && <>
          <div className="settings-group">
        {/* Visibility */}
        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left" style={{ flex: 1, minWidth: 0 }}>
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
              </svg>
            </div>
            <div className="settings-row-label">{isPublic ? PROFILE_PRIVACY.publicLabel : PROFILE_PRIVACY.privateLabel}</div>
          </div>
          <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
            <SettingsSwitch label={SETTINGS_VIEW.page.privacyLabel} checked={isPublic} disabled={savingVisibility} onChange={handleTogglePublic} saves />
          </div>
        </div>

        {/* Who can see Want to Watch: its own setting, separate from the profile. */}
        <div className="settings-row" style={{ cursor: 'default', display: 'block' }}>
          <WatchlistVisibilitySetting />
        </div>

        {/* Shareable link — works for private profiles too (logged-in visitors
            can still request to follow). Hidden with public profiles. The two
            switches above stay on purpose: the profile's public data is still
            served outside the app, so a person must be able to turn it off. */}
        {PUBLIC_PROFILES_ENABLED && profileUrl && (
          <div className="settings-row" style={{ cursor: 'default' }}>
            <div className="settings-row-left" style={{ minWidth: 0 }}>
              <div className="settings-row-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
                </svg>
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="settings-row-label">Your profile link</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {profileUrl.replace(/^https?:\/\//, '')}
                </div>
              </div>
            </div>
            <div className="settings-inline-actions" style={{ flexShrink: 0 }}>
              <SettingsTextAction onClick={handleShareProfile}>
                {profileUrlCopied ? COMMON.copied : COMMON.share}
              </SettingsTextAction>
              <a className="settings-text-action" href={profileUrl} target="_blank" rel="noreferrer">
                <span>View</span><span aria-hidden="true">→</span>
              </a>
            </div>
          </div>
        )}


      </div>

          <BlockedAccounts viewerId={user?.id} />
          <div className="settings-group">
        {/* Export all data */}
        <div className="settings-row" style={{ cursor: 'default' }}>
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </div>
            <div>
              <div className="settings-row-label">{SETTINGS_VIEW.export.label}</div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {SETTINGS_VIEW.export.hint}
              </div>
            </div>
          </div>
          <div className="settings-inline-actions settings-inline-actions--stack-mobile" style={{ flexShrink: 0 }}>
            <SettingsTextAction
              disabled={!!exportingData}
              onClick={() => handleExportData('json')}
            >
              {exportingData === 'json' ? SETTINGS_VIEW.export.preparing : SETTINGS_VIEW.export.downloadJson}
            </SettingsTextAction>
            <SettingsTextAction
              disabled={!!exportingData}
              onClick={() => handleExportData('csv')}
            >
              {exportingData === 'csv' ? SETTINGS_VIEW.export.preparing : SETTINGS_VIEW.export.downloadCsv}
            </SettingsTextAction>
          </div>
        </div>
          </div>
<details className="settings-danger-details"><summary>{SETTINGS_VIEW.page.resetData}</summary>      {/* Danger zone */}
      <div className="settings-group">
        <div className="settings-group-title">{SETTINGS_VIEW.dangerZone.groupTitle}</div>

        <div
          className="settings-row interactive-surface"
          onClick={clearingWatchlist ? undefined : () => setShowClearWatchlist(true)}
          style={{ cursor: clearingWatchlist ? 'default' : 'pointer' }}
          {...getButtonLikeProps({
            onPress: () => setShowClearWatchlist(true),
            disabled: clearingWatchlist,
            label: SETTINGS_VIEW.dangerZone.clearListsAria,
          })}
        >
          <div className="settings-row-left">
            <div className="settings-row-icon" style={{ borderColor: 'var(--danger-border)', color: 'var(--danger)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
            </div>
            <span className="settings-row-label" style={{ color: clearingWatchlist ? 'var(--text-muted)' : undefined }}>
              {clearingWatchlist ? SETTINGS_VIEW.clearing : SETTINGS_VIEW.dangerZone.clearListsLabel}
            </span>
          </div>
          <span aria-hidden="true">→</span>
        </div>

        <div
          className="settings-row interactive-surface"
          onClick={clearingHistory ? undefined : handleClearHistory}
          style={{ cursor: clearingHistory ? 'default' : 'pointer' }}
          {...getButtonLikeProps({
            onPress: handleClearHistory,
            disabled: clearingHistory,
            label: SETTINGS_VIEW.dangerZone.clearWatchHistoryAria,
          })}
        >
          <div className="settings-row-left">
            <div className="settings-row-icon" style={{ borderColor: 'var(--danger-border)', color: 'var(--danger)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>
            </div>
            <span className="settings-row-label" style={{ color: clearingHistory ? 'var(--text-muted)' : undefined }}>
              {clearingHistory ? SETTINGS_VIEW.clearing : SETTINGS_VIEW.dangerZone.clearWatchHistoryLabel}
            </span>
          </div>
          <span aria-hidden="true">→</span>
        </div>

        <div
          className="settings-row interactive-surface"
          onClick={handleDeleteAccount}
          style={{ color: 'var(--danger)' }}
          {...getButtonLikeProps({ onPress: handleDeleteAccount, label: SETTINGS_VIEW.dangerZone.deleteAccountAria })}
        >
          <div className="settings-row-left">
            <div className="settings-row-icon" style={{ borderColor: 'var(--danger-border)', color: 'var(--danger)' }}>
              <svg viewBox="0 0 24 24"><polyline points="3,6 5,6 21,6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
            </div>
            <span className="settings-row-label" style={{ color: 'var(--danger)' }}>{SETTINGS_VIEW.dangerZone.deleteAccountLabel}</span>
          </div>
          <span aria-hidden="true">→</span>
        </div>
      </div>

</details>        </>}
        {activeSection === 'help' && <>
      {/* Support */}
      <div className="settings-group">
        <div className="settings-group-title">{SETTINGS_VIEW.support.groupTitle}</div>
        <div
          className="settings-row interactive-surface"
          onClick={() => setFeedbackType('bug')}
          {...getButtonLikeProps({ onPress: () => setFeedbackType('bug'), label: SETTINGS_VIEW.support.reportABugAria })}
        >
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L14.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
            </div>
            <span className="settings-row-label">{SETTINGS_VIEW.support.reportABugLabel}</span>
          </div>
          <div className="settings-row-value">
            <span aria-hidden="true">→</span>
          </div>
        </div>
        <div
          className="settings-row interactive-surface"
          onClick={() => setFeedbackType('feature')}
          {...getButtonLikeProps({ onPress: () => setFeedbackType('feature'), label: SETTINGS_VIEW.support.leaveFeedbackAria })}
        >
          <div className="settings-row-left">
            <div className="settings-row-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            </div>
            <span className="settings-row-label">{SETTINGS_VIEW.support.leaveFeedbackLabel}</span>
          </div>
          <div className="settings-row-value">
            <span aria-hidden="true">→</span>
          </div>
        </div>
      </div>

      {/* Credits — TMDB's API terms ask for the notice on an About/Credits
          surface, not only in the legal pages. See copy/settingsView.js. */}
      <div className="settings-group">
        <div className="settings-group-title">{SETTINGS_VIEW.credits.groupTitle}</div>
        <div className="settings-credits">
          <p className="settings-credits-intro">{SETTINGS_VIEW.credits.intro}</p>
          {/* TMDB also asks for their approved logo alongside this notice. Drop
              the official SVG at apps/web/public/tmdb.svg and swap this span for
              an <img src="/tmdb.svg" class="settings-credit-logo">; the style is
              already defined. Not shipped yet because the asset is theirs to
              provide, and a wrong or redrawn mark is worse than none. */}
          <div className="settings-credit">
            <span className="settings-credit-name">{SETTINGS_VIEW.credits.tmdbName}</span>
            <p className="settings-credit-notice">{SETTINGS_VIEW.credits.tmdbNotice}</p>
          </div>
          <div className="settings-credit">
            <span className="settings-credit-name">{SETTINGS_VIEW.credits.justwatchName}</span>
            <p className="settings-credit-notice">{SETTINGS_VIEW.credits.justwatchNotice}</p>
          </div>
          <div className="settings-credit">
            <span className="settings-credit-name">{SETTINGS_VIEW.credits.tvmazeName}</span>
            <p className="settings-credit-notice">{SETTINGS_VIEW.credits.tvmazeNotice}</p>
          </div>
          <div className="settings-credit">
            <span className="settings-credit-name">{SETTINGS_VIEW.credits.omdbName}</span>
            <p className="settings-credit-notice">{SETTINGS_VIEW.credits.omdbNotice}</p>
          </div>
          {SETTINGS_VIEW.credits.igdbNotice && (
            <div className="settings-credit">
              <span className="settings-credit-name">{SETTINGS_VIEW.credits.igdbName}</span>
              <p className="settings-credit-notice">{SETTINGS_VIEW.credits.igdbNotice}</p>
            </div>
          )}
          {SETTINGS_VIEW.credits.anilistNotice && (
            <div className="settings-credit">
              <span className="settings-credit-name">{SETTINGS_VIEW.credits.anilistName}</span>
              <p className="settings-credit-notice">{SETTINGS_VIEW.credits.anilistNotice}</p>
            </div>
          )}
          {SETTINGS_VIEW.credits.openLibraryNotice && (
            <div className="settings-credit">
              <span className="settings-credit-name">{SETTINGS_VIEW.credits.openLibraryName}</span>
              <p className="settings-credit-notice">{SETTINGS_VIEW.credits.openLibraryNotice}</p>
            </div>
          )}
        </div>
      </div>

      <div className="settings-legal-links">
        <Link className="settings-text-action" to="/terms">{COMMON.termsOfService}<span aria-hidden="true">→</span></Link>
        <Link className="settings-text-action" to="/privacy">{COMMON.privacyPolicy}<span aria-hidden="true">→</span></Link>
      </div>
        </>}
      </SettingsPage>
      {confirmSignOut && (
        <ConfirmModal
          title={SETTINGS_VIEW.page.signOutTitle}
          message={SETTINGS_VIEW.page.signOutMessage}
          confirmLabel={SETTINGS_VIEW.signOut}
          onConfirm={() => { navigate('/logout'); return true; }}
          onClose={() => setConfirmSignOut(false)}
        />
      )}

      {/* Provider picker modal */}
      {showProviders && (
        <ProviderPicker
          title={SETTINGS_VIEW.myPlatforms}
          region={region}
          selected={providers}
          onSave={saveProviders}
          onClose={() => setShowProviders(false)}
        />
      )}


      {showGenres && (
        <GenrePicker
          selected={genres}
          onSave={saveGenres}
          onClose={() => setShowGenres(false)}
        />
      )}

      {/* Clear Lists modal */}
      {showClearWatchlist && (
        <ClearWatchlistModal
          savedCount={watchlist.items?.length ?? 0}
          watchingCount={watching.items?.length ?? 0}
          customLists={customLists.lists}
          onClear={handleClearLists}
          onClose={() => setShowClearWatchlist(false)}
        />
      )}

      {/* Region picker modal */}
      {showRegion && (
        <RegionPicker
          current={region}
          onSave={saveRegion}
          onClose={() => setShowRegion(false)}
        />
      )}

      {/* Timezone picker modal */}
      {showTimezone && (
        <TimezonePicker
          current={timezone}
          onSave={saveTimezone}
          onClose={() => setShowTimezone(false)}
        />
      )}

      {/* Feedback panel */}
      {feedbackType && (
        <FeedbackPanel user={user} initialType={feedbackType} onClose={() => setFeedbackType(null)} />
      )}

      {/* Outside the section blocks on purpose: the buttons that open it live in
          Connections, and only one section is mounted at a time. */}
      {premiumGate && <UpgradeSheet reason={premiumGate} onClose={() => setPremiumGate(null)} />}
      {confirmModal && (
        <ConfirmModal
          {...confirmModal}
          onClose={() => setConfirmModal(null)}
        />
      )}
    </>
  );
}
