import { errorMessage } from "./errors";

const failure = (detail) => ({ message: "Request failed", response: { data: { detail } } });

test("shows server messages, first validation problem, and connection trouble", () => {
  expect(errorMessage(failure("Email already registered"))).toBe("Email already registered");
  expect(errorMessage(failure([{ msg: "Value error, Password must be at most 72 bytes long" }]))).toBe(
    "Password must be at most 72 bytes long"
  );
  expect(errorMessage({ message: "Network Error" })).toMatch(/can't be reached/);
  expect(errorMessage(undefined)).toMatch(/Something went wrong/);
});
