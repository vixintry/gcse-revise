'use client';
import {useEffect,useRef,useState} from 'react';
import type {countCards} from '@/lib/stats';

type StageCounts=ReturnType<typeof countCards>;
export function LibraryOverview({counts}:{counts:StageCounts}){
  const stages=[
    {id:'new',label:'New',value:counts.new},
    {id:'learning',label:'Learning',value:counts.learning},
    {id:'young',label:'Young',value:counts.young},
    {id:'mature',label:'Mature',value:counts.mature},
  ];
  return <section className="hero-library" aria-label="Library overview">
    <div className="row between hero-library-header"><h2>Library overview</h2><span className="hero-library-total num"><b>{counts.total.toLocaleString('en-GB')}</b> cards</span></div>
    <div className="stage-distribution" aria-hidden="true">{stages.filter(stage=>stage.value>0).map(stage=><i key={stage.id} className={'stage-'+stage.id} style={{flexGrow:stage.value}}/>)}</div>
    <dl className="stage-legend num">{stages.map(stage=><div key={stage.id}><dt><i className={'stage-'+stage.id} aria-hidden="true"/>{stage.label}</dt><dd>{stage.value.toLocaleString('en-GB')}</dd></div>)}</dl>
  </section>;
}

export type StudyPoint={key:string;label:string;tick:string;value:number|null;detail:string};
export function StudyChart({label,points,max,defaultIndex}:{label:string;points:StudyPoint[];max:number;defaultIndex:number}){
  const [selectedKey,setSelectedKey]=useState<string|null>(null);
  const plot=useRef<HTMLDivElement>(null);
  const preferred=points.findIndex(point=>point.key===selectedKey);
  const selected=preferred>=0?preferred:Math.max(0,Math.min(points.length-1,defaultIndex));
  const point=points[selected];
  // Keep the selected day in view on narrow screens without scrolling the page.
  useEffect(()=>{
    const container=plot.current;
    const active=container?.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
    if(!container||!active)return;
    const outer=container.getBoundingClientRect(),inner=active.getBoundingClientRect();
    if(inner.right>outer.right)container.scrollLeft+=inner.right-outer.right+4;
    else if(inner.left<outer.left)container.scrollLeft-=outer.left-inner.left+4;
  },[selected,points.length]);
  if(!point)return null;
  return <div className="study-chart">
    <div ref={plot} className="chart-plot" role="group" aria-label={label}>
      {points.map((p,i)=><button type="button" key={p.key} className={'chart-point'+(i===selected?' selected':'')} aria-label={p.label+': '+p.detail} aria-pressed={i===selected} tabIndex={i===selected?0:-1}
        title={p.label+': '+p.detail}
        onClick={()=>setSelectedKey(p.key)} onFocus={()=>setSelectedKey(p.key)}
        onKeyDown={e=>{
          const next=e.key==='ArrowRight'?Math.min(points.length-1,i+1):e.key==='ArrowLeft'?Math.max(0,i-1):e.key==='Home'?0:e.key==='End'?points.length-1:null;
          if(next===null)return;
          e.preventDefault();
          setSelectedKey(points[next].key);
          e.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
        }}>
        <span className="chart-column" aria-hidden="true"><i className={p.value===null?'no-value':''} style={{height:p.value===null?'0%':Math.max(0,Math.min(100,100*p.value/Math.max(1,max)))+'%'}}/></span>
        <span className="chart-tick" aria-hidden="true">{p.tick||'\u00a0'}</span>
      </button>)}
    </div>
    <p className="chart-selection" role="status"><b>{point.label}</b><span>{point.detail}</span></p>
  </div>;
}

export function StudyProgress({done,skipped,total,label='Session progress'}:{done:number;skipped:number;total:number;label?:string}){
  const denominator=Math.max(1,total);
  const completed=Math.min(denominator,Math.max(0,done));
  const passedOver=Math.min(denominator-completed,Math.max(0,skipped));
  return <div className="study-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100*(completed+passedOver)/denominator)} aria-valuetext={done+' completed, '+skipped+' skipped of '+total+' cards'}>
    <i className="study-progress-done" style={{width:100*completed/denominator+'%'}}/><i className="study-progress-skipped" style={{width:100*passedOver/denominator+'%'}}/>
  </div>;
}
