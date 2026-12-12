import type { AIAction, DeviceType, TerminalId } from '../types';

export type PreviousAnswer = { intent?: string; actions?: AIAction[] };

const identifiers: Record<string, number> = { ZSP:5, ZS:4, QC:2, RTG:2, AGV:2, CV:2, SL:2, CS:2, FLT:4 };
const deviceAliases: Record<string,string> = {
  岸桥:'QC', 场桥:'RTG', 运输车:'AGV', 卸船机:'SL', 输送线:'CV', 冷库机组:'CS',
};

export function normalize(q:string) {
  return q.normalize('NFKC').toUpperCase()
    .replace(/[\s，。？！、,.?!]+/g,'')
    .replace(/幫/g,'帮').replace(/麻烦你?|帮我|帮忙|请问|能不能|可不可以|想知道|看一下|查一下/g,'')
    .replace(/今儿个?|今个儿|今早到现在/g,'今天')
    .replace(/吞吐[亮两]|吞图量|吞土量/g,'吞吐量')
    .replace(/金[抢鎗]鱼|吞拿鱼|鮪魚|鲔鱼/g,'金枪鱼')
    .replace(/虾子|大虾/g,'虾仁')
    .replace(/码投|马头|碼頭/g,'码头')
    .replace(/设配|設施|設備/g,'设备')
    .replace(/故张|故帐|故障了/g,'故障')
    .replace(/效力|效吕|效律/g,'效率')
    .replace(/总共|一共/g,'')
    .replace(/集装厢|货柜|箱子/g,'集装箱')
    .replace(/码头([一二三123])号?/g,'$1号码头')
    .replace(/(?:第)?([一二三123])(?:号|#)?(?:码头|泊区)|T([123])(?!\d)/g,(_,n,t)=>{
      const i = '一二三'.indexOf(n);
      return (t || (i<0?n:i+1))+'号码头';
    })
    .replace(/(?:CARGO|箱号)[-_—－:]?(\d+)/g,'ZSP-$1')
    .replace(/(岸桥|场桥|运输车|卸船机|输送线|冷库机组)(\d+)号?|(\d+)号(岸桥|场桥|运输车|卸船机|输送线|冷库机组)/g,
      (_,name,n,num,type)=>deviceAliases[name || type]+'-'+(n || num))
    .replace(/(ZSP|ZS|QC|RTG|AGV|CV|SL|CS|FLT)[-_—–:]?(\d+)/g,
      (_,prefix,n)=>prefix+'-'+n.padStart(identifiers[prefix],'0'));
}

export function terminalScope(text:string): TerminalId | undefined {
  if (/1号码头|集装箱码头/.test(text)) return 'T1';
  if (/2号码头|散货码头/.test(text)) return 'T2';
  if (/3号码头|冷链(?:渔港)?码头|渔港码头/.test(text)) return 'T3';
}

export function deviceScope(text:string): DeviceType | undefined {
  if (/岸桥|岸吊|QC/.test(text)) return '岸桥起重机';
  if (/场桥|龙门吊|RTG/.test(text)) return '场桥起重机';
  if (/AGV|运输车|小车|无人车/.test(text)) return 'AGV自动运输车';
  if (/输送|传送带/.test(text)) return '港口输送设备';
  if (/卸船机|船舶装卸设备/.test(text)) return '船舶装卸设备';
  if (/冷库|冷链仓储/.test(text)) return '冷链仓储设备';
}

export function followUp(text:string, previous?:PreviousAnswer) {
  if (!previous || /(?:ZSP|ZS|QC|RTG|AGV|CV|CS|SL|FLT)-\d/.test(text)) return text;
  const other = text.match(/^那?([一二三123])号(?:码头)?呢?$/);
  if (other) {
    const i = Number(other[1]) || '一二三'.indexOf(other[1])+1;
    const topic = previous.intent==='faults' ? '预警' : previous.intent==='ships' ? '船舶' : previous.intent==='devices' ? '设备' : '';
    return i+'号码头'+topic;
  }
  if (/^(那|那么)?(预计|预测|全天|到晚上|本月|这个月|月度|明天|今天)(呢|的呢|多少|有多少|怎么样)?$/.test(text)) {
    if (/^throughput|forecast/.test(previous.intent ?? '')) return text+'吞吐量';
    if (previous.intent==='env') return text+'天气';
  }
  const rank = text.match(/第([一二三四五六七八1-9])(?:个|艘|台|名|条|箱)/);
  if (!rank && !/^(它|这艘|这台|这个(?!月)|这条|那艘|那台|那条|刚才那个|刚才的|在哪|位置呢|还有多久|什么时候好|多久能好|多久恢复|去哪里|目的地呢|什么货|定位一下|什么时候能好|啥时候修好|运去哪|多重|多少吨重|什么状态|详细点|展开说说)/.test(text)) return text;
  const n = rank ? Number(rank[1]) || '一二三四五六七八'.indexOf(rank[1])+1 : 1;
  const target = previous.actions?.[n-1];
  if (!target) return rank ? '超出上次结果范围' : text;
  const id = target.kind==='terminal' ? target.id.slice(1)+'号码头' : target.id;
  return id + text;
}

