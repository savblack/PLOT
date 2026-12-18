// The share sheet: the data and the sending behind ShareCardStageBView.jsx.
// Takes the same props as the live ShareCardSheet, so whatever opens that one
// can open this one instead while STAGE_B_ENABLED is on.
//
// Nothing about the cards is new. They come from buildShareCards / useShareCards
// (@plot/core), the picture is the live ShareCard component, and the PNG is made
// in the browser by utils/cardImage.js, exactly as before. Only the sheet around
// the card follows the new design: Copy link, Save image, and one Share button
// that hands the image to the device's own share sheet when it has one.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CARD_FORMATS, cardFilename, presetIndex, shareCaption } from '@plot/core/shareCards.js';
import { shareSheetLink, shareRoutes, shareSheetTitle, shareStep, shareUnlockLine } from '@plot/core/shareCardStageB.js';
import { SHARE_CARDS } from '@plot/core/copy/shareCards.js';
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import { EVENTS } from '@plot/core/analyticsEvents.js';
import { track } from '../../lib/analytics.js';
import { canCopyImages, cardToPng, copyImage, downloadBlob } from '../../utils/cardImage.js';
import { useApp } from '../../hooks/useApp.js';
import { useFocusCancel, useStableClose } from '../../hooks/useDialogClose.js';
import ShareCard from '../ShareCard.jsx';
import ShareCardStageBView from './ShareCardStageBView.jsx';

const S = PROFILE_STAGE_B.sheet;
// The widest the card is drawn: the pop-up's own width less its padding (Figma: 412 in a 460 pop-up).
const PREVIEW_MAX = 412;

function fileFor(blob, filename) {
  try { return new File([blob], filename, { type: 'image/png' }); } catch { return null; }
}
function canShareFile(file) {
  return !!file && typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
}

/**
 * @param {{
 *   cards: object[],            from buildShareCards()
 *   preset?: string,            card id to open on
 *   profile: object,            the owner (username for the link and the caption)
 *   source: string,             where it was opened from, for analytics
 *   loading?: boolean,          cards still on their way
 *   family?: string,            theme family to draw the cards in; defaults to the viewer's own
 *   onClose: () => void,
 * }} props
 */
export default function ShareCardStageB({ cards, preset, profile, source, loading = false, family, onClose }) {
  const app = useApp();
  const cardFamily = family ?? app?.themeFamily;
  const [index, setIndex] = useState(() => presetIndex(cards, preset));
  // When the cards arrive after the sheet opened, land on the preset then.
  const presetApplied = useRef(cards.length > 0);
  useEffect(() => {
    if (presetApplied.current || !cards.length) return;
    presetApplied.current = true;
    setIndex(presetIndex(cards, preset));
  }, [cards, preset]);
  const [format, setFormat] = useState('post');
  const [busy, setBusy] = useState(null);
  const [status, setStatus] = useState(null);
  const [scale, setScale] = useState(0.3);
  const cardRef = useRef(null);
  const stageRef = useRef(null);
  const bodyRef = useRef(null);
  const close = useStableClose(onClose);

  const card = cards[Math.min(index, cards.length - 1)];
  const size = CARD_FORMATS[format];
  const link = shareSheetLink(profile);

  useEffect(() => { track(EVENTS.SHARE_CARD_OPENED, { source, card: card?.id }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const step = useCallback((by) => { setStatus(null); setIndex(i => shareStep(i, by, cards.length)); }, [cards.length]);

  // Scale the native-size card to the stage's width.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const fit = () => {
      const w = Math.min(el.clientWidth, PREVIEW_MAX);
      const h = format === 'story' ? Math.min(window.innerHeight * 0.48, 520) : Infinity;
      setScale(Math.min(w / size.width, h / size.height));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [format, size.width, size.height]);

  // Focus starts on Cancel; the arrow keys move between cards.
  useFocusCancel(bodyRef);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [step]);

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(link);
      setStatus(S.linkCopied);
      track(EVENTS.SHARE_CARD_SENT, { card: card?.id, format, target: 'link' });
    } catch {
      setStatus(S.linkFailed);
    }
  }, [link, card, format]);

  const send = useCallback(async (button) => {
    if (busy || !card?.available) return;
    setBusy(button);
    setStatus(null);
    let blob;
    try {
      blob = await cardToPng(cardRef.current, size);
    } catch (err) {
      console.error('[share card]', err);
      setStatus(S.failed);
      setBusy(null);
      return;
    }
    const filename = cardFilename(card, format);
    const file = fileFor(blob, filename);
    const routes = button === 'download' ? ['download'] : shareRoutes({ canShareFiles: canShareFile(file), canCopyImages: canCopyImages() });
    let sent = null;
    for (const route of routes) {
      if (route === 'native') {
        try {
          await navigator.share({ files: [file], text: shareCaption(card, profile, SHARE_CARDS.captions) });
          sent = 'native';
        } catch (err) {
          // Closing the device's share sheet is a choice, not a failure: stop, and do not copy or save behind their back.
          if (err?.name === 'AbortError') break;
          continue;
        }
      } else if (route === 'copy') {
        // The clipboard can be refused without the image being at fault; fall through to a download.
        let copied = false;
        try { copied = await copyImage(blob); } catch (err) { console.warn('[share card] clipboard refused', err); }
        if (!copied) continue;
        setStatus(S.imageCopied);
        sent = 'copy';
      } else {
        downloadBlob(blob, filename);
        setStatus(button === 'download' ? S.imageSaved : S.imageSavedInstead);
        sent = 'download';
      }
      break;
    }
    if (sent) track(EVENTS.SHARE_CARD_SENT, { card: card.id, format, target: sent });
    setBusy(null);
  }, [busy, card, format, size, profile]);

  const previewSize = useMemo(() => ({ width: size.width * scale, height: size.height * scale }), [size, scale]);

  if (!card && !loading) return null;

  return (
    <ShareCardStageBView
      titleKey={shareSheetTitle(card)}
      format={format}
      onFormat={(next) => { setStatus(null); setFormat(next); }}
      loading={loading && !card}
      index={Math.min(index, Math.max(0, cards.length - 1))}
      count={cards.length}
      onStep={step}
      preview={card && (
        <div className="shb-scaler" style={{ width: size.width, height: size.height, transform: `scale(${scale})` }}>
          <ShareCard card={card} format={format} family={cardFamily} nodeRef={cardRef} />
        </div>
      )}
      previewSize={previewSize}
      lockLine={card && !card.available ? shareUnlockLine(card, SHARE_CARDS) : null}
      busy={busy}
      status={status}
      onCopyLink={copyLink}
      onSaveImage={() => send('download')}
      onShare={() => send('share')}
      onClose={close}
      stageRef={stageRef}
      bodyRef={bodyRef}
    />
  );
}
