import { discordChannel } from "eve/channels/discord";

export default discordChannel({
  events: {
    // Avoid spamming Discord's typing endpoint on every tool call (prevents HTTP 429 noise).
    "actions.requested"() {},
  },
});
