/**
 * Subtle animated cosmic starfield background canvas for Bintang AI.
 */

import { h, useEffect, useRef } from "../lib/react-htm.js";

export function StarfieldBg() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animId;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", handleResize);

    const stars = Array.from({ length: 85 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.55 + 0.35,
      alpha: Math.random() * 0.65 + 0.2,
      speed: (Math.random() * 0.012 + 0.004) * (Math.random() > 0.5 ? 1 : -1),
      driftY: Math.random() * 0.12 + 0.03,
      hue: Math.random() > 0.65 ? "168, 85, 247" : Math.random() > 0.3 ? "56, 189, 248" : "226, 232, 240",
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const s of stars) {
        s.alpha += s.speed;
        if (s.alpha >= 0.92 || s.alpha <= 0.15) s.speed = -s.speed;
        s.y -= s.driftY;
        if (s.y < -4) {
          s.y = height + 4;
          s.x = Math.random() * width;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${s.hue}, ${Math.max(0.1, Math.min(0.95, s.alpha))})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(render);
    };

    render();
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  return h("canvas", { ref: canvasRef, className: "starfield-canvas" });
}
