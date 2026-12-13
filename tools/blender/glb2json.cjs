// Convert binary .glb files to self-contained glTF JSON (.gltf.json) with the buffer embedded as a data URI.
const fs = require('fs'), path = require('path');
const [src, dst] = process.argv.slice(2);
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src).filter((f) => f.endsWith('.glb'))) {
  const b = fs.readFileSync(path.join(src, f));
  let o = 12, json, bin;
  while (o < b.length) {
    const len = b.readUInt32LE(o), type = b.readUInt32LE(o + 4), chunk = b.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8')); else if (type === 0x004e4942) bin = chunk;
    o += 8 + len;
  }
  if (bin) json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
  fs.writeFileSync(path.join(dst, f.replace(/\.glb$/, '.gltf.json')), JSON.stringify(json));
}
