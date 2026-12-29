import { act } from "react";
import { mount } from "../../testUtils";
import MessageBubble from "./MessageBubble";

jest.mock("react-markdown", () => ({ children }) => children);
jest.mock("remark-gfm", () => () => {});

test("a question that failed stays on screen and can be asked again", () => {
  const onRetry = jest.fn();
  const message = { id: "1", role: "user", content: "What is an ETF?", error: "Athena can't be reached right now." };
  const { host, unmount } = mount(<MessageBubble message={message} index={0} onRetry={onRetry} />);

  expect(host.textContent).toContain("What is an ETF?");
  expect(host.querySelector('[role="alert"]').textContent).toContain("can't be reached");
  act(() => host.querySelector('[data-testid="retry-btn"]').click());
  expect(onRetry).toHaveBeenCalledTimes(1);
  unmount();
});
