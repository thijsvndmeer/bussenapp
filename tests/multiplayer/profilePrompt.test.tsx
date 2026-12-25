import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  MultiplayerProfileModal,
  isDefaultMultiplayerProfileName,
  needsMultiplayerProfileSetup,
} from '../../components/multiplayer/MultiplayerProfileModal';

describe('Multiplayer profile setup helpers', () => {
  it('identifies default multiplayer profile names accurately', () => {
    expect(isDefaultMultiplayerProfileName('')).toBe(true);
    expect(isDefaultMultiplayerProfileName('   ')).toBe(true);
    expect(isDefaultMultiplayerProfileName('Player')).toBe(true);
    expect(isDefaultMultiplayerProfileName('player 2')).toBe(true);
    expect(isDefaultMultiplayerProfileName('Speler')).toBe(true);
    expect(isDefaultMultiplayerProfileName('Speler 1')).toBe(true);
    expect(isDefaultMultiplayerProfileName('Host')).toBe(true);
    expect(isDefaultMultiplayerProfileName('Thijs')).toBe(false);
    expect(isDefaultMultiplayerProfileName('PlayerOne')).toBe(false);
  });

  it('requires setup only when both name and profile picture are still default', () => {
    expect(needsMultiplayerProfileSetup({ name: '', image: undefined })).toBe(true);
    expect(needsMultiplayerProfileSetup({ name: 'Player', image: '' })).toBe(true);
    expect(needsMultiplayerProfileSetup({ name: 'Speler', image: '   ' })).toBe(true);
    expect(needsMultiplayerProfileSetup({ name: 'Thijs', image: undefined })).toBe(false);
    expect(needsMultiplayerProfileSetup({ name: 'Player', image: 'data:image/jpeg;base64,abc' })).toBe(false);
  });
});

describe('MultiplayerProfileModal', () => {
  const t = (k: string) => k;

  it('disables Join until a name is entered and submits trimmed name', () => {
    const onConfirm = vi.fn();
    const { container, getByLabelText } = render(
      <MultiplayerProfileModal
        isOpen={true}
        roomCode="ABCD"
        initialName="Player"
        image={null}
        onPickPhoto={vi.fn()}
        onClearPhoto={vi.fn()}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
        t={t}
      />
    );

    const submit = container.querySelector('[data-mp-profile-submit="true"]') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(container.textContent).toContain('ABCD');

    const input = getByLabelText('Jouw naam') as HTMLInputElement;
    expect(input.value).toBe('');

    fireEvent.change(input, { target: { value: '   ' } });
    expect(submit.disabled).toBe(true);

    fireEvent.change(input, { target: { value: '  Thijs  ' } });
    expect(submit.disabled).toBe(false);

    fireEvent.click(submit);
    expect(onConfirm).toHaveBeenCalledWith('Thijs');
  });

  it('lets player pick, preview, and clear profile picture', () => {
    const onPickPhoto = vi.fn();
    const onClearPhoto = vi.fn();

    const { container, getByText, rerender } = render(
      <MultiplayerProfileModal
        isOpen={true}
        initialName=""
        image={null}
        onPickPhoto={onPickPhoto}
        onClearPhoto={onClearPhoto}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        t={t}
      />
    );

    fireEvent.click(container.querySelector('[data-mp-profile-avatar-btn="true"]')!);
    fireEvent.click(getByText('Foto kiezen (optioneel)'));
    expect(onPickPhoto).toHaveBeenCalledTimes(2);

    rerender(
      <MultiplayerProfileModal
        isOpen={true}
        initialName="Thijs"
        image="data:image/png;base64,xyz"
        onPickPhoto={onPickPhoto}
        onClearPhoto={onClearPhoto}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
        t={t}
      />
    );

    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('data:image/png;base64,xyz');
    fireEvent.click(getByText('Foto verwijderen'));
    expect(onClearPhoto).toHaveBeenCalledTimes(1);
  });

  it('cancels without calling onConfirm', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { getByText } = render(
      <MultiplayerProfileModal
        isOpen={true}
        initialName=""
        image={null}
        onPickPhoto={vi.fn()}
        onClearPhoto={vi.fn()}
        onConfirm={onConfirm}
        onCancel={onCancel}
        t={t}
      />
    );

    fireEvent.click(getByText('Annuleren'));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('App.tsx multiplayer profile gate integration', () => {
  it('gates auto, room-code, and URL joins with needsMultiplayerProfileSetup and layers PhotoOptionsModal above', () => {
    const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');
    const photoModalSource = fs.readFileSync(
      path.resolve(__dirname, '../../components/modals/PhotoOptionsModal.tsx'),
      'utf-8'
    );

    expect(appSource).toContain('<MultiplayerProfileModal');
    expect(appSource).toContain('needsMultiplayerProfileSetup(profile)');
    expect(appSource).toContain("requestMpJoin({ kind: 'auto' })");
    expect(appSource).toContain("requestMpJoin({ kind: 'join', code: normalized, secret })");
    expect(appSource).toContain("photoTargetRef.current = 'mp-profile-modal'");
    expect(photoModalSource).toContain('zIndex="z-[115]"');
  });
});
