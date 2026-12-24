import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Multiplayer rapid-tap turn action guards', () => {
  const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');

  it('guards handleDigitalGuess and handleDiscoAttempt against extra cards and same-tick double taps', () => {
    const digitalMatch = appSource.match(/const handleDigitalGuess = \(guess: string\) => \{[\s\S]{0,420}/);
    const discoMatch = appSource.match(/const handleDiscoAttempt = \(\) => \{[\s\S]{0,420}/);

    expect(digitalMatch?.[0]).toContain('activePlayer.hand.length >= roundStep');
    expect(digitalMatch?.[0]).toContain('hostActionLockRef.current === lockKey');
    expect(digitalMatch?.[0]).toContain('feedback');
    expect(digitalMatch?.[0]).toContain('lastDrawnCard');

    expect(discoMatch?.[0]).toContain('activePlayer.hand.length >= roundStep');
    expect(discoMatch?.[0]).toContain('hostActionLockRef.current === lockKey');
  });

  it('guards nextPlayerTurn, handleBusGuess, and resolveMatch against same-tick double commands', () => {
    const nextMatch = appSource.match(/const nextPlayerTurn = \(\) => \{[\s\S]{0,300}/);
    const busMatch = appSource.match(/const handleBusGuess = \(guess: 'HIGHER' \| 'LOWER' \| 'EQUAL'\) => \{[\s\S]{0,300}/);
    const resolveMatchBlock = appSource.match(/const resolveMatch = \(playerId: string, targetPlayerId\?: string\) => \{[\s\S]{0,850}/);

    expect(nextMatch?.[0]).toContain('!feedback');
    expect(nextMatch?.[0]).toContain('hostActionLockRef.current === lockKey');

    expect(busMatch?.[0]).toContain('hostActionLockRef.current === lockKey');

    expect(resolveMatchBlock?.[0]).toContain('matchConsumedRef');
    expect(resolveMatchBlock?.[0]).toContain('alreadyConsumed >= match.initialCount');
  });

  it('locks multiplayer guess, next, and bus buttons optimistically with sendLockedMpCommand', () => {
    expect(appSource).toContain('sendLockedMpCommand(roundGuessKey');
    expect(appSource).toContain('sendLockedMpCommand(roundNextKey');
    expect(appSource).toContain('sendLockedMpCommand(busGuessKey');
    expect(appSource).toContain('disabled={isRoundGuessLocked}');
    expect(appSource).toContain('disabled={isRoundNextLocked}');
    expect(appSource).toContain('disabled={isBusGuessLocked}');
  });
});
