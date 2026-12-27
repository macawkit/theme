// The whole script: what minimal.ts holds and what it leaves out. Each extra registers after base.ts, so its inits run
// after those every build has, and before the first refresh().
import { boot } from './core.ts';
import './base.ts';
import { tips } from './tip.ts';
import './chart.ts';
import './lines.ts';
import './meter.ts';
import './fold.ts';
import './combobox.ts';
import './picker.ts';
// a date or time field is a combobox of its own kind, so it is set up after them
import './calendar.ts';
import './date.ts';
import './time.ts';
import './datetime.ts';

// declared in types/index.d.ts
mtt.tips = tips;

boot();
