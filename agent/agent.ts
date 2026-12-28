import { defineAgent } from "eve";
export default defineAgent({
  model: "mistral/mistral-5-nano",
  // modelContextWindowTokens: 1000000,
  // modelOptions: {
  //   providerOptions: {
  //     gateway: {
  //       secondaryModel: "moonshotai/kimi-k3",
  //       primaryModel: "anthropic/claude-sonnet-4.5",
  //     },
  //   },
  // },
});
