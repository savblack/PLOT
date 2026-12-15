import StarIcon from '../components/StarIcon.jsx';
import { figma } from './figma.js';

// In Figma this is the Stars component. In code one StarIcon is one star, and
// a rating is five of them with a fill percentage each.
function Rating({ value = 3.5 }) {
  return (
    <div style={{ display: 'flex', gap: 4, fontSize: '1.5rem' }} role="img" aria-label={`${value} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map(i => <StarIcon key={i} fillPercent={Math.max(0, Math.min(1, value - i)) * 100} />)}
    </div>
  );
}

export default {
  title: 'Components/StarIcon',
  component: Rating,
  parameters: figma('Stars'),
  argTypes: { value: { control: { type: 'range', min: 0, max: 5, step: 0.5 } } },
};

export const HalfStar = { args: { value: 3.5 } };

export const None = { args: { value: 0 } };

export const Full = { args: { value: 5 } };
