import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Tile } from '@/components/Tile';

describe('Tile', () => {
  it('renders label uppercase and value as-is', () => {
    render(<Tile label="km/h" value="87" />);
    expect(screen.getByText('km/h')).toBeInTheDocument();
    expect(screen.getByText('87')).toBeInTheDocument();
  });

  it('renders an accent bar element', () => {
    const { container } = render(<Tile label="head" value="NE 47°" />);
    expect(container.querySelector('[data-accent-bar]')).not.toBeNull();
  });

  it('reverses bar to the right side when align=right', () => {
    const { container } = render(<Tile label="head" value="NE 47°" align="right" />);
    expect(container.querySelector('[data-align="right"]')).not.toBeNull();
  });
});
