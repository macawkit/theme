// The whole script: minimal.ts and what it leaves out. Each extra registers before minimal.ts runs the first refresh().
import { tips } from './tip.ts';
import './chart.ts';
import './lines.ts';
import './meter.ts';
// a combobox is set up after the dialogs that open on load, as it was when minimal.ts held it
import './overlays.ts';
import './combobox.ts';
import './picker.ts';
// a date or time field is a combobox of its own kind, so it is set up after them
import './calendar.ts';
import './date.ts';
import './time.ts';
import './minimal.ts';

// declared in types/index.d.ts
mtt.tips = tips;
