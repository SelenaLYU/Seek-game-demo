import Phaser from 'phaser';
import { ColorWatercolorWorld } from './ColorWatercolorWorld';
import { PIGMENTS, paintCue, pigmentSource, newPaintingLife, pigmentAvailable, lifeMilestones, applyPigment, hasPigment, connectRoot, type Pigment, type LifeTarget } from '../gameplay/paintingLife';

type Point={x:number;y:number};
type Hotspot=Point&{id:string;rx:number;ry:number};
const SOURCES:Record<Pigment,{id:string;name:string}>={blue:{id:'sky',name:'蓝云 / Blue cloud'},orange:{id:'sun',name:'落日 / Sunset'},green:{id:'leaves',name:'绿叶 / Green leaves'},purple:{id:'flowers',name:'紫花 / Violet flowers'}};
const INK:Record<Pigment,number>={blue:0x6cbbd3,orange:0xf3b575,green:0x8dbb8f,purple:0xb398d0};
/** Borrow colour from the scenery without draining the source or previous targets. */
export default class ChapterThreeColorScene extends Phaser.Scene {
  private state=newPaintingLife();
  private selected:Pigment|null=null;
  private linking=false;
  private borrowing:{from:Point;color:Pigment;until:number}|null=null;
  private feedback: {x:number;y:number;until:number}|null=null;
  private elapsed=0;private whaleLift=0;private gardenGrowth=0;private life=0;
  private art!:Phaser.GameObjects.Graphics;private hud!:HTMLDivElement;
  private world!:ColorWatercolorWorld;
  private message='点画里的落日或蓝云借色，再点需要颜色的地方。原来的颜色会留下。\nBorrow from the sunset or blue cloud, then touch a destination. The source keeps its colour.';
  private hotspots:Hotspot[]=[];
  private pointer:Point={x:-200,y:-200};
  private drag:{id:number;start:Point}|null=null;
  private lastAction=0;
  private completionSeen=false;
  private lastHud='';
  private circle!:Phaser.GameObjects.Graphics;
  private circleKey='';
  constructor(){super('chapter3-colors');}
  preload(){ColorWatercolorWorld.preload(this);}
  create(){
    this.state=newPaintingLife();this.selected=null;this.linking=false;this.borrowing=null;
    this.elapsed=this.whaleLift=this.gardenGrowth=this.life=0;this.lastHud='';this.completionSeen=false;
    this.feedback=null;this.drag=null;this.lastAction=0;this.circleKey="";this.pointer={x:-200,y:-200};
    this.message='点画里的落日或蓝云借色，再点需要颜色的地方。原来的颜色会留下。\nBorrow from the sunset or blue cloud, then touch a destination. The source keeps its colour.';
    this.cameras.main.resetFX();this.cameras.main.setBackgroundColor('#fff4df');
    const fit=()=>{const {width,height}=this.scale.gameSize;this.cameras.main.setSize(width,height).setZoom(Math.min(width/1280,height/800)).centerOn(640,400);};
    fit();this.scale.on(Phaser.Scale.Events.RESIZE,fit);this.cameras.main.fadeIn(650,235,239,216);
    this.world=new ColorWatercolorWorld(this);
    this.circle=this.add.graphics().setDepth(10);
    this.art=this.add.graphics().setDepth(100);
    this.createHud();
    this.input.on('pointerdown',this.down,this);this.input.on('pointermove',this.move,this);
    this.input.on('pointerup',this.up,this);
    const escape=()=>{this.drag=null;this.selected=null;this.linking=false;this.borrowing=null;};
    this.input.on('pointerupoutside',escape);
    this.input.keyboard?.on('keydown-ESC',escape);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{
      this.world.destroy();this.hud.remove();this.scale.off(Phaser.Scale.Events.RESIZE,fit);
      this.input.off('pointerdown',this.down,this);this.input.off('pointermove',this.move,this);
      this.input.off('pointerup',this.up,this);this.input.off('pointerupoutside',escape);
      this.input.keyboard?.off('keydown-ESC',escape);this.input.setDefaultCursor('default');
    });
  }
  private createHud(){
    this.hud=document.createElement('div');this.hud.dataset.colorPuzzle='true';
    this.hud.style.cssText='position:fixed;inset:0;z-index:50;pointer-events:none;color:#435860;font:13px/1.5 Arial,"Microsoft YaHei",sans-serif';
    this.hud.innerHTML='<div data-controls style="position:absolute;right:2%;top:2%;display:flex;gap:6px;pointer-events:auto"><button data-back aria-label="返回">←</button><button data-reset aria-label="重试">↻</button></div><div data-feedback aria-live="polite" style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)"></div>';
    this.hud.querySelectorAll('button').forEach(b=>b.style.cssText='border:1px solid #b2b8a9;background:#f7f3e6ed;color:#435860;padding:8px 12px;border-radius:8px;cursor:pointer;min-height:40px;touch-action:manipulation');
    this.hud.querySelector('[data-reset]')!.addEventListener('click',()=>this.scene.restart());
    this.hud.querySelector('[data-back]')!.addEventListener('click',()=>this.scene.start('chapter3-painting'));
    document.body.append(this.hud);
  }
  private choose(c:Pigment){
    if(this.state.complete)return;
    if(!pigmentAvailable(this.state,c)){
      this.message=c==='green'?'绿叶藏在岛后，先唤醒鲸鱼，让它托起岛屿。\nThe leaves are hidden behind the island. Wake the whale and let it lift the islands.':'种子还没有开花。给它雨水和落日的温暖，再从紫花借色。\nThe seeds have not bloomed. Give them rain and sunset warmth, then borrow violet from the flowers.';return;
    }
    this.selected=c;this.linking=false;
    const source=this.hotspots.find(h=>h.id===SOURCES[c].id);
    if(source)this.borrowing={from:{x:source.x,y:source.y},color:c,until:this.elapsed+.8};
    this.message='从'+SOURCES[c].name+'借到了一抹颜色，原物体不会褪色。\nBorrowed '+c+' from the scenery. The original keeps its colour.';
  }
  private down(p:Phaser.Input.Pointer){
    const q=this.cameras.main.getWorldPoint(p.x,p.y);
    this.pointer=q;this.lastAction=this.elapsed;
    const id=this.hitAt(q)?.id;
    this.drag=id&&(PIGMENTS.some(c=>pigmentSource[c]===id)||id==='roots')?{id:p.id,start:q}:null;
    this.touchAt(q);
  }
  private up(p:Phaser.Input.Pointer){
    if(!this.drag||p.id!==this.drag.id)return;
    const q=this.cameras.main.getWorldPoint(p.x,p.y),start=this.drag.start;
    this.drag=null;this.pointer=q;
    if(Math.hypot(q.x-start.x,q.y-start.y)<18||(!this.selected&&!this.linking))return;
    const h=this.hitAt(q);
    if(h&&!PIGMENTS.some(c=>pigmentSource[c]===h.id))this.touchAt(q);
  }
  private touchAt(q:Point){
    const h=this.hitAt(q);
    if(!h){
      this.selected=null;this.linking=false;this.borrowing=null;
      this.message='点击空白处取消借色，画里的颜色都会保留。\nTouching empty space cancels borrowing. All painted colours remain.';
      return;
    }
    this.feedback={x:q.x,y:q.y,until:this.elapsed+.55};
    if(h.id==='seal'){
      this.completionSeen=true;this.message='印记已点亮。这个世界会继续生长。\nThe mark is awake. This world will keep growing.';return;
    }
    const source=PIGMENTS.find(c=>SOURCES[c].id===h.id);
    if(source){this.choose(source);return;}
    if(this.linking){
      if(h.id==='garden')this.message=connectRoot(this.state,'garden');
      else if(h.id==='lake'||h.id.startsWith('reflection'))this.message=connectRoot(this.state,'lake');
      else if(h.id==='roots'){this.message='直接点花园和湖泊，连续接好两条根。\nClick the garden and lake to connect both roots.';return;}
      else this.message='根可以接向花园和湖泊。\nRoots can reach the garden and lake.';
      this.linking=!(this.state.links.garden&&this.state.links.lake);return;
    }
    if(this.selected){
      if(this.selected==='green'&&!this.state.doorReal&&(h.id==='garden'||h.id==='lake'||h.id.startsWith('reflection'))){
        if(!hasPigment(this.state,'green','roots'))applyPigment(this.state,'green','roots');
        this.message=connectRoot(this.state,h.id==='garden'?'garden':'lake');
        this.linking=!(this.state.links.garden&&this.state.links.lake);this.selected=null;return;
      }
      if(h.id==='lake'){this.message='湖中有树、门和花的倒影，选一个试试。\nChoose the reflected tree, door or flower in the lake.';return;}
      const c=this.selected;
      this.message=applyPigment(this.state,c,h.id as LifeTarget);
      if(hasPigment(this.state,c,h.id as LifeTarget)){
        this.selected=null;
        this.linking=c==='green'&&h.id==='roots'&&!(this.state.links.garden&&this.state.links.lake);
      }
      return;
    }
    if(h.id==='roots'&&!(this.state.links.garden&&this.state.links.lake)&&hasPigment(this.state,'green','roots')){
      this.linking=true;this.message='再点花园或湖泊，让根延伸过去。\nNow click the garden or lake to extend the roots.';return;
    }
    if(h.id==='garden'&&this.state.grown){this.choose('purple');return;}
    this.message=this.inspect(h.id);
  }
  private inspect(id:string){
    const texts:Record<string,string>={
      whale:'鲸鱼正在沉睡，试着借落日的橙色唤醒它。\nThe whale is asleep. Borrow orange from the sunset to wake it.',
      roots:'绿色会让孤立的生命相连。\nGreen joins living things together.',
      garden:this.state.watered?'这三颗种子已经喝到水了，把橙色放在这里。\nThese three seeds have water. Place orange here.':'中间岛上的种子，需要水和温暖才能开出倒悬的花。\nThe seeds on the middle island need water and warmth to bloom downward.',
      cloud:this.state.rainStarted?'蓝色留在了云上，它会继续送来雨水。\nThe cloud keeps its borrowed blue and continues to bring rain.':'从左边蓝云借一点蓝色，让这朵灰云下雨。\nBorrow blue from the cloud on the left to make this grey cloud rain.',
      lake:'水里有一座不属于天空的森林。\nA forest in the water is missing from the sky.',
      reflectionTree:'倒影里树根朝上，仿佛能托住什么。\nThe reflected roots reach upward, as if waiting to hold something.',
      reflectionDoor:'水里的门没有落脚的地方。\nThe door in the water has nowhere to stand.',
      reflectionFlower:'倒影里的花，比真实的花更完整。\nThe reflected flower is more complete than the real one.'
    };return texts[id]??'这里留下了一处颜色的空缺。\nA colour is missing here.';
  }
  private move(p:Phaser.Input.Pointer){
    this.pointer=this.cameras.main.getWorldPoint(p.x,p.y);
  }
  private hitAt(q:Point):Hotspot|undefined{
    // Only painted objects are interactive; there are no invisible label targets.
    const ringControl=this.hotspots.find(h=>(h.id.endsWith('Socket')||h.id==='seal')&&Math.hypot(q.x-h.x,q.y-h.y)<=h.rx+8);
    if(ringControl)return ringControl;
    if(this.state.doorReal&&this.selected){
      const socket=this.hotspots.find(h=>h.id===this.selected+'Socket');
      if(socket&&Math.hypot(q.x-socket.x,q.y-socket.y)<72)return socket;
    }
    const matches=this.hotspots.filter(h=>Math.abs(q.x-h.x)<=h.rx+16&&Math.abs(q.y-h.y)<=h.ry+16);
    if(this.linking||(this.selected==='green'&&!this.state.doorReal)){
      const destination=matches.filter(h=>h.id==='garden'||h.id==='lake').sort((a,b)=>Math.hypot(q.x-a.x,q.y-a.y)-Math.hypot(q.x-b.x,q.y-b.y))[0];
      if(destination)return destination;
    }
    // Prefer small foreground objects over the lake which contains them.
    return matches.sort((a,b)=>{
      const rank=(h:Hotspot)=>Math.hypot(q.x-h.x,q.y-h.y)+(h.id==='lake'?100:0);
      return rank(a)-rank(b);
    })[0];
  }
  private drawCycle(){
    if(!this.state.doorReal)return;
    const filled=PIGMENTS.map(c=>hasPigment(this.state,c,(c+'Socket') as LifeTarget));
    const key=filled.join();
    if(key===this.circleKey)return;
    this.circleKey=key;
    const g=this.circle.clear();
    for(const [i,c] of PIGMENTS.entries()){
      const angle=(i-1)*Math.PI/2;
      for(let j=0;j<3;j++){
        g.lineStyle([13,6,2][j],filled[i]?INK[c]:0x677882,[.13,.32,.68][j]);
        g.beginPath();g.arc(640,405,329+j,angle-.78,angle+.78);g.strokePath();
      }
    }
  }
  // The same drifting beads teach picking up, carrying and releasing colour.
  private gesture(){
    if(this.completionSeen)return;
    const cue=paintCue(this.state,this.selected,this.linking);
    const a=this.hotspots.find(h=>h.id===cue.from);
    const b=this.hotspots.find(h=>h.id===cue.to);
    if(!a||!b)return;
    const carrying=this.selected===cue.ink||this.linking;
    const origin=carrying?b:a;
    const target=cue.to==='whale'?{x:1035,y:574+(b.y-625)}:b;
    const point=carrying?target:origin;
    const t=this.elapsed, pulse=.5+.5*Math.sin(t*3.8),ink=INK[cue.ink];
    const radius=Math.min(60,Math.max(28,Math.min(origin.rx,origin.ry)*.82));
    const g=this.art;
    g.fillStyle(ink,.1+.12*pulse);g.fillCircle(point.x,point.y,radius);
    for(let i=0;i<6;i++){
      const angle=t*.6+i*Math.PI/3,r=radius+5+6*pulse;
      const x=point.x+r*Math.cos(angle),y=point.y+r*Math.sin(angle);
      g.fillStyle(0xfffbed,.85);g.fillCircle(x,y,4);
      g.fillStyle(ink,.98);g.fillCircle(x,y,2.8);
    }
    if(this.state.complete)return;
    const age=t-this.lastAction;
    // Let players infer later pairings before showing the travelling drop.
    const delay=this.state.awake?6:2.6;
    if(!carrying&&age<delay)return;
    const f=((age-(carrying?0:delay))%(carrying?2.1:5.2))/1.65;
    if(f>1.15)return;
    for(let i=0;i<8;i++){
      const u=f-i*.02;if(u<0||u>1)continue;
      const x=a.x+(target.x-a.x)*u,y=a.y+(target.y-a.y)*u-65*Math.sin(Math.PI*u);
      const r=8-i*.85;
      g.fillStyle(0xfffbed,.72);g.fillCircle(x,y,r+1);
      g.fillStyle(ink,1-i*.09);g.fillCircle(x,y,r);
    }
  }
  private ellipse(x:number,y:number,w:number,h:number,color:number,alpha=1){this.art.fillStyle(color,alpha);this.art.fillEllipse(x,y,w,h,24);}
  update(_time:number,delta:number){
    if(!this.art)return;const dt=Math.min(delta/1000,.1);this.elapsed+=dt;

    const s=this.state;
    this.whaleLift=Phaser.Math.Linear(this.whaleLift,s.lifted?1:0,Math.min(1,dt*2));
    this.gardenGrowth=Phaser.Math.Linear(this.gardenGrowth,s.grown?1:0,Math.min(1,dt*2));
    this.life=Phaser.Math.Linear(this.life,lifeMilestones(s)/8,Math.min(1,dt));
    this.art.clear();
    this.hotspots=this.world.draw(s,this.elapsed,dt,this.whaleLift,this.gardenGrowth,this.life);
    if(this.lastHud!==this.message){
      this.lastHud=this.message;this.hud.querySelector('[data-feedback]')!.textContent=this.message;
    }
    this.drawCycle();
    this.gesture();
    const hovered=this.hitAt(this.pointer);
    if(hovered||this.selected){
      const c=this.selected?INK[this.selected]:0xd2ad67;
      this.ellipse(this.pointer.x+18,this.pointer.y-18,this.selected?16:10,this.selected?20:13,c,this.selected?.95:.55);
    }
    if(this.feedback&&this.feedback.until>this.elapsed){
      this.art.lineStyle(2,0xb6955b,(this.feedback.until-this.elapsed)/.55);
      this.art.strokeCircle(this.feedback.x,this.feedback.y,10+(1-(this.feedback.until-this.elapsed)/.55)*20);
    }
    if(this.borrowing&&this.borrowing.until>this.elapsed&&this.selected){
      const f=1-(this.borrowing.until-this.elapsed)/.8,a=this.borrowing.from;
      this.ellipse(a.x+(this.pointer.x-a.x)*f,a.y+(this.pointer.y-a.y)*f-Math.sin(f*Math.PI)*28,12,12,INK[this.borrowing.color]);
    }
    const cursor=hovered||this.selected?'pointer':'default';
    if(this.input.manager.canvas.style.cursor!==cursor)this.input.setDefaultCursor(cursor);
  }
}
