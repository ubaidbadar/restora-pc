// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import useWorkplace from '../../hooks/useWorkplace';
import sampleMe from '../../test/sample_me';
import SettingsPage from './index';
import SETTINGS_SECTIONS from './settings_sections';

vi.mock('../../hooks/useWorkplace', () => ({ default: vi.fn() }));
vi.mock('./settings_section', () => ({ default: ({ section }: { section: string }) => <div>{section} settings content</div> }));
vi.mock('./owner/owner_zone', () => ({ default: () => <div>Owner settings content</div> }));

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(useWorkplace).mockReturnValue(sampleMe().workplace!);
});
afterEach(cleanup);

function renderSettings(path = '/settings') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
        {SETTINGS_SECTIONS.map(({ value }) => (
          <Route key={value} path={'/settings/' + value} element={<SettingsPage selected={value} />} />
        ))}
      </Routes>
    </MemoryRouter>,
  );
}

it('shows one settings section at a time using the shared page tabs and existing routes', () => {
  renderSettings();
  expect(screen.getByText('restaurant settings content')).toBeTruthy();
  expect(screen.queryByText('Owner settings content')).toBeNull();
  expect(screen.queryByRole('link', { name: 'WhatsApp connection' })).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Kitchen' }));
  expect(screen.getByText('kitchen settings content')).toBeTruthy();
  expect(screen.queryByText('restaurant settings content')).toBeNull();
  fireEvent.click(screen.getByRole('link', { name: 'Invoice' }));
  expect(screen.getByText('invoices settings content')).toBeTruthy();
  fireEvent.click(screen.getByRole('link', { name: 'Owner' }));
  expect(screen.getByText('Owner settings content')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Owner' }).getAttribute('aria-current')).toBe('page');
});

it('does not expose the owner tab or content to non-primary owners', () => {
  vi.mocked(useWorkplace).mockReturnValue({ ...sampleMe().workplace!, isPrimaryOwner: false });
  renderSettings('/settings/owner');
  expect(screen.queryByRole('link', { name: 'Owner' })).toBeNull();
  expect(screen.queryByText('Owner settings content')).toBeNull();
  expect(screen.getByText('restaurant settings content')).toBeTruthy();
});
