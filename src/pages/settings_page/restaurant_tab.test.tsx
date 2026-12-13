// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useWorkplace from '../../hooks/useWorkplace';
import sampleMe from '../../test/sample_me';
import RestaurantTab from './restaurant_tab';

vi.mock('../../hooks/useWorkplace', () => ({ default: vi.fn() }));
vi.mock('./settings_section', () => ({ default: ({ section }: { section: string }) => <div>{section} settings content</div> }));
vi.mock('./owner/owner_zone', () => ({ default: () => <div>Owner settings content</div> }));

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(useWorkplace).mockReturnValue(sampleMe().workplace!);
});
afterEach(cleanup);

it('shows the selected Restaurant settings section using page tabs', () => {
  render(<MemoryRouter initialEntries={['/settings/restaurant']}><RestaurantTab /></MemoryRouter>);
  expect(screen.getByText('restaurant settings content')).toBeTruthy();
  expect(screen.queryByText('Owner settings content')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Kitchen' }));
  expect(screen.getByText('kitchen settings content')).toBeTruthy();
  expect(screen.queryByText('restaurant settings content')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Invoice' }));
  expect(screen.getByText('invoices settings content')).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Owner' }));
  expect(screen.getByText('Owner settings content')).toBeTruthy();
});

it('hides the Owner tab and content for non-primary owners', () => {
  vi.mocked(useWorkplace).mockReturnValue({ ...sampleMe().workplace!, isPrimaryOwner: false });
  render(<MemoryRouter initialEntries={['/settings/restaurant?tab=owner']}><RestaurantTab /></MemoryRouter>);
  expect(screen.queryByRole('link', { name: 'Owner' })).toBeNull();
  expect(screen.queryByText('Owner settings content')).toBeNull();
  expect(screen.getByText('restaurant settings content')).toBeTruthy();
});
