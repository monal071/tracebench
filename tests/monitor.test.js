import test from 'node:test'
import assert from 'node:assert/strict'
import {observeMarker} from '../src/monitor.js'

test('non-tab shares never attempt to read pixels',()=>{
  const states=[]
  const stream={getVideoTracks:()=>[{getSettings:()=>({displaySurface:'window'})}]}
  observeMarker(stream,{},s=>states.push(s))
  assert.deepEqual(states,['capture_unavailable'])
})
test('local marker checks tolerate transient misses, suspend when hidden and release the video',t=>{
  const states=[]
  let sample,match=true,read=0,paused=false
  const track={readyState:'live',muted:false,getSettings:()=>({displaySurface:'browser'})}
  const stream={getVideoTracks:()=>[track]}
  const node={isConnected:true,getBoundingClientRect:()=>({width:32,height:10,left:20,top:16})}
  const video={videoWidth:1440,videoHeight:900,play:async()=>{},pause(){paused=true}}
  const ctx={drawImage(){},clearRect(){},getImageData(i){
    read++
    return {data:match?(i%2?[7,199,120]:[72,41,237]):[0,0,0]}
  }}
  const canvas={getContext:()=>ctx}
  globalThis.document={hidden:false,createElement:k=>k==='video'?video:canvas}
  globalThis.window={innerWidth:1440,innerHeight:900}
  t.after(()=>{delete globalThis.document;delete globalThis.window})
  t.mock.method(globalThis,'setInterval',f=>{sample=f;return 123})
  t.mock.method(globalThis,'clearInterval',id=>assert.equal(id,123))
  const dispose=observeMarker(stream,node,s=>states.push(s))
  sample()
  assert.deepEqual([canvas.width,canvas.height,read],[4,1,4])
  document.hidden=true;sample();document.hidden=false
  track.muted=true;sample();track.muted=false
  assert.equal(read,4)
  match=false;sample();sample()
  assert.deepEqual(states,['capture_verified'])
  sample();sample();match=true;sample()
  assert.deepEqual(states,['capture_verified','capture_mismatch','capture_verified'])
  dispose()
  const before=read
  sample()
  assert.ok(paused&&video.srcObject===null)
  assert.equal(read,before)
})
