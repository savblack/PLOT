import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { STAGE_B_ENABLED } from '@plot/core/features.js';
import { useApp } from '../hooks/useApp.js';
import SearchStageB from './stageB/SearchStageB.jsx';

/* /search used to be a page with Titles / Talent / Friends tabs. Search is now
   the palette (SearchPalette.jsx), so this route only exists for old links and
   the mobile-width header icon's aria-current: it opens the palette over Home
   and gets out of the way. */
function SearchRedirect() {
  const { openSearch } = useApp();
  const navigate = useNavigate();

  useEffect(() => {
    navigate('/home', { replace: true });
    openSearch();
  }, [navigate, openSearch]);

  return null;
}

// Stage B makes Search a page again (components/stageB/SearchStageB.jsx).
export default function SearchView() {
  return STAGE_B_ENABLED ? <SearchStageB /> : <SearchRedirect />;
}
