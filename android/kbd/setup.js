(async () => {
  const W = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 40 && typeof wrEdit !== 'function'; i++) await W(500);
  localStorage.setItem('mahami-wrpaper', '1');
  go('writing'); await W(800);
  const b = normalizeWBook({ kind: 'book', title: 'تجربة', chapters: [{ title: 'الفصل' }] });
  wrUi.list.unshift(b); wrSave(b); wrUi.book = b.id; render(); await W(500);
  wrEdit(b, b.chapters[0].id); await W(1500);
  let s = 7; const R = () => (s = (s * 9301 + 49297) % 233280) / 233280;
  const WD = 'العلم والإيمان والتوحيد والعبادة والشريعة والعقيدة والسنة والكتاب والأدلة والبراهين والقلوب والعقول'.split('و').filter(Boolean);
  const words = (n) => Array.from({ length: n }, () => WD[Math.floor(R() * WD.length)]).join(' ');
  const ps = [], notes = {}; let k = 0;
  for (let i = 0; i < 40; i++) {
    if (R() < 0.12) ps.push(`<h2>${words(3)}</h2>`);
    let t = ''; const nf = Math.floor(R() * 3);
    for (let j = 0; j < nf; j++) { k++; notes['n' + k] = words(5 + Math.floor(R() * 120)); t += words(8 + Math.floor(R() * 30)) + `<sup class="fn" data-fn="n${k}" contenteditable="false">*</sup>`; }
    ps.push(`<p>${t}${words(10 + Math.floor(R() * 90))}</p>`);
  }
  $('wrBody').innerHTML = ps.join(''); wrState.ch.notes = notes; wrRenumber(); wrDirty(); wrSaveNow();
  wrPaperSet(false); wrPaperSet(true); wrPaperLay(true); await W(4000);
  $('wrScroll').scrollTop = 2500; await W(800);
  return 'ready ' + wrPaperIs() + ' dpr ' + devicePixelRatio + ' ih ' + innerHeight;
})()
