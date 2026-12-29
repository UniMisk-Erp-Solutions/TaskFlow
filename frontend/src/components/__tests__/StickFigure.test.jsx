import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import StickFigure, { STICK_FIGURE_COUNT, designFor, stickFigureDesign, stickFigureParts } from '../StickFigure';

describe('StickFigure', () => {
  it('gives the same person the same figure every time', () => {
    expect(stickFigureParts('user-123')).toEqual(stickFigureParts('user-123'));
  });

  it('varies the figure across a team', () => {
    const looks = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(stickFigureParts(`user-${i}`))));
    expect(looks.size).toBeGreaterThanOrEqual(8);
  });

  it('is decorative unless given a title', () => {
    const { container, rerender } = render(<StickFigure seed="a" />);
    expect(container.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    rerender(<StickFigure seed="a" title="Sara Khan" />);
    expect(container.querySelector('svg').getAttribute('aria-label')).toBe('Sara Khan');
  });

  it('has a library of 100 different upper-body designs', () => {
    expect(STICK_FIGURE_COUNT).toBe(100);
    const drawings = new Set(Array.from({ length: 100 }, (_, d) => {
      const { container } = render(<StickFigure design={d} />);
      const svg = container.querySelector('svg');
      expect(svg.getAttribute('data-design')).toBe(String(d));
      return svg.innerHTML;
    }));
    expect(drawings.size).toBe(100);
  });

  it('draws the design stored on the profile, and falls back to the one from the id', () => {
    expect(designFor({ id: 'u1', stick_figure: 42 })).toBe(42);
    expect(designFor({ id: 'u1' })).toBe(stickFigureDesign('u1'));
    expect(designFor({ id: 'u1', stick_figure: 140 })).toBe(stickFigureDesign('u1')); // out of range: ignored
  });

  it('derives the design from an id exactly as the database does (FNV-1a, 32 bits, modulo 100)', () => {
    const sql = (seed) => { // public.stick_figure_hash(), written with BigInt the way the SQL does it
      let h = 2166136261n;
      for (const ch of seed) h = ((h ^ BigInt(ch.charCodeAt(0))) * 16777619n) % 4294967296n;
      return Number(h % 100n);
    };
    ['6f9619ff-8b86-d011-b42d-00c04fc964ff', 'a3b8c2d1-0000-4000-8000-123456789abc', 'user-123'].forEach((id) => {
      expect(stickFigureDesign(id)).toBe(sql(id));
    });
  });
});
