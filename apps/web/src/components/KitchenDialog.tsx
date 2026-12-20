import { useMemo, useState } from 'react';
import { Modal, Check, SelectField, LengthField } from './fields';
import { useT } from '../i18n';
import { editFloor, select, toast, useStore } from '../store';
import {
  planKitchen, addKitchen, kitchenSummary, KITCHEN_DEFAULTS, roomEdgeWalls, wallLength,
  type Appliance, type KitchenLayout,
} from '../../../../packages/geometry/src/index';
import { FINISHES } from '../../../../packages/shared-types/src/catalog';
import type { Floor } from '../../../../packages/shared-types/src/index';
import { GeometryError } from '../../../../packages/shared-types/src/index';

const APPLIANCES: Appliance[] = ['sink', 'cooktop', 'hood', 'oven', 'dishwasher', 'fridge', 'microwave'];

/**
 * Fit a kitchen to a room: pick the wall it starts from and what goes in it, see what it comes to,
 * and place the whole thing in one step. The preview is the real plan — the same call that places
 * it — so what the summary says is what you get.
 */
export function KitchenDialog({ roomId, floor, onClose }: { roomId: string; floor: Floor; onClose: () => void }) {
  const { t, lang } = useT();
  const unit = useStore((s) => s.project?.settings.unit ?? 'm');
  const room = floor.rooms[roomId];
  const walls = roomEdgeWalls(floor, room);
  const [edge, setEdge] = useState(() => {
    // start from the longest wall, which is where a kitchen usually goes
    let best = 0, len = 0;
    walls.forEach((w, i) => { const l = w ? wallLength(floor, w) : 0; if (l > len) { len = l; best = i; } });
    return best;
  });
  const [layout, setLayout] = useState<KitchenLayout>('straight');
  const [base, setBase] = useState(true);
  const [wall, setWall] = useState(true);
  const [tall, setTall] = useState(false);
  const [appliances, setAppliances] = useState<Appliance[]>(['sink', 'cooktop', 'hood', 'oven', 'dishwasher', 'fridge']);
  const [finish, setFinish] = useState(KITCHEN_DEFAULTS.finish);
  const [counter, setCounter] = useState(KITCHEN_DEFAULTS.counter);
  const [counterHeight, setCounterHeight] = useState(KITCHEN_DEFAULTS.counterHeight);

  const opts = { layout, base, wall, tall, appliances, finish, counter, counterHeight };
  const preview = useMemo(() => {
    try { return { plan: planKitchen(floor, roomId, edge, opts), error: null as string | null }; }
    catch (e) { return { plan: [], error: e instanceof GeometryError ? e.message : String(e) }; }
    // eslint-disable-next-line
  }, [floor, roomId, edge, layout, base, wall, tall, appliances.join(','), finish, counter, counterHeight]);

  const summary = preview.plan.length ? kitchenSummary(preview.plan) : null;

  function apply() {
    if (!preview.plan.length) return;
    let ids: string[] = [];
    const ok = editFloor('Add kitchen', (f) => {
      const r = addKitchen(f, roomId, preview.plan, lang);
      ids = r.ids;
      return r.floor;
    });
    if (ok) { select(ids); toast(t('kitchenDone').replace('{n}', String(ids.length))); onClose(); }
  }

  return (
    <Modal title={t('kitchenDesigner')} onClose={onClose} testId="kitchen-dialog"
      footer={<>
        <button className="btn" onClick={onClose}>{t('cancel')}</button>
        <button className="btn primary" data-testid="kitchen-apply" disabled={!preview.plan.length} onClick={apply}>{t('apply')}</button>
      </>}>
      <SelectField label={t('alongWall')} value={String(edge)} testId="kitchen-wall"
        options={walls.map((w, i) => ({ value: String(i), label: `${t('wall')} ${i + 1} — ${w ? wallLength(floor, w).toFixed(2) : '?'} m` }))}
        onChange={(v) => setEdge(Number(v))} />
      <SelectField label={t('layout')} value={layout} testId="kitchen-layout"
        options={[{ value: 'straight', label: t('layoutStraight') }, { value: 'l', label: t('layoutL') }, { value: 'u', label: t('layoutU') }]}
        onChange={(v) => setLayout(v as KitchenLayout)} />
      <div className="grid2">
        <Check label={t('baseUnits')} checked={base} testId="kitchen-base" onChange={setBase} />
        <Check label={t('wallUnits')} checked={wall} testId="kitchen-wallunits" onChange={setWall} />
        <Check label={t('tallUnit')} checked={tall} testId="kitchen-tall" onChange={setTall} />
      </div>
      <label className="field"><span>{t('appliances')}</span>
        <span className="chips" data-testid="kitchen-appliances">
          {APPLIANCES.map((a) => (
            <button key={a} type="button" className={appliances.includes(a) ? 'on' : ''} data-testid={`kitchen-app-${a}`}
              onClick={() => setAppliances((cur) => cur.includes(a) ? cur.filter((x) => x !== a) : [...cur, a])}>{t(a as 'sink')}</button>
          ))}
        </span>
      </label>
      <label className="field"><span>{t('cabinetFinish')}</span>
        <span className="swatches" data-testid="kitchen-finishes">
          {[...FINISHES.panel, ...FINISHES.wood].map((c) => (
            <button key={c} type="button" className={`sw ${finish === c ? 'on' : ''}`} style={{ background: c }} data-testid={`kitchen-finish-${c.replace('#', '')}`} onClick={() => setFinish(c)} />
          ))}
        </span>
      </label>
      <label className="field"><span>{t('counterMaterial')}</span>
        <span className="swatches">
          {FINISHES.stone.map((c) => (
            <button key={c} type="button" className={`sw ${counter === c ? 'on' : ''}`} style={{ background: c }} data-testid={`kitchen-counter-${c.replace('#', '')}`} onClick={() => setCounter(c)} />
          ))}
        </span>
      </label>
      <LengthField label={t('counterHeight')} value={counterHeight} unit={unit} testId="kitchen-counter-height" min={0.7} onCommit={(v) => v && setCounterHeight(v)} />

      {preview.error
        ? <p className="hint-text" data-testid="kitchen-error">{preview.error}</p>
        : summary && (
          <div className="hint-text" data-testid="kitchen-summary">
            <b>{t('kitchenPreview')}</b>: {summary.objects} {t('objects')} · {t('worktopRun')} {summary.worktop.toFixed(2)} m
            <ul className="tight">{summary.counts.map(([name, n]) => <li key={name}>{n} × {name}</li>)}</ul>
          </div>
        )}
    </Modal>
  );
}
