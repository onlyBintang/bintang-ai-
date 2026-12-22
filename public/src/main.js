/**
 * Bootstrap React 18 Root for BINTANG AI.
 */

import { h, ReactDOM } from "./lib/react-htm.js";
import { App } from "./App.js";

const container = document.getElementById("root");
const root = ReactDOM.createRoot(container);
root.render(h(App));
