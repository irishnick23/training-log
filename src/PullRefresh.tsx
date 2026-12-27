import { useEffect, useRef, useState } from "react";

const threshold = 78;

export function PullRefresh({
  busy,
  refresh,
}: {
  busy: boolean;
  refresh: () => Promise<void>;
}) {
  const [prompt, setPrompt] = useState("");
  const indicator = useRef<HTMLDivElement>(null);
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  }, [refresh]);

  useEffect(() => {
    if (busy) return;
    const bar = indicator.current!;
    let start: Touch | undefined;
    let dragging = false;
    let armed = false;
    let pending = false;
    function cancel() {
      start = undefined;
      dragging = armed = false;
      bar.style.height = "";
      setPrompt("");
    }
    function begin(event: TouchEvent) {
      if (pending) return;
      cancel();
      if (
        event.touches.length !== 1 ||
        window.scrollY > 0 ||
        (event.target instanceof Element &&
          event.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      start = event.touches[0];
    }
    function move(event: TouchEvent) {
      if (!start) return;
      const touch = event.touches[0];
      if (
        event.touches.length !== 1 ||
        touch.identifier !== start.identifier ||
        window.scrollY > 0 ||
        !event.cancelable
      )
        return cancel();
      const dy = touch.clientY - start.clientY;
      const dx = Math.abs(touch.clientX - start.clientX);
      if (!dragging && (dy <= 0 || dx >= dy)) return cancel();
      event.preventDefault();
      dragging = true;
      armed = dy >= threshold;
      bar.style.height = Math.min(62, Math.max(0, dy) * 0.6) + "px";
      setPrompt(armed ? "Release to refresh" : "Pull to refresh");
    }
    function end(event: TouchEvent) {
      const trigger =
        armed && event.touches.length === 0 && window.scrollY <= 0;
      cancel();
      if (!trigger) return;
      pending = true;
      setPrompt("Refreshing…");
      void latest.current().finally(() => {
        pending = false;
        setPrompt("");
      });
    }
    document.addEventListener("touchstart", begin, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end);
    document.addEventListener("touchcancel", cancel);
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("touchstart", begin);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", cancel);
      document.removeEventListener("visibilitychange", cancel);
      if (dragging) cancel();
    };
  }, [busy]);

  return (
    <div
      ref={indicator}
      className="pull-indicator"
      role="status"
      aria-atomic="true"
      data-loading={prompt === "Refreshing…"}
    >
      {prompt}
    </div>
  );
}
