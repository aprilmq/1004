'use strict';
// Only the public opening time determines access. No preview override.
const openingTime=(()=>{
  const curtain=document.getElementById('countdown');
  const target=Date.parse(curtain.querySelector('time').dateTime);
  const face=document.getElementById('clockFace'),digits=document.getElementById('digits');
  const tiles=Array.from(digits.children);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let timer,checkedAt,serverAt,offset=0,previous=null,opened=false,request;
  let open;
  const ready=new Promise(resolve=>open=resolve);
  function half(side,text,turn=false){
    const panel=document.createElement('span'),number=document.createElement('b');
    panel.className=side+(turn?' turning':'');
    number.textContent=text;
    panel.append(number);
    return panel
  }
  function render(total){
    if(total===previous)return;
    const flip=previous===total+1&&!reduced.matches;
    previous=total;
    const parts=[Math.floor(total/3600),Math.floor(total/60)%60,total%60];
    digits.setAttribute('aria-label',parts[0]+'小时'+parts[1]+'分'+parts[2]+'秒');
    tiles.forEach((tile,i)=>{
      const next=String(parts[i]).padStart(2,'0'),old=tile.dataset.value;
      if(old===next)return;
      tile.dataset.value=next;
      tile.style.setProperty('--number',Math.min(.72,1.44/next.length)+'em');
      tile.replaceChildren(half('top',next),half('bottom',next));
      if(flip&&old){
        const top=half('top',old,true),bottom=half('bottom',next,true);
        tile.children[1].firstChild.textContent=old;
        tile.append(top,bottom);
        bottom.onanimationend=()=>{
          if(tile.contains(bottom))tile.replaceChildren(half('top',next),half('bottom',next))
        }
      }
    });
    face.hidden=false
  }
  function finish(){
    opened=true;clearTimeout(timer);
    document.removeEventListener('visibilitychange',resume);
    window.removeEventListener('pageshow',resume);
    window.removeEventListener('online',resume);
    if(previous!==null)render(0);
    open(previous!==null)
  }
  function tick(){
    if(opened||document.hidden)return;
    const elapsed=performance.now()-checkedAt;
    const lower=serverAt+elapsed;
    const left=target-lower-offset;
    if(lower>=target){finish();return}
    // HTTP Date has second precision. Check again at the estimated midnight
    // before releasing the page, even if the local clock is slightly fast.
    if(left<=0){synchronise();return}
    render(Math.ceil(left/1000));
    const untilNext=left%1000||1000;
    const refresh=elapsed>300000||(left<15000&&elapsed>15000);
    timer=setTimeout(refresh?synchronise:tick,Math.ceil(untilNext)+2)
  }
  async function synchronise(){
    if(opened||document.hidden)return;
    clearTimeout(timer);
    if(request)request.abort();
    const controller=request=new AbortController();
    // Don't stall at midnight on a slow refresh. A previously verified
    // sample plus elapsed monotonic time is enough to finish offline.
    const remaining=serverAt===undefined?Infinity:target-serverAt-(performance.now()-checkedAt);
    if(remaining<=0){finish();return}
    const expiry=setTimeout(()=>controller.abort(),Math.min(3800,Math.ceil(remaining)));
    let serverDate=NaN;
    try{
      // Use this site's own clock. No third-party time service or timezone
      // setting on the visitor's phone is needed.
      for(const method of ['HEAD','GET']){
        const res=await fetch('./index.html?clock='+Date.now(),{
          method,cache:'no-store',signal:controller.signal
        });
        if(res.ok)serverDate=Date.parse(res.headers.get('Date'));
        if(Number.isFinite(serverDate))break
      }
    }catch{ /* Retain the last server sample through a network interruption. */ }
    finally{clearTimeout(expiry)}
    if(controller!==request||opened||document.hidden)return;
    request=null;
    if(Number.isFinite(serverDate)){
      checkedAt=performance.now();
      serverAt=serverDate;
      const fraction=Date.now()-serverDate;
      offset=fraction>=0&&fraction<1000?fraction:0
    }else if(serverAt===undefined){
      // File previews have no HTTP clock. On the published page, retry
      // rather than let an unverified device date unlock the show early.
      if(location.protocol!=='file:'){
        render(Math.max(1,Math.ceil((target-Date.now())/1000)));
        timer=setTimeout(synchronise,2000);
        return
      }
      checkedAt=performance.now();serverAt=Date.now()
    }else{
      offset=0;
      serverAt+=performance.now()-checkedAt;
      checkedAt=performance.now()
    }
    // An early estimate may have fallen inside the last server second.
    // Keep showing 01 while waiting for a fresh midnight confirmation.
    if(remaining<1000&&serverAt<target&&Number.isFinite(serverDate)){
      render(1);
      timer=setTimeout(synchronise,Math.min(220,Math.ceil(remaining)));
      return
    }
    tick()
  }
  function resume(){
    clearTimeout(timer);
    if(document.hidden){request?.abort();return}
    synchronise()
  }
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('online',resume);
  synchronise();
  return ready
})();
