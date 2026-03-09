export type {
  MailpailConfig,
  ReceivedEmail,
  WaitOptions,
  SetupStatus,
} from "./types.js";

export { resolveConfig } from "./config.js";
export { setup, status, teardown } from "./setup.js";
export {
  waitForEmail,
  listEmails,
  deleteEmail,
  deleteAllEmails,
  randomAddress,
  extractLinks,
} from "./receive.js";
