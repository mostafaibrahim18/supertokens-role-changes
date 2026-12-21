// Prints aligned, coloured tables for the terminal. Set NO_COLOR=1 to turn colours off.
const useColor = !process.env.NO_COLOR && process.stdout.isTTY !== false;

const code = (n: number) => (s: string) => (useColor ? `\x1b[${n}m${s}\x1b[0m` : s);
export const c = {
  bold: code(1),
  dim: code(2),
  red: code(31),
  green: code(32),
  yellow: code(33),
  cyan: code(36),
};

// Visible length, ignoring colour codes.
const visible = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
const pad = (s: string, w: number) => s + " ".repeat(Math.max(0, w - visible(s)));

export type Cell = string | number;
export type Colorize = (value: string, row: Cell[], col: number) => string;

export function printTable(title: string, headers: string[], rows: Cell[][], colorize?: Colorize) {
  const text = rows.map((r) => r.map((v) => String(v)));
  const widths = headers.map((h, i) => Math.max(h.length, ...text.map((r) => r[i].length)));
  const line = (cells: string[]) => cells.map((cell, i) => pad(cell, widths[i])).join("   ");
  console.log("\n" + c.bold(title));
  console.log(c.bold(line(headers)));
  console.log(c.dim(widths.map((w) => "─".repeat(w)).join("   ")));
  text.forEach((r, ri) => console.log(line(r.map((v, ci) => (colorize ? colorize(v, rows[ri], ci) : v)))));
}

// Status colours for a demoted user's request: any 2xx means the stale role still works.
export function statusColor(status: string, demoted: boolean): string {
  if (!/^\d{3}$/.test(status)) return status;
  if (status.startsWith("2")) return demoted ? c.red(status) : status;
  return demoted ? c.green(status) : c.yellow(status);
}

// Markdown version of the same table, for the results files.
export function markdownTable(headers: string[], rows: Cell[][]): string {
  return [
    `| ${headers.join(" | ")} |`,
    `|${headers.map(() => "---").join("|")}|`,
    ...rows.map((r) => `| ${r.map((v) => String(v)).join(" | ")} |`),
  ].join("\n");
}
