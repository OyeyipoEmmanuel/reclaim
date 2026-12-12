/** One realm function call, as Deposit Guard dry-runs it. */
export type ParsedCall = { pkgPath: string; func: string; args: string[]; send?: string };

/** Split a shell command into words, honouring single and double quotes. */
function words(s: string): string[] {
  const out: string[] = [];
  const re = /"((?:\\.|[^"\\])*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, "$1") : (m[2] ?? m[3]));
  return out;
}

function fromGnokey(s: string): ParsedCall[] | null {
  if (!/maketx\s+call/.test(s)) return null;
  const w = words(s.replace(/\\\n/g, " "));
  const c: ParsedCall = { pkgPath: "", func: "", args: [] };
  for (let i = 0; i < w.length; i++) {
    const flag = w[i].replace(/^--?/, "");
    const next = w[i + 1];
    if (flag === "pkgpath" && next) c.pkgPath = w[++i];
    else if (flag === "func" && next) c.func = w[++i];
    else if (flag === "args" && next !== undefined) c.args.push(w[++i]);
    else if (flag === "send" && next) c.send = w[++i];
  }
  return c.pkgPath && c.func ? [c] : null;
}

/** gnoweb "$help" links: https://host/r/demo/board$help&func=Post&title=hi&body=there */
function fromLink(s: string): ParsedCall[] | null {
  const t = s.trim();
  const m = t.match(/^(?:https?:\/\/[^/]+|gno\.land)?(\/[rp]\/[^$?#\s]+)\$help(?:&|\?)(.*)$/);
  if (!m) return null;
  const params = new URLSearchParams(m[2]);
  const func = params.get("func");
  if (!func) return null;
  const args: string[] = [];
  params.forEach((v, k) => {
    if (k !== "func" && k !== ".send") args.push(v);
  });
  return [{ pkgPath: `gno.land${m[1]}`, func, args, send: params.get(".send") ?? undefined }];
}

/** A transaction as JSON (amino or proto-JSON): every /vm.m_call message in it. */
function fromJson(s: string): ParsedCall[] | null {
  let o: unknown;
  try {
    o = JSON.parse(s);
  } catch {
    return null;
  }
  const msgs = ((o as { msg?: unknown[]; messages?: unknown[]; tx?: { msg?: unknown[] } }).msg ??
    (o as { messages?: unknown[] }).messages ??
    (o as { tx?: { msg?: unknown[] } }).tx?.msg ??
    []) as Record<string, unknown>[];
  const calls = msgs
    .filter((m) => String(m["@type"] ?? m.type ?? "").includes("m_call"))
    .map((m) => {
      const v = (m.value as Record<string, unknown>) ?? m;
      return {
        pkgPath: String(v.pkg_path ?? v.pkgPath ?? ""),
        func: String(v.func ?? ""),
        args: Array.isArray(v.args) ? (v.args as unknown[]).map(String) : [],
        send: v.send ? String(v.send) : undefined,
      };
    })
    .filter((c) => c.pkgPath && c.func);
  return calls.length ? calls : null;
}

/** Reads a pasted gnokey command, gnoweb link or JSON transaction. Returns null if it's none of those. */
export function parsePasted(s: string): ParsedCall[] | null {
  const t = s.trim();
  if (!t) return null;
  return fromJson(t) ?? fromGnokey(t) ?? fromLink(t);
}
