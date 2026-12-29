import { act } from "react";
import { chatApi } from "../lib/api";
import { mount, settle } from "../testUtils";
import { useChat } from "./useChat";

jest.mock("../lib/api", () => ({ chatApi: { stream: jest.fn() } }));

let chat;
const Probe = () => {
  chat = useChat();
  return null;
};
const start = () => mount(<Probe />);

beforeEach(() => {
  // No animation: text is shown as soon as it arrives.
  window.matchMedia = () => ({ matches: true });
});

const answers = (text, id = "c1") => async (_payload, handlers) => {
  handlers.onMeta({ vertical: "health", sources: [{ id: "s", content: text }] });
  handlers.onToken({ text });
  return { answer: text, conversation_id: id };
};

test("a question is answered and the next one continues the conversation", async () => {
  const { unmount } = start();
  chatApi.stream.mockImplementation(answers("Seven hours."));
  let id;
  await act(async () => { id = await chat.send({ query: "How long?" }); });
  expect(id).toBe("c1");
  expect(chat.messages.map((m) => m.content)).toEqual(["How long?", "Seven hours."]);
  expect(chat.messages[1].isStreaming).toBe(false);

  await act(async () => { await chat.send({ query: "Why?" }); });
  expect(chatApi.stream.mock.calls.at(-1)[0].conversation_id).toBe("c1");
  unmount();
});

test("a failed question stays, says why, and can be sent again", async () => {
  const { unmount } = start();
  chatApi.stream.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await act(async () => { await chat.send({ query: "How long?" }); });
  expect(chat.messages).toHaveLength(1);
  expect(chat.messages[0].error).toBeTruthy();
  expect(chat.isLoading).toBe(false);

  chatApi.stream.mockImplementation(answers("Seven hours."));
  await act(async () => { await chat.send(chat.messages[0].request); });
  expect(chat.messages.map((m) => m.content)).toEqual(["How long?", "Seven hours."]);
  unmount();
});

const untilStopped = (text) => (_payload, handlers, _attachment, signal) =>
  new Promise((_resolve, reject) => {
    handlers.onMeta({ sources: [] });
    if (text) handlers.onToken({ text });
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
  });

test("stopping keeps what was written", async () => {
  const { unmount } = start();
  chatApi.stream.mockImplementation(untilStopped("Half an"));
  act(() => { chat.send({ query: "How long?" }); });
  await settle();
  expect(chat.isLoading).toBe(true);
  act(() => chat.stop());
  await settle();
  expect(chat.isLoading).toBe(false);
  expect(chat.messages[1]).toMatchObject({ content: "Half an", stopped: true, isStreaming: false });
  unmount();
});

test("an answer that arrives after its chat was left is not shown in the next one", async () => {
  const { unmount } = start();
  let finish;
  chatApi.stream.mockImplementation((_payload, handlers) => {
    handlers.onMeta({ sources: [] });
    return new Promise((resolve) => { finish = resolve; });
  });
  let result;
  act(() => { result = chat.send({ query: "Old question" }); });
  await settle();
  act(() => chat.hydrate({ id: "other", messages: [{ id: "m", role: "user", content: "Other chat" }] }));
  finish({ answer: "Old answer", conversation_id: "old" });
  await settle();
  expect(await result).toBeNull();
  expect(chat.messages.map((m) => m.content)).toEqual(["Other chat"]);
  expect(chat.conversationId).toBe("other");
  unmount();
});
