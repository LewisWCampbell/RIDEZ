import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HeroNumber } from '@/components/HeroNumber';

describe('HeroNumber', () => {
  it('renders value and unit', () => {
    render(<HeroNumber value="87" unit="MPH" label="speed" />);
    expect(screen.getByText('87')).toBeInTheDocument();
    expect(screen.getByText('MPH')).toBeInTheDocument();
    expect(screen.getByText('speed')).toBeInTheDocument();
  });

  it('applies size class via prop', () => {
    const { container } = render(<HeroNumber value="3" unit="" label="" size="xl" />);
    expect(container.querySelector('[data-size="xl"]')).not.toBeNull();
  });
});
