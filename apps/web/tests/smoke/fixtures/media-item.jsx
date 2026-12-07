// Mounts the media item harness for tests/smoke/media-item.spec.js.
import React from 'react';
import { createRoot } from 'react-dom/client';
import Harness from './media-item-harness.jsx';
import '../../../src/styles/tokens.css';
import '../../../src/styles/app.css';

createRoot(document.getElementById('root')).render(<Harness />);
