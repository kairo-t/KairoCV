// Satchel demo (/demos/satchel): a browser port of the Android app's document viewers.
//
// Ported from the Kotlin/Jetpack Compose sources, keeping their constants:
//  - CardMotion / CardGestures / CardStage: drag tilt (tanh of finger travel), springs for tilt, flip and view,
//    a horizontal fling that turns the card at the finger's own speed, double-tap zoom, swipe down to close.
//  - CardObject: the card as two sheets one thickness apart, so its edge shows as it turns.
//  - LaminateShader (AGSL): rewritten as a WebGL fragment shader, the same maths line for line.
//  - PageCurlMesh / SheetRenderer / PacketState: the stapled page rolled around a cylinder on a 30 x 40 grid,
//    Lambert-shaded, drawn with WebGL in place of Canvas.drawBitmapMesh.
// Every document here is fictional demo data drawn on the fly; nothing is loaded from the real app.
window.Satchel = (() => {
    'use strict';

    const D2R = Math.PI / 180, R2D = 180 / Math.PI;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    /** toFixed without the "-0.0" a value settling on zero from below would show. */
    const fx = (v, d) => (Math.abs(v) < 0.5 * Math.pow(10, -d) ? 0 : v).toFixed(d);
    const smoothStep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    function mulberry32(a) {
        return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    }

    // ── Springs: Compose's spring(dampingRatio, stiffness) with mass 1, integrated in 1 ms steps ──

    const StiffnessLow = 200, StiffnessMediumLow = 400, StiffnessMedium = 1500;
    const anims = new Set();
    const frameHooks = new Set();
    let raf = 0, lastT = 0;

    class Anim {
        constructor(v, threshold = 0.01) { this.value = v; this.vel = 0; this.threshold = threshold; this.mode = null; this.onEnd = null; anims.add(this); }
        snapTo(v) { this.stop(); this.value = v; this.vel = 0; kick(); }
        /** Like Animatable.animateTo: keeps the current velocity unless one is given. */
        animateTo(target, damping, stiffness, v0) {
            this.stop();
            this.mode = 'spring'; this.target = target; this.damping = damping; this.k = stiffness;
            if (v0 !== undefined) this.vel = v0;
            kick();
            return new Promise(res => { this.onEnd = res; });
        }
        tweenTo(target, ms) {
            this.stop();
            this.mode = 'tween'; this.from = this.value; this.target = target; this.ms = ms; this.t = 0;
            kick();
            return new Promise(res => { this.onEnd = res; });
        }
        get running() { return this.mode !== null; }
        stop() { if (this.mode) { this.mode = null; const f = this.onEnd; this.onEnd = null; f?.(false); } }
        step(dt) {
            if (this.mode === 'tween') {
                this.t += dt * 1000;
                const x = clamp(this.t / this.ms, 0, 1);
                const e = 1 - Math.pow(1 - x, 3);
                this.value = this.from + (this.target - this.from) * e;
                if (x >= 1) this.finish();
                return;
            }
            if (this.mode !== 'spring') return;
            const c = 2 * this.damping * Math.sqrt(this.k);
            for (let s = 0, n = Math.max(1, Math.round(dt * 1000)); s < n; s++) {
                const a = -this.k * (this.value - this.target) - c * this.vel;
                this.vel += a * 0.001;
                this.value += this.vel * 0.001;
            }
            if (Math.abs(this.value - this.target) < this.threshold && Math.abs(this.vel) < this.threshold * 10) this.finish();
        }
        finish() { this.value = this.target; this.vel = 0; this.mode = null; const f = this.onEnd; this.onEnd = null; f?.(true); }
    }

    function kick() { if (!raf) { raf = requestAnimationFrame(frame); } }
    function frame(t) {
        raf = 0;
        const dt = lastT ? Math.min(0.034, (t - lastT) / 1000) : 1 / 60;
        lastT = t;
        let busy = false;
        for (const a of anims) { if (a.running) { a.step(dt); busy = true; } }
        for (const f of frameHooks) f();
        if (busy) kick(); else lastT = 0;
    }

    // ── Linen: LinenBackground.kt's woven tile ──

    function linenTile(bgHex, dark) {
        const N = 96, rnd = mulberry32(0x5A7C);
        const warp = Array.from({ length: N }, () => rnd() * 2 - 1);
        const weft = Array.from({ length: N }, () => rnd() * 2 - 1);
        const bg = [1, 3, 5].map(i => parseInt(bgHex.slice(i, i + 2), 16));
        const hi = bg.map(c => Math.round(c + (255 - c) * 0.55)), sh = bg.map(c => Math.round(c * 0.45));
        const maxA = dark ? 0.10 : 0.15;
        const cv = document.createElement('canvas'); cv.width = cv.height = N;
        const ctx = cv.getContext('2d'), img = ctx.createImageData(N, N);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            const thread = ((x >> 1) + (y >> 1)) % 2 === 0 ? warp[x] : weft[y];
            const v = clamp(thread * 0.8 + (rnd() - 0.5) * 0.5, -1, 1);
            const c = v >= 0 ? hi : sh, k = (y * N + x) * 4;
            img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = Math.round(Math.abs(v) * maxA * 255);
        }
        ctx.putImageData(img, 0, 0);
        return cv.toDataURL();
    }

    // ── Fictional documents ──

    const CW = 856, CH = 540; // card art at 10 px per mm (ID-1: 85.6 x 54 mm)
    const SANS = 'system-ui, "Segoe UI", Roboto, sans-serif';
    const SERIF = 'Georgia, "Times New Roman", serif';

    function specimen(ctx, w, h, color) {
        ctx.save();
        ctx.translate(w / 2, h / 2); ctx.rotate(-0.32);
        ctx.font = `800 ${Math.round(h * 0.15)}px ${SANS}`;
        ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('SPECIMEN', 0, 0);
        ctx.restore();
    }
    function field(ctx, label, value, x, y, ink, sub, size = 34) {
        ctx.fillStyle = sub; ctx.font = `600 19px ${SANS}`; ctx.fillText(label.toUpperCase(), x, y);
        ctx.fillStyle = ink; ctx.font = `600 ${size}px ${SANS}`; ctx.fillText(value, x, y + size + 6);
    }
    function barcode(ctx, x, y, w, h, seed, ink) {
        const rnd = mulberry32(seed); ctx.fillStyle = ink;
        for (let p = x; p < x + w;) { const bw = 2 + Math.floor(rnd() * 3) * 2; if (rnd() > 0.45) ctx.fillRect(p, y, bw, h); p += bw + 2; }
    }
    function para(ctx, text, x, y, maxW, lh) {
        const words = text.split(' '); let line = '';
        for (const wd of words) {
            const t = line ? line + ' ' + wd : wd;
            if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = wd; } else line = t;
        }
        if (line) ctx.fillText(line, x, y);
        return y + lh;
    }

    const CARDS = [
        {
            id: 'library', title: 'Library card', accent: '#2f5d47', onAccent: '#f4efe2', edge: '#d8d0bc',
            front(ctx) {
                ctx.fillStyle = '#f3eee1'; ctx.fillRect(0, 0, CW, CH);
                ctx.fillStyle = '#2f5d47'; ctx.fillRect(0, 0, CW, 150);
                ctx.fillStyle = '#c9a85a'; ctx.fillRect(0, 150, CW, 8);
                ctx.fillStyle = '#f4efe2'; ctx.font = `700 46px ${SERIF}`; ctx.textBaseline = 'alphabetic';
                ctx.fillText('Ferngate Public Library', 48, 82);
                ctx.font = `500 24px ${SANS}`; ctx.fillStyle = '#cfe0d4'; ctx.fillText('A fictional library · Library card', 50, 122);
                // a small stack of books
                const books = [['#8a3b2e', 34], ['#c9a85a', 26], ['#2f5d47', 30], ['#4f6d8f', 22]];
                let by = 450;
                for (const [c, hgt] of books) { ctx.fillStyle = c; ctx.fillRect(640, by - hgt, 160, hgt - 4); by -= hgt; }
                field(ctx, 'Member', 'Alex Example', 50, 220, '#22302a', '#6f7d73', 42);
                field(ctx, 'Card number', '2 9047 00318 5521', 50, 320, '#22302a', '#6f7d73');
                field(ctx, 'Member since', '2021', 50, 410, '#22302a', '#6f7d73');
                field(ctx, 'Home branch', 'Riverside', 300, 410, '#22302a', '#6f7d73');
                specimen(ctx, CW, CH, 'rgba(47,93,71,0.08)');
            },
            back(ctx) {
                ctx.fillStyle = '#f3eee1'; ctx.fillRect(0, 0, CW, CH);
                barcode(ctx, 60, 60, 520, 110, 7, '#1f2622');
                ctx.fillStyle = '#1f2622'; ctx.font = `500 26px ${SANS}`; ctx.fillText('2 9047 00318 5521', 60, 205);
                ctx.fillStyle = '#ffffff'; ctx.fillRect(60, 250, 736, 80); ctx.strokeStyle = '#b9b09a'; ctx.lineWidth = 2; ctx.strokeRect(60, 250, 736, 80);
                ctx.fillStyle = '#8b8370'; ctx.font = `italic 22px ${SERIF}`; ctx.fillText('Signature', 74, 318);
                ctx.fillStyle = '#4a514c'; ctx.font = `400 22px ${SANS}`;
                para(ctx, 'This card belongs to the Ferngate Public Library, which does not exist. Demo data for the Satchel portfolio demo. If found, it was never lost.', 60, 380, 736, 30);
                specimen(ctx, CW, CH, 'rgba(47,93,71,0.07)');
            },
        },
        {
            id: 'health', title: 'Health plan', accent: '#35528f', onAccent: '#f2f5fb', edge: '#dbe2ee',
            front(ctx) {
                const g = ctx.createLinearGradient(0, 0, CW, CH); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e8eef9');
                ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
                ctx.fillStyle = '#35528f'; ctx.beginPath(); ctx.moveTo(CW * 0.55, 0); ctx.bezierCurveTo(CW * 0.7, 120, CW * 0.85, 40, CW, 150); ctx.lineTo(CW, 0); ctx.fill();
                ctx.fillStyle = '#7d9bd6'; ctx.beginPath(); ctx.moveTo(CW * 0.62, 0); ctx.bezierCurveTo(CW * 0.75, 80, CW * 0.88, 10, CW, 90); ctx.lineTo(CW, 0); ctx.fill();
                ctx.fillStyle = '#35528f'; ctx.beginPath(); ctx.arc(80, 82, 30, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(80, 82, 10, 20, 0.6, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = '#1e2c4c'; ctx.font = `800 38px ${SANS}`; ctx.fillText('LARKSPUR MUTUAL', 126, 80);
                ctx.fillStyle = '#5c6b8a'; ctx.font = `500 22px ${SANS}`; ctx.fillText('Health plan · fictional insurer', 128, 110);
                field(ctx, 'Member', 'Alex Example', 50, 190, '#1e2c4c', '#6b7896', 40);
                field(ctx, 'Member ID', 'LKM 4471 0926', 50, 290, '#1e2c4c', '#6b7896');
                field(ctx, 'Group', '80211', 380, 290, '#1e2c4c', '#6b7896');
                field(ctx, 'Plan', 'Silver PPO', 560, 290, '#1e2c4c', '#6b7896');
                ctx.fillStyle = '#35528f'; ctx.fillRect(50, 395, 756, 2);
                const rows = [['Primary care', '$25'], ['Specialist', '$50'], ['Urgent care', '$75'], ['Emergency', '$250']];
                rows.forEach(([k, v], i) => {
                    const x = 50 + i * 192;
                    ctx.fillStyle = '#6b7896'; ctx.font = `600 19px ${SANS}`; ctx.fillText(k.toUpperCase(), x, 432);
                    ctx.fillStyle = '#1e2c4c'; ctx.font = `700 34px ${SANS}`; ctx.fillText(v, x, 476);
                });
                specimen(ctx, CW, CH, 'rgba(53,82,143,0.08)');
            },
            back(ctx) {
                ctx.fillStyle = '#f7f9fd'; ctx.fillRect(0, 0, CW, CH);
                ctx.fillStyle = '#35528f'; ctx.fillRect(0, 0, CW, 70);
                ctx.fillStyle = '#ffffff'; ctx.font = `700 28px ${SANS}`; ctx.fillText('Members and providers', 50, 46);
                const lines = [['Member services', '555-0142'], ['Nurse line, 24 hours', '555-0187'], ['Claims', 'PO Box 0000, Example City'], ['Pharmacy', 'BIN 000000 · PCN DEMO · GRP LKM']];
                lines.forEach(([k, v], i) => {
                    ctx.fillStyle = '#6b7896'; ctx.font = `600 19px ${SANS}`; ctx.fillText(k.toUpperCase(), 50, 120 + i * 70);
                    ctx.fillStyle = '#1e2c4c'; ctx.font = `600 28px ${SANS}`; ctx.fillText(v, 50, 152 + i * 70);
                });
                ctx.fillStyle = '#5c6b8a'; ctx.font = `400 19px ${SANS}`;
                para(ctx, 'Larkspur Mutual is a fictional insurer and this card is demo data. The 555-01xx numbers are reserved for fiction.', 50, 430, 756, 26);
                specimen(ctx, CW, CH, 'rgba(53,82,143,0.07)');
            },
        },
        {
            id: 'transit', title: 'Transit pass', accent: '#c4552c', onAccent: '#fff4ee', edge: '#1c1c21',
            front(ctx) {
                ctx.fillStyle = '#25252b'; ctx.fillRect(0, 0, CW, CH);
                ctx.save(); ctx.beginPath(); ctx.rect(0, 0, CW, CH); ctx.clip();
                for (let i = 0; i < 4; i++) { ctx.fillStyle = ['#c4552c', '#e07a3f', '#f0a04b', '#f5c26b'][i]; ctx.beginPath(); ctx.moveTo(520 + i * 46, CH); ctx.lineTo(760 + i * 46, 0); ctx.lineTo(790 + i * 46, 0); ctx.lineTo(550 + i * 46, CH); ctx.fill(); }
                ctx.restore();
                ctx.fillStyle = '#ffffff'; ctx.font = `800 40px ${SANS}`; ctx.fillText('HARBOR CITY TRANSIT', 50, 84);
                ctx.fillStyle = '#b7b7c2'; ctx.font = `500 22px ${SANS}`; ctx.fillText('A fictional city · Monthly pass', 52, 116);
                ctx.fillStyle = '#c4552c'; ctx.fillRect(50, 170, 170, 170);
                ctx.fillStyle = '#ffffff'; ctx.font = `800 96px ${SANS}`; ctx.textAlign = 'center'; ctx.fillText('12', 135, 290); ctx.textAlign = 'left';
                ctx.font = `700 22px ${SANS}`; ctx.fillText('DEC 2026', 82, 330);
                field(ctx, 'Rider', 'Alex Example', 260, 200, '#ffffff', '#9c9ca8', 38);
                field(ctx, 'Zones', '1 – 3', 260, 300, '#ffffff', '#9c9ca8');
                field(ctx, 'Pass no.', 'HCT-58-0217', 260, 400, '#ffffff', '#9c9ca8', 30);
                // contactless mark
                ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5;
                for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(70, 455, 14 + i * 14, -0.7, 0.7); ctx.stroke(); }
                specimen(ctx, CW, CH, 'rgba(255,255,255,0.07)');
            },
            back(ctx) {
                ctx.fillStyle = '#2b2b31'; ctx.fillRect(0, 0, CW, CH);
                ctx.fillStyle = '#141417'; ctx.fillRect(0, 50, CW, 90);
                ctx.fillStyle = '#d6d6de'; ctx.font = `600 26px ${SANS}`; ctx.fillText('Tap on, tap off.', 50, 200);
                ctx.fillStyle = '#9c9ca8'; ctx.font = `400 21px ${SANS}`;
                para(ctx, 'Valid on buses, trams and ferries in zones 1 to 3 for the month shown. Not transferable. Harbor City and its transit system are fictional; this pass is demo data.', 50, 245, 756, 30);
                barcode(ctx, 50, 400, 330, 70, 21, '#d6d6de');
                ctx.fillStyle = '#9c9ca8'; ctx.font = `500 20px ${SANS}`; ctx.fillText('HCT-58-0217', 50, 500);
                specimen(ctx, CW, CH, 'rgba(255,255,255,0.06)');
            },
        },
    ];

    // Pages: letter size at 100 px per inch, matte off-white with grain (SheetRenderer.prepareSheet).
    const PW = 850, PH = 1100;
    const PACKETS = [
        {
            id: 'policy', title: 'Auto insurance policy', pages: [
                p => policyPage(p, 1, 'Declarations', [['Named insured', 'Alex Example'], ['Policy number', 'LKM-AUTO-0000-1138'], ['Policy period', 'Jan 1, 2027 – Jul 1, 2027'], ['Vehicle', '2019 Example Motors Hatchback'], ['Claims, 24 hours', '555-0110']], true),
                p => policyPage(p, 2, 'Coverages and limits', [['Bodily injury', '$100,000 / $300,000'], ['Property damage', '$50,000'], ['Collision', '$500 deductible'], ['Comprehensive', '$250 deductible'], ['Roadside assistance', 'Included']]),
                p => policyPage(p, 3, 'If you have an accident', [['1.', 'Make sure everyone is safe; call emergency services if anyone is hurt.'], ['2.', 'Exchange names, policy numbers and plate numbers.'], ['3.', 'Photograph the scene and both vehicles.'], ['4.', 'Call 555-0110 to open a claim.']]),
                p => policyPage(p, 4, 'Conditions', [['Notice', 'Report a loss promptly.'], ['Cooperation', 'Help us investigate a claim.'], ['Cancellation', '10 days written notice.']], false, true),
            ],
        },
        {
            id: 'lease', title: 'Apartment lease', pages: [
                p => leasePage(p, 1), p => leasePage(p, 2), p => leasePage(p, 3),
            ],
        },
    ];

    function paperBase(ctx) {
        ctx.fillStyle = '#f7f4ec'; ctx.fillRect(0, 0, PW, PH);
    }
    function paperGrain(ctx) {
        const N = 96, rnd = mulberry32(11), cv = document.createElement('canvas'); cv.width = cv.height = N;
        const c = cv.getContext('2d'), img = c.createImageData(N, N);
        for (let i = 0; i < N * N; i++) { img.data[i * 4] = 70; img.data[i * 4 + 1] = 60; img.data[i * 4 + 2] = 50; img.data[i * 4 + 3] = Math.floor(rnd() * 16); }
        c.putImageData(img, 0, 0);
        ctx.fillStyle = ctx.createPattern(cv, 'repeat'); ctx.fillRect(0, 0, PW, PH);
    }
    function pageFooter(ctx, n, of, label) {
        ctx.fillStyle = '#8a8478'; ctx.font = `400 16px ${SANS}`;
        ctx.fillText(`${label} · SPECIMEN · demo data`, 70, PH - 50);
        ctx.textAlign = 'right'; ctx.fillText(`Page ${n} of ${of}`, PW - 70, PH - 50); ctx.textAlign = 'left';
    }
    function policyPage(ctx, n, heading, rows, first, last) {
        paperBase(ctx);
        ctx.fillStyle = '#35528f'; ctx.fillRect(70, 90, PW - 140, 6);
        ctx.fillStyle = '#1e2c4c'; ctx.font = `800 30px ${SANS}`; ctx.fillText('LARKSPUR MUTUAL', 70, 150);
        ctx.fillStyle = '#5c6b8a'; ctx.font = `500 18px ${SANS}`; ctx.fillText('Personal auto policy · a fictional insurer', 70, 178);
        ctx.fillStyle = '#22252b'; ctx.font = `700 34px ${SERIF}`; ctx.fillText(heading, 70, 260);
        let y = 320;
        for (const [k, v] of rows) {
            ctx.fillStyle = '#6b6559'; ctx.font = `600 17px ${SANS}`; ctx.fillText(k.toUpperCase(), 70, y);
            ctx.fillStyle = '#22252b'; ctx.font = `400 24px ${SERIF}`;
            y = para(ctx, v, 300, y, PW - 370, 32) + 22;
            ctx.fillStyle = '#e1dbcd'; ctx.fillRect(70, y - 34, PW - 140, 1);
        }
        ctx.fillStyle = '#4d4a44'; ctx.font = `400 19px ${SERIF}`;
        y = para(ctx, first
            ? 'This declarations page is part of your policy. Keep it with your vehicle. Larkspur Mutual does not exist and nothing on this page is a real policy: it is demo data for a portfolio.'
            : 'Words in bold have the meaning given in the definitions. Coverage applies only to the vehicle shown on the declarations page, and only while the policy is in force. This text is placeholder copy for a demo.', 70, y + 20, PW - 140, 28);
        if (last) { ctx.fillStyle = '#22252b'; ctx.font = `italic 28px ${SERIF}`; ctx.fillText('Alex Example', 70, y + 90); ctx.fillStyle = '#9a9384'; ctx.fillRect(70, y + 100, 300, 1); ctx.font = `400 15px ${SANS}`; ctx.fillText('Signature of named insured', 70, y + 122); }
        specimen(ctx, PW, PH * 0.6, 'rgba(53,82,143,0.06)');
        pageFooter(ctx, n, 4, 'Auto insurance policy');
        paperGrain(ctx);
    }
    function leasePage(ctx, n) {
        paperBase(ctx);
        ctx.fillStyle = '#22252b'; ctx.textAlign = 'center';
        if (n === 1) { ctx.font = `700 36px ${SERIF}`; ctx.fillText('Residential Lease Agreement', PW / 2, 150); ctx.font = `400 18px ${SANS}`; ctx.fillStyle = '#6b6559'; ctx.fillText('Unit 4B, 100 Example Street, Harbor City (fictional)', PW / 2, 185); }
        else { ctx.font = `700 26px ${SERIF}`; ctx.fillText(`Lease, continued`, PW / 2, 140); }
        ctx.textAlign = 'left';
        const sections = n === 1
            ? [['1. Parties', 'This lease is between Example Property Co. ("Landlord") and Alex Example ("Tenant"). Both parties are fictional.'], ['2. Term', 'Twelve months, from February 1, 2027 to January 31, 2028.'], ['3. Rent', 'Rent is due on the first day of each month. Late payments may incur a fee described in section 9.'], ['4. Deposit', 'A security deposit equal to one month of rent is held for the term of the lease.']]
            : n === 2
                ? [['5. Use', 'The premises are to be used only as a private residence.'], ['6. Repairs', 'Tenant reports needed repairs promptly; Landlord makes them within a reasonable time.'], ['7. Entry', 'Landlord gives 24 hours notice before entering, except in an emergency.'], ['8. Pets', 'One cat or small dog with written consent.'], ['9. Fees', 'Placeholder text for a demo document.']]
                : [['10. Notices', 'Notices are given in writing to the addresses above.'], ['11. Entire agreement', 'This is the whole agreement. Changes must be in writing.']];
        let y = n === 1 ? 260 : 210;
        for (const [h, body] of sections) {
            ctx.fillStyle = '#22252b'; ctx.font = `700 22px ${SERIF}`; ctx.fillText(h, 80, y);
            ctx.font = `400 21px ${SERIF}`; ctx.fillStyle = '#3e3b36';
            y = para(ctx, body + ' ' + 'The parties agree to the terms set out in this section and in the rest of this lease.', 80, y + 34, PW - 160, 30) + 26;
        }
        if (n === 3) {
            for (const [i, who] of [['Landlord', 'J. Placeholder'], ['Tenant', 'Alex Example']].entries()) {
                const x = 80 + i * 360;
                ctx.fillStyle = '#22252b'; ctx.font = `italic 28px ${SERIF}`; ctx.fillText(who[1], x, y + 80);
                ctx.fillStyle = '#9a9384'; ctx.fillRect(x, y + 92, 290, 1); ctx.font = `400 15px ${SANS}`; ctx.fillText(who[0], x, y + 114);
            }
        }
        specimen(ctx, PW, PH * 0.6, 'rgba(90,70,40,0.06)');
        pageFooter(ctx, n, 3, 'Apartment lease');
        paperGrain(ctx);
    }

    const artCache = new Map();
    function art(key, w, h, draw) {
        if (!artCache.has(key)) {
            const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
            const ctx = cv.getContext('2d'); ctx.textBaseline = 'alphabetic';
            draw(ctx);
            artCache.set(key, cv);
        }
        return artCache.get(key);
    }
    const cardArt = (c, side) => art(`${c.id}:${side}`, CW, CH, ctx => c[side](ctx));
    const pageArt = (p, i) => art(`${p.id}:${i}`, PW, PH, ctx => p.pages[i](ctx));
    const thumb = cv => { const t = document.createElement('canvas'); t.width = cv.width / 2; t.height = cv.height / 2; t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', 0.85); };

    // ── WebGL helpers ──

    function gl2(canvas) {
        const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true });
        return gl;
    }
    function program(gl, vs, fs) {
        const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        const p = gl.createProgram();
        gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        return p;
    }
    function texture(gl, source) {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
    }

    // ── Card face: art + laminate highlight in one fragment shader ──

    const FACE_VS = `attribute vec2 p; varying vec2 uv0; void main(){ uv0 = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;
    // LaminateShader.kt's AGSL, the same maths; added (BlendMode.Plus) over the face image.
    const FACE_FS = `precision mediump float;
uniform sampler2D tex; uniform vec2 size; uniform vec2 light; uniform float intensity; uniform float sheen;
uniform float mirrored; uniform float solid; uniform vec3 edge; uniform float laminate;
varying vec2 uv0;
void main() {
    if (solid > 0.5) { gl_FragColor = vec4(edge, 1.0); return; }
    vec2 uv = uv0;
    vec3 base = texture2D(tex, mirrored > 0.5 ? vec2(1.0 - uv.x, uv.y) : uv).rgb;
    float aspect = size.x / size.y;
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    vec2 c = light * 0.5 * vec2(aspect, 1.0);
    float d = distance(p, c);
    float spot = exp(-d * d * 5.0);
    float axis = dot(uv - 0.5, vec2(0.8, -0.6));
    float band = 1.0 - smoothstep(0.0, 0.16, abs(axis - sheen * 0.45));
    vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (axis * 3.0 + sheen + vec3(0.0, 0.33, 0.67)));
    vec3 rgb = (vec3(1.0) * spot * 0.22 + rainbow * band * 0.09) * intensity * laminate;
    gl_FragColor = vec4(min(base + rgb, 1.0), 1.0);
}`;

    class Face {
        constructor(canvas) {
            this.canvas = canvas;
            this.gl = gl2(canvas);
            this.ctx2d = null;
            if (!this.gl) { this.ctx2d = canvas.getContext('2d'); return; }
            const gl = this.gl;
            this.prog = program(gl, FACE_VS, FACE_FS);
            const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            const loc = gl.getAttribLocation(this.prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            this.u = {}; for (const n of ['tex', 'size', 'light', 'intensity', 'sheen', 'mirrored', 'solid', 'edge', 'laminate']) this.u[n] = gl.getUniformLocation(this.prog, n);
            this.textures = new Map();
        }
        draw(img, o) {
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            const w = Math.round(this.canvas.clientWidth * dpr), h = Math.round(this.canvas.clientHeight * dpr);
            if (w < 2 || h < 2) return;
            if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
            if (this.ctx2d) {
                const c = this.ctx2d;
                if (o.solid) { c.fillStyle = o.edgeCss; c.fillRect(0, 0, w, h); return; }
                c.save(); if (o.mirrored) { c.translate(w, 0); c.scale(-1, 1); } c.drawImage(img, 0, 0, w, h); c.restore();
                return;
            }
            const gl = this.gl;
            gl.viewport(0, 0, w, h);
            gl.useProgram(this.prog);
            if (!this.textures.has(img)) this.textures.set(img, texture(gl, img));
            gl.bindTexture(gl.TEXTURE_2D, this.textures.get(img));
            gl.uniform1i(this.u.tex, 0);
            gl.uniform2f(this.u.size, w, h);
            gl.uniform2f(this.u.light, o.lx, o.ly);
            gl.uniform1f(this.u.intensity, o.intensity);
            gl.uniform1f(this.u.sheen, o.sheen);
            gl.uniform1f(this.u.mirrored, o.mirrored ? 1 : 0);
            gl.uniform1f(this.u.solid, o.solid ? 1 : 0);
            gl.uniform3f(this.u.edge, ...o.edge);
            gl.uniform1f(this.u.laminate, o.laminate ? 1 : 0);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
    }

    // ── CardMotion ──

    const CARD_ASPECT = 1.586, CORNER = 0.037, EDGE_T = 0.012;
    const MAX_TILT = 35, MAX_ZOOM = 4, DOUBLE_TAP_ZOOM = 2.5, ZOOMED = 1.05;
    const LIGHT_HOME_X = -0.45, LIGHT_HOME_Y = -0.45, LIGHT_TRAVEL = 1.6, LIGHT_FLIP_TRAVEL = 0.8;
    const FLIP = [0.72, 120], TILT = [0.55, StiffnessLow], VIEW = [0.8, StiffnessMediumLow];
    const FLIP_FLING = 600, DISMISS_FLING = 1000, DISMISS_FRACTION = 0.2, MAX_FLIP_SPEED = 1800, TILT_REACH = 0.5;
    const PERSPECTIVE = 860; // CAMERA_DISTANCE_FACTOR 12 x 72 px per inch, at about one CSS px per dp

    class CardMotion {
        constructor() {
            this.tiltX = new Anim(0); this.tiltY = new Anim(0); this.flip = new Anim(0); this.fade = new Anim(0, 0.001);
            this.zoom = new Anim(1, 0.001); this.panX = new Anim(0, 0.5); this.panY = new Anim(0, 0.5); this.drop = new Anim(0, 0.5);
            this.reduceMotion = false;
        }
        all() { return [this.tiltX, this.tiltY, this.flip, this.fade, this.zoom, this.panX, this.panY, this.drop]; }
        dispose() { for (const a of this.all()) { a.stop(); anims.delete(a); } }
        get faceIndex() { return this.reduceMotion ? (this.fade.value > 0.5 ? 1 : 0) : Math.floor((this.flip.value + 90) / 180); }
        get showingBack() { return (this.faceIndex & 1) === 1; }
        rotationX() { return this.tiltX.value; }
        rotationY() { return this.tiltY.value; }
        highlightX(mirrored) {
            const x = LIGHT_HOME_X - Math.sin(this.rotationY() * D2R) * LIGHT_TRAVEL + Math.sin(this.flip.value * D2R) * LIGHT_FLIP_TRAVEL;
            return mirrored ? -x : x;
        }
        highlightY() { return LIGHT_HOME_Y - Math.sin(this.rotationX() * D2R) * LIGHT_TRAVEL; }
        highlightIntensity() {
            const faceOn = Math.abs(Math.cos(this.flip.value * D2R));
            const moved = Math.min(1, Math.abs(this.highlightX(false) - LIGHT_HOME_X) + Math.abs(this.highlightY() - LIGHT_HOME_Y));
            return (0.55 + 0.45 * moved) * (0.3 + 0.7 * faceOn);
        }
        sheenPhase() { return this.highlightX(false) * 0.6 + this.highlightY() * 0.3; }
        interrupt() { this.flip.stop(); this.fade.stop(); this.tiltX.stop(); this.tiltY.stop(); this.drop.stop(); this.zoom.stop(); this.panX.stop(); this.panY.stop(); }
        dragOffsetForTilt(tilt, scale) { return Math.atanh(clamp(tilt / MAX_TILT, -0.98, 0.98)) * scale; }
        settleTilt(includeY = true) { this.tiltX.animateTo(0, ...TILT); if (includeY) this.tiltY.animateTo(0, ...TILT); }
        settleDrop() { this.drop.animateTo(0, ...VIEW); }
        panLimit(z) { return [Math.max(0, (this.cw * z - this.vw) / 2), Math.max(0, (this.ch * z - this.vh) / 2)]; }
        settleTransform() {
            const z = clamp(this.zoom.value, 1, MAX_ZOOM), [lx, ly] = this.panLimit(z);
            this.zoom.animateTo(z, ...VIEW); this.panX.animateTo(clamp(this.panX.value, -lx, lx), ...VIEW); this.panY.animateTo(clamp(this.panY.value, -ly, ly), ...VIEW);
        }
        resetView() { this.zoom.animateTo(1, ...VIEW); this.panX.animateTo(0, ...VIEW); this.panY.animateTo(0, ...VIEW); }
        toggleZoom(tx, ty) {
            this.settleTilt();
            const from = this.zoom.value;
            if (from > ZOOMED) { this.resetView(); return; }
            const to = DOUBLE_TAP_ZOOM, [lx, ly] = this.panLimit(to);
            this.zoom.animateTo(to, ...VIEW);
            this.panX.animateTo(clamp(tx - to * (tx - this.panX.value) / from, -lx, lx), ...VIEW);
            this.panY.animateTo(clamp(ty - to * (ty - this.panY.value) / from, -ly, ly), ...VIEW);
        }
        nextRest(angle, dir) { const t = angle / 180; return dir >= 0 ? (Math.floor(t + 1e-3) + 1) * 180 : (Math.ceil(t - 1e-3) - 1) * 180; }
        flipBy(dir) { if (this.reduceMotion) return this.crossFade(); this.flip.animateTo(this.nextRest(this.flip.value, dir), ...FLIP); }
        flingFlip(dir, degPerSecond) {
            this.tiltY.stop();
            if (this.reduceMotion) { this.crossFade(); this.settleTilt(); return; }
            // Fold the drag tilt into the turn so there is no jump when the spring takes over.
            this.flip.snapTo(this.flip.value + this.tiltY.value);
            this.tiltY.snapTo(0);
            this.flip.animateTo(this.nextRest(this.flip.value, dir), ...FLIP, degPerSecond);
            this.settleTilt(false);
        }
        settleFlip() {
            if (this.reduceMotion) { const t = Math.round(this.fade.value); if (Math.abs(this.fade.value - t) > 1e-3) this.fade.tweenTo(t, 220); return; }
            const t = Math.round(this.flip.value / 180) * 180;
            if (Math.abs(this.flip.value - t) > 1e-3) this.flip.animateTo(t, ...FLIP);
        }
        crossFade() { this.fade.tweenTo(this.fade.value < 0.5 ? 1 : 0, 220); }
    }

    // ── The card viewer: CardStage + CardObject + handleCardGestures ──

    class CardViewer {
        constructor(stage, card, opts) {
            this.stage = stage; this.card = card; this.opts = opts;
            this.m = new CardMotion();
            this.m.reduceMotion = opts.reduceMotion;
            this.rules = { tilt: !opts.reduceMotion, dismiss: true, flip: true };
            stage.innerHTML = `<div class="sa-card-holder"><div class="sa-card-shadow"></div><div class="sa-card-tilt"><canvas class="sa-plate"></canvas><canvas class="sa-plate"></canvas></div></div>`;
            this.holder = stage.querySelector('.sa-card-holder');
            this.shadow = stage.querySelector('.sa-card-shadow');
            this.tilt = stage.querySelector('.sa-card-tilt');
            const [a, b] = stage.querySelectorAll('.sa-plate');
            this.frontEl = a; this.backEl = b;
            this.front = new Face(a); this.back = new Face(b);
            this.edge = [1, 3, 5].map(i => parseInt(card.edge.slice(i, i + 2), 16) / 255);
            this.frontImg = cardArt(card, 'front'); this.backImg = cardArt(card, 'back');
            this.layout();
            this.ro = new ResizeObserver(() => { this.layout(); this.render(); });
            this.ro.observe(stage);
            this.hook = () => this.render();
            frameHooks.add(this.hook);
            this.bind();
            this.render();
        }
        layout() {
            const r = this.stage.getBoundingClientRect();
            const w = Math.min(r.width * (this.opts.present ? 0.94 : 0.86), (r.height * 0.8) * CARD_ASPECT, this.opts.present ? 900 : 560);
            const h = w / CARD_ASPECT;
            Object.assign(this.m, { vw: r.width, vh: r.height, cw: w, ch: h });
            for (const el of [this.holder, this.tilt, this.frontEl, this.backEl]) { el.style.width = `${w}px`; el.style.height = `${h}px`; }
            for (const el of [this.frontEl, this.backEl]) el.style.borderRadius = `${w * CORNER}px`;
            this.shadow.style.borderRadius = `${w * CORNER}px`;
        }
        render() {
            const m = this.m, w = m.cw, h = m.ch;
            const progress = clamp(m.drop.value / Math.max(1, m.vh), 0, 1);
            const scale = m.zoom.value * (1 - 0.12 * progress);
            this.holder.style.transform = `translate(${m.panX.value}px, ${m.panY.value + m.drop.value}px) scale(${scale})`;
            const rx = m.rotationX(), ry = m.rotationY(), flip = m.flip.value;
            // Shadow: does not tilt, narrows as the card turns edge-on, slides opposite to the tilt.
            const turned = Math.max(0.02, Math.abs(Math.cos((flip + ry) * D2R)));
            const sw = w * turned, sh = h * Math.abs(Math.cos(rx * D2R));
            const ox = w * (0.012 - Math.sin(ry * D2R) * 0.06), oy = h * (0.035 - Math.sin(rx * D2R) * 0.08);
            Object.assign(this.shadow.style, { width: `${sw}px`, height: `${sh}px`, left: `${(w - sw) / 2 + ox}px`, top: `${(h - sh) / 2 + oy}px`, filter: `blur(${w * 0.035}px)` });
            this.tilt.style.transform = `perspective(${PERSPECTIVE}px) rotateX(${-rx}deg) rotateY(${ry}deg)`;

            const laminate = this.opts.laminate !== false;
            if (m.reduceMotion) {
                this.frontEl.style.transform = this.backEl.style.transform = 'none';
                this.frontEl.style.zIndex = 1; this.backEl.style.zIndex = 2;
                this.backEl.style.opacity = m.fade.value;
                const o = { lx: m.highlightX(false), ly: m.highlightY(), intensity: m.highlightIntensity(), sheen: m.sheenPhase(), edge: this.edge, edgeCss: this.card.edge, laminate };
                this.front.draw(this.frontImg, { ...o, mirrored: false, solid: false });
                this.back.draw(this.backImg, { ...o, mirrored: false, solid: false });
            } else {
                this.backEl.style.opacity = 1;
                const back = m.showingBack;
                // Far sheet first; past edge-on the back sheet is the nearer one.
                this.frontEl.style.zIndex = back ? 1 : 2; this.backEl.style.zIndex = back ? 2 : 1;
                const t = w * EDGE_T, turnedR = (flip + ry) * D2R;
                this.frontEl.style.transform = `perspective(${PERSPECTIVE}px) rotateY(${flip}deg)`;
                this.backEl.style.transform = `translate(${-t * Math.sin(turnedR)}px, ${-t * Math.sin(rx * D2R)}px) perspective(${PERSPECTIVE}px) rotateY(${flip}deg)`;
                const base = { intensity: m.highlightIntensity(), sheen: m.sheenPhase(), ly: m.highlightY(), edge: this.edge, edgeCss: this.card.edge, laminate };
                this.front.draw(this.frontImg, { ...base, lx: m.highlightX(false), mirrored: false, solid: back });
                this.back.draw(this.backImg, { ...base, lx: m.highlightX(true), mirrored: true, solid: !back });
            }
            this.opts.readout?.({
                'Tilt X': `${fx(rx, 1)}°`, 'Tilt Y': `${fx(ry, 1)}°`, 'Flip': `${fx(flip, 1)}°`,
                'Face': m.showingBack ? 'back' : 'front', 'Light': `${m.highlightX(false).toFixed(2)}, ${m.highlightY().toFixed(2)}`,
                'Intensity': m.highlightIntensity().toFixed(2), 'Sheen': m.sheenPhase().toFixed(2), 'Zoom': `${m.zoom.value.toFixed(2)}×`,
            });
        }
        bind() {
            const s = this.stage, m = this.m;
            const ptrs = new Map();
            let g = null, lastTap = 0, wheelTimer = 0;
            const center = e => { const r = s.getBoundingClientRect(); return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2]; };
            this.onDown = e => {
                if (e.button > 0) return;
                s.setPointerCapture(e.pointerId);
                ptrs.set(e.pointerId, [e.clientX, e.clientY]);
                if (ptrs.size === 2 && g) {
                    if (g.mode === 'tilt') m.settleTilt(); else if (g.mode === 'dismiss') m.settleDrop();
                    const [p1, p2] = [...ptrs.values()];
                    g.mode = 'pinch'; g.d0 = Math.hypot(p1[0] - p2[0], p1[1] - p2[1]); g.z0 = m.zoom.value;
                    return;
                }
                m.interrupt();
                const reachX = Math.max(m.cw, 1) * TILT_REACH, reachY = Math.max(m.ch, 1) * TILT_REACH;
                g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, tx: 0, ty: 0, mode: 'undecided', reachX, reachY,
                    rawX: m.dragOffsetForTilt(m.tiltY.value, reachX), rawY: m.dragOffsetForTilt(m.tiltX.value, reachY),
                    track: [[performance.now(), e.clientX, e.clientY]] };
            };
            this.onMove = e => {
                if (!g || !ptrs.has(e.pointerId)) return;
                const prev = ptrs.get(e.pointerId);
                ptrs.set(e.pointerId, [e.clientX, e.clientY]);
                if (g.mode === 'pinch') {
                    const [p1, p2] = [...ptrs.values()]; if (!p2) return;
                    m.zoom.snapTo(clamp(g.z0 * Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) / g.d0, 0.75, MAX_ZOOM * 1.25));
                    return;
                }
                if (e.pointerId !== g.id) return;
                const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
                g.tx += dx; g.ty += dy; g.rawX += dx; g.rawY += dy;
                g.track.push([performance.now(), e.clientX, e.clientY]); if (g.track.length > 8) g.track.shift();
                if (g.mode === 'undecided' && Math.hypot(g.tx, g.ty) > 6) {
                    g.mode = m.zoom.value > ZOOMED ? 'pan' : (this.rules.dismiss && g.ty > 0 && g.ty > Math.abs(g.tx) * 1.2) ? 'dismiss' : 'tilt';
                }
                if (g.mode === 'tilt' && this.rules.tilt) {
                    m.tiltX.snapTo(MAX_TILT * Math.tanh(g.rawY / g.reachY));
                    m.tiltY.snapTo(MAX_TILT * Math.tanh(g.rawX / g.reachX));
                } else if (g.mode === 'dismiss') {
                    m.drop.snapTo(Math.max(g.ty, 0));
                } else if (g.mode === 'pan') {
                    const [lx, ly] = m.panLimit(m.zoom.value);
                    m.panX.snapTo(clamp(m.panX.value + dx, -lx, lx)); m.panY.snapTo(clamp(m.panY.value + dy, -ly, ly));
                }
            };
            this.onUp = e => {
                ptrs.delete(e.pointerId);
                if (!g) return;
                if (g.mode === 'pinch') { if (ptrs.size === 0) { m.settleTransform(); g = null; } return; }
                if (e.pointerId !== g.id) return;
                const tr = g.track, a = tr[0], b = tr[tr.length - 1], dt = Math.max(1, b[0] - a[0]) / 1000;
                const fresh = performance.now() - b[0] < 80;
                const vx = fresh ? (b[1] - a[1]) / dt : 0, vy = fresh ? (b[2] - a[2]) / dt : 0;
                if (g.mode === 'undecided') {
                    m.settleTilt(); m.settleFlip(); m.settleDrop(); m.settleTransform();
                    const now = performance.now();
                    if (now - lastTap < 300) { const [cx, cy] = center(e); m.toggleZoom(cx, cy); lastTap = 0; } else lastTap = now;
                } else if (g.mode === 'tilt') {
                    if (this.rules.flip && Math.abs(vx) > FLIP_FLING && Math.abs(vx) > Math.abs(vy)) {
                        const deg = clamp(vx / (Math.max(m.cw, 1) / 2) * R2D, -MAX_FLIP_SPEED, MAX_FLIP_SPEED);
                        m.flingFlip(Math.sign(vx), deg);
                    } else { m.settleTilt(); m.settleFlip(); }
                } else if (g.mode === 'dismiss') {
                    if (g.ty > m.vh * DISMISS_FRACTION || (vy > DISMISS_FLING && g.ty > 18)) {
                        m.drop.animateTo(m.vh, 1, StiffnessMedium, Math.max(vy, 0)).then(done => { if (done) this.opts.onDismiss?.(); });
                    } else m.settleDrop();
                } else if (g.mode === 'pan') m.settleTransform();
                g = null;
            };
            this.onWheel = e => {
                e.preventDefault();
                m.interrupt();
                const from = m.zoom.value, to = clamp(from * Math.exp(-e.deltaY * 0.0015), 0.75, MAX_ZOOM * 1.25);
                const [cx, cy] = center(e), [lx, ly] = m.panLimit(to);
                m.zoom.snapTo(to);
                m.panX.snapTo(clamp(cx - to * (cx - m.panX.value) / from, -lx, lx)); m.panY.snapTo(clamp(cy - to * (cy - m.panY.value) / from, -ly, ly));
                clearTimeout(wheelTimer); wheelTimer = setTimeout(() => m.settleTransform(), 160);
            };
            s.addEventListener('pointerdown', this.onDown);
            s.addEventListener('pointermove', this.onMove);
            s.addEventListener('pointerup', this.onUp);
            s.addEventListener('pointercancel', this.onUp);
            s.addEventListener('wheel', this.onWheel, { passive: false });
        }
        setRules(r) { Object.assign(this.rules, r); }
        dispose() {
            frameHooks.delete(this.hook); this.ro.disconnect(); this.m.dispose();
            const s = this.stage;
            s.removeEventListener('pointerdown', this.onDown); s.removeEventListener('pointermove', this.onMove);
            s.removeEventListener('pointerup', this.onUp); s.removeEventListener('pointercancel', this.onUp); s.removeEventListener('wheel', this.onWheel);
            s.innerHTML = '';
        }
    }

    // ── PageCurlMesh ──

    const RADIUS_FRACTION = 0.035, MAX_CURL_TILT = 1.5;
    const LX = -0.45, LY = -0.45, LZ = 0.77;
    function foldLength(delta, r) {
        if (delta <= 0) return 0;
        const half = Math.PI * r;
        if (delta >= half) return (delta + half) / 2;
        let lo = 0, hi = half;
        for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (mid - r * Math.sin(mid / r) < delta) lo = mid; else hi = mid; }
        return (lo + hi) / 2;
    }
    class PageCurlMesh {
        constructor(columns = 30, rows = 40) {
            this.columns = columns; this.rows = rows; this.n = (columns + 1) * (rows + 1);
            this.flat = new Float32Array(this.n * 2); this.front = new Float32Array(this.n * 2); this.back = new Float32Array(this.n * 2);
            this.frontColors = new Float32Array(this.n); this.backColors = new Float32Array(this.n);
            this.pageWidth = 0; this.pageHeight = 0; this.radius = 0; this.progress = 0; this.tilt = 0; this.foldDistance = 0;
        }
        get isFlat() { return this.foldDistance <= 0; }
        setPageSize(w, h) {
            if (w === this.pageWidth && h === this.pageHeight) return;
            this.pageWidth = w; this.pageHeight = h; this.radius = h * RADIUS_FRACTION;
            for (let j = 0; j <= this.rows; j++) for (let i = 0; i <= this.columns; i++) {
                const k = (j * (this.columns + 1) + i) * 2; this.flat[k] = w * i / this.columns; this.flat[k + 1] = h * j / this.rows;
            }
            this.update(this.progress, this.tilt);
        }
        maxTravel(tilt) {
            const t = clamp(tilt, 0, MAX_CURL_TILT), inv = 1 / Math.sqrt(1 + t * t);
            return Math.max(2 * (this.pageWidth * inv + this.pageHeight * t * inv) - Math.PI * this.radius, 1);
        }
        tiltFor(left, up) { return up <= 0 ? 0 : Math.min(up / Math.max(left, 1), MAX_CURL_TILT); }
        progressFor(left, up) { return clamp(Math.hypot(Math.max(0, left), Math.max(0, up)) / this.maxTravel(this.tiltFor(left, up)), 0, 1); }
        update(progress, tilt) {
            this.progress = clamp(progress, 0, 1); this.tilt = clamp(tilt, 0, MAX_CURL_TILT);
            if (this.pageWidth <= 0) { this.foldDistance = 0; return; }
            const inv = 1 / Math.sqrt(1 + this.tilt * this.tilt);
            const px = inv, py = this.tilt * inv;
            const delta = this.progress * this.maxTravel(this.tilt);
            if (delta <= 0.5) {
                this.foldDistance = 0; this.front.set(this.flat); this.back.set(this.flat); this.frontColors.fill(1); this.backColors.fill(1); return;
            }
            const r = this.radius, fold = foldLength(delta, r), half = Math.PI * r, quarter = half / 2;
            this.foldDistance = fold;
            const lap = LX * -px + LY * -py;
            const W = this.pageWidth, H = this.pageHeight;
            const put = (out, n, w, v) => { out[2 * n] = W - w * px + v * py; out[2 * n + 1] = H - w * py - v * px; };
            const shade = (nw, nz, amb, gain, floor) => clamp(amb + gain * (nw * lap + nz * LZ) / LZ, floor, 1);
            for (let n = 0; n < this.n; n++) {
                const dxc = W - this.flat[2 * n], dyc = H - this.flat[2 * n + 1];
                const w = dxc * px + dyc * py, v = dyc * px - dxc * py;
                const s = fold - w, sf = Math.min(s, quarter);
                if (sf <= 0) { put(this.front, n, w, v); this.frontColors[n] = shade(0, 1, 0.62, 0.38, 0.55); }
                else { const phi = sf / r; put(this.front, n, fold - r * Math.sin(phi), v); this.frontColors[n] = shade(Math.sin(phi), Math.cos(phi), 0.62, 0.38, 0.55); }
                const sb = Math.max(s, quarter), phiB = Math.min(sb / r, Math.PI);
                put(this.back, n, sb < half ? fold - r * Math.sin(phiB) : fold + (sb - half), v);
                this.backColors[n] = shade(-Math.sin(phiB), -Math.cos(phiB), 0.82, 0.18, 0.68);
            }
        }
    }

    // ── Packet viewer: WebGL renderer + PacketState + gestures ──

    const MESH_VS = `attribute vec2 pos; attribute vec2 uv; attribute float shade;
uniform vec2 view; uniform vec2 offset; uniform float zoom; uniform vec2 pan;
varying vec2 vUv; varying float vShade;
void main() {
    vec2 p = pos + offset;
    p = (p - view * 0.5) * zoom + view * 0.5 + pan;
    vUv = uv; vShade = shade;
    gl_Position = vec4(p.x / view.x * 2.0 - 1.0, 1.0 - p.y / view.y * 2.0, 0.0, 1.0);
}`;
    const MESH_FS = `precision mediump float;
uniform sampler2D tex; uniform vec4 tint; uniform float useTex; uniform float alpha;
varying vec2 vUv; varying float vShade;
void main() {
    vec4 c = useTex > 0.5 ? texture2D(tex, vUv) : tint;
    gl_FragColor = vec4(c.rgb * vShade, 1.0) * alpha * c.a;
}`;
    const PEEK_CAP = 6, EDGE_CAP = 9, PEEK_STEP = 2.2, EDGE_STEP = 1.5, STAPLE_INSET = 20;
    const hex = (h, a = 1) => [...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), a];

    class PacketViewer {
        constructor(stage, packet, opts) {
            this.stage = stage; this.packet = packet; this.opts = opts;
            this.count = packet.pages.length;
            this.current = clamp(opts.page ?? 0, 0, this.count - 1);
            this.turnSheet = -1; this.turnProgress = 0; this.turnTilt = 0; this.commit = false;
            this.zoom = new Anim(1, 0.001); this.panX = 0; this.panY = 0;
            this.settleAnim = new Anim(0, 0.001);
            this.mesh = new PageCurlMesh();
            this.wire = !!opts.wireframe;
            stage.innerHTML = `<canvas class="sa-gl"></canvas><canvas class="sa-overlay"></canvas>`;
            this.canvas = stage.querySelector('.sa-gl'); this.overlay = stage.querySelector('.sa-overlay');
            this.gl = gl2(this.canvas);
            this.initGl();
            this.ro = new ResizeObserver(() => { this.layoutSheet(); this.render(); });
            this.ro.observe(stage);
            this.hook = () => this.render();
            frameHooks.add(this.hook);
            this.layoutSheet();
            this.bind();
            this.render();
        }
        initGl() {
            const gl = this.gl;
            if (!gl) return;
            this.prog = program(gl, MESH_VS, MESH_FS);
            this.loc = { pos: gl.getAttribLocation(this.prog, 'pos'), uv: gl.getAttribLocation(this.prog, 'uv'), shade: gl.getAttribLocation(this.prog, 'shade') };
            this.u = {}; for (const n of ['view', 'offset', 'zoom', 'pan', 'tex', 'tint', 'useTex', 'alpha']) this.u[n] = gl.getUniformLocation(this.prog, n);
            const c = this.mesh.columns, r = this.mesh.rows;
            const uv = new Float32Array(this.mesh.n * 2);
            for (let j = 0; j <= r; j++) for (let i = 0; i <= c; i++) { const k = (j * (c + 1) + i) * 2; uv[k] = i / c; uv[k + 1] = j / r; }
            const idx = []; const lines = [];
            for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
                const a = j * (c + 1) + i, b = a + 1, d = a + c + 1, e = d + 1;
                idx.push(a, b, d, b, e, d);
                lines.push(a, b, a, d);
            }
            this.bufPos = gl.createBuffer(); this.bufShade = gl.createBuffer();
            this.bufUv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufUv); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
            this.bufIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
            this.nIdx = idx.length;
            this.bufLines = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufLines); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(lines), gl.STATIC_DRAW);
            this.nLines = lines.length;
            // A plain quad for flat sheets and stack layers.
            this.quadUv = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quadUv); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
            this.quadPos = gl.createBuffer(); this.quadShade = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, this.quadShade); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([1, 1, 1, 1]), gl.STATIC_DRAW);
            this.textures = [];
            for (let i = 0; i < this.count; i++) this.textures.push(texture(gl, pageArt(this.packet, i)));
            gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
        layoutSheet() {
            const r = this.stage.getBoundingClientRect();
            const dpr = Math.min(2, window.devicePixelRatio || 1);
            for (const c of [this.canvas, this.overlay]) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
            this.dpr = dpr; this.vw = r.width; this.vh = r.height;
            let w = r.width * 0.84, h = w * 11 / 8.5;
            if (h > r.height * 0.86) { h = r.height * 0.86; w = h * 8.5 / 11; }
            this.L = { left: (r.width - w) / 2 + 3, top: (r.height - h) / 2 + 4, width: w, height: h };
            this.mesh.setPageSize(w, h);
        }

        // PacketState
        get canGoForward() { return this.current < this.count - 1; }
        get canGoBack() { return this.current > 0; }
        get isZoomed() { return this.zoom.value > 1.01; }
        beginTurn(forward) {
            this.finishSettleNow();
            if (this.count < 2 || this.isZoomed) return false;
            if (forward ? !this.canGoForward : !this.canGoBack) return false;
            this.turnSheet = forward ? this.current : this.current - 1;
            this.turnProgress = forward ? 0 : 1; this.turnTilt = 0;
            return true;
        }
        dragTurn(left, up) { if (this.turnSheet < 0) return; this.turnProgress = this.mesh.progressFor(left, up); this.turnTilt = this.mesh.tiltFor(left, up); kick(); }
        endTurnDrag(vx) {
            if (this.turnSheet < 0) return;
            const forward = this.turnSheet === this.current, p = this.turnProgress;
            this.settle(forward ? (p > 0.5 || (vx < -900 && p > 0.06)) : (p < 0.5 || (vx > 900 && p < 0.94)));
        }
        animateTurn(forward) { this.resetZoom(); if (!this.beginTurn(forward)) return; this.turnTilt = 0.35; this.settle(true); }
        settle(commit) {
            const forward = this.turnSheet === this.current, target = forward === commit ? 1 : 0;
            const p0 = this.turnProgress, t0 = this.turnTilt;
            this.commit = commit;
            const a = this.settleAnim; a.snapTo(p0);
            this.settleHook = () => {
                this.turnProgress = clamp(a.value, 0, 1);
                if (forward && commit) { const span = 1 - p0; const done = span > 0.001 ? clamp((a.value - p0) / span, 0, 1) : 1; this.turnTilt = t0 * (1 - done); }
            };
            frameHooks.add(this.settleHook);
            const run = this.opts.reduceMotion ? a.tweenTo(target, 200) : a.animateTo(target, 0.9, 140);
            this.settling = true;
            run.then(done => { frameHooks.delete(this.settleHook); this.settling = false; if (done) this.completeTurn(); });
        }
        completeTurn() {
            if (this.turnSheet < 0) return;
            if (this.commit) { this.current = this.turnSheet === this.current ? this.turnSheet + 1 : this.turnSheet; this.opts.onPage?.(this.current); }
            this.turnSheet = -1; this.turnProgress = 0; this.turnTilt = 0; this.commit = false;
            kick();
        }
        finishSettleNow() {
            if (!this.settling) return;
            this.settleAnim.stop(); frameHooks.delete(this.settleHook); this.settling = false;
            this.turnProgress = this.settleAnim.target; this.completeTurn();
        }
        jumpTo(i) { this.finishSettleNow(); this.resetZoom(); this.current = clamp(i, 0, this.count - 1); this.opts.onPage?.(this.current); kick(); }
        resetZoom() { this.zoom.snapTo(1); this.panX = this.panY = 0; }
        clampPan() {
            const z = this.zoom.value, L = this.L;
            const lx = Math.max(0, (L.width * z - this.vw) / 2), ly = Math.max(0, (L.height * z - this.vh) / 2);
            this.panX = clamp(this.panX, -lx, lx); this.panY = clamp(this.panY, -ly, ly);
        }
        zoomAround(fx, fy, to) {
            const from = this.zoom.value; fx -= this.vw / 2; fy -= this.vh / 2;
            to = clamp(to, 1, 4);
            const ratio = to / from;
            this.zoom.snapTo(to);
            this.panX = fx - ratio * (fx - this.panX); this.panY = fy - ratio * (fy - this.panY);
            this.clampPan();
        }
        toContent(x, y) { const z = this.zoom.value, cx = this.vw / 2, cy = this.vh / 2; return [(x - cx - this.panX) / z + cx, (y - cy - this.panY) / z + cy]; }
        isOnStaple(x, y) { const [px, py] = this.toContent(x, y); return Math.hypot(px - (this.L.left + STAPLE_INSET), py - (this.L.top + STAPLE_INSET)) <= 30; }

        // Drawing
        quad(x, y, w, h, tex, tint, alpha = 1) {
            const gl = this.gl;
            gl.bindBuffer(gl.ARRAY_BUFFER, this.quadPos);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x, y, x + w, y, x, y + h, x + w, y + h]), gl.DYNAMIC_DRAW);
            this.attrib(this.quadPos, this.quadUv, this.quadShade);
            this.paint(tex, tint, alpha);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        attrib(pos, uv, shade) {
            const gl = this.gl;
            gl.bindBuffer(gl.ARRAY_BUFFER, pos); gl.enableVertexAttribArray(this.loc.pos); gl.vertexAttribPointer(this.loc.pos, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, uv); gl.enableVertexAttribArray(this.loc.uv); gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ARRAY_BUFFER, shade); gl.enableVertexAttribArray(this.loc.shade); gl.vertexAttribPointer(this.loc.shade, 1, gl.FLOAT, false, 0, 0);
        }
        paint(tex, tint, alpha) {
            const gl = this.gl;
            if (tex) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1f(this.u.useTex, 1); } else gl.uniform1f(this.u.useTex, 0);
            gl.uniform4f(this.u.tint, ...(tint || [1, 1, 1, 1]));
            gl.uniform1f(this.u.alpha, alpha);
        }
        meshDraw(verts, shades, tex, tint, alpha, dx = 0, dy = 0) {
            const gl = this.gl;
            gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPos); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
            gl.bindBuffer(gl.ARRAY_BUFFER, this.bufShade); gl.bufferData(gl.ARRAY_BUFFER, shades, gl.DYNAMIC_DRAW);
            this.attrib(this.bufPos, this.bufUv, this.bufShade);
            gl.uniform2f(this.u.offset, this.L.left + dx, this.L.top + dy);
            this.paint(tex, tint, alpha);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufIdx);
            gl.drawElements(gl.TRIANGLES, this.nIdx, gl.UNSIGNED_SHORT, 0);
        }
        render() {
            const gl = this.gl, L = this.L;
            if (!gl || !L) return;
            const z = this.zoom.value;
            gl.viewport(0, 0, this.canvas.width, this.canvas.height);
            gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(this.prog);
            gl.uniform2f(this.u.view, this.vw, this.vh);
            gl.uniform1f(this.u.zoom, z); gl.uniform2f(this.u.pan, this.panX, this.panY);
            gl.uniform1i(this.u.tex, 0);

            const turning = this.turnSheet >= 0, p = turning ? this.turnProgress : 0;
            const forward = turning && this.turnSheet === this.current;
            const settled = turning ? smoothStep(0.65, 1, p) : 0;
            const turned = turning ? this.turnSheet : this.current;
            const peeks = Math.min(turned + settled, PEEK_CAP);
            const remaining = Math.min(Math.max(0, this.count - turned - 1 - settled), EDGE_CAP);
            const W = L.width, H = L.height;
            gl.uniform2f(this.u.offset, L.left, L.top);
            // Stack shadow: faint layers pooling down-right.
            const thick = remaining * EDGE_STEP;
            for (let k = 1; k <= 8; k++) { const grow = k * 1.2; this.quad(k * 0.7 - grow, k * 1.4 - grow, W + thick + 2 * grow, H + thick + 2 * grow, null, [0, 0, 0, 1], 0.03); }
            for (let i = Math.ceil(peeks); i >= 1; i--) {
                const a = clamp(peeks - (i - 1), 0, 1);
                this.quad(-i * PEEK_STEP - 0.6, -i * PEEK_STEP * 0.5 - 0.6, W + 1.2, H + 1.2, null, [0, 0, 0, 1], 0.15 * 0.15 * a * 4);
                this.quad(-i * PEEK_STEP, -i * PEEK_STEP * 0.5, W, H, null, hex('#efebe0'), a);
            }
            for (let i = Math.ceil(remaining); i >= 1; i--) {
                const a = clamp(remaining - (i - 1), 0, 1), o = i * EDGE_STEP;
                this.quad(o - 0.6, o - 0.6, W + 1.2, H + 1.2, null, [0, 0, 0, 1], 0.12 * a);
                this.quad(o, o, W, H, null, hex(i % 2 === 0 ? '#dcd6c8' : '#ede8dc'), a);
            }
            if (!turning) {
                this.quad(-0.8, -0.8, W + 1.6, H + 1.6, null, [0, 0, 0, 1], 0.12);
                this.quad(0, 0, W, H, this.textures[this.current], null, 1);
            } else {
                const revealed = forward ? this.current + 1 : this.current;
                this.quad(0, 0, W, H, this.textures[revealed], null, 1);
                const tex = this.textures[this.turnSheet];
                if (this.opts.reduceMotion) {
                    this.quad(0, 0, W, H, tex, null, 1 - p);
                } else {
                    this.mesh.update(p, this.turnTilt);
                    const flap = 1 - settled, frontA = 1 - smoothStep(0.9, 1, p);
                    if (frontA > 0) this.meshDraw(this.mesh.front, this.mesh.frontColors, tex, null, frontA);
                    if (!this.mesh.isFlat && flap > 0) {
                        // Three offset, fading copies of the underside's silhouette stand in for a blurred shadow.
                        gl.enable(gl.SCISSOR_TEST);
                        const d = this.dpr, sx = (L.left - this.vw / 2) * z + this.vw / 2 + this.panX, sy = (L.top - this.vh / 2) * z + this.vh / 2 + this.panY;
                        gl.scissor(Math.round(sx * d), Math.round(this.canvas.height - (sy + H * z) * d), Math.round(W * z * d), Math.round(H * z * d));
                        [[0.08, 52], [0.2, 34], [0.38, 20]].forEach(([f, a]) => { const o = this.mesh.radius * f; this.meshDraw(this.mesh.back, this.mesh.backColors, null, [0, 0, 0, 1], a / 255 * flap, o, o); });
                        gl.disable(gl.SCISSOR_TEST);
                        this.meshDraw(this.mesh.back, this.mesh.backColors, null, hex('#f3efe5'), flap);
                    }
                    if (this.wire) {
                        gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPos); gl.bufferData(gl.ARRAY_BUFFER, this.mesh.front, gl.DYNAMIC_DRAW);
                        this.attrib(this.bufPos, this.bufUv, this.bufShade);
                        gl.uniform2f(this.u.offset, L.left, L.top);
                        this.paint(null, [0.85, 0.25, 0.2, 1], 0.55);
                        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufLines);
                        gl.drawElements(gl.LINES, this.nLines, gl.UNSIGNED_SHORT, 0);
                        gl.bindBuffer(gl.ARRAY_BUFFER, this.bufPos); gl.bufferData(gl.ARRAY_BUFFER, this.mesh.back, gl.DYNAMIC_DRAW);
                        this.paint(null, [0.2, 0.45, 0.9, 1], 0.55);
                        gl.drawElements(gl.LINES, this.nLines, gl.UNSIGNED_SHORT, 0);
                    }
                }
            }
            this.drawStaple();
            this.opts.readout?.({
                'Page': `${this.current + 1} of ${this.count}`, 'Turning': turning ? `sheet ${this.turnSheet + 1}` : '-',
                'Progress': p.toFixed(3), 'Slant': (turning ? this.turnTilt : 0).toFixed(2),
                'Fold distance': `${(turning ? this.mesh.foldDistance : 0).toFixed(1)} px`, 'Roll radius': `${this.mesh.radius.toFixed(1)} px`,
                'Mesh': `${this.mesh.columns} × ${this.mesh.rows} cells`, 'Zoom': `${z.toFixed(2)}×`,
            });
        }
        drawStaple() {
            const c = this.overlay.getContext('2d'), d = this.dpr, z = this.zoom.value, L = this.L;
            c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.overlay.width, this.overlay.height);
            if (this.count < 2) return;
            const x = ((L.left + STAPLE_INSET) - this.vw / 2) * z + this.vw / 2 + this.panX;
            const y = ((L.top + STAPLE_INSET) - this.vh / 2) * z + this.vh / 2 + this.panY;
            c.setTransform(d * z, 0, 0, d * z, x * d, y * d);
            drawStaple(c);
        }
        bind() {
            const s = this.stage;
            let g = null, lastTap = 0;
            const pos = e => { const r = s.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
            this.onDown = e => {
                if (e.button > 0) return;
                s.setPointerCapture(e.pointerId);
                const [x, y] = pos(e);
                g = { x0: x, y0: y, mode: 'undecided', track: [[performance.now(), x]] };
            };
            this.onMove = e => {
                if (!g) return;
                const [x, y] = pos(e), dx = x - g.x0, dy = y - g.y0;
                g.track.push([performance.now(), x]); if (g.track.length > 8) g.track.shift();
                if (g.mode === 'undecided' && Math.hypot(dx, dy) > 6) {
                    if (this.isZoomed) { g.mode = 'pan'; g.px = x; g.py = y; }
                    else {
                        const L = this.L, relX = (g.x0 - L.left) / L.width, relY = (g.y0 - L.top) / L.height;
                        const horizontal = Math.abs(dx) >= Math.abs(dy) * 0.6, inCorner = relX >= 0.45 && relY >= 0.45;
                        const fwd = (this.canGoForward && relX >= 0.3 && dx < 0 && horizontal) || (this.canGoForward && inCorner && (dx < 0 || dy < 0));
                        const bwd = !fwd && this.canGoBack && relX <= 0.35 && dx > 0 && horizontal;
                        if ((fwd || bwd) && this.beginTurn(fwd)) { g.mode = 'turn'; g.forward = fwd; g.ox = x; g.oy = y; g.folded = this.mesh.maxTravel(0); }
                        else g.mode = 'none';
                    }
                }
                if (g.mode === 'turn') {
                    // The fold sits halfway between corner and staple, so the corner travels twice the finger's distance.
                    const mx = x - g.ox, my = y - g.oy;
                    const left = g.forward ? -2 * mx : g.folded - 2 * mx;
                    this.dragTurn(Math.max(0, left), Math.max(0, -2 * my));
                } else if (g.mode === 'pan') {
                    this.panX += x - g.px; this.panY += y - g.py; g.px = x; g.py = y; this.clampPan(); kick();
                }
            };
            this.onUp = e => {
                if (!g) return;
                const [x, y] = pos(e);
                const tr = g.track, a = tr[0], b = tr[tr.length - 1];
                const vx = performance.now() - b[0] < 80 ? (b[1] - a[1]) / (Math.max(1, b[0] - a[0]) / 1000) : 0;
                if (g.mode === 'turn') this.endTurnDrag(vx);
                else if (g.mode === 'undecided') {
                    if (this.count > 1 && this.isOnStaple(x, y)) { this.opts.onUnstaple?.(); g = null; return; }
                    const now = performance.now();
                    if (now - lastTap < 300) { this.toggleZoom(x, y); lastTap = 0; } else lastTap = now;
                }
                g = null;
            };
            this.onWheel = e => { e.preventDefault(); if (this.turnSheet >= 0) return; const [x, y] = pos(e); this.zoomAround(x, y, this.zoom.value * Math.exp(-e.deltaY * 0.0015)); if (this.zoom.value < 1.05) this.resetZoom(); kick(); };
            s.addEventListener('pointerdown', this.onDown); s.addEventListener('pointermove', this.onMove);
            s.addEventListener('pointerup', this.onUp); s.addEventListener('pointercancel', this.onUp);
            s.addEventListener('wheel', this.onWheel, { passive: false });
        }
        toggleZoom(x, y) {
            const from = this.zoom.value, to = this.isZoomed ? 1 : 2.5;
            const a = new Anim(0, 0.001);
            const hook = () => this.zoomAround(x, y, from + (to - from) * a.value);
            frameHooks.add(hook);
            a.tweenTo(1, this.opts.reduceMotion ? 1 : 240).then(() => { frameHooks.delete(hook); anims.delete(a); if (to === 1) this.resetZoom(); kick(); });
        }
        dispose() {
            frameHooks.delete(this.hook); if (this.settleHook) frameHooks.delete(this.settleHook); this.ro.disconnect();
            this.zoom.stop(); this.settleAnim.stop(); anims.delete(this.zoom); anims.delete(this.settleAnim);
            const s = this.stage;
            s.removeEventListener('pointerdown', this.onDown); s.removeEventListener('pointermove', this.onMove);
            s.removeEventListener('pointerup', this.onUp); s.removeEventListener('pointercancel', this.onUp); s.removeEventListener('wheel', this.onWheel);
            this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
            s.innerHTML = '';
        }
    }

    /** Staple.kt: 26 x 4.5 dp, rotated -45 degrees, brushed-metal gradient, shadow down-right. */
    function drawStaple(c) {
        const len = 26, th = 4.5;
        c.rotate(-Math.PI / 4);
        const rr = (x, y, w, h, r) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); c.fill(); };
        c.fillStyle = 'rgba(0,0,0,0.3)'; rr(-len / 2, -th / 2 + th * 0.9, len, th, th / 2);
        const g = c.createLinearGradient(0, -th / 2, 0, th / 2);
        g.addColorStop(0, '#f4f6f9'); g.addColorStop(0.3, '#c3c8cf'); g.addColorStop(0.65, '#858b94'); g.addColorStop(1, '#b9bec5');
        c.fillStyle = g; rr(-len / 2, -th / 2, len, th, th / 2);
        c.fillStyle = 'rgba(255,255,255,0.85)'; rr(-len * 0.32, -th * 0.36, len * 0.5, th * 0.2, th * 0.1);
    }

    // ── Public API ──

    let viewer = null;
    return {
        documents() {
            return {
                linen: linenTile('#e9e4da', false),
                cards: CARDS.map(c => ({ id: c.id, title: c.title, accent: c.accent, onAccent: c.onAccent, edge: c.edge, front: thumb(cardArt(c, 'front')), back: thumb(cardArt(c, 'back')) })),
                packets: PACKETS.map(p => ({ id: p.id, title: p.title, pages: p.pages.map((_, i) => thumb(pageArt(p, i))) })),
            };
        },
        openCard(stage, id, options, dotnet) {
            this.close();
            const card = CARDS.find(c => c.id === id);
            viewer = new CardViewer(stage, card, {
                ...options,
                readout: options.readoutId ? readoutTo(options.readoutId) : null,
                onDismiss: () => dotnet?.invokeMethodAsync('OnViewerDismissed'),
            });
        },
        openPacket(stage, id, options, dotnet) {
            this.close();
            const packet = PACKETS.find(p => p.id === id);
            viewer = new PacketViewer(stage, packet, {
                ...options,
                readout: options.readoutId ? readoutTo(options.readoutId) : null,
                onPage: i => dotnet?.invokeMethodAsync('OnPageChanged', i),
                onUnstaple: () => dotnet?.invokeMethodAsync('OnUnstaple'),
            });
        },
        flip(dir) { if (viewer instanceof CardViewer) viewer.m.flipBy(dir); },
        turn(forward) { if (viewer instanceof PacketViewer) viewer.animateTurn(forward); },
        setRules(r) { if (viewer instanceof CardViewer) viewer.setRules(r); },
        setWireframe(on) { if (viewer instanceof PacketViewer) { viewer.wire = on; kick(); } },
        /** Demonstrates a tilt and a fling flip without a finger, for the "Show me" button. */
        async showMe() {
            if (!(viewer instanceof CardViewer)) return;
            const m = viewer.m;
            m.interrupt();
            await Promise.all([m.tiltY.animateTo(-22, 0.8, 90), m.tiltX.animateTo(12, 0.8, 90)]);
            await Promise.all([m.tiltY.animateTo(24, 0.8, 70), m.tiltX.animateTo(-10, 0.8, 70)]);
            m.flingFlip(1, 900);
        },
        close() { viewer?.dispose(); viewer = null; },
        prefersReducedMotion() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; },
    };

    function readoutTo(id) {
        let last = 0;
        return values => {
            const now = performance.now();
            if (now - last < 50) return;
            last = now;
            const el = document.getElementById(id);
            if (!el) return;
            el.innerHTML = Object.entries(values).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
        };
    }
})();
