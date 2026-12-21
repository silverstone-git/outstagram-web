import { useEffect, useRef } from 'react';
import type * as T3 from 'three';

/** The landing hero's 3D scene: a glowing "knowledge core" (wireframe icosahedron + inner glow) with electron
 *  orbits, a drifting star field and floating maths/science glyphs, with mouse/touch parallax.
 *  three.js is loaded lazily (its own chunk), the loop pauses off-screen or in a hidden tab, colours follow the
 *  theme (--primary / --accent), and prefers-reduced-motion gets a single still frame. */
export function HeroScene({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let dispose = () => {};
    let cancelled = false;
    // WebGL missing (old phones, some privacy browsers): keep the CSS glow behind it.
    const probe = document.createElement('canvas');
    if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return;

    import('three').then((THREE) => {
      if (cancelled) return;
      const css = getComputedStyle(document.documentElement);
      const col = (name: string, fallback: string) => new THREE.Color((css.getPropertyValue(name) || fallback).trim() || fallback);
      const dark = document.documentElement.classList.contains('dark');
      const primary = col('--primary', '#00ff88');
      const accent = col('--accent', '#ff6b9d');
      const blue = new THREE.Color(dark ? '#7aa2ff' : '#2563eb');
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setClearColor(0x000000, 0);
      el.appendChild(renderer.domElement);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.setAttribute('aria-hidden', 'true');

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
      camera.position.set(0, 0, 16);
      const world = new THREE.Group();
      scene.add(world);
      const blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;

      // Soft round sprite for points and glows.
      const dot = (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d')!;
        const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grd.addColorStop(0, 'rgba(255,255,255,1)');
        grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(c);
      })();

      // --- the core ---------------------------------------------------------------------------------------
      const core = new THREE.Group();
      core.position.set(3.6, 0.2, 0);
      world.add(core);
      const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 1),
        new THREE.MeshBasicMaterial({ color: primary, wireframe: true, transparent: true, opacity: dark ? 0.55 : 0.45 }));
      core.add(ico);
      const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 0),
        new THREE.MeshBasicMaterial({ color: accent, wireframe: true, transparent: true, opacity: 0.6 }));
      core.add(inner);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: primary, transparent: true,
        opacity: dark ? 0.55 : 0.3, depthWrite: false, blending }));
      glow.scale.setScalar(6);
      core.add(glow);
      // vertices of the outer shell as bright nodes
      const nodePos = (ico.geometry.getAttribute('position') as T3.BufferAttribute).clone();
      const nodes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', nodePos),
        new THREE.PointsMaterial({ size: 0.22, map: dot, color: primary, transparent: true, depthWrite: false, blending }));
      core.add(nodes);

      // --- electron orbits ----------------------------------------------------------------------------------
      const orbits: { pivot: T3.Group; e: T3.Sprite; r: number; speed: number; phase: number }[] = [];
      const orbitColors = [primary, accent, blue];
      [[2.9, 0.35, 0.2], [3.4, -0.9, 0.6], [3.9, 1.2, -0.4]].forEach(([r, tx, tz], i) => {
        const pivot = new THREE.Group();
        pivot.rotation.set(tx, 0, tz);
        core.add(pivot);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 160),
          new THREE.MeshBasicMaterial({ color: orbitColors[i], transparent: true, opacity: 0.35 }));
        ring.rotation.x = Math.PI / 2;
        pivot.add(ring);
        const e = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: orbitColors[i], transparent: true,
          depthWrite: false, blending }));
        e.scale.setScalar(0.55);
        pivot.add(e);
        orbits.push({ pivot, e, r, speed: 0.55 + i * 0.22, phase: i * 2.1 });
      });

      // --- star field ------------------------------------------------------------------------------------------
      const N = window.innerWidth < 640 ? 700 : 1500;
      const pos = new Float32Array(N * 3);
      const colors = new Float32Array(N * 3);
      const palette = [primary, accent, blue, new THREE.Color(dark ? '#ffffff' : '#12142b')];
      for (let i = 0; i < N; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 60;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 34;
        pos[i * 3 + 2] = -Math.random() * 40 + 4;
        const c = palette[Math.random() < 0.55 ? 3 : Math.floor(Math.random() * 3)];
        colors.set([c.r, c.g, c.b], i * 3);
      }
      const starGeo = new THREE.BufferGeometry();
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 0.12, map: dot, vertexColors: true,
        transparent: true, opacity: dark ? 0.9 : 0.5, depthWrite: false, blending }));
      scene.add(stars);

      // --- floating glyphs ---------------------------------------------------------------------------------------
      const glyphs = ['∫', 'Σ', 'π', 'ψ', '∇', 'λ', 'E=mc²', 'Δ', '√x', 'ħ', 'F=ma', '∞', 'θ', 'H₂O', 'dy/dx', 'Ω'];
      const glyphSprites: { s: T3.Sprite; base: T3.Vector3; phase: number }[] = [];
      glyphs.forEach((g, i) => {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 128;
        const x = c.getContext('2d')!;
        x.font = '600 72px "Inter", system-ui, sans-serif';
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = '#ffffff';
        x.fillText(g, 128, 68);
        const tex = new THREE.CanvasTexture(c);
        const m = new THREE.SpriteMaterial({ map: tex, color: palette[i % 3], transparent: true,
          opacity: dark ? 0.75 : 0.6, depthWrite: false });
        const s = new THREE.Sprite(m);
        const scale = g.length > 2 ? 1.5 : 1.1;
        s.scale.set(scale * 2, scale, 1);
        // a halo around the core (they follow it), never across the headline on the left
        const a = (i / glyphs.length) * Math.PI * 2;
        const base = new THREE.Vector3(Math.cos(a) * (Math.cos(a) < 0 ? 0.7 : 1) * (4.6 + (i % 3) * 0.9), Math.sin(a) * (3.6 + (i % 2) * 0.6),
          -1.5 - (i % 4) * 1.4);
        s.position.copy(base);
        core.add(s);
        glyphSprites.push({ s, base, phase: i * 0.9 });
      });

      // --- size, input, loop ----------------------------------------------------------------------------------
      const resize = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // narrow screens: centre the core behind the headline, a bit further away
        // phones: a smaller core in the empty space above the headline (text never sits on it)
        const narrow = w < 768;
        const tall = h / w > 1.4;
        core.position.set(narrow ? 0 : 4.6, narrow ? (tall ? 7.2 : 4.2) : 0.2, narrow ? -4 : 0);
        core.scale.setScalar(narrow ? 0.62 : 1);
        camera.position.z = narrow ? 19 : 16;
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(el);

      const target = { x: 0, y: 0 };
      const onMove = (cx: number, cy: number) => {
        target.x = (cx / window.innerWidth) * 2 - 1;
        target.y = (cy / window.innerHeight) * 2 - 1;
      };
      const mouse = (e: PointerEvent) => onMove(e.clientX, e.clientY);
      window.addEventListener('pointermove', mouse, { passive: true });

      let visible = true;
      const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); });
      io.observe(el);
      const onVis = () => { if (!document.hidden) kick(); };
      document.addEventListener('visibilitychange', onVis);

      const clock = new THREE.Clock();
      let raf = 0;
      const frame = () => {
        raf = 0;
        const t = clock.getElapsedTime();
        ico.rotation.set(t * 0.12, t * 0.18, 0);
        inner.rotation.set(-t * 0.2, -t * 0.1, t * 0.05);
        const pulse = 1 + Math.sin(t * 1.6) * 0.04;
        ico.scale.setScalar(pulse);
        nodes.scale.setScalar(pulse);
        nodes.rotation.copy(ico.rotation);
        glow.material.opacity = (dark ? 0.45 : 0.25) + Math.sin(t * 1.6) * 0.08;
        for (const o of orbits) {
          const a = t * o.speed + o.phase;
          o.e.position.set(Math.cos(a) * o.r, 0, Math.sin(a) * o.r);
          o.pivot.rotation.y = t * 0.08;
        }
        for (const g of glyphSprites) {
          g.s.position.set(g.base.x + Math.sin(t * 0.3 + g.phase) * 0.4, g.base.y + Math.sin(t * 0.5 + g.phase) * 0.5, g.base.z);
        }
        stars.rotation.y = t * 0.008;
        stars.position.y = Math.sin(t * 0.1) * 0.3;
        world.rotation.y += (target.x * 0.25 - world.rotation.y) * 0.04;
        world.rotation.x += (target.y * 0.12 - world.rotation.x) * 0.04;
        camera.position.x += (target.x * 0.8 - camera.position.x) * 0.03;
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
        if (!reduced && visible && !document.hidden) raf = requestAnimationFrame(frame);
      };
      const kick = () => { if (!raf && !reduced) raf = requestAnimationFrame(frame); };
      frame();
      requestAnimationFrame(() => el.classList.add('opacity-100'));

      dispose = () => {
        cancelAnimationFrame(raf);
        ro.disconnect(); io.disconnect();
        window.removeEventListener('pointermove', mouse);
        document.removeEventListener('visibilitychange', onVis);
        scene.traverse((o) => {
          const m = o as T3.Mesh;
          m.geometry?.dispose();
          const mat = m.material as T3.Material | T3.Material[] | undefined;
          (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => {
            (x as T3.SpriteMaterial).map?.dispose();
            x.dispose();
          });
        });
        dot.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    }).catch(() => {});

    return () => { cancelled = true; dispose(); };
  }, []);

  return <div ref={host} aria-hidden className={`transition-opacity duration-1000 opacity-0 ${className ?? ''}`} />;
}
