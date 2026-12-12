const paths = {
  map: 'm3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16',
  chart: 'M3 3v18h18 M8 16v-5m5 5V5m5 11V8',
  cpu: 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  log: 'M5 3h14v18H5z M9 8h6M9 12h6M9 16h4',
  weather: 'M6 11a4.5 4.5 0 1 1 8-4M9 1v1M1 9h1m1-6 1 1m11-1-1 1M7 20a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 0 1 0 7z',
  down: 'm6 9 6 6 6-6', next: 'm9 6 6 6-6 6',
  pause:'M8 5v14m8-14v14',play:'M6 4v16l13-8z',
  settings:'M3 7h4m4 0h10M3 17h11m4 0h3M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  layers:'m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  cube:'m3 7 9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5m-9 5v10',
  pin:'M12 22S4 14 4 10a8 8 0 1 1 16 0c0 4-8 12-8 12zM9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  plus:'M5 12h14M12 5v14', minus:'M5 12h14',
  target:'M4 12a8 8 0 1 1 16 0 8 8 0 1 1-16 0M12 2v4m0 12v4M2 12h4m12 0h4M12 11v2',
  message:'M21 11a9 8 0 0 1-9 8q-2 0-3-.4L4 21l1-5a9 8 0 1 1 16-5z M8 10h8m-8 4h5',
  ship:'M4 17l-2-6 10-3 10 3-2 6M6 9V5h12v4M12 5V2m0 6v8M2 20q2 2 5 0t5 0 5 0 5 0',
  alert:'M10 4q2-3 4 0l8 14q1 2-2 2H4q-3 0-2-2zM12 9v4m0 3v.4',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  help:'M2 12a10 10 0 1 1 20 0 10 10 0 1 1-20 0M9 9a3 3 0 1 1 5 2l-2 2v1m0 3v.1',
};
export function Icon({name,size=18}:{name:keyof typeof paths;size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={paths[name]} /></svg>;
}
