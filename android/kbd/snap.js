(() => {
  const STEP = WP.H + WRP.G, pp = $('wrPaper'), k = parseFloat(pp.style.zoom) || 1, top0 = pp.getBoundingClientRect().top;
  const t = [...$('wrBody').children].map((x) => { const r = x.getClientRects()[0]; if (!r) return '-'; const y = (r.top - top0) / k; return Math.floor(y / STEP) + ':' + Math.round(y % STEP); }).join(' ');
  const sc = $('wrScroll'), vv = window.visualViewport;
  return JSON.stringify({ ih: innerHeight, vvh: vv && Math.round(vv.height), vvt: vv && Math.round(vv.offsetTop), sy: scrollY, st: Math.round(sc.scrollTop), sch: sc.clientHeight, scw: sc.clientWidth, zoom: pp.style.zoom, bw: Math.round(pp.getBoundingClientRect().width), sheets: $('wrSheets').children.length, act: document.activeElement && document.activeElement.id, lay: t });
})()
