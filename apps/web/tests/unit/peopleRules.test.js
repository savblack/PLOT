import test from 'node:test';
import assert from 'node:assert/strict';
import { isAppearance as serverIsAppearance } from '../../../../supabase/functions/_shared/premiumAlerts.js';
import { isAppearance as clientIsAppearance } from '../../../../packages/core/peopleFeed.js';

// The server (who gets a release-day alert, what goes in people_feed) and the
// client (a person page's Coming up strip) must agree on what an appearance
// is. Edge functions cannot import packages/core, so the rule exists twice;
// this keeps the copies in step.
const cases = [
  { character: 'Self' },
  { character: 'Himself - Guest' },
  { character: 'Herself (archive footage)' },
  { character: 'Themselves' },
  { character: 'Selfridge' },
  { character: 'Mara' },
  { character: '' },
  {},
  { genre_ids: [10763] },
  { genre_ids: [10764, 18] },
  { genre_ids: [10767] },
  { genre_ids: [18, 35] },
  { character: 'Ellis', genre_ids: [10767] },
];

test('client and server agree on appearances', () => {
  for (const credit of cases) {
    assert.equal(clientIsAppearance(credit), serverIsAppearance(credit), JSON.stringify(credit));
  }
  assert.equal(clientIsAppearance({ character: 'Selfridge' }), false);
});

// Person alerts are worked out on the device since 23 Dec 2026
// (packages/core/personAlerts.js alertRole). Which credits count must match the
// paused server job's creditRole, so turning either back on says the same thing.
import { creditRole as serverCreditRole } from '../../../../supabase/functions/_shared/premiumAlerts.js';
import { alertRole as clientAlertRole } from '../../../../packages/core/personAlerts.js';

test('client and server agree on which credits are worth an alert', () => {
  const today = '2026-12-23';
  const credits = [
    [{ id: 1, media_type: 'movie', order: 0 }, 'cast'],
    [{ id: 2, media_type: 'movie', order: 12 }, 'cast'],
    [{ id: 3, media_type: 'movie', order: 13 }, 'cast'],
    [{ id: 4, media_type: 'movie', character: 'Himself' }, 'cast'],
    [{ id: 5, media_type: 'tv', episode_count: 3, first_air_date: '2001-01-01' }, 'cast'],
    [{ id: 6, media_type: 'tv', episode_count: 1, first_air_date: '2001-01-01' }, 'cast'],
    [{ id: 7, media_type: 'tv', episode_count: 1, first_air_date: '2026-11-01' }, 'cast'],
    [{ id: 8, media_type: 'tv', episode_count: 1 }, 'cast'],
    [{ id: 9, media_type: 'tv', genre_ids: [10767], episode_count: 40 }, 'cast'],
    [{ id: 10, media_type: 'movie', job: 'Director' }, 'crew'],
    [{ id: 11, media_type: 'movie', job: 'Producer' }, 'crew'],
    [{ id: 12, media_type: 'tv', job: 'Creator' }, 'crew'],
    [{ id: 13, media_type: 'person' }, 'cast'],
    [{ media_type: 'movie' }, 'cast'],
  ];
  for (const [credit, list] of credits) {
    assert.equal(clientAlertRole(credit, list, today), serverCreditRole(credit, list, today), JSON.stringify(credit));
  }
});
