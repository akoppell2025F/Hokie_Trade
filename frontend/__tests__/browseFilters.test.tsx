/**
 * AI DISCLOSURE (CS3704 AI Policy)
 * Written with Claude Code (Anthropic) while merging main into
 * feature/pm24-price-sorting, to check that search, the category chips, and
 * price sorting work together on the browse screen. Run with `npm test`;
 * not yet reviewed by a team member.
 *
 * Renders the real app, signs in with the verification API mocked, then types
 * and taps on the browse screen. Uses the mock listings in App.tsx:
 *   CS 3704 Textbook ($45, Textbook)  "Used one semester..."
 *   Mini Fridge      ($60, Dorm Gear) "...barely used..."
 *   MATH 2114 Notes  ($15, Supplies)
 */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

import App from '../src/App';

jest.mock('../src/api/verificationApi', () => ({
  sendCode: jest.fn().mockResolvedValue({ ok: true }),
  verifyCode: jest.fn().mockResolvedValue({ ok: true }),
}));

const TEXTBOOK = 'CS 3704 Software Engineering Textbook';
const FRIDGE = 'Mini Fridge — dorm size';
const NOTES = 'MATH 2114 Notes + Old Exams';
// Matches a whole listing title only, so the "Textbook" category chip doesn't count
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const TITLE_PATTERN = new RegExp(`^(${[TEXTBOOK, FRIDGE, NOTES].map(escape).join('|')})$`);

// Listing titles in the order they appear on screen
const shownTitles = () =>
  screen.queryAllByText(TITLE_PATTERN).map(node => node.props.children);

const goToBrowse = async () => {
  render(<App />);
  fireEvent.changeText(screen.getByPlaceholderText('yourname@vt.edu'), 'hokie@vt.edu');
  fireEvent.press(screen.getByText('Send code'));
  await screen.findByText('Check your inbox');
  fireEvent.changeText(screen.getByPlaceholderText('123456'), '482913');
  fireEvent.press(screen.getByText('Verify'));
  await screen.findByText('+ Sell an item');
};

const search = (query: string) =>
  fireEvent.changeText(screen.getByPlaceholderText('Search course number, e.g. CS 3704'), query);

test('sorting by price orders every listing', async () => {
  await goToBrowse();

  fireEvent.press(screen.getByText('Price: Low to High'));
  expect(shownTitles()).toEqual([NOTES, TEXTBOOK, FRIDGE]);

  fireEvent.press(screen.getByText('Price: High to Low'));
  expect(shownTitles()).toEqual([FRIDGE, TEXTBOOK, NOTES]);
});

test('search results are sorted, and the count matches what is shown', async () => {
  await goToBrowse();

  search('USED'); // normalization: matches "Used" and "used"
  fireEvent.press(screen.getByText('Price: High to Low'));

  expect(shownTitles()).toEqual([FRIDGE, TEXTBOOK]);
  expect(screen.getByText('2 listings found')).toBeTruthy();
});

test('search, category, and sort narrow the list together and keep their settings', async () => {
  await goToBrowse();

  search('used');
  fireEvent.press(screen.getByText('Price: Low to High'));
  fireEvent.press(screen.getByText('Textbook')); // category chip

  expect(shownTitles()).toEqual([TEXTBOOK]);
  expect(screen.getByText('1 listing found')).toBeTruthy();

  fireEvent.press(screen.getByText('Supplies'));
  expect(screen.getByText('No listings found')).toBeTruthy();
  expect(screen.getByText('0 listings found')).toBeTruthy();

  // Back to all categories: the search and the sort are still applied
  fireEvent.press(screen.getByText('All'));
  expect(shownTitles()).toEqual([TEXTBOOK, FRIDGE]);
});
