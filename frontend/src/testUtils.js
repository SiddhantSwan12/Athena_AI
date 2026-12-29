import { act } from "react";
import { createRoot } from "react-dom/client";

global.IS_REACT_ACT_ENVIRONMENT = true;

/** Render a component into the page and return its element and a cleanup function. */
export function mount(element) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(element));
  return {
    host,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

/** Let promises settle inside React's act. */
export const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
