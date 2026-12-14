// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import PageHeader from './page_header';

it('aligns customer and kitchen receipt back buttons with the title, not the description', () => {
  const subtitle = 'Choose the receipt layout and review the preview.';

  for (const title of ['Customer Receipt', 'Kitchen Receipt']) {
    const { unmount } = render(
      <MemoryRouter>
        <PageHeader
          title={title}
          subtitle={subtitle}
          wrapSubtitle
          backTo="/settings"
          backLabel="Back to settings"
        />
      </MemoryRouter>,
    );

    const heading = screen.getByRole('heading', { name: title });
    const backButton = screen.getByRole('button', { name: 'Back to settings' });
    const titleRow = heading.parentElement!;
    const description = screen.getByText(subtitle);

    expect(titleRow.className).toContain('items-center');
    expect(titleRow.contains(backButton)).toBe(true);
    expect(titleRow.contains(description)).toBe(false);
    expect(titleRow.parentElement?.contains(description)).toBe(true);
    unmount();
  }
});
