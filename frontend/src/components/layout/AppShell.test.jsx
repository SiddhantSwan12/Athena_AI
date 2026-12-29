import { groupByAge } from "./AppShell";

jest.mock("../../lib/api", () => ({ convosApi: {}, authApi: {}, healthApi: {} }));

test("chats are grouped by the reader's own calendar days", () => {
  const now = new Date(2026, 5, 15, 9, 0);
  const at = (id, ...when) => ({ id, updated_at: new Date(...when).toISOString() });
  const groups = groupByAge(
    [at("a", 2026, 5, 15, 0, 5), at("b", 2026, 5, 14, 23, 55), at("c", 2026, 5, 10), at("d", 2026, 3, 1)],
    now
  );
  expect(groups.map(([name, list]) => [name, list.map((c) => c.id)])).toEqual([
    ["Today", ["a"]],
    ["Yesterday", ["b"]],
    ["Last 7 days", ["c"]],
    ["Earlier", ["d"]],
  ]);
});
