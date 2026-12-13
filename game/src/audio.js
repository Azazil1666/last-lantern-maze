// audio.js — WebAudio oscillator sound, no audio files, no network.
let ctx=null;
function ac(){ if(!ctx){ try{ctx=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} } return ctx; }
export function blip(freq=660,dur=0.09,type='sine',gain=0.05){
  const c=ac(); if(!c) return;
  const o=c.createOscillator(), g=c.createGain();
  o.type=type; o.frequency.value=freq;
  g.gain.setValueAtTime(gain,c.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001,c.currentTime+dur);
  o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime+dur);
}
export const sfx={
  spark:()=>{blip(880,.08);setTimeout(()=>blip(1320,.1),60);},
  key:()=>{blip(520,.09,'triangle');setTimeout(()=>blip(780,.12,'triangle'),80);},
  bell:()=>blip(1560,.5,'sine',.07),
  hurt:()=>blip(160,.2,'sawtooth',.06),
  win:()=>[523,659,784,1046].forEach((f,i)=>setTimeout(()=>blip(f,.16,'triangle',.06),i*110)),
  cut:()=>blip(300,.15,'square',.04),
};
