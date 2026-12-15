// Mounts the Library harness for tests/smoke/library.spec.js. ?at=<path> is
// the address the app opens on; ?catalog=1 is the app with books and games on.
import React from 'react';
import { createRoot } from 'react-dom/client';
import Harness from './library-harness.jsx';
import '../../../src/styles/tokens.css';
import '../../../src/styles/app.css';

const query = new URLSearchParams(window.location.search);
const start = query.get('at') || '/my-lists';
createRoot(document.getElementById('root')).render(<Harness start={start} catalog={query.get('catalog') === '1'} />);
