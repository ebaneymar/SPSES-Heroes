'use strict';

(()=>{
  const $=id=>document.getElementById(id);
  const onDesktop=location.hostname==='127.0.0.1'&&location.port==='39571'&&location.pathname.startsWith('/play/');
  const update=$('updateGame'),status=$('updateStatus'),picker=$('updateFile');
  const setupUrl='https://github.com/ebaneymar/SPSES-Heroes/releases/latest/download/SPSES-Heroes-Setup.exe';
  let installPrompt=null,registration=null,polling=false,pollTimer=0,applying=false,reloadOnControl=false,pwaChecking=false;
  let pageVersion=onDesktop?location.pathname.split('/')[2]:$('appVersion').textContent.trim();
  $('appVersion').textContent=pageVersion;

  function message(text){status.textContent=text}
  function controls(busy){applying=busy;update.disabled=busy;$('chooseUpdate').disabled=busy}
  async function call(action,body,zip=false){
    const response=await fetch('/desktop/'+action,{method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'X-SPSES-Desktop':'1','Content-Type':zip?'application/zip':'application/json'},
      body:zip?body:JSON.stringify(body||{})});
    if(!response.ok)throw Error('Reopen SPSES Heroes from the Windows Start menu to reconnect.');
    return response.json();
  }
  function stopPolling(){polling=false;clearTimeout(pollTimer);$('cancelUpdate').hidden=true;if(onDesktop)$('offlineUpdate').hidden=false}
  function openInstalled(version){
    try{sessionStorage.setItem('heroes-updated-to',version)}catch{}
    location.replace('/');
  }
  function applyResult(result){
    if(result.state==='waiting'){
      if(!polling)message('Waiting for your download. Sign in to GitHub if asked and save to Downloads. Keep Settings open. The game will install the update automatically.');
      $('offlineUpdate').hidden=true;$('zipOptions').open=false;$('cancelUpdate').hidden=false;update.disabled=true;
      polling=true;clearTimeout(pollTimer);pollTimer=setTimeout(poll,1500);return;
    }
    stopPolling();controls(false);
    if(result.state==='updated'){
      message('Version '+result.version+' is installed.');
      if(!$('homeMenu').hidden&&!$('homeSettings').hidden){openInstalled(result.version)}
      return;
    }
    if(result.state==='current'){$('zipOptions').open=false;message('No newer version found. You have version '+result.version+'.');return}
    if(result.state==='choose'){$('offlineUpdate').hidden=false;$('zipOptions').open=true}
    message(result.message||'');
  }
  async function poll(){
    if(!polling)return;
    try{const result=await call('poll');if(polling)applyResult(result)}
    catch(e){stopPolling();controls(false);message(e.message)}
  }
  async function desktopUpdate(){
    if(applying||polling)return;
    controls(true);message('Checking GitHub for updates…');
    try{const result=await call('update');controls(false);applyResult(result)}
    catch(e){controls(false);message(e.message)}
  }
  function watchWorker(worker){
    if(!worker)return;
    const changed=()=>{
      if(worker.state==='installed'&&pwaChecking){reloadOnControl=true;worker.postMessage('apply-update')}
      if(worker.state==='redundant'&&pwaChecking){pwaChecking=false;controls(false);message('The update could not finish downloading. Try again.')}
    };
    worker.addEventListener('statechange',changed);changed();
  }
  async function webUpdate(){
    if(!registration){
      message('To update this copy, open the installed Windows app.');
      $('getSetup').hidden=false;return;
    }
    try{
      controls(true);message('Checking for updates…');pwaChecking=true;
      await registration.update();
      if(registration.waiting){reloadOnControl=true;registration.waiting.postMessage('apply-update');return}
      if(registration.installing){watchWorker(registration.installing);return}
      pwaChecking=false;controls(false);message('You have the latest version ('+pageVersion+').');
    }catch{pwaChecking=false;controls(false);message('Could not check for an update. Reconnect to the internet and try again.')}
  }
  update.addEventListener('click',()=>onDesktop?desktopUpdate():webUpdate());
  $('chooseUpdate').addEventListener('click',()=>picker.click());
  picker.addEventListener('change',async()=>{
    const file=picker.files[0];picker.value='';
    if(!file)return;
    stopPolling();controls(true);message('Checking the update ZIP…');
    try{applyResult(await call('import',file,true))}
    catch(e){controls(false);message(e.message)}
  });
  $('cancelUpdate').addEventListener('click',async()=>{
    stopPolling();controls(true);
    try{applyResult(await call('cancel'))}catch(e){controls(false);message(e.message)}
  });
  $('homeSettingsButton').addEventListener('click',async()=>{
    if(!onDesktop||polling||applying)return;
    try{
      const info=await call('info');
      if(info.version!==pageVersion&&!$('homeMenu').hidden&&!$('homeSettings').hidden){openInstalled(info.version);return}
      if(info.state==='waiting')applyResult(info);
    }catch(e){message(e.message)}
  });

  $('getSetup').href=setupUrl;
  if(onDesktop){
    $('offlineUpdate').hidden=false;
    let presence=new EventSource('/desktop/presence');
    window.addEventListener('pagehide',()=>presence.close());
    window.addEventListener('pageshow',e=>{if(e.persisted)presence=new EventSource('/desktop/presence')});
    let recent;try{recent=sessionStorage.getItem('heroes-updated-to');sessionStorage.removeItem('heroes-updated-to')}catch{}
    if(recent){window.addEventListener('load',()=>{$('homeSettingsButton').click();message('Updated to version '+recent+'.')})}
  }else if('serviceWorker' in navigator&&window.isSecureContext&&location.protocol!=='file:'){
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloadOnControl)location.reload()});
    navigator.serviceWorker.register('./sw.js').then(reg=>{
      registration=reg;reg.addEventListener('updatefound',()=>watchWorker(reg.installing));
    }).catch(()=>{});
  }
  if(location.protocol!=='file:')fetch('./version.json',{cache:'no-store'}).then(r=>r.json()).then(v=>{
    if(v.game==='SPSES-Heroes'){pageVersion=v.version;$('appVersion').textContent=v.version}
  }).catch(()=>{});
  window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();if(!onDesktop){installPrompt=e;$('installApp').hidden=false}});
  $('installApp').addEventListener('click',async()=>{
    if(!installPrompt)return;const prompt=installPrompt;installPrompt=null;$('installApp').hidden=true;
    try{await prompt.prompt();await prompt.userChoice}catch{}
  });
  window.addEventListener('appinstalled',()=>{installPrompt=null;$('installApp').hidden=true});
})();
