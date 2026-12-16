import { Component, Suspense } from 'react';
import { isChunkError, recentlyReloaded, markChunkReload } from '../utils/chunkError.js';

/* Wraps an overlay whose code is loaded on demand (the title panel, search,
   the share sheet). Web-only: the iPhone app ships as one bundle.

   While the code is on its way nothing is drawn: an overlay that is not there
   yet should not flash a spinner over the page behind it.

   If the code cannot be fetched (almost always a deploy that replaced the
   files this tab knows about), the page reloads once to pick up the new ones,
   on the same budget as the app's other boundaries (utils/chunkError.js). The
   panel's address is in the URL, so it reopens after the reload. If the budget
   is spent, the overlay closes through onFail and the rest of the app carries
   on: one missing file must not take the whole screen down.

   Anything else thrown inside the overlay is not this boundary's business and
   goes on up to the app's error screen, exactly as before the code was split. */
class ChunkBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    if (!isChunkError(error)) return;
    if (!recentlyReloaded()) {
      markChunkReload();
      window.location.reload();
      return;
    }
    this.props.onFail?.();
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (isChunkError(error)) return null;
    throw error;
  }
}

export default function LazyOverlay({ onFail, children }) {
  return (
    <ChunkBoundary onFail={onFail}>
      <Suspense fallback={null}>{children}</Suspense>
    </ChunkBoundary>
  );
}
