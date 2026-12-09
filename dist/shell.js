"use strict";
(() => {
  const pages=["edit","settings"];
  const $el=id=>document.getElementById(id);
  function route(focus=false){
    const page=location.hash==="#settings"?"settings":"edit";
    for(const id of pages){
      $el(id).hidden=id!==page;
      if(id===page)$el(id+"Nav").setAttribute("aria-current","page");
      else $el(id+"Nav").removeAttribute("aria-current");
    }
    if(focus){
      const heading=$el(page+"-heading");
      heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      window.scrollTo(0,0);
    }
  }
  window.addEventListener("hashchange",()=>route(true));
  // Plan import happens in Settings, but actual edits always require review in Editor.
  new MutationObserver(()=>{
    if(!$el("reviewPlan").hidden && location.hash==="#settings")location.hash="edit";
  }).observe($el("reviewPlan"),{attributes:true,attributeFilter:["hidden"]});
  route();
})();
