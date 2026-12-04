// Mounts the Library harness for tests/smoke/library.spec.js. ?at=<path> is
// the address the app opens on.
import React from 'react';
import { createRoot } from 'react-dom/client';
import Harness from './library-harness.jsx';
import '../../../src/styles/app.css';

const start = new URLSearchParams(window.location.search).get('at') || '/my-lists';
createRoot(document.getElementById('root')).render(<Harness start={start} />);
