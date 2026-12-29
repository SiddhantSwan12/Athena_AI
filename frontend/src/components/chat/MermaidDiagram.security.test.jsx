import { act } from "react";
import { createRoot } from "react-dom/client";
import mermaid from "mermaid";

import MermaidDiagram from "./MermaidDiagram";

jest.mock("mermaid", () => ({
  __esModule: true,
  default: {
    initialize: jest.fn(),
    parse: jest.fn().mockResolvedValue(false),
    render: jest.fn(),
  },
}));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

test("diagrams are always rendered as untrusted input", async () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => {
    root.render(<MermaidDiagram code="flowchart TD" accent="#fff" />);
  });
  expect(mermaid.initialize).toHaveBeenCalledWith(
    expect.objectContaining({ securityLevel: "strict" })
  );
  act(() => root.unmount());
});

test("active HTML is removed from labels, and diagram syntax is kept", async () => {
  mermaid.parse.mockClear();
  const host = document.createElement("div");
  const root = createRoot(host);
  const code = 'classDiagram\nclass A["x <img src=//evil/?d=1 onerror=go()> y<br/>z"]\nA <|-- B\n<<interface>> A';
  await act(async () => {
    root.render(<MermaidDiagram code={code} accent="#fff" />);
  });
  const parsed = mermaid.parse.mock.calls[0][0];
  expect(parsed).not.toMatch(/img|evil|onerror/);
  expect(parsed).toContain("<br/>");
  expect(parsed).toContain("A <|-- B");
  expect(parsed).toContain("<<interface>>");
  act(() => root.unmount());
});
