import '@fontsource/barlow-condensed/latin-800.css'
import '@fontsource/space-grotesk/latin-500.css'
import './style.css'
import {createClient} from '@supabase/supabase-js'
import QR from 'qrcode'

const $ = s => document.querySelector(s)
const params = new URLSearchParams(location.search)
const room = /^[a-z0-9-]{1,40}$/.test(params.get('room') || '') ? params.get('room') : 'cdmx'
const host = params.has('host') || (!params.has('play') && matchMedia('(min-width: 850px) and (pointer:fine)').matches)
const link = location.origin+'/?play&room='+room
document.body.className = host ? 'host' : 'mobile'
$('#mode').href = host ? link : '/?host&room='+room
$('#mode').textContent = host ? 'JUGAR AQUÍ ↗' : 'VER TABLERO ↗'
if(host){
  $('#invite').hidden=false
  QR.toCanvas($('canvas'),link,{width:420,margin:4})
  $('#copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(link);$('#copy').textContent='Enlace copiado ✓'}
    catch{prompt('Enlace de juego',link)}
  }
}
const names=['','Triángulo','Círculo','Rombo']
const glyph=['','<path d="M50 10 94 87H6Z"/>','<circle cx="50" cy="50" r="39"/>','<path d="M50 5 92 50 50 95 8 50Z"/>']
function card(n,i,locked,selected){
  return `<button class="card c${n} ${selected?'chosen':''}" data-slot="${i+1}" ${locked?'disabled':''}>
  <small>0${n} <span>${selected?'✓':'✦'}</span></small>
  <svg viewBox="0 0 100 100" aria-hidden="true">${glyph[n]}</svg>${names[n]}</button>`
}
let state, busy=false, live=false, queued=false, pending=null
function draw(s){
  const done=s?.won!=null
  document.body.classList.toggle('win',s?.won===true)
  const headline=done ? (s.won?'¡Victoria!':'KORA resistió') :
    !s?.paired ? (host ? (s?'Falta un jugador':'Sala abierta'):'Buscando pareja…') :
    host ? 'Duelo en curso' : s.mine ? 'Carta sellada' : 'Elige una carta'
  const sub=done ? (host?'JUGADOR 1　 /　 JUGADOR 2':'TÚ　 /　 TU PAREJA') :
    !s?.paired ? (host?'ESPERANDO PAREJA':'EN FILA · 1 DE 2') :
    host ? Number(s.ready_a)+Number(s.ready_b)+' DE 2 CARTAS SELLADAS' :
    s.partner?'TU PAREJA YA ELIGIÓ':'TU PAREJA ESTÁ ELIGIENDO'
  const hand=done ? s.reveal : host || !s?.paired ? [] : s.hand
  $('#game').innerHTML=`<label>${s?'#'+String(s.id).padStart(3,'0')+' &nbsp; / &nbsp; ':''}${sub}</label>
   <h2>${headline}</h2>
   <div class="cards">${hand.map((n,i)=>card(n,i,done||!!s.mine,!done&&n===s.mine)).join('')}</div>
   ${done&&!host?'<button class="again">Volver a jugar ↗</button>':''}`
}
const url=import.meta.env.VITE_SUPABASE_URL
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
if(!url||!key){
  $('#game').innerHTML='<h2>Falta configurar Supabase</h2>'
  throw Error('Missing project configuration')
}
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
const token=host?null:(localStorage.koraId ||= crypto.randomUUID())
function status(msg){
  $('#network').textContent=msg
  $('#network').classList.toggle('on',msg==='EN VIVO')
}
async function sync(action='sync',slot=null,id=state?.id){
  if(busy){queued=true;return}
  busy=true
  const timeout=AbortSignal.timeout(15000)
  try{
    const {data,error}=host?
      await db.from('arena').select('*').eq('room',room).order('changed',{ascending:false}).limit(1).abortSignal(timeout).maybeSingle():
      await db.rpc('play',{p_room:room,p_token:token,p_action:action,p_slot:slot,p_id:id??null}).abortSignal(timeout)
    if(error) throw error
    if(action!=='sync'||(!pending&&JSON.stringify(data)!==JSON.stringify(state))){state=data;draw(state)}
    status(live?'EN VIVO':'POR CONSULTA')
  }catch{
    status('RECONECTANDO')
    if(action!=='sync' && state)draw(state)
    if(state===undefined)$('#game').innerHTML='<h2>Reconectando…</h2>'
  }finally{
    busy=false
    if(pending){
      const next=pending
      pending=null
      sync(...next)
    }else if(queued){queued=false;sync()}
  }
}
$('#game').onclick=e=>{
  const btn=e.target.closest('button')
  if(!btn||btn.disabled||pending)return
  const args=[btn.dataset.slot?'pick':'again',Number(btn.dataset.slot)||null,state.id]
  $('#game').querySelectorAll('button').forEach(el=>el.disabled=true)
  $('#game h2').textContent=btn.dataset.slot?'Sellando carta…':'Buscando pareja…'
  if(busy)pending=args
  else sync(...args)
}
sync()
// Events invalidate local state. Only the RPC may return a hand.
db.channel('arena-'+room)
 .on('postgres_changes',{event:'*',schema:'public',table:'arena',filter:'room=eq.'+room},({new:row})=>{
   if(host||!state||row.id===state.id) sync()
 })
 .subscribe(statusCode=>{
   live=statusCode==='SUBSCRIBED'
   if(live)sync()
   else status('POR CONSULTA')
 })
addEventListener('online',()=>sync())
addEventListener('pageshow',()=>sync())
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
let last=0
setInterval(()=>{
  if(!document.hidden&&Date.now()-last>=(live?10000:2000)){last=Date.now();sync()}
},1000)
