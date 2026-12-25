/**
 * Bintang AI Star Emblem & Clean Vector Icons.
 * Features the signature 4-diamond cosmic star cluster inspired by futuristic AI aesthetics.
 */

import { h } from "../lib/react-htm.js";

export function BintangStarIcon({ size = 24 }) {
  return h(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 48 48",
      fill: "none",
      xmlns: "http://www.w3.org/2000/svg",
    },
    h(
      "defs",
      null,
      h(
        "linearGradient",
        { id: "bintangGradMain", x1: "4", y1: "4", x2: "44", y2: "44", gradientUnits: "userSpaceOnUse" },
        h("stop", { offset: "0%", stopColor: "#00E5FF" }),
        h("stop", { offset: "50%", stopColor: "#3B82F6" }),
        h("stop", { offset: "100%", stopColor: "#A855F7" })
      )
    ),
    // Top diamond petal
    h("rect", {
      x: "24",
      y: "4",
      width: "11",
      height: "11",
      rx: "3.5",
      transform: "rotate(45 24 4)",
      fill: "url(#bintangGradMain)",
    }),
    // Right diamond petal
    h("rect", {
      x: "36.2",
      y: "16.2",
      width: "11",
      height: "11",
      rx: "3.5",
      transform: "rotate(45 36.2 16.2)",
      fill: "url(#bintangGradMain)",
    }),
    // Bottom diamond petal
    h("rect", {
      x: "24",
      y: "28.4",
      width: "11",
      height: "11",
      rx: "3.5",
      transform: "rotate(45 24 28.4)",
      fill: "url(#bintangGradMain)",
    }),
    // Left diamond petal
    h("rect", {
      x: "11.8",
      y: "16.2",
      width: "11",
      height: "11",
      rx: "3.5",
      transform: "rotate(45 11.8 16.2)",
      fill: "url(#bintangGradMain)",
    }),
    // Radiant core star sparkle
    h("circle", { cx: "24", cy: "24", r: "3.1", fill: "#FFFFFF" })
  );
}

export function Icon({ name, size = 18 }) {
  const props = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "2",
    strokeLinecap: "round",
    strokeLinejoin: "round",
  };

  switch (name) {
    case "plus":
      return h("svg", props, h("line", { x1: "12", y1: "5", x2: "12", y2: "19" }), h("line", { x1: "5", y1: "12", x2: "19", y2: "12" }));
    case "search":
      return h("svg", props, h("circle", { cx: "11", cy: "11", r: "8" }), h("line", { x1: "21", y1: "21", x2: "16.65", y2: "16.65" }));
    case "chat":
      return h("svg", props, h("path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" }));
    case "trash":
      return h("svg", props, h("polyline", { points: "3 6 5 6 21 6" }), h("path", { d: "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" }), h("path", { d: "M10 11v6" }), h("path", { d: "M14 11v6" }), h("path", { d: "M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" }));
    case "edit":
      return h("svg", props, h("path", { d: "M12 20h9" }), h("path", { d: "M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" }));
    case "settings":
      return h("svg", props, h("circle", { cx: "12", cy: "12", r: "3" }), h("path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }));
    case "sun":
      return h("svg", props, h("circle", { cx: "12", cy: "12", r: "5" }), h("line", { x1: "12", y1: "1", x2: "12", y2: "3" }), h("line", { x1: "12", y1: "21", x2: "12", y2: "23" }), h("line", { x1: "4.22", y1: "4.22", x2: "5.64", y2: "5.64" }), h("line", { x1: "18.36", y1: "18.36", x2: "19.78", y2: "19.78" }), h("line", { x1: "1", y1: "12", x2: "3", y2: "12" }), h("line", { x1: "21", y1: "12", x2: "23", y2: "12" }), h("line", { x1: "4.22", y1: "19.78", x2: "5.64", y2: "18.36" }), h("line", { x1: "18.36", y1: "5.64", x2: "19.78", y2: "4.22" }));
    case "moon":
      return h("svg", props, h("path", { d: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" }));
    case "mic":
      return h("svg", props, h("path", { d: "M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" }), h("path", { d: "M19 10v2a7 7 0 0 1-14 0v-2" }), h("line", { x1: "12", y1: "19", x2: "12", y2: "23" }), h("line", { x1: "8", y1: "23", x2: "16", y2: "23" }));
    case "volume":
      return h("svg", props, h("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }), h("path", { d: "M15.54 8.46a5 5 0 0 1 0 7.07" }), h("path", { d: "M19.07 4.93a10 10 0 0 1 0 14.14" }));
    case "volumeOff":
      return h("svg", props, h("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }), h("line", { x1: "23", y1: "9", x2: "17", y2: "15" }), h("line", { x1: "17", y1: "9", x2: "23", y2: "15" }));
    case "paperclip":
      return h("svg", props, h("path", { d: "M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" }));
    case "send":
      return h("svg", props, h("line", { x1: "22", y1: "2", x2: "11", y2: "13" }), h("polygon", { points: "22 2 15 22 11 13 2 9 22 2" }));
    case "stop":
      return h("svg", props, h("rect", { x: "6", y: "6", width: "12", height: "12", rx: "2", fill: "currentColor" }));
    case "copy":
      return h("svg", props, h("rect", { x: "9", y: "9", width: "13", height: "13", rx: "2", ry: "2" }), h("path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" }));
    case "check":
      return h("svg", props, h("polyline", { points: "20 6 9 17 4 12" }));
    case "refresh":
      return h("svg", props, h("polyline", { points: "23 4 23 10 17 10" }), h("path", { d: "M20.49 15a9 9 0 1 1-2.12-9.36L23 10" }));
    case "menu":
      return h("svg", props, h("line", { x1: "3", y1: "12", x2: "21", y2: "12" }), h("line", { x1: "3", y1: "6", x2: "21", y2: "6" }), h("line", { x1: "3", y1: "18", x2: "21", y2: "18" }));
    case "close":
      return h("svg", props, h("line", { x1: "18", y1: "6", x2: "6", y2: "18" }), h("line", { x1: "6", y1: "6", x2: "18", y2: "18" }));
    case "code":
      return h("svg", props, h("polyline", { points: "16 18 22 12 16 6" }), h("polyline", { points: "8 6 2 12 8 18" }));
    case "book":
      return h("svg", props, h("path", { d: "M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" }), h("path", { d: "M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" }));
    case "sparkle":
      return h("svg", props, h("path", { d: "M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z" }));
    case "pen":
      return h("svg", props, h("path", { d: "M12 19l7-7 3 3-7 7-3-3z" }), h("path", { d: "M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" }), h("path", { d: "M2 2l7.586 7.586" }));
    case "chart":
      return h("svg", props, h("line", { x1: "18", y1: "20", x2: "18", y2: "10" }), h("line", { x1: "12", y1: "20", x2: "12", y2: "4" }), h("line", { x1: "6", y1: "20", x2: "6", y2: "14" }));
    case "bulb":
      return h("svg", props, h("path", { d: "M9 18h6" }), h("path", { d: "M10 22h4" }), h("path", { d: "M12 2a7 7 0 0 0-4 12.74V17h8v-2.26A7 7 0 0 0 12 2z" }));
    case "file":
      return h("svg", props, h("path", { d: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" }), h("polyline", { points: "14 2 14 8 20 8" }));
    case "globe":
      return h("svg", props, h("circle", { cx: "12", cy: "12", r: "10" }), h("line", { x1: "2", y1: "12", x2: "22", y2: "12" }), h("path", { d: "M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" }));
    case "image":
      return h("svg", props, h("rect", { x: "3", y: "3", width: "18", height: "18", rx: "2", ry: "2" }), h("circle", { cx: "8.5", cy: "8.5", r: "1.5" }), h("polyline", { points: "21 15 16 10 5 21" }));
    case "download":
      return h("svg", props, h("path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }), h("polyline", { points: "7 10 12 15 17 10" }), h("line", { x1: "12", y1: "15", x2: "12", y2: "3" }));
    case "play":
      return h("svg", props, h("polygon", { points: "5 3 19 12 5 21 5 3" }));
    case "calendar":
      return h("svg", props, h("rect", { x: "3", y: "4", width: "18", height: "18", rx: "2", ry: "2" }), h("line", { x1: "16", y1: "2", x2: "16", y2: "6" }), h("line", { x1: "8", y1: "2", x2: "8", y2: "6" }), h("line", { x1: "3", y1: "10", x2: "21", y2: "10" }));
    case "mail":
      return h("svg", props, h("path", { d: "M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" }), h("polyline", { points: "22,6 12,13 2,6" }));
    case "mapPin":
      return h("svg", props, h("path", { d: "M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" }), h("circle", { cx: "12", cy: "10", r: "3" }));
    case "checkSquare":
      return h("svg", props, h("polyline", { points: "9 11 12 14 22 4" }), h("path", { d: "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" }));
    case "grid":
      return h("svg", props, h("rect", { x: "3", y: "3", width: "7", height: "7", rx: "1" }), h("rect", { x: "14", y: "3", width: "7", height: "7", rx: "1" }), h("rect", { x: "14", y: "14", width: "7", height: "7", rx: "1" }), h("rect", { x: "3", y: "14", width: "7", height: "7", rx: "1" }));
    case "external":
      return h("svg", props, h("path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" }), h("polyline", { points: "15 3 21 3 21 9" }), h("line", { x1: "10", y1: "14", x2: "21", y2: "3" }));
    default:
      return null;
  }
}
