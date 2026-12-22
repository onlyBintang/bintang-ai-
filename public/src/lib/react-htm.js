/**
 * Clean React 18 ES Module bindings for Bintang AI.
 * Exports React hooks and `h` (`React.createElement`) so modular components run
 * natively in any browser without requiring a Node.js build step.
 */

const ReactGlobal = window.React;
const ReactDOMGlobal = window.ReactDOM;

if (!ReactGlobal || !ReactDOMGlobal) {
  const rootEl = document.getElementById("root");
  if (rootEl) {
    rootEl.innerHTML = `
      <div style="padding:32px;max-width:540px;margin:80px auto;text-align:center;font-family:sans-serif;color:#e2e8f0;background:#0b132b;border-radius:16px;border:1px solid #2563eb;">
        <h2 style="margin-bottom:10px;">Koneksi Internet Diperlukan untuk Runtime React</h2>
        <p style="color:#94a3b8;line-height:1.6;">Pastikan perangkat terhubung ke internet agar pustaka React 18 dan Google Gemini API dapat diakses, lalu muat ulang halaman ini.</p>
      </div>
    `;
  }
  throw new Error("React 18 UMD runtime not loaded.");
}

export const React = ReactGlobal;
export const ReactDOM = ReactDOMGlobal;
export const h = ReactGlobal.createElement;
export const Fragment = ReactGlobal.Fragment;
export const {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} = ReactGlobal;
