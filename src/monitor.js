// Sample only our four colored marker dots locally. Screen frames never leave the device.
export function observeMarker(stream,node,notify){
  if(!stream||!node)return
  const track=stream.getVideoTracks()[0]
  if(track?.getSettings().displaySurface!=='browser'){
    notify('capture_unavailable')
    return
  }
  const video=document.createElement('video')
  video.muted=true
  video.playsInline=true
  video.srcObject=stream
  const canvas=document.createElement('canvas')
  canvas.width=4;canvas.height=1
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  let last='',misses=0,closed=false
  function report(status){
    if(!closed&&status!==last){last=status;notify(status)}
  }
  function sample(){
    if(closed||document.hidden||!node.isConnected||track.readyState!=='live'||track.muted)return
    if(!ctx||!video.videoWidth||!video.videoHeight){report('capture_unavailable');return}
    const rect=node.getBoundingClientRect()
    if(!rect.width)return
    const x=video.videoWidth/window.innerWidth,y=video.videoHeight/window.innerHeight
    try{
      const matches=['blue','green','blue','green'].every((color,i)=>{
        const cx=(rect.left+(i+0.5)*rect.width/4)*x,cy=(rect.top+rect.height/2)*y
        ctx.drawImage(video,cx-1,cy-1,2,2,i,0,1,1)
        const [r,g,b]=ctx.getImageData(i,0,1,1).data
        return color==='blue'?b-r>60&&b-g>60:g-r>60&&g-b>15
      })
      ctx.clearRect(0,0,4,1)
      misses=matches?0:misses+1
      if(matches)report('capture_verified')
      if(misses>=3)report('capture_mismatch')
    }catch{report('capture_unavailable')}
  }
  video.play().catch(()=>report('capture_unavailable'))
  const timer=setInterval(sample,4200)
  return ()=>{closed=true;clearInterval(timer);video.pause();video.srcObject=null}
}
