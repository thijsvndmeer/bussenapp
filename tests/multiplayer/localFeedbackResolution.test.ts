import { describe, it, expect } from 'vitest';
import { resolvePlayingPlayerPhrasePool } from '../../src/multiplayer/feedback';
import { translateForLang } from '../../i18n';
import { RoomParticipant } from '../../src/multiplayer/types';
import { Player } from '../../types';

const DEFAULT_PHRASES = {
  nl: { success: ['Vo!', 'Hoppa!'], failure: ['Zuur!', 'Dom dom dom!'] },
  en: { success: ['Nice!', 'Boom!'], failure: ['Bad luck!', 'Ouch!'] },
};

const makeParticipant = (overrides: Partial<RoomParticipant> & { clientId: string; playerId: string; name: string }): RoomParticipant => ({
  isHost: false,
  isGuest: false,
  connected: true,
  joinedAt: 1,
  lastSeenAt: 1,
  ...overrides,
});

const makePlayer = (id: string, name: string, isGuest = false): Player => ({
  id,
  name,
  hand: [],
  drinksTaken: 0,
  drinksDistributed: 0,
  adtjes: 0,
  isDealer: false,
  isGuest,
});

describe('resolvePlayingPlayerPhrasePool & translateForLang', () => {
  const host = makeParticipant({
    clientId: 'c_host',
    playerId: 'mp_c_host',
    name: 'Thijs',
    isHost: true,
    language: 'nl',
    customPhrases: { success: ['Host goed!'], failure: ['Host fout!'] },
  });
  const bob = makeParticipant({
    clientId: 'c_bob',
    playerId: 'mp_c_bob',
    name: 'Bob',
    language: 'en',
    customPhrases: { success: ['Bob nailed it!'], failure: ['Bob drinks!'] },
  });
  const eve = makeParticipant({
    clientId: 'c_eve',
    playerId: 'mp_c_eve',
    name: 'Eve',
    language: 'en',
  });
  const guest = makeParticipant({
    clientId: 'c_host',
    playerId: 'guest_1',
    name: 'Guest',
    isGuest: true,
  });

  const participants = [host, bob, eve, guest];

  it('uses the remote playing player custom phrases and language instead of the host messages', () => {
    const resOk = resolvePlayingPlayerPhrasePool(
      makePlayer('mp_c_bob', 'Bob'),
      participants,
      'c_host',
      'nl',
      { nl: { success: ['Host goed!'], failure: ['Host fout!'] } },
      DEFAULT_PHRASES,
      'success'
    );
    expect(resOk).toEqual({ lang: 'en', pool: ['Bob nailed it!'] });

    const resFail = resolvePlayingPlayerPhrasePool(
      makePlayer('mp_c_bob', 'Bob'),
      participants,
      'c_host',
      'nl',
      { nl: { success: ['Host goed!'], failure: ['Host fout!'] } },
      DEFAULT_PHRASES,
      'failure'
    );
    expect(resFail).toEqual({ lang: 'en', pool: ['Bob drinks!'] });
  });

  it('uses the remote playing player language defaults when they have no custom phrases', () => {
    const res = resolvePlayingPlayerPhrasePool(
      makePlayer('mp_c_eve', 'Eve'),
      participants,
      'c_host',
      'nl',
      { nl: { success: ['Host goed!'], failure: ['Host fout!'] } },
      DEFAULT_PHRASES,
      'success'
    );
    expect(res).toEqual({ lang: 'en', pool: ['Nice!', 'Boom!'] });
  });

  it('falls back to the host phrases and language when a local guest is playing', () => {
    const res = resolvePlayingPlayerPhrasePool(
      makePlayer('guest_1', 'Guest', true),
      participants,
      'c_host',
      'en',
      {},
      DEFAULT_PHRASES,
      'failure'
    );
    expect(res).toEqual({ lang: 'nl', pool: ['Host fout!'] });
  });

  it('falls back to local configured phrases when no participants are present', () => {
    const res = resolvePlayingPlayerPhrasePool(
      makePlayer('p1', 'Local'),
      [],
      null,
      'en',
      { en: { success: ['Custom local!'] } },
      DEFAULT_PHRASES,
      'success'
    );
    expect(res).toEqual({ lang: 'en', pool: ['Custom local!'] });
  });

  it('translates subtitles accurately for nl and en', () => {
    expect(translateForLang('Correct!', 'nl')).toBe('Goed geraden!');
    expect(translateForLang('Correct!', 'en')).toBe('Correct!');
    expect(translateForLang('Drink zelf', 'nl')).toBe('Drink zelf');
    expect(translateForLang('Drink zelf', 'en')).toBe('Drink');
    expect(translateForLang('Opnieuw!', 'nl')).toBe('Opnieuw!');
    expect(translateForLang('Opnieuw!', 'en')).toBe('Again!');
  });
});
