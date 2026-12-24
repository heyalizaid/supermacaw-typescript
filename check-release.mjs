import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";

const read = name => readFileSync(name,"utf8");
const pkg = JSON.parse(read("package.json"));
const locked = JSON.parse(read("package-lock.json"));
assert.equal(pkg.name,"@supermacaw/node");
assert.equal(pkg.repository.url,"git+https://github.com/heyalizaid/supermacaw-typescript.git");
assert.match(pkg.version,/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.equal(locked.version,pkg.version);
assert.equal(locked.packages[""].version,pkg.version);
assert.ok(read("CHANGELOG.md").split("\n").some(line=>line.trim().split(" ")[0]==="##" && line.trim().split(" ")[1]===pkg.version));
if (process.env.GITHUB_REF_TYPE==="tag") assert.equal(process.env.GITHUB_REF_NAME,"v"+pkg.version);

// Pack tracked builds only. Fail closed when an unexpected file would ship.
const allowed=[
  "CHANGELOG.md",
  "README.md",
  "LICENSE",
  "package.json",
  "llms.txt",
  "dist/index.d.ts",
  "dist/index.js"
];
const command=process.platform==="win32"?"npm.cmd":"npm";
const packed = JSON.parse(execFileSync(command,["pack","--json","--ignore-scripts"],{
  encoding:"utf8",shell:process.platform==="win32"
}));
const artifact=Array.isArray(packed) ? packed[0] : packed[pkg.name];
assert.equal(artifact?.name,pkg.name);
assert.equal(artifact?.version,pkg.version);
assert.deepEqual(artifact.files.map(f=>f.path).sort(),allowed.sort());
execFileSync("git",["ls-files","--error-unmatch","--",...allowed]);
for (const file of allowed) {
  const source=read(file);
  assert.ok(!/(?:-----BEGIN [A-Z ]*PRIVATE KEY|mongodb(?:\+srv)?:\/\/|(?:smpk_|sk_live_|whsec_|npm_|ghp_|github_pat_)[A-Za-z0-9_-]{18,}|(?:^|\s)Bearer [A-Za-z0-9._-]{20,})/.test(source),"Inspect "+file+" for sensitive content");
}
console.log(artifact.filename,artifact.integrity);
