"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { gzipSync } = require("node:zlib");
const target = require("./family-demo-target.cjs").readTarget();
const root = path.resolve(__dirname, "..");
const sources = [
  "seed-family-demo.cjs",
  "verify-family-demo.cjs",
  "seed-family-demo.test.cjs",
  "seed-family-demo.integration.cjs",
  "schema.prisma",
];
const files = Object.fromEntries(
  sources.map((name) => [
    name,
    fs.readFileSync(path.join(root, "apps/nestjs-core/prisma", name), "utf8"),
  ]),
);
files["family-demo-remote.sh"] = fs.readFileSync(
  path.join(__dirname, "family-demo-remote.sh"),
  "utf8",
);
const payload = gzipSync(Buffer.from(JSON.stringify(files))).toString("base64");
const command = [
  "set -eu",
  "umask 077",
  "run_dir=$(mktemp -d /opt/findkids-be/demo-20261208-XXXXXX)",
  `printf '%s' '${payload}' | base64 -d | python3 -c 'import sys,gzip,json,pathlib; root=pathlib.Path(sys.argv[1]); files=json.loads(gzip.decompress(sys.stdin.buffer.read())); assert all("/" not in n and "\\\\" not in n and n not in [".",".."] for n in files); [(root/n).write_text(v) for n,v in files.items()]' "$run_dir"`,
  `bash "$run_dir/family-demo-remote.sh" "$run_dir" ${target.shellArgs}`,
].join("\n");
const output = path.resolve(
  target.output || path.join(root, "outputs/family-demo-ssm.json"),
);
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, JSON.stringify({ commands: [command] }), {
  mode: 0o600,
});
fs.writeFileSync(
  output.replace(/\.json$/, "") + "-command.txt",
  command + "\n",
  { mode: 0o600 },
);
console.log(
  `Prepared reviewed SSM parameter file (${Buffer.byteLength(command)} bytes).`,
);
