// Run in a fresh browser tab on the film landing page.
(()=>{
  const find=s=>document.querySelector(s);
  const video=find('video'), quality=find('#quality');
  if(!find('#cinema').hidden)throw Error('Open the cover first');
  if(!video.muted)find('#home .sound').click();
  find('#start').click();
  video.pause();
  for(const picker of [false,true]){
    quality.value='1080';
    quality.dispatchEvent(new Event('change'));
    if(picker)find('#current').click();
    video.dispatchEvent(new Event('error'));
    if(!video.paused||quality.value!=='720')throw Error('Fallback changed playback state');
    if(picker)find('#picker .dismiss').click();
  }
  find('#back').click();
  return '2 fallback scenarios passed';
})()
