import React, { useState } from 'react';

/** A person's photo, or their first initial when they have none (or it fails to load). */
export default function UserAvatar({ profile, size = 36, className = '', style }) {
  const [broken, setBroken] = useState('');
  const url = profile?.avatar_url;
  const letter = (profile?.full_name || profile?.email || '?').trim().charAt(0).toUpperCase();
  const box = {
    width: size,
    height: size,
    flexShrink: 0,
    borderRadius: '50%',
    display: 'grid',
    placeItems: 'center',
    overflow: 'hidden',
    background: 'var(--tf-pearl)',
    border: '1px solid var(--tf-border)',
    color: 'var(--tf-text)',
    fontSize: Math.round(size * 0.38),
    fontWeight: 600,
    boxSizing: 'border-box',
    ...style,
  };
  return (
    <span className={`tf-avatar ${className}`.trim()} style={box} aria-hidden="true">
      {url && broken !== url ? (
        <img src={url} alt="" onError={() => setBroken(url)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      ) : (
        letter
      )}
    </span>
  );
}
