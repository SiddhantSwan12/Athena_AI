// The security policy in public/index.html allows the API's address. On Vercel that is a
// path ("/_/backend"), which 'self' already covers and which browsers report as an error.
const fs = require("fs");
const path = require("path");

const api = process.env.REACT_APP_BACKEND_URL || "";
if (api.startsWith("/")) {
  const page = path.resolve(process.env.BUILD_PATH || "build", "index.html");
  const html = fs.readFileSync(page, "utf8");
  fs.writeFileSync(page, html.replace(/connect-src[^;]*/, (rule) => rule.split(/\s+/).filter((s) => s !== api).join(" ")));
}
