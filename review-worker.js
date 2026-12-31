/* Runs the review's thinking off the page's thread, so the table never waits for it. Messages in:
   { t: 'init', cards }                 the card data the page already loaded
   { t: 'job', id, job }                study one decision (see review-words.js, report)
   { t: 'stop', id }                    forget a job
   Messages out: { t: 'ready' }, { t: 'done', id, r }, { t: 'fail', id, err } */
/* eslint-env worker */
'use strict';
const Q = [], gone = new Set(); let ready = false, busy = false;
self.onmessage = e => {
  const m = e.data || {};
  if (m.t === 'init') {
    try {
      importScripts('engine.js' + (m.v || ''), 'review-core.js' + (m.v || ''), 'review-model.js' + (m.v || ''), 'review-words.js' + (m.v || ''));
      self.RB.loadDB(m.cards); self.RV.init(self.RB, self.RVModel); self.RVW.init(self.RB, self.RV); ready = true; self.postMessage({ t: 'ready' });
    } catch (err) { self.postMessage({ t: 'fail', id: null, err: String(err && err.message || err) }); }
    return;
  }
  if (m.t === 'job') { Q.push(m); next(); }
  if (m.t === 'stop') gone.add(m.id);
};
function next() {
  if (busy || !ready || !Q.length) return;
  const m = Q.shift(); if (gone.delete(m.id)) return next();
  busy = true;
  try { self.postMessage({ t: 'done', id: m.id, r: self.RVW.report(m.job) }); } catch (err) { self.postMessage({ t: 'fail', id: m.id, err: String(err && err.message || err) }); }
  busy = false; setTimeout(next, 0); // let a 'stop' in between jobs
}
