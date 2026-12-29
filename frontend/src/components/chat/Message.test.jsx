import { act } from "react";
import { mount } from "../../testUtils";
import Message from "./Message";

jest.mock("react-markdown", () => ({
  __esModule: true,
  // The real one is an ES module that this version of Jest cannot load.
  default: ({ children, components: { a: Link, img: Image } }) => (
    <div>
      {children}
      <Link href="#cite-kb-1">1</Link>
      <Link href="#cite-kb-9">9</Link>
      <Image src="https://evil.example/?q=private" alt="x" />
    </div>
  ),
}));
jest.mock("remark-gfm", () => ({ __esModule: true, default: () => {} }));
jest.mock("mermaid", () => ({ __esModule: true, default: { initialize() {} } }));

const answer = {
  id: "a1",
  role: "assistant",
  content: "Seven hours.",
  sources: [{ id: "s1", title: "Sleep guide", content: "Tea is nice. Adults need 7-9 hours. Rest well.", highlight: "Adults need 7-9 hours.", similarity: 0.8 }],
};

test("a citation leads to its source, and one without a source is plain text", () => {
  Element.prototype.scrollIntoView = jest.fn();
  const { host, unmount } = mount(<Message message={answer} />);
  expect(host.querySelectorAll("button.cite")).toHaveLength(1);
  expect(host.textContent).toContain("[9]");
  expect(host.querySelector("mark").textContent).toBe("Adults need 7-9 hours.");

  act(() => host.querySelector("button.cite").click());
  expect(document.activeElement.id).toBe("source-kb-1-a1");
  unmount();
});

test("an answer never loads an image", () => {
  const { host, unmount } = mount(<Message message={answer} />);
  expect(host.querySelector("img")).toBeNull();
  unmount();
});

test("a failed question offers to try again", () => {
  const onRetry = jest.fn();
  const question = { id: "q", role: "user", content: "How long?", error: "The server isn't answering." };
  const { host, unmount } = mount(<Message message={question} onRetry={onRetry} />);
  expect(host.querySelector('[role="alert"]').textContent).toContain("isn't answering");
  act(() => host.querySelector('[data-testid="retry-btn"]').click());
  expect(onRetry).toHaveBeenCalledWith(question);
  unmount();
});
