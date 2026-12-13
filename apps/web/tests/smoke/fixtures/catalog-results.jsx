// Mounts the book and game results harness for tests/smoke/catalog-results.spec.js.
// ?keeps=screen is a free account that kept Movies and TV (books read-only).
import React from 'react';
import { createRoot } from 'react-dom/client';
import Harness from './catalog-results-harness.jsx';
import '../../../src/styles/tokens.css';
import '../../../src/styles/app.css';
import '../../../src/components/SearchPalette.css';

const keeps = new URLSearchParams(window.location.search).get('keeps');
createRoot(document.getElementById('root')).render(<Harness keeps={keeps} />);
