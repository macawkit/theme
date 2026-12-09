import { upgrade, on, number, fraction } from './core.ts';

function fillRange (range: HTMLInputElement) {
    range.style.setProperty('--value', `${fraction(Number(range.value), number(range.min, 0), number(range.max, 100)) * 100}%`);
}

upgrade('input[type=range]', HTMLInputElement, fillRange);
on('input', 'input[type=range]', HTMLInputElement, fillRange);
