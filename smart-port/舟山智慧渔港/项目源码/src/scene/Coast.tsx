import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mulberry32 } from '../sim/util';
import { extrudePoly, toonMat } from './toon';

interface Tree {x:number; y:number; z:number; radius:number; color:string}

// Group the shoreline and hillside trees into two draw calls.
function Groves({trees}:{trees:Tree[]}) {
  const crowns = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(()=>{
    const item = new THREE.Object3D();
    const color = new THREE.Color();
    trees.forEach(({x,y,z,radius:r,color:c},i)=>{
      item.rotation.y=i*.7;
      item.position.set(x,y+r*.85,z);
      item.scale.set(r*.18,r*1.7,r*.18);
      item.updateMatrix();
      trunks.current!.setMatrixAt(i,item.matrix);
      item.position.y=y+r*1.95;
      item.scale.set(r,r*(1.1+(i%4)*.22),r);
      item.updateMatrix();
      crowns.current!.setMatrixAt(i,item.matrix);
      crowns.current!.setColorAt(i,color.set(c));
    });
    crowns.current!.instanceMatrix.needsUpdate=true;
    crowns.current!.instanceColor!.needsUpdate=true;
    trunks.current!.instanceMatrix.needsUpdate=true;
  },[trees]);
  return <>
    <instancedMesh ref={crowns} args={[undefined,undefined,trees.length]} castShadow receiveShadow>
      <icosahedronGeometry args={[1,0]}/><meshLambertMaterial flatShading />
    </instancedMesh>
    <instancedMesh ref={trunks} args={[undefined,undefined,trees.length]} material={toonMat('#795d40')} castShadow>
      <cylinderGeometry args={[.8,1,1,5]}/>
    </instancedMesh>
  </>
}

export function Coast() {
  const {trees,ridges}=useMemo(()=>{
    const rand=mulberry32(3902);
    const tones=['#40774e','#78a453','#638e49','#9eaf4c','#448867'];
    const trees:Tree[]=[];
    const add=(x:number,z:number,r:number,y=2)=>trees.push({x,y,z,radius:r,color:tones[Math.floor(rand()*tones.length)]});
    for(let x=-286;x<210;x+=5.4) {
      if(rand()>.19) add(x,-141.6,1.35+rand()*.9);
      if(rand()>.28) add(x,-163,2.3+rand()*2.1);
    }
    for(const [cx,cz,w,d,count] of [
      [-302,-113,31,48,32],[157,-100,77,40,58],[-319,-197,83,85,65],
      [-248,-277,145,68,75],[-136,-248,112,116,94],[16,-286,168,86,82],
      [206,-246,108,70,76],[-10,-190,101,33,36],
    ]) {
      for(let i=0;i<count;i++) add(cx+(rand()-.5)*w,cz+(rand()-.5)*d,2.2+rand()*3.5);
    }
    const ridges = Array.from({length:22},(_,i)=>({
      x:-328+(i%11)*58+rand()*28,z:-281-Math.floor(i/11)*82-rand()*34,
      size:40+rand()*52,height:26+rand()*48,
    }));
    return {trees,ridges};
  },[]);
  return <>
    <Groves trees={trees}/>
    {ridges.map(({x,z,size,height},i)=>
      <mesh key={i} position={[x,-8,z]} rotation-y={i*2.3} scale={[size,height,size*.86]} receiveShadow castShadow>
        <icosahedronGeometry args={[1,1]}/><meshLambertMaterial flatShading color={['#69966b','#79a175','#61916b'][i%3]}/>
      </mesh>)}
    <Beacon/>
  </>
}

// The marker is on a separate rocky islet west of the shipping lanes.
function Beacon() {
  const shore = useMemo(()=>{
    const rand=mulberry32(113);
    return extrudePoly(Array.from({length:17},(_,i)=>{
      const a=i*Math.PI*2/17, r=16+rand()*7;
      return {x:Math.cos(a)*r,z:Math.sin(a)*r*.7};
    }),-1,3.4);
  },[]);
  const rocks=useMemo(()=>Array.from({length:18},(_,i)=>{
    const a=i*Math.PI/9;
    return {x:Math.cos(a)*20,z:Math.sin(a)*14,r:2+(i*37%7)*.53};
  }),[]);
  const trees=useMemo(()=>[-11,-8,10,13,6].map((x,i)=>({x,y:2.4,z:i%2?5:-5,radius:2+i*.29,color:i%2?'#587d3d':'#799e4c'})),[]);
  return <group position={[-171,0,51]}>
    <mesh geometry={shore} material={toonMat('#98af69')} castShadow receiveShadow/>
    {rocks.map(({x,z,r},i)=>
      <mesh key={i} position={[x,.4,z]} scale={[r*1.3,r*.8,r]} rotation-y={i} castShadow receiveShadow>
        <dodecahedronGeometry args={[1,0]}/><meshLambertMaterial color={i%3?'#9d9c86':'#c5bda4'} flatShading/>
      </mesh>)}
    <Groves trees={trees}/>
    {[24,28].map(r=><mesh key={r} position-y={.12} scale={[1,.72,1]} rotation-x={-Math.PI/2}>
      <ringGeometry args={[r-.38,r,36]}/><meshBasicMaterial transparent opacity={.66} color="#fffef0"/>
    </mesh>)}
    {([
      [6,7,2,3,'#b8ae99'],[4.3,5,6,7,'#fff9e9'],[3.6,4.3,6,13,'#e3391a'],
      [3,3.6,6,19,'#fff9e9'],[4.3,3.6,1.3,22.5,'#384a3d'],[2.6,2.6,3.4,24.8,'#ffd67b'],
      [.4,4,3.6,28,'#d63a21'],[.25,.25,2,30.5,'#424539'],
    ] as const).map(([a,b,h,y,c],i)=>
      <mesh key={i} position-y={y} castShadow receiveShadow material={toonMat(c)}>
        <cylinderGeometry args={[a,b,h,12]}/>
      </mesh>)}
    {Array.from({length:6},(_,i)=><mesh key={i} position={[2.65*Math.sin(i*Math.PI/3),24.8,2.65*Math.cos(i*Math.PI/3)]}>
      <boxGeometry args={[.42,3.5,.42]}/><meshBasicMaterial color="#273f3a"/>
    </mesh>)}
    <mesh position={[0,6,4.7]} material={toonMat('#3a5146')}><boxGeometry args={[2.6,4,.8]}/></mesh>
  </group>
}

