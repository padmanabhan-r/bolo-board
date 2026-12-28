/** Every address that opens a page. The server answers anything else with "not found", and the page says so. */
const PAGES = new Set(["/", "/interview", "/interview/live", "/sessions", "/progress", "/files", "/you", "/privacy"]);
export const isPage = (path: string) => PAGES.has(path) || /^\/s\/[\w-]{36}$/.test(path);
