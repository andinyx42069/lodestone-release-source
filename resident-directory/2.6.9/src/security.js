(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AdmissionSecurity = api;
})(typeof window === 'object' ? window : null, function () {
  'use strict';
  const limits = Object.freeze({maxDepth:16,maxNodes:500000,maxArrayLength:100000,maxStringLength:100000});
  const reserved = /^(?:__proto__|prototype|constructor)$/i;

  function assessContext(context) {
    try {
      if (!context || context.isSecureContext !== true) return {allowed:false,reason:'insecure'};
      if (context.top !== context.self) return {allowed:false,reason:'frame'};
      if (context.opener) return {allowed:false,reason:'opener'};
      return {allowed:true,reason:''};
    } catch (_) {return {allowed:false,reason:'insecure'};}
  }
  const isContextAllowed = context => assessContext(context).allowed;

  function enforceContext(context, doc) {
    const assessment = assessContext(context);
    if (assessment.allowed) return true;
    if (!doc || !doc.body || typeof doc.createElement !== 'function') return false;
    const blocked = doc.createElement('main');
    blocked.className = 'security-blocked';
    blocked.setAttribute('data-resident-security-blocked','true');
    const title = doc.createElement('h1');title.textContent = 'Open Resident Directory directly';
    const explanation = doc.createElement('p');
    explanation.textContent = assessment.reason === 'insecure'
      ? 'Use the trusted HTTPS app address, or open your downloaded HTML directly. Resident files cannot be opened over an insecure connection.'
      : 'Open Resident Directory in its own browser tab. Embedded or opener-connected windows cannot open resident files.';
    blocked.appendChild(title);blocked.appendChild(explanation);
    if (assessment.reason !== 'insecure') {
      try {
        const url = new URL(context.location.href);
        if (['https:','http:','file:'].includes(url.protocol)) {
          url.username='';url.password='';
          const link = doc.createElement('a');
          link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';
          link.textContent='Open in its own tab';blocked.appendChild(link);
        }
      } catch (_) {}
    }
    doc.body.replaceChildren(blocked);
    return false;
  }

  function validateTree(value) {
    let nodes=0;
    const stack=[{value,depth:0}];
    while (stack.length) {
      const current=stack.pop(),entry=current.value;
      if (++nodes>limits.maxNodes || current.depth>limits.maxDepth) throw new Error('The working copy exceeds the supported data structure limits.');
      if (typeof entry==='string' && entry.length>limits.maxStringLength) throw new Error('The working copy contains text beyond the supported limit.');
      if (typeof entry==='number' && !Number.isFinite(entry)) throw new Error('The working copy contains an invalid number.');
      if (!entry || typeof entry!=='object') continue;
      if (Array.isArray(entry) && entry.length>limits.maxArrayLength) throw new Error('The working copy contains an oversized list.');
      const keys=Object.keys(entry);
      // Each key adds at least one node. Check before allocating its work items.
      if (nodes+stack.length+keys.length>limits.maxNodes) throw new Error('The working copy exceeds the supported data structure limits.');
      for (let index=keys.length-1;index>=0;index--) {
        const key=keys[index];
        if (reserved.test(key)) throw new Error('The working copy contains a reserved property.');
        stack.push({value:entry[key],depth:current.depth+1});
      }
    }
    return value;
  }

  return Object.freeze({limits,assessContext,isContextAllowed,enforceContext,validateTree});
});
