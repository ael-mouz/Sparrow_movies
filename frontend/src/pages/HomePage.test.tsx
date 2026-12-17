import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import '../i18n';
import { HomePage } from './HomePage';

describe('HomePage', () => {
  it('invites the visitor into the hall', () => {
    const router = createMemoryRouter([{ path: '/', element: <HomePage /> }]);
    render(<RouterProvider router={router} />);
    expect(screen.getByRole('heading', { name: 'Your private cinema' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter the hall' })).toHaveAttribute('href', '/library');
  });
});
