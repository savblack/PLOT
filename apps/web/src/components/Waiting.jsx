import { COMMON } from '../copy/common.js';

/* What a page, sheet or section shows while its content is on the way:
   nothing. Plot draws no loading screens (Savannah, 1 Jan 2027): no wordmark
   loader, no spinner and no grey placeholder shapes. The content appears when
   it is ready.

   This holds the space the content will take (the class decides how much), so
   the page does not jump when it arrives, and tells a screen reader that
   something is loading. It has no text of its own on purpose: it is the route
   fallback too, and is on screen before the stylesheet that would hide a
   visually-hidden label has loaded.

   A control the person just pressed is different. A busy Save button or a
   running import still shows that it is working (PlotLoader size="button",
   Spinner); without that a press looks like it did nothing. */
export default function Waiting({ className = 'page-loader', style, label = COMMON.loading }) {
  return <div className={className} style={style} role="status" aria-busy="true" aria-label={label} />;
}
