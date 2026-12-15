import { describe, it, expect } from 'vitest';
import { computeProductFacets, upcomingOccasions, easterSunday } from '@crh/analysis';

/*
 * R&D plans by occasion × market × recipient. These tests pin the rules researchers rely on:
 * a product keeps every occasion/recipient it serves, and occasion dates follow each market's calendar.
 */
describe('product facets', () => {
  it('keeps every occasion and recipient a product serves (the single niche label lost them)', () => {
    const f = computeProductFacets({ title: "Personalized Dog Dad Father's Day Christmas Flask", category: 'General' });
    expect(f.occasions).toEqual(expect.arrayContaining(['fathers_day', 'christmas']));
    expect(f.recipients).toEqual(expect.arrayContaining(['dad', 'pet_lover']));
    expect(f.personalised).toBe(true);
    expect(f.productType).toBe('Flask');
  });
  it('reads merchant tags, which often carry the occasion the title omits', () => {
    const f = computeProductFacets({ title: 'Engraved Whiskey Decanter Set', category: 'Barware', sourceTags: ['Anniversary', 'For Him'] });
    expect(f.occasions).toContain('anniversary');
    expect(f.recipients).toContain('him');
    expect(f.productType).toBe('Decanter & ly rượu');
  });
  it('does not count a grandfather gift as a dad gift', () => {
    expect(computeProductFacets({ title: 'Best Grandfather Ever Mug', category: '' }).recipients).toEqual(['grandpa']);
  });
  it('does not call a plain product personalised', () => {
    expect(computeProductFacets({ title: 'Classic Leather Wallet', category: '' }).personalised).toBe(false);
  });
});

describe('occasion calendar', () => {
  const at = (d: string) => Date.parse(`${d}T12:00:00Z`);
  it('computes Easter correctly (drives UK Mother’s Day and DE Father’s Day)', () => {
    expect(easterSunday(2027).toISOString().slice(0, 10)).toBe('2027-03-28');
  });
  it('uses each market’s own Mother’s Day and Father’s Day', () => {
    const us = upcomingOccasions('US', at('2027-01-05'), 20);
    const uk = upcomingOccasions('UK', at('2027-01-05'), 20);
    const au = upcomingOccasions('AU', at('2027-01-05'), 20);
    expect(us.find((o) => o.id === 'mothers_day')?.date).toBe('2027-05-09');
    expect(uk.find((o) => o.id === 'mothers_day')?.date).toBe('2027-03-07');
    expect(au.find((o) => o.id === 'fathers_day')?.date).toBe('2027-09-05');
    expect(us.find((o) => o.id === 'fathers_day')?.date).toBe('2027-06-20');
    expect(uk.find((o) => o.id === 'july_4th')).toBeUndefined();
  });
  it('places today in the right working phase from the lead-time milestones', () => {
    // Valentine 2027-02-14: research from 12-06, design lock 01-03, ads live 01-17.
    const v = (d: string) => upcomingOccasions('US', at(d), 20).find((o) => o.id === 'valentine')!;
    expect(v('2026-12-15').phase).toBe('research');
    expect(v('2027-01-10').phase).toBe('design');
    expect(v('2027-01-20').phase).toBe('ads');
    expect(v('2027-02-10').phase).toBe('peak_window');
  });
  it('rolls over to next year once an occasion has passed', () => {
    const xmas = upcomingOccasions('US', at('2026-12-29'), 20).find((o) => o.id === 'christmas')!;
    expect(xmas.date).toBe('2027-12-25');
  });
});
