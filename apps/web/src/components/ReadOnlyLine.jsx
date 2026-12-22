// The one quiet line on a page whose controls are hidden because the free plan
// keeps something else ("Movies and TV are read-only on your free plan. Go
// Premium to track them again."). The sentence is FREE_PLAN.readOnly's, word
// for word; here its "Go Premium" is a link to the plans page, which comes
// back to this page afterwards. A sentence without those words is drawn as is.
import { Link, useLocation } from 'react-router-dom';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { premiumPlansPath } from '../utils/premiumExplore.js';
import './ReadOnlyLine.css';

const GO = PLANS_PAGE.goPremium.plain;

/** @param {{ text: string, className?: string }} props */
export default function ReadOnlyLine({ text, className = '' }) {
  const location = useLocation();
  const at = text.indexOf(GO);
  if (at < 0) return <p className={className}>{text}</p>;
  return (
    <p className={className}>
      {text.slice(0, at)}
      <Link className="read-only-go" to={premiumPlansPath(`${location.pathname}${location.search}`)}>{GO}</Link>
      {text.slice(at + GO.length)}
    </p>
  );
}
