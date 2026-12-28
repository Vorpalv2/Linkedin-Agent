import { defineTool } from "eve/tools";
import { z } from "zod";
import * as fs from "node:fs";
import * as path from "node:path";

export default defineTool({
  description:
    "Reads the text contents of a project file (or lists directory entries if a directory path is given) within the cloned sandbox.",
  inputSchema: z.object({
    workspacePath: z
      .string()
      .describe("The workspace path returned by the clone_repo tool."),
    fileName: z
      .string()
      .describe(
        "The relative path of the file or directory to read (e.g., 'package.json', 'src', or 'src/index.ts').",
      ),
  }),
  label: {
    start: ({ fileName }) => `Read ${fileName}`,
  },
  execute: async ({
    workspacePath,
    fileName,
  }: {
    workspacePath: string;
    fileName: string;
  }) => {
    const resolvedWorkspace = path.resolve(workspacePath);
    const resolvedFile = path.resolve(resolvedWorkspace, fileName);

    if (
      resolvedFile !== resolvedWorkspace &&
      !resolvedFile.startsWith(resolvedWorkspace + path.sep)
    ) {
      return {
        success: false,
        error: "Access denied: path escapes the cloned repository workspace.",
      };
    }

    try {
      if (!fs.existsSync(resolvedFile)) {
        return { success: false, error: `File not found at ${fileName}` };
      }

      const stat = fs.statSync(resolvedFile);
      if (stat.isDirectory()) {
        const entries = fs.readdirSync(resolvedFile);
        return {
          success: true,
          isDirectory: true,
          entries,
        };
      }

      const content = fs.readFileSync(resolvedFile, "utf-8");
      return {
        success: true,
        content: content.slice(0, 15000),
        truncated: content.length > 15000,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { success: false, error: message };
    }
  },
});
