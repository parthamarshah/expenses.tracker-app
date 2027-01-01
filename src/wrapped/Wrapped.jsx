import { useEffect, useRef } from "react";
import { mountStory } from "./story";
import "./wrapped.css";

// Full-screen Wrapped story. Loaded on demand from App.jsx, so its code and font cost
// nothing on a normal open.
export default function Wrapped({ data, onClose }) {
  const root = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);

  useEffect(() => {
    const before = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.current.focus();
    let stop = () => {};
    // A drawing bug must never take the expense tracker down with it
    try { stop = mountStory(root.current, data, { onClose: () => close.current() }); } catch (e) { console.error("[wrapped]", e); close.current(); }
    return () => {
      stop();
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [data]);

  return (
    <div className="wr-back">
      <div className="wr" ref={root} role="dialog" aria-modal="true" aria-label="Your 2026 Wrapped" tabIndex={-1}>
        <canvas aria-hidden="true" />
        <button type="button" className="wr-tap" aria-label="Next" />
        <div className="wr-bars" aria-hidden="true" />
        <div className="wr-words" />
        <div className="wr-spoken" aria-live="polite" />
        <button type="button" className="wr-pause" aria-label="Pause" />
        <button type="button" className="wr-close" aria-label="Close" onClick={onClose}>{"\u2715"}</button>
      </div>
    </div>
  );
}
