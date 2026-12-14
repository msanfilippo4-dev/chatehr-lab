"use client";

import { useEffect, useRef, useState } from "react";
import type { Patient } from "@/lib/types";

/** Only two teaching admissions are modeled. The HTML bed list also works without WebGL. */
export function UnitMap({ beds, selected, select }: { beds: Patient[]; selected: string; select: (id: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const update = useRef<((index: number) => void) | undefined>(undefined);
  const ids = beds.map(p => p.id).join("|");
  const index = beds.findIndex(p => p.id === selected);
  useEffect(() => { update.current?.(index); }, [index]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !ids) return;
    const rooms = ids.split("|");
    let disposed = false;
    const cleanup: (() => void)[] = [];
    function fallback() { if (!disposed) setUnavailable(true); }
    async function start() {
      if (!canvas || !canvas.getContext("webgl2", { antialias: true, alpha: true })) return fallback();
      const [T, { RoundedBoxGeometry }] = await Promise.all([import("three"), import("three/examples/jsm/geometries/RoundedBoxGeometry.js")]);
      if (disposed) return;
      const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
      cleanup.push(() => renderer.dispose());
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      const scene = new T.Scene();
      const camera = new T.OrthographicCamera(-6, 6, 4, -4, .1, 90);
      camera.position.set(5, 9, 15);
      camera.lookAt(0, .75, 0);
      scene.add(new T.HemisphereLight(0xf1faff, 0xc6d1e4, 1.8));
      const sun = new T.DirectionalLight(0xfff2df, 2.1);
      sun.position.set(-4, 8, 6);
      scene.add(sun);
      const floors = rooms.map((id, i) => {
        const group = new T.Group();
        group.position.x = (i - (rooms.length - 1) / 2) * 4.7;
        group.userData.id = id;
        scene.add(group);
        function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, radius = 0) {
          const g = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new T.BoxGeometry(w, h, d);
          const material = new T.MeshStandardMaterial({ color, roughness: .75 });
          const mesh = new T.Mesh(g, material);
          mesh.position.set(x,y,z);
          group.add(mesh);
          cleanup.push(() => { material.dispose(); g.dispose(); });
          return mesh;
        }
        const steel = 0x7593a6, porcelain = 0xf4f9ff, blue = 0x306590;
        const floor = box(0, -.11, 0, 4.55, .2, 4.8, 0xa8c3d9, .07);
        box(0, 0, -.15, 4.4, .04, 4.24, 0xdde8e7);
        box(0, 1.37, -2.23, 4.4, 2.74, .14, 0xf6f9fc);
        box(-2.15, 1.02, -.43, .12, 2.05, 3.65, 0xbcd6df);
        box(0, 1.2, -2.11, 4.3, .26, .12, 0x3d8394);
        box(0, 2.25, -2.05, 1.8, .14, .24, porcelain, .04);
        box(1.48, 1.91, -2.14, .98, 1.04, .08, 0x86cce2);
        box(1.48, 1.91, -2.08, .05, 1.05, .04, porcelain);
        box(1.52,.42,-1.36,.97,.83,.84,0xd39f66,.06);
        box(1.52,.85,-1.36,1,.06,.88,porcelain);
        for (const y of [.32,.64]) box(1.52,y,-.92,.31,.04,.05,steel);
        // Headwall, articulated bed, mattress, linen and side rails
        box(0,.04,.12,1.68,.04,2.98,0xb5c9cd,.03);
        box(0,.32,.1,.84,.45,1.93,steel,.06);
        box(0,.6,.1,1.55,.18,2.92,blue,.07);
        box(0,.82,.1,1.51,.29,2.8,porcelain,.1);
        box(0,1.04,-.92,1.21,.19,.63,0xfffcf3,.1).rotation.x = .15;
        box(0,.97,.47,1.5,.14,1.92,0x70bdc3,.05);
        box(0,1.04,-.39,1.5,.09,.22,porcelain,.04);
        box(0,.9,1.57,1.55,.58,.1,blue,.045);
        for (const x of [-.79,.79]) {
          box(x,1,-.4,.075,.34,1.28,porcelain,.035);
          for (const z of [-.8,1]) box(x*.8,.14,z,.18,.23,.23,0x385571,.08);
        }
        box(-1.35,1.79,-1.89,1.02,.78,.22,steel,.06);
        box(-1.35,1.8,-1.77,.88,.62,.04,0x15384c);
        for (let j=0;j<3;j++) box(-1.49,1.97-j*.16,-1.74,.49-j*.08,.04,.02,0x61d3c3);
        box(-1.33,1,.21,.05,1.99,.05,steel);
        box(-1.33,.08,.21,.54,.1,.47,steel,.04);
        box(-1.33,2,.21,.53,.04,.05,steel);
        box(-1.54,1.74,.21,.22,.42,.12,0x8dcae5,.05);
        return floor;
      });
      function paint() {
        const width = canvas!.clientWidth, height = canvas!.clientHeight;
        if (!width || !height || disposed) return;
        const h = Math.max(3.62, (rooms.length * 2.45 + 1) * height / width);
        camera.top = h; camera.bottom = -h;
        camera.right = h * width / height; camera.left = -camera.right;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
        renderer.render(scene, camera);
      }
      update.current = n => {
        floors.forEach((floor, i) => {
          const active = i === n;
          floor.material.color.setHex(active ? 0x0073cc : 0x9eb5c4);
          floor.parent!.position.y = active ? .18 : 0;
          floor.scale.y = active ? 1.15 : 1;
        });
        paint();
      };
      const pick = (e: MouseEvent) => {
        const r = canvas.getBoundingClientRect();
        const ray = new T.Raycaster();
        ray.setFromCamera(new T.Vector2((e.clientX-r.left)*2/r.width-1, 1-(e.clientY-r.top)*2/r.height),camera);
        const hit = ray.intersectObjects(scene.children,true)[0]?.object.parent?.userData.id;
        if (hit) select(hit);
      };
      const observer = new ResizeObserver(paint);
      observer.observe(canvas);
      canvas.addEventListener("click",pick);
      canvas.addEventListener("webglcontextlost",fallback);
      cleanup.push(() => { observer.disconnect(); canvas.removeEventListener("click",pick); canvas.removeEventListener("webglcontextlost",fallback); });
      update.current(Number(canvas.dataset.selected));
    }
    start().catch(fallback);
    return () => { disposed = true; update.current = undefined; cleanup.reverse().forEach(fn => fn()); };
  }, [ids, select]);

  if (!beds.length) return null;
  return <div className="unit-map">
    {!unavailable && <canvas ref={ref} aria-hidden="true" data-selected={index} />}
    <small>{unavailable ? "Room list" : "Teaching schematic · Select a room · Not to scale"} · Confirm identity by name and DOB at the bedside.</small>
  </div>;
}
