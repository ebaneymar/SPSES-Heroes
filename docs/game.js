(()=>{
'use strict';
const $=id=>document.getElementById(id), cv=$('court'), c=cv.getContext('2d'), W=1280, H=600, L=['A','B'];

const PRESET_DECKS={
  'Math Basics (Tagalog)':[
    ['Ano ang 26 + 17?','33','43',1],
    ['Ano ang 54 − 28?','26','36',0],
    ['Ano ang 5 + 5 + 5?','15','20',0],
    ['May 4 na pangkat na tig-3. Ilan lahat?','7','12',1],
    ['Ano ang kasunod ng 20, 25, 30?','35','40',0],
    ['Ano ang 70 − 36?','44','34',1],
    ['Alin ang katumbas ng 3 × 2?','2 + 2 + 2','3 + 2',0],
    ['Ano ang 48 + 25?','63','73',1],
    ['May 18 kendi. Binigay ang 9. Ilan ang natira?','8','9',1],
    ['Ano ang 6 + 6 + 6?','18','12',0]
  ],
  'Multiplication & Division':[
    ['What is 7 × 8?','54','56',1],
    ['What is 63 ÷ 9?','7','8',0],
    ['What is 12 × 4?','48','44',0],
    ['What is 81 ÷ 9?','8','9',1],
    ['What is 6 × 7?','42','48',0],
    ['What is 96 ÷ 8?','11','12',1],
    ['What is 9 × 6?','54','56',0],
    ['What is 72 ÷ 6?','12','14',0],
    ['What is 11 × 9?','98','99',1],
    ['What is 100 ÷ 4?','25','20',0]
  ],
  'General Science':[
    ['Which planet is closest to the Sun?','Mercury','Venus',0],
    ['Plants make food using...','Photosynthesis','Respiration',0],
    ['What gas do humans breathe in to survive?','Carbon Dioxide','Oxygen',1],
    ['Water freezes at what temperature?','0°C','10°C',0],
    ['Which organ pumps blood through the body?','Lungs','Heart',1],
    ['What is the largest ocean on Earth?','Pacific Ocean','Atlantic Ocean',0],
    ['How many legs does an insect have?','6','8',0],
    ['The Earth orbits around the...','Moon','Sun',1],
    ['Sound travels fastest through...','Solids','Air',0],
    ['Which vitamin comes from sunlight?','Vitamin C','Vitamin D',1]
  ]
};

const STORE_QS='hoopHeroTwoQuestions';
const STORE_RACE='hoopHeroV7Race';

function validQuestions(a){
  return Array.isArray(a)&&a.length&&a.every(q=>Array.isArray(q)&&q.length===4&&Number.isInteger(q[3])&&q[3]>=0&&q[3]<2);
}

let qs=PRESET_DECKS['Math Basics (Tagalog)'].map(q=>[...q]);
try{
  const saved=JSON.parse(localStorage.getItem(STORE_QS));
  if(validQuestions(saved))qs=saved;
}catch{}
let runQs=qs;

let mode='quiz',phase='idle',idx=0,score=0,streak=0,made=0,aim=0,shot=null,feedbackAt=0,lastOK=false,particles=[],sound=true,ac=null,frame=0;
let handActive=false,handBusy=false,stream=null,tracker=null,cameraToken=0,rafHand=0;
let handDetected=false,handZone=0,poseAimValid=false;
const gesture=createFreeShotGesture(), armTilt=createArmTilt();
let normalPaused=false,normalPausedAt=0,normalHasStarted=false;
let raceTimerId=0,rafDrawId=0;
let courtView=false,changingCourtView=false,cameraToolsTimeout=0;
const meterContext=$('shootMeter').getContext('2d');
const FT_SPEEDS={
  slow:{label:'Easy',speed:.48,greenMin:.62,yellowMin:.40},
  normal:{label:'Normal',speed:.68,greenMin:.70,yellowMin:.48},
  fast:{label:'Pro',speed:1.05,greenMin:.78,yellowMin:.58}
};
const ft={
  val:.12,
  dir:1,
  lastT:0,
  locked:false,
  lockedVal:.5,
  holding:false,
  speedKey:'normal',
  endless:true,
  lastResult:''
};
function ftCfg(){return FT_SPEEDS[ft.speedKey]||FT_SPEEDS.normal}
function ftZone(v){
  const cfg=ftCfg();
  if(v>=cfg.greenMin)return 'green';
  if(v>=cfg.yellowMin)return 'low-near';
  return 'low';
}
function resetFreeMeter(now=performance.now()){
  ft.val=.06+Math.random()*.14;
  ft.dir=1;
  ft.lastT=now;
  ft.locked=false;
  ft.holding=false;
  ft.lastResult='';
  const hitBtn=$('hit');
  if(hitBtn)hitBtn.classList.remove('holding');
}
function updateFreeMeter(t){
  if(mode!=='free'||phase!=='ready'||ft.locked||gamePaused()){
    ft.lastT=t;
    return;
  }
  if(!ft.lastT){ft.lastT=t;return}
  const dt=Math.min(.05,Math.max(0,(t-ft.lastT)/1000));
  ft.lastT=t;
  ft.val+=ft.dir*ftCfg().speed*dt;
  if(ft.val>=1){ft.val=1;ft.dir=-1}
  else if(ft.val<=0){ft.val=0;ft.dir=1}
}

/* Quiz Mode Countdown Timer (Infinite, 10s, 15s, 20s) */
const QT_CIRC=2*Math.PI*50;
let timedOut=false;
const quizTimer={
  limit:15,
  remMs:15000,
  lastT:0,
  lastWhole:15
};
(function loadQuizTimerPref(){
  try{
    const saved=Number(localStorage.getItem('spses_quiz_timer_v7'));
    if([0,10,15,20].includes(saved))quizTimer.limit=saved;
  }catch{}
  quizTimer.remMs=quizTimer.limit*1000;
  quizTimer.lastWhole=quizTimer.limit;
})();
function isQuizTimedUi(){return mode==='quiz'&&!race.session}
function syncQuizTimerUI(){
  const show=isQuizTimedUi();
  const box=$('ballTimer'),pills=$('qtPills');
  if(box)box.hidden=!show;
  if(pills)pills.hidden=!show;
  $('courtTimer').hidden=!show||quizTimer.limit===0;
  if(!show)return;
  const valEl=$('ballTimerVal'),lblEl=$('ballTimerLbl'),ring=$('ballTimerRing');
  if(quizTimer.limit===0){
    box.className='ball-timer inf';
    valEl.textContent='∞';
    lblEl.textContent='INFINITE';
    ring.style.strokeDasharray=String(QT_CIRC);
    ring.style.strokeDashoffset='0';
  }else{
    const secs=Math.max(0,Math.ceil(quizTimer.remMs/1000));
    $('courtTimer').textContent=secs+'s';
    const ratio=Math.max(0,Math.min(1,quizTimer.remMs/(quizTimer.limit*1000)));
    box.className='ball-timer'+(secs<=5?' urgent':secs<=8?' warn':'');
    valEl.textContent=String(secs);
    lblEl.textContent=secs===1?'SECOND':'SECONDS';
    ring.style.strokeDasharray=String(QT_CIRC);
    ring.style.strokeDashoffset=String((QT_CIRC*(1-ratio)).toFixed(2));
  }
  if(pills){
    pills.querySelectorAll('.qt-pill').forEach(btn=>{
      const active=Number(btn.dataset.qt)===quizTimer.limit;
      btn.classList.toggle('active',active);
      btn.setAttribute('aria-pressed',String(active));
    });
  }
}
function resetQuizTimer(){
  quizTimer.remMs=quizTimer.limit*1000;
  quizTimer.lastT=0;
  quizTimer.lastWhole=quizTimer.limit;
  syncQuizTimerUI();
}
function setQuizTimerLimit(sec){
  if(![0,10,15,20].includes(sec))return;
  quizTimer.limit=sec;
  try{localStorage.setItem('spses_quiz_timer_v7',String(sec))}catch{}
  resetQuizTimer();
  focusGame();
}
function updateQuizTimer(t){
  if(!isQuizTimedUi()||quizTimer.limit===0||phase!=='ready'||gamePaused()||!$('modal').hidden||!$('raceModal').hidden||!$('confirmModal').hidden){
    quizTimer.lastT=0;
    return;
  }
  if(!quizTimer.lastT){quizTimer.lastT=t;return}
  const dt=Math.min(100,Math.max(0,t-quizTimer.lastT));
  quizTimer.lastT=t;
  quizTimer.remMs=Math.max(0,quizTimer.remMs-dt);
  const whole=Math.ceil(quizTimer.remMs/1000);
  if(whole<quizTimer.lastWhole&&whole>=1&&whole<=3){
    playTick();
  }
  quizTimer.lastWhole=whole;
  syncQuizTimerUI();
  if(quizTimer.remMs<=0){
    onQuizTimeout(t);
  }
}
function onQuizTimeout(t){
  if(phase!=='ready'||!isQuizTimedUi())return;
  const curQ=runQs[idx]||qs[0];
  timedOut=true;
  lastOK=false;
  streak=0;
  shot=null;
  phase='feedback';
  feedbackAt=t;
  armTilt.cancel();gesture.cancel();
  poseAimValid=false;
  $('hit').disabled=true;
  points();
  update();
  playBuzzer();
  const tx=$('timeoutX');
  if(tx){
    tx.hidden=false;
    const box=tx.querySelector('.timeoutX-box');
    if(box){box.style.animation='none';void box.offsetWidth;box.style.animation=''}
  }
  const toast=$('toast');
  toast.textContent='TIME\'S UP! • Correct: '+L[curQ[3]];
  toast.style.color='#ffb3b3';
  toast.style.borderColor='#ff4252';
  toast.hidden=false;
  $('hint').textContent='Time ran out! Incorrect — moving to the next question…';
}

const race={teams:[],active:null,started:0,elapsed:0,running:false,session:false,seq:0,pausedAt:0,shuffle:true};
function loadRace(){
  try{
    const saved=JSON.parse(localStorage.getItem(STORE_RACE));
    if(saved&&Array.isArray(saved.teams)){
      race.teams=saved.teams.filter(t=>t&&typeof t.name==='string').map((t,i)=>({
        id:Number.isInteger(t.id)?t.id:i+1,
        name:t.name.slice(0,40),
        time:typeof t.time==='number'?t.time:null,
        wrong:Number.isInteger(t.wrong)?t.wrong:0
      }));
      race.seq=race.teams.reduce((m,t)=>Math.max(m,t.id),0);
      if(typeof saved.shuffle==='boolean')race.shuffle=saved.shuffle;
    }
  }catch{}
  $('raceShuffle').checked=race.shuffle;
}
function saveRace(){
  try{
    localStorage.setItem(STORE_RACE,JSON.stringify({teams:race.teams,shuffle:race.shuffle}));
  }catch{}
}
loadRace();

/* In-page confirmation modal */
let confirmResolver=null;
function askConfirm(title,msg){
  return new Promise(resolve=>{
    confirmResolver=resolve;
    $('confirmTitle').textContent=title;
    $('confirmMsg').textContent=msg;
    $('confirmModal').hidden=false;
    $('confirmYes').focus({preventScroll:true});
  });
}
function closeConfirm(val){
  $('confirmModal').hidden=true;
  if(confirmResolver){const r=confirmResolver;confirmResolver=null;r(val);}
}
$('confirmYes').addEventListener('click',()=>closeConfirm(true));
$('confirmNo').addEventListener('click',()=>closeConfirm(false));

function buildShuffledRun(list){
  const copy=list.map(q=>[...q]);
  for(let i=copy.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy.map(q=>Math.random()<.5?[q[0],q[2],q[1],1-q[3]]:q);
}

function clockText(ms){
  const cs=Math.max(0,Math.floor(ms/10)),pad=n=>String(n).padStart(2,'0');
  return pad(Math.floor(cs/6000))+':'+pad(Math.floor(cs/100)%60)+'.'+pad(cs%100);
}
function inRun(){return race.session&&race.active!==null&&race.active.time===null}
function racePaused(){return inRun()&&!race.running}
function gamePaused(){return race.session?racePaused():normalPaused&&['ready','shoot','feedback'].includes(phase)}
function focusGame(){const el=$('court');try{el.focus({preventScroll:true})}catch{el.focus()}}
function shiftGameTime(gap){
  if(shot){shot.start+=gap;if(shot.crossed)shot.crossTime+=gap}
  if(phase==='feedback')feedbackAt+=gap;
  if(ft.lastT)ft.lastT+=gap;
  for(const p of particles)p.t+=gap;
}

/* Upgraded Web Audio Synthesizer */
function ensureAudio(){
  if(!sound)return null;
  try{
    ac=ac||new(window.AudioContext||window.webkitAudioContext)();
    if(ac.state==='suspended')ac.resume().catch(()=>{});
    return ac;
  }catch{return null}
}
function playSwish(onFire=false){
  const ctx=ensureAudio();if(!ctx)return;
  const now=ctx.currentTime;
  // Crisp filtered noise burst for net swish
  try{
    const len=Math.floor(ctx.sampleRate*.16),buf=ctx.createBuffer(1,len,ctx.sampleRate),data=buf.getChannelData(0);
    for(let i=0;i<len;i++)data[i]=(Math.random()*2-1)*Math.sin(Math.PI*i/len);
    const src=ctx.createBufferSource();src.buffer=buf;
    const flt=ctx.createBiquadFilter();flt.type='bandpass';flt.frequency.setValueAtTime(2200,now);flt.frequency.exponentialRampToValueAtTime(900,now+.16);flt.Q.value=1.5;
    const gn=ctx.createGain();gn.gain.setValueAtTime(.14,now);gn.gain.exponentialRampToValueAtTime(.001,now+.16);
    src.connect(flt).connect(gn).connect(ctx.destination);src.start(now);
  }catch{}
  // Celebratory chime (richer chord when ON FIRE)
  const notes=onFire?[587.3,739.9,880,1174.6]:[523.25,659.25,783.99];
  notes.forEach((f,i)=>{
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type=onFire?'sawtooth':'triangle';
    o.frequency.value=f;
    const t0=now+i*.075;
    g.gain.setValueAtTime(.0001,t0);
    g.gain.exponentialRampToValueAtTime(onFire?.08:.11,t0+.012);
    g.gain.exponentialRampToValueAtTime(.0001,t0+.18);
    o.connect(g).connect(ctx.destination);o.start(t0);o.stop(t0+.19);
  });
}
function playRimClank(){
  const ctx=ensureAudio();if(!ctx)return;
  const now=ctx.currentTime;
  [[310,.14,.12],[465,.11,.09],[135,.16,.18]].forEach(([f,dur,vol],i)=>{
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type=i===2?'sine':'square';
    o.frequency.setValueAtTime(f,now);
    o.frequency.exponentialRampToValueAtTime(f*.72,now+dur);
    g.gain.setValueAtTime(vol,now);
    g.gain.exponentialRampToValueAtTime(.0001,now+dur);
    o.connect(g).connect(ctx.destination);o.start(now);o.stop(now+dur+.01);
  });
}
function playBuzzer(){
  const ctx=ensureAudio();if(!ctx)return;
  const now=ctx.currentTime;
  const flt=ctx.createBiquadFilter();
  flt.type='lowpass';
  flt.frequency.setValueAtTime(1050,now);
  flt.connect(ctx.destination);
  [[112,'sawtooth',.16],[148,'square',.11],[74,'sawtooth',.13]].forEach(([f,type,vol])=>{
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type=type;
    o.frequency.setValueAtTime(f,now);
    o.frequency.linearRampToValueAtTime(f*.94,now+.72);
    g.gain.setValueAtTime(.0001,now);
    g.gain.exponentialRampToValueAtTime(vol,now+.018);
    g.gain.setValueAtTime(vol,now+.56);
    g.gain.exponentialRampToValueAtTime(.0001,now+.76);
    o.connect(g).connect(flt);
    o.start(now);o.stop(now+.78);
  });
}
function playTick(){
  const ctx=ensureAudio();if(!ctx)return;
  const now=ctx.currentTime;
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type='triangle';
  o.frequency.setValueAtTime(920,now);
  g.gain.setValueAtTime(.0001,now);
  g.gain.exponentialRampToValueAtTime(.08,now+.008);
  g.gain.exponentialRampToValueAtTime(.0001,now+.085);
  o.connect(g).connect(ctx.destination);
  o.start(now);o.stop(now+.095);
}
function playWhistle(){
  const ctx=ensureAudio();if(!ctx)return;
  const now=ctx.currentTime;
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type='sine';
  o.frequency.setValueAtTime(2400,now);
  o.frequency.linearRampToValueAtTime(2850,now+.08);
  o.frequency.linearRampToValueAtTime(2550,now+.18);
  g.gain.setValueAtTime(.0001,now);
  g.gain.exponentialRampToValueAtTime(.09,now+.02);
  g.gain.exponentialRampToValueAtTime(.0001,now+.22);
  o.connect(g).connect(ctx.destination);o.start(now);o.stop(now+.24);
}
function playFanfare(){
  const ctx=ensureAudio();if(!ctx)return;
  const now=ctx.currentTime;
  [523.25,659.25,783.99,1046.5].forEach((f,i)=>{
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type='triangle';o.frequency.value=f;
    const t0=now+i*.1;
    g.gain.setValueAtTime(.0001,t0);
    g.gain.exponentialRampToValueAtTime(.11,t0+.015);
    g.gain.exponentialRampToValueAtTime(.0001,t0+.32);
    o.connect(g).connect(ctx.destination);o.start(t0);o.stop(t0+.34);
  });
}

function toggleGamePause(){
  if(inRun()){toggleRacePause();return}
  if(race.session||!['ready','shoot','feedback'].includes(phase))return;
  const now=performance.now();
  if(normalPaused){
    shiftGameTime(now-normalPausedAt);
    normalPaused=false;
    const wasFirst=!normalHasStarted;
    normalHasStarted=true;
    resetGesture();
    if(wasFirst)playWhistle();
    $('hint').textContent=phase==='shoot'?'Ball in the air…':phase==='feedback'?'Get ready for the next shot.':hint();
  }else{
    normalPaused=true;
    normalPausedAt=now;
    resetGesture();
    $('hint').textContent='Paused — press SPACE or tap the screen to resume.';
  }
  raceControls();
  update();
}

function raceTick(){
  if(race.running){
    race.elapsed=performance.now()-race.started;
    $('raceClock').textContent=clockText(race.elapsed);
  }
}
clearInterval(raceTimerId);
raceTimerId=setInterval(raceTick,30);

function raceControls(){
  const busy=inRun()||(race.session&&phase==='feedback');
  $('mode').disabled=busy;
  $('edit').disabled=race.session;
  $('racebar').hidden=!race.session;
  $('racebar').dataset.running=String(race.running);
  $('raceClockLabel').textContent=race.running?'STOPWATCH • RUNNING':gamePaused()?(race.elapsed===0?'READY • STOPPED':'PAUSED'):race.active?.time!=null?'FINAL TIME':'STOPWATCH';
  $('racebar').dataset.paused=String(gamePaused());
  $('racePause').hidden=!gamePaused();
  $('shell').classList.toggle('race-paused',gamePaused());
  const first=race.session?race.elapsed===0:!normalHasStarted;
  $('pauseEyebrow').textContent=race.session?'TEAM RACE • STOPWATCH STOPPED':'GAME PAUSED • SHOOTING DISABLED';
  $('pauseTitle').textContent=first?'READY?':'PAUSED';
  $('pauseMessage').textContent=first?'Press SPACE or tap below to start playing.':'Press SPACE or tap below to resume.';
  $('pauseResumeBtn').textContent=first?'▶ START NOW':'▶ RESUME';
  const pauseButton=$('courtPause');
  pauseButton.textContent=gamePaused()?'▶':'Ⅱ';
  pauseButton.title=gamePaused()?(first?'Start game':'Resume game'):'Pause game';
  pauseButton.setAttribute('aria-label',pauseButton.title);
  pauseButton.disabled=!['ready','shoot','feedback'].includes(phase);
  $('hit').disabled=phase!=='ready'||gamePaused()||(race.session&&!race.running);
  if(courtView&&gamePaused())paintGame(frame||performance.now());
}

function toggleRacePause(){
  if(!inRun())return;
  const now=performance.now();
  if(race.running){
    raceTick();
    race.running=false;
    race.pausedAt=now;
    resetGesture();
    $('hint').textContent='Paused — press SPACE or tap the screen to resume.';
  }else{
    const wasStart=race.elapsed===0;
    shiftGameTime(now-race.pausedAt);
    race.started=now-race.elapsed;
    race.running=true;
    resetGesture();
    if(wasStart)playWhistle();
    $('hint').textContent=phase==='shoot'?'Ball in the air…':phase==='feedback'?'Get ready for the next shot.':hint();
    raceTick();
  }
  raceControls();
  update();
}

function showRace(focus=false){
  if(inRun()||!race.session||phase==='feedback')return;
  drawRaceList();
  $('raceModal').hidden=false;
  if(focus)$('teamInput').focus();
}
function closeRace(){$('raceModal').hidden=true;$('teamError').textContent=''}
function addTeam(name){
  name=name.trim();
  if(!name){
    let n=race.teams.length+1;
    while(race.teams.some(t=>t.name.toLowerCase()===('Team '+n).toLowerCase()))n++;
    name='Team '+n;
  }
  if(race.teams.some(t=>t.name.toLowerCase()===name.toLowerCase())){
    $('teamError').textContent='That team already exists.';
    return;
  }
  race.teams.push({id:++race.seq,name,time:null,wrong:0});
  saveRace();
  $('teamInput').value='';
  $('teamError').textContent='';
  drawRaceList();
}
function sortedTeams(){return [...race.teams].sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||a.id-b.id)}

function drawRaceList(){
  const list=$('raceList'),next=$('raceNext'),old=next.value;
  list.replaceChildren();next.replaceChildren();
  const sorted=sortedTeams(),finished=sorted.filter(t=>t.time!==null),pending=race.teams.filter(t=>t.time===null);
  $('raceTitle').textContent=finished.length?'Team leaderboard':'Team Mode';
  $('raceIntro').textContent=finished.length?'Recorded times are ranked fastest to slowest. Start the next team when ready.':'Add your teams, then start the first team. Press SPACE or tap to start/pause. Fastest completed time wins.';
  if(!sorted.length){
    const d=document.createElement('div');d.className='raceempty';
    d.textContent='No teams yet. Click "+ Add Team" to create Team 1, Team 2, and more.';
    list.append(d);
  }
  for(const t of sorted){
    const row=document.createElement('div');row.className='teamrow';
    const rank=document.createElement('span');rank.className='rank';
    rank.textContent=t.time===null?'—':(1+finished.filter(x=>x.time<t.time).length)+'.';
    const name=document.createElement('div');name.className='teamname';name.textContent=t.name;
    const desc=document.createElement('small');
    desc.textContent=t.time===null?'Ready to play':t.wrong+' wrong attempt'+(t.wrong===1?'':'s');
    name.append(desc);
    const time=document.createElement('span');time.className='teamtime';
    time.textContent=t.time===null?'—':clockText(t.time);
    const actions=document.createElement('div');actions.className='rowactions';
    if(t.time!==null){
      const redo=document.createElement('button');redo.type='button';redo.textContent='Redo';redo.title='Clear time and let '+t.name+' play again';
      redo.addEventListener('click',async()=>{
        if(await askConfirm('Redo team run?','Clear '+t.name+'\'s recorded time so they can race again?')){
          t.time=null;t.wrong=0;saveRace();drawRaceList();
        }
      });
      actions.append(redo);
    }
    const del=document.createElement('button');del.type='button';del.className='removeTeam danger';del.textContent='✕';del.title='Remove '+t.name;del.setAttribute('aria-label','Remove '+t.name);
    del.addEventListener('click',async()=>{
      if(await askConfirm('Remove team?','Remove '+t.name+' from the leaderboard?')){
        race.teams=race.teams.filter(x=>x.id!==t.id);
        if(race.active?.id===t.id)race.active=null;
        saveRace();drawRaceList();
      }
    });
    actions.append(del);
    row.append(rank,name,time,actions);
    list.append(row);
  }
  for(const t of pending){
    const opt=document.createElement('option');opt.value=String(t.id);opt.textContent=t.name;next.append(opt);
  }
  if(pending.some(t=>String(t.id)===old))next.value=old;
  if(!pending.length){
    const opt=document.createElement('option');opt.textContent=sorted.length?'All teams finished':'Add a team first';opt.value='';next.append(opt);
  }
  next.disabled=!pending.length;
  $('raceStart').disabled=!pending.length;
  $('raceStart').textContent=finished.length?'▶ START NEXT TEAM':'▶ START RACE';
  $('raceStartBox').hidden=!!sorted.length&&!pending.length;
  const winner=$('raceWinner');winner.hidden=!finished.length;
  if(finished.length){
    const leaders=finished.filter(t=>t.time===finished[0].time);
    winner.textContent=(finished.length===sorted.length?'🏆 WINNER: ':'⚡ CURRENT LEADER: ')+leaders.map(t=>t.name).join(' & ')+' — '+clockText(finished[0].time)+(leaders.length>1?' (tie)':'');
  }
  $('raceClear').hidden=!finished.length;
}

function startTeam(t){
  if(!t||inRun()||t.time!==null||!race.teams.includes(t)||!race.session)return;
  closeRace();
  race.active=t;race.elapsed=0;t.wrong=0;
  mode='quiz';$('mode').value='team';
  runQs=race.shuffle?buildShuffledRun(qs):qs;
  $('raceName').textContent=t.name;
  $('raceClock').textContent='00:00.00';
  $('raceProgress').textContent='0 / '+runQs.length+' correct';
  start();
  race.started=0;race.running=false;race.pausedAt=performance.now();
  resetGesture();raceControls();
  $('hint').textContent='Press SPACE or tap READY when your team is set — stopwatch has not started.';
  update();focusGame();
}

function stopRace(){
  if(!race.running)return;
  raceTick();
  race.running=false;
  race.active.time=Math.floor(race.elapsed/10)*10;
  $('raceClock').textContent=clockText(race.active.time);
  saveRace();
  raceControls();
}

function selectMode(value){
  if(inRun()||(race.session&&phase==='feedback')){$('mode').value='team';return}
  closeRace();normalPaused=false;
  race.session=value==='team';race.active=null;
  mode=value==='free'?'free':'quiz';
  resetFrontLock();armTilt.reset();gesture.reset();
  runQs=qs;
  $('mode').value=value;$('homeMenu').hidden=true;updateModeIcon();
  if(race.session){
    resetGesture();idx=score=streak=made=0;aim=0;phase='idle';shot=null;particles=[];
    $('toast').hidden=true;$('timeoutX').hidden=true;timedOut=false;$('overlay').hidden=true;points();render();$('hit').disabled=true;
    $('raceName').textContent='Ready to race';$('raceClock').textContent='00:00.00';
    $('raceProgress').textContent='0 / '+qs.length+' correct';
    $('hint').textContent='Add teams and press Start Race.';
    raceControls();showRace(true);
  }else{
    raceControls();start();focusGame();
  }
}

$('raceShuffle').addEventListener('change',e=>{race.shuffle=e.target.checked;saveRace()});
$('raceStart').addEventListener('click',()=>startTeam(race.teams.find(t=>String(t.id)===$('raceNext').value)));
$('raceExit').addEventListener('click',()=>showHome());
$('raceClear').addEventListener('click',async()=>{
  if(race.running)return;
  if(await askConfirm('Reset all team times?','Clear every recorded stopwatch time so all teams can race again?')){
    race.teams.forEach(t=>{t.time=null;t.wrong=0});
    race.active=null;saveRace();drawRaceList();
  }
});
$('teamForm').addEventListener('submit',e=>{e.preventDefault();addTeam($('teamInput').value)});

function resetGesture(){armTilt.cancel();gesture.cancel();handDetected=false;poseAimValid=false}
const GREEN='#56ff79';
function targetReady(){return (!handActive&&!handBusy)||poseAimValid}
function targetGreen(i){return !gamePaused()&&i===aim&&((phase==='ready'&&targetReady())||phase==='shoot')}
const cols=['#66e3ff','#ffbf60'];
const X=[338,861],RY=307,STARTY=500;let STARTX=590;

function line(x,y,a,b,col,w=1){c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.strokeStyle=col;c.lineWidth=w;c.stroke()}
function path(p,fill,stroke,w=1){c.beginPath();p.forEach((v,i)=>i?c.lineTo(...v):c.moveTo(...v));c.closePath();if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}}
function rect(x,y,w,h,r,fill,stroke,lw=1){c.beginPath();c.roundRect(x,y,w,h,r);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=lw;c.stroke()}}
function ellipse(x,y,a,b,fill,stroke,w=1){c.beginPath();c.ellipse(x,y,a,b,0,0,Math.PI*2);if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}}
function text(t,x,y,size,col,weight=800){c.font=`${weight} ${size}px Century Gothic, Trebuchet MS, Arial`;c.textAlign='center';c.textBaseline='middle';c.fillStyle=col;c.fillText(t,x,y)}
function fitted(t,x,y,max,size,col){c.font=`800 ${size}px Trebuchet MS, Arial`;while(c.measureText(t).width>max&&size>12){size--;c.font=`800 ${size}px Trebuchet MS, Arial`}if(c.measureText(t).width>max){while(t.length&&c.measureText(t+'…').width>max)t=t.slice(0,-1);t+='…'}text(t,x,y,size,col)}

// Draw both sets of lanterns once. Only the menu has moving snow.
function decorateChristmas(canvas,menu){
  const g=canvas.getContext('2d');
  g.save();
  g.scale(canvas.width/W,canvas.width/W);
  const gold='#ffe7a0';
  function shape(fill,points){
    g.beginPath();
    points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    g.closePath();g.fillStyle=fill;g.fill();
  }
  function disc(x,y,r,fill){
    g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=fill;g.fill();
  }
  function parol(x,y,scale){
    g.save();g.translate(x,y);g.scale(scale,scale);
    g.fillStyle=gold;g.fillRect(-1,-y/scale,2,y/scale);
    g.shadowColor='#ffae21';g.shadowBlur=22;
    disc(0,0,42,gold);g.shadowBlur=0;disc(0,0,39,'#007458');
    for(const side of [-1,1]){
      g.save();g.scale(side,1);
      for(let i=0;i<3;i++){
        g.translate(1,11);
        shape(i===1?'#ffd158':'#f4394a',[[24,22],[36,34],[32,43],[28,37],[20,43]]);
      }
      g.restore();
    }
    for(let i=0;i<5;i++){
      shape('#00bd83',[[0,0],[6,-37],[33,-19]]);
      shape(gold,[[0,-55],[15,-19],[0,0],[-15,-19]]);
      shape('#f23141',[[0,-48],[12,-17],[0,0],[-12,-17]]);
      shape('#ff8139',[[0,-47],[0,0],[-11,-17]]);
      shape('#ffdb58',[[0,-36],[5,-11],[0,0],[-5,-11]]);
      disc(20,-28,2.2,gold);
      g.rotate(Math.PI*2/5);
    }
    disc(0,0,13,'#ffb737');disc(0,0,8,'#fffce7');
    g.restore();
  }
  const spans=menu?4:5,span=W/spans,sag=menu?54:25;
  const colors=['#ffdc75','#ff5055','#ffe7a4','#60f7b1'];
  for(let i=0;i<spans;i++){
    const x=i*span;
    g.beginPath();g.moveTo(x,-2);g.quadraticCurveTo(x+span/2,sag*2,x+span,-2);
    g.strokeStyle='#122723';g.lineWidth=4;g.stroke();
    g.strokeStyle='#cb993d';g.lineWidth=1;g.stroke();
    for(let k=1;k<12;k++){
      const f=k/12,bx=x+span*f,by=4*sag*f*(1-f);
      const color=colors[(k+i)%colors.length];
      g.fillStyle='#19352c';g.fillRect(bx-2,by-2,4,7);
      g.shadowColor=color;g.shadowBlur=menu?20:10;
      disc(bx,by+7,menu?6:4,color);g.shadowBlur=0;
      disc(bx-1,by+6,menu?2.8:1.7,'#fffbe4');
    }
  }
  for(const x of [menu?154:120,menu?1126:1160])parol(x,menu?153:91,menu?1.55:.84);
  g.restore();
}
const themeKey='spses_theme';
let christmasArt=null;
function applyTheme(value){
  const festive=value==='christmas';
  $('shell').dataset.theme=festive?'christmas':'classic';
  $(festive?'themeChristmas':'themeClassic').checked=true;
  if(festive&&!christmasArt){
    decorateChristmas($('menuLights'),true);
    christmasArt=document.createElement('canvas');
    christmasArt.width=W;christmasArt.height=170;
    decorateChristmas(christmasArt,false);
  }
}
let savedTheme='classic';
try{savedTheme=localStorage.getItem(themeKey)}catch{}
applyTheme(savedTheme);
for(const input of [$('themeClassic'),$('themeChristmas')]){
  input.addEventListener('change',()=>{
    if(!input.checked)return;
    applyTheme(input.value);
    try{localStorage.setItem(themeKey,input.value)}catch{}
  });
}

let arenaImage=null;
const referenceArena=new Image();
referenceArena.src="./assets/arena.jpg";

function bg(){
  if(courtView&&referenceArena.complete&&referenceArena.naturalWidth){c.clearRect(0,0,W,H);return}
  if(referenceArena.complete&&referenceArena.naturalWidth){
    c.drawImage(referenceArena,0,0,W,H);
    const atm=c.createLinearGradient(0,0,0,H);
    atm.addColorStop(0,'rgba(4,8,20,.28)');
    atm.addColorStop(.52,'rgba(0,0,0,0)');
    atm.addColorStop(1,'rgba(4,6,16,.24)');
    c.fillStyle=atm;c.fillRect(0,0,W,H);
    return;
  }
  if(arenaImage){c.drawImage(arenaImage,0,0);return}
  const g=c.createLinearGradient(0,0,0,365);g.addColorStop(0,'#07121b');g.addColorStop(.5,'#17374b');g.addColorStop(1,'#13252e');c.fillStyle=g;c.fillRect(0,0,W,H);
  for(let i=0;i<9;i++){const x=i*160;line(x-130,0,640+(x-640)*.65,70,'#536c7970',4);line(x,0,640+(x-640)*.65,70,'#09171f',7)}
  line(0,66,W,66,'#557482',5);line(0,73,W,73,'#142632',7);
  for(let j=0;j<2;j++){const x=j?1090:190,beam=c.createLinearGradient(x,33,640,350);beam.addColorStop(0,'#c4efff29');beam.addColorStop(1,'#b1ebff00');path([[x-70,28],[x+70,28],[j?880:0,350],[j?1280:400,350]],beam)}
  for(const x of [96,282,464,816,998,1184]){
    const glow=c.createRadialGradient(x,40,2,x,40,86);glow.addColorStop(0,'#d4f3ff85');glow.addColorStop(.24,'#d4f3ff30');glow.addColorStop(1,'#d4f3ff00');c.fillStyle=glow;c.fillRect(x-86,0,172,126);
    rect(x-35,27,70,18,4,'#0e1d27','#678a9b',1);for(let j=0;j<5;j++)rect(x-30+j*12,31,9,9,2,'#e5faff');
  }
  rect(0,78,W,27,0,'#0a1925');line(0,79,W,79,'#58bbd9',2);line(0,104,W,104,'#365466',2);
  for(let i=0;i<5;i++)text(i%2?'BASKETBALL LEAGUE':'S P S E S  H E R O E S',128+i*256,92,12,'#7ecad8',800);
  let rs=9733;function rand(){rs=(rs*16807)%2147483647;return rs/2147483647}
  for(let r=0;r<8;r++){
    const y=109+r*29;rect(0,y,W,29,0,r%2?'#28404d':'#223743');line(0,y+27,W,y+27,'#0a1721',4);
    for(let i=0;i<85;i++){
      const x=i*15+(r%2)*7,xx=x+(rand()-.5)*4;if([205,640,1075].some(a=>Math.abs(x-a)<26))continue;
      const hh=6+rand()*3,head=4+rand()*1.4,yy=y+10+rand()*4;
      const shirts=['#405a6a','#607580','#315a6e','#934e45','#c1a46f','#426d68','#737883'];
      const skins=['#e6b893','#b58065','#96664d','#d3a482'];
      rect(xx-5,yy+4,10,hh+6,3,shirts[Math.floor(rand()*shirts.length)]);
      ellipse(xx,yy,head,head+1,skins[Math.floor(rand()*skins.length)]);
      if(rand()>.4)ellipse(xx,yy-2,head,head*.6,'#24292e');
    }
  }
  for(const x of [205,640,1075]){
    path([[x-17,106],[x+17,106],[x+30,340],[x-30,340]],'#263946');
    for(let y=119;y<340;y+=14)line(x-16-(y-106)*.05,y,x+16+(y-106)*.05,y,'#67818a55',2);
    line(x-16,110,x-28,340,'#7a9299',2);line(x+16,110,x+28,340,'#7a9299',2);
  }
  rect(555,111,170,62,7,'#102432','#6b8595',2);text('SPSES HEROES',640,128,13,'#8ee0ef');text('LET’S PLAY',640,152,19,'#ffca72',900);
  rect(0,335,W,34,0,'#0b1a24');
  for(let j=0;j<6;j++){const x=j*214+3,ad=c.createLinearGradient(x,335,x+210,369);ad.addColorStop(0,j%2?'#086a75':'#173d57');ad.addColorStop(1,'#102433');rect(x,339,208,25,3,ad,'#6aa6af50');text(j%2?'PLAY • LEARN • WIN':'SPSES HEROES',x+104,352,13,j%2?'#e4fff7':'#b8e8ff',900)}
  const wood=c.createLinearGradient(0,366,0,H);wood.addColorStop(0,'#a76a39');wood.addColorStop(.45,'#dc9e5d');wood.addColorStop(1,'#f2c98f');c.fillStyle=wood;c.fillRect(0,368,W,H-368);
  for(let j=-16;j<32;j++){const bottom=j*76,top=640+(bottom-640)*.48;path([[top,368],[top+36.48,368],[bottom+76,H],[bottom,H]],`rgba(${j%3?'102,50,21':'255,240,190'},${.025+rand()*.08})`);line(top,368,bottom,H,'#81512b66',1.3)}
  for(const y of [375,384,396,410,429,455,491,538,592])line(0,y,W,y,'#784a2d45',1);
  for(let i=0;i<950;i++){const y=369+rand()*231,x=rand()*W,len=5+rand()*28;line(x,y,x+len,y+.35,'#784b2918',.6)}
  path([[0,368],[130,368],[0,600]],'#133f48');path([[1280,368],[1150,368],[1280,600]],'#133f48');
  path([[130,369],[1150,369],[1275,594],[5,594]],null,'#fff5dd',3);
  for(const x of [365,915]){const tx=640+(x-640)*.95,bx=640+(x-640)*1.13;path([[tx-100,369],[tx+100,369],[bx+145,503],[bx-145,503]],'#176c7855','#fff5dd',2.5);c.beginPath();c.ellipse(bx,503,145,41,0,0,Math.PI);c.strokeStyle='#fff5dd';c.lineWidth=2.5;c.stroke()}
  c.beginPath();c.ellipse(640,597,145,56,0,Math.PI,2*Math.PI);c.strokeStyle='#fff5dd';c.lineWidth=3;c.stroke();
  text('S P S E S  H E R O E S',640,581,22,'#5f462c88',900);
  const sheen=c.createRadialGradient(640,405,0,640,405,570);sheen.addColorStop(0,'#fff6cc25');sheen.addColorStop(1,'#fff6cc00');c.fillStyle=sheen;c.fillRect(0,369,W,231);
  const vign=c.createRadialGradient(640,290,220,640,290,750);vign.addColorStop(0,'#00000000');vign.addColorStop(1,'#020a1640');c.fillStyle=vign;c.fillRect(0,0,W,H);
  arenaImage=document.createElement('canvas');arenaImage.width=W;arenaImage.height=H;arenaImage.getContext('2d').drawImage(cv,0,0);
}

function hoops(){return mode==='quiz'?X:[640]}
function hx(){return hoops()[aim]??640}

function hoop(i,x){
  const curQ=runQs[idx]||qs[0];
  const free=mode==='free';
  const active=i===aim&&phase!=='done'&&(free||!handActive||phase!=='ready'||poseAimValid);
  const locked=targetGreen(i)&&(mode!=='free'||ftZone(ft.locked?ft.lockedVal:ft.val)==='green');
  const accent=free?'#ffb830':(i===0?'#00e5ff':'#ff7a3d');
  let col=locked?GREEN:accent;
  if(phase==='feedback'&&!free&&(!race.running||lastOK)&&i===curQ[3])col='#4dff9b';
  if(phase==='feedback'&&!free&&i===aim&&!lastOK)col='#ff5c7c';

  c.save();

  // 1. Realistic NBA Stanchion Support Base & Floor Reflection
  const baseY=436;
  const refl=c.createRadialGradient(x,baseY+4,4,x,baseY+6,78);
  refl.addColorStop(0,'rgba(0,0,0,.62)');
  refl.addColorStop(.6,'rgba(0,0,0,.22)');
  refl.addColorStop(1,'rgba(0,0,0,0)');
  ellipse(x,baseY+6,76,16,refl);

  // Steel stanchion neck & padded base
  const postG=c.createLinearGradient(x-16,0,x+16,0);
  postG.addColorStop(0,'#0c1020');postG.addColorStop(.45,'#2a3350');postG.addColorStop(1,'#090d1a');
  rect(x-13,265,26,158,6,postG,'rgba(255,255,255,.12)',1.5);
  const padG=c.createLinearGradient(x-44,baseY-46,x+44,baseY);
  padG.addColorStop(0,'#172038');padG.addColorStop(.5,'#0b1022');padG.addColorStop(1,'#060914');
  rect(x-44,baseY-44,88,46,10,padG,'rgba(255,255,255,.18)',1.5);
  // Subtle Vice neon accent strip on stanchion pad
  rect(x-32,baseY-10,64,4,2,col);

  // 2. Tempered-Glass NBA Backboard (exact coordinates aligned with RY=307)
  const bw=free?266:248,bh=free?164:152;
  const bx=x-bw/2,by=RY-132;
  // Soft stadium glow behind backboard
  c.save();
  c.shadowColor=col;
  c.shadowBlur=locked?28:(active?18:6);
  // Outer anodized aluminum frame + glass fill
  const glassG=c.createLinearGradient(bx,by,bx+bw,by+bh);
  glassG.addColorStop(0,'rgba(210,238,255,.26)');
  glassG.addColorStop(.35,'rgba(140,185,220,.14)');
  glassG.addColorStop(.7,'rgba(220,240,255,.22)');
  glassG.addColorStop(1,'rgba(80,120,165,.18)');
  rect(bx,by,bw,bh,10,glassG,locked?GREEN:(active?col:'rgba(225,240,255,.82)'),locked?5:(active?3.5:2.5));
  c.restore();

  // Diagonal specular glass glare reflections
  c.save();
  c.beginPath();c.roundRect(bx+3,by+3,bw-6,bh-6,7);c.clip();
  const glare=c.createLinearGradient(bx,by,bx+bw,by+bh);
  glare.addColorStop(0,'rgba(255,255,255,0)');
  glare.addColorStop(.26,'rgba(255,255,255,.16)');
  glare.addColorStop(.38,'rgba(255,255,255,.04)');
  glare.addColorStop(.62,'rgba(0,229,255,.08)');
  glare.addColorStop(1,'rgba(255,255,255,0)');
  c.fillStyle=glare;c.fillRect(bx,by,bw,bh);
  // Inner crisp white NBA backboard border line
  rect(bx+10,by+10,bw-20,bh-20,4,null,'rgba(255,255,255,.78)',2);
  // Bottom protective foam pad
  rect(bx,by+bh-12,bw,12,0,'rgba(12,16,30,.92)');
  if(locked)rect(bx,by,bw,bh,10,'rgba(61,255,139,.14)');
  c.restore();

  // Official white shooter's square
  const sqW=free?84:78,sqH=free?60:56;
  rect(x-sqW/2,RY-sqH-6,sqW,sqH,3,null,'rgba(255,255,255,.95)',3.2);

  // 3. Broadcast Jumbotron Answer Sign above the backboard
  if(!courtView||!free){
  const sw=free?220:282,sh=free?54:84;
  const sy=by-sh-14;
  c.save();
  c.shadowColor=col;c.shadowBlur=active?18:6;
  const signG=c.createLinearGradient(x-sw/2,sy,x+sw/2,sy+sh);
  signG.addColorStop(0,'rgba(10,16,36,.94)');
  signG.addColorStop(1,'rgba(6,10,24,.97)');
  rect(x-sw/2,sy,sw,sh,15,signG,col,active?3.5:2);
  c.shadowBlur=0;
  // Subtle top neon highlight on sign
  rect(x-sw/2+14,sy+2,sw-28,2.5,2,col);
  if(!free){
    const badgeG=c.createLinearGradient(0,sy+14,0,sy+sh-14);
    if(i===0){badgeG.addColorStop(0,'#8cffff');badgeG.addColorStop(1,'#00b4d8')}
    else{badgeG.addColorStop(0,'#ffe082');badgeG.addColorStop(1,'#ff6a3d')}
    rect(x-sw/2+15,sy+15,58,sh-30,10,badgeG);
    text(L[i],x-sw/2+44,sy+sh/2+1,36,'#071020',900);
    if(!courtView||!gamePaused())fitted(curQ[i+1],x+33,sy+sh/2+1,176,46,'#ffffff');
  }else{
    text('SHOOT HERE',x,sy+sh/2+1,22,'#ffd059',900);
  }
  if(locked&&!courtView){
    path([[x-10,sy-10],[x+10,sy-10],[x,sy+2]],GREEN);
    rect(x-72,RY+68,144,26,8,'rgba(6,44,24,.92)',GREEN,2);
    text(phase==='shoot'?'SHOT LOCKED':handActive?(free?'✓ READY':'✓ TILT'):'✓ AIM READY',x,RY+81,13.5,'#c8ffd8',900);
  }
  c.restore();

  }
  // 4. Rim Mounting Bracket + Realistic Braided White Nylon Net (behind ball)
  const rimR=free?56:51,rimRy=13;
  rect(x-13,RY-14,26,18,3,'#b83a14','#ff8c42',1.5);
  const sway=shot&&shot.willScore&&shot.target===i&&shot.crossed?Math.sin((frame-shot.crossTime)/48)*Math.max(0,1-(frame-shot.crossTime)/680)*11:0;
  const n=12,netH=free?66:60,botR=rimR*.52;
  for(let j=0;j<n;j++){
    const a1=Math.PI*2*j/n,a2=a1+.28,a3=a1+.58;
    const ax=x+Math.cos(a1)*rimR,ay=RY+Math.sin(a1)*rimRy;
    const midX=x+Math.cos(a2)*(rimR*.74)+sway*.5,midY=RY+netH*.52+Math.sin(a2)*(rimRy*.75);
    const bx1=x+Math.cos(a2)*botR+sway,by1=RY+netH+Math.sin(a2)*(rimRy*.55);
    const bx2=x+Math.cos(a3)*botR+sway,by2=RY+netH+Math.sin(a3)*(rimRy*.55);
    line(ax,ay,midX,midY,'rgba(245,248,255,.78)',2);
    line(midX,midY,bx1,by1,'rgba(235,240,250,.72)',1.8);
    line(ax,ay,bx2,by2,'rgba(255,255,255,.45)',1.3);
  }
  ellipse(x+sway,RY+netH,botR,rimRy*.55,null,'rgba(240,245,255,.7)',1.6);

  // Back half of breakaway rim
  c.beginPath();c.ellipse(x,RY,rimR,rimRy,0,Math.PI,Math.PI*2);c.strokeStyle='#a8300e';c.lineWidth=8;c.stroke();
  c.beginPath();c.ellipse(x,RY-1.5,rimR,rimRy,0,Math.PI,Math.PI*2);c.strokeStyle='#ff8c38';c.lineWidth=3.5;c.stroke();
  // Full rim base (frontRim() will overdraw front arc after ball drops through)
  c.beginPath();c.ellipse(x,RY,rimR,rimRy,0,0,Math.PI);c.strokeStyle='#c93e14';c.lineWidth=8;c.stroke();
  c.beginPath();c.ellipse(x,RY-1.5,rimR,rimRy,0,0,Math.PI);c.strokeStyle='#ff9a42';c.lineWidth=3.5;c.stroke();
  c.restore();
}

function frontRim(x){
  const free=mode==='free',rimR=free?56:51,rimRy=13;
  c.save();
  c.beginPath();c.ellipse(x,RY,rimR,rimRy,0,0,Math.PI);c.strokeStyle='#b8320e';c.lineWidth=8.5;c.stroke();
  c.beginPath();c.ellipse(x,RY-1.5,rimR,rimRy,0,0,Math.PI);c.strokeStyle='#ff9e45';c.lineWidth=3.5;c.stroke();
  c.restore();
}

function ball(x,y,r,rot=0,onFire=false){
  c.save();c.translate(x,y);
  if(onFire){
    const aura=c.createRadialGradient(0,0,r*.55,0,0,r*1.65);
    aura.addColorStop(0,'rgba(255,224,95,.72)');
    aura.addColorStop(.5,'rgba(255,95,30,.45)');
    aura.addColorStop(.8,'rgba(255,46,136,.22)');
    aura.addColorStop(1,'rgba(255,40,0,0)');
    ellipse(0,0,r*1.65,r*1.65,aura);
  }
  c.rotate(rot);
  c.shadowColor=onFire?'#ff7b1c':'rgba(0,0,0,.62)';
  c.shadowBlur=onFire?22:14;
  c.shadowOffsetY=onFire?0:5;
  const g=c.createRadialGradient(-r*.34,-r*.38,r*.06,0,0,r*1.05);
  g.addColorStop(0,onFire?'#fff4a8':'#ffbe6b');
  g.addColorStop(.32,onFire?'#ff9124':'#e36c1e');
  g.addColorStop(.78,onFire?'#c92a14':'#9c3810');
  g.addColorStop(1,onFire?'#6e1008':'#4f1907');
  ellipse(0,0,r,r,g,'#3d1608',1.2);
  c.shadowBlur=0;c.shadowOffsetY=0;
  c.save();c.beginPath();c.arc(0,0,r-.6,0,Math.PI*2);c.clip();
  // Leather pebble grain texture
  for(let i=0;i<42;i++){
    const a=i*2.39996,rr=r*Math.sqrt(i/42)*.92;
    ellipse(Math.cos(a)*rr,Math.sin(a)*rr,r*.024,r*.024,'rgba(45,14,4,.28)');
  }
  // Recessed black rubber channel seams with subtle bevel
  const sw=Math.max(1.6,r*.072);
  line(-r,0,r,0,'#240f08',sw);
  line(0,-r,0,r,'#240f08',sw);
  for(const sign of [-1,1]){
    c.beginPath();c.moveTo(sign*r*.57,-r);c.bezierCurveTo(sign*r*.04,-r*.35,sign*r*.04,r*.35,sign*r*.57,r);
    c.strokeStyle='#240f08';c.lineWidth=sw;c.stroke();
  }
  // Overhead arena spotlight specular sheen
  const spec=c.createRadialGradient(-r*.34,-r*.4,1,-r*.32,-r*.36,r*.45);
  spec.addColorStop(0,'rgba(255,255,255,.42)');
  spec.addColorStop(.5,'rgba(255,240,210,.12)');
  spec.addColorStop(1,'rgba(255,255,255,0)');
  ellipse(-r*.32,-r*.36,r*.42,r*.32,spec);
  c.restore();c.restore();
}

function pos(p){
  const x=shot.x+(shot.dest-shot.x)*p;
  const y=shot.y+(RY-shot.y)*p-205*Math.sin(Math.PI*p);
  return [x,y,34-(34-17*(mode==='free'?1.48:1.38))*p];
}

function drawFreeThrowMeter(t,ctx){
  if(mode!=='free'||phase==='idle'||phase==='done')return;
  const cfg=ftCfg();
  const v=ft.locked?ft.lockedVal:ft.val;
  const zone=ftZone(v);
  const inGreen=zone==='green';
  const barX=906,barY=116,barW=44,barH=356;
  const padX=42,panelX=barX-padX,panelY=barY-48,panelW=barW+padX*2,panelH=barH+(ctx===meterContext?68:102);
  const pulse=.5+.5*Math.sin(t/120);

  ctx.save();
  if(ctx===meterContext)ctx.translate(-827,-42);
  // Outer dark glass panel
  ctx.fillStyle='rgba(7,13,28,.88)';
  ctx.strokeStyle=ft.locked?(inGreen?'#4dff9b':zone==='low-near'?'#ffd45a':'#ff6b7a'):(inGreen?'#4dff9b':(ft.holding?'#ffd45a':'rgba(255,255,255,.26)'));
  ctx.lineWidth=inGreen||ft.holding?3.5:2;
  if(inGreen&&!ft.locked){ctx.shadowColor='#4dff9b';ctx.shadowBlur=18+pulse*10}
  else if(ft.holding&&!ft.locked){ctx.shadowColor='#ffd45a';ctx.shadowBlur=14}
  ctx.beginPath();ctx.roundRect(panelX,panelY,panelW,panelH,18);ctx.fill();ctx.stroke();
  ctx.shadowBlur=0;

  // Header label
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='900 15px system-ui,sans-serif';
  ctx.fillStyle=inGreen?'#7dffb3':(ft.holding?'#ffe066':'#cbd5e1');
  const result=inGreen?'GREEN!':zone==='low-near'?'ALMOST!':'MISSED';
  const action=handActive?'ARMS UP!':'RELEASE!';
  ctx.fillText(ft.locked?result:(inGreen?action:ctx===meterContext?'POWER':'SHOT METER'),barX+barW/2,panelY+24);

  // Track background & zones (clipped to rounded rect)
  ctx.save();
  ctx.beginPath();ctx.roundRect(barX,barY,barW,barH,14);ctx.clip();

  // Below RED zone (bottom)
  const redGrad=ctx.createLinearGradient(barX,barY,barX,barY+barH);
  redGrad.addColorStop(0,'#ef4444');
  redGrad.addColorStop(1,'#991b1b');
  ctx.fillStyle=redGrad;
  ctx.fillRect(barX,barY,barW,barH);

  // Middle YELLOW/AMBER warning zone
  const yTop=barY;
  const yH=barH*(1-cfg.yellowMin);
  const yGrad=ctx.createLinearGradient(barX,barY,barX,barY+yH);
  yGrad.addColorStop(0,'#fde047');
  yGrad.addColorStop(1,'#f59e0b');
  ctx.fillStyle=yGrad;
  ctx.fillRect(barX,yTop,barW,yH);

  // Up GREEN sweet spot (top!)
  const gH=barH*(1-cfg.greenMin);
  const gGrad=ctx.createLinearGradient(barX,barY,barX,barY+gH);
  gGrad.addColorStop(0,inGreen?'#86efac':'#4ade80');
  gGrad.addColorStop(.55,inGreen?'#22c55e':'#16a34a');
  gGrad.addColorStop(1,inGreen?'#4ade80':'#15803d');
  ctx.fillStyle=gGrad;
  ctx.fillRect(barX,barY,barW,gH);

  // Crisp threshold line at bottom of GREEN zone & glossy highlight
  ctx.fillStyle='rgba(255,255,255,.16)';
  ctx.fillRect(barX,barY,barW*.35,barH);
  ctx.strokeStyle='rgba(255,255,255,.85)';
  ctx.lineWidth=2.5;
  ctx.beginPath();ctx.moveTo(barX+2,barY+gH);ctx.lineTo(barX+barW-2,barY+gH);ctx.stroke();
  ctx.restore();

  // Track border
  ctx.strokeStyle='rgba(255,255,255,.55)';ctx.lineWidth=2;
  ctx.beginPath();ctx.roundRect(barX,barY,barW,barH,14);ctx.stroke();

  if(ctx!==meterContext){
  // Side callout badge for UP GREEN zone
  const greenMidY=barY+gH/2;
  ctx.fillStyle=inGreen?'#4dff9b':'#22c55e';
  ctx.beginPath();ctx.roundRect(barX+barW+10,greenMidY-14,72,28,8);ctx.fill();
  ctx.fillStyle='#041b0c';ctx.font='900 13px system-ui,sans-serif';
  ctx.fillText('GREEN',barX+barW+46,greenMidY+1);

  // UP GREEN / BELOW RED labels inside track
  ctx.font='900 11px system-ui,sans-serif';
  ctx.fillStyle='#041b0c';
  ctx.fillText('UP',barX+barW/2,barY+16);
  ctx.fillStyle='rgba(255,255,255,.92)';
  ctx.fillText('RED',barX+barW/2,barY+barH-16);

  }
  // Moving indicator bar (v=1 top, v=0 bottom)
  const indY=barY+barH*(1-v);
  ctx.save();
  if(inGreen){ctx.shadowColor='#4dff9b';ctx.shadowBlur=18}
  else{ctx.shadowColor='#ffffff';ctx.shadowBlur=10}
  ctx.fillStyle=inGreen?'#ffffff':'#f8fafc';
  ctx.strokeStyle=inGreen?'#16a34a':'#0f172a';
  ctx.lineWidth=2.5;
  ctx.beginPath();ctx.roundRect(barX-10,indY-7,barW+20,14,7);ctx.fill();ctx.stroke();

  // Left & right pointer triangles
  ctx.fillStyle=inGreen?'#4dff9b':'#ffd45a';
  ctx.beginPath();
  ctx.moveTo(barX-22,indY-8);ctx.lineTo(barX-10,indY);ctx.lineTo(barX-22,indY+8);ctx.closePath();ctx.fill();
  ctx.beginPath();
  ctx.moveTo(barX+barW+22,indY-8);ctx.lineTo(barX+barW+10,indY);ctx.lineTo(barX+barW+22,indY+8);ctx.closePath();ctx.fill();
  ctx.restore();

  if(ctx===meterContext){ctx.restore();return}
  // Footer status pill
  const footY=barY+barH+28;
  let footText=inGreen?action:(handActive||ft.holding?'WAIT FOR GREEN':'HOLD & RELEASE');
  let footBg='rgba(255,255,255,.1)';
  let footCol='#e2e8f0';
  if(ft.locked){
    if(inGreen){footText='PERFECT!';footBg='rgba(34,197,94,.28)';footCol='#86efac'}
    else if(zone==='low-near'){footText='ALMOST!';footBg='rgba(245,158,11,.28)';footCol='#fde68a'}
    else{footText='TOO LOW';footBg='rgba(239,68,68,.28)';footCol='#fca5a5'}
  }else if(inGreen){
    footBg='rgba(34,197,94,.32)';footCol='#86efac';
  }else if(ft.holding){
    footBg='rgba(245,158,11,.25)';footCol='#fde68a';
  }
  ctx.fillStyle=footBg;
  ctx.beginPath();ctx.roundRect(panelX+10,footY-15,panelW-20,30,10);ctx.fill();
  ctx.fillStyle=footCol;
  ctx.font='900 12px system-ui,sans-serif';
  ctx.fillText(footText,barX+barW/2,footY+1);
  ctx.restore();
}

function paintGame(t){
  bg();
  if($('shell').dataset.theme==='christmas')c.drawImage(christmasArt,0,0);
  hoops().forEach((x,i)=>hoop(i,x));
  const onFire=streak>=3;
  if(phase==='ready'||phase==='idle'||(phase==='feedback'&&timedOut)){
    const dest=hx(),sx=mode==='quiz'?STARTX:640,y=STARTY+Math.sin(t/300)*3;
    ellipse(sx,548,41,9,'#583a2e55');
    if(phase==='ready'&&!gamePaused()&&targetReady()&&!(courtView&&mode==='free')){
      const freeGreen=mode==='free'&&ftZone(ft.val)==='green';
      const arcCol=mode==='free'?(freeGreen?'#4dff77':'#ffb830'):(onFire?'#ffae33':'#4dff77');
      const arcGlow=mode==='free'?(freeGreen?GREEN:'#ff9d2e'):(onFire?'#ff7b1c':GREEN);
      c.save();c.beginPath();
      for(let k=0;k<=60;k++){const p=k/60,x=sx+(dest-sx)*p,yy=STARTY+(RY-STARTY)*p-205*Math.sin(Math.PI*p);k?c.lineTo(x,yy):c.moveTo(x,yy)}
      c.strokeStyle=arcCol;c.lineWidth=freeGreen?5:4;c.setLineDash([10,9]);
      c.shadowColor=arcGlow;c.shadowBlur=freeGreen?18:12;c.stroke();c.setLineDash([]);
      ellipse(dest,RY,18,9,null,arcCol,3);c.restore();
    }
    ball(sx,y,43,.12*Math.sin(t/600),onFire);
  }
  if(shot){
    const p=(t-shot.start)/920;
    if(p<1){
      const [x,y,r]=pos(Math.max(0,p));
      for(let k=5;k>=1;k--){
        const [xx,yy,rr]=pos(Math.max(0,p-k*.026));
        ellipse(xx,yy,rr*(onFire?.72:.55),rr*(onFire?.72:.55),onFire?`rgba(255,${90+k*25},25,${.32-k*.04})`:`rgba(255,182,77,${.16-k*.018})`);
      }
      const shScale=Math.max(.32,1-(548-y)/460);
      ellipse(x,548,42*shScale,9*shScale,`rgba(0,0,0,${(.38*shScale).toFixed(2)})`);
      ball(x,y,r,p*5,onFire);
    }else{
      const f=(t-shot.crossTime)/1000;
      if(f<.85){
        if(shot.willScore){
          const y=RY+Math.min(225,65*f+450*f*f);
          const r=17*(mode==='free'?1.48:1.38)+f*7;
          ball(shot.dest,y,r,5+f*5,onFire);
          if(y<RY+24)frontRim(shot.dest);
        }else{
          // Clank & bounce outward off the rim!
          const bx=shot.dest+shot.bounceSide*(185*f);
          const by=RY-125*f+580*f*f;
          const r=17*(mode==='free'?1.48:1.38)+f*6;
          ball(bx,by,r,5-shot.bounceSide*f*9,false);
        }
      }
    }
  }
  for(const p of particles){
    const a=(t-p.t)/1000;
    if(a<1){c.globalAlpha=1-a;c.fillStyle=p.col;c.fillRect(p.x+p.vx*a,p.y+p.vy*a+220*a*a,p.r,p.r*1.8)}
  }
  c.globalAlpha=1;
  if(courtView&&mode==='free'){
    meterContext.clearRect(0,0,$('shootMeter').width,$('shootMeter').height);
    drawFreeThrowMeter(t,meterContext);
  }else{
    drawFreeThrowMeter(t,c);
  }
}

function draw(t){
  rafDrawId=requestAnimationFrame(draw);
  if(gamePaused())return;
  frame=t;
  updateFreeMeter(t);
  updateQuizTimer(t);
  if(shot&&!shot.crossed&&t-shot.start>=920){
    shot.crossed=true;shot.crossTime=t;impact(t);
  }
  if(shot&&shot.crossed&&t-shot.crossTime>=850)shot=null;
  paintGame(t);
  particles=particles.filter(p=>t-p.t<1000);
  if(phase==='feedback'&&t-feedbackAt>1500)advance();
}

function render(){
  const free=mode==='free',curQ=runQs[idx]||qs[0];
  $('side').dataset.free=String(free);
  $('shell').classList.toggle('free-shoot',free);
  $('qtext').classList.toggle('long-question',!free&&String(curQ[0]).length>80);
  const raise=free&&handActive;
  $('hit').hidden=raise;
  cv.setAttribute('aria-label',raise?'Raise both arms in green to shoot':free?'Hold and release to shoot':'Basketball court with answer hoops');
  $('qtext').textContent=raise?'Raise both arms when the bar is green!':free?(ft.endless?'🎄 Party Free-Throw Line — Release in the GREEN!':'Free-Throw Challenge — Release in the GREEN!'):curQ[0];
  $('qnum').textContent=free?'FREE SHOOT':'QUESTION '+String(idx+1).padStart(2,'0');
  $('round').textContent=free?(ft.endless?'SHOT #'+(idx+1):(idx+1)+'/10'):((idx+1)+'/'+runQs.length);
  $('hit').textContent=free?'🏀 HOLD & RELEASE':'🏀 SHOOT';
  $('choices').replaceChildren();
  if(!free){
    for(let i=0;i<2;i++){
      const b=document.createElement('button');b.type='button';b.className='choice';
      const l=document.createElement('i');l.textContent=L[i];
      const s=document.createElement('span');s.textContent=curQ[i+1];
      b.append(l,s);b.addEventListener('click',()=>setAim(i));$('choices').append(b);
    }
  }else{
    const bar=document.createElement('div');bar.className='ft-bar';
    const spdGrp=document.createElement('div');spdGrp.className='ft-group';
    const spdLbl=document.createElement('span');spdLbl.className='ft-label';spdLbl.textContent='Speed';
    spdGrp.append(spdLbl);
    for(const [key,cfg] of Object.entries(FT_SPEEDS)){
      const btn=document.createElement('button');
      btn.type='button';
      btn.className='ft-pill'+(ft.speedKey===key?' active':'');
      btn.textContent=cfg.label;
      btn.addEventListener('click',()=>{if(!ft.locked){gesture.cancel();ft.speedKey=key;render()}focusGame()});
      spdGrp.append(btn);
    }
    const modeGrp=document.createElement('div');modeGrp.className='ft-group';
    const partyBtn=document.createElement('button');
    partyBtn.type='button';
    partyBtn.className='ft-pill party'+(ft.endless?' active':'');
    partyBtn.textContent=ft.endless?'🎄 Party Line: Endless':'🏆 10-Shot Round';
    partyBtn.addEventListener('click',()=>{
      ft.endless=!ft.endless;
      if(!ft.endless&&idx>=10){start();return}
      render();focusGame();
    });
    modeGrp.append(partyBtn);
    const tip=document.createElement('div');
    tip.className='ft-tip';
    tip.textContent=raise?'Lower both arms between shots.':'Hold SHOOT / ENTER & release in GREEN • 3+ streak = 🔥 ON FIRE';
    bar.append(spdGrp,modeGrp,tip);
    $('choices').append(bar);
  }
  syncQuizTimerUI();
  update();
}

function update(){
  if(mode==='free')return;
  const curQ=runQs[idx]||qs[0];
  [...$('choices').children].forEach((b,i)=>{
    b.classList.toggle('selected',i===aim);
    b.classList.toggle('aimLocked',targetGreen(i));
    b.classList.toggle('correct',phase==='feedback'&&(!race.running||lastOK)&&i===curQ[3]);
    b.classList.toggle('wrong',phase==='feedback'&&!timedOut&&i===aim&&!lastOK);
    b.setAttribute('aria-pressed',String(i===aim));
  });
}

function setAim(i){
  if(gamePaused()||!['ready','idle'].includes(phase))return;
  aim=mode==='free'?0:Math.max(0,Math.min(1,i));
  update();
}

function points(){
  $('score').textContent=score;
  $('streak').textContent=streak>=3?'🔥'+streak:String(streak);
  $('streakStat').classList.toggle('onfire',streak>=3);
}

function hint(){
  if(gamePaused())return 'Press SPACE or tap the overlay to start / resume.';
  if(mode==='free')return handActive?'Lift both hands above your head to shoot. Lower them between shots.':'Hold SHOOT, court, or ENTER and release when the bar is in GREEN! SPACE pauses.';
  if(handActive)return 'Raise both arms and tilt them together. Left shoots A. Right shoots B.';
  return 'Aim with A/B or arrows. Press ENTER to shoot. SPACE pauses.';
}

function fire(liftPower=null){
  const raisedArms=liftPower!==null;
  if(gamePaused()||(race.session&&!race.running)||phase!=='ready'||!$('modal').hidden||!$('raceModal').hidden||!$('confirmModal').hidden)return;
  const curQ=runQs[idx]||qs[0];
  let willScore=aim===curQ[3];
  let bounceSide=aim===0?-1:1;
  let zone='';
  if(mode==='free'){
    ft.locked=true;
    ft.lockedVal=liftPower??ft.val;
    ft.holding=false;
    $('hit').classList.remove('holding');
    zone=ftZone(ft.lockedVal);
    ft.lastResult=zone;
    willScore=zone==='green';
    bounceSide=ft.lockedVal>=.5?1:-1;
  }
  quizTimer.lastT=0;phase='shoot';armTilt.cancel();gesture.cancel();poseAimValid=false;$('hit').disabled=true;update();
  shot={
    x:mode==='quiz'?STARTX:640,
    y:STARTY,
    dest:willScore?hx():hx()+bounceSide*(zone==='low'?70:38),
    target:aim,
    willScore,
    bounceSide,
    raisedArms,ftZone:zone,
    start:performance.now(),
    crossed:false
  };
  $('hint').textContent=mode==='free'?(willScore?'GREEN RELEASE! Ball in the air…':'Off the mark! Ball in the air…'):'Ball in the air…';
  ensureAudio();
}

function impact(t){
  if(phase!=='shoot')return;
  const curQ=runQs[idx]||qs[0];
  lastOK=shot?shot.willScore:(mode==='free'||aim===curQ[3]);
  let gain=0;
  if(lastOK){
    made++;streak++;
    gain=streak>=3?3:2;
    score+=gain;
  }else{
    streak=0;
  }
  if(race.running){
    if(!lastOK)race.active.wrong++;
    $('raceProgress').textContent=made+' / '+runQs.length+' correct';
    if(lastOK&&idx===runQs.length-1){phase='feedback';stopRace()}
  }
  points();phase='feedback';feedbackAt=t;update();
  if(lastOK)playSwish(streak>=3);else playRimClank();
  const toast=$('toast');
  const z=shot?shot.ftZone:'';
  if(shot?.raisedArms){
    toast.textContent=lastOK?(streak>=3?`🔥 ON FIRE! +${gain} PTS`:`SWISH! +${gain} PTS`):
      z==='low-near'?'ALMOST! • YELLOW':'MISS • RED';
    $('hint').textContent='Lower both arms for the next shot.';
  }else if(mode==='free'){
    const missMsg=z==='low-near'?'ALMOST! AIM HIGHER INTO GREEN!':'TOO LOW! IN THE RED — CLANK!';
    toast.textContent=lastOK?(streak>=3?`🔥 GREEN ON FIRE! +${gain} PTS (${streak} STREAK)`:`GREEN RELEASE! SWISH! +${gain} PTS`):missMsg;
    $('hint').textContent=lastOK?'Perfect green release! Next shooter step up!':'Missed the green zone! Next shooter step up!';
  }else{
    toast.textContent=lastOK?(streak>=3?`🔥 ON FIRE! +${gain} PTS (${streak} STREAK)`:`SWISH! +${gain} POINTS`):race.running?'CLANK! TRY AGAIN • TIMER RUNNING':'CLANK! Wrong • Correct: '+L[curQ[3]];
    $('hint').textContent=lastOK?'Swish! Get ready for the next shot.':'Clank! Bounced off the rim — wrong answer.';
  }
  toast.style.color=lastOK?(streak>=3?'#ffe066':'#a8ffbb'):'#ffb3b3';
  toast.style.borderColor=lastOK?(streak>=3?'#ff9d2e':'#50ff83'):'#ff7b82';
  if(z==='low-near'){toast.style.color='#ffe79c';toast.style.borderColor='#ffc64a'}
  toast.hidden=false;
  const px=shot?shot.dest:hx();
  for(let i=0;i<44;i++){
    particles.push({
      x:px,y:RY,
      vx:(Math.random()-.5)*(lastOK?420:260),
      vy:-Math.random()*(lastOK?250:180),
      r:3+Math.random()*5,
      col:lastOK?(streak>=3?['#ffea70','#ff8c24','#ff4f1f'][i%3]:['#ffd369','#fff','#82ffbc'][i%3]):['#ff7575','#ffaa75'][i%2],
      t
    });
  }
}

function advance(){
  if(phase!=='feedback')return;
  $('toast').hidden=true;$('timeoutX').hidden=true;timedOut=false;shot=null;
  if(race.running&&!lastOK){
    phase='ready';aim=0;resetGesture();render();$('hit').disabled=false;
    $('hint').textContent='Try again — stopwatch is still running!';
    return;
  }
  if(mode==='free'){
    if(!ft.endless&&idx===9){finish();return}
    idx++;phase='ready';aim=0;resetFreeMeter();resetFrontLock();
    render();$('hit').disabled=false;$('hint').textContent=hint();
    return;
  }
  if(idx===runQs.length-1){finish();return}
  idx++;phase='ready';aim=handActive&&handDetected&&mode==='quiz'?handZone:0;
  resetQuizTimer();render();$('hit').disabled=false;$('hint').textContent=hint();
}

function start(){
  armTilt.reset();gesture.reset();
  normalPaused=!race.session;normalHasStarted=false;normalPausedAt=performance.now();
  resetGesture();idx=score=streak=made=0;
  aim=handActive&&handDetected&&mode==='quiz'?handZone:0;
  phase='ready';shot=null;particles=[];timedOut=false;resetFreeMeter();resetQuizTimer();
  $('toast').hidden=true;$('timeoutX').hidden=true;$('overlay').hidden=true;
  points();render();$('hit').disabled=false;$('hint').textContent=hint();
  if(!race.session){raceControls();focusGame()}
}

function finish(){
  normalPaused=false;phase='done';timedOut=false;$('timeoutX').hidden=true;$('hit').disabled=true;
  $('courtPause').disabled=true;
  playFanfare();
  const p=$('panel');p.replaceChildren();
  if(race.session&&race.active&&race.active.time!==null){
    const e=document.createElement('div');e.className='eyebrow';e.textContent='TEAM RUN COMPLETE';
    const h=document.createElement('h2');h.textContent=race.active.name;
    const d=document.createElement('p');d.textContent='🏁 '+clockText(race.active.time)+' • '+made+'/'+runQs.length+' correct • '+race.active.wrong+' wrong attempts';
    const b=document.createElement('button');b.type='button';b.className='primary';b.textContent='🏆 TEAM LEADERBOARD';b.addEventListener('click',()=>showRace());
    p.append(e,h,d,b);$('overlay').hidden=false;$('hint').textContent='Time recorded. Start the next team from the leaderboard.';
    raceControls();showRace();return;
  }
  const total=mode==='free'?10:runQs.length;
  const e=document.createElement('div');e.className='eyebrow';e.textContent='GAME COMPLETE';
  const h=document.createElement('h2');h.textContent=made===total?'Perfect game! 🏆':'Great effort!';
  const d=document.createElement('p');d.textContent=`${made} / ${total} ${mode==='free'?'baskets':'correct answers'} • ${score} points`;
  const b=document.createElement('button');b.type='button';b.className='primary';b.textContent='PLAY AGAIN';b.addEventListener('click',start);
  p.append(e,h,d,b);$('overlay').hidden=false;$('hint').textContent='Match complete.';
}

/* Pointer, Tap-to-Resume & Keyboard Controls */
function pointer(e){
  const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)*W/r.width;
  setAim(X.reduce((b,v,i)=>Math.abs(x-v)<Math.abs(x-X[b])?i:b,0));
}
function startFreeHold(){
  if(mode!=='free'||handActive||gamePaused()||phase!=='ready'||ft.locked||!$('modal').hidden||!$('raceModal').hidden||!$('confirmModal').hidden)return false;
  ft.holding=true;
  $('hit').classList.add('holding');
  ensureAudio();
  return true;
}
function releaseFreeHold(){
  if(mode!=='free'||!ft.holding)return;
  ft.holding=false;
  $('hit').classList.remove('holding');
  fire();
}
cv.addEventListener('pointermove',e=>{if(!handActive&&(e.pointerType==='mouse'||e.buttons))pointer(e)});
cv.addEventListener('pointerdown',e=>{
  if(mode==='free'){
    e.preventDefault();
    startFreeHold();
    return;
  }
  pointer(e);if(e.pointerType==='mouse'||courtView)fire();
  if(e.pointerType!=='mouse')e.preventDefault();
});
$('hit').addEventListener('pointerdown',e=>{
  if(mode==='free'){
    e.preventDefault();
    startFreeHold();
  }
});
window.addEventListener('pointerup',()=>{if(ft.holding)releaseFreeHold()});
window.addEventListener('pointercancel',()=>{if(ft.holding){ft.holding=false;$('hit').classList.remove('holding')}});
$('hit').addEventListener('click',e=>{
  if(mode==='free'){
    if(!handActive&&e.detail===0)fire();
    return;
  }
  fire();
});
$('start').addEventListener('click',start);
$('racePause').addEventListener('click',()=>{focusGame();toggleGamePause()});

$('reset').addEventListener('click',async()=>{
  if(race.session){
    if(inRun()){
      if(!await askConfirm('Restart team run?','Reset '+race.active.name+'\'s stopwatch and restart from Question 1?'))return;
      race.active.wrong=0;race.elapsed=0;
      runQs=race.shuffle?buildShuffledRun(qs):qs;
      $('raceClock').textContent='00:00.00';$('raceProgress').textContent='0 / '+runQs.length+' correct';
      start();race.started=0;race.running=false;race.pausedAt=performance.now();
      raceControls();update();$('hint').textContent='Press SPACE or tap READY — stopwatch has not started.';focusGame();
    }else if(phase!=='feedback')showRace();
    return;
  }
  start();
});

$('mode').addEventListener('change',()=>selectMode($('mode').value));
$('sound').addEventListener('click',()=>{sound=!sound;setIcon('sound',sound?'sound':'mute',sound?'Mute sound':'Unmute sound',!sound)});
function setCourtView(active){
  courtView=active;
  const nextRight=active?942:861;
  if(shot&&mode==='quiz'){
    if(shot.target===1)shot.dest+=nextRight-X[1];
    shot.x=active?640:590;
  }
  X[1]=nextRight;STARTX=active?640:590;
  $('shell').classList.toggle('court-view',active);
  setIcon('full',active?'exitfull':'full',active?'Exit full screen (Esc)':'Full screen (F)',active);
  paintGame(frame||performance.now());
  if($('homeMenu').hidden&&$('modal').hidden&&$('raceModal').hidden&&$('confirmModal').hidden)focusGame();
}

async function toggleCourtView(){
  if(changingCourtView)return;
  changingCourtView=true;
  const entering=!courtView;
  setCourtView(entering);
  try{
    if(entering)await $('shell').requestFullscreen?.();
    else if(document.fullscreenElement)await document.exitFullscreen();
  }catch{
    // Keep the maximized game layout when the browser does not grant native full screen.
  }finally{
    changingCourtView=false;
  }
  if(entering&&courtView&&mode==='free'&&!stream&&!handBusy)camera();
}

$('full').addEventListener('click',toggleCourtView);
$('courtExit').addEventListener('click',toggleCourtView);
$('courtCamera').addEventListener('click',()=>{focusGame();camera()});
$('courtPause').addEventListener('click',()=>{focusGame();toggleGamePause()});
function revealTools(){
  if(!courtView)return;
  $('camBox').classList.add('show-tools');
  clearTimeout(cameraToolsTimeout);
  cameraToolsTimeout=setTimeout(()=>$('camBox').classList.remove('show-tools'),2100);
}
$('camBox').addEventListener('pointerdown',revealTools);
$('camBox').addEventListener('pointermove',revealTools);

window.addEventListener('keydown',e=>{
  if(!$('confirmModal').hidden){
    if(e.key==='Escape'){e.preventDefault();closeConfirm(false)}
    return;
  }
  const space=e.code==='Space'||e.key===' '||e.key==='Spacebar';
  const typing=e.target?.isContentEditable||['INPUT','TEXTAREA'].includes(e.target?.tagName);
  if(courtView&&e.key==='Escape'&&!typing&&$('modal').hidden&&$('raceModal').hidden){
    e.preventDefault();if(!e.repeat)toggleCourtView();return;
  }
  if(!$('homeMenu').hidden||!$('modal').hidden||!$('raceModal').hidden||typing)return;
  if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='f'){
    e.preventDefault();if(!e.repeat)toggleCourtView();return;
  }
  if((e.target?.id==='pauseResumeBtn'||e.target?.closest?.('.court-camera-tools'))&&(space||e.key==='Enter'))return;
  if(courtView&&mode==='quiz'&&!race.session&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='e'){
    e.preventDefault();if(!e.repeat)$('edit').click();return;
  }
  if(space){
    e.preventDefault();e.stopImmediatePropagation();if(e.repeat)return;
    if(inRun()||(!race.session&&['ready','shoot','feedback'].includes(phase))){focusGame();toggleGamePause();return}
    if(['idle','done'].includes(phase)){if(race.session)showRace();else{start();if(gamePaused())toggleGamePause()}}
    return;
  }
  if(e.target?.tagName==='SELECT')return;
  if(e.code==='Enter'||e.key==='Enter'){
    if(['ready','shoot','feedback'].includes(phase)){
      e.preventDefault();e.stopImmediatePropagation();
      if(!e.repeat){
        if(mode==='free')startFreeHold();
        else fire();
      }
    }
    return;
  }
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setAim(aim+(e.key==='ArrowLeft'?-1:1))}
  else if(L.includes(e.key.toUpperCase()))setAim(L.indexOf(e.key.toUpperCase()));
  else if(/^[1-2]$/.test(e.key))setAim(+e.key-1);
},{capture:true});
window.addEventListener('keyup',e=>{
  if((e.code==='Enter'||e.key==='Enter')&&mode==='free'&&ft.holding){
    e.preventDefault();
    releaseFreeHold();
  }
});

/* Question Editor, Presets & .txt Import/Export */
function serialize(a){return a.map(q=>q.slice(0,3).concat(L[q[3]]).join(' | ')).join('\n')}
function populateDecks(){
  const sel=$('deckSelect');sel.replaceChildren();
  for(const name of Object.keys(PRESET_DECKS)){
    const opt=document.createElement('option');opt.value=name;opt.textContent=name;sel.append(opt);
  }
}
populateDecks();

$('edit').addEventListener('click',()=>{$('editor').value=serialize(qs);$('err').textContent='';$('modal').hidden=false});
$('cancel').addEventListener('click',()=>{$('modal').hidden=true});
$('loadDeck').addEventListener('click',()=>{
  const deck=PRESET_DECKS[$('deckSelect').value];
  if(deck){$('editor').value=serialize(deck);$('err').textContent='Loaded "'+$('deckSelect').value+'". Click Save & play to apply.';}
});
$('importTxt').addEventListener('click',()=>$('importFile').click());
$('importFile').addEventListener('change',e=>{
  const file=e.target.files?.[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=()=>{$('editor').value=String(reader.result||'');$('err').textContent='Imported '+file.name+'. Click Save & play to apply.';};
  reader.readAsText(file);
  e.target.value='';
});
$('exportTxt').addEventListener('click',()=>{
  const blob=new Blob([$('editor').value],{type:'text/plain;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='spses-heroes-questions.txt';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
});

$('save').addEventListener('click',async()=>{
  const a=[];
  for(const [i,row] of $('editor').value.trim().split(/\n/).filter(l=>l.trim()).entries()){
    const p=row.split('|').map(s=>s.trim());
    if(p.length!==4||p.some(s=>!s)||!L.includes(p[3].toUpperCase())){
      $('err').textContent='Check line '+(i+1)+': four fields separated by | and correct letter A or B.';
      return;
    }
    a.push(p.slice(0,3).concat(L.indexOf(p[3].toUpperCase())));
  }
  if(!a.length){$('err').textContent='Add at least one question.';return}
  if(race.teams.some(t=>t.time!==null)){
    if(!await askConfirm('Clear previous team times?','Changing questions will clear previous team times so the race stays fair. Continue?'))return;
    race.teams.forEach(t=>{t.time=null;t.wrong=0});
    saveRace();
  }
  qs=a;runQs=qs;
  try{localStorage.setItem(STORE_QS,JSON.stringify(a))}catch{}
  $('modal').hidden=true;
  selectMode('quiz');
});

// Score the first overhead frame. Confirmation filters out brief tracking noise
// without moving a well-timed shot into another bar zone.
// Keep the latch through pauses, tracking gaps and the shot animation.
function createFreeShotGesture(){
  let blocked=false,upSince=null,downSince=null,last=-Infinity,power=0;
  function cancel(){upSince=downSince=null;last=-Infinity}
  function reset(){cancel();blocked=false}
  function step(p,now,aspect=4/3,live=true,meter=ft.val){
    const visible=i=>p?.[i]&&Number.isFinite(p[i].x)&&Number.isFinite(p[i].y)&&(p[i].visibility??1)>=.5;
    if(![11,12,15,16].every(visible)){cancel();return {state:'show'}}
    if(now-last>320||now<last)cancel();
    last=now;
    const width=Math.hypot((p[11].x-p[12].x)*aspect,p[11].y-p[12].y);
    if(!(width>.07)){cancel();return {state:'show'}}
    const shoulders=(p[11].y+p[12].y)/2;
    // Estimate forehead level even when a hand briefly hides the face.
    const head=visible(0)?Math.min(.68,Math.max(.42,(shoulders-p[0].y)/width+.14)):.55;
    const a=(shoulders-p[15].y)/width,b=(shoulders-p[16].y)/width;
    if(blocked){
      if(Math.max(a,b)<head-.17){
        if(downSince===null)downSince=now;
        if(now-downSince>=75)reset();
      }else downSince=null;
      return {state:blocked?'lower':'raise'};
    }
    if(!live||Math.min(a,b)<head){upSince=null;return {state:'raise'}}
    if(upSince===null){upSince=now;power=meter}
    if(now-upSince<80)return {state:'ready'};
    blocked=true;upSince=null;
    return {state:'shoot',power};
  }
  return {step,cancel,reset};
}

// Read left/right as seen in the mirrored preview. Measure each arm separately
// so that a single hand cannot select a basket. No calibration or flick.
function createArmTilt(){
  let candidate=null, since=0, last=-Infinity, blocked=null, neutralSince=null, centered=null;
  function cancel(){candidate=null;neutralSince=null;centered=null;last=-Infinity}
  function reset(){cancel();blocked=null}
  function step(p,now,aspect,live=true){
    const visible=i=>{
      const v=p?.[i];
      return v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&(v.visibility??1)>=.5;
    };
    if(![11,12,13,14,15,16].every(visible)){
      cancel();return {state:'show'};
    }
    if(now-last>280||now<last)cancel();
    last=now;
    const width=Math.hypot((p[11].x-p[12].x)*aspect,p[11].y-p[12].y);
    if(!(width>.07)){cancel();return {state:'show'}}
    const arms=[11,12].map(i=>{
      const s=p[i],e=p[i+2],w=p[i+4];
      return {
        raised:w.y<s.y+.19*width && (w.y<e.y-.045*width||w.y<s.y-.10*width),
        full:(s.x-w.x)*aspect/width, fore:(e.x-w.x)*aspect/width
      };
    });
    const [a,b]=arms;
    const side=(a.full+b.full)/2;
    // Hands held like a basketball can converge between the shoulders.
    // In that case check that both wrists traveled from the middle together.
    if(!a.raised||!b.raised)centered=null;
    else if(Math.abs(side)<.105)centered=[a.full,b.full];
    // A shoulder-to-wrist tilt or a parallel tilt from bent elbows works.
    // Both arms must support the same direction. Sideways body motion cancels.
    function points(dir){
      const pair=(x,y)=>Math.min(x*dir,y*dir)>.115&&(x+y)*dir>.38;
      const together=centered&&Math.abs(p[15].x-p[16].x)*aspect<width*.52&&
        pair(a.full-centered[0],b.full-centered[1]);
      return side*dir>.14 && (pair(a.full,b.full)||pair(a.fore,b.fore)||together);
    }
    const dir=!a.raised||!b.raised?0:points(-1)?-1:points(1)?1:0;
    if(!dir){
      candidate=null;
      if((!a.raised&&!b.raised)||Math.abs(side)<.105){
        if(neutralSince===null)neutralSince=now;
        if(now-neutralSince>=85)blocked=null;
      }else neutralSince=null;
      return {state:blocked!==null?'center':a.raised&&b.raised?'tilt':'raise'};
    }
    neutralSince=null;
    const zone=dir>0?1:0;
    if(!live){candidate=null;return {state:'idle'}}
    if(blocked===zone){candidate=null;return {state:'center'}}
    if(candidate!==zone){candidate=zone;since=now}
    // Confirm across frames, then fire exactly once per tilt.
    if(now-since<95)return {state:'aim',zone};
    blocked=zone;candidate=null;
    return {state:'shoot',zone};
  }
  return {step,cancel,reset};
}

function processGesture(p,now,meter=ft.val){
  handDetected=true;
  const live=!gamePaused()&&phase==='ready'&&$('modal').hidden&&$('raceModal').hidden&&$('confirmModal').hidden&&$('homeMenu').hidden;
  const rawAsp=($('video').videoWidth||320)/($('video').videoHeight||240);
  const aspect=frontLock.lastCrop?rawAsp*frontLock.cropW:rawAsp;
  const lift=mode==='free'?gesture.step(p,now,aspect,live,meter):null;
  const tilt=mode==='free'?null:armTilt.step(p,now,aspect,live);
  if(!live){
    poseAimValid=false;
    sensorState('detected',gamePaused()?'SPACE TO PLAY':phase==='shoot'?'SHOT':phase==='feedback'?'GET READY':'PLAYER DETECTED');
    update();return;
  }
  if(tilt){
    poseAimValid=tilt.zone!==undefined;
    if(poseAimValid){
      handZone=tilt.zone;setAim(tilt.zone);
      const label=tilt.zone===0?'← LEFT · A':'B · RIGHT →';
      if(tilt.state==='shoot')fire();
      sensorState('detected',label);
    }else{
      sensorState('detected',({show:'SHOW BOTH ARMS',raise:'RAISE BOTH ARMS',tilt:'← TILT BOTH →',center:'BACK TO CENTER'})[tilt.state]);
    }
    if(phase==='ready')$('hint').textContent=tilt.state==='center'?'Center or lower both arms for the next shot.':hint();
    update();return;
  }
  poseAimValid=lift.state==='ready'||lift.state==='shoot';
  if(lift.state==='shoot')fire(lift.power);
  const cue={show:'SHOW BOTH HANDS',raise:'RAISE BOTH ARMS',ready:'✓ READY',shoot:'✓ SHOT',lower:'LOWER BOTH ARMS'};
  sensorState('detected',cue[lift.state]);
  if(phase==='ready')$('hint').textContent=lift.state==='lower'?'Lower both arms before the next shot.':hint();
  update();
}

/* Front-Player Lock: crops center shooter zone & locks onto closest person in front */
const frontLock={
  enabled:true,
  // Give both hands room to move. Apply the front lock to the torso.
  cropX:.05, cropW:.90, minShoulder:.12,
  player:null,    // {cx, cy, sw, lastSeen}
  lastCrop:false
};
function resetFrontLock(){frontLock.player=null}
const poseCanvas=document.createElement('canvas');poseCanvas.width=384;poseCanvas.height=360;
const poseCtx=poseCanvas.getContext('2d');

$('qtPills').addEventListener('click',e=>{
  const btn=e.target.closest('.qt-pill');
  if(!btn)return;
  setQuizTimerLimit(Number(btn.dataset.qt));
});
$('frontLockBtn').addEventListener('click',()=>{
  frontLock.enabled=!frontLock.enabled;
  resetFrontLock();
  resetGesture();
  $('frontLockBtn').setAttribute('aria-pressed',String(frontLock.enabled));
  $('frontLockBtn').textContent=frontLock.enabled?'🔒 FRONT LOCK: ON':'🌐 FRONT LOCK: OFF';
  focusGame();
});

function acceptFrontPlayer(h,now){
  if(!frontLock.enabled)return true;
  if(!h||!h[11]||!h[12])return false;
  if((h[11].visibility??1)<.50||(h[12].visibility??1)<.50)return false;
  const cx=(h[11].x+h[12].x)/2,cy=(h[11].y+h[12].y)/2;
  const sw=Math.hypot(h[11].x-h[12].x,h[11].y-h[12].y);
  // Release lock if locked front player left for > 1.1s
  if(frontLock.player&&now-frontLock.player.lastSeen>1100){
    frontLock.player=null;
  }
  // Ignore anyone standing too far back or hugging extreme edges
  const margin=.24;
  if(sw<frontLock.minShoulder||cx<margin||cx>1-margin)return false;
  if(!frontLock.player){
    frontLock.player={cx,cy,sw,lastSeen:now};
    return true;
  }
  const lp=frontLock.player;
  const dist=Math.hypot(cx-lp.cx,cy-lp.cy);
  // Reject sudden jump to a smaller/background person or someone far off to the side
  if(sw<lp.sw*.70||dist>.28)return false;
  // Smoothly track the locked front shooter
  lp.cx=lp.cx*.72+cx*.28;
  lp.cy=lp.cy*.72+cy*.28;
  lp.sw=lp.sw*.80+sw*.20;
  lp.lastSeen=now;
  return true;
}

const lc=$('landmarks').getContext('2d');let detectionTimer=0;
function drawFrontZoneOverlay(locked=false){
  if(!frontLock.enabled||!handActive)return;
  const xL=frontLock.cropX*320,wC=frontLock.cropW*320,xR=xL+wC;
  lc.save();
  // Dim excluded side zones so it's clear bystanders on the sides are ignored
  lc.fillStyle='rgba(4,8,20,.52)';
  lc.fillRect(0,0,xL,240);
  lc.fillRect(xR,0,320-xR,240);
  // Active front-shooter corridor frame
  lc.strokeStyle=locked?'#4dff9b':'rgba(0,229,255,.75)';
  lc.lineWidth=locked?3:2;
  lc.setLineDash(locked?[]:[6,5]);
  lc.strokeRect(xL+1,4,wC-2,232);
  lc.setLineDash([]);
  lc.restore();
}
function sensorState(state,message){
  const box=$('camBox');
  if(box.dataset.state!==state)box.dataset.state=state;
  box.dataset.ready=String(state==='detected'&&poseAimValid);
  if($('camStatus').textContent!==message)$('camStatus').textContent=message;
  $('camera').classList.toggle('detected',state==='detected');
  if(state!=='detected'){
    lc.clearRect(0,0,320,240);
    if(handActive)drawFrontZoneOverlay(false);
  }
}
function showHand(p){
  lc.clearRect(0,0,320,240);
  if(!courtView)drawFrontZoneOverlay(!!frontLock.player);
  lc.strokeStyle=poseAimValid?'#39ff78':'#ffc64f';lc.fillStyle=lc.strokeStyle;lc.lineWidth=3;lc.shadowColor=lc.strokeStyle;lc.shadowBlur=5;
  const valid=i=>p[i]&&(p[i].visibility??1)>=.50;
  // Map cropped coordinates back onto the full mirrored 320x240 preview
  const mapX=nx=>frontLock.lastCrop?(1-(frontLock.cropX+nx*frontLock.cropW))*320:(1-nx)*320;
  const links=courtView?[[13,15],[14,16]]:[[11,12],[11,13],[13,15],[12,14],[14,16]];
  for(const [i,j] of links){
    if(!valid(i)||!valid(j))continue;
    lc.beginPath();lc.moveTo(mapX(p[i].x),p[i].y*240);lc.lineTo(mapX(p[j].x),p[j].y*240);lc.stroke();
  }
  for(const i of (courtView?[15,16]:[11,12,13,14,15,16]))if(valid(i)){lc.beginPath();lc.arc(mapX(p[i].x),p[i].y*240,4,0,Math.PI*2);lc.fill()}
  lc.shadowBlur=0;
}
function loadScript(src){
  return new Promise((res,rej)=>{
    const s=document.createElement('script'),timeout=setTimeout(()=>{s.remove();rej(Error('Camera model unavailable'))},9500);
    s.src=src;s.onload=()=>{clearTimeout(timeout);res()};s.onerror=()=>{clearTimeout(timeout);rej(Error('Camera model offline'))};
    document.head.append(s);
  })
}
function stopCamera(){
  armTilt.reset();gesture.reset();
  cameraToken++;handActive=false;handBusy=false;cancelAnimationFrame(rafHand);
  if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}
  if(tracker){const old=tracker;tracker=null;Promise.resolve(old.close()).catch(()=>{})}
  $('video').srcObject=null;clearTimeout(detectionTimer);$('video').hidden=true;$('camIdle').hidden=false;
  resetFrontLock();
  sensorState('off','CAMERA OFF');setIcon('camera','cameraoff','Turn camera on',false);
  $('hint').textContent=hint();resetGesture();if(mode==='free'){render();if(gamePaused())paintGame(performance.now())}else update();
}
// Pixel motion alone cannot verify two arms.
function poseUnavailable(token){
  if(token!==cameraToken)return;
  stopCamera();
  sensorState('error','CONNECT & RETRY');
  const manual=mode==='free'?'Hold Enter and release in green.':'Use A/B and Enter.';
  const msg='Connect to the internet and turn the camera on again for two-arm play. '+manual;
  $('status').textContent=msg;$('hint').textContent=msg;
}
async function camera(){
  if(handActive||handBusy){stopCamera();return}
  const token=++cameraToken;handBusy=true;
  setIcon('camera','camera','Cancel camera request',false);sensorState('searching','REQUESTING CAMERA…');
  try{
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera access is blocked in this preview window.');
    let s;
    try{
      s=await navigator.mediaDevices.getUserMedia({video:{width:{ideal:1280},height:{ideal:960},facingMode:'user'},audio:false});
    }catch(firstErr){
      if(firstErr&&/Overconstrained|NotFound|Constraint/i.test(String(firstErr.name||''))){
        s=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
      }else throw firstErr;
    }
    if(token!==cameraToken){s.getTracks().forEach(t=>t.stop());return}
    stream=s;
    const preview=$('video');
    preview.hidden=false;$('camIdle').hidden=true;
    preview.srcObject=s;await preview.play();
    if(token!==cameraToken)return;
    sensorState('searching','LOADING SENSOR…');
    $('status').textContent='';
    try{
      if(!window.Pose)await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/pose.js');
      if(token!==cameraToken)return;
      tracker=new window.Pose({locateFile:f=>'https://cdn.jsdelivr.net/npm/@mediapipe/pose@0.5.1675469404/'+f});
      tracker.setOptions({modelComplexity:0,smoothLandmarks:true,enableSegmentation:false,minDetectionConfidence:.55,minTrackingConfidence:.55});
      let sentMode=mode, sentLock=frontLock.enabled, sentLive=false, sentPower=0, pendingModel=0;
      tracker.onResults(r=>{
        clearTimeout(pendingModel);
        if(token!==cameraToken||!tracker||sentMode!==mode||sentLock!==frontLock.enabled)return;
        if(!sentLive&&phase==='ready'&&!gamePaused()){armTilt.cancel();gesture.cancel();return}
        const h=r.poseLandmarks,now=performance.now();clearTimeout(detectionTimer);
        if(!h){
          if(frontLock.player&&now-frontLock.player.lastSeen>1100)resetFrontLock();
          sensorState('searching',frontLock.enabled?'STEP INTO CENTER FRONT BOX':'STEP BACK • SHOW UPPER BODY');resetGesture();update();return;
        }
        if(!acceptFrontPlayer(h,now)){
          armTilt.cancel();gesture.cancel();poseAimValid=false;update();
          // Ignore background or side bystanders without breaking active lock immediately
          if(frontLock.player&&now-frontLock.player.lastSeen<=1100){
            sensorState('searching','🔒 WAITING FOR FRONT PLAYER');
          }else{
            sensorState('searching','STEP FORWARD INTO CENTER BOX');
            resetGesture();update();
          }
          return;
        }
        detectionTimer=setTimeout(()=>{if(handActive){resetFrontLock();sensorState('searching',frontLock.enabled?'STEP INTO CENTER FRONT BOX':'STEP BACK • SHOW UPPER BODY');resetGesture();update()}},850);
        processGesture(h,now,sentPower);
        if($('camBox').dataset.state==='detected')showHand(h);
      });
      handActive=true;handBusy=false;setIcon('camera','camera','Turn camera off',true);
      if(mode==='free'){
        ft.holding=false;$('hit').classList.remove('holding');render();
        if(gamePaused())paintGame(performance.now());
      }
      sensorState('searching',frontLock.enabled?'STEP INTO CENTER FRONT BOX':'STEP BACK • SHOW UPPER BODY');$('hint').textContent=hint();
      let lastTime=-1;
      // A stalled model should not leave the camera waiting forever.
      pendingModel=setTimeout(()=>{
        if(token!==cameraToken||!tracker)return;
        const old=tracker;tracker=null;poseUnavailable(token);
        Promise.resolve().then(()=>old.close()).catch(()=>{});
      },18000);
      async function loop(){
        if(!handActive||token!==cameraToken||!tracker)return;
        try{
          const vid=$('video');
          if(vid.readyState<2||vid.currentTime===lastTime){rafHand=requestAnimationFrame(loop);return}
          lastTime=vid.currentTime;sentMode=mode;sentLock=frontLock.enabled;sentPower=ft.val;
          sentLive=!gamePaused()&&phase==='ready'&&$('modal').hidden&&$('confirmModal').hidden&&$('raceModal').hidden;
          if(frontLock.enabled&&vid.videoWidth>0&&vid.videoHeight>0){
            // Physically crop center corridor so people on the sides are invisible to Pose
            const sx=Math.round(vid.videoWidth*frontLock.cropX);
            const sw=Math.round(vid.videoWidth*frontLock.cropW);
            const outputW=Math.round(sw*360/vid.videoHeight);
            if(poseCanvas.width!==outputW)poseCanvas.width=outputW;
            poseCtx.drawImage(vid,sx,0,sw,vid.videoHeight,0,0,poseCanvas.width,poseCanvas.height);
            frontLock.lastCrop=true;
            await tracker.send({image:poseCanvas});
          }else{
            frontLock.lastCrop=false;
            await tracker.send({image:vid});
          }
        }
        catch{
          clearTimeout(pendingModel);
          if(token===cameraToken&&tracker)poseUnavailable(token);
          return;
        }
        rafHand=requestAnimationFrame(loop);
      }
      loop();
    }catch{
      if(token!==cameraToken)return;
      tracker=null;
      poseUnavailable(token);
    }
  }catch(e){
    if(token!==cameraToken)return;
    stopCamera();
    const errInfo=String((e&&e.name)||'')+' '+String((e&&e.message)||'');
    const isBlocked=/NotAllowed|Security|Permission|blocked/i.test(errInfo);
    const isInUse=/NotReadable|TrackStart|in use|busy/i.test(errInfo);
    sensorState('error',isInUse?'CAMERA IN USE':isBlocked?'CAMERA BLOCKED':'CAMERA UNAVAILABLE');
    const msg=isInUse
      ?'Camera is already in use by another tab or app — close the older tab and click Camera again.'
      :isBlocked
        ?'Camera is blocked here. Download this HTML file and open it directly in Chrome/Edge (then allow camera), or play with SHOOT / ENTER.'
        :'Camera unavailable ('+((e&&e.name)||'Error')+': '+((e&&e.message)||'check browser permission')+'). Use SHOOT or ENTER.';
    $('status').textContent=msg;
  }
}
$('camera').addEventListener('click',camera);
window.addEventListener('pagehide',stopCamera);

const toolbarIcons={
  home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
  mode:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
  camera:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg>',
  cameraoff:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M9 5h5a2 2 0 0 1 2 2v3l5-3v10l-5-3M3 7v10a2 2 0 0 0 2 2h9"/></svg>',
  edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  sound:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6M19 5a9 9 0 0 1 0 14"/></svg>',
  mute:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/></svg>',
  full:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>',
  exitfull:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h5V3m13 5h-5V3M8 21v-5H3m13 5v-5h5"/></svg>',
  reset:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11a9 9 0 1 1 2 7M3 4v7h7"/></svg>',
  quiz:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1.2-1 2.2M12 17h.01"/></svg>',
  free:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c8.5 2 10.8 4.3 12.8 12.8M18.4 5.6c-8.5 2-10.8 4.3-12.8 12.8"/></svg>',
  team:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m1 3a5 5 0 0 1 4 5v2"/></svg>'
};

function setIcon(id,key,label,pressed){
  const targets=id==='camera'?[$('camera'),$('courtCamera')]:[$(id)];
  for(const el of targets){
    el.innerHTML=toolbarIcons[key];el.title=label;el.setAttribute('aria-label',label);
    if(pressed!==undefined)el.setAttribute('aria-pressed',String(pressed));
  }
}
setIcon('camera','cameraoff','Turn camera on',false);
function updateModeIcon(){
  const v=$('mode').value,label={quiz:'Quiz Mode',free:'Free Shoot',team:'Team Mode'}[v];
  $('modeGlyph').innerHTML=toolbarIcons[v]||toolbarIcons.mode;$('modeIcon').title='Game Mode: '+label;
}

async function showHome(initial=false){
  if(!initial&&inRun()){
    if(!await askConfirm('Leave team run?','Its unfinished time will be discarded. Completed team results are kept.'))return;
  }
  if(inRun())race.active.wrong=0;
  race.running=false;race.active=null;race.session=false;race.elapsed=0;race.started=0;race.pausedAt=0;
  normalPaused=false;normalHasStarted=false;phase='idle';shot=null;particles=[];
  idx=score=streak=made=0;aim=0;mode='quiz';runQs=qs;$('mode').value='quiz';
  closeRace();$('modal').hidden=true;$('toast').hidden=true;$('overlay').hidden=true;
  resetGesture();points();render();raceControls();$('hit').disabled=true;
  $('hint').textContent='Choose a game mode to begin.';updateModeIcon();
  if(stream||handBusy)stopCamera();
  $('homeMenu').hidden=false;openHomePanel('landing');
}

function openHomePanel(panel){
  $('homeLanding').hidden=panel!=='landing';
  $('homeSelect').hidden=panel!=='modes';
  $('homeSettings').hidden=panel!=='settings';
  const target=panel==='modes'?$('homeSelect').querySelector('button'):panel==='settings'?$('homeSettings').querySelector('input[name=theme]:checked'):$('homeStart');
  target.focus({preventScroll:true});
}
$('homeStart').addEventListener('click',()=>openHomePanel('modes'));
$('homeSettingsButton').addEventListener('click',()=>openHomePanel('settings'));
$('modeBack').addEventListener('click',()=>openHomePanel('landing'));
$('settingsBack').addEventListener('click',()=>openHomePanel('landing'));
$('homeMenu').addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('homeLanding').hidden){e.preventDefault();openHomePanel('landing')}
});
$('home').addEventListener('click',()=>showHome());
$('homeMenu').querySelectorAll('[data-home-mode]').forEach(b=>b.addEventListener('click',()=>{$('homeMenu').hidden=true;selectMode(b.dataset.homeMode)}));
document.addEventListener('fullscreenchange',()=>{
  const active=document.fullscreenElement===$('shell');
  if(courtView!==active)setCourtView(active);
});

window.addEventListener('load',()=>{
  showHome(true);
  cancelAnimationFrame(rafDrawId);
  rafDrawId=requestAnimationFrame(draw);
});
})();
