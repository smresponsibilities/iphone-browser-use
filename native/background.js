'use strict';
const APPROVED=['https://shivammahajan.com/','https://shivammahajan.com/diypets/','https://shivammahajan.com/clickless/'];
const broker=createTabBroker(browser.tabs,{targets:APPROVED});
browser.tabs.onUpdated.addListener((id,change)=>broker.changed(id,change));
browser.tabs.onRemoved.addListener(id=>broker.drop(id));
browser.tabs.onReplaced?.addListener((added,removed)=>{broker.drop(removed);broker.drop(added);});
browser.runtime.onMessage.addListener((msg,sender)=>{
  if(sender.id!==browser.runtime.id||sender.tab||sender.url!==browser.runtime.getURL('popup.html'))return false;
  if(!msg||typeof msg!=='object'||Array.isArray(msg))return false;
  const run=async()=>{
    try{
      switch(msg.action){
        case 'list':return {ok:true,tabs:await broker.list(),targets:APPROVED};
        case 'open':return {ok:true,tab:await broker.open(msg.url,msg.foreground)};
        case 'focus':return {ok:true,...await broker.focus(msg.handle)};
        case 'close':return {ok:true,...await broker.close(msg.handle)};
        case 'forget':return {ok:true,forgotten:broker.forget(msg.handle)};
        default:return {ok:false,error:'Unsupported action'};
      }
    }catch{return {ok:false,error:'Request refused or tab unavailable. Inspect Safari manually.'};}
  };
  return run();
});
