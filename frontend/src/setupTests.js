// react-router 7 needs these at import time, and Create React App's jsdom lacks them.
import { TextDecoder, TextEncoder } from "util";

Object.assign(globalThis, { TextDecoder, TextEncoder });
