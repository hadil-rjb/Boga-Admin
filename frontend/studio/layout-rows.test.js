import { describe, it, expect } from 'vitest';
import { parseCells, fillRows, cleanRows } from './layout-rows.js';

const F = ['Title', 'Subtitle'], V = [{ id: 'a', name: 'Hani' }, { id: 'b', name: 'Milad' }];

describe('pasted cells', () => {
  it('keeps line breaks and quotes of a quoted cell in one cell', () => {
    expect(parseCells('Gold\tWeekly\nOil\t"He said ""up""\nand down"')).toEqual([['Gold', 'Weekly'], ['Oil', 'He said "up"\nand down']]);
  });
  it('a quote inside a cell is text', () => expect(parseCells('5" screen\tok')).toEqual([['5" screen', 'ok']]));
  it('a cell that only starts with a quote stays as typed', () => expect(parseCells('"Up" again\tok\nnext\tx')).toEqual([['"Up" again', 'ok'], ['next', 'x']]));
  it('reads Windows line ends and drops the empty end', () => expect(parseCells('a\tb\r\nc\td\r\n')).toEqual([['a', 'b'], ['c', 'd']]));
  it('keeps a blank cell inside a pasted column, so the rows stay level', () => expect(parseCells('A\n\nC\n\n')).toEqual([['A'], [''], ['C']]));
  it('numbers that are not a list stay', () => { expect(parseCells('24. December\n25. December')).toEqual([['24. December'], ['25. December']]); expect(parseCells('5 – 10% off\nSpring sale')).toEqual([['5 – 10% off'], ['Spring sale']]); });
  it('one column is a list: its marks go', () => { expect(parseCells('1. Gold\n\n2- Oil')).toEqual([['Gold'], ['Oil']]); expect(parseCells('• Gold\n• Oil')).toEqual([['Gold'], ['Oil']]); });
});

describe('cells into rows', () => {
  it('in the order of the fields, then the version by its name', () => {
    expect(fillRows([['Gold', 'Weekly', 'milad']], F, V)[0]).toEqual({ values: { Title: 'Gold', Subtitle: 'Weekly' }, version: 'b' });
  });
  it('by name when the first row holds the names of the fields', () => {
    expect(fillRows([['subtitle', 'TITLE'], ['Weekly', 'Gold']], F, V)).toEqual([{ values: { Title: 'Gold', Subtitle: 'Weekly' }, version: null }]);
    expect(fillRows([['Title', 'Version'], ['Gold', 'Milad']], F, V)).toEqual([{ values: { Title: 'Gold' }, version: 'b' }]);
  });
  it('the column of the versions may have its own name', () => expect(fillRows([['Title', 'Presenter'], ['Gold', 'Milad']], F, V, 'Presenter')[0]).toEqual({ values: { Title: 'Gold' }, version: 'b' }));
  it('an unknown or missing version is left to the table, and a lone row equal to a field name is content', () => {
    expect(fillRows([['Gold', 'x', 'Nobody']], F, V)[0].version).toBe(null); expect(fillRows([['Title']], F, V)[0].values.Title).toBe('Title');
  });
});

describe('rows to make', () => {
  const r = (t) => ({ values: { Title: t }, version: 'a' });
  it('leaves empty rows out, trims, and counts what is past the limit', () => {
    expect(cleanRows([r(' '), r(' A '), r('')], 10)).toEqual({ rows: [r('A')], over: 0 });
    expect(cleanRows(Array.from({ length: 12 }, (_, i) => r('T' + i)), 10)).toMatchObject({ over: 2, rest: [r('T10'), r('T11')] });
  });
});
