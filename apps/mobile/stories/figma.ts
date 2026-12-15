// Where each story's component lives in the Plot design system Figma file.
// A story links to it with `parameters: figma('TitleFootBar')`; the browser
// Storybook (.storybook-web/manager.js) turns that into a toolbar button, and
// the on-device Storybook ignores it. The name is the Figma component's name.
// Same file and node ids as apps/web/src/stories/figma.js: keep them in step.
const FILE = 'https://www.figma.com/design/IKQq2pMF7Z98NeiUs5GGnI/Plot-design-system';

const NODES = {
  Spinner: '5:329',
  TitleFootBar: '9:1050',
  UpgradeSheet: '9:1123',
} as const;

export function figma(name: keyof typeof NODES) {
  return { design: { type: 'figma', name, url: `${FILE}?node-id=${NODES[name].replace(':', '-')}` } };
}
