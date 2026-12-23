// Settings > Themes (/settings/themes): each theme family as a live light and
// dark pair, plus the Light / Dark / System control. A Premium viewer applies
// a family with a click, and so does anyone inside their 14 days ("Premium is
// on for 14 days"); a Free viewer can look, and a Premium card opens the
// upgrade sheet with that family's preview instead of applying it (no session
// preview). Web only for now: mobile parity is
// https://github.com/savblack/PLOT/issues/1090.
import { useEffect, useState } from 'react';
import { appHintsKey, markAppHintDone, parseAppHints, serialiseAppHints } from '@plot/core/appHints.js';
import { readStorage, writeStorage } from '../utils/storage.js';
import BackLink from './BackLink.jsx';
import { THEME_FAMILIES, THEME_MODES, isPremiumFamily } from '@plot/core/themes.js';
import { useApp } from '../hooks/useApp.js';
import { SETTINGS_VIEW } from '../copy/settingsView.js';
import { ThemeMiniaturePair } from './ThemeMiniature.jsx';
import UpgradeSheet from './UpgradeSheet.jsx';
import './ThemesGallery.css';
import PremiumMark from './PremiumMark.jsx';
import PremiumGateButton from './PremiumGateButton.jsx';

const A = SETTINGS_VIEW.appearance;
const G = A.gallery;

export default function ThemesGallery() {
  // Premium, or inside the 14 days (core freeType.js premiumExtrasOn, read once in App.jsx).
  const { themeMode, themeFamily, setThemeMode, setThemeFamily, premiumThemes, user } = useApp();
  const userId = user?.id ?? null;
  // Opening Themes, from anywhere, puts the "Make Plot yours" hint and the
  // Settings "Try themes" note away on this device (core appHints.js).
  useEffect(() => {
    if (!userId) return;
    const key = appHintsKey(userId);
    const state = parseAppHints(readStorage(key));
    const next = markAppHintDone(state, 'make-plot-yours');
    if (next !== state) writeStorage(key, serialiseAppHints(next));
  }, [userId]);
  const isPremium = premiumThemes === true;
  const [locked, setLocked] = useState(null);

  const pick = (id) => {
    if (!setThemeFamily(id)) setLocked(id);
  };

  return (
    <div className="themes-gallery">
      <BackLink to="/settings?section=account" label={G.back} />
      <div className="themes-head">
        <h2 className="themes-title">{G.title}</h2>
        <div className="settings-theme-tabs" role="tablist" aria-label={A.optionsLabel}>
          {THEME_MODES.map(m => (
            <button key={m} type="button" role="tab" aria-selected={themeMode === m} className={`settings-theme-tab${themeMode === m ? ' is-active' : ''}`} onClick={() => setThemeMode(m)}>
              {A.modes[m]}
            </button>
          ))}
        </div>
      </div>
      {/* A Free account gets the Premium button beside the intro. It used to
          sit in a bordered banner of its own under it. */}
      <div className="themes-intro-row">
        <p className="themes-intro">{G.intro}</p>
        {!isPremium && <PremiumGateButton reason="themes" />}
      </div>
      <ul className="themes-grid" aria-label={A.themesOptionsLabel}>
        {THEME_FAMILIES.map(id => {
          const premium = isPremiumFamily(id);
          const inUse = themeFamily === id;
          const name = A.families[id];
          return (
            <li key={id}>
              <button
                type="button"
                className={`themes-card${inUse ? ' is-active' : ''}`}
                aria-pressed={inUse}
                aria-label={premium && !isPremium ? A.lockedTheme(name) : G.applyLabel(name)}
                onClick={() => pick(id)}
              >
                <ThemeMiniaturePair family={id} />
                <span className="themes-card-foot">
                  <span className="themes-card-name">{name}</span>
                  {(inUse || !isPremium) && (
                    <span className={`themes-card-tag${inUse ? ' is-active' : ''}`}>
                      {inUse ? G.inUse : premium ? <PremiumMark /> : G.free}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {locked && <UpgradeSheet reason="themes" family={locked} onClose={() => setLocked(null)} />}
    </div>
  );
}
