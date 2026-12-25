import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('App Theme Synchronization', () => {
  const appPath = path.resolve(__dirname, '../App.tsx');
  const appContent = fs.readFileSync(appPath, 'utf-8');

  it('sets root variables for STARS theme in theme effect', () => {
    expect(appContent).toContain("settings.theme === UITheme.STARS");
    expect(appContent).toMatch(/setProperty\('--theme-accent',\s*'#a78bfa'\)/);
    expect(appContent).toMatch(/setProperty\('--theme-accent-secondary',\s*'#38bdf8'\)/);
    expect(appContent).toMatch(/setProperty\('--theme-accent-gradient',\s*'linear-gradient\(135deg,\s*#e0e7ff/);
  });

  it('sets light heineken red accent and beer color tertiary for BEER theme in theme effect', () => {
    expect(appContent).toContain("settings.theme === UITheme.BEER");
    expect(appContent).toMatch(/setProperty\('--theme-accent',\s*'#ff3333'\)/);
    expect(appContent).toMatch(/setProperty\('--theme-tertiary',\s*'#f59e0b'\)/);
    expect(appContent).toMatch(/setProperty\('--theme-accent-tertiary',\s*'#f59e0b'\)/);
  });

  it('defines an active slot specifically for UITheme.STARS in renderActiveSlot', () => {
    expect(appContent).toMatch(/settings\.theme === UITheme\.STARS[\s\S]*?renderActiveSlot/);
  });

  it('renders to the bus button matching start game button structure and themes', () => {
    expect(appContent).toContain('renderToTheBusButton');
    // Verifies theme branches matching START SPEL design
    expect(appContent).toContain('settings.theme === UITheme.STARS');
    expect(appContent).toContain('settings.theme === UITheme.CALM');
    expect(appContent).toContain('settings.theme === UITheme.METRO');
    expect(appContent).toContain('settings.theme === UITheme.BEER');
    // Verifies bus icon in right circular badge
    expect(appContent).toMatch(/<Bus\s+size=\{20\}/);
    // Verifies usage in pyramid complete proceed container
    expect(appContent).toContain('{renderToTheBusButton(proceedToBus');
  });

  it('adds margin in calm theme for the bus and passenger header text', () => {
    // Left title and passenger container has calm theme left margin
    expect(appContent).toMatch(/flex flex-col justify-center min-w-0 gap-1 sm:gap-1\.5 \$\{settings\.theme === UITheme\.CALM \? 'ml-3 sm:ml-4' : ''\}/);
  });

  it('centers the x cards pill vertically in the bus header', () => {
    expect(appContent).toMatch(/flex items-center justify-between p-3 sm:px-5 gap-3 \$\{getHeaderClasses\(\)\} !mb-0/);
    expect(appContent).toMatch(/flex items-center gap-2 sm:gap-3 flex-nowrap justify-end shrink-0 min-w-0/);
    expect(appContent).toContain('{remainingBusCards} {t("kaarten")}');
  });

  it('restores touch functionality and visibility to the dev menu in the bus phase', () => {
    // Header container in bus phase has relative z-30
    expect(appContent).toMatch(/className="flex-none px-2 sm:px-4 pt-2 relative z-30"/);
    // Dev menu is visible if any passenger or player is dev or devModeArmed
    expect(appContent).toMatch(/if \(phase === GamePhase\.THE_BUS \|\| phase === GamePhase\.BUS_TEAM_SELECTION\) return busPassengers\.some\(p => p\.isDev\) \|\| players\.some\(p => p\.isDev\) \|\| devModeArmed;/);
    // Header pointer down in bus phase arms and toggles dev mode
    expect(appContent).toMatch(/if \(phase === GamePhase\.THE_BUS \|\| phase === GamePhase\.BUS_TEAM_SELECTION\) \{[\s\S]*?const anyDev = busPassengers\.some\(p => p\.isDev\);[\s\S]*?busPassengers\.forEach/);
    // Passenger text has pointer handlers
    expect(appContent).toMatch(/onPointerDown=\{\(\) => \{[\s\S]*?const target = busPassengers\[0\] \|\| players\[0\];[\s\S]*?if \(target\) handleAvatarPointerDown\(target\);/);
    // Bus card peek pointer down allows peeking when dev mode armed or players/passengers dev
    expect(appContent).toMatch(/onPointerDown=\{\(\) => devSettings\.peekCards && \(busPassengers\.some\(p => p\.isDev\) \|\| players\.some\(p => p\.isDev\) \|\| devModeArmed\) && setPreviewCardId\(card\.id\)\}/);
  });

  it('renders sips drunk and distributed sips in pyramid current hand modal similar to card guess UI', () => {
    // Shows text for sips drunk and sips distributed
    expect(appContent).toContain('{t("Slokken gedronken")}');
    expect(appContent).toContain('{t("Slokken uitgedeeld")}');
    // Uses Gift icon for distributed sips instead of Sparkles
    expect(appContent).toMatch(/<Gift\s+size=\{12\}/);
    expect(appContent).toMatch(/currentPlayerObj\.drinksDistributed/);
    expect(appContent).toMatch(/currentPlayerObj\.drinksTaken/);
    // Vertical column layout similar to card guess phase
    expect(appContent).toMatch(/flex flex-col items-end leading-none/);
  });

  it('uses the same refined renderFeedbackBanner helper in round phase and bus phase', () => {
    const bannerMatch = appContent.match(/const renderFeedbackBanner = \(\) => \{[\s\S]*?\n  \};/);
    expect(bannerMatch).toBeTruthy();
    const bannerBody = bannerMatch![0];
    expect(bannerBody).toContain('animate-feedback-success');
    expect(bannerBody).toContain('animate-feedback-error');
    expect(bannerBody).toContain('getSipsText(feedback.sips)');
    expect(bannerBody).toContain('break-words');
    expect(bannerBody).toContain('left-0 top-0 bottom-0 w-1');
    expect(bannerBody).not.toContain('CupSoda');
    expect(bannerBody).toContain('<Check size={22}');
    expect(bannerBody).toContain('<X size={22}');

    // Round 1-4 controls and bus controls (won + active) call the shared helper
    const usages = appContent.match(/\{renderFeedbackBanner\(\)\}/g) || [];
    expect(usages.length).toBe(3);

    // Bus controls bar keeps fixed height to avoid vertical layout jump and fades out on reset
    const busSection = appContent.substring(appContent.indexOf('{/* Controls */}'));
    expect(busSection).toContain('min-h-[160px] flex flex-col items-center justify-center gap-3');
    expect(busSection).toContain('{renderFeedbackBanner()}');
    expect(busSection).toContain("isBusResetting ? 'opacity-0 translate-y-2 scale-95'");
  });

  it('removes pulse animation type indicator cursor from THE BUS text in bus theme', () => {
    const themeComponentsPath = path.resolve(__dirname, '../src/components/ui/ThemeComponents.tsx');
    const themeComponentsContent = fs.readFileSync(themeComponentsPath, 'utf-8');

    // ThemeLabel showCursor defaults to false and gates animate-pulse behind showCursor
    expect(themeComponentsContent).toContain('showCursor = false');
    expect(themeComponentsContent).toMatch(/isLg\s*&&\s*showCursor\s*&&\s*<span className="inline-block ml-4 w-3 h-6 bg-\[var\(--theme-accent\)\] animate-pulse" \/>/);

    // De Bus and Gedeelde Bus headers explicitly disable cursor indicator
    expect(appContent).toContain('<ThemeLabel text={t("De Bus")} theme={settings.theme} size="lg" showCursor={false} />');
    expect(appContent).toContain('<ThemeLabel text={t("Gedeelde Bus")} theme={settings.theme} size="lg" showCursor={false} />');
  });

  it('does not pulse the avatar on the Aan de beurt screen', () => {
    expect(appContent).toContain('text={t("Aan de beurt")}');
    expect(appContent).not.toMatch(/<PlayerAvatar\s+player=\{activePlayer\}\s+size="xl"\s+glow/);
  });

  it('implements epic cinematic To the Bus transition animations and overlay UI with moving parts', () => {
    const animPath = path.resolve(__dirname, '../styles/animations.css');
    const animContent = fs.readFileSync(animPath, 'utf-8');

    // Keyframe animations and utility classes for real moving vehicle physics
    expect(animContent).toContain('@keyframes busDriveSequence');
    expect(animContent).toContain('@keyframes busSuspensionTilt');
    expect(animContent).toContain('@keyframes busWheelRoll');
    expect(animContent).toContain('@keyframes busRoadMove');
    expect(animContent).toContain('@keyframes exhaustCloud1');
    expect(animContent).toContain('@keyframes busHazardFlash');
    expect(animContent).toContain('@keyframes busStampImpact');
    expect(animContent).toContain('.animate-bus-drive');
    expect(animContent).toContain('.animate-bus-suspension');
    expect(animContent).toContain('.animate-bus-wheel');
    expect(animContent).toContain('.animate-bus-road');
    expect(animContent).toContain('.animate-bus-exhaust-1');
    expect(animContent).toContain('.animate-bus-hazard');
    expect(animContent).toContain('.animate-bus-stamp');

    // AnimatedPartyBus component
    const busPath = path.resolve(__dirname, '../components/AnimatedPartyBus.tsx');
    expect(fs.existsSync(busPath)).toBe(true);
    const busContent = fs.readFileSync(busPath, 'utf-8');
    expect(busContent).toContain('animate-bus-drive');
    expect(busContent).toContain('animate-bus-suspension');
    expect(busContent).toContain('animate-bus-wheel');
    expect(busContent).toContain('animate-bus-exhaust-1');
    expect(busContent).toContain('animate-bus-hazard');
    expect(busContent).toContain('PlayerAvatar');

    // BusTransitionOverlay implementation in App.tsx
    expect(appContent).toContain('AnimatedPartyBus');
    expect(appContent).toContain('BusTransitionOverlay');
    expect(appContent).toContain('animate-bus-stamp');
    expect(appContent).toContain('{isDuo ? t("Samen in de bus!") : t("Naar de Bus!")}');
  });

  it('implements bus crash through pyramid cards, header morph, and staggered bus card deal-in', () => {
    const animPath = path.resolve(__dirname, '../styles/animations.css');
    const animContent = fs.readFileSync(animPath, 'utf-8');

    // Crash and deal keyframes and classes
    expect(animContent).toContain('@keyframes busCrashAcross');
    expect(animContent).toContain('.animate-bus-crash');
    expect(animContent).toContain('@keyframes busCrashWheelRoll');
    expect(animContent).toContain('.animate-bus-crash-wheel');
    expect(animContent).toContain('@keyframes busCrashSuspension');
    expect(animContent).toContain('.animate-bus-crash-suspension');
    expect(animContent).toContain('@keyframes busCardDealIn');
    expect(animContent).toContain('.animate-bus-card-deal');

    // AnimatedPartyBus supports crash mode
    const busPath = path.resolve(__dirname, '../components/AnimatedPartyBus.tsx');
    const busContent = fs.readFileSync(busPath, 'utf-8');
    expect(busContent).toContain('isCrash?: boolean');
    expect(busContent).toContain('animate-bus-crash-wheel');

    // App.tsx crash sequence, header morph, card scatter, and card deal-in cascade
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');
    expect(appContent).toContain('isBusCrashing');
    expect(appContent).toContain('pyramidScatterCards');
    expect(appContent).toContain('setPyramidScatterCards(true)');
    expect(appContent).toContain('{isBusCrashing ? (');
    expect(appContent).toContain('animate-bus-crash');
    expect(appContent).toContain('isCrash={true}');
    expect(appContent).toContain('animate-bus-card-deal');
    expect(appContent).toContain('animationDelay: `${index * 0.08}s`');
  });

  it('implements in-place shared bus partner selection with paused bus animation and draggable profile pictures', () => {
    const animPath = path.resolve(__dirname, '../styles/animations.css');
    const animContent = fs.readFileSync(animPath, 'utf-8');

    // Paused bus animation class
    expect(animContent).toContain('.animate-bus-paused');
    expect(animContent).toMatch(/animation-play-state:\s*paused\s*!important/);
    expect(animContent).toContain('.animate-partner-bus-drop');

    // App.tsx in-place shared bus selection state and drag interactions
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');
    expect(appContent).toContain('isBusPaused');
    expect(appContent).toContain('isSharedBusSelecting');
    expect(appContent).toContain('animate-bus-paused');
    expect(appContent).toContain('handlePartnerPointerDown');
    expect(appContent).toContain('handlePartnerPointerMove');
    expect(appContent).toContain('handlePartnerPointerUp');
    expect(appContent).toContain('handleInPlaceSharedBusSelection');
    expect(appContent).toContain('{t("NIEMAND")}');
  });

  it('stages bus fail flip before restarting cards without duplicate timers or attempt-key remounts', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');

    expect(appContent).not.toContain('setTimeout(restartBus');
    expect(appContent).toMatch(/scheduleGameEvent\('bus-fail-flip',\s*2000,\s*\{\s*type:\s*'BUS_FAIL_FLIP'\s*\}\)/);
    expect(appContent).toMatch(/scheduleGameEvent\('bus-fail-restart',\s*2550,\s*\{\s*type:\s*'BUS_FAIL'\s*\}\)/);
    expect(appContent).toContain('!isBusResetting &&');
    expect(appContent).toContain('const isReference = !isBusResetting && index === currentBusIndex - 1;');
    expect(appContent).toContain('const isFocused = isBusResetting ? index === 0 : busFocusIndex === index;');
    expect(appContent).toContain('setBusFocusIndex(isBusResetting ? 0 : targetIndex);');
    expect(appContent).toContain('key={index}');
    expect(appContent).not.toContain('key={`${busAttempts}-${index}`}');
  });

  it('does not play bus entrance or brake sound effects in App.tsx', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');

    expect(appContent).not.toContain("playSound('busEnter')");
    expect(appContent).not.toContain("playSound('busBrake')");
  });

  it('pins the sips badge above the wrong card and scales busStep pitch by stepIndex', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');
    const cssPath = path.resolve(__dirname, '../styles/index.css');
    const cssContent = fs.readFileSync(cssPath, 'utf-8');

    expect(appContent).toContain('animate-sips-stamp');
    expect(appContent).toContain('{getSipsText(index + 1)}');
    expect(appContent).toContain("playSound('busStep', { stepIndex: currentBusIndex })");
    expect(appContent).toContain("playSound('busStep', { stepIndex: physicalBusPosition - 1 })");
    expect(cssContent).toContain('@keyframes sips-pin-stamp');
    expect(cssContent).toContain('.animate-sips-stamp');
  });

  it('uses standard PlayerAvatar outline without glow on bus exit and upgrades bus coach visuals and entry/exit physics', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');
    const busPath = path.resolve(__dirname, '../components/AnimatedPartyBus.tsx');
    const busContent = fs.readFileSync(busPath, 'utf-8');
    const animPath = path.resolve(__dirname, '../styles/animations.css');
    const animContent = fs.readFileSync(animPath, 'utf-8');

    // BusWinOverlay renders exit PlayerAvatar with standard PlayerAvatar border (no glow override)
    const winOverlayPath = path.resolve(__dirname, '../components/BusWinOverlay.tsx');
    const winOverlay = fs.readFileSync(winOverlayPath, 'utf-8');
    expect(winOverlay).toContain('glow={false}');
    expect(winOverlay).not.toContain('showBorder={false}');
    expect(winOverlay).not.toContain('glow={true}');

    // AnimatedPartyBus omits windshield nametag, aligns duo windows, and keeps standard avatar border
    expect(busContent).not.toContain('{displayDest}');
    expect(busContent).not.toContain('<text');
    expect(busContent).toContain('w-[67.4%]');
    expect(busContent).not.toContain('showBorder={!isWinExit}');
    expect(busContent).toContain('coachHeadlightGlow');

    // Corrected positive nose-dive tilt on forward braking and per-segment easing
    expect(animContent).toMatch(/@keyframes busWinSuspensionTilt[\s\S]*?rotate\(2\.6deg\)/);
    expect(animContent).toMatch(/@keyframes busCrashAcross[\s\S]*?rotate\(3\.4deg\)/);
  });

  it('keeps the bus exit button visible when isBusWon is set alongside a feedback banner', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');

    const controlsStart = appContent.indexOf('key="bus-controls-bar"');
    expect(controlsStart).toBeGreaterThan(-1);

    const controlsSnippet = appContent.slice(controlsStart, controlsStart + 2600);
    const wonIndex = controlsSnippet.indexOf('{isBusWon ? (');
    const feedbackElseIndex = controlsSnippet.indexOf(') : feedback ? (');
    const exitButtonIndex = controlsSnippet.indexOf('data-bus-exit-button="true"');

    expect(wonIndex).toBeGreaterThan(-1);
    expect(feedbackElseIndex).toBeGreaterThan(wonIndex);
    expect(exitButtonIndex).toBeGreaterThan(wonIndex);
    expect(exitButtonIndex).toBeLessThan(feedbackElseIndex);
    expect(controlsSnippet.slice(wonIndex, feedbackElseIndex)).toContain('renderFeedbackBanner()');
    expect(controlsSnippet.slice(wonIndex, feedbackElseIndex)).toContain('t("Naar het Einde")');
  });

  it('keeps the x kaarten pill visible and clickable when the bus ends', () => {
    const appPath = path.resolve(__dirname, '../App.tsx');
    const appContent = fs.readFileSync(appPath, 'utf-8');

    expect(appContent).toContain('if (isBusWon && busCards.length === 0) return 0;');
    const pillStart = appContent.indexOf('data-bus-cards-pill="true"');
    expect(pillStart).toBeGreaterThan(-1);
    const pillSnippet = appContent.slice(pillStart, pillStart + 500);
    expect(pillSnippet).toContain('remainingBusCards > 0 || isBusWon');
    expect(pillSnippet).toContain('setIsCardOverviewOpen(true)');
    expect(appContent).toContain(
      'const isRevealed = isBusWon || layoutIdx < currentBusIndex || (busWrongCardIndex !== null && layoutIdx === busWrongCardIndex);'
    );
  });

  it('uses consistent emerald/red Classic bus higher/lower buttons with white chevrons', () => {
    const fnStart = appContent.indexOf('const getBusGuessBtnClasses =');
    expect(fnStart).toBeGreaterThan(-1);
    const fnEnd = appContent.indexOf('const getHeaderClasses =', fnStart);
    expect(fnEnd).toBeGreaterThan(fnStart);
    const fnSlice = appContent.slice(fnStart, fnEnd);
    expect(fnSlice).toContain('from-red-600 to-red-800 active:from-red-800 active:to-red-900 text-white py-6 rounded-2xl font-black border border-red-400');
    expect(fnSlice).not.toContain('from-slate-800 to-slate-900 active:from-slate-900 active:to-black');
    expect(appContent).toContain("settings.theme === UITheme.CALM ? 'text-green-400 mb-1 group-hover:scale-125 transition-transform' : 'text-white mb-1 group-hover:scale-125 transition-transform'");
    expect(appContent).toContain("settings.theme === UITheme.CALM ? 'text-red-400 mb-1 group-hover:scale-125 transition-transform' : 'text-white mb-1 group-hover:scale-125 transition-transform'");
  });

  it('has no stray trailing commas in default success or failure phrases', () => {
    const names = [
      'DEFAULT_SUCCESS_PHRASES_NL',
      'DEFAULT_FAILURE_PHRASES_NL',
      'DEFAULT_SUCCESS_PHRASES_EN',
      'DEFAULT_FAILURE_PHRASES_EN',
    ];
    for (const name of names) {
      const match = appContent.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`));
      expect(match, name).toBeTruthy();
      expect(match![1], name).not.toMatch(/,"/);
    }
  });
});
