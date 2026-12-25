import React, { useEffect, useRef, useState } from 'react';
import { uiZoom } from '../uiZoom';
import { ZoomIn, ZoomOut } from 'lucide-react';

const VIEW = 280; // the crop window, in CSS px
const OUT = 320; // the saved image, in px
const MAX_ZOOM = 4;

/**
 * Lets the user choose which part of a picture becomes their photo: drag to move it, zoom with the slider or the
 * mouse wheel. The round window shows exactly what will be kept. Calls onDone with a square JPEG data URL.
 */
export default function AvatarCropper({ file, onCancel, onDone, busy = false }) {
  const [src, setSrc] = useState('');
  const [natural, setNatural] = useState(null); // { w, h }
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 }); // image top-left, relative to the window
  const [error, setError] = useState('');
  const imgRef = useRef(null);
  const dragRef = useRef(null);

  useEffect(() => {
    if (!file) return undefined;
    const url = URL.createObjectURL(file);
    setSrc(url);
    setNatural(null);
    setZoom(1);
    setError('');
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const base = natural ? VIEW / Math.min(natural.w, natural.h) : 1;
  const scale = base * zoom;
  const dw = natural ? natural.w * scale : VIEW;
  const dh = natural ? natural.h * scale : VIEW;

  function clamp(pos, w = dw, h = dh) {
    return { x: Math.min(0, Math.max(VIEW - w, pos.x)), y: Math.min(0, Math.max(VIEW - h, pos.y)) };
  }

  function onLoad(e) {
    const w = e.currentTarget.naturalWidth;
    const h = e.currentTarget.naturalHeight;
    if (!w || !h) { setError('That image could not be read.'); return; }
    setNatural({ w, h });
    const s = VIEW / Math.min(w, h);
    setOffset({ x: (VIEW - w * s) / 2, y: (VIEW - h * s) / 2 });
  }

  // Zoom around the middle of the window, so the part you're looking at stays put.
  function applyZoom(next) {
    if (!natural) return;
    const z = Math.min(MAX_ZOOM, Math.max(1, next));
    const s2 = base * z;
    const cx = (VIEW / 2 - offset.x) / scale;
    const cy = (VIEW / 2 - offset.y) / scale;
    setZoom(z);
    setOffset(clamp({ x: VIEW / 2 - cx * s2, y: VIEW / 2 - cy * s2 }, natural.w * s2, natural.h * s2));
  }

  function onPointerDown(e) {
    if (!natural || busy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, start: offset };
  }
  function onPointerMove(e) {
    const d = dragRef.current;
    if (!d) return;
    const z = uiZoom(); // pointer moves in screen pixels; the crop offset is in CSS pixels
    setOffset(clamp({ x: d.start.x + (e.clientX - d.x) / z, y: d.start.y + (e.clientY - d.y) / z }));
  }
  function onPointerUp() { dragRef.current = null; }

  function onKeyDown(e) {
    const step = e.shiftKey ? 20 : 6;
    const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) { e.preventDefault(); setOffset(clamp({ x: offset.x + moves[e.key][0], y: offset.y + moves[e.key][1] })); }
    if (e.key === '+' || e.key === '=') applyZoom(zoom + 0.1);
    if (e.key === '-') applyZoom(zoom - 0.1);
  }

  // The browser scrolls the page on wheel unless the listener is non-passive, so it is attached by hand.
  const windowRef = useRef(null);
  const zoomRef = useRef(applyZoom);
  zoomRef.current = applyZoom;
  const zoomValue = useRef(zoom);
  zoomValue.current = zoom;
  useEffect(() => {
    const el = windowRef.current;
    if (!el) return undefined;
    const onWheel = (e) => { e.preventDefault(); zoomRef.current(zoomValue.current * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [src]);

  function save() {
    if (!natural || !imgRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, OUT, OUT);
    const side = VIEW / scale;
    ctx.drawImage(imgRef.current, -offset.x / scale, -offset.y / scale, side, side, 0, 0, OUT, OUT);
    onDone(canvas.toDataURL('image/jpeg', 0.9));
  }

  if (!file) return null;

  return (
    <div className="overlay" role="presentation">
      <div className="modal tf-cropper" role="dialog" aria-modal="true" aria-labelledby="cropper-title">
        <h2 id="cropper-title" style={{ fontSize: 16, margin: '0 0 4px' }}>Choose your photo</h2>
        <p style={{ fontSize: 13, color: 'var(--tf-muted)', margin: '0 0 16px' }}>Drag the picture to move it and use the slider to zoom. The circle shows what will be kept.</p>

        <div
          ref={windowRef}
          className="tf-cropper-window"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="application"
          aria-label="Photo crop area. Use the arrow keys to move the picture and plus or minus to zoom."
        >
          {src && (
            <img
              ref={imgRef}
              src={src}
              alt=""
              onLoad={onLoad}
              onError={() => setError('That file is not an image we can use.')}
              draggable={false}
              style={{ position: 'absolute', left: offset.x, top: offset.y, width: dw, height: dh, maxWidth: 'none', visibility: natural ? 'visible' : 'hidden' }}
            />
          )}
          <span className="tf-cropper-mask" aria-hidden="true" />
        </div>

        <div className="tf-cropper-zoom">
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => applyZoom(zoom - 0.2)} disabled={!natural || zoom <= 1} aria-label="Zoom out"><ZoomOut size={15} /></button>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => applyZoom(Number(e.target.value))} disabled={!natural} aria-label="Zoom" />
          <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => applyZoom(zoom + 0.2)} disabled={!natural || zoom >= MAX_ZOOM} aria-label="Zoom in"><ZoomIn size={15} /></button>
        </div>

        {error && <div role="alert" className="form-error" style={{ marginTop: 10 }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={!natural || busy}>
            {busy ? <span className="spinner" /> : 'Save photo'}
          </button>
        </div>
      </div>
    </div>
  );
}
