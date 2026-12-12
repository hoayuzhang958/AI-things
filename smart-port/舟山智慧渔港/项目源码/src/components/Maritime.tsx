// Small, two-tone illustrations for the four port operations.
export function Pictogram({name}:{name:'cube'|'ship'|'pulse'|'alert'}) {
  return <svg viewBox="0 0 64 56" fill="none" stroke="#223f3b" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
    {name==='cube' && <>
      <path fill="#e89a44" d="m6 22 37-10 14 6v24L20 52 6 45Z"/>
      <path fill="#f7c976" d="m6 22 37-10 14 6-37 10Z"/>
      <path fill="#d75c35" d="m6 22 14 6v24L6 45Z"/>
      <path d="M11 27v16m4-14v16m10-14v16m6-18v16m5-17v16m6-18v16m5-17v16m5-18v16"/>
    </>}
    {name==='ship' && <>
      <path d="M17 30V16h15v14M14 16h21M21 16V8h5v8" fill="#fff8e5"/>
      <path d="M35 27V16h10v9m1-2V13h9v9" fill="#e9683f"/>
      <path d="M21 20h2m4 0h2M8 30h24l5-5 23-5-11 21H13Z" fill="#4f9991"/>
      <path d="M7 30h25l5-5 23-5M13 36h36M46 29h1"/>
      <path d="M4 42q6 5 12 0t12 0 12 0 12 0 9 0M10 49q6 5 12 0t12 0 12 0 9 0" stroke="#29736e" strokeWidth="2.2" fill="#faf9f4"/>
    </>}
    {name==='pulse' && <>
      <path d="m9 47 10-22m1 0 11 22M8 40h21M20 5l35 15M20 5l-14 15"/>
      <path fill="#dd6947" d="M16 48V6h8v42zm-11-29h54v6H5z"/>
      <path d="M46 25v11m6-11v11M6 48h28M10 28h6" />
      <path d="M38 36h22v12H38z" fill="#f7c350"/><path d="M43 39v6m6-6v6m6-6v6"/>
    </>}
    {name==='alert' && <>
      <path d="m32 5 1 5m14 3 4-5M13 8l4 5M7 23l5 2m40-1 5-2"/>
      <path fill="#f37950" d="M16 42l3-17a13 13 0 0 1 26 0l3 17Z"/>
      <path stroke="#fff8ed" strokeWidth="3" d="M25 33q0-10 5-12"/>
      <path fill="#f7c472" d="M11 42h42v7H11z"/>
    </>}
  </svg>
}

export function Lighthouse() {
  return <svg viewBox="0 0 48 52" width="44" height="48" fill="none" aria-hidden>
    <path d="M23 2h2v6h-2zM13 14l11-9 11 9zM17 21h14l4 23H13z" fill="#d74729"/>
    <path fill="#fffaf1" d="m16 29 16-5 1 6-18 6z"/>
    <path d="M18 14v7m12-7v7m-16 0h20" stroke="#263e37" strokeWidth="3"/>
    <path d="M24 15v5" stroke="#e6a73c" strokeWidth="5"/>
    <path d="M3 40q6 4 11 1t10 0 10 0 11 0M5 47q5 3 10 0t10 0 10 0 8 0" stroke="#176b61" strokeWidth="3.6" strokeLinecap="round"/>
  </svg>
}

export function Compass({onClick}:{onClick:()=>void}) {
  return <button className="compass" onClick={onClick} aria-label="切换至正北俯视" title="正北俯视">
    <svg viewBox="-32 -32 64 64" aria-hidden>
      <circle r="30" fill="#fffdf6" stroke="#455b52" strokeWidth=".8"/>
      {Array.from({length:32},(_,i)=><path key={i} d={i%4?'M0 -27v2':'M0 -27v5'} transform={'rotate('+i*11.25+')'} stroke="#40594d"/>)}
      <path fill="#dd4929" d="M0 -21 6 5 0 1-6 5z"/><path fill="#253d36" d="M0 21 6 5 0 1-6 5z"/>
      <circle r="2" fill="white" stroke="#253d36"/>
    </svg><span>N</span>
  </button>
}
