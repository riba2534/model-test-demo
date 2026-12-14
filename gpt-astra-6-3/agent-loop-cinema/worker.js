// The published manifest is an allowlist. Requests never provide raw R2 keys.
export function parseRange(header,size){
  if(!header)return null
  const match=/^bytes=(\d*)-(\d*)$/i.exec(header.trim())
  if(!match||(!match[1]&&!match[2]))return false
  let start=Number(match[1]),end=match[2]?Math.min(Number(match[2]),size-1):size-1
  if(!match[1]){
    start=Math.max(0,size-Number(match[2]))
    end=size-1
  }
  if(start>end||start>=size)return false
  return {offset:start,length:end-start+1}
}
export function serve({pages,videos,revision}){
  return {async fetch(req,env){
    const path=new URL(req.url).pathname
    const head=req.method==='HEAD'
    if(!head&&req.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})
    const h=new Headers({
      'X-Content-Type-Options':'nosniff',
      'X-Revision':revision,
      'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'"
    })
    if(Object.hasOwn(pages,path)){
      const [mime,data]=pages[path]
      h.set('Content-Type',mime)
      h.set('Cache-Control','public, no-transform, max-age=0, must-revalidate')
      h.set('ETag','"'+revision+'"')
      if(req.headers.get('If-None-Match')===h.get('ETag'))return new Response(null,{status:304,headers:h})
      const length=data.length/4*3-(data.endsWith('==')?2:data.endsWith('=')?1:0)
      h.set('Content-Length',String(length))
      let bytes=null
      if(!head){
        const str=atob(data)
        bytes=new Uint8Array(length)
        for(let i=0;i<length;i++)bytes[i]=str.charCodeAt(i)
      }
      return new Response(bytes,{headers:h})
    }
    if(!Object.hasOwn(videos,path))return new Response('Not found',{status:404,headers:h})
    const {key,bytes,sha}=videos[path]
    h.set('Accept-Ranges','bytes')
    h.set('ETag','"'+sha+'"')
    h.set('Content-Type','video/mp4')
    h.set('Cache-Control','public,max-age=3600,no-transform')
    if(req.headers.get('If-None-Match')===h.get('ETag'))return new Response(null,{status:304,headers:h})
    const prior=req.headers.get('If-Range')
    const range=prior&&prior!==h.get('ETag')?null:parseRange(req.headers.get('Range'),bytes)
    if(range===false){
      h.set('Content-Range','bytes */'+bytes)
      return new Response(null,{status:416,headers:h})
    }
    if(range)h.set('Content-Range','bytes '+range.offset+'-'+(range.offset+range.length-1)+'/'+bytes)
    h.set('Content-Length',String(range?.length||bytes))
    const obj=head?null:await env.FILM.get(key,range?{range}:{})
    if(!head&&!obj)return new Response('Video unavailable',{status:503})
    return new Response(obj?.body||null,{status:range?206:200,headers:h})
  }}
}
