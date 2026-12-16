(()=>{
const a=document.querySelector('audio'),btn=document.querySelector('#play'),bar=document.querySelector('input'),label=document.querySelector('#caption'),msg=document.querySelector('#info'),time=document.querySelector('time');
a.hidden=true;btn.hidden=false;
const ico=document.querySelector('#ico');
function setIcon(playing){
 ico.setAttribute('d',playing?'M3 2h5v16H3zM12 2h5v16h-5z':'M4 1L19 10L4 19Z');
 label.textContent=playing?'Пауза':a.ended?'Ещё раз':a.currentTime>0?'Продолжить':'Слушать';
}
function clock(t){t=Math.floor(t);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')}
function update(){
 if(!Number.isFinite(a.duration)||!a.duration)return;
 bar.parentNode.hidden=false;bar.value=1000*a.currentTime/a.duration;
 time.textContent=clock(a.currentTime)+' / '+clock(a.duration);
}
function problem(){setIcon(false);msg.textContent='Запись пока недоступна. Попробуйте позже.'}
btn.onclick=async()=>{
 if(!a.paused){a.pause();return}
 msg.textContent='Загружаем запись…';
 try{if(a.error)a.load();if(a.ended)a.currentTime=0;await a.play()}catch(e){if(e.name!=='AbortError')problem()}
};
a.onplaying=()=>{setIcon(true);msg.textContent='';update()};
a.onpause=()=>{setIcon(false);msg.textContent=''};
a.onended=()=>{setIcon(false);msg.textContent='Повторите за преподавателем.'};
a.onerror=problem;
a.ontimeupdate=update;a.onloadedmetadata=update;
bar.oninput=()=>{if(Number.isFinite(a.duration))a.currentTime=(bar.value/1000)*a.duration};
})();
