import React,{useEffect,useRef,useState} from 'react'
import 'ace-builds/src-min-noconflict/ace'
import 'ace-builds/src-min-noconflict/mode-javascript'
import 'ace-builds/src-min-noconflict/theme-github_dark'
import 'ace-builds/src-min-noconflict/ext-searchbox'
import {FolderOpen, PanelLeft, ChevronDown, FileCode2} from 'lucide-react'
export default function Editor({files,onChange,run,saveLabel}){
  const [name,choose]=useState('index.js'),[open,toggle]=useState(true)
  const host=useRef(null),editor=useRef(null),sessions=useRef({}),onRun=useRef(run)
  onRun.current=run
  useEffect(()=>{
    const ace=window.ace
    const ed=editor.current=ace.edit(host.current)
    ed.setTheme('ace/theme/github_dark')
    ed.setOptions({fontFamily:'Consolas, "Liberation Mono", monospace',fontSize:14,showPrintMargin:false,
      highlightActiveLine:true,showFoldWidgets:true,scrollPastEnd:0.12,displayIndentGuides:true,animatedScroll:false})
    for(const [path,content] of Object.entries(files.current)){
      const s=ace.createEditSession(content)
      s.setUseWorker(false)
      s.setMode('ace/mode/javascript')
      s.setTabSize(2);s.setUseSoftTabs(true);s.setUseWrapMode(true)
      s.on('change',()=>onChange(path,s.getValue()))
      sessions.current[path]=s
    }
    ed.commands.addCommand({name:'run',bindKey:{win:'Ctrl-Enter',mac:'Command-Enter'},exec:()=>onRun.current()})
    ed.renderer.setPadding(14);ed.renderer.setScrollMargin(12,12)
    const resize=new ResizeObserver(()=>ed.resize())
    resize.observe(host.current)
    return()=>{resize.disconnect();ed.destroy();Object.values(sessions.current).forEach(s=>s.destroy())}
  },[])
  useEffect(()=>{editor.current.setSession(sessions.current[name]);editor.current.focus()},[name])
  return <section className="pane editor-pane">
    <div className="panel-title"><span><FolderOpen/>Workspace</span><small>{saveLabel}</small></div>
    <div className="editor-wrap">
      {open&&<div className="explorer"><div><ChevronDown size={13}/>PROJECT</div>
        {Object.keys(files.current).map(f=><button key={f} title={f} className={name===f?'active':''} onClick={()=>choose(f)}><b>JS</b><span>{f}</span></button>)}</div>}
      <div className="filearea"><div className="edhead"><button className="icon" aria-label="Toggle file explorer" onClick={()=>toggle(!open)}><PanelLeft/></button>
        <span><FileCode2 size={14}/>{name}</span></div>
        <div ref={host} className="ace-host" aria-label="Code editor"/>
      </div>
    </div>
  </section>
}
