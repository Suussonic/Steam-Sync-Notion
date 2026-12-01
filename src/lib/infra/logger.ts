/**
 * Sync logger — writes a timestamped log file under /logs/ in the project root.
 * Import syncLog() anywhere to append a line. Call initSyncLog() once at the
 * start of a sync run and closeSyncLog() at the end.
 */

import * as fs from "fs";
import * as os from "os";
import * as path from "path";

let _stream: fs.WriteStream | null = null;
let _logPath: string | null = null;

/** Opens a log file in the first writable location: ./logs, then the temp dir. Null when none is writable. */
function openLogFile(fileName: string): { stream: fs.WriteStream; file: string } | null {
  for (const dir of [path.join(process.cwd(), "logs"), path.join(os.tmpdir(), "steam-sync-notion-logs")]) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, fileName);
      const stream = fs.createWriteStream(file, { flags: "a", encoding: "utf8" });
      // A write error (read-only or full disk) must never crash the sync: fall back to stdout only
      stream.on("error", () => {
        if (_stream === stream) _stream = null;
      });
      return { stream, file };
    } catch {
      // Read-only location (serverless hosting): try the next one
    }
  }
  return null;
}

/** Creates a new log file and returns its absolute path, or null when logs only go to stdout. */
export function initSyncLog(): string | null {
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const opened = openLogFile(`sync-${ts}.log`);
  _stream = opened?.stream ?? null;
  _logPath = opened?.file ?? null;
  _writeLine(`${"=".repeat(70)}`);
  _writeLine(`SYNC DÉMARRÉ  ${new Date().toISOString()}`);
  _writeLine(`${"=".repeat(70)}`);
  return _logPath;
}

/** Appends a line to the current log file (and echoes to stdout). */
export function syncLog(msg: string): void {
  _writeLine(msg);
}

/** Closes the current log file stream. */
export function closeSyncLog(): void {
  if (_stream) {
    _writeLine(`${"=".repeat(70)}`);
    _writeLine(`SYNC TERMINÉ  ${new Date().toISOString()}`);
    _writeLine(`${"=".repeat(70)}`);
    _stream.end();
    _stream = null;
    _logPath = null;
  }
}

/** Returns the active log file path, or null if no sync is running. */
export function getLogPath(): string | null {
  return _logPath;
}

function _writeLine(msg: string): void {
  const line = `[${new Date().toISOString()}] ${msg}\n`;
  _stream?.write(line);
  // Also print to server stdout so it appears in `next dev` terminal
  process.stdout.write(line);
}
