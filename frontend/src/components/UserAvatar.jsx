import React, { useState } from 'react';
import StickFigure, { designFor } from './StickFigure';

/** A person's photo, or their own stick figure (head and shoulders, on white) when they have none or it fails to load. */
export default function UserAvatar({ profile, size = 36, className = '', style }) {
  const [broken, setBroken] = useState('');
  const url = profile?.avatar_url;
  const showPhoto = url && broken !== url;
  const box = {
    width: size,
    height: size,
    flexShrink: 0,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    overflow: 'hidden',
    background: showPhoto ? 'var(--tf-pearl)' : '#ffffff',
    border: '1px solid var(--tf-border)',
    color: 'var(--tf-text)',
    fontSize: Math.round(size * 0.38),
    fontWeight: 600,
    boxSizing: 'border-box',
    ...style,
  };
  return (
    <span className={`tf-avatar${showPhoto ? '' : ' is-figure'} ${className}`.trim()} style={box} aria-hidden="true">
      {showPhoto ? (
        <img src={url} alt="" onError={() => setBroken(url)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
        <StickFigure design={designFor(profile)} className="tf-avatar-figure" />
      )}
    </span>
  );
}
