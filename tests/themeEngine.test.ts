import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Theme Engine CSS', () => {
  const cssPath = path.resolve(__dirname, '../styles/index.css');
  const cssContent = fs.readFileSync(cssPath, 'utf-8');

  it('contains complete dark luxury tokens for .theme-stars', () => {
    expect(cssContent).toContain('.theme-stars');
    expect(cssContent).toMatch(/--theme-bg-base:\s*#010005/);
    expect(cssContent).toMatch(/--theme-card-bg:\s*rgba\(8,\s*11,\s*20,\s*0\.82\)/);
    expect(cssContent).toMatch(/--theme-accent:\s*#a78bfa/);
    expect(cssContent).toMatch(/--theme-accent-gradient:\s*linear-gradient\(135deg,\s*#e0e7ff/);
    expect(cssContent).toMatch(/--theme-accent-glow:\s*rgba\(167,\s*139,\s*250,\s*0\.35\)/);
  });

  it('uses purple/light-white gradient for .theme-stars slider fill', () => {
    expect(cssContent).toContain('.theme-stars .slider-active-fill');
    expect(cssContent).toMatch(/\.theme-stars \.slider-active-fill\s*\{\s*background:\s*var\(--theme-accent-gradient/);
  });

  it('preserves pill shape for rounded-full buttons under .theme-stars', () => {
    expect(cssContent).toContain('.theme-stars button.rounded-full');
    expect(cssContent).toMatch(/\.theme-stars button\.rounded-full[\s\S]*?border-radius:\s*9999px/);
  });

  it('suppresses bg-animated-gradient under .theme-stars to prevent red/blue bleed', () => {
    expect(cssContent).toContain('.theme-stars .bg-animated-gradient');
  });

  it('includes .theme-stars in panel and card background overrides', () => {
    expect(cssContent).toContain('.theme-stars .glass-panel');
    expect(cssContent).toContain('.theme-stars .bg-slate-900');
  });

  it('includes .theme-stars in font family and action button styling', () => {
    expect(cssContent).toContain('.theme-stars *');
    expect(cssContent).toMatch(/\.theme-stars\s+button/);
  });

  it('contains light heineken red accent and beer color tertiary for .theme-beer', () => {
    expect(cssContent).toContain('.theme-beer {');
    expect(cssContent).toMatch(/--theme-accent:\s*#ff3333/);
    expect(cssContent).toMatch(/--theme-tertiary:\s*#f59e0b/);
    expect(cssContent).toMatch(/--theme-accent-tertiary:\s*#f59e0b/);
    expect(cssContent).toMatch(/--theme-btn-sec-bg:\s*#ff3333/);
  });

  it('registers animatable accent and CalmBackground custom properties in .theme-transition', () => {
    expect(cssContent).toContain('@property --theme-accent');
    expect(cssContent).toContain('@property --theme-btn-text');
    expect(cssContent).toContain('@property --theme-card-border-color');
    expect(cssContent).toContain('@property --calm-bg-blob-1');
    expect(cssContent).toContain('@property --calm-bg-blob-2');
    expect(cssContent).toMatch(/\.theme-transition\s*\{[\s\S]*?--theme-accent[\s\S]*?--theme-accent-glow/);
  });

  it('defines fully opaque per-theme backgrounds for .opaque-modal-overlay', () => {
    const match = cssContent.match(/\.opaque-modal-overlay\s*\{[\s\S]*?(?=\n\/\*|\n$)/);
    expect(match).toBeTruthy();
    expect(cssContent).toMatch(/\.opaque-modal-overlay\s*\{[\s\S]*?background:\s*#0f172a\s*!important/);
    expect(cssContent).toMatch(/\.theme-metro\s+\.opaque-modal-overlay\s*\{[\s\S]*?background:\s*#161616\s*!important/);
    expect(cssContent).toMatch(/\.theme-calm\s+\.opaque-modal-overlay\s*\{[\s\S]*?background:\s*#13182e\s*!important/);
    expect(cssContent).toMatch(/\.theme-beer\s+\.opaque-modal-overlay\s*\{[\s\S]*?background:\s*#022b12\s*!important/);
    expect(cssContent).toMatch(/\.theme-stars\s+\.opaque-modal-overlay\s*\{[\s\S]*?background:\s*#080b14\s*!important/);
    const overlayStart = cssContent.indexOf('.opaque-modal-overlay {');
    const overlayEnd = cssContent.indexOf('\n@keyframes rise-bubbles', overlayStart);
    const overlayBlock = cssContent.slice(overlayStart, overlayEnd);
    expect(overlayBlock).not.toContain('rgba(');
  });
});
