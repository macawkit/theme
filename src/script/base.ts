// What every build of the script holds: minimal.ts is this alone, index.ts adds the extras.
// Each module registers its upgrade() inits and on() handlers as it loads; refresh() runs the inits in import order.
import { refresh } from './core.ts';
import { anchors } from './guard.ts';
import './overlays.ts';
import './marks.ts';
import './range.ts';
import './tabs.ts';

// declared in types/minimal.d.ts, which a TypeScript project gets with the script; index.ts adds tips
globalThis.mtt = { refresh, anchors } as typeof mtt;
