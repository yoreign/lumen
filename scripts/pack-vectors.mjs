// Optional source reproducibility tool. The app and the normal build use the
// checked-in result and never contact a model registry. See docs/models.md.
import {strict as assert} from 'node:assert'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

const source=process.argv[2]
assert(source,'Pass the local directory containing the pinned Potion source files.')
function checked(name,digest){
  const file=readFileSync(join(source,name))
  assert.equal(createHash('sha256').update(file).digest('hex'),digest,'Unexpected source '+name)
  return file
}
const raw=checked('model.safetensors','f95ffde02ad06f63ae38eb9d400038cd5ccaf8411ec3cb650c6025113f96cbb8')
const tokens=checked('vocab.txt','1394523a67ddd404a825428018c0582a6998bcfa044ecbcbf1f4d71adb94c61c')
const end=8+Number(raw.readBigUInt64LE())
const {embeddings}=JSON.parse(raw.toString('utf8',8,end))
assert.equal(embeddings.dtype,'F32')
const [count,width]=embeddings.shape
assert.deepEqual([count,width],[29528,64])
assert.deepEqual(embeddings.data_offsets,[0,count*width*4])
assert.equal(raw.length,end+count*width*4)
assert.equal(tokens.toString().trimEnd().split('\n').length,count)

// Signed eight-bit weights, each token with its own positive float scale.
// Preserve relative token weights when pooling across a passage.
const scales=Buffer.alloc(count*4)
const weights=Buffer.alloc(count*width)
let error=0,power=0
for(let r=0;r<count;r++){
  const row=Array.from({length:width},(_,j)=>raw.readFloatLE(end+4*(r*width+j)))
  const unit=Math.fround(Math.max(...row.map(Math.abs))/127)
  assert(Number.isFinite(unit)&&unit>0)
  scales.writeFloatLE(unit,r*4)
  row.forEach((v,i)=>{
     const q=Math.round(v/unit)
     weights.writeInt8(q,r*width+i)
     error+=(v-q*unit)**2
     power+=v*v
  })
}
assert(Math.sqrt(error/power)<0.01)
const header=Buffer.alloc(16)
header.write('LMV1')
header.writeUInt32LE(count,4)
header.writeUInt32LE(width,8)
header.writeUInt32LE(tokens.length,12)
const binary=Buffer.concat([header,scales,weights,tokens])
writeFileSync(process.argv[3]??'public/potion-en-v1.bin',binary)
console.log('Packed bytes',binary.byteLength,'relative RMS error',Math.sqrt(error/power))
console.log(createHash('sha256').update(binary).digest('hex'))
