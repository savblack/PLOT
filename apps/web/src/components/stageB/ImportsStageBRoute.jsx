// /import while Stage B is on. The list of apps to import from now lives in
// Settings › Your data, so the plain address goes there. An import that is
// already under way keeps the live page, which is the only place its steps
// are built: ?source= opens one app's upload or sign-in step, and ?job=
// finishes the titles a background import left to match.
import { Navigate, useSearchParams } from 'react-router-dom';
import { settingsStageBPath } from '@plot/core/settingsStageB.js';
import ImportView from '../ImportView.jsx';

export default function ImportsStageBRoute() {
  const [searchParams] = useSearchParams();
  if (searchParams.get('job') || searchParams.get('source')) return <ImportView />;
  return <Navigate to={settingsStageBPath('connections')} replace />;
}
