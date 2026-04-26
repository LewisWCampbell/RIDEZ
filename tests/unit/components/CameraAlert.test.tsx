import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CameraAlert } from '@/components/CameraAlert';

describe('CameraAlert', () => {
  it('renders distance text', () => {
    render(<CameraAlert distanceMeters={320} unitSystem="metric" type="speed" />);
    expect(screen.getByText(/320 m/)).toBeInTheDocument();
    expect(screen.getByText(/CAM/i)).toBeInTheDocument();
  });

  it('omits when distance is null', () => {
    const { container } = render(<CameraAlert distanceMeters={null} unitSystem="metric" type="speed" />);
    expect(container.firstChild).toBeNull();
  });

  it('shows red-light label when type=red_light', () => {
    render(<CameraAlert distanceMeters={100} unitSystem="metric" type="red_light" />);
    expect(screen.getByText(/RED LIGHT/i)).toBeInTheDocument();
  });
});
