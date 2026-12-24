import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Pyramid multiplayer sync and OwnHandDock layout', () => {
  const appSource = fs.readFileSync(path.resolve(__dirname, '../../App.tsx'), 'utf-8');

  it('commits generated pyramid synchronously and includes pyramid in Host broadcast signature', () => {
    const genBlock = appSource.match(/const generateDigitalPyramid = \(\) => \{[\s\S]*?\n  \};/);
    expect(genBlock?.[0]).toContain('setPyramid(newPyramid)');
    expect(genBlock?.[0]).not.toContain('startTransition');

    const sigBlock = appSource.match(/const sig = JSON\.stringify\(\[[\s\S]{0,700}/);
    expect(sigBlock?.[0]).toContain('pyramid.map(row => row.map');
  });

  it('renders OwnHandDock below pyramidContainerRef in flex flow instead of fixed bottom overlay', () => {
    const pyramidRefMatch = appSource.match(/ref=\{pyramidContainerRef\}[\s\S]{0,360}/);
    expect(pyramidRefMatch?.[0]).toContain('min-h-0');

    const dockSection = appSource.match(/flex-none shrink-0 pt-1 pb-2 px-1 z-\[30\][\s\S]{0,200}/);
    expect(dockSection?.[0]).toContain('<OwnHandDock');
    expect(appSource).not.toContain('fixed bottom-3 left-0 right-0 z-[55]');
  });

  it('allows any player to dismiss only their own match via PYRAMID_DISMISS_MATCH', () => {
    const dismissBlock = appSource.match(/case 'PYRAMID_DISMISS_MATCH':[\s\S]{0,450}/);
    expect(dismissBlock?.[0]).toContain('canClientControlPlayer');
    expect(dismissBlock?.[0]).not.toContain('senderClientId !== hostId');
  });

  it('highlights pyramid matches per phone, skips auto-pop modal, and resolves by cardId in multiplayer', () => {
    const hasMatchBlock = appSource.match(/if \(isRevealed && card && settings\.mode === GameMode\.DIGITAL\) \{[\s\S]{0,280}/);
    expect(hasMatchBlock?.[0]).toContain('isJustRevealed && mpLocalControlledPlayers.some');

    const revealBlock = appSource.match(/const revealPyramidCard = [\s\S]*?const matches: \{ player: Player/);
    expect(revealBlock?.[0]).toContain('if (isMultiplayer)');
    expect(revealBlock?.[0]).not.toContain('setPendingMatches');

    const resolveCmdBlock = appSource.match(/case 'PYRAMID_RESOLVE_MATCH':[\s\S]{0,360}/);
    expect(resolveCmdBlock?.[0]).toContain('cmd.cardId');
    expect(resolveCmdBlock?.[0]).toContain('resolveMultiplayerPyramidMatch');

    const mpResolveBlock = appSource.match(/const resolveMultiplayerPyramidMatch = [\s\S]{0,260}/);
    expect(mpResolveBlock?.[0]).toContain('cardId !== mpLatestRevealedCardId');
    expect(appSource).toContain("data-card-distributable={isMultiplayer ? (isJustRevealed ? 'true' : 'false') : (isRevealed ? 'true' : 'false')}");
  });

  it('locks non-personal settings for non-host multiplayer clients', () => {
    const panelMatches = appSource.match(/<SettingsPanel[\s\S]{0,260}/g) || [];
    expect(panelMatches.length).toBe(2);
    for (const match of panelMatches) {
      expect(match).toContain('disabled={isMpClient}');
    }
    expect(appSource).toContain('disabled={isMpClient}');
    expect(appSource).toContain('useMultiplayerStore.getState().role === \'client\'');
  });

  it('hides other players specific hand cards as face-down cards in both multiplayer Current Hand displays', () => {
    const trayBlock = appSource.match(/const renderPyramidHandTray = \(\) => \{[\s\S]*?const renderSettingsModal/);
    expect(trayBlock?.[0]).toContain('hideOtherHandCards');
    expect(trayBlock?.[0]).toContain('mpLocalControlledPlayers.some');
    expect(trayBlock?.[0]).toContain('data-hidden-hand-count={cards.length}');
    expect(trayBlock?.[0]).toContain('data-hidden-hand-card="true"');
    expect(trayBlock?.[0]).toContain('card={null} isFaceDown={true}');
    expect(trayBlock?.[0]).not.toContain('{cards.length} / 4');

    const roundsBlock = appSource.match(/if \(phase === GamePhase\.ROUNDS_1_4\) \{[\s\S]*?settings\.mode === GameMode\.DIGITAL/);
    expect(roundsBlock?.[0]).toContain('hideActiveOtherHand');
    expect(roundsBlock?.[0]).toContain('mpLocalControlledPlayers.some');
    expect(roundsBlock?.[0]).toContain('data-hidden-hand-count={activePlayer.hand.length}');
    expect(roundsBlock?.[0]).toContain('data-hidden-hand-card="true"');
    expect(roundsBlock?.[0]).toContain('card={null} isFaceDown={true}');
    expect(roundsBlock?.[0]).not.toContain('{activePlayer.hand.length} / 4');

    expect(appSource).toContain('!hideActiveOtherHand && activePlayer?.hand?.[0]');
    expect(appSource).toContain('!hideActiveOtherHand && activePlayer?.hand?.[0] && activePlayer?.hand?.[1]');
  });

  it('uses device-relevant Bus spectator and BusWinOverlay copy in multiplayer', () => {
    expect(appSource).not.toContain('kijkt live mee in de bus');
    expect(appSource).toContain('t("Je kijkt mee met")');
    expect(appSource).toContain('isLocalInBus={mpIsLocalInBus}');
    expect(appSource).toContain('isMultiplayer={isMultiplayer}');
  });

  it('uses optimistic fixed-shape ready button and 10s/disconnect takeover policy', () => {
    expect(appSource).toContain('mpOptimisticReady');
    expect(appSource).toContain('no-calm-override w-full py-3.5 pl-8 pr-2.5');
    expect(appSource).toContain('bg-emerald-400 border-emerald-200');
    expect(appSource).not.toContain('bg-gradient-to-r from-emerald-500 to-emerald-600');
    expect(appSource).toContain('TAKEOVER_OFFER_DELAY_MS');
    expect(appSource).toContain('shouldAutoTakeoverActors');
  });

  it('stacks nearby player banner cleanly on mobile without truncating text', () => {
    const nearbyBlock = appSource.match(/\{nearbySuggestion && \([\s\S]{0,1200}/);
    expect(nearbyBlock?.[0]).toContain('flex-col sm:flex-row');
    expect(nearbyBlock?.[0]).toContain('leading-snug break-words');
    expect(nearbyBlock?.[0]).not.toContain('text-xs font-black text-white truncate');
  });
});
