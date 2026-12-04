"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

const WORDS = "SMART ATTORNEY".split(" ");
const LETTER_COUNT = WORDS.reduce((total, word) => total + word.length, 0);

export function IntroReveal() {
  const [go, setGo] = useState(false);
  const [sweep, setSweep] = useState(false);
  const [out, setOut] = useState(false);
  const [hidden, setHidden] = useState(false);
  const leftRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const leave = useCallback(() => {
    if (leftRef.current) return;
    leftRef.current = true;
    setOut(true);
    document.documentElement.classList.remove("pre");
    timersRef.current.push(window.setTimeout(() => setHidden(true), 1500));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let cancelled = false;

    root.classList.add("pre");
    timersRef.current.push(window.setTimeout(leave, 9000));

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" || event.key === "Enter") leave();
    };
    window.addEventListener("keydown", onKeyDown);

    const fontsReady =
      document.fonts && document.fonts.ready
        ? Promise.race([document.fonts.ready, new Promise<void>((resolve) => window.setTimeout(resolve, 1200))])
        : Promise.resolve();

    fontsReady.then(() => {
      if (cancelled || leftRef.current) return;
      setGo(true);
      const lastLetterSettled = (LETTER_COUNT - 1) * 70 + 350 + 900;
      timersRef.current.push(window.setTimeout(() => setSweep(true), reduce ? 100 : lastLetterSettled));
      timersRef.current.push(window.setTimeout(leave, reduce ? 900 : 3800));
    });

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown);
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current = [];
      root.classList.remove("pre");
    };
  }, [leave]);

  if (hidden) return null;

  const classes = ["", go ? "go" : "", sweep ? "sweep" : "", out ? "out" : ""].filter(Boolean).join(" ");
  let index = 0;

  return (
    <div id="intro" className={classes} data-name="SMART ATTORNEY" role="dialog" aria-label="Smart Attorney">
      <div className="orb" style={{ width: 320, height: 320, left: "12%", top: "14%" }} />
      <div className="orb" style={{ width: 260, height: 260, right: "12%", bottom: "10%", background: "#5a7bff" }} />
      <div className="i-mark"><span className="lg" /></div>
      <span className="i-eye">Legal marketplace · AI-guided</span>
      <h1 className="i-name" id="iname" aria-label="Smart Attorney">
        {WORDS.map((word) => (
          <span className="i-word" aria-hidden="true" key={word}>
            {word.split("").map((letter) => {
              const letterIndex = index++;
              return (
                <span
                  className="rl"
                  key={`${letter}-${letterIndex}`}
                  style={{ "--i": letterIndex } as CSSProperties}
                >
                  <i className="b">{letter}</i>
                  <i className="h">{letter}</i>
                  <i className="o">{letter}</i>
                </span>
              );
            })}
          </span>
        ))}
      </h1>
      <div className="i-foot">
        <span className="i-hint">Hover over the letters</span>
        <button className="btn i-skip" id="iskip" type="button" onClick={leave}>
          Enter site
          <svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </div>
      <div className="i-line" />
    </div>
  );
}
