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

    // Host has a crown and ready non-host has a checkmark
    expect(getByLabelText('Host')).toBeTruthy();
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

  it('shows UserX kick buttons on non-self rows for the host only', () => {
    const onRemove = vi.fn();

    const { queryAllByLabelText, getByLabelText } = render(
      <MultiplayerPlayerList
        participants={participants}
        players={players}
        localClientId="c_host"
        hostClientId="c_host"
        isHost={true}
        renderAvatar={(p) => <span>{p.name[0]}</span>}
        onLeave={vi.fn()}
        onRemove={onRemove}
        t={(k) => k}
      />
    );

    expect(queryAllByLabelText(/Verwijder/)).toHaveLength(2);
    const kickBtn = getByLabelText('Verwijder Bob');
    expect(kickBtn.querySelector('svg.lucide-user-x')).not.toBeNull();
    fireEvent.click(kickBtn);
    expect(onRemove).toHaveBeenCalledWith(client);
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
});
