import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { mount } from "../../testUtils";
import TopBar from "./TopBar";

jest.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ user: { name: "Guest", guest: true }, logout: jest.fn() }),
}));

test("a phone can reach every page, and choosing one closes the menu", () => {
  const { host, unmount } = mount(
    <MemoryRouter initialEntries={["/chat"]}>
      <TopBar menu={() => <p>saved chats</p>} />
    </MemoryRouter>
  );
  const menu = () => document.querySelector('[data-testid="phone-menu"]');
  expect(menu()).toBeNull();

  act(() => host.querySelector('[data-testid="open-menu"]').click());
  const links = [...menu().querySelectorAll("nav a")];
  expect(links.map((a) => a.getAttribute("href"))).toEqual(["/chat", "/library", "/upload", "/investigations"]);
  expect(menu().textContent).toContain("saved chats");

  act(() => links[1].click());
  expect(menu()).toBeNull();
  unmount();
});
