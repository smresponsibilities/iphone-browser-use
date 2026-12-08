// ==UserScript==
// @name iPhoneBrowserUse Injection Diagnostic
// @namespace iphone-browser-use.diagnostic
// @version 1.0.0
// @description Local-only Safari injection diagnostic. No network calls.
// @match https://example.org/*
// @match https://shivammahajan.com/*
// @grant GM.xmlHttpRequest
// @inject-into content
// @run-at document-end
// @noframes
// ==/UserScript==
(function () {
  'use strict';
  function show() {
    if (!document.body || document.getElementById('ibu-diag-local')) return;
    var panel = document.createElement('div');
    panel.id = 'ibu-diag-local';
    panel.style.cssText = 'position:fixed!important;top:80px!important;left:12px!important;right:12px!important;z-index:2147483647!important;padding:16px!important;background:#173f2c!important;color:white!important;border:2px solid white!important;border-radius:12px!important;font:16px/1.5 system-ui!important;white-space:pre-wrap!important;';
    var hasGM = typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function';
    panel.textContent = 'iPhoneBrowserUse diagnostic\nScript injected: YES\nGM network API: '+(hasGM?'AVAILABLE':'MISSING')+'\nTop frame: '+(window.top===window.self?'YES':'NO')+'\nNo data sent.';
    var b=document.createElement('button');b.type='button';b.textContent='Close';b.style.cssText='display:block;margin-top:12px;padding:8px 20px;color:black;background:white;border-radius:6px;';b.addEventListener('click',function(){panel.remove();});panel.appendChild(b);document.body.appendChild(panel);
  }
  if(document.body)show();else document.addEventListener('DOMContentLoaded',show,{once:true});
})();
