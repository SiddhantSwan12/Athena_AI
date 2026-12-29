import { act } from "react";
import ConnectionNotice from "../components/ui/ConnectionNotice";
import { mount, settle } from "../testUtils";
import { healthApi } from "./api";
import { ConnectionProvider } from "./ConnectionContext";

jest.mock("./api", () => ({ CONNECTION_TROUBLE: "trouble", healthApi: { check: jest.fn() } }));

const healthy = { service: "athena.ai", status: "ok", features: {} };
const page = () => mount(<ConnectionProvider><ConnectionNotice /></ConnectionProvider>);

test("nothing is shown while all is well", async () => {
  healthApi.check.mockResolvedValue(healthy);
  const { host, unmount } = page();
  await settle();
  expect(host.textContent).toBe("");
  unmount();
});

test("a database problem is explained, and checking again clears it", async () => {
  healthApi.check.mockResolvedValueOnce({ ...healthy, status: "degraded", problem: "address_not_found" });
  const { host, unmount } = page();
  await settle();
  expect(host.textContent).toContain("database isn't answering");

  healthApi.check.mockResolvedValue(healthy);
  act(() => host.querySelector("button").click());
  await settle();
  expect(host.textContent).toBe("");
  unmount();
});

test.each([
  ["no answer", () => Promise.reject(new Error("Network Error"))],
  ["some other server's page", () => Promise.resolve("<!doctype html>")],
])("%s counts as unreachable", async (_name, reply) => {
  healthApi.check.mockImplementationOnce(reply);
  const { host, unmount } = page();
  await settle();
  expect(host.textContent).toContain("server isn't answering");
  unmount();
});
