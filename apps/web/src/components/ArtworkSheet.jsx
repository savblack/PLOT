// The customize control and the sheet. Web renders it. The sheet itself is
// useCustomizeArtwork.jsx; the groups and the save rules live in @plot/core so
// mobile shows the same choices.
import { ARTWORK } from '@plot/core/copy/artwork.js';
import { CUSTOM_LOOKS_ENABLED } from '@plot/core/features.js';
import { useCustomizeArtwork } from './useCustomizeArtwork.jsx';

/**
 * `icon`: the title panel's version (Nov 19), a round button over the artwork
 * beside the ✕, so the panel's title area carries only the title. The text
 * link stays for any other host.
 */
// Custom artwork is hidden with CUSTOM_LOOKS_ENABLED (features.js): the button
// is drawn nowhere, whichever surface asks. Stories render CustomizeArtworkButton.
export default function CustomizeArtwork(props) {
  if (!CUSTOM_LOOKS_ENABLED) return null;
  return <CustomizeArtworkButton {...props} />;
}

export function CustomizeArtworkButton({ mediaType, tmdbId, seasonNumber, defaults = {}, icon = false }) {
  const sheet = useCustomizeArtwork({ mediaType, tmdbId, seasonNumber, defaults });
  if (!sheet.available) return null;
  return (
    <>
      <button
        type="button"
        className={icon ? 'panel-artwork-icon-btn' : 'btn btn-text btn-sm panel-artwork-btn'}
        aria-label={icon ? ARTWORK.customize : undefined}
        title={icon ? ARTWORK.customize : undefined}
        onClick={sheet.open}
      >
        {icon ? (
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M21 16l-5-5-8 9" /></svg>
        ) : ARTWORK.customize}
      </button>
      {sheet.element}
    </>
  );
}

