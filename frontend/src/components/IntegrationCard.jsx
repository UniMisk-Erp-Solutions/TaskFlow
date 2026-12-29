import React, { useEffect, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * The frame every integration (Google Calendar, GitHub, AI apps) shares: an icon, a name, an optional badge such as
 * "Connected", one line about it, and the details below.
 *
 * With `collapsible` (the Settings page), the header is a button with a dropdown arrow and the details stay folded away
 * until it is opened. The details stay mounted while folded, so nothing reloads when they open. `attention` opens the
 * card by itself, for a message the person has to see (say, the result of coming back from GitHub).
 */
export default function IntegrationCard({
  icon, iconStyle, title, badge, description, collapsible = false, defaultOpen = false, attention = false, testId, children,
}) {
  const [open, setOpen] = useState(defaultOpen);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const bodyId = `${baseId}-body`;

  useEffect(() => { if (attention) setOpen(true); }, [attention]);

  const showBody = !collapsible || open;
  // A button can only hold inline content, so the folding header uses spans where the plain one uses blocks.
  const Box = collapsible ? 'span' : 'div';
  const Title = collapsible ? 'span' : 'h3';
  const inner = (
    <>
      <Box className="tf-int-icon" style={iconStyle}>{icon}</Box>
      <Box className="tf-int-text">
        <Box className="tf-int-title-row">
          <Title className="tf-int-title" id={titleId}>{title}</Title>
          {badge}
        </Box>
        {description && <Box className="tf-int-desc">{description}</Box>}
      </Box>
      {collapsible && (
        <span className="tf-int-chevron" aria-hidden="true"><ChevronDown size={16} strokeWidth={2.2} /></span>
      )}
    </>
  );

  return (
    <section className={`tf-int-card${collapsible ? ' is-collapsible' : ''}${showBody ? ' is-open' : ''}`} aria-labelledby={titleId} data-testid={testId}>
      {collapsible ? (
        <h3 className="tf-int-heading">
          <button type="button" className="tf-int-head" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)}>
            {inner}
          </button>
        </h3>
      ) : (
        <div className="tf-int-head">{inner}</div>
      )}
      <div id={bodyId} className="tf-int-body" hidden={!showBody}>{children}</div>
    </section>
  );
}
