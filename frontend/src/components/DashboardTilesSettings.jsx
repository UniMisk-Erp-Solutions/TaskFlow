import React, { useState } from 'react';
import { Check, Monitor, RotateCcw, Smartphone } from 'lucide-react';
import { DASHBOARD_TILES, useDashboardLayout } from '../dashboardTiles';

// Settings → "Dashboard at a glance": pick which boxes sit at the top of the dashboard. One switch decides whether
// phone and desktop share the same boxes or are set separately.
export default function DashboardTilesSettings({ board }) {
  const tiles = DASHBOARD_TILES[board];
  const { layout, setLayout, isPhone } = useDashboardLayout(board);
  const [device, setDevice] = useState(isPhone ? 'phone' : 'desktop');
  if (!tiles) return null;

  const editing = layout.split ? device : 'desktop';
  const hidden = layout[editing];
  const shown = tiles.length - tiles.filter((t) => hidden.includes(t.id)).length;
  const isDefault = layout.desktop.length === 0 && (!layout.split || layout.phone.length === 0);

  const toggleTile = (id) => {
    const nextHidden = hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id];
    setLayout({ ...layout, [editing]: nextHidden });
  };
  const toggleSplit = () => {
    // Turning it on starts the phone from the current boxes; turning it off goes back to one set everywhere.
    if (layout.split) setLayout({ ...layout, split: false, phone: [] });
    else {
      setLayout({ ...layout, split: true, phone: [...layout.desktop] });
      setDevice(isPhone ? 'phone' : 'desktop');
    }
  };
  const deviceLabel = editing === 'phone' ? 'on phones' : layout.split ? 'on desktop' : 'on every screen';

  return (
    <section className="tf-glance-settings" aria-labelledby="tf-glance-title">
      <h2 id="tf-glance-title" className="tf-settings-title">Dashboard at a glance</h2>
      <p className="tf-settings-sub">Choose the boxes at the top of your dashboard. Tap a box to show or hide it.</p>

      <div className="tf-glance-split">
        <div>
          <div className="tf-glance-split-label" id="tf-glance-split-label">Different boxes on phone</div>
          <div className="tf-glance-split-hint">
            {layout.split ? 'Phone and desktop each keep their own boxes.' : 'Off: the same boxes on phone and desktop.'}
          </div>
        </div>
        <button type="button" role="switch" aria-checked={layout.split} aria-labelledby="tf-glance-split-label" className="tf-switch" onClick={toggleSplit}>
          <span className="tf-switch-knob" />
        </button>
      </div>

      {layout.split && (
        <div className="timer-segmented tf-glance-device" role="group" aria-label="Which screen you are setting up">
          {[{ key: 'desktop', label: 'Desktop', Icon: Monitor }, { key: 'phone', label: 'Phone', Icon: Smartphone }].map(({ key, label, Icon }) => (
            <button type="button" key={key} className={device === key ? 'is-active' : ''} aria-pressed={device === key} onClick={() => setDevice(key)}>
              <Icon size={14} strokeWidth={2} aria-hidden="true" /> {label}
              {(key === 'phone') === isPhone && <span className="tf-glance-here">this device</span>}
            </button>
          ))}
        </div>
      )}

      <ul className="tf-glance-grid" aria-label={`Boxes shown ${deviceLabel}`}>
        {tiles.map(({ id, label, icon: Icon, tone }) => {
          const on = !hidden.includes(id);
          return (
            <li key={id}>
              <button type="button" role="switch" aria-checked={on} className={`tf-glance-pick tone-${tone}${on ? ' is-on' : ''}`} onClick={() => toggleTile(id)}>
                <span className="tf-glance-pick-icon"><Icon size={15} strokeWidth={2} aria-hidden="true" /></span>
                <span className="tf-glance-pick-label">{label}</span>
                <span className="tf-glance-pick-check" aria-hidden="true">{on && <Check size={13} strokeWidth={3} />}</span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="tf-glance-foot">
        <span>
          {shown === 0 ? `No boxes ${deviceLabel}: the row is hidden there.` : `Showing ${shown} of ${tiles.length} ${deviceLabel}.`}
        </span>
        {!isDefault && (
          <button type="button" className="tf-glance-reset" onClick={() => setLayout({ split: false, desktop: [], phone: [] })}>
            <RotateCcw size={13} strokeWidth={2} aria-hidden="true" /> Show all everywhere
          </button>
        )}
      </div>
    </section>
  );
}
