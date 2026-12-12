import { Coast } from './Coast';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { TERMINALS, ANCHORAGE, ANCHORAGE_SLOTS, CHANNEL_PATHS, COAST, HILLS, ISLANDS, QUAY_Z } from '../sim/layout';
import { mulberry32 } from '../sim/util';
import { useUI } from '../store';
import { buildParts, toonVC, OUTLINE_COLOR, ToonMesh, extrudePoly, toonMat } from './toon';
import type { Pt } from '../types';

const BG = '#a8d6cd';

export function World() {
  const channel = useUI(s=>s.layers.channel);
  return (
    <>
      <color attach="background" args={[BG]} />
      <Ocean />
      <Land />
      <Islands />
      {channel && <><Channel /><Anchorage /></>}
      <Labels />
    </>
  );
}

function Ocean() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: `varying vec2 vPos; void main(){ vPos = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          uniform float uTime; varying vec2 vPos;
          void main(){
            vec2 w = vec2(vPos.x, -vPos.y);
            // Survey-map shallows and short, broken wind ripples in world coordinates.
            float x = w.x, z = w.y;
            float coast = z+60.+sin(x*.025)*4.+sin(x*.08)*2.;
            float d = length(vec2((x+75.)*.28, coast));
            vec3 col=mix(vec3(.60,.84,.79),vec3(.23,.619,.658),smoothstep(10.,200.,d));
            float field = sin(x*.044+cos(z*.067))*sin(z*.06+sin(x*.04));
            col += .016*field + .012*sin(z*.26+x*.04);
            float t=uTime*.6;
            float wave=sin(z*1.93+sin(x*.13+t)*1.5+t+field*2.);
            float glint=smoothstep(.88,1.,wave)*smoothstep(.71,.94,sin(x*.29+sin(z*2.62)+t)*cos(z*.71));
            col+=glint*vec3(.23,.17,.18);
            float island=length((w-vec2(-171.,51.))*vec2(1.,1.35));
            col=mix(col,vec3(.65,.87,.78),.76*(1.-smoothstep(18.,45.,island+field*3.))); 
            float sand=abs(coast+field*2.);
            col+=vec3(.075,.06,.055)*(1.-smoothstep(0.,.95,abs(sand-21.)));
            col+=vec3(.045,.036,.035)*(1.-smoothstep(0.,.85,abs(sand-26.)));
            col=mix(col,vec3(.74,.88,.84),smoothstep(210.,500.,d));
            gl_FragColor=vec4(col,1.);
          }`,
      }),
    [],
  );
  useFrame((_, dt) => {
    if (!useUI.getState().paused) mat.uniforms.uTime.value += dt;
  });
  const onDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useUI.getState().focusPoint(e.point.x, e.point.z);
  };
  return (
    <><mesh rotation-x={-Math.PI / 2} position-y={0} onDoubleClick={onDoubleClick}>
      <planeGeometry args={[3200, 3200]} />
      <primitive object={mat} attach="material" />
    </mesh>
    <mesh receiveShadow rotation-x={-Math.PI/2} position-y={0.04}>
      <planeGeometry args={[1200,1200]}/>
      <shadowMaterial opacity={.21} transparent depthWrite={false}/>
    </mesh></>
  );
}

function Land() {
  const geo = useMemo(() => {
    const poly: Pt[] = [
      { x:-372,z:-146 },{ x:-354,z:-177 },{ x:-398,z:-235 },
      { x:-417,z:-337 },{ x:-392,z:-398 },{ x:-230,z:-462 },
      { x:-108,z:-425 },{ x:58,z:-479 },{ x:203,z:-424 },
      { x:349,z:-442 },{ x:405,z:-352 },{ x:370,z:-234 },{ x:389,z:-168 },
      ...[...COAST].reverse(),
    ];
    return extrudePoly(poly, -1.5, 3.5);
  }, []);
  const hills = useMemo(
    () =>
      HILLS.map(([x, z, r, h]) => {
        const g = new THREE.IcosahedronGeometry(1, 1);
        g.scale(r, h*1.24, r*.96);
        g.computeVertexNormals();
        g.translate(0, -h*.34, 0);
        return { g, x, z: Math.min(z, -165-r), r: (h % 5) * 0.02 };
      }),
    [],
  );
  const onDoubleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useUI.getState().focusPoint(e.point.x, e.point.z);
  };
  return (
    <group>
      <ToonMesh geometry={geo} color="#a8c38f" outline={0.5} events={{ onDoubleClick }} />
      <HarborRoad />
      <Coast />
      {hills.map((h, i) => (
        <mesh castShadow receiveShadow key={i} geometry={h.g} position={[h.x,2,h.z]} rotation={[0,i*.7,0]}>
          <meshLambertMaterial color={i%2 ? '#7da36c':'#95b776'} flatShading />
        </mesh>
      ))}
      {/* 岸线描边 */}
      <mesh position={[-85, 2.36, QUAY_Z - 0.4]}>
        <boxGeometry args={[394, 0.12, 0.5]} />
        <meshBasicMaterial color="#fdf7df" transparent opacity={0.55} />
      </mesh>
    </group>
  );
}

// 背景建筑和道路合并绘制，保留装卸区与通道的净空。
function HarborRoad() {
  const geo = useMemo(()=>{
    const parts: Parameters<typeof buildParts>[0] = [];
    const rng = mulberry32(84);
    parts.push({s:[515,.14,7],p:[-30,2.1,-136],c:'#8d9489'});
    for (let x=-281;x<220;x+=8) {
      parts.push({s:[3,.1,.3],p:[x,2.25,-136],c:'#fffadd'});
    }
    for (let x=-279;x<183;x+=22) {
      const h=4+rng()*9;
      const z=-151-rng()*3;
      parts.push({s:[17,h,13],p:[x,2+h/2,z],c:'#eee4ca'},
        {s:[17.5,.6,13.5],p:[x,2+h,z],c:rng()<.32?'#c56748':'#90a49e'},
        {s:[4,1.6,5],p:[x+4,3+h,z],c:'#dddecc'});
      for(let y=4;y<h+1;y+=3) {
        for (let i=-6;i<7;i+=3) {
          parts.push({s:[2,.75,.15],p:[x+i,y,z+6.5],c:rng()<.25?'#f4c882':'#51797c'});
        }
      }
    }
    for(let x=-258;x<179;x+=39+rng()*26) {
      const z=rng()>.5?-137.6:-134.4;
      parts.push({s:[5,2,1.98],p:[x,3.2,z],c:rng()>.5?'#ded6b7':'#397266'},
        {s:[1.7,1.8,1.9],p:[x+(z<-136?3.44:-3.44),3.1,z],c:'#dd5b28'});
    }
    return buildParts(parts);
  },[]);
  return <mesh castShadow receiveShadow geometry={geo} material={toonVC()}/>;
}

function Islands() {
  const islands = useMemo(
    () =>
      ISLANDS.map(([cx, cz, r, h, seed]) => {
        const rng = mulberry32(seed * 977);
        const pts: Pt[] = [];
        const n = 11;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const rr = r * (0.72 + rng() * 0.5);
          pts.push({ x: cx + Math.cos(a) * rr, z: cz + Math.sin(a) * rr * 0.82 });
        }
        const base = extrudePoly(pts, -1.2, 2.8);
        const hill = new THREE.ConeGeometry(r * 0.48, h, 6, 1);
        hill.translate(0, h / 2, 0);
        return { base, hill, cx, cz, h };
      }),
    [],
  );
  return (
    <group>
      {islands.map((it, i) => (
        <group key={i}>
          <ToonMesh geometry={it.base} color="#b6c88c" outline={0.45} />
          <ToonMesh geometry={it.hill} color={i % 2 ? '#719866' : '#82ae74'} position={[it.cx - it.h * 0.4, 1.6, it.cz]} rotation={[0, i, 0]} outline={0.4} />
        </group>
      ))}
    </group>
  );
}

function Channel() {
  const lines = useMemo(
    () =>
      CHANNEL_PATHS.map((path) => {
        const g = new THREE.BufferGeometry().setFromPoints(path.map((p) => new THREE.Vector3(p.x, 0.2, p.z)));
        const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: '#256f69', dashSize: 5, gapSize: 3, transparent: true, opacity: 0.67 }));
        l.computeLineDistances();
        return l;
      }),
    [],
  );
  const chevGeo = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(1.6, 0);
    s.lineTo(-0.9, 1.3);
    s.lineTo(-0.2, 0);
    s.lineTo(-0.9, -1.3);
    s.closePath();
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  const paths = useMemo(() => {
    return CHANNEL_PATHS.map((path) => {
      const segs: { a: Pt; b: Pt; len: number; acc: number }[] = [];
      let acc = 0;
      for (let i = 0; i < path.length - 1; i++) {
        const a = path[i];
        const b = path[i + 1];
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        segs.push({ a, b, len, acc });
        acc += len;
      }
      return { segs, total: acc, count: Math.max(3, Math.floor(acc / 22)) };
    });
  }, []);
  const total = paths.reduce((a, p) => a + p.count, 0);
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const time = useRef(0);

  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    if (!useUI.getState().paused) time.current += dt;
    let idx = 0;
    for (const p of paths) {
      for (let i = 0; i < p.count; i++) {
        const s = (i * (p.total / p.count) + time.current * 7) % p.total;
        let seg = p.segs[0];
        for (const sg of p.segs) {
          if (s >= sg.acc) seg = sg;
        }
        const t = (s - seg.acc) / seg.len;
        dummy.position.set(seg.a.x + (seg.b.x - seg.a.x) * t, 0.25, seg.a.z + (seg.b.z - seg.a.z) * t);
        dummy.rotation.set(0, Math.atan2(-(seg.b.z - seg.a.z), seg.b.x - seg.a.x), 0);
        dummy.scale.setScalar(1.42);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  const buoys = useMemo(() => {
    const arr: { x: number; z: number; c: string }[] = [];
    for (let z = 70; z <= 285; z += 43) {
      arr.push({ x: -17, z, c: '#d13216' });
      arr.push({ x: 17, z, c: '#018361' });
    }
    return arr;
  }, []);
  const buoyGeo = useMemo(() => new THREE.CylinderGeometry(0.7, 1.1, 3.2, 6), []);

  return (
    <group>
      {lines.map((l, i) => (
        <primitive key={i} object={l} />
      ))}
      <instancedMesh ref={ref} args={[chevGeo, undefined, total]}>
        <meshBasicMaterial color="#1d7367" transparent opacity={.86} side={THREE.DoubleSide} />
      </instancedMesh>
      {buoys.map((b, i) => (
        <mesh key={i} geometry={buoyGeo} material={toonMat(b.c)} position={[b.x, 1.2, b.z]} />
      ))}
    </group>
  );
}

function Anchorage() {
  const line = useMemo(() => {
    const { x0, x1, z0, z1 } = ANCHORAGE;
    const g = new THREE.BufferGeometry().setFromPoints(
      [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
        [x0, z0],
      ].map(([x, z]) => new THREE.Vector3(x, 0.2, z)),
    );
    const l = new THREE.Line(g, new THREE.LineDashedMaterial({ color: '#276e67', dashSize: 3, gapSize: 3, transparent: true, opacity: 0.55 }));
    l.computeLineDistances();
    return l;
  }, []);
  const ringGeo = useMemo(() => {
    const g = new THREE.RingGeometry(8.5, 9.2, 28);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);
  return (
    <group>
      <primitive object={line} />
      {ANCHORAGE_SLOTS.map((s, i) => (
        <mesh key={i} geometry={ringGeo} position={[s.x, 0.18, s.z]}>
          <meshBasicMaterial color="#276e67" transparent opacity={0.22} />
        </mesh>
      ))}
    </group>
  );
}

const mapLabels = [
  ...TERMINALS.map(t=>({
    id:t.id, name:t.name.slice(2), short:t.name.slice(2).replace(/(渔港)?码头$/, ''),
    position:[t.center.x,30,-108] as [number,number,number],
  })),
  {id:'anchor',name:'船舶锚地',short:'锚地',position:[210,15,80] as [number,number,number]},
];

function Labels() {
  const layers = useUI(s=>s.layers);
  const pins = useRef(new Map<string, HTMLButtonElement>());
  const point = useMemo(()=>new THREE.Vector3(),[]);
  useFrame(({camera,size})=>{
    const compact = size.width < 650;
    const placed: {x:number;y:number;half:number}[] = [];
    for(const label of mapLabels) {
      const pin = pins.current.get(label.id);
      if(!pin) continue;
      point.set(...label.position).project(camera);
      const px=(point.x+1)*size.width/2;
      const y=(1-point.y)*size.height/2-32;
      const half=label.id==='anchor' ? (compact ? 25:44) : (compact ? 41:74);
      const x=THREE.MathUtils.clamp(px,half+5,size.width-half-5);
      const visible = point.z<1 && px>8 && px<size.width-8 && y>24 && y<size.height-62
        && !(y<100 && (x<230 || x>size.width-280))
        && !placed.some(p=>Math.abs(p.x-x)<p.half+half+4 && Math.abs(p.y-y)<47);
      if (pin.hidden === visible) pin.hidden = !visible;
      if(!visible) continue;
      placed.push({x,y,half});
      const shift=Math.round(x-px)+'px';
      if(pin.style.getPropertyValue('--shift')!==shift) pin.style.setProperty('--shift',shift);
      pin.classList.toggle('compact',compact);
    }
  });
  return <>
    {mapLabels.map(label=>{
      const anchor=label.id==='anchor';
      if (!(anchor ? layers.channel : layers.terminals)) return null;
      return <Html key={label.id} position={label.position} center zIndexRange={[15,1]}>
        <button ref={el=>{if(el) pins.current.set(label.id,el); else pins.current.delete(label.id)}}
          aria-label={(anchor ? '' : label.id+' ')+label.name}
          className={'terminal-pin '+label.id}
          onClick={()=>anchor ? useUI.getState().preset('anchor') : useUI.getState().focusEntity('terminal',label.id)}>
          {!anchor && <b>{label.id}</b>}
          <span>{label.name}</span><span>{label.short}</span>
        </button>
      </Html>;
    })}
  </>;
}

export { OUTLINE_COLOR };
