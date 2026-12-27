import { useEffect, useRef, useState } from 'react';
import type { ID, PhotoMark, PhotoMarkKind, Vec2 } from '../../../../packages/shared-types/src/index';
import { addPhotoMark, clearPhotoScale, deletePhotoMark, formatLength, markLength, markSpan, parseLength, setPhotoMarkLength, updatePhoto, updatePhotoMark } from '../../../../packages/geometry/src/index';
import { currentFloor, editFloor, toast, useStore } from '../store';
import { useT } from '../i18n';
import { Modal } from './fields';
import { Icon } from './Icon';
import { registerLaserField, armLaserField, useArmedField } from '../laser';
import { savePhotoImage } from '../photoImage';

type MarkTool = 'select' | 'measure' | 'arrow' | 'note';
const COLORS = ['#e03131', '#2f9e44', '#1971c2', '#f08c00', '#111111'];

/** Where a mark's text sits: the middle of a line, or the point of a note. */
const mid = (m: PhotoMark): Vec2 => ({ x: (m.a.x + m.b.x) / 2, y: (m.a.y + m.b.y) / 2 });

/**
 * A photo, full size, with measurements drawn on it.
 * Drag to draw a line, then give it a real length — the first length measured sets the photo's
 * scale, so the other lines can be read off approximately.
 */
export function PhotoDialog({ id, onClose }: { id: ID; onClose: () => void }) {
  const { t } = useT();
  const floor = useStore((s) => currentFloor(s));
  const unit = useStore((s) => s.project!.settings.unit);
  const prec = useStore((s) => s.project!.settings.precision);
  const ph = floor?.photos?.[id];

  const [tool, setTool] = useState<MarkTool>('measure');
  const [color, setColor] = useState(COLORS[0]!);
  const [sel, setSel] = useState<ID | null>(null);
  const [draft, setDraft] = useState<{ a: Vec2; b: Vec2 } | null>(null);
  const [len, setLen] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const lenRef = useRef<HTMLInputElement | null>(null);
  const armed = useArmedField();
  const [saving, setSaving] = useState(false);

  /** the photo with its marks burnt in: the share sheet on a phone or tablet, a download elsewhere */
  async function saveImage() {
    if (!ph) return;
    setSaving(true);
    try {
      const how = await savePhotoImage(ph, (m) => formatLength(m, unit, prec));
      toast(how === 'shared' ? t('savedToShare') : t('savedImage'));
    } catch (e) {
      toast(`${t('saveImageFailed')} — ${(e as Error).message}`, 'error');
    } finally { setSaving(false); }
  }

  const selMark = ph?.marks?.find((m) => m.id === sel) ?? null;
  const fieldKey = `photo-${id}`;

  // the length box takes laser readings, like every other length field in the app
  useEffect(() => {
    if (!selMark || selMark.kind !== 'measure') return;
    return registerLaserField(fieldKey, {
      label: () => t('photoLine'),
      commit: (metres) => { commitLength(metres); return true; },
    });
  }, [selMark?.id, ph?.scale]); // eslint-disable-line

  useEffect(() => { setLen(''); }, [sel]);
  if (!ph || !floor) return null;

  const px = (p: Vec2) => ({ x: p.x * 100, y: p.y * 100 });    // SVG uses a 0..100 viewBox

  function pointFrom(e: React.PointerEvent): Vec2 {
    const el = wrapRef.current!.querySelector('img')!;
    const b = el.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - b.x) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.y) / b.height)) };
  }

  function down(e: React.PointerEvent) {
    if (tool === 'select') return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const a = pointFrom(e);
    if (tool === 'note') { addMark('note', a, a); return; }
    setDraft({ a, b: a });
  }
  function move(e: React.PointerEvent) { if (draft) setDraft({ ...draft, b: pointFrom(e) }); }
  function up(e: React.PointerEvent) {
    if (!draft) return;
    const b = pointFrom(e);
    setDraft(null);
    addMark(tool === 'arrow' ? 'arrow' : 'measure', draft.a, b);
  }

  function addMark(kind: PhotoMarkKind, a: Vec2, b: Vec2) {
    let newId = '';
    editFloor(kind === 'note' ? 'Add note to photo' : kind === 'arrow' ? 'Add arrow to photo' : 'Measure on photo', (f) => {
      const r = addPhotoMark(f, id, { kind, a, b, text: kind === 'note' ? t('photoNoteText') : '', length: null, color });
      newId = r.id;
      return r.floor;
    });
    if (newId) {
      setSel(newId);
      if (kind === 'measure') { setTimeout(() => { lenRef.current?.focus(); armLaserField(fieldKey); }, 0); }
      if (kind !== 'measure') setTool('select');
    }
  }

  function commitLength(metres: number | null) {
    if (!selMark) return;
    editFloor('Photo measurement', (f) => setPhotoMarkLength(f, id, selMark.id, metres));
    setLen('');
  }

  function typedLength() {
    const v = len.trim();
    if (!v) return;            // leaving the box empty changes nothing; "Clear" removes a length
    const m = parseLength(v, unit);
    if (!m || m <= 0) { toast(t('badLength'), 'error'); return; }
    commitLength(m);
  }

  const scaleNote = ph.scale == null
    ? t('photoNoScale')
    : `${t('photoScaleSet')} — ${formatLength(ph.scale, unit, prec)} ${t('perImageWidth')}`;

  const tools: { k: MarkTool; icon: 'select' | 'dimension' | 'note' | 'share'; label: string }[] = [
    { k: 'select', icon: 'select', label: t('select') },
    { k: 'measure', icon: 'dimension', label: t('measure') },
    { k: 'arrow', icon: 'share', label: t('arrow') },
    { k: 'note', icon: 'note', label: t('annotation') },
  ];

  return (
    <Modal title={`${t('photo')}: ${ph.name}`} onClose={onClose} testId="photo-dialog" wide
      footer={<>
        <button className="btn" data-testid="photo-save-image" disabled={saving} onClick={saveImage}><Icon name="export" size={18} /> {t('saveImage')}</button>
        <button className="btn primary" data-testid="photo-done" onClick={onClose}>{t('close')}</button>
      </>}>
      <div className="photo-tools">
        <div className="seg">
          {tools.map((x) => (
            <button key={x.k} className={tool === x.k ? 'on' : ''} data-testid={`photo-tool-${x.k}`} title={x.label}
              onClick={() => { setTool(x.k); if (x.k !== 'select') setSel(null); }}><Icon name={x.icon} size={16} /> <span className="lbl">{x.label}</span></button>
          ))}
        </div>
        <div className="swatches">
          {COLORS.map((c) => <button key={c} className={`sw ${c === color ? 'on' : ''}`} style={{ background: c }} data-testid={`photo-color-${c.slice(1)}`} aria-label={c} onClick={() => {
            setColor(c);
            if (selMark) editFloor('Photo mark colour', (f) => updatePhotoMark(f, id, selMark.id, { color: c }));
          }} />)}
        </div>
        <div className="grow" />
        {selMark && <button className="btn sm danger" data-testid="photo-mark-delete" onClick={() => { editFloor('Delete photo mark', (f) => deletePhotoMark(f, id, selMark.id)); setSel(null); }}><Icon name="bin" size={16} /> {t('delete')}</button>}
      </div>

      <div className="photo-canvas" data-testid="photo-canvas">
       <figure className="photo-fit" ref={wrapRef}>
        <img src={ph.dataUrl} alt={ph.name} draggable={false}
          onLoad={(e) => {
            const im = e.currentTarget;
            const a = im.naturalHeight / im.naturalWidth;
            if (a > 0 && Math.abs(a - ph.aspect) > 0.001) editFloor('Photo size', (f) => updatePhoto(f, id, { aspect: a }));
          }} />
        <svg className={`photo-marks tool-${tool}`} viewBox="0 0 100 100" preserveAspectRatio="none"
          onPointerDown={down} onPointerMove={move} onPointerUp={up}>
          <defs>
            {COLORS.map((c) => (
              <marker key={c} id={`ar-${c.slice(1)}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M0 0 10 5 0 10z" fill={c} />
              </marker>
            ))}
          </defs>
          {(ph.marks ?? []).map((m) => {
            if (m.kind === 'note') return null;              // notes are drawn in the HTML layer below
            const a = px(m.a), b = px(m.b);
            const arrow = `url(#ar-${m.color.slice(1)})`;
            return (
              <g key={m.id} data-testid={`photo-mark-${m.id}`} className={`mk ${m.id === sel ? 'on' : ''}`}
                onPointerDown={(e) => { if (tool === 'select') { e.stopPropagation(); setSel(m.id); } }}>
                {/* a fat invisible line under it, so a line is easy to tap with a finger */}
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth="14" vectorEffect="non-scaling-stroke" />
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={m.color} strokeWidth="1" vectorEffect="non-scaling-stroke"
                  markerEnd={arrow} markerStart={m.kind === 'measure' ? arrow : undefined} />
              </g>
            );
          })}
          {draft && <line x1={px(draft.a).x} y1={px(draft.a).y} x2={px(draft.b).x} y2={px(draft.b).y} stroke={color} strokeWidth="1" strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />}
        </svg>
        {/* labels and notes are HTML, so the text stays crisp and square whatever the photo's shape */}
        <div className="photo-labels">
          {(ph.marks ?? []).map((m) => {
            const c = m.kind === 'note' ? m.a : mid(m);
            const style = { left: `${c.x * 100}%`, top: `${c.y * 100}%`, borderColor: m.color, color: m.color } as React.CSSProperties;
            if (m.kind === 'note') {
              return (
                <button key={m.id} className={`ph-note ${m.id === sel ? 'on' : ''}`} style={style} data-testid={`photo-note-${m.id}`}
                  onClick={() => { setTool('select'); setSel(m.id); }}>{m.text || t('photoNoteText')}</button>
              );
            }
            const { metres, exact } = markLength(ph, m);
            if (m.kind !== 'measure' || metres == null) return null;
            return (
              <button key={m.id} className={`ph-len ${m.id === sel ? 'on' : ''} ${exact ? '' : 'approx'}`} style={style}
                data-testid={`photo-length-${m.id}`} onClick={() => { setTool('select'); setSel(m.id); }}>
                {exact ? '' : '≈ '}{formatLength(metres, unit, prec)}
              </button>
            );
          })}
        </div>
       </figure>
      </div>

      {selMark?.kind === 'measure' && (
        <div className="row" data-testid="photo-length-row">
          <label className="field grow"><span>{t('photoLineLength')}</span>
            <input ref={lenRef} data-testid="photo-length-input" className={armed === fieldKey ? 'laser-armed' : ''}
              value={len} placeholder={markLength(ph, selMark).metres != null ? formatLength(markLength(ph, selMark).metres!, unit, prec) : ''}
              onFocus={() => armLaserField(fieldKey)}
              onChange={(e) => setLen(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && typedLength()} onBlur={typedLength} />
          </label>
          {selMark.length != null && <button className="btn sm" data-testid="photo-length-clear" onClick={() => commitLength(null)}>{t('clear')}</button>}
        </div>
      )}
      {selMark?.kind === 'note' && (
        <label className="field" data-testid="photo-note-row"><span>{t('text')}</span>
          <input data-testid="photo-mark-text" value={selMark.text} autoFocus
            onChange={(e) => editFloor('Photo note text', (f) => updatePhotoMark(f, id, selMark.id, { text: e.target.value }))} />
        </label>
      )}
      <div className="row">
        <span className="hint-text grow" data-testid="photo-scale">{scaleNote}</span>
        {ph.scale != null && <button className="btn sm" data-testid="photo-scale-clear" onClick={() => editFloor('Clear photo scale', (f) => clearPhotoScale(f, id))}>{t('clearScale')}</button>}
      </div>
      <p className="hint-text">{t('photoMeasureHint')}</p>
      <p className="hint-text">{t('saveImageHint')}</p>
      {ph.scale != null && (ph.marks ?? []).some((m) => m.kind === 'measure' && m.length == null) && <p className="hint-text">{t('photoApproxHint')}</p>}
      {!!(ph.marks ?? []).length && <p className="hint-text" data-testid="photo-mark-count">{t('marks')}: {ph.marks.length} · {t('measured')}: {ph.marks.filter((m) => m.length != null).length}</p>}
      <span hidden data-testid="photo-span">{selMark ? markSpan(ph, selMark).toFixed(4) : ''}</span>
    </Modal>
  );
}
