// Each module registers its upgrade() inits and on() handlers as it loads; refresh() runs the inits in import order.
import { refresh } from './core.ts';
import { anchors } from './guard.ts';
import { tips } from './tip.ts';
import './overlays.ts';
import './charts.ts';
import './range.ts';
import './combobox.ts';
import './picker.ts';
import './tabs.ts';

declare global {
    var mtt: { refresh: typeof refresh, tips: typeof tips, anchors: typeof anchors };
}

globalThis.mtt = { refresh, tips, anchors };

if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', () => refresh(), { once: true });
else
    refresh();
