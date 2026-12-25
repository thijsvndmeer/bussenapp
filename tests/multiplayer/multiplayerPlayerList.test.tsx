import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { MultiplayerPlayerList } from '../../components/multiplayer/MultiplayerPlayerList';
import { RoomParticipant } from '../../src/multiplayer/types';
import { Player } from '../../types';

const makeParticipant = (overrides: Partial<RoomParticipant> & { clientId: string; name: string }): RoomParticipant => ({
  playerId: `mp_${overrides.clientId}`,
  isHost: false,
  isGuest: false,
  connected: true,
  joinedAt: 1000,
  lastSeenAt: 1000,
  ...overrides,
});

const makePlayer = (id: string, name: string): Player => ({
  id,
  name,
  hand: [],
  drinksTaken: 0,
  drinksDistributed: 0,
  adtjes: 0,
  isDealer: false,
});

const host = makeParticipant({ clientId: 'c_host', name: 'Alice', isHost: true });
const client = makeParticipant({ clientId: 'c_bob', name: 'Bob' });
const other = makeParticipant({ clientId: 'c_eve', name: 'Eve' });
const participants = [host, client, other];
const players = participants.map((p) => makePlayer(p.playerId, p.name));

describe('MultiplayerPlayerList', () => {
  it('uses Jij pill without green row highlight, icon-only leave button, crown for host, and ready checkmark', () => {
    const onLeave = vi.fn();
    const onRemove = vi.fn();
    const onRenameSelf = vi.fn();

    const readyParticipants = participants.map((p) =>
      p.clientId === 'c_eve' ? { ...p, ready: true } : p
    );

    const { container, getByRole, queryAllByLabelText, getByLabelText } = render(
      <MultiplayerPlayerList
        participants={readyParticipants}
        players={players}
        localClientId="c_bob"
        hostClientId="c_host"
        isHost={false}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={onLeave}
        onRemove={onRemove}
        onRenameSelf={onRenameSelf}
        t={(k) => k}
      />
    );

    const selfRow = container.querySelector('[data-self="true"]');
    expect(selfRow).not.toBeNull();
    expect(selfRow?.textContent).toContain('Bob');
    expect(selfRow?.textContent).toContain('Jij');
    expect(selfRow?.className).not.toContain('bg-emerald-500/15');
    expect(selfRow?.className).not.toContain('border-emerald-400/60');

    // Host has a key icon (not Premium crown) and ready non-host has a checkmark
    const hostIcon = getByLabelText('Host');
    expect(hostIcon).toBeTruthy();
    expect(hostIcon.classList.contains('lucide-key-round')).toBe(true);
    expect(hostIcon.classList.contains('lucide-crown')).toBe(false);
    expect(getByLabelText('Klaar')).toBeTruthy();

    // Non-host sees ZERO remove/kick buttons
    expect(queryAllByLabelText(/Verwijder/)).toHaveLength(0);

    // Self row has icon-only leave button (no text label)
    const leaveBtn = getByRole('button', { name: 'Tafel verlaten' });
    expect(leaveBtn.textContent?.trim()).toBe('');
    fireEvent.click(leaveBtn);
    expect(onLeave).toHaveBeenCalledTimes(1);

    // Inline self rename
    fireEvent.click(getByRole('button', { name: 'Naam aanpassen' }));
    const input = getByLabelText('Jouw naam') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Bobby' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRenameSelf).toHaveBeenCalledWith('Bobby');
  });

  it('opens player action modal on row or options click for host, supporting make host, kick, guest, and golden Premium names', () => {
    const onRemove = vi.fn();
    const onTransferHost = vi.fn();
    const premiumParticipants = participants.map((p) =>
      p.clientId === 'c_bob'
        ? { ...p, hasPremium: true }
        : p.clientId === 'c_eve'
        ? { ...p, isGuest: true }
        : p
    );

    const { container, queryAllByLabelText, getByLabelText, getByText, queryByText } = render(
      <MultiplayerPlayerList
        participants={premiumParticipants}
        players={players}
        localClientId="c_host"
        hostClientId="c_host"
        isHost={true}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={vi.fn()}
        onRemove={onRemove}
        onTransferHost={onTransferHost}
        t={(k) => k}
      />
    );

    // No direct UserX button on rows; uses MoreVertical options button
    expect(queryAllByLabelText(/Verwijder/)).toHaveLength(0);
    const optionsBtn = getByLabelText('Speler opties Bob');
    expect(optionsBtn.querySelector('svg.lucide-ellipsis-vertical')).not.toBeNull();

    // Premium player name has subtle animated gold class; non-Premium does not
    const bobRow = container.querySelectorAll('[data-mp-player-row]')[1];
    const hostRow = container.querySelectorAll('[data-mp-player-row]')[0];
    expect(bobRow.querySelector('.premium-gold-name')?.textContent).toBe('Bob');
    expect(hostRow.querySelector('.premium-gold-name')).toBeNull();

    // Clicking the options icon opens modal with Make host & Kick
    fireEvent.click(optionsBtn);
    const modal = container.querySelector('[data-mp-player-action-modal="true"]')!;
    expect(modal).not.toBeNull();
    fireEvent.click(container.querySelector('[data-mp-make-host-btn="true"]')!);
    expect(onTransferHost).toHaveBeenCalledWith('c_bob');

    // Clicking the player box itself also opens the modal
    fireEvent.click(bobRow);
    fireEvent.click(container.querySelector('[data-mp-kick-player-btn="true"]')!);
    expect(onRemove).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'c_bob' }));

    // Guest row shows host-specific status label (not "Gast (op host)") and modal omits Make host
    const guestRow = container.querySelectorAll('[data-mp-player-row]')[2];
    expect(guestRow.textContent).toContain('Speelt mee op telefoon van Alice');
    expect(guestRow.textContent).not.toContain('Gast (op host)');
    fireEvent.click(getByLabelText('Speler opties Eve'));
    const guestModal = container.querySelector('[data-mp-player-action-modal="true"]')!;
    expect(guestModal.textContent).toContain('Speelt mee op telefoon van Alice');
    expect(guestModal.textContent).not.toContain('Gast (op host)');
    expect(getByText('Gast verwijderen')).toBeTruthy();
    expect(queryByText('Maak host')).toBeNull();
  });

  it('shows connecting state with cancel action when no participants have loaded yet', () => {
    const onLeave = vi.fn();

    const { getByText, getByRole } = render(
      <MultiplayerPlayerList
        participants={[]}
        players={[]}
        localClientId="c_bob"
        hostClientId={null}
        isHost={false}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={onLeave}
        onRemove={vi.fn()}
        status="scanning"
        t={(k) => k}
      />
    );

    expect(getByText('Zoeken naar spelers...')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Annuleren' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('shows strictly one Host crown matching hostClientId even when stale participants both have isHost', () => {
    const doubleHostParticipants = participants.map((p) =>
      p.clientId === 'c_host' || p.clientId === 'c_bob' ? { ...p, isHost: true } : p
    );

    const { getAllByLabelText } = render(
      <MultiplayerPlayerList
        participants={doubleHostParticipants}
        players={players}
        localClientId="c_bob"
        hostClientId="c_host"
        isHost={false}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={vi.fn()}
        onRemove={vi.fn()}
        t={(k) => k}
      />
    );

    expect(getAllByLabelText('Host')).toHaveLength(1);
  });

  it('reveals a second pencil button on own profile picture while editing name and invokes onChangeAvatarSelf', () => {
    const onRenameSelf = vi.fn();
    const onChangeAvatarSelf = vi.fn();

    const { container, getByRole, getByLabelText } = render(
      <MultiplayerPlayerList
        participants={participants}
        players={players}
        localClientId="c_bob"
        hostClientId="c_host"
        isHost={false}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={vi.fn()}
        onRemove={vi.fn()}
        onRenameSelf={onRenameSelf}
        onChangeAvatarSelf={onChangeAvatarSelf}
        t={(k) => k}
      />
    );

    // Not visible before entering edit mode
    expect(container.querySelector('[data-mp-edit-avatar="true"]')).toBeNull();

    // Clicking the pencil button enters edit mode and shows avatar pencil
    fireEvent.click(getByRole('button', { name: 'Naam aanpassen' }));
    const avatarPencil = container.querySelector('[data-mp-edit-avatar="true"]') as HTMLButtonElement;
    expect(avatarPencil).not.toBeNull();
    expect(avatarPencil.getAttribute('aria-label')).toBe('Profielfoto aanpassen');

    // Editing name + clicking avatar pencil keeps focus safe via preventDefault, commits rename, and triggers avatar picker
    const input = getByLabelText('Jouw naam') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Bobby' } });
    fireEvent.mouseDown(avatarPencil);
    fireEvent.click(avatarPencil);

    expect(onRenameSelf).toHaveBeenCalledWith('Bobby');
    expect(onChangeAvatarSelf).toHaveBeenCalledTimes(1);
  });

  it('shows drag handles for host only and invokes onDragStart without opening the player modal', () => {
    const onDragStart = vi.fn();
    const { container, rerender } = render(
      <MultiplayerPlayerList
        participants={participants}
        players={players}
        localClientId="c_host"
        hostClientId="c_host"
        isHost={true}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={vi.fn()}
        onRemove={vi.fn()}
        dragPlayerIndex={0}
        dragOverIndex={2}
        onDragStart={onDragStart}
        t={(k) => k}
      />
    );

    const handles = container.querySelectorAll('[data-mp-drag-handle="true"]');
    expect(handles).toHaveLength(3);
    fireEvent.mouseDown(handles[1]);
    fireEvent.click(handles[1]);
    expect(onDragStart).toHaveBeenCalledTimes(1);
    expect(onDragStart.mock.calls[0][1]).toBe(1);
    expect(container.querySelector('[data-mp-player-action-modal="true"]')).toBeNull();

    // Non-host sees zero drag handles
    rerender(
      <MultiplayerPlayerList
        participants={participants}
        players={players}
        localClientId="c_bob"
        hostClientId="c_host"
        isHost={false}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={vi.fn()}
        onRemove={vi.fn()}
        onDragStart={onDragStart}
        t={(k) => k}
      />
    );
    expect(container.querySelectorAll('[data-mp-drag-handle="true"]')).toHaveLength(0);
  });
});
