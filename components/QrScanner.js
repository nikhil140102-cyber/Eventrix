'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

// Scan a guest's QR pass with the camera, or type / use a handheld scanner (it types the code and presses Enter).
// One pass at a time: the first code read stops the camera and opens a pop-up with the result. Press Done, then Start camera for the next pass.
// Uses the browser's own QR reader when it has one; otherwise the small reader in /vendor/jsQR.js if that file is there.
export default function QrScanner({ slug, scan }) {
  const router = useRouter();
  const video = useRef(null);
  const canvas = useRef(null);
  const stream = useRef(null);
  const timer = useRef(null);
  const [on, setOn] = useState(false);
  const [note, setNote] = useState('');
  const [result, setResult] = useState(null);
  const [recent, setRecent] = useState([]);
  const [busy, setBusy] = useState(false);
  const [popup, setPopup] = useState(false);
  const busyRef = useRef(false);
  const done = useRef(null);
  const input = useRef(null);

  async function handle(raw) {
    const code = String(raw || '').trim();
    if (!code || busyRef.current || popup) return;
    busyRef.current = true; setBusy(true);
    stop(); // one pass at a time: the camera closes as soon as a pass is read
    try {
      const r = await scan(slug, code);
      setResult(r); setPopup(true);
      setRecent((x) => [{ ...r, at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }, ...x].slice(0, 8));
      if (r.ok && r.kind === 'arrived') router.refresh();
      try { navigator.vibrate && navigator.vibrate(r.ok ? 60 : [80, 60, 80]); } catch {}
    } catch {
      setResult({ ok: false, kind: 'invalid', message: 'Could not reach the server. Check the connection and try again.' }); setPopup(true);
    }
    busyRef.current = false; setBusy(false);
  }

  function stop() {
    clearInterval(timer.current); timer.current = null;
    if (stream.current) stream.current.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setOn(false);
  }
  useEffect(() => () => stop(), []);
  useEffect(() => {
    if (!popup) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') setPopup(false); };
    document.addEventListener('keydown', onKey);
    if (done.current) done.current.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [popup]);

  async function readerFor() {
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const d = new window.BarcodeDetector({ formats: ['qr_code'] });
        return async (el) => { const f = await d.detect(el); return f && f[0] ? f[0].rawValue : ''; };
      } catch {}
    }
    if (!window.jsQR) {
      await new Promise((res) => { const s = document.createElement('script'); s.src = '/vendor/jsQR.js'; s.onload = res; s.onerror = res; document.head.appendChild(s); });
    }
    if (window.jsQR) {
      return async (el) => {
        const c = canvas.current; const w = el.videoWidth; const h = el.videoHeight; if (!w || !h) return '';
        c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(el, 0, 0, w, h);
        const r = window.jsQR(x.getImageData(0, 0, w, h).data, w, h); return r ? r.data : '';
      };
    }
    return null;
  }

  async function start() {
    setNote('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setNote('This browser cannot open the camera here. Use a handheld scanner or type the code below.'); return; }
    const read = await readerFor();
    if (!read) { setNote('This browser has no QR reader built in. Use Chrome on Android or a handheld scanner, or type the code below.'); return; }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      stream.current = s; video.current.srcObject = s; await video.current.play(); setOn(true);
      timer.current = setInterval(async () => {
        if (!video.current || video.current.readyState < 2) return;
        try { const v = await read(video.current); if (v) handle(v); } catch {}
      }, 250);
    } catch {
      setNote('The camera could not be opened. Allow camera access for this site and try again.');
    }
  }

  const tone = !result ? '' : result.kind === 'arrived' ? 'scan-ok' : result.kind === 'already' ? 'scan-warn' : 'scan-bad';
  return (
    <>
    {popup && result ? (
      <div className="modal-back" role="presentation">
        <div className="modal scan-pop" role="alertdialog" aria-modal="true" aria-label="Scan result">
          <div className={`scan-result ${tone}`}>
            <b>{result.name ? result.name : result.kind === 'invalid' ? 'Not a valid pass' : 'Pass not accepted'}</b>
            {result.company ? <div>{result.company}{result.designation ? ` · ${result.designation}` : ''}</div> : null}
            <div>{result.kind === 'arrived' ? 'Checked in' : result.message}</div>
          </div>
          <div className="modal-actions"><button type="button" ref={done} onClick={() => setPopup(false)}>Done</button></div>
        </div>
      </div>
    ) : null}
    <div className="card scan-card no-print">
      <div className="toolbar"><b>Scan a QR pass</b><span className="muted small">Scan one pass at a time. After each scan the camera closes and a pop-up shows the result; press Done, then Start camera for the next one.</span></div>
      <div className="scan-grid">
        <div>
          <div className="scan-view" hidden={!on}><video ref={video} muted playsInline /><i className="scan-frame" /></div>
          <canvas ref={canvas} hidden />
          <div className="row" style={{ gap: 8 }}>
            {on ? <button type="button" className="secondary" onClick={stop}>Stop camera</button> : <button type="button" onClick={start}>Start camera</button>}
          </div>
          {note ? <p className="muted small">{note}</p> : null}
          <form onSubmit={(e) => { e.preventDefault(); const v = input.current.value; input.current.value = ''; handle(v); input.current.focus(); }} className="scan-type">
            <label htmlFor="scan_code" className="muted small">Handheld scanner or typed code</label>
            <div className="row" style={{ gap: 8 }}>
              <input id="scan_code" ref={input} autoComplete="off" placeholder="Click here, then scan" spellCheck="false" />
              <button className="secondary" disabled={busy}>Check in</button>
            </div>
          </form>
        </div>
        <div aria-live="polite">
          {result ? (
            <div className={`scan-result ${tone}`}>
              <b>{result.name ? result.name : result.kind === 'invalid' ? 'Not a valid pass' : 'Pass not accepted'}</b>
              {result.company ? <div>{result.company}{result.designation ? ` · ${result.designation}` : ''}</div> : null}
              <div>{result.kind === 'arrived' ? 'Checked in' : result.message}</div>
            </div>
          ) : <div className="scan-result muted">The last scan shows here.</div>}
          {recent.length ? (
            <ul className="scan-recent">{recent.map((r, i) => <li key={i}><span className={r.ok ? (r.kind === 'already' ? 'dot warn' : 'dot ok') : 'dot bad'} /> <b>{r.name || 'Unknown pass'}</b> <span className="muted small">{r.at} · {r.kind === 'arrived' ? 'in' : r.kind === 'already' ? 'already in' : 'refused'}</span></li>)}</ul>
          ) : null}
        </div>
      </div>
    </div>
    </>
  );
}
