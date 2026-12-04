// Where each story's component lives in the Plot design system Figma file.
// A story links to it with `parameters: figma('Button')`, and
// .storybook/manager.js turns that into a toolbar button. The name is the
// Figma component's name. Same file and node ids as
// apps/web/src/stories/figma.js: keep them in step.
const FILE = 'https://www.figma.com/design/IKQq2pMF7Z98NeiUs5GGnI/Plot-design-system';

const NODES = {
  Button: '4:104',
};

export function figma(name) {
  const node = NODES[name];
  if (!node) throw new Error(`No Figma component named "${name}" in stories/figma.js`);
  return { design: { type: 'figma', name, url: `${FILE}?node-id=${node.replace(':', '-')}` } };
}
