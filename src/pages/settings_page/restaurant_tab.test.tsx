// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useWorkplace from '../../hooks/useWorkplace';
import sampleMe from '../../test/sample_me';
import RestaurantTab from './restaurant_tab';

vi.mock('../../hooks/useWorkplace', () => ({ default: vi.fn() }));
vi.mock('./settings_section', () => ({ default: ({ section }: { section: string }) => <div>{section} settings content</div> }));
vi.mock('./owner/owner_zone', () => ({ default: () => <div>Owner settings content</div> }));

beforeEach(() => vi.mocked(useWorkplace).mockReturnValue(sampleMe().workplace!));
afterEach(cleanup);

it('shows restaurant details and owner settings together without section tabs', () => {
  render(<MemoryRouter><RestaurantTab /></MemoryRouter>);
  expect(screen.getByText('restaurant settings content')).toBeTruthy();
  expect(screen.getByText('Owner settings content')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Kitchen' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Invoice' })).toBeNull();
});

it('keeps owner settings visible only to the primary owner', () => {
  vi.mocked(useWorkplace).mockReturnValue({ ...sampleMe().workplace!, isPrimaryOwner: false });
  render(<MemoryRouter><RestaurantTab /></MemoryRouter>);
  expect(screen.getByText('restaurant settings content')).toBeTruthy();
  expect(screen.queryByText('Owner settings content')).toBeNull();
});
