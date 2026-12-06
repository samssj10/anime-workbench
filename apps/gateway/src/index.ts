import { handleRequest } from "./handler";

// Workers require a default export; this is the only place the gateway uses one.
export default {
  fetch(request: Request): Response {
    return handleRequest(request);
  },
};
