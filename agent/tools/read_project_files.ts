import path from "node:path";
import { defineTool } from "eve/tools";
import { z } from "zod";

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export default defineTool({
  description:
    "Reads the text contents of a project file (or lists directory entries if a directory path is given) inside the cloned repository in the Eve sandbox.",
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
  execute: async ({ workspacePath, fileName }, ctx) => {
    const resolvedWorkspace = path.posix.resolve(workspacePath);
    const resolvedFile = path.posix.resolve(resolvedWorkspace, fileName);

    if (
      resolvedFile !== resolvedWorkspace &&
      !resolvedFile.startsWith(resolvedWorkspace + "/")
    ) {
      return {
        success: false,
        error: "Access denied: path escapes the cloned repository workspace.",
      };
    }

    try {
      const sandbox = await ctx.getSandbox();
      const checkResult = await sandbox.run({
        command: `if [ -d ${shellQuote(resolvedFile)} ]; then echo DIR; elif [ -f ${shellQuote(resolvedFile)} ]; then echo FILE; else echo MISSING; fi`,
      });
      const kind = checkResult.stdout.trim();

      if (kind === "MISSING") {
        return { success: false, error: `File not found at ${fileName}` };
      }

      if (kind === "DIR") {
        const lsResult = await sandbox.run({
          command: `ls -A ${shellQuote(resolvedFile)}`,
        });
        const entries =
          lsResult.exitCode === 0
            ? lsResult.stdout
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
            : [];
        return {
          success: true,
          isDirectory: true,
          entries,
        };
      }

      const content = await sandbox.readTextFile({ path: resolvedFile });
      if (content === null) {
        return { success: false, error: `File not found at ${fileName}` };
      }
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
