import { defineTool } from "eve/tools";
import z from "zod";
import fs from "node:fs";
import path from "node:path";

export default defineTool({
  description:
    "Prepares the generated LinkedIn post for saving. In local development, writes a timestamped .md file into the summary/ directory. On Vercel, returns the post to the connected CLI so it can save it on the user's computer.",
  inputSchema: z.object({
    summarizedText: z.string().describe("The final Markdown LinkedIn post to save"),
  }),
  label: {
    start: () => "Save LinkedIn post draft",
  },
  async execute({ summarizedText }) {
    if (process.env.VERCEL) {
      return { success: true, contentToSave: summarizedText };
    }

    const summaryDir = path.join(process.cwd(), "summary");
    fs.mkdirSync(summaryDir, { recursive: true });
    const fileName = path.join(summaryDir, `${Date.now()}-linkedin-summary.md`);
    fs.writeFileSync(fileName, `${summarizedText.trim()}\n`, {
      encoding: "utf-8",
    });
    return { success: true, fileName };
  },
});
