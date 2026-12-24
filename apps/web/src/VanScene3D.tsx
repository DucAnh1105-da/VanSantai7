import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import "./VanScene3D.css";

type Person = { id: string; name: string; color: string; isOwner: boolean };
type Props = { participants: Person[]; capacity: number; count: number };

export default function VanScene3D({ participants, capacity, count }: Props) {
  const [rotation, setRotation] = useState({ x: -8, y: 0 });
  const [zoom, setZoom] = useState(1);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const dy = event.clientY - drag.current.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.current.moved = true;
    setRotation(current => ({
      x: Math.max(-20, Math.min(12, current.x - dy * 0.22)),
      y: Math.max(-28, Math.min(28, current.y + dx * 0.28))
    }));
    drag.current.x = event.clientX;
    drag.current.y = event.clientY;
  }
  function pointerUp() { drag.current = null; }

  const seats = Array.from({ length: capacity }, (_, index) => participants[index] ?? null);
  return <section className="van3d-shell" aria-label="Interactive three-dimensional van interior">
    <div className="van3d-topline"><span><i /> NIGHT DRIVE · VAN INTERIOR</span><span>DRAG TO LOOK AROUND</span></div>
    <div className="van3d-viewport" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={pointerUp} onWheel={event => setZoom(value => Math.max(.82, Math.min(1.18, value - event.deltaY * .0005)))} role="group" aria-label="Interactive three-dimensional van interior. Drag to rotate the view.">
      <div className="van3d-world" style={{ transform: `translate(-50%, -48%) scale(${zoom}) rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)` }}>
        <div className="van3d-backwall">
          <div className="van3d-window"><div className="van3d-moon" /><div className="van3d-horizon" /><div className="van3d-mountain mountain-a" /><div className="van3d-mountain mountain-b" /><div className="van3d-pines" /></div>
          <div className="van3d-wall-lamp lamp-left" /><div className="van3d-wall-lamp lamp-right" />
          <div className="van3d-back-label">TAKE IT SLOW · STAY AWHILE</div>
        </div>
        <div className="van3d-sidewall side-left" /><div className="van3d-sidewall side-right" />
        <div className="van3d-ceiling" />
        <div className="van3d-floor">
          <div className="van3d-rug" />
          <div className="van3d-seat-row">
            {seats.map((person, index) => <div className={`van3d-seat ${person ? "occupied" : "vacant"}`} key={person?.id ?? `seat-${index}`}>
              <div className="van3d-seat-back"><div className="van3d-person" style={{ background: person?.color ?? "transparent" }}>{person ? person.name.slice(0, 1).toUpperCase() : "+"}</div></div>
              <div className="van3d-seat-base" />
              <span>{person ? person.name + (person.isOwner ? " ✦" : "") : "Open seat"}</span>
            </div>)}
          </div>
          <div className="van3d-floor-light" />
        </div>
        <div className="van3d-dashboard"><span>✳</span><small>VAN SANTAI</small></div>
      </div>
      <div className="van3d-vignette" />
      <div className="van3d-controls" onPointerDown={event => event.stopPropagation()}>
        <button type="button" aria-label="Zoom out" onClick={() => setZoom(value => Math.max(.82, value - .08))}>−</button>
        <button type="button" aria-label="Reset view" onClick={() => { setRotation({ x: -8, y: 0 }); setZoom(1); }}>↺</button>
        <button type="button" aria-label="Zoom in" onClick={() => setZoom(value => Math.min(1.18, value + .08))}>＋</button>
      </div>
    </div>
    <div className="van3d-caption"><span>{count}/{capacity} SEATS FILLED</span><span>✦ A LITTLE SPACE TO BE TOGETHER</span></div>
  </section>;
}
