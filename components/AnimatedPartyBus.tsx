import React from 'react';
import { Player, UITheme } from '../types';
import { PlayerAvatar } from '../src/components/ui/PlayerAvatar';

interface AnimatedPartyBusProps {
  passengers: Player[];
  destinationText?: string;
  isCrash?: boolean;
  isWinExit?: boolean;
  isBraking?: boolean;
  isReversing?: boolean;
  passengerBoarded?: boolean;
  isChassisBouncing?: boolean;
  theme?: UITheme;
}

const BusWheel: React.FC<{
  wheelAnimClass: string;
  isBraking: boolean;
  isStars: boolean;
}> = ({ wheelAnimClass, isBraking, isStars }) => (
  <svg viewBox="0 0 100 100" className={`w-full h-full ${wheelAnimClass} drop-shadow-[0_6px_10px_rgba(0,0,0,0.92)]`}>
    {/* Outer Rubber Tire with Subtle Sidewall Depth */}
    <circle cx="50" cy="50" r="46" fill="#080b12" stroke="#1e293b" strokeWidth="4.5" />
    <circle cx="50" cy="50" r="39" fill="none" stroke="rgba(148,163,184,0.16)" strokeWidth="1.5" />
    {/* Subtle Tread Ribs */}
    {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map(deg => (
      <line
        key={deg}
        x1="50"
        y1="4.5"
        x2="50"
        y2="9.5"
        stroke="#273244"
        strokeWidth="2.4"
        strokeLinecap="round"
        transform={`rotate(${deg} 50 50)`}
      />
    ))}

    {/* Inner Brake Rotor Disc */}
    <circle cx="50" cy="50" r="27" fill="#0f172a" stroke="#334155" strokeWidth="1.5" />
    <circle cx="50" cy="50" r="21" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="1.5" strokeDasharray="3 4" />

    {/* Performance Brake Caliper */}
    <path
      d="M 27 40 A 25 25 0 0 1 40 27 L 44.5 32 A 19 19 0 0 0 32 44.5 Z"
      fill={isBraking ? '#ff2a2a' : (isStars ? '#a78bfa' : '#ef4444')}
      filter={isBraking ? 'drop-shadow(0 0 5px #ff2222)' : undefined}
    />

    {/* Concave Alloy Rim Barrel */}
    <circle cx="50" cy="50" r="32.5" fill="none" stroke="#e2e8f0" strokeWidth="3.2" />
    <circle cx="50" cy="50" r="30" fill="none" stroke="#475569" strokeWidth="1.2" />

    {/* 5 Sculpted Twin-Spokes */}
    {[0, 72, 144, 216, 288].map(deg => (
      <g key={deg} transform={`rotate(${deg} 50 50)`}>
        <polygon points="46.5,46 44.5,20 48.2,19 49.5,46" fill="#94a3b8" />
        <polygon points="50.5,46 51.8,19 55.5,20 53.5,46" fill="#f8fafc" />
      </g>
    ))}

    {/* Center Hub Cap & Lug Nuts */}
    <circle cx="50" cy="50" r="10.5" fill="#1e293b" stroke="#cbd5e1" strokeWidth="1.6" />
    {[0, 72, 144, 216, 288].map(deg => (
      <circle
        key={`lug-${deg}`}
        cx="50"
        cy="43"
        r="1.2"
        fill="#e2e8f0"
        transform={`rotate(${deg} 50 50)`}
      />
    ))}
    <circle cx="50" cy="50" r="4.5" fill={isStars ? '#a78bfa' : '#f59e0b'} stroke="#fef08a" strokeWidth="1" />
  </svg>
);

/**
 * AnimatedPartyBus - Luxury Dutch Touring Party Coach
 * - Sculpted aerodynamic touring silhouette with curved glass canopy, wing mirror & LED destination matrix
 * - Clearcoat metallic Candy Crimson (or Cosmic Obsidian-Chrome for Stars) with specular paint sheen
 * - Deep panoramic windows with cabin depth, aligned single & duo VIP passenger cutouts
 * - Volumetric headlight beam, LED DRLs, amber clearance markers & bright brake/reverse tail-blade
 * - Concave 5-spoke sport alloy wheels with brake rotors, calipers & suspension physics
 */
export const AnimatedPartyBus: React.FC<AnimatedPartyBusProps> = ({
  passengers,
  destinationText = 'DE BUS',
  isCrash = false,
  isWinExit = false,
  isBraking = false,
  isReversing = false,
  passengerBoarded = true,
  isChassisBouncing = false,
  theme,
}) => {
  const isDuo = passengers.length >= 2;
  const isStars = theme === UITheme.STARS;
  const showPassenger = !isCrash || passengerBoarded;
  const displayDest = (destinationText || 'DE BUS').trim().slice(0, 12).toUpperCase();

  const driveAnimClass = isWinExit
    ? 'animate-bus-win-drive'
    : isCrash
      ? ''
      : 'animate-bus-drive';
  const suspensionAnimClass = isWinExit
    ? 'animate-bus-win-suspension'
    : isCrash
      ? (isChassisBouncing ? 'animate-bus-chassis-bounce' : 'animate-bus-crash-suspension')
      : 'animate-bus-suspension';
  const wheelAnimClass = isWinExit
    ? 'animate-bus-win-wheel'
    : isCrash
      ? 'animate-bus-crash-wheel'
      : 'animate-bus-wheel';
  const windowPassengerAnimClass = isWinExit ? 'animate-bus-win-passenger-exit' : '';

  return (
    <div className="relative w-full max-w-[500px] sm:max-w-[560px] px-2 select-none">
      {/* 1. Entire vehicle traveling across screen */}
      <div className={`${driveAnimClass} relative w-full flex flex-col items-center`}>
        {/* 2. Chassis with Suspension Physics */}
        <div className={`${suspensionAnimClass} relative w-full aspect-[2.45/1] z-20`}>
          {/* Volumetric Forward Headlight Cone Beam */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[48%] -right-[22%] w-[28%] h-[36%] z-10 opacity-75"
            style={{
              background: isStars
                ? 'linear-gradient(90deg, rgba(224,231,255,0.42) 0%, rgba(167,139,250,0.16) 48%, transparent 100%)'
                : 'linear-gradient(90deg, rgba(254,249,195,0.46) 0%, rgba(251,191,36,0.14) 50%, transparent 100%)',
              clipPath: 'polygon(0% 24%, 100% 0%, 100% 100%, 0% 72%)',
              filter: 'blur(5px)',
            }}
          />

          {/* Subtle Tailpipe Exhaust Puffs (on entry/exit/launch) */}
          <div className="pointer-events-none absolute bottom-[18%] -left-[3%] z-10">
            <div className="animate-bus-exhaust-1 w-4 h-4 rounded-full bg-slate-300/45 blur-[3px]" />
            <div className="animate-bus-exhaust-2 w-5 h-5 -mt-3 -ml-1 rounded-full bg-slate-400/35 blur-[4px]" />
          </div>

          {/* Main Bus Vector SVG */}
          <svg
            viewBox="0 0 540 220"
            className="w-full h-full drop-shadow-[0_22px_36px_rgba(0,0,0,0.92)]"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              {/* Metallic Clearcoat Candy Crimson / Interstellar Chrome Lower Body */}
              <linearGradient id="partyRedGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                {isStars ? (
                  <>
                    <stop offset="0%" stopColor="#e2e8f0" />
                    <stop offset="16%" stopColor="#94a3b8" />
                    <stop offset="44%" stopColor="#334155" />
                    <stop offset="74%" stopColor="#0f172a" />
                    <stop offset="100%" stopColor="#030712" />
                  </>
                ) : (
                  <>
                    <stop offset="0%" stopColor="#fb7185" />
                    <stop offset="14%" stopColor="#ef4444" />
                    <stop offset="46%" stopColor="#dc2626" />
                    <stop offset="76%" stopColor="#991b1b" />
                    <stop offset="100%" stopColor="#450a0a" />
                  </>
                )}
              </linearGradient>

              {/* Sculpted Lower Rocker Panel Gradient */}
              <linearGradient id="coachSkirtGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#1e293b" />
                <stop offset="50%" stopColor="#0f172a" />
                <stop offset="100%" stopColor="#020617" />
              </linearGradient>

              {/* Obsidian Gloss Roof & Pillars */}
              <linearGradient id="partyRoofGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#334155" />
                <stop offset="18%" stopColor="#172033" />
                <stop offset="60%" stopColor="#0b1120" />
                <stop offset="100%" stopColor="#020617" />
              </linearGradient>

              {/* Champagne Gold / Starlight Chrome Trim */}
              <linearGradient id="partyTrimGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                {isStars ? (
                  <>
                    <stop offset="0%" stopColor="#94a3b8" />
                    <stop offset="28%" stopColor="#f8fafc" />
                    <stop offset="55%" stopColor="#c4b5fd" />
                    <stop offset="80%" stopColor="#7dd3fc" />
                    <stop offset="100%" stopColor="#64748b" />
                  </>
                ) : (
                  <>
                    <stop offset="0%" stopColor="#b45309" />
                    <stop offset="22%" stopColor="#fef08a" />
                    <stop offset="50%" stopColor="#fbbf24" />
                    <stop offset="78%" stopColor="#fde047" />
                    <stop offset="100%" stopColor="#92400e" />
                  </>
                )}
              </linearGradient>

              {/* Brushed Chrome Bumper Gradient */}
              <linearGradient id="coachChromeGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#f8fafc" />
                <stop offset="45%" stopColor="#cbd5e1" />
                <stop offset="70%" stopColor="#64748b" />
                <stop offset="100%" stopColor="#94a3b8" />
              </linearGradient>

              {/* Deep Tinted Panoramic Glass Gradient */}
              <linearGradient id="coachWindowGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#17233b" />
                <stop offset="32%" stopColor="#0b1222" />
                <stop offset="75%" stopColor="#040812" />
                <stop offset="100%" stopColor="#010308" />
              </linearGradient>

              {/* Specular Paint Sheen Overlay */}
              <linearGradient id="coachBodySheen" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="rgba(255,255,255,0)" />
                <stop offset="22%" stopColor="rgba(255,255,255,0.22)" />
                <stop offset="52%" stopColor="rgba(255,255,255,0.06)" />
                <stop offset="84%" stopColor="rgba(255,255,255,0.26)" />
                <stop offset="100%" stopColor="rgba(255,255,255,0)" />
              </linearGradient>

              {/* Subtle Underglow Accent */}
              <linearGradient id="coachUnderglow" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="transparent" />
                <stop offset="25%" stopColor={isStars ? 'rgba(167,139,250,0.45)' : 'rgba(239,68,68,0.4)'} />
                <stop offset="50%" stopColor={isStars ? 'rgba(56,189,248,0.5)' : 'rgba(251,191,36,0.38)'} />
                <stop offset="75%" stopColor={isStars ? 'rgba(167,139,250,0.45)' : 'rgba(239,68,68,0.4)'} />
                <stop offset="100%" stopColor="transparent" />
              </linearGradient>

              {/* Ground Shadow Filter */}
              <filter id="coachGroundBlur" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="5.5" />
              </filter>

              {/* Intense Brake Glow Filter */}
              <filter id="coachBrakeGlow" x="-80%" y="-80%" width="260%" height="260%">
                <feDropShadow dx="-2" dy="0" stdDeviation="4" floodColor="#ff1111" floodOpacity="1" />
                <feDropShadow dx="-6" dy="0" stdDeviation="9" floodColor="#ef4444" floodOpacity="0.9" />
              </filter>

              {/* Reverse Light White Flare Filter */}
              <filter id="coachReverseGlow" x="-80%" y="-80%" width="260%" height="260%">
                <feDropShadow dx="-2" dy="0" stdDeviation="3.5" floodColor="#ffffff" floodOpacity="1" />
                <feDropShadow dx="-5" dy="0" stdDeviation="7" floodColor="#e2e8f0" floodOpacity="0.85" />
              </filter>

              {/* Headlight Flare Filter */}
              <filter id="coachHeadlightGlow" x="-80%" y="-80%" width="260%" height="260%">
                <feDropShadow dx="2" dy="0" stdDeviation="3.5" floodColor={isStars ? '#e0e7ff' : '#fef08a'} floodOpacity="0.95" />
              </filter>
            </defs>

            {/* Ground Contact Shadow + Subtle Ambient Underglow */}
            <ellipse cx="275" cy="208" rx="246" ry="10.5" fill="rgba(0,0,0,0.88)" filter="url(#coachGroundBlur)" />
            <ellipse cx="275" cy="204" rx="185" ry="4" fill="url(#coachUnderglow)" filter="url(#coachGroundBlur)" />

            {/* Dual Chrome Exhaust Tailpipe */}
            <rect x="23" y="167" width="17" height="7.5" rx="3.5" fill="url(#coachChromeGrad)" stroke="#475569" strokeWidth="1" />
            <ellipse cx="23.5" cy="170.75" rx="2.2" ry="3.6" fill="#090d16" />

            {/* Deep Wheel Well Cavities (behind wheels) */}
            <path d="M 80 190 A 40 40 0 0 1 160 190 Z" fill="#03050a" />
            <path d="M 375 190 A 40 40 0 0 1 455 190 Z" fill="#03050a" />

            {/* --- FULL SCULPTED COACH BODY PROFILE --- */}
            <path
              d="M 40 58 C 40 31, 62 18, 96 18 L 436 18 C 474 18, 502 33, 511 66 L 520 116 C 524 134, 526 152, 524 168 C 523 181, 513 190, 498 190 L 453 190 A 38 38 0 0 0 377 190 L 158 190 A 38 38 0 0 0 82 190 L 52 190 C 43 190, 38 182, 38 171 Z"
              fill="url(#partyRedGrad)"
              stroke={isStars ? '#1e293b' : '#450a0a'}
              strokeWidth="1.8"
            />

            {/* Lower Dark Rocker Skirt Valance */}
            <path
              d="M 38 172 L 82 172 A 39 39 0 0 1 158 172 L 377 172 A 39 39 0 0 1 453 172 L 523 172 C 521 183, 512 190, 498 190 L 453 190 A 38 38 0 0 0 377 190 L 158 190 A 38 38 0 0 0 82 190 L 52 190 C 43 190, 38 182, 38 172 Z"
              fill="url(#coachSkirtGrad)"
              opacity="0.9"
            />

            {/* --- UPPER OBSIDIAN GLOSS CANOPY --- */}
            <path
              d="M 40 58 C 40 31, 62 18, 96 18 L 436 18 C 474 18, 502 33, 511 66 L 518 109 L 40 109 Z"
              fill="url(#partyRoofGrad)"
            />

            {/* Low-Profile Sculpted Roof HVAC Pods */}
            <path d="M 148 18 C 154 11, 165 11, 174 11 L 218 11 C 226 11, 232 13, 236 18 Z" fill="#0b1120" stroke="#334155" strokeWidth="1" />
            <path d="M 252 18 C 258 11, 268 11, 276 11 L 320 11 C 328 11, 334 13, 338 18 Z" fill="#0b1120" stroke="#334155" strokeWidth="1" />

            {/* Roof Specular Glass/Metal Ridge Highlight */}
            <path d="M 90 22.5 L 444 22.5" stroke="rgba(255,255,255,0.42)" strokeWidth="2.4" strokeLinecap="round" />

            {/* Roof Clearance & Hazard Blinker Bulbs */}
            <circle cx="72" cy="23" r="2.4" fill="#fbbf24" className="animate-bus-hazard" />
            <circle cx="464" cy="23" r="2.4" fill="#fbbf24" className="animate-bus-hazard" />

            {/* --- PANORAMIC WINDOW ROW --- */}
            {/* Side Window 1 (Rear passenger) */}
            <rect x="48" y="32" width="178" height="68" rx="9" fill="url(#coachWindowGrad)" stroke="#334155" strokeWidth="1.4" />
            {/* Subtle cabin seatback silhouette */}
            <path d="M 64 98 L 68 74 C 69 70, 77 70, 78 74 L 82 98 Z M 196 98 L 200 74 C 201 70, 209 70, 210 74 L 214 98 Z" fill="rgba(30,41,59,0.45)" />
            <polygon points="56,33 96,33 74,99 49,99" fill="rgba(255,255,255,0.06)" />

            {/* Side Window 2 (Front passenger) */}
            <rect x="234" y="32" width="178" height="68" rx="9" fill="url(#coachWindowGrad)" stroke="#334155" strokeWidth="1.4" />
            <path d="M 250 98 L 254 74 C 255 70, 263 70, 264 74 L 268 98 Z M 382 98 L 386 74 C 387 70, 395 70, 396 74 L 400 98 Z" fill="rgba(30,41,59,0.45)" />
            <polygon points="244,33 288,33 266,99 236,99" fill="rgba(255,255,255,0.06)" />

            {/* Front Panoramic Windshield (Driver Cockpit) */}
            <path
              d="M 420 32 L 476 32 C 493 32, 504 43, 509 65 L 514 100 L 420 100 Z"
              fill="url(#coachWindowGrad)"
              stroke="#334155"
              strokeWidth="1.4"
            />
            {/* LED Destination Matrix Strip inside top of windshield */}
            <rect x="424" y="36" width="60" height="12" rx="3" fill="#050811" stroke="rgba(255,255,255,0.14)" strokeWidth="0.8" />
            <text
              x="454"
              y="44.8"
              textAnchor="middle"
              fill={isStars ? '#fef08a' : '#fbbf24'}
              fontSize="7.4"
              fontWeight="900"
              fontFamily="monospace"
              letterSpacing="0.8"
            >
              {displayDest}
            </text>
            {/* Driver Steering Wheel Hint */}
            <ellipse cx="478" cy="86" rx="9" ry="4" transform="rotate(-24 478 86)" stroke="#475569" strokeWidth="2.2" fill="none" />
            {/* Crisp Windshield Reflection Streak */}
            <polygon points="434,49 462,49 450,98 426,98" fill="rgba(255,255,255,0.13)" />
            <polygon points="472,49 482,49 472,98 464,98" fill="rgba(255,255,255,0.06)" />

            {/* Sculpted Aerodynamic Front Side Mirror */}
            <path d="M 498 54 L 518 51 C 524 51, 526 54, 526 60 L 525 74 C 525 78, 522 80, 517 79 L 512 76 L 514 60 L 499 59 Z" fill="#0f172a" stroke="#475569" strokeWidth="1.2" />
            <line x1="517" y1="54" x2="522" y2="54" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" strokeLinecap="round" />

            {/* --- METALLIC BELTLINE TRIM & LIVERY --- */}
            <path d="M 39 111 L 519 111" stroke="rgba(0,0,0,0.55)" strokeWidth="5.5" />
            <path d="M 39 109.5 L 519 109.5" stroke="url(#partyTrimGrad)" strokeWidth="4.5" />
            <path d="M 39 107.8 L 519 107.8" stroke="rgba(255,255,255,0.82)" strokeWidth="1.1" />

            {/* Sculpted Paint Horizon Sheen & Aerodynamic Accent Sweeps */}
            <path d="M 40 119 L 520 119" stroke="url(#coachBodySheen)" strokeWidth="5" />
            <path d="M 40 124 L 521 124" stroke={isStars ? '#e2e8f0' : '#fde047'} strokeWidth="1.6" opacity="0.72" />
            <path d="M 150 144 Q 315 149 496 136" stroke={isStars ? 'rgba(196,181,253,0.45)' : 'rgba(255,255,255,0.24)'} strokeWidth="2" fill="none" strokeLinecap="round" />

            {/* Luggage Bay Panel Seams & Flush Chrome Handles */}
            <line x1="205" y1="132" x2="205" y2="171" stroke="rgba(0,0,0,0.34)" strokeWidth="1.2" />
            <line x1="286" y1="132" x2="286" y2="171" stroke="rgba(0,0,0,0.34)" strokeWidth="1.2" />
            <line x1="352" y1="132" x2="352" y2="171" stroke="rgba(0,0,0,0.34)" strokeWidth="1.2" />
            <rect x="236" y="160" width="16" height="3" rx="1.5" fill="rgba(255,255,255,0.42)" />
            <rect x="311" y="160" width="16" height="3" rx="1.5" fill="rgba(255,255,255,0.42)" />

            {/* Side Amber LED Clearance Markers along Rocker Skirt */}
            <rect x="180" y="177" width="8" height="2.8" rx="1.4" fill="#fbbf24" className="animate-bus-hazard" />
            <rect x="270" y="177" width="8" height="2.8" rx="1.4" fill="#fbbf24" className="animate-bus-hazard" />
            <rect x="352" y="177" width="8" height="2.8" rx="1.4" fill="#fbbf24" className="animate-bus-hazard" />

            {/* Front Aerodynamic Chrome/Obsidian Bumper & Air Intake */}
            <path
              d="M 484 156 L 524 155 C 527 155, 528 159, 526 164 L 520 172 L 478 172 Z"
              fill="url(#coachChromeGrad)"
              stroke="#475569"
              strokeWidth="1.2"
            />
            <rect x="492" y="161" width="24" height="5" rx="2" fill="#0f172a" />

            {/* Swept-Back Dual Xenon Projector Headlight + LED DRL */}
            <path
              d="M 500 123 C 503 119, 514 118, 521 120 L 523 142 C 516 144, 504 143, 501 139 Z"
              fill="#0b1120"
              stroke="#94a3b8"
              strokeWidth="1.2"
            />
            <path
              d="M 503 123.5 L 519 122"
              stroke={isStars ? '#e0e7ff' : '#fef08a'}
              strokeWidth="2.2"
              strokeLinecap="round"
              filter="url(#coachHeadlightGlow)"
            />
            <circle cx="513" cy="131.5" r="4.2" fill="#ffffff" stroke={isStars ? '#a78bfa' : '#facc15'} strokeWidth="1.4" filter="url(#coachHeadlightGlow)" />
            <circle cx="505" cy="133" r="2.6" fill={isStars ? '#e0e7ff' : '#fef9c3'} />

            {/* Rear Continuous Vertical LED Tail-Blade */}
            <rect
              x="37"
              y="116"
              width="7"
              height="36"
              rx="2.5"
              fill="#450a0a"
              stroke="#1e293b"
              strokeWidth="1"
              filter={isBraking ? 'url(#coachBrakeGlow)' : undefined}
            />
            <rect x="38.5" y="118.5" width="4" height="11" rx="1.5" fill={isBraking ? '#ff1f1f' : '#ef4444'} />
            <rect
              x="38.5"
              y="131.5"
              width="4"
              height="7"
              rx="1.2"
              fill={isReversing ? '#ffffff' : '#fbbf24'}
              filter={isReversing ? 'url(#coachReverseGlow)' : undefined}
            />
            <rect x="38.5" y="140.5" width="4" height="9" rx="1.5" fill={isBraking ? '#ff1f1f' : '#dc2626'} />

            {/* Sculpted Wheel Arch Flares */}
            <path d="M 80 190 A 40 40 0 0 1 160 190" stroke={isStars ? '#1e293b' : '#450a0a'} strokeWidth="4.5" fill="none" />
            <path d="M 82 190 A 38 38 0 0 1 158 190" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" fill="none" />
            <path d="M 375 190 A 40 40 0 0 1 455 190" stroke={isStars ? '#1e293b' : '#450a0a'} strokeWidth="4.5" fill="none" />
            <path d="M 377 190 A 38 38 0 0 1 453 190" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" fill="none" />
          </svg>

          {/* --- INTEGRATED VIP PASSENGER INSIDE WINDOW --- */}
          {!isDuo ? (
            /* Single Passenger - dead-centered inside Front Window (x=234..412 => 43.3%..76.3%) */
            <div className="absolute top-[14.8%] left-[43.4%] w-[32.9%] h-[30.9%] rounded-lg overflow-hidden flex items-center justify-center z-30 pointer-events-none">
              {showPassenger && passengers[0] && (
                <div
                  className="absolute inset-0 z-10 opacity-75 transition-opacity duration-300"
                  style={{
                    background: isStars
                      ? 'radial-gradient(circle at 50% 42%, rgba(226,232,240,0.45) 0%, rgba(167,139,250,0.24) 52%, rgba(4,6,12,0.92) 100%)'
                      : 'radial-gradient(circle at 50% 42%, rgba(251,191,36,0.34) 0%, rgba(239,68,68,0.24) 52%, rgba(2,6,23,0.88) 100%)',
                  }}
                />
              )}
              <div
                className="absolute inset-0 z-30"
                style={{
                  background: 'linear-gradient(125deg, transparent 34%, rgba(255,255,255,0.18) 45%, transparent 57%)',
                }}
              />

              {showPassenger && passengers[0] && (
                <div className={`relative z-20 flex items-center justify-center ${windowPassengerAnimClass}`}>
                  <PlayerAvatar
                    player={passengers[0]}
                    size="custom"
                    theme={theme}
                    className="w-10 h-10 sm:w-12 sm:h-12 text-xl sm:text-2xl shadow-md"
                  />
                </div>
              )}
            </div>
          ) : (
            /* Dual Windows (Window 1: 8.9%..41.85%, Window 2: 43.3%..76.3% => spans 8.9% with w=67.4%) */
            <div className="absolute top-[14.8%] left-[8.9%] w-[67.4%] h-[30.9%] flex items-center gap-[2.2%] z-30 pointer-events-none">
              {showPassenger && [...passengers.slice(0, 2)].reverse().map((p, idx) => (
                <div
                  key={p.id || idx}
                  className="flex-1 h-full rounded-lg overflow-hidden flex items-center justify-center relative"
                >
                  <div
                    className="absolute inset-0 z-10 opacity-75 transition-opacity duration-300"
                    style={{
                      background: isStars
                        ? 'radial-gradient(circle at 50% 42%, rgba(226,232,240,0.45) 0%, rgba(167,139,250,0.24) 52%, rgba(4,6,12,0.92) 100%)'
                        : 'radial-gradient(circle at 50% 42%, rgba(251,191,36,0.34) 0%, rgba(239,68,68,0.24) 52%, rgba(2,6,23,0.88) 100%)',
                    }}
                  />
                  <div
                    className="absolute inset-0 z-30"
                    style={{
                      background: 'linear-gradient(125deg, transparent 32%, rgba(255,255,255,0.16) 45%, transparent 58%)',
                    }}
                  />
                  <div className={`relative z-20 flex items-center justify-center ${windowPassengerAnimClass}`}>
                    <PlayerAvatar
                      player={p}
                      size="custom"
                      theme={theme}
                      className="w-10 h-10 sm:w-12 sm:h-12 text-xl sm:text-2xl shadow-md"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* --- CONCAVE SPORT ALLOY WHEELS --- */}
          {/* Rear Wheel */}
          <div className="absolute -bottom-[2%] left-[22.22%] -translate-x-1/2 w-14 h-14 sm:w-16 sm:h-16 z-40">
            <BusWheel wheelAnimClass={wheelAnimClass} isBraking={isBraking} isStars={isStars} />
          </div>

          {/* Front Wheel */}
          <div className="absolute -bottom-[2%] left-[76.85%] -translate-x-1/2 w-14 h-14 sm:w-16 sm:h-16 z-40">
            <BusWheel wheelAnimClass={wheelAnimClass} isBraking={isBraking} isStars={isStars} />
          </div>

          {/* Dynamic Tire Skid Smoke Clouds */}
          {isBraking && (
            <div className="absolute inset-0 pointer-events-none z-50 overflow-visible">
              <div className="absolute -bottom-1 left-[12%] w-16 h-10 flex items-end">
                <div className="animate-bus-tire-smoke absolute bottom-0 left-0 w-7 h-7 rounded-full bg-slate-200/70 blur-[3px]" />
                <div className="animate-bus-tire-smoke absolute bottom-1 left-2 w-8 h-8 rounded-full bg-slate-300/55 blur-[4px]" style={{ animationDelay: '0.12s' }} />
                <div className="animate-bus-tire-smoke absolute bottom-2 left-5 w-6 h-6 rounded-full bg-slate-400/40 blur-[2px]" style={{ animationDelay: '0.2s' }} />
              </div>
              <div className="absolute -bottom-1 left-[67%] w-16 h-10 flex items-end">
                <div className="animate-bus-tire-smoke absolute bottom-0 left-0 w-7 h-7 rounded-full bg-slate-200/70 blur-[3px]" />
                <div className="animate-bus-tire-smoke absolute bottom-1 left-2 w-8 h-8 rounded-full bg-slate-300/55 blur-[4px]" style={{ animationDelay: '0.14s' }} />
                <div className="animate-bus-tire-smoke absolute bottom-2 left-5 w-6 h-6 rounded-full bg-slate-400/40 blur-[2px]" style={{ animationDelay: '0.22s' }} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
