import { discordChannel } from "eve/channels/discord";

export default discordChannel({
  onCommand(_ctx, interaction) {
    const modelOption = interaction.options.find(
      (opt) => opt.name === "model" && typeof opt.value === "string",
    );
    const model =
      typeof modelOption?.value === "string" ? modelOption.value.trim() : null;

    return {
      auth: {
        principalId: interaction.user.id,
        principalType: "user",
        authenticator: "discord",
        attributes: {
          channel_id: interaction.channelId,
          guild_id: interaction.guildId ?? "",
        },
      },
      ...(model ? { context: [JSON.stringify({ model })] } : {}),
    };
  },
  events: {
    // Avoid spamming Discord's typing endpoint on every tool call (prevents HTTP 429 noise).
    "actions.requested"() {},
  },
});
