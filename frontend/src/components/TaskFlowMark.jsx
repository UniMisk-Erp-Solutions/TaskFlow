import React from 'react';

/**
 * The TaskFlow "Tf" logo as an icon: it takes the text colour around it (like the lucide icons), so it works on light,
 * dark and coloured buttons. Used for the AI assistant everywhere, in place of a sparkle icon (TaskFlow never uses sparkles).
 */
export default function TaskFlowMark({ size = 20, className = '', title }) {
  return (
    <span
      className={`tf-mark ${className}`.trim()}
      style={{ width: size, height: size }}
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : 'true'}
    />
  );
}
