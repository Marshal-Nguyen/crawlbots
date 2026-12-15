import { describe, it, expect } from 'vitest';
import { isAddOnListing } from '@crh/analysis';

/*
 * Stores list checkout add-ons as products. Left in, they flood "new products", drag price bands to $4 and
 * were picked as the default products to compare. They must be recognised without catching real gift products.
 */
describe('isAddOnListing', () => {
  it.each([
    'Engraving Option', 'Gift Set Options', 'Photo Options', 'Printing Option & Font', 'Size', 'Shipping Protection',
    'Groovy Guy Gift Card', 'Our All Occasions Gift Card',
    'Make sure your special gift arrives in time for Christmas with extra care and priority shipping.',
  ])('treats "%s" as an add-on', (title) => {
    expect(isAddOnListing(title)).toBe(true);
  });
  it.each([
    'Personalized Whiskey Decanter Set With Engraving Options For Dad And Grandpa',
    'Funny Happy Hanukkah Bruh, Money Holder Gift Card For Teens',
    'Fun Anniversary Gift Cards',
    'Custom Logo Flask',
    'Classic Cap Extra Protection',
  ])('keeps the real product "%s"', (title) => {
    expect(isAddOnListing(title)).toBe(false);
  });
});
