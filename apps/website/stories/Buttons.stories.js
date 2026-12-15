// Documents the .btn / .btn-primary / .btn-outline / .btn-outline-white
// pattern used across apps/website/index.html, about.html, pricing.html.
// The live site and this story both read the canonical rules from ui.css.
import '../ui.css';
import { figma } from './figma.js';

export default {
  title: 'Foundations/Buttons',
  parameters: { ...figma('Button'), layout: 'padded' },
};

export const Primary = () => {
  const a = document.createElement('a');
  a.className = 'btn btn-primary btn-large';
  a.href = '#';
  a.textContent = 'Start your Plot';
  return a;
};

export const Outline = () => {
  const a = document.createElement('a');
  a.className = 'btn btn-outline btn-large';
  a.href = '#';
  a.textContent = 'Start your Plot';
  return a;
};

// The button the editorial sections use. Those sections are white now, so this
// renders on --dark's current value (white) with a hairline to show its bounds.
export const OutlineOnEditorial = () => {
  const wrap = document.createElement('div');
  wrap.style.background = 'var(--dark)';
  wrap.style.border = '1px solid var(--glass-border)';
  wrap.style.padding = '2rem';
  wrap.style.borderRadius = 'var(--r-md)';
  const a = document.createElement('a');
  a.className = 'btn btn-outline-white btn-large';
  a.href = '#';
  a.textContent = 'Unify your entertainment universe';
  wrap.appendChild(a);
  return wrap;
};
