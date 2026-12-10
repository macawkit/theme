// The script without its extras (index.ts adds them), built as minimal.js.
// Each module registers its upgrade() inits and on() handlers as it loads; refresh() runs the inits in import order.
import { refresh } from './core.ts';
import { anchors } from './guard.ts';
import { tips } from './tip.ts';
import './overlays.ts';
import './charts.ts';
import './range.ts';
import './picker.ts';
import './tabs.ts';

// declared in mtt.d.ts, which a TypeScript project gets with the script
globalThis.mtt = { refresh, tips, anchors };

if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => refresh(), { once: true });
else
    refresh();
