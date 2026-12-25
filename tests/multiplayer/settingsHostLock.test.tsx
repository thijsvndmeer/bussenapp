import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import SettingsPanel from '../../components/SettingsPanel';

describe('SettingsPanel host-locked mode for non-host multiplayer clients', () => {
  const hostSettings = {
    pyramidRows: 6,
    busLength: 10,
    sharedBus: true,
    doublePyramidCards: true,
    theme: 'classic',
  };

  it('shows host values and lock banner, prevents edits on playerCount changes and controls, but leaves More Settings clickable', () => {
    const onSettingsChange = vi.fn();
    const onCommitSettings = vi.fn();
    const onOpenMoreSettings = vi.fn();

    const { container, getByText, rerender } = render(
      <SettingsPanel
        isOpen={true}
        disabled={true}
        lockedLabel="Instellingen van Thijs"
        settings={hostSettings}
        playerCount={5}
        t={(k) => k}
        onToggleOpen={vi.fn()}
        onOpenMoreSettings={onOpenMoreSettings}
        onSettingsChange={onSettingsChange}
        onCommitSettings={onCommitSettings}
      />
    );

    const banner = container.querySelector('[data-settings-locked-banner="true"]');
    expect(banner?.textContent).toContain('Instellingen van Thijs');
    expect(banner?.querySelector('svg.lucide-key-round')).not.toBeNull();
    expect(banner?.querySelector('svg.lucide-crown')).toBeNull();
    expect(container.textContent).toContain('6');
    expect(container.textContent).toContain('10');

    const rangeInputs = container.querySelectorAll('input[type="range"]');
    expect(rangeInputs.length).toBe(2);
    rangeInputs.forEach((input) => {
      expect((input as HTMLInputElement).disabled).toBe(true);
      fireEvent.change(input, { target: { value: '3' } });
    });

    const switches = container.querySelectorAll('[role="switch"]');
    switches.forEach((sw) => {
      fireEvent.pointerDown(sw, { clientX: 0, pointerId: 1 });
      fireEvent.pointerUp(sw, { clientX: 0, pointerId: 1 });
      fireEvent.keyDown(sw, { key: 'Enter' });
    });

    // Changing playerCount while locked must NOT overwrite host's pyramidRows or sharedBus
    rerender(
      <SettingsPanel
        isOpen={true}
        disabled={true}
        lockedLabel="Instellingen van de host"
        settings={hostSettings}
        playerCount={2}
        t={(k) => k}
        onToggleOpen={vi.fn()}
        onOpenMoreSettings={onOpenMoreSettings}
        onSettingsChange={onSettingsChange}
        onCommitSettings={onCommitSettings}
      />
    );

    expect(onSettingsChange).not.toHaveBeenCalled();
    expect(onCommitSettings).not.toHaveBeenCalled();

    fireEvent.click(getByText('Meer Instellingen'));
    expect(onOpenMoreSettings).toHaveBeenCalledTimes(1);
  });
});
