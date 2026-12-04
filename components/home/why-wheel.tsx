"use client";

import { useCallback, useEffect, useRef, type CSSProperties } from "react";

const ITEMS = [
  { title: "Verified lawyers only", detail: "Every lawyer and firm is licence-checked before listing.", photo: "1593115057322-e94b77572f20" },
  { title: "Fixed-price consultations", detail: "Know the fee upfront — no surprise bills.", photo: "1554224155-6726b3ff858f" },
  { title: "Reply within 24 hours", detail: "Inquiries are answered within one working day.", photo: "1556761175-5973dc0f32e7" },
  { title: "Plain-language guidance", detail: "Guides written to be understood, not to impress.", photo: "1505664194779-8beaceb93744" },
  { title: "Confidential by default", detail: "Your case details stay private and encrypted.", photo: "1450101499163-c8848c66ca85" },
  { title: "Every practice area", detail: "Family, criminal, property, labour, company and more.", photo: "1436450412740-6b988f486c6b" },
  { title: "Trusted by thousands", detail: "Clients and firms who come back, case after case.", photo: "1521791055366-0d553872125f" },
  { title: "Support at every step", detail: "From first question to final filing, we stay with you.", photo: "1600880292203-757bb62b4baf" },
];

const R = 320;
const SP = 14;
const VIS = 7;
const imageUrl = (id: string) => `https://images.unsplash.com/photo-${id}?w=900&q=75&auto=format&fit=crop`;

type WheelState = {
  rot: number;
  sel: number;
  vel: number;
  drag: boolean;
  oy: number;
  orot: number;
  prev: number;
  raf: number;
  reduced: boolean;
};

function wrap(index: number): number {
  return ((index % ITEMS.length) + ITEMS.length) % ITEMS.length;
}

export function WhyWheel() {
  const stageRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLDivElement | null>>([]);
  const imageRefs = useRef<Array<HTMLImageElement | null>>([]);
  const numberRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLParagraphElement>(null);
  const liveRef = useRef<HTMLSpanElement>(null);
  const stateRef = useRef<WheelState>({ rot: 0, sel: -1, vel: 0, drag: false, oy: 0, orot: 0, prev: 0, raf: 0, reduced: false });

  const render = useCallback(() => {
    const state = stateRef.current;
    itemRefs.current.forEach((node, index) => {
      if (!node) return;
      let offset = index - state.rot;
      while (offset > ITEMS.length / 2) offset -= ITEMS.length;
      while (offset < -ITEMS.length / 2) offset += ITEMS.length;
      if (Math.abs(offset) > VIS + 1) {
        node.style.display = "none";
        return;
      }
      node.style.display = "";
      const angle = offset * SP;
      const radians = (angle * Math.PI) / 180;
      const x = -R * (1 - Math.cos(radians));
      const y = R * Math.sin(radians);
      const distance = Math.min(Math.abs(offset) / VIS, 1);
      const scale = 1 - Math.min(Math.abs(offset) * 0.04, 0.45);
      const selected = Math.abs(offset) < 0.5;
      node.style.opacity = String(Math.cos((distance * Math.PI) / 2));
      node.style.transform = `translate(${x}px,${y}px) translateY(-50%) rotate(${angle}deg) scale(${scale})`;
      node.classList.toggle("sel", selected);
      node.setAttribute("aria-selected", String(selected));
    });
    const selectedIndex = wrap(Math.round(state.rot));
    if (selectedIndex === state.sel) return;
    if (state.sel >= 0) imageRefs.current[state.sel]?.classList.remove("on");
    state.sel = selectedIndex;
    imageRefs.current[selectedIndex]?.classList.add("on");
    if (numberRef.current) numberRef.current.textContent = `${String(selectedIndex + 1).padStart(2, "0")} / ${String(ITEMS.length).padStart(2, "0")}`;
    if (detailRef.current) detailRef.current.textContent = ITEMS[selectedIndex].detail;
    if (liveRef.current) liveRef.current.textContent = `${ITEMS[selectedIndex].title}, item ${selectedIndex + 1} of ${ITEMS.length}`;
  }, []);

  const setRotation = useCallback(
    (value: number) => {
      stateRef.current.rot = value;
      render();
    },
    [render],
  );

  const run = useCallback(() => {
    const state = stateRef.current;
    if (state.raf) return;
    const tick = () => {
      let moving = false;
      if (!state.drag && Math.abs(state.vel) > 0.0008) {
        setRotation(state.rot + state.vel);
        state.vel *= state.reduced ? 0.8 : 0.9;
        moving = true;
      } else if (!state.drag) {
        state.vel = 0;
        const distance = Math.round(state.rot) - state.rot;
        if (Math.abs(distance) > 0.001 && !state.reduced) {
          setRotation(state.rot + distance * 0.22);
          moving = true;
        } else {
          setRotation(Math.round(state.rot));
        }
      }
      state.raf = moving ? window.requestAnimationFrame(tick) : 0;
    };
    state.raf = window.requestAnimationFrame(tick);
  }, [setRotation]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const state = stateRef.current;
    state.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY * 0.008;
      setRotation(state.rot + delta);
      state.vel = delta * 0.2;
      run();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      state.drag = true;
      stage.classList.add("drag");
      state.vel = 0;
      state.oy = event.clientY;
      state.orot = state.prev = state.rot;
      stage.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!state.drag) return;
      const value = state.orot - (event.clientY - state.oy) * 0.02;
      state.vel = value - state.prev;
      state.prev = value;
      setRotation(value);
    };
    const endDrag = (event: PointerEvent) => {
      if (!state.drag) return;
      state.drag = false;
      stage.classList.remove("drag");
      try {
        stage.releasePointerCapture(event.pointerId);
      } catch {
        return;
      }
      run();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const movement: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
      if (movement[event.key]) {
        event.preventDefault();
        state.vel = 0;
        setRotation(state.rot + movement[event.key]);
        run();
      } else if (event.key === "Home") {
        event.preventDefault();
        setRotation(state.rot - state.sel);
        run();
      } else if (event.key === "End") {
        event.preventDefault();
        setRotation(state.rot + ITEMS.length - 1 - state.sel);
        run();
      }
    };

    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("pointerdown", onPointerDown);
    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
    stage.addEventListener("keydown", onKeyDown);
    render();
    return () => {
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("pointerdown", onPointerDown);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerup", endDrag);
      stage.removeEventListener("pointercancel", endDrag);
      stage.removeEventListener("keydown", onKeyDown);
      if (state.raf) window.cancelAnimationFrame(state.raf);
    };
  }, [render, run, setRotation]);

  return (
    <section id="why">
      <span className="eyebrow">Why choose us</span>
      <h2>Built on trust, priced in the open</h2>
      <p className="sub">Spin the wheel — scroll, drag or use arrow keys — to see what sets us apart.</p>
      <div className="wcu">
        <div className="wph" id="wph" ref={photoRef}>
          {ITEMS.map((item, index) => (
            <img
              key={item.photo}
              ref={(node) => {
                imageRefs.current[index] = node;
              }}
              src={imageUrl(item.photo)}
              alt={item.title}
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          ))}
          <div className="wcap">
            <div className="wnum" id="wnum" ref={numberRef}>01 / 08</div>
            <p className="wdesc" id="wdesc" ref={detailRef}>{ITEMS[0].detail}</p>
          </div>
        </div>
        <div className="wst" id="wst" ref={stageRef} tabIndex={0} role="listbox" aria-label="Why choose us">
          <span className="wmk" aria-hidden="true" />
          {ITEMS.map((item, index) => (
            <div
              className="wit"
              role="option"
              aria-selected={index === 0}
              key={item.title}
              ref={(node) => {
                itemRefs.current[index] = node;
              }}
            >
              {item.title}
            </div>
          ))}
        </div>
      </div>
      <span
        id="wlive"
        aria-live="polite"
        ref={liveRef}
        style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" } as CSSProperties}
      >
        {ITEMS[0].title}, item 1 of {ITEMS.length}
      </span>
    </section>
  );
}
