import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TopBar } from '@/components/TopBar';

describe('TopBar', () => {
  it('renders the RIDEZ wordmark with accent on the Z', () => {
    render(<TopBar onToggleTheme={() => {}} />);
    expect(screen.getByText('RIDE')).toBeInTheDocument();
    expect(screen.getByText('Z')).toBeInTheDocument();
  });

  it('fires theme toggle click', () => {
    const onToggle = vi.fn();
    render(<TopBar onToggleTheme={onToggle} />);
    fireEvent.click(screen.getByLabelText('Toggle theme'));
    expect(onToggle).toHaveBeenCalledOnce();
  });
});
