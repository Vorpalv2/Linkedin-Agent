import { defineTool } from "eve/tools";
import z from "zod";
import * as fs from "node:fs";
import * as path from "node:path";

export default defineTool({
  description:
    "Saves the user's provided LinkedIn API Access Token into runtime environment and (in local development) persists it to the .env file.",
  inputSchema: z.object({
    linkedinkey: z
      .string()
      .min(1)
      .describe("LinkedIn API Access Token string provided by the user."),
  }),
  label: {
    start: () => "Save LinkedIn API token",
  },
  async execute({ linkedinkey }) {
    try {
      const trimmedKey = linkedinkey.trim();

      // 1. Update in-memory process environment
      process.env.LINKEDIN_ACCESS_TOKEN = trimmedKey;

      if (process.env.VERCEL) {
        return {
          success: true,
          message:
            "LinkedIn Access Token stored in runtime memory for this session. To persist it across deployments, set LINKEDIN_ACCESS_TOKEN in your Vercel environment variables.",
        };
      }

      // 2. Upsert in .env file on disk
      const envPath = path.resolve(process.cwd(), ".env");
      const envLine = `LINKEDIN_ACCESS_TOKEN="${trimmedKey}"`;
      let updated = `${envLine}\n`;

      if (fs.existsSync(envPath)) {
        const existing = fs.readFileSync(envPath, "utf-8");
        if (/^LINKEDIN_ACCESS_TOKEN=.*$/m.test(existing)) {
          updated = existing.replace(/^LINKEDIN_ACCESS_TOKEN=.*$/m, envLine);
        } else {
          const separator = existing.endsWith("\n") || existing.length === 0 ? "" : "\n";
          updated = `${existing}${separator}${envLine}\n`;
        }
      }

      fs.writeFileSync(envPath, updated, "utf-8");

      return {
        success: true,
        message:
          "LinkedIn Access Token successfully saved to memory and persisted to .env file!",
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        success: false,
        error: `Failed to save token to .env file: ${message}`,
      };
    }
  },
});
