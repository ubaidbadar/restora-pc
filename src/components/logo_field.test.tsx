// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import api from '../config/api';
import SettingsForm from '../pages/settings_page/settings_form';
import type Settings from '../types/settings';

vi.mock('../config/api', () => ({ default: { patch: vi.fn() } }));

const settings: Settings = {
  restaurantName: 'Test Grill', logo: 'https://restora.live/uploads/logo.png', onboarded: true, taxSet: true,
  taxByPaymentMethod: { cash: 16, card: 5, jazzcash: 5, easypaisa: 5, bank: 5 },
  whatsappTemplates: { winback: '', reservation: '' },
};

describe('restaurant logo', () => {
  afterEach(cleanup);

  it('tells the server to clear a removed logo', async () => {
    vi.mocked(api.patch).mockResolvedValue({ data: settings });
    const router = createMemoryRouter([{ path: '/', element: <SettingsForm settings={settings} section="restaurant" onSaved={vi.fn()} /> }]);
    render(<RouterProvider router={router} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    // An absent key would keep the old logo. Send an explicit removal.
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/settings', expect.objectContaining({ logo: null })));
  });
});
