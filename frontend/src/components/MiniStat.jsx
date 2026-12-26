import React from 'react';
import { ArrowUpRight } from 'lucide-react';

// The bento stat tiles at the top of a dashboard. `tone` only changes the look in the light theme (pastel tiles, one black
// tile); the dark theme keeps neutral panels. A tile with onClick is a button that opens the matching page.
export default function MiniStat({ label, value, icon: Icon, tone = 'white', onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={`tf-stat-mini tone-${tone}${onClick ? ' is-link' : ''}`} onClick={onClick}>
      <div className="tf-stat-mini-top">
        {Icon && <span className="tf-stat-mini-icon"><Icon size={16} strokeWidth={2} aria-hidden="true" /></span>}
        {onClick && <ArrowUpRight className="tf-stat-mini-arrow" size={15} strokeWidth={2} aria-hidden="true" />}
      </div>
      <div className="tf-stat-mini-label">{label}</div>
      <div className="tf-stat-mini-value">{value ?? 0}</div>
    </Tag>
  );
}
