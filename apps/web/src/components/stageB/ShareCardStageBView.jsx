// The share sheet (Figma "Web / Share card" and "Mobile / Share card";
// Stage B). Render only: ShareCardStageB.jsx owns the cards, the image and the
// sending, so Storybook can draw every state.
//
// A pop-up over the page that opened it, never a page of its own (ADR 0001):
// Post or Story, the card, then Copy link, Save image and Share. The card in
// the middle is the live ShareCard, passed in already scaled; this file does
// not draw it.
//
// iPhone: not built yet. Its sheet should take the same rules from @plot/core/shareCardStageB.js.
import { PROFILE_STAGE_B } from '@plot/core/copy/profileStageB.js';
import Icon from '../Icon.jsx';
import { IconChevronLeft } from '../navIcons.jsx';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import Segmented from '../Segmented.jsx';
import Spinner from '../Spinner.jsx';
import './ShareCardStageB.css';

const S = PROFILE_STAGE_B.sheet;
const FORMATS = [{ value: 'post', label: S.post }, { value: 'story', label: S.story }];

/**
 * @param {{
 *   titleKey: 'month' | 'card',
 *   format: 'post' | 'story',
 *   onFormat: (format: any) => void,
 *   loading?: boolean,                    the cards are still on their way
 *   index: number,
 *   count: number,
 *   onStep: (step: -1 | 1) => void,
 *   preview?: import('react').ReactNode,  the card, scaled to `previewSize`
 *   previewSize?: { width: number, height: number },
 *   lockLine?: string | null,             what a locked card still needs; null when it can be shared
 *   busy?: 'download' | 'share' | null,   which button is making the image
 *   status?: string | null,
 *   canCopyLink?: boolean,
 *   onCopyLink: () => void,
 *   onSaveImage: () => void,
 *   onShare: () => void,
 *   onClose: () => void,
 *   stageRef?: import('react').Ref<HTMLDivElement>,
 *   bodyRef?: import('react').Ref<HTMLDivElement>,
 * }} props
 */
export default function ShareCardStageBView({
  titleKey, format, onFormat, loading = false, index, count, onStep, preview = null, previewSize, lockLine = null,
  busy = null, status = null, canCopyLink = true, onCopyLink, onSaveImage, onShare, onClose, stageRef, bodyRef,
}) {
  const locked = lockLine != null;
  const ready = !loading && count > 0 && !locked;
  return (
    <ResponsiveDialog title={S.titles[titleKey]} onClose={onClose} size="compact" tall zIndex={2000} surfaceClassName="shb-surface">
      <div className="shb" ref={bodyRef}>
        <div className="shb-head">
          <Segmented options={FORMATS} value={format} onChange={onFormat} ariaLabel={S.formatLabel} />
          {count > 1 && (
            <div className="shb-pager">
              <button type="button" className="shb-step" aria-label={S.previousCard} disabled={index === 0} onClick={() => onStep(-1)}><IconChevronLeft /></button>
              <span aria-live="polite" aria-label={S.cardOf(index + 1, count)}>{S.pager(index + 1, count)}</span>
              <button type="button" className="shb-step" aria-label={S.nextCard} disabled={index === count - 1} onClick={() => onStep(1)}><Icon name="chevronRight" size={16} /></button>
            </div>
          )}
        </div>

        <div className="shb-stage" ref={stageRef}>
          {loading || count === 0 ? (
            <div className="shb-loading" role="status" aria-live="polite">
              <Spinner size="md" ariaHidden />
              <span>{S.loading}</span>
            </div>
          ) : (
            <div className={`shb-preview${locked ? ' shb-preview--locked' : ''}`} style={previewSize}>
              {preview}
              {locked && (
                <div className="shb-lock">
                  <span className="shb-lock-title">{S.locked}</span>
                  <span className="shb-lock-line">{lockLine}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="shb-actions">
          <button type="button" className="btn btn-secondary shb-btn" onClick={onCopyLink} disabled={!canCopyLink}>
            <Icon name="copy" size={16} /><span>{S.copyLink}</span>
          </button>
          <button type="button" className="btn btn-secondary shb-btn shb-save" onClick={onSaveImage} disabled={!ready || !!busy}>
            <Icon name="download" size={16} /><span>{busy === 'download' ? S.working : S.saveImage}</span>
          </button>
          <button type="button" className="btn btn-primary shb-btn shb-share" onClick={onShare} disabled={!ready || !!busy}>
            <Icon name="upload" size={16} /><span>{busy === 'share' ? S.working : S.share}</span>
          </button>
        </div>

        <p className="shb-status" role="status" aria-live="polite">{status}</p>
      </div>
    </ResponsiveDialog>
  );
}
