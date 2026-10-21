// A phone preview of the live Loop app.
//
// The browser tool runs at a fixed desktop width, and the app's layout
// decisions are made from `useMediaQuery` — so a desktop window cannot
// show the phone layout. This serves the live site locally with two
// changes: `matchMedia` is stubbed to report the phone breakpoint, and
// the document is constrained to the phone's width.
//
//   node scripts/previewPhone.mjs            # 375px (a phone)
//   PREVIEW_WIDTH=414 node scripts/previewPhone.mjs
//
// Then open http://localhost:8099/s/<modelId> in the browser.
//
// A development tool, not part of the app: it is not imported by
// anything in src/, and it is not bundled.
import http from 'node:http';
import { Readable } from 'node:stream';

const UPSTREAM = process.env.PREVIEW_UPSTREAM || 'https://loop.simmodlr.app';
const WIDTH = Number(process.env.PREVIEW_WIDTH || 375);
const PORT = Number(process.env.PREVIEW_PORT || 8099);

const STUB = `<script>
(function () {
  var W = ${WIDTH};
  var real = window.matchMedia.bind(window);
  window.matchMedia = function (q) {
    // The phone breakpoint matches whatever the real viewport is; every
    // other query keeps the browser's own answer.
    if (q.indexOf('640px') !== -1) {
      return { matches: true, media: q, onchange: null,
        addEventListener: function(){}, removeEventListener: function(){},
        addListener: function(){}, removeListener: function(){}, dispatchEvent: function(){ return false; } };
    }
    return real(q);
  };
  function apply() {
    var d = document.documentElement, b = document.body;
    if (!b) return;
    d.style.width = W + 'px';
    d.style.maxWidth = W + 'px';
    d.style.overflowX = 'hidden';
    b.style.width = W + 'px';
    b.style.maxWidth = W + 'px';
    b.style.overflowX = 'hidden';
  }
  // The page's padding is clamp(16px, 4vw, 48px), and vw resolves against
  // the REAL viewport — which is wider than the emulated phone. Without
  // this the preview would show a phone with a tablet's gutters.
  var padFix = document.createElement('style');
  padFix.textContent = '[style*="4vw"]{padding-left:16px !important;padding-right:16px !important;}';
  new MutationObserver(apply).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('DOMContentLoaded', function () { apply(); document.head.appendChild(padFix); });
  addEventListener('load', apply);
})();
</script>`;

const server = http.createServer(async (req, res) => {
  try {
    const upstream = await fetch(UPSTREAM + req.url, {
      headers: { 'user-agent': req.headers['user-agent'] || 'Mozilla/5.0' },
    });
    const type = upstream.headers.get('content-type') || '';
    if (type.includes('text/html')) {
      const html = (await upstream.text()).replace('</head>', `${STUB}</head>`);
      res.writeHead(upstream.status, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    const headers = Object.fromEntries(upstream.headers);
    delete headers['content-encoding'];
    delete headers['content-length'];
    res.writeHead(upstream.status, headers);
    if (upstream.body) Readable.fromWeb(upstream.body).pipe(res);
    else res.end();
  } catch (err) {
    res.writeHead(502, { 'content-type': 'text/plain' });
    res.end(`Phone preview could not reach ${UPSTREAM}: ${err.message}`);
  }
});

server.listen(PORT, () => {
  console.log(`Phone preview of ${UPSTREAM} at ${WIDTH}px → http://localhost:${PORT}`);
});
