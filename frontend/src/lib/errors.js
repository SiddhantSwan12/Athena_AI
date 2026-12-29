// FastAPI sends `detail` as text for its own errors, and as a list of problems
// when a field fails validation.
export function errorMessage(err, fallback = "Something went wrong. Please try again.") {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) {
    return detail[0].msg.replace(/^Value error, /, "");
  }
  if (err?.message === "Network Error") return "Athena can't be reached right now.";
  if (err?.code === "ECONNABORTED") return "Athena took too long to answer. Please try again.";
  if (err?.response) return fallback;
  return err?.message || fallback;
}
