// Where each coded component lives in Plot's Figma design system.
//
// Storybook keeps the components that are shared, interactive or stateful, so
// their states can be tested and drift from the design is caught. One-off
// screens and static layouts live in Figma only. A story for a component that
// exists in Figma links to it with `parameters: figma('Name')`, which the
// "Figma" button in the toolbar opens (.storybook/manager.js).
//
// The name is the Figma component's name. Where the code name differs, the
// story says so. Node ids come from the Figma file; when a component is
// rebuilt there its id changes and the entry here needs updating.
const FILE = 'https://www.figma.com/design/IKQq2pMF7Z98NeiUs5GGnI/Plot-design-system';

const NODES = {
  AuthStageB: '133:9695',
  Avatar: '5:177',
  Button: '4:104',
  CalendarStageB: '133:10025',
  Chip: '4:135',
  ConfirmModal: '8:659',
  DeleteAccountStageB: '133:10142',
  EmptyState: '8:754',
  ForYou: '85:1401',
  GridTile: '25:10124',
  HomeStageB: '209:14206',
  LibraryStageB: '85:948',
  NotificationsStageB: '85:2418',
  HistoryStageB: '85:2458',
  InsightsStageB: '85:2524',
  SmartListStageB: '85:2643',
  StateStageB: '85:2889',
  TrialStageB: '157:220',
  ProfileStageB: '85:1103',
  PublicProfileStageB: '85:2607',
  ShareCardStageB: '85:2586',
  SearchStageB: '85:571',
  TitleStageB: '139:23973',
  StageBNav: '209:14244',
  Icons: '2:2',
  ImportSourceRow: '9:1155',
  ImportsStageB: '85:1217',
  KebabMenu: '8:682',
  ListCover: '7:318',
  ListPageRow: '7:414',
  PaywallStageB: '85:1177',
  PremiumBadge: '4:287',
  ResponsiveDialog: '8:604',
  SearchField: '5:98',
  Segmented: '5:158',
  SettingsStageB: '85:1143',
  SettingsSwitch: '5:121',
  SheetHeader: '8:566',
  ShelfHeader: '25:10443',
  Spinner: '5:329',
  Stars: '5:310',
  TitleFootBar: '9:1050',
  UndoToast: '8:681',
  UpgradeSheet: '9:1123',
  WebNav: '25:10231',
};

/**
 * Story parameters that link a story to its Figma component.
 * @param {keyof typeof NODES} name the component's name in Figma
 */
export function figma(name) {
  const node = NODES[name];
  if (!node) throw new Error(`No Figma component named "${name}" in stories/figma.js`);
  return { design: { type: 'figma', name, url: `${FILE}?node-id=${node.replace(':', '-')}` } };
}
