import { expect, within } from 'storybook/test';
import AuthCoversStageB from '../components/stageB/AuthCoversStageB.jsx';
import { figma } from './figma.js';

// The covers beside the sign-in and sign-up forms in the Stage B look (behind
// STAGE_B_ENABLED, so this story is the way to see them while the switch is
// off). Made-up titles: the ids are negative because they are not TMDB ids,
// and no artwork is fetched. The form itself (pages/AuthPage.jsx) is not drawn
// here: it reaches for Supabase, which Storybook has not been given. Its
// Stage B look is components/stageB/AuthStageB.css.
const TITLES = [
  { id: -1, mediaType: 'tv', title: 'The Long Winter', posterPath: '' },
  { id: -2, mediaType: 'movie', title: 'Past Summers', posterPath: '' },
  { id: -3, mediaType: 'tv', title: 'Kitchen Hours', posterPath: '' },
];

export default {
  title: 'Auth/Sign in covers (Stage B)',
  component: AuthCoversStageB,
  parameters: { ...figma('AuthStageB'), layout: 'fullscreen' },
};

const render = () => (
  <div className="auth-page auth-page--login auth-page--stage-b" style={{ height: 520 }}>
    <AuthCoversStageB titles={TITLES} />
  </div>
);

export const Covers = { render };

export const CoverCaptions = {
  tags: ['interaction-test'],
  render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('The Long Winter')).toBeInTheDocument();
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3);
  },
};
