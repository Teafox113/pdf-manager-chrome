(() => {
'use strict';
class WinterWorld {
 constructor(){this.bodies=[];this.width=280;this.height=400;this.quiet=0;this.awake=false;this.bag=[];this.wall=null;this.fragments=[];this.breakChance=.18;}
 clear(){this.release();this.bodies=[];this.fragments=[];this.awake=false;this.quiet=0;this.bag=[];}
 add(x,y){
 if(this.bodies.length>=64 || this.bodies.some(b=>b.y-b.r<50 && Math.abs(b.vy)<2))return false;
 if(!this.bag.length){this.bag=Array.from({length:20},(_,i)=>i);for(let i=19;i>0;i--){const j=Math.floor(Math.random()*(i+1));[this.bag[i],this.bag[j]]=[this.bag[j],this.bag[i]];}}
 const r=13+Math.random()*11;
 this.bodies.push({x:Math.max(r,Math.min(this.width-r,x)),y:Math.max(r,Math.min(this.height-r,y)),r,vx:(Math.random()-.5)*35,vy:0,a:(Math.random()-.5)*.5,spin:(Math.random()-.5)*2,age:0,bounce:.22+Math.random()*.46,lastImpact:-1,kind:this.bag.pop(),side:this.wall&&x<this.wall.x?'left':'right',pin:null});this.awake=true;this.quiet=0;return true;
 }
 hit(x,y){return [...this.bodies].reverse().find(b=>Math.hypot(b.x-x,b.y-y)<=b.r*1.15);}
 grab(b){if(!this.bodies.includes(b))return;this.release();this.held=b;b.pin=null;b.held=true;b.vx=b.vy=b.spin=0;this.awake=true;this.quiet=0;}
 move(x,y){const b=this.held;if(!b)return;let nx=Math.max(b.r,Math.min(this.width-b.r,x)),ny=Math.max(b.r,Math.min(this.height-b.r,y));
 if(this.wall){const wall=this.wall,left=b.side==='left',crosses=left?nx>=wall.x:nx<wall.x;
  if(crosses){const t=(wall.x-b.x)/(nx-b.x),crossY=b.y+(ny-b.y)*t;
   if(Number.isFinite(wall.gateTop)&&crossY>=wall.gateTop&&crossY<=wall.gateBottom)b.side=left?'right':'left';
   else nx=left?wall.x-b.r:wall.x+b.r;
  }else if(left&&nx>wall.x-b.r)nx=wall.x-b.r;else if(!left&&nx<wall.x+b.r)nx=wall.x+b.r;
 }
 b.x=nx;b.y=ny;this.awake=true;this.quiet=0;}
 shatter(b){b.broken=true;for(let i=0;i<12;i++){const angle=Math.random()*Math.PI*2,speed=30+Math.random()*95;this.fragments.push({x:b.x+(Math.random()-.5)*b.r,y:b.y+(Math.random()-.5)*b.r,vx:Math.cos(angle)*speed,vy:-25-Math.random()*100,a:angle,spin:(Math.random()-.5)*5,length:4+Math.random()*9,life:.7+Math.random()*.4,age:0});}if(this.fragments.length>192)this.fragments.splice(0,this.fragments.length-192);}

 release(vx=0,vy=0){const b=this.held;if(!b)return;b.held=false;b.vx=Math.max(-1800,Math.min(1800,vx));b.vy=Math.max(-1800,Math.min(1800,vy));b.spin=b.vx/b.r*.25;this.held=null;this.awake=true;this.quiet=0;}
 hang(anchor){const b=this.held;if(!b||!anchor||b.side!=='left'&&this.wall)return false;if(this.bodies.some(other=>other!==b&&other.pin?.id===anchor.id))return false;
 b.pin={...anchor};b.held=false;b.a=0;b.x=anchor.x;b.y=anchor.y+b.r;b.vx=b.vy=b.spin=0;b.side='left';this.held=null;this.awake=true;this.quiet=0;return true;}
 get hangingCount(){return this.bodies.filter(b=>b.pin).length;}
 step(dt){if(!this.awake)return;dt=Math.min(dt,1/30);const n=4,h=dt/n;
 for(const f of this.fragments){f.age+=dt;f.x+=f.vx*dt;f.y+=f.vy*dt;f.vy+=90*dt;f.a+=f.spin*dt;}this.fragments=this.fragments.filter(f=>f.age<f.life);
 for(let k=0;k<n;k++){
 for(const b of this.bodies){b.age+=h;if(b.held||b.pin||b.broken)continue;b.vy+=460*h;b.x+=b.vx*h;b.y+=b.vy*h;b.a+=b.spin*h;b.vx*=.998;b.spin*=.997;}
 for(let iter=0;iter<7;iter++){
 for(let i=0;i<this.bodies.length;i++)for(let j=i+1;j<this.bodies.length;j++){
 const a=this.bodies[i],b=this.bodies[j];if(a.pin||b.pin||a.broken||b.broken)continue;const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||.001,over=a.r+b.r-d;if(over<=0)continue;
 const nx=dx/d,ny=dy/d,wa=a.held?0:b.held?1:.5,wb=1-wa;a.x-=nx*over*wa;a.y-=ny*over*wa;b.x+=nx*over*wb;b.y+=ny*over*wb;
 const v=(b.vx-a.vx)*nx+(b.vy-a.vy)*ny;if(v<0){const impulse=-v*(1+Math.min(a.bounce,b.bounce))*.5;if(!a.held){a.vx-=impulse*nx*wa*2;a.vy-=impulse*ny*wa*2;}if(!b.held){b.vx+=impulse*nx*wb*2;b.vy+=impulse*ny*wb*2;}}
 a.vx*=.96;b.vx*=.96;a.spin=a.vx/a.r;b.spin=b.vx/b.r;
 }
 for(const b of this.bodies){if(b.pin||b.broken)continue;
 if(this.wall&&!b.held){const wall=this.wall;if(b.y+b.r<wall.top)b.side=b.x<wall.x?'left':'right';else if(b.side==='left'&&b.x+b.r>wall.x){b.x=wall.x-b.r;b.vx=-Math.abs(b.vx)*b.bounce;}else if(b.side!=='left'&&b.x-b.r<wall.x){b.x=wall.x+b.r;b.vx=Math.abs(b.vx)*b.bounce;}}
 const floor=this.wall?(b.side==='left'?this.wall.leftFloor:this.wall.rightFloor):this.height;
 if(b.x<b.r){b.x=b.r;b.vx=Math.abs(b.vx)*b.bounce;}if(b.x>this.width-b.r){b.x=this.width-b.r;b.vx=-Math.abs(b.vx)*b.bounce;}if(b.y>floor-b.r){b.y=floor-b.r;const impact=b.vy;if(!b.held&&impact>260&&b.age-b.lastImpact>.65){b.lastImpact=b.age;if(Math.random()<this.breakChance){this.shatter(b);continue;}}b.vy=Math.abs(b.vy)<15?0:-Math.abs(b.vy)*b.bounce;b.vx*=.9;b.spin=b.vx/b.r;}}
 }
 }
 this.bodies=this.bodies.filter(b=>!b.broken);
 const moving=this.fragments.length>0||this.bodies.some(b=>b.held||(!b.pin&&Math.abs(b.vx)+Math.abs(b.vy)>8)||b.age<1);this.quiet=moving?0:this.quiet+dt;
 if(this.quiet>2){this.awake=false;for(const b of this.bodies){b.vx=0;b.vy=0;b.spin=0;}}
 }
}
window.VulpeditWinterWorld=WinterWorld;
})();
