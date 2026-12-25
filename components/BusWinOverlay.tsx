import React from 'react';
import { Player, UITheme } from '../types';
import { AnimatedPartyBus } from './AnimatedPartyBus';
import { PlayerAvatar } from '../src/components/ui/PlayerAvatar';

export interface BusWinOverlayProps {
  busPassengers: Player[];
  busCardsLength: number;
  busLengthSetting: number;
  busAttempts: number;
  busSipsTaken: number;
  theme: UITheme;
  lang: string;
  t: (key: string) => string;
  isMultiplayer?: boolean;
  isLocalInBus?: boolean;
}

export const BusWinOverlay: React.FC<BusWinOverlayProps> = ({
  busPassengers,
  busCardsLength,
  busLengthSetting,
  busAttempts,
  busSipsTaken,
  theme,
  lang,
  t,
  isMultiplayer = false,
  isLocalInBus = true,
}) => {
  const busCardTotal = busCardsLength > 0 ? busCardsLength : (busLengthSetting || 5);
  const firstTryChance = Math.round(Math.pow(0.71, Math.max(1, busCardTotal - 1)) * 100);
  const isFirstTry = busAttempts <= 1 && busSipsTaken === 0;
  const isDuo = busPassengers.length >= 2;
  const passengerNames = busPassengers.map((p) => p.name).join(' & ');
  const showSelfCopy = !isMultiplayer || Boolean(isLocalInBus);

  const headline = showSelfCopy
    ? (isDuo ? t("Jullie mogen uit de bus! 🎉") : t("Je mag uit de bus! 🎉"))
    : (lang === 'en'
        ? `${passengerNames} can leave the bus! 🎉`
        : `${passengerNames} ${isDuo ? 'mogen' : 'mag'} uit de bus! 🎉`);

  const showWellDone = isFirstTry && showSelfCopy;
  const showDoubleCheck = !showWellDone && busSipsTaken > 0;
  const showSecondPersonDoubleCheck = isMultiplayer && Boolean(isLocalInBus);

  return (
    <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center px-6 pb-28 pt-8 z-[90] gap-5 sm:gap-7 max-w-2xl mx-auto">
      {/* Top Text - Above Bus */}
      <div className="w-full text-center animate-[fadeInText_1.2s_ease-out_1.95s_forwards] opacity-0 shrink-0">
        <h2 className="text-3xl sm:text-5xl md:text-6xl font-black text-white tracking-tight drop-shadow-lg leading-tight">
          {headline}
        </h2>
      </div>

      {/* Center Stage: Bus drives in, players dismount & stay, bus drives away */}
      <div className="relative w-full shrink-0 flex items-center justify-center py-1">
        <AnimatedPartyBus
          passengers={busPassengers}
          isWinExit={true}
          theme={theme}
        />
        {busPassengers.length > 0 && (
          <div className="absolute inset-0 flex items-center justify-center gap-5 sm:gap-7 z-30 pointer-events-none">
            {busPassengers.slice(0, 2).map((p, idx) => (
              <div key={p.id || idx} className="animate-bus-player-dismount flex flex-col items-center gap-2">
                <PlayerAvatar
                  player={p}
                  size="custom"
                  glow={false}
                  theme={theme}
                  className={isDuo ? 'w-20 h-20 sm:w-24 sm:h-24 text-3xl sm:text-4xl drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]' : 'w-24 h-24 sm:w-28 sm:h-28 text-4xl sm:text-5xl drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]'}
                />
                <span
                  className={`text-sm sm:text-base font-black tracking-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] ${
                    p.hasPremium ? 'premium-gold-name no-calm-override' : 'text-white'
                  }`}
                >
                  {p.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom Text - Below Bus */}
      {busPassengers.length > 0 && (showWellDone || showDoubleCheck) && (
        <div className="w-full text-center animate-[fadeInText_1.2s_ease-out_3.15s_forwards] opacity-0 shrink-0 px-2 sm:px-4">
          <p className="text-xl sm:text-2xl md:text-3xl lg:text-4xl text-slate-100 font-bold drop-shadow-xl mx-auto max-w-2xl sm:max-w-3xl leading-snug tracking-tight">
            {showWellDone ? (
              lang === 'en' ? (
                <>Well done, you got out on the first try! The chance of that happening is approximately <span className="text-emerald-400 font-black text-3xl sm:text-4xl md:text-5xl mx-1.5 inline-block">{firstTryChance}%</span> <span className="text-emerald-400 font-bold text-2xl sm:text-3xl md:text-4xl ml-1">;)</span></>
              ) : (
                <>Goed gedaan, {isDuo ? 'jullie zijn' : 'je bent'} er in één keer uitgekomen! De kans dat dit gebeurt is ongeveer <span className="text-emerald-400 font-black text-3xl sm:text-4xl md:text-5xl mx-1.5 inline-block">{firstTryChance}%</span> <span className="text-emerald-400 font-bold text-2xl sm:text-3xl md:text-4xl ml-1">;)</span></>
              )
            ) : showSecondPersonDoubleCheck ? (
              lang === 'en' ? (
                <>Double check if you really drank <span className="text-emerald-400 font-black text-3xl sm:text-4xl md:text-5xl mx-1.5 inline-block">{busSipsTaken}</span> {busSipsTaken === 1 ? 'sip' : 'sips'} <span className="text-emerald-400 font-bold text-2xl sm:text-3xl md:text-4xl ml-1">;)</span></>
              ) : (
                <>Controleer nog even of {isDuo ? 'jullie' : 'je'} echt <span className="text-emerald-400 font-black text-3xl sm:text-4xl md:text-5xl mx-1.5 inline-block">{busSipsTaken}</span> {busSipsTaken === 1 ? 'slok' : 'slokken'} {isDuo ? 'hebben' : 'hebt'} gedronken <span className="text-emerald-400 font-bold text-2xl sm:text-3xl md:text-4xl ml-1">;)</span></>
              )
            ) : (
              lang === 'en' ? (
                <>Double check if <span className="text-white font-black mx-1 underline decoration-emerald-500 underline-offset-4 decoration-2 sm:decoration-4">{passengerNames}</span> really drank <span className="text-emerald-400 font-black text-3xl sm:text-4xl md:text-5xl mx-1.5 inline-block">{busSipsTaken}</span> {busSipsTaken === 1 ? 'sip' : 'sips'} <span className="text-emerald-400 font-bold text-2xl sm:text-3xl md:text-4xl ml-1">;)</span></>
              ) : (
                <>Controleer nog even of <span className="text-white font-black mx-1 underline decoration-emerald-500 underline-offset-4 decoration-2 sm:decoration-4">{passengerNames}</span> echt <span className="text-emerald-400 font-black text-3xl sm:text-4xl md:text-5xl mx-1.5 inline-block">{busSipsTaken}</span> {busSipsTaken === 1 ? 'slok' : 'slokken'} {busPassengers.length > 1 ? 'hebben' : 'heeft'} gedronken <span className="text-emerald-400 font-bold text-2xl sm:text-3xl md:text-4xl ml-1">;)</span></>
              )
            )}
          </p>
        </div>
      )}
    </div>
  );
};

export default BusWinOverlay;
