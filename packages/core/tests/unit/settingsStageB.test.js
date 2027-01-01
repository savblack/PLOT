import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTINGS_STAGE_B_SECTIONS, billingNote, deletePhraseMatches, settingsStageBDataGroups, settingsStageBForWidth, settingsStageBGroups, settingsStageBMode,
  settingsStageBMoreSection, settingsStageBPath, settingsStageBPhoneTitle, settingsStageBSection, settingsStageBSummary,
} from '../../settingsStageB.js';
import { SETTINGS_STAGE_B } from '../../copy/settingsStageB.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';

const C = SETTINGS_STAGE_B;
const rowsOf = (groups, id) => groups.find(group => group.id === id)?.rows.map(row => row.id);

test('the sections keep the live Settings ids, so old links still land', () => {
  assert.deepEqual(SETTINGS_STAGE_B_SECTIONS.map(section => section.id), Object.keys(SETTINGS_VIEW.page.sections));
  assert.deepEqual(SETTINGS_STAGE_B_SECTIONS.map(section => section.label), ['Account', 'Viewing', 'Your data', 'Plot Premium', 'Privacy', 'Help']);
  assert.equal(settingsStageBSection('billing'), 'billing');
  assert.equal(settingsStageBSection('nope'), 'account');
  assert.equal(settingsStageBSection(null), 'account');
});

test('what the panel shows for each address', () => {
  assert.equal(settingsStageBMode({ section: 'account' }), 'home');
  assert.equal(settingsStageBMode({ section: 'connections' }), 'imports');
  for (const section of ['viewing', 'billing', 'privacy', 'help']) assert.equal(settingsStageBMode({ section }), 'live');
  // The full page as it is today, for the two sections the frames draw.
  assert.equal(settingsStageBMode({ section: 'account', all: true }), 'live');
  assert.equal(settingsStageBMode({ section: 'connections', all: true }), 'live');
});

test('addresses', () => {
  assert.equal(settingsStageBPath('account'), '/settings');
  assert.equal(settingsStageBPath('billing'), '/settings?section=billing');
  assert.equal(settingsStageBPath('account', { all: true }), '/settings?section=account&all=1');
});

test('the phone title names the screen', () => {
  assert.equal(settingsStageBPhoneTitle({ section: 'account' }), C.title);
  assert.equal(settingsStageBPhoneTitle({ section: 'connections' }), C.imports.title);
  assert.equal(settingsStageBPhoneTitle({ section: 'privacy' }), 'Privacy');
  assert.equal(settingsStageBPhoneTitle({ section: 'account', all: true }), 'Account');
});

test('the first screen: the cards in the frame, in order', () => {
  const groups = settingsStageBGroups({ email: 'you@example.com', region: 'US', themeMode: 'light', canManage: true });
  assert.deepEqual(groups.map(group => group.id), ['account', 'preferences', 'data', 'premium', 'more', 'danger']);
  assert.deepEqual(rowsOf(groups, 'account'), ['email', 'region', 'appearance']);
  assert.deepEqual(rowsOf(groups, 'data'), ['importFrom', 'exportData']);
  assert.deepEqual(rowsOf(groups, 'premium'), ['seePremium', 'manage']);
  assert.deepEqual(rowsOf(groups, 'danger'), ['deleteAccount']);
  const account = groups.find(group => group.id === 'account');
  assert.equal(account.rows[0].value, 'you@example.com');
  assert.equal(account.rows[1].value, 'United States');
  assert.equal(account.rows[2].value, 'Light');
  assert.equal(groups.find(group => group.id === 'danger').danger, true);
  assert.equal(groups.find(group => group.id === 'danger').rows[0].kind, 'danger');
});

test('Appearance is with Account on desktop and with Preferences on a phone', () => {
  const groups = settingsStageBGroups({ themeMode: 'dark' });
  assert.equal(groups.find(group => group.id === 'account').rows.find(row => row.id === 'appearance').only, 'desktop');
  const preferences = groups.find(group => group.id === 'preferences');
  assert.deepEqual(preferences.rows.map(row => [row.id, row.only, row.value]), [['appearance', 'phone', 'Dark'], ['customizeHome', 'phone', undefined]]);
  // With nothing else in it, the Preferences card is a phone-only card.
  assert.equal(preferences.only, 'phone');
  assert.equal(groups.find(group => group.id === 'data').only, 'phone');
  assert.equal(groups.find(group => group.id === 'premium').only, 'phone');
  assert.equal(groups.find(group => group.id === 'account').only, undefined);
});

test('each width draws its own frame', () => {
  const groups = settingsStageBGroups({ email: 'you@example.com', region: 'US', themeMode: 'light', canManage: true });
  const shape = (width) => settingsStageBForWidth(groups, width).map(group => [group.id, group.rows.map(row => row.id)]);
  // "Web / Settings": Account, then Danger zone (Preferences has nothing in it for this account).
  assert.deepEqual(shape('desktop'), [
    ['account', ['email', 'region', 'appearance']],
    ['more', ['more-account']],
    ['danger', ['deleteAccount']],
  ]);
  // "Mobile / Settings": every card in one list.
  assert.deepEqual(shape('phone'), [
    ['account', ['email', 'region']],
    ['preferences', ['appearance', 'customizeHome']],
    ['data', ['importFrom', 'exportData']],
    ['premium', ['seePremium', 'manage']],
    ['more', ['more-viewing', 'more-billing', 'more-privacy', 'more-help']],
    ['danger', ['deleteAccount']],
  ]);
});

test('a member is not offered See what you get; anyone else, including the 14 days, is', () => {
  assert.deepEqual(rowsOf(settingsStageBGroups({ isPremium: true, canManage: true }), 'premium'), ['manage']);
  // A member with nothing to manage in Stripe: the card has no rows, so it goes.
  assert.equal(settingsStageBGroups({ isPremium: true }).some(group => group.id === 'premium'), false);
  // The rest of Premium's section stays reachable from the "more" rows.
  assert.ok(rowsOf(settingsStageBGroups({ isPremium: true }), 'more').includes('more-billing'));
  assert.deepEqual(rowsOf(settingsStageBGroups({ isPremium: false }), 'premium'), ['seePremium']);
});

test('a row with nothing behind it is left out', () => {
  const bare = settingsStageBGroups({});
  assert.deepEqual(rowsOf(bare, 'preferences'), ['appearance', 'customizeHome']);
  assert.deepEqual(rowsOf(bare, 'premium'), ['seePremium']);

  const full = settingsStageBGroups({
    track: { name: 'Movies and TV', canChange: true },
    canManage: true,
  });
  assert.deepEqual(rowsOf(full, 'preferences'), ['appearance', 'customizeHome', 'track']);
  // Now it has rows for both widths, the card shows on desktop too.
  assert.equal(full.find(group => group.id === 'preferences').only, undefined);
  const prefs = full.find(group => group.id === 'preferences').rows;
  assert.deepEqual({ kind: prefs[2].kind, value: prefs[2].value }, { kind: 'value', value: 'Movies and TV' });
});

test('What you track cannot be opened before the 30 days are up', () => {
  const groups = settingsStageBGroups({ track: { name: 'Games', canChange: false, changeFrom: 'You can change this from 4 January.' } });
  const row = groups.find(group => group.id === 'preferences').rows.find(item => item.id === 'track');
  assert.equal(row.kind, 'text');
  assert.equal(row.note, 'You can change this from 4 January.');
});

test('Manage subscription says it is opening', () => {
  const row = settingsStageBGroups({ canManage: true, billingBusy: true }).find(group => group.id === 'premium').rows[1];
  assert.deepEqual({ label: row.label, disabled: row.disabled }, { label: C.opening, disabled: true });
});

test('the rest of Settings stays reachable', () => {
  const more = settingsStageBGroups({}).find(group => group.id === 'more');
  assert.deepEqual(more.rows.map(row => [row.id, row.only]), [
    ['more-account', 'desktop'], ['more-viewing', 'phone'], ['more-billing', 'phone'], ['more-privacy', 'phone'], ['more-help', 'phone'],
  ]);
  assert.equal(settingsStageBMoreSection('more-privacy'), 'privacy');
  assert.equal(settingsStageBMoreSection('more-nope'), null);
  assert.equal(settingsStageBMoreSection('email'), null);
  const data = settingsStageBDataGroups();
  assert.deepEqual(data.map(group => [group.id, group.rows.map(row => row.id)]), [['export', ['exportData']], ['more', ['more-connections']]]);
});

test('the summary card', () => {
  assert.deepEqual(settingsStageBSummary({ name: 'Sam', email: 'you@example.com', isPremium: true }), { name: 'Sam', line: 'you@example.com · Premium' });
  assert.deepEqual(settingsStageBSummary({ name: '  ', email: 'you@example.com' }), { name: C.noName, line: 'you@example.com' });
});

test('the delete phrase: case and outer spaces do not matter, anything else does', () => {
  assert.equal(deletePhraseMatches('delete account'), true);
  assert.equal(deletePhraseMatches('  Delete Account '), true);
  assert.equal(deletePhraseMatches('delete  account'), false);
  assert.equal(deletePhraseMatches('delete'), false);
  assert.equal(deletePhraseMatches(''), false);
  assert.equal(deletePhraseMatches(undefined), false);
});

test('copy: no em dashes, and the phrase is the one the server checks', () => {
  assert.equal(JSON.stringify(C).includes('—'), false);
  assert.equal(C.deleteAccount.phrase, SETTINGS_VIEW.confirm.deleteAccountPhrase);
});

test('Manage subscription carries a note for a failed payment or a scheduled cancellation, and none otherwise', () => {
  const manage = billing => settingsStageBGroups({ canManage: true, billingNote: billingNote(billing) }).find(group => group.id === 'premium').rows[1];
  assert.equal(manage({ status: 'past_due' }).note, SETTINGS_VIEW.premium.paymentNeedsAttention);
  assert.equal(manage({ status: 'unpaid' }).note, SETTINGS_VIEW.premium.paymentNeedsAttention);
  assert.equal(manage({ status: 'active', cancelAtPeriodEnd: true }).note, SETTINGS_VIEW.premium.cancellationScheduled);
  // A failed payment is the more urgent of the two.
  assert.equal(manage({ status: 'past_due', cancelAtPeriodEnd: true }).note, SETTINGS_VIEW.premium.paymentNeedsAttention);
  assert.equal('note' in manage({ status: 'active' }), false);
  assert.equal(billingNote(null), null);
});

test('appearance: "Try themes" under it only while themesHint is on', async () => {
  const { APP_HINTS } = await import('../../copy/appHints.js');
  const notes = (state) => settingsStageBGroups(state).flatMap(g => g.rows).filter(r => r.id === 'appearance').map(r => r.note);
  assert.deepEqual(notes({ themeMode: 'dark', themesHint: true }), [APP_HINTS.tryThemes, APP_HINTS.tryThemes]);
  assert.deepEqual(notes({ themeMode: 'dark' }), [undefined, undefined]);
});
