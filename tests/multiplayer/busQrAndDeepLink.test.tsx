import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import {
  PUBLIC_APP_BASE_URL,
  buildAndroidAppIntentUrl,
  buildInviteUrl,
  parseJoinPayload,
} from '../../src/multiplayer/types';
import { BusQrCode } from '../../components/multiplayer/BusQrCode';

describe('invite URLs, deep linking, and BusQrCode', () => {
  it('builds universal public HTTPS invite URLs on native and localhost, keeping LAN IPs in dev', () => {
    expect(buildInviteUrl('k7mp', 'ABCD1234', { isNative: true })).toBe(
      `${PUBLIC_APP_BASE_URL}?join=K7MP&s=ABCD1234`
    );
    expect(
      buildInviteUrl('k7mp', 'ABCD1234', {
        isNative: false,
        currentHref: 'http://localhost:3000/',
      })
    ).toBe(`${PUBLIC_APP_BASE_URL}?join=K7MP&s=ABCD1234`);
    expect(
      buildInviteUrl('k7mp', 'ABCD1234', {
        isNative: false,
        currentHref: 'https://localhost/',
      })
    ).toBe(`${PUBLIC_APP_BASE_URL}?join=K7MP&s=ABCD1234`);
    expect(
      buildInviteUrl('ab12', 'SEC99', {
        isNative: false,
        currentHref: 'http://192.168.1.11:3000/',
      })
    ).toBe('http://192.168.1.11:3000/?join=AB12&s=SEC99');
  });

  it('builds valid Android intent URL with fallback and parses custom schemes', () => {
    const intentUrl = buildAndroidAppIntentUrl('k7mp', 'ABCD1234');
    expect(intentUrl).toContain('intent://join?join=K7MP&s=ABCD1234#Intent;');
    expect(intentUrl).toContain('scheme=bussen;');
    expect(intentUrl).toContain('package=com.bussen.app;');
    expect(intentUrl).toContain(
      `S.browser_fallback_url=${encodeURIComponent(`${PUBLIC_APP_BASE_URL}?join=K7MP&s=ABCD1234`)};end`
    );

    expect(parseJoinPayload(`${PUBLIC_APP_BASE_URL}?join=K7MP&s=ABCD1234`)).toEqual({
      code: 'K7MP',
      secret: 'ABCD1234',
    });
    expect(parseJoinPayload('bussen://join?join=K7MP&s=ABCD1234')).toEqual({
      code: 'K7MP',
      secret: 'ABCD1234',
    });
    expect(parseJoinPayload('bussen://join/K7MP')).toEqual({ code: 'K7MP' });
    expect(parseJoinPayload('bussen://K7MP')).toEqual({ code: 'K7MP' });
    expect(parseJoinPayload('com.bussen.app://join?join=K7MP')).toEqual({
      code: 'K7MP',
      secret: undefined,
    });
  });

  it('renders BusQrCode SVG with centered Bussen app icon', () => {
    const { container } = render(
      <BusQrCode value={`${PUBLIC_APP_BASE_URL}?join=K7MP&s=ABCD1234`} />
    );
    expect(container.querySelector('[data-bus-qr-code="true"]')).not.toBeNull();
    const img = container.querySelector('[data-bus-qr-emblem="true"] img') as HTMLImageElement | null;
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')?.endsWith('bussenicon.png')).toBe(true);
    expect(img?.getAttribute('alt')).toBe('Bussen');
  });

  it('configures Android native App Links, custom scheme, DeepLinkPlugin, and ProGuard rules', () => {
    const manifest = fs.readFileSync(
      path.resolve(__dirname, '../../android/app/src/main/AndroidManifest.xml'),
      'utf-8'
    );
    expect(manifest).toContain('android:autoVerify="true"');
    expect(manifest).toContain('android:host="thijsvndmeer.github.io"');
    expect(manifest).toContain('android:pathPrefix="/bussenapp"');
    expect(manifest).toContain('android:scheme="bussen"');
    expect(manifest).toContain('android:scheme="@string/custom_url_scheme"');

    const mainActivity = fs.readFileSync(
      path.resolve(__dirname, '../../android/app/src/main/java/com/bussen/app/MainActivity.java'),
      'utf-8'
    );
    expect(mainActivity).toContain('registerPlugin(DeepLinkPlugin.class);');
    expect(mainActivity).toContain('DeepLinkPlugin.handleIncomingIntent(getIntent());');
    expect(mainActivity).toContain('protected void onNewIntent(Intent intent)');

    const plugin = fs.readFileSync(
      path.resolve(__dirname, '../../android/app/src/main/java/com/bussen/app/DeepLinkPlugin.java'),
      'utf-8'
    );
    expect(plugin).toContain('intent.setData(null);');
    expect(plugin).toContain('consumePendingUrl');

    const proguard = fs.readFileSync(
      path.resolve(__dirname, '../../android/app/proguard-rules.pro'),
      'utf-8'
    );
    expect(proguard).toContain('com.bussen.app.DeepLinkPlugin');
  });
});
